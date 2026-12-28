<script setup>
import { Icon } from './Icon.js'
defineProps({
  value:{type:[String,Number],required:true}, label:String, disabled:Boolean, selected:Boolean, active:Boolean
})
</script>
<template>
  <div role="option" :aria-selected="selected" :aria-disabled="disabled" :class="{active}">
    <span><slot>{{label ?? value}}</slot></span>
    <Icon v-if="selected" name="Check" :size="14"/>
  </div>
</template>
<style scoped>
[role=option] {display:flex;align-items:center;justify-content:space-between;gap:var(--space-4);padding:0 var(--space-3);min-height:var(--item-height,var(--dropdown-height));border-radius:var(--radius-sm);cursor:pointer;overflow-wrap:anywhere}
[role=option].active {background:var(--soft)}
[role=option][aria-selected=true] {color:var(--accent)}
[role=option][aria-disabled=true] {opacity:.5;cursor:not-allowed}
</style>
