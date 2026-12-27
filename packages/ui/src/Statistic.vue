<script setup>
import { Icon } from './Icon.js'
defineProps({label:{type:String,required:true},value:[String,Number],icon:String,unit:String,description:String})
</script>
<template>
  <div class="statistic" :class="{detailed:description || $slots.description}">
    <span class="inline"><Icon v-if="icon" :name="icon"/>{{label}}<slot name="extra"/></span>
    <div class="value">
      <strong><slot name="value">{{value ?? '—'}}</slot><small v-if="unit && value!==null && value!==undefined">{{unit}}</small></strong>
      <small v-if="description || $slots.description"><slot name="description">{{description}}</slot></small>
    </div>
  </div>
</template>
<style scoped>
.statistic {min-width:0;text-align:center}
.inline {justify-content:center;color:var(--secondary);font-size:var(--text-label)}
.value {margin-top:var(--space-2)}
strong {display:block;font-size:var(--text-value);letter-spacing:-.4px;overflow-wrap:anywhere}
strong small {font-size:var(--text-body);margin-left:2px;color:inherit}
.detailed {text-align:left}
.detailed .inline {justify-content:flex-start}
.detailed .value {display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;
  gap:var(--space-1);margin:var(--space-1) 0 var(--space-2)}
.detailed strong {font-weight:var(--weight-medium)}
@media(max-width:1240px) {
  .value>small {font-size:var(--text-xs)}
}
@media(max-width:1080px) {
  .value>small {flex-basis:100%}
}
@media(min-width:561px) and (max-width:770px) {
  .value>small {flex-basis:auto}
}
@media(max-width:560px) {
  .statistic:not(.detailed) strong {font-size:var(--text-title)}
  .inline {font-size:var(--text-xs);gap:var(--space-1)}
  .inline :deep(svg) {width:14px}
  .detailed .inline {font-size:var(--text-caption)}
}
@media(max-width:380px) {
  .statistic:not(.detailed) strong {font-size:var(--text-body)}
}
</style>
