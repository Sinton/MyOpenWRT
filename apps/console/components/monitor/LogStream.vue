<script setup>
import { Button, Collapse, CollapseItem, Tag } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { logCategoryLabel, LogLevel } from '@/domain/monitor/logs.js'
import { copyMessage } from '@/domain/monitor/messages.js'
import AnsiText from './AnsiText.vue'

defineProps({entries:{type:Array,required:true}})
const expanded = defineModel('expanded',{type:String,required:true})
const {notify} = useDashboard()
const levelTones = {
  [LogLevel.ERROR]:'danger',[LogLevel.WARN]:'warning',[LogLevel.NOTICE]:'info'
}
function copyEntry(entry) {
  copyMessage(`[${entry.timeLabel}] [${entry.levelLabel}] ${entry.raw}`,notify,'已复制该条日志')
}
</script>
<template>
  <Collapse v-model="expanded" class="stream" role="log" aria-label="日志列表">
    <div v-for="entry in entries" :key="entry.key" class="log-row" :data-tone="levelTones[entry.level]" :class="{open:expanded===entry.key}">
      <CollapseItem :name="entry.key">
        <template #header>
          <span class="console-line">
            <time>{{entry.timeLabel}}</time>
            <Tag :tone="levelTones[entry.level] ?? 'neutral'">{{entry.levelLabel}}</Tag>
            <span class="process">{{entry.tag}}</span>
            <span class="line-body"><AnsiText :segments="entry.bodySegments"/></span>
          </span>
        </template>
        <div class="detail-item">
          <div class="row detail-head">
            <div class="inline title-wrap">
              <Tag :tone="levelTones[entry.level] ?? 'neutral'">{{entry.levelLabel}}</Tag>
              <strong>{{entry.explanation.title}}</strong>
            </div>
            <span class="meta">{{logCategoryLabel(entry.category)}} · {{entry.tag}} · {{entry.uptimeLabel || entry.timeLabel}}</span>
          </div>
          <p v-if="entry.explanation.advice" class="advice">{{entry.explanation.advice}}</p>
          <div class="row raw-head">
            <small>完整日志原文</small>
            <Button variant="link" icon="Copy" :size="14" @click="copyEntry(entry)">复制日志</Button>
          </div>
          <pre class="raw-full"><AnsiText :segments="entry.rawSegments"/></pre>
        </div>
      </CollapseItem>
    </div>
  </Collapse>
</template>
<style scoped>
.stream {border:1px solid var(--line);border-radius:var(--radius-control);overflow:hidden;background:var(--surface);font-size:var(--text-caption);line-height:1.6}
.log-row {
  --disclosure-radius:0;
  --disclosure-padding:7px var(--space-3);
  --disclosure-gap:var(--space-2);
  --disclosure-justify:flex-start;
  --disclosure-indicator-order:-1;
  --disclosure-indicator-margin:0;
  position:relative;
}
.log-row+.log-row {border-top:1px solid var(--line)}
.log-row[data-tone=danger] {box-shadow:inset 3px 0 0 var(--danger)}
.log-row[data-tone=warning] {box-shadow:inset 3px 0 0 var(--warning)}
.log-row.open {background:var(--pale)}
.console-line {width:100%;min-width:0;display:grid;grid-template-columns:112px 46px minmax(72px,112px) minmax(0,1fr);gap:var(--space-2);align-items:center;color:var(--ink);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
time {color:var(--muted);white-space:nowrap}
.process {color:var(--secondary);font-weight:var(--weight-medium);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.line-body {color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.log-row.open .line-body {font-weight:var(--weight-medium)}
.detail-item {margin:0 var(--space-3) var(--space-3) var(--space-6);padding:var(--space-3) var(--space-4);background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-control);display:grid;gap:var(--space-2)}
.detail-head,.raw-head {flex-wrap:wrap;gap:var(--space-2)}
.title-wrap strong {font-size:var(--text-body);color:var(--ink)}
.meta {color:var(--muted);font-size:var(--text-caption)}
.advice {color:var(--secondary);font-size:var(--text-label);line-height:1.65;margin:var(--space-1) 0}
.raw-full {margin:0;padding:var(--space-2) var(--space-3);background:var(--soft);border-radius:var(--radius-sm);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:var(--text-caption);line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--ink)}
@media(max-width:770px) {
  .log-row {--disclosure-padding:var(--space-2)}
  .console-line {grid-template-columns:auto auto minmax(0,1fr);gap:var(--space-1) var(--space-2)}
  .line-body {grid-column:1/-1}
  .detail-item {margin-inline:var(--space-2)}
}
</style>
