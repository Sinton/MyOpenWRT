<script setup>
import { Icon } from './Icon.js'
const icons = {error:'CircleAlert',warning:'TriangleAlert',info:'Info',success:'CircleCheck'}
defineProps({type:{type:String,default:'info',validator:value=>['error','warning','info','success'].includes(value)}})
</script>
<template>
  <div class="alert" :data-type="type" :role="type==='error' || type==='warning' ? 'alert':'status'">
    <Icon :name="icons[type]" :size="16"/>
    <span><slot/></span>
    <slot name="action"/>
  </div>
</template>
<style scoped>
.alert {display:flex;align-items:center;gap:var(--space-2);color:var(--accent);font-size:var(--text-label);line-height:1.6}
span {flex:1;min-width:0;overflow-wrap:anywhere}
[data-type=error] {color:var(--danger)}
[data-type=warning] {color:var(--warning)}
[data-type=success] {color:var(--positive)}
</style>
