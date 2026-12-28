<script setup>
import { Button } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { logCategoryLabel, LogLevel } from '@/domain/monitor/logs.js'
import { copyMessage } from '@/domain/monitor/messages.js'
import AnsiText from './AnsiText.vue'
import TerminalStage from './TerminalStage.vue'

defineProps({ entries: { type: Array, required: true } })
const expanded = defineModel('expanded', { type: String, required: true })
const { notify } = useDashboard()

const levelTones = {
  [LogLevel.ERROR]: 'danger',
  [LogLevel.WARN]: 'warning',
  [LogLevel.NOTICE]: 'info'
}

function resolveRow(entry) {
  return {
    level: entry.level,
    time: entry.timeLabel,
    code: entry.levelCode,
    tag: entry.tag,
    summary: entry.explanation.unknown ? '' : entry.explanation.title,
    strongSummary: false
  }
}

function resolveDetail(entry) {
  return {
    tone: levelTones[entry.level] ?? 'neutral',
    badge: `${entry.levelCode} · ${entry.levelLabel}`,
    title: entry.explanation.title,
    advice: entry.explanation.advice,
    rawLabel: '完整日志原文'
  }
}

function copyEntry(entry) {
  copyMessage(`[${entry.timeLabel}] [${entry.levelCode}] ${entry.raw}`, notify, '已复制该条日志')
}
</script>
<template>
  <TerminalStage
    :items="entries"
    v-model:expanded="expanded"
    screen-label="日志终端"
    detail-label="日志详情"
    detail-class="detail-item"
    :resolve-row="resolveRow"
    :resolve-detail="resolveDetail"
  >
    <template #rowRaw="{ entry }">
      <AnsiText :segments="entry.bodySegments"/>
    </template>
    <template #meta="{ entry }">
      {{logCategoryLabel(entry.category)}} · {{entry.tag}} · {{entry.uptimeLabel || entry.timeLabel}}
    </template>
    <template #actions="{ entry }">
      <Button variant="link" icon="Copy" :size="14" @click="copyEntry(entry)">复制日志</Button>
    </template>
    <template #detailRaw="{ entry }">
      <AnsiText :segments="entry.rawSegments"/>
    </template>
  </TerminalStage>
</template>
