<script setup>
import { Icon } from './Icon.js'
import Skeleton from './Skeleton.vue'
defineProps({
  block:Boolean, icon:String,
  state: { type:String, default:'empty', validator:value => ['loading','empty','error'].includes(value) }
})
const icons = { empty:'Inbox', error:'CircleAlert' }
</script>
<template>
  <div v-if="state==='loading'" class="feedback-skeleton" :class="{block}">
    <Skeleton :variant="block ? 'card' : 'lines'" :rows="block ? 4 : 3"><slot/></Skeleton>
  </div>
  <div v-else class="feedback" :class="{block}" :role="state==='error' ? 'alert' : 'status'" :data-state="state">
    <Icon :name="icon || icons[state]" :size="block ? 26 : 18"/><span class="content"><slot/></span><slot name="action"/>
  </div>
</template>
<style scoped>
.feedback {display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:var(--space-2);padding:var(--space-6) var(--space-2);color:var(--muted);font-size:var(--text-label)}
.feedback.block {flex-direction:column;min-height:var(--feedback-height);gap:var(--space-3);text-align:center;overflow-wrap:anywhere}
.block .content {display:grid;gap:var(--space-2);max-width:100%}
.feedback[data-state=error] {color:var(--danger)}
.feedback-skeleton {width:100%;padding:var(--space-3) var(--space-2)}
.feedback-skeleton.block {display:flex;align-items:center;min-height:var(--feedback-height);padding:var(--space-4) var(--space-2)}
</style>
