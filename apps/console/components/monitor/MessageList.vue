<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Button, Icon, Tag } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { copyMessage, messageTime, Source, Tone, toneLabels } from '@/domain/monitor/messages.js'
import { LogLevel, LogTab } from '@/domain/monitor/logs.js'
import { LivePage } from '@/domain/navigation.js'
import { Page } from '@/domain/dashboard.js'
import AnsiText from './AnsiText.vue'

const props = defineProps({items:{type:Array,required:true},readOnly:Boolean})
const {center,openLogs,navigate,notify} = useDashboard()
const expanded = defineModel('expanded',{type:String,required:true})

const stageRef = ref(null)
const anchorStyle = ref({})
const placementAbove = ref(false)

const toneLevels = {
  [Tone.ERROR]: LogLevel.ERROR,
  [Tone.WARN]: LogLevel.WARN,
  [Tone.INFO]: LogLevel.NOTICE,
  [Tone.OK]: LogLevel.INFO
}
const toneCodes = {
  [Tone.ERROR]: 'ERROR',
  [Tone.WARN]: 'WARN',
  [Tone.INFO]: 'NOTICE',
  [Tone.OK]: 'INFO'
}

const activeEntry = computed(()=>props.items.find(item=>item.key===expanded.value) ?? null)

function padTwo(num) {
  return String(num).padStart(2, '0')
}

function formatEventTime(epochMs) {
  if (!Number.isFinite(epochMs) || epochMs <= 0) { return '—' }
  const date = new Date(epochMs)
  if (Number.isNaN(date.getTime())) { return '—' }
  return `${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())} ${padTwo(date.getHours())}:${padTwo(date.getMinutes())}:${padTwo(date.getSeconds())}`
}

function positionAnchor(rowEl) {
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
}

function closeDetail() {
  expanded.value = ''
}

function selectRow(entry, event) {
  if (expanded.value===entry.key) {
    expanded.value = ''
    return
  }
  positionAnchor(event?.currentTarget)
  expanded.value = entry.key
}

function related(entry) {
  if ([Source.PROXY,Source.SUBSCRIPTION].includes(entry.category) && !props.readOnly) { return Page.PROXY }
  if (entry.category===Source.RESOURCES) { return LivePage.SYSTEM }
  if (entry.category===Source.LINK) { return LivePage.PORTS }
  if (entry.source===LogTab.KERNEL) { return '内核日志' }
  return '系统日志'
}

function visit(entry) {
  const page = related(entry)
  if ([LivePage.SYSTEM,LivePage.PORTS,Page.PROXY].includes(page)) { navigate(page) }
  else { openLogs(entry.source===LogTab.KERNEL ? LogTab.KERNEL : LogTab.SYSLOG) }
}

function stamp(entry) {
  return entry.time ? new Date(entry.time).toLocaleDateString('zh-CN')+' '+messageTime(entry.time) : '时间未知'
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

watch(()=>props.items,list=>{
  if (expanded.value && !list.some(item=>item.key===expanded.value)) {
    expanded.value = ''
  }
})

watch(()=>center.focusKey,async key=>{
  if (!key) { return }
  expanded.value = key
  center.focusKey = null
  await nextTick()
  const rowEl = stageRef.value?.querySelector('.event-row.active')
  positionAnchor(rowEl)
  rowEl?.focus({ preventScroll: true })
},{immediate:true})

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
    <div class="xterm-screen" role="log" aria-label="事件终端">
      <article v-for="entry in items" :key="entry.key"
        class="log-row event-row"
        role="button"
        tabindex="0"
        :data-level="toneLevels[entry.tone]"
        :aria-expanded="expanded===entry.key"
        :class="{active:expanded===entry.key}"
        @click="selectRow(entry,$event)"
        @keydown.enter.prevent="selectRow(entry,$event)"
        @keydown.space.prevent="selectRow(entry,$event)">
        <time class="term-time">{{formatEventTime(entry.time)}}</time>
        <span class="term-level" :data-level="toneLevels[entry.tone]">{{toneCodes[entry.tone]}}</span>
        <span class="term-tag">{{entry.origin}}:</span>
        <span class="term-body">
          <strong class="term-summary">{{entry.title}}</strong>
          <span class="term-raw"><AnsiText v-if="entry.segments?.length" :segments="entry.segments"/><template v-else>{{entry.body}}</template></span>
        </span>
      </article>
    </div>

    <div v-if="activeEntry" class="detail floating-detail" :class="{above:placementAbove}" :style="anchorStyle"
      role="region" aria-label="事件详情" @click.stop>
      <div class="row detail-head">
        <div class="inline title-wrap">
          <Tag :tone="activeEntry.tone">{{toneCodes[activeEntry.tone]}} · {{toneLabels[activeEntry.tone]}}</Tag>
          <strong>{{activeEntry.title}}</strong>
        </div>
        <div class="inline head-tools">
          <span class="meta">{{activeEntry.origin}} · {{activeEntry.tag}} · <time>{{stamp(activeEntry)}}</time></span>
          <Button variant="icon" icon="X" :size="16" label="关闭事件详情" @click="closeDetail"/>
        </div>
      </div>
      <p v-if="activeEntry.advice" class="advice">{{activeEntry.advice}}</p>
      <div class="row raw-head">
        <small>{{activeEntry.source===LogTab.SYSLOG || activeEntry.source===LogTab.KERNEL ? '日志原文' : '事件详情'}}</small>
        <div class="inline">
          <Button variant="link" icon="Copy" :size="14" @click="copyMessage(activeEntry.body,notify,'已复制内容')">复制内容</Button>
          <Button variant="link" @click="visit(activeEntry)">{{related(activeEntry)}}<Icon name="ChevronRight" :size="14"/></Button>
        </div>
      </div>
      <pre class="raw-full"><AnsiText v-if="activeEntry.segments?.length" :segments="activeEntry.segments"/><template v-else>{{activeEntry.body}}</template></pre>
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
.event-row {
  display:grid;
  grid-template-columns:108px 54px minmax(64px,88px) minmax(0,1fr);
  gap:var(--space-2);
  align-items:baseline;
  padding:4px var(--space-3);
  cursor:pointer;
  user-select:text;
  border-left:2px solid transparent;
}
.event-row:hover {background:var(--term-hover)}
.event-row:focus-visible {outline:2px solid var(--accent);outline-offset:-2px}
.event-row[data-level=error] {border-left-color:var(--danger);background:var(--danger-soft)}
.event-row[data-level=warn] {border-left-color:var(--warning);background:var(--warning-soft)}
.event-row.active {background:var(--term-active);border-left-color:var(--accent)}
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
.event-row[data-level=error] .term-summary {background:var(--danger-soft);color:var(--danger)}
.event-row[data-level=warn] .term-summary {background:var(--warning-soft);color:var(--warning)}
.term-raw {color:var(--secondary)}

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
  .event-row {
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
