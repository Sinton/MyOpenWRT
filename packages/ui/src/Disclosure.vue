<script setup>
import { ref, useId } from 'vue'
import { Icon } from './Icon.js'

const props = defineProps({label:String,summary:String,disabled:Boolean,grouped:Boolean})
const expanded = defineModel({type:Boolean,default:false})
const trigger = ref(null)
const panelId = useId()
const summaryId = panelId+'-summary'
function collapse(event) {
  if (props.grouped || props.disabled || !expanded.value || event.defaultPrevented) { return }
  event.stopPropagation()
  expanded.value = false
  trigger.value.focus({preventScroll:true})
  trigger.value.scrollIntoView({block:'nearest'})
}
</script>
<template>
  <button ref="trigger" class="disclosure" :class="{grouped}" type="button" :disabled="disabled"
    :aria-expanded="expanded" :aria-label="label" :aria-controls="panelId"
    :aria-describedby="summary && !expanded ? summaryId : undefined"
    @click="expanded=!expanded" @keydown.esc="collapse">
    <slot name="header" :expanded="expanded"><span>{{label}}</span></slot>
    <span class="indicator">
      <small v-if="summary && !expanded" :id="summaryId">{{summary}}</small>
      <span class="chevron"><Icon name="ChevronRight" :size="16"/></span>
    </span>
  </button>
  <div :id="panelId" :hidden="!expanded" @keydown.esc="collapse">
    <slot v-if="expanded"/>
  </div>
</template>
<style scoped>
.disclosure {width:100%;display:flex;align-items:center;text-align:left;gap:var(--space-2);color:var(--ink);
  min-height:var(--row-height);font-weight:var(--weight-medium);font-size:var(--text-body)}
.disclosure:not(.grouped):is(:hover:enabled,[aria-expanded=true]) {color:var(--accent)}
.indicator {margin-left:var(--disclosure-indicator-margin,auto);order:var(--disclosure-indicator-order,0);display:flex;align-items:center;gap:var(--space-2)}
.indicator small {font-weight:normal;overflow-wrap:anywhere;text-align:right}
.chevron {display:flex;flex:none;transition:transform var(--motion-fast)}
[aria-expanded=true] .chevron {transform:rotate(90deg)}
.grouped {min-height:0;justify-content:var(--disclosure-justify,space-between);font:inherit;color:var(--muted);
  padding:var(--disclosure-padding,var(--space-3));border-radius:var(--disclosure-radius,var(--radius-control));gap:var(--disclosure-gap,var(--space-2))}
.grouped:hover:enabled,.grouped[aria-expanded=true] {background:var(--soft)}
:global(.still .disclosure .chevron) {transition:none}
@media(prefers-reduced-motion:reduce) {.chevron {transition:none}}
</style>
