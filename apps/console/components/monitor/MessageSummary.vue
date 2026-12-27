<script setup>
import { Icon } from '@myopenwrt/ui'
import { messageTime, relativeTime, toneLabels } from '@/domain/monitor/messages.js'

defineProps({
  entry:{type:Object,required:true}, compact:Boolean, expanded:Boolean, now:Number
})
</script>
<template>
  <component :is="compact ? 'button' : 'span'" :type="compact ? 'button':undefined"
    class="message-summary" :class="{compact}" :data-tone="entry.tone">
    <span class="symbol"><Icon :name="entry.icon" :size="18"/></span>
    <span class="summary">
      <span class="heading">
        <strong>{{entry.title}}</strong>
        <time>{{compact ? relativeTime(entry.time,now) : messageTime(entry.time)}}</time>
      </span>
      <span v-if="!expanded" class="excerpt">
        <span class="severity">{{toneLabels[entry.tone]}}</span>
        <span class="origin">{{entry.origin}}</span>
        <span v-if="!compact" class="snippet">{{entry.advice || entry.body}}</span>
      </span>
    </span>
  </component>
</template>
<style scoped>
.message-summary {min-width:0;--tone:var(--accent);--tint:var(--wash);position:relative;width:100%;display:flex;align-items:center;text-align:left;gap:var(--space-4);border-radius:var(--radius-control);color:var(--muted)}
button:hover {background:var(--soft)}
.message-summary[data-tone=danger] {--tone:var(--danger);--tint:var(--danger-soft)}
.message-summary[data-tone=warning] {--tone:var(--warning);--tint:var(--warning-soft)}
.message-summary[data-tone=positive] {--tone:var(--positive);--tint:var(--positive-soft)}
.symbol {display:grid;place-items:center;flex:none;background:var(--tint);color:var(--tone);height:38px;width:38px;border-radius:var(--radius-md)}
.summary {display:grid;min-width:0;flex:1;gap:var(--space-1)}
.heading,.excerpt {display:flex;gap:var(--space-2);align-items:baseline;min-width:0}
.heading {justify-content:space-between}
strong {color:var(--ink);font-size:var(--text-body);overflow-wrap:anywhere}
.excerpt {font-size:var(--text-label)}
.origin {flex:none;font-size:var(--text-caption)}
.snippet {border-left:1px solid var(--line);padding-left:var(--space-2);white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
time,.severity {font-size:var(--text-caption);flex:none}
.severity {color:var(--tone)}
.compact {gap:var(--space-3);padding:var(--space-3)}
.compact strong {font-size:var(--text-label)}
@media(max-width:560px) {
  .message-summary {gap:var(--space-2)}
  .symbol {height:32px;width:32px}
  .excerpt,strong {font-size:var(--text-caption)}
  .snippet {display:none}
  .heading strong {font-size:var(--text-label)}
  time {font-size:var(--text-xs)}
}
</style>
