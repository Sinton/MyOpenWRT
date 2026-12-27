<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Button, Tag } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { logCategoryLabel, LogLevel } from '@/domain/monitor/logs.js'
import { copyMessage } from '@/domain/monitor/messages.js'
import AnsiText from './AnsiText.vue'

const props = defineProps({entries:{type:Array,required:true}})
const expanded = defineModel('expanded',{type:String,required:true})
const {notify} = useDashboard()

const stageRef = ref(null)
const anchorStyle = ref({})
const placementAbove = ref(false)

const levelTones = {
  [LogLevel.ERROR]:'danger',
  [LogLevel.WARN]:'warning',
  [LogLevel.NOTICE]:'info'
}

const activeEntry = computed(()=>props.entries.find(item=>item.key===expanded.value) ?? null)

function closeDetail() {
  expanded.value = ''
}

function selectRow(entry, event) {
  if (expanded.value===entry.key) {
    expanded.value = ''
    return
  }
  const rowEl = event?.currentTarget
  const stageEl = stageRef.value
  if (rowEl && stageEl) {
    const stageRect = stageEl.getBoundingClientRect()
    const rowRect = rowEl.getBoundingClientRect()
    const rowMid = rowRect.top - stageRect.top + rowRect.height / 2
    const showAbove = rowMid > stageRect.height * 0.56 && rowRect.top - stageRect.top > 180
    placementAbove.value = showAbove
    anchorStyle.value = showAbove
      ? { '--detail-bottom': `${Math.max(8, Math.round(stageRect.bottom - rowRect.top + 6))}px`, '--detail-top': 'auto' }
      : { '--detail-top': `${Math.max(8, Math.round(rowRect.bottom - stageRect.top + 6))}px`, '--detail-bottom': 'auto' }
  } else {
    placementAbove.value = false
    anchorStyle.value = { '--detail-top': '36px', '--detail-bottom': 'auto' }
  }
  expanded.value = entry.key
}

function copyEntry(entry) {
  copyMessage(`[${entry.timeLabel}] [${entry.levelCode}] ${entry.raw}`,notify,'已复制该条日志')
}

function handleOutsidePointer(event) {
  if (!activeEntry.value || !stageRef.value) { return }
  if (!stageRef.value.contains(event.target)) {
    expanded.value = ''
  }
}

function handleEscape(event) {
  if (event.key!=='Escape' || !activeEntry.value) { return }
  if (document.querySelector('dialog[open]')) { return }
  event.stopPropagation()
  expanded.value = ''
}

watch(()=>props.entries,list=>{
  if (expanded.value && !list.some(item=>item.key===expanded.value)) {
    expanded.value = ''
  }
})

onMounted(()=>{
  document.addEventListener('pointerdown',handleOutsidePointer)
  document.addEventListener('keydown',handleEscape)
})
onBeforeUnmount(()=>{
  document.removeEventListener('pointerdown',handleOutsidePointer)
  document.removeEventListener('keydown',handleEscape)
})
</script>
<template>
  <div ref="stageRef" class="terminal-stage">
    <div class="xterm-screen" role="log" aria-label="日志终端">
      <div v-for="entry in entries" :key="entry.key"
        class="log-row"
        role="button"
        tabindex="0"
        :data-level="entry.level"
        :aria-expanded="expanded===entry.key"
        :class="{active:expanded===entry.key}"
        @click="selectRow(entry,$event)"
        @keydown.enter.prevent="selectRow(entry,$event)"
        @keydown.space.prevent="selectRow(entry,$event)">
        <time class="term-time">{{entry.timeLabel}}</time>
        <span class="term-level" :data-level="entry.level">{{entry.levelCode}}</span>
        <span class="term-tag">{{entry.tag}}:</span>
        <span class="term-body">
          <span v-if="!entry.explanation.unknown" class="term-summary">{{entry.explanation.title}}</span>
          <span class="term-raw"><AnsiText :segments="entry.bodySegments"/></span>
        </span>
      </div>
    </div>

    <div v-if="activeEntry" class="detail-item floating-detail" :class="{above:placementAbove}" :style="anchorStyle"
      role="region" aria-label="日志详情" @click.stop>
      <div class="row detail-head">
        <div class="inline title-wrap">
          <Tag :tone="levelTones[activeEntry.level] ?? 'neutral'">{{activeEntry.levelCode}} · {{activeEntry.levelLabel}}</Tag>
          <strong>{{activeEntry.explanation.title}}</strong>
        </div>
        <div class="inline head-tools">
          <span class="meta">{{logCategoryLabel(activeEntry.category)}} · {{activeEntry.tag}} · {{activeEntry.uptimeLabel || activeEntry.timeLabel}}</span>
          <Button variant="icon" icon="X" :size="16" label="关闭日志详情" @click="closeDetail"/>
        </div>
      </div>
      <p v-if="activeEntry.explanation.advice" class="advice">{{activeEntry.explanation.advice}}</p>
      <div class="row raw-head">
        <small>完整日志原文</small>
        <Button variant="link" icon="Copy" :size="14" @click="copyEntry(activeEntry)">复制日志</Button>
      </div>
      <pre class="raw-full"><AnsiText :segments="activeEntry.rawSegments"/></pre>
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
  .log-row {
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
