<script setup>
import { ref, watch } from 'vue'
import { Button, Icon } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { copyMessage, messageTime, Source, Tone, toneLabels } from '@/domain/monitor/messages.js'
import { LogLevel, LogTab } from '@/domain/monitor/logs.js'
import { LivePage } from '@/domain/navigation.js'
import { Page } from '@/domain/dashboard.js'
import AnsiText from './AnsiText.vue'
import TerminalStage from './TerminalStage.vue'

const props = defineProps({ items: { type: Array, required: true }, readOnly: Boolean })
const { center, openLogs, navigate, notify } = useDashboard()
const expanded = defineModel('expanded', { type: String, required: true })
const stage = ref(null)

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

function padTwo(num) {
  return String(num).padStart(2, '0')
}

function formatEventTime(epochMs) {
  if (!Number.isFinite(epochMs) || epochMs <= 0) {
    return '—'
  }
  const date = new Date(epochMs)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return `${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())} ${padTwo(date.getHours())}:${padTwo(date.getMinutes())}:${padTwo(date.getSeconds())}`
}

function resolveRow(entry) {
  return {
    level: toneLevels[entry.tone],
    time: formatEventTime(entry.time),
    code: toneCodes[entry.tone],
    tag: entry.origin,
    summary: entry.title,
    strongSummary: true
  }
}

function resolveDetail(entry) {
  const fromLog = entry.source === LogTab.SYSLOG || entry.source === LogTab.KERNEL
  return {
    tone: entry.tone,
    badge: `${toneCodes[entry.tone]} · ${toneLabels[entry.tone]}`,
    title: entry.title,
    advice: entry.advice,
    rawLabel: fromLog ? '日志原文' : '事件详情'
  }
}

function related(entry) {
  if ([Source.PROXY, Source.SUBSCRIPTION].includes(entry.category) && !props.readOnly) {
    return Page.PROXY
  }
  if (entry.category === Source.RESOURCES) {
    return LivePage.SYSTEM
  }
  if (entry.category === Source.LINK) {
    return LivePage.PORTS
  }
  if (entry.source === LogTab.KERNEL) {
    return '内核日志'
  }
  return '系统日志'
}

function visit(entry) {
  const page = related(entry)
  if ([LivePage.SYSTEM, LivePage.PORTS, Page.PROXY].includes(page)) {
    navigate(page)
  } else {
    openLogs(entry.source === LogTab.KERNEL ? LogTab.KERNEL : LogTab.SYSLOG)
  }
}

function stamp(entry) {
  if (!entry.time) {
    return '时间未知'
  }
  return new Date(entry.time).toLocaleDateString('zh-CN') + ' ' + messageTime(entry.time)
}

watch(() => center.focusKey, async key => {
  if (!key) {
    return
  }
  expanded.value = key
  center.focusKey = null
  await stage.value?.focusActiveRow()
}, { immediate: true })
</script>
<template>
  <TerminalStage
    ref="stage"
    :items="items"
    v-model:expanded="expanded"
    screen-label="事件终端"
    detail-label="事件详情"
    row-tag="article"
    row-class="event-row"
    detail-class="detail"
    muted-raw
    :resolve-row="resolveRow"
    :resolve-detail="resolveDetail"
  >
    <template #rowRaw="{ entry }">
      <AnsiText v-if="entry.segments?.length" :segments="entry.segments"/>
      <template v-else>{{entry.body}}</template>
    </template>
    <template #meta="{ entry }">
      {{entry.origin}} · {{entry.tag}} · <time>{{stamp(entry)}}</time>
    </template>
    <template #actions="{ entry }">
      <div class="inline">
        <Button variant="link" icon="Copy" :size="14" @click="copyMessage(entry.body, notify, '已复制内容')">复制内容</Button>
        <Button variant="link" @click="visit(entry)">{{related(entry)}}<Icon name="ChevronRight" :size="14"/></Button>
      </div>
    </template>
    <template #detailRaw="{ entry }">
      <AnsiText v-if="entry.segments?.length" :segments="entry.segments"/>
      <template v-else>{{entry.body}}</template>
    </template>
  </TerminalStage>
</template>
