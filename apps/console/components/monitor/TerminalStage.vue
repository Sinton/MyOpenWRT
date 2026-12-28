<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Button, Tag } from '@myopenwrt/ui'

const FLIP_RATIO = 0.56
const MIN_ABOVE_OFFSET_PX = 180
const DETAIL_GAP_PX = 6
const DETAIL_MIN_EDGE_PX = 8
const DEFAULT_DETAIL_TOP = '36px'

const props = defineProps({
  items: { type: Array, required: true },
  screenLabel: { type: String, required: true },
  detailLabel: { type: String, required: true },
  rowTag: { type: String, default: 'div' },
  rowClass: { type: String, default: '' },
  detailClass: { type: String, default: '' },
  mutedRaw: Boolean,
  resolveRow: { type: Function, required: true },
  resolveDetail: { type: Function, required: true }
})

const expanded = defineModel('expanded', { type: String, required: true })

const stageRef = ref(null)
const anchorStyle = ref({})
const placementAbove = ref(false)

const activeEntry = computed(() => props.items.find(item => item.key === expanded.value) ?? null)
const activeDetail = computed(() => (activeEntry.value ? props.resolveDetail(activeEntry.value) : null))

function positionAnchor(rowEl) {
  const stageEl = stageRef.value
  if (rowEl && stageEl) {
    const stageRect = stageEl.getBoundingClientRect()
    const rowRect = rowEl.getBoundingClientRect()
    const rowMid = rowRect.top - stageRect.top + rowRect.height / 2
    const showAbove = rowMid > stageRect.height * FLIP_RATIO && rowRect.top - stageRect.top > MIN_ABOVE_OFFSET_PX
    placementAbove.value = showAbove
    if (showAbove) {
      const bottomPx = Math.max(DETAIL_MIN_EDGE_PX, Math.round(stageRect.bottom - rowRect.top + DETAIL_GAP_PX))
      anchorStyle.value = { '--detail-bottom': `${bottomPx}px`, '--detail-top': 'auto' }
    } else {
      const topPx = Math.max(DETAIL_MIN_EDGE_PX, Math.round(rowRect.bottom - stageRect.top + DETAIL_GAP_PX))
      anchorStyle.value = { '--detail-top': `${topPx}px`, '--detail-bottom': 'auto' }
    }
  } else {
    placementAbove.value = false
    anchorStyle.value = { '--detail-top': DEFAULT_DETAIL_TOP, '--detail-bottom': 'auto' }
  }
}

function closeDetail() {
  expanded.value = ''
}

function selectRow(entry, event) {
  if (expanded.value === entry.key) {
    expanded.value = ''
    return
  }
  positionAnchor(event?.currentTarget)
  expanded.value = entry.key
}

async function focusActiveRow() {
  await nextTick()
  const rowEl = stageRef.value?.querySelector('.log-row.active')
  positionAnchor(rowEl)
  rowEl?.focus({ preventScroll: true })
}

function handleOutsidePointer(event) {
  if (!activeEntry.value || !stageRef.value) {
    return
  }
  if (!stageRef.value.contains(event.target)) {
    expanded.value = ''
  }
}

function handleEscape(event) {
  if (event.key !== 'Escape' || !activeEntry.value) {
    return
  }
  if (document.querySelector('dialog[open]')) {
    return
  }
  event.stopPropagation()
  expanded.value = ''
}

watch(() => props.items, list => {
  if (expanded.value && !list.some(item => item.key === expanded.value)) {
    expanded.value = ''
  }
})

onMounted(() => {
  document.addEventListener('pointerdown', handleOutsidePointer)
  document.addEventListener('keydown', handleEscape)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleOutsidePointer)
  document.removeEventListener('keydown', handleEscape)
})

defineExpose({ focusActiveRow })
</script>

<template>
  <div ref="stageRef" class="terminal-stage">
    <div class="xterm-screen" role="log" :aria-label="screenLabel">
      <component
        :is="rowTag"
        v-for="entry in items"
        :key="entry.key"
        class="log-row"
        :class="[rowClass, { active: expanded === entry.key }]"
        role="button"
        tabindex="0"
        :data-level="resolveRow(entry).level"
        :aria-expanded="expanded === entry.key"
        @click="selectRow(entry, $event)"
        @keydown.enter.prevent="selectRow(entry, $event)"
        @keydown.space.prevent="selectRow(entry, $event)"
      >
        <time class="term-time">{{resolveRow(entry).time}}</time>
        <span class="term-level" :data-level="resolveRow(entry).level">{{resolveRow(entry).code}}</span>
        <span class="term-tag">{{resolveRow(entry).tag}}:</span>
        <span class="term-body">
          <component
            :is="resolveRow(entry).strongSummary ? 'strong' : 'span'"
            v-if="resolveRow(entry).summary"
            class="term-summary"
          >{{resolveRow(entry).summary}}</component>
          <span class="term-raw" :class="{ muted: mutedRaw }"><slot name="rowRaw" :entry="entry"/></span>
        </span>
      </component>
    </div>

    <div
      v-if="activeEntry && activeDetail"
      class="floating-detail"
      :class="[detailClass, { above: placementAbove }]"
      :style="anchorStyle"
      role="region"
      :aria-label="detailLabel"
      @click.stop
    >
      <div class="row detail-head">
        <div class="inline title-wrap">
          <Tag :tone="activeDetail.tone">{{activeDetail.badge}}</Tag>
          <strong>{{activeDetail.title}}</strong>
        </div>
        <div class="inline head-tools">
          <span class="meta"><slot name="meta" :entry="activeEntry"/></span>
          <Button variant="icon" icon="X" :size="16" :label="'关闭' + detailLabel" @click="closeDetail"/>
        </div>
      </div>
      <p v-if="activeDetail.advice" class="advice">{{activeDetail.advice}}</p>
      <div class="row raw-head">
        <small>{{activeDetail.rawLabel}}</small>
        <slot name="actions" :entry="activeEntry"/>
      </div>
      <pre class="raw-full"><slot name="detailRaw" :entry="activeEntry"/></pre>
    </div>
  </div>
</template>

<style scoped>
.terminal-stage {
  --term-bg: var(--pale);
  --term-border: var(--line);
  --term-hover: var(--soft);
  --term-active: var(--wash);
  position:relative;
  min-width:0;
}
.xterm-screen {
  background:var(--term-bg);
  color:var(--ink);
  border:1px solid var(--term-border);
  border-radius:var(--radius-md);
  padding:var(--space-2) 0;
  font-family:var(--font-mono);
  font-size:var(--text-caption);
  line-height:1.58;
  overflow:hidden;
}
.log-row {
  display:grid;
  grid-template-columns:108px 54px minmax(68px,116px) minmax(0,1fr);
  gap:var(--space-2);
  align-items:baseline;
  padding:3px var(--space-3);
  cursor:pointer;
  user-select:text;
  border-left:2px solid transparent;
}
.log-row.event-row {
  grid-template-columns:108px 54px minmax(64px,88px) minmax(0,1fr);
  padding:4px var(--space-3);
}
.log-row:hover {background:var(--term-hover)}
.log-row:focus-visible {outline:2px solid var(--accent);outline-offset:-2px}
.log-row[data-level=error] {border-left-color:var(--danger);background:var(--danger-soft)}
.log-row[data-level=warn] {border-left-color:var(--warning);background:var(--warning-soft)}
.log-row.active {background:var(--term-active);border-left-color:var(--accent)}
.term-time {color:var(--muted);white-space:nowrap}
.term-level {font-weight:var(--weight-bold);white-space:nowrap;color:var(--muted)}
.term-level[data-level=error] {color:var(--danger)}
.term-level[data-level=warn] {color:var(--warning)}
.term-level[data-level=notice] {color:var(--accent)}
.term-level[data-level=info] {color:var(--teal)}
.term-tag {color:var(--secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.term-body {color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.term-summary {
  display:inline-block;
  margin-right:var(--space-2);
  padding:0 6px;
  border-radius:4px;
  background:var(--soft);
  color:var(--ink);
  font-family:var(--font-sans);
  font-size:var(--text-xs);
  font-weight:var(--weight-medium);
  line-height:1.5;
  vertical-align:baseline;
}
.log-row[data-level=error] .term-summary {background:var(--danger-soft);color:var(--danger)}
.log-row[data-level=warn] .term-summary {background:var(--warning-soft);color:var(--warning)}
.term-raw.muted {color:var(--secondary)}

.floating-detail {
  position:absolute;
  left:var(--space-3);
  right:var(--space-3);
  top:var(--detail-top,auto);
  bottom:var(--detail-bottom,auto);
  z-index:3;
  padding:var(--space-4);
  background:var(--surface);
  color:var(--ink);
  border:1px solid var(--accent);
  border-radius:var(--radius-md);
  box-shadow:var(--dropdown-shadow);
  display:grid;
  gap:var(--space-2);
  max-height:min(320px,65dvh);
  overflow:auto;
}
.detail-head,.raw-head,.head-tools {flex-wrap:wrap;gap:var(--space-2)}
.title-wrap strong {font-size:var(--text-body);color:var(--ink)}
.meta {color:var(--muted);font-size:var(--text-caption)}
.advice {color:var(--secondary);font-size:var(--text-label);line-height:1.65;margin:2px 0}
.raw-full {
  margin:0;
  padding:var(--space-2) var(--space-3);
  background:var(--term-bg);
  color:var(--ink);
  border:1px solid var(--term-border);
  border-radius:var(--radius-sm);
  font-family:var(--font-mono);
  font-size:var(--text-caption);
  line-height:1.65;
  white-space:pre-wrap;
  overflow-wrap:anywhere;
}
@media(max-width:770px) {
  .log-row,
  .log-row.event-row {
    grid-template-columns:auto auto minmax(0,1fr);
    gap:2px var(--space-2);
    padding:5px var(--space-3);
  }
  .term-body {grid-column:1/-1}
}
@media(max-width:560px) {
  .floating-detail {
    position:fixed;
    left:var(--space-3);
    right:var(--space-3);
    top:auto;
    bottom:var(--space-3);
    z-index:8;
    max-height:60dvh;
  }
}
</style>
