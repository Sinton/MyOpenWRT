<script setup>
import { inject } from 'vue'
import { menuCommand } from './menuContext.js'
import { Icon } from './Icon.js'
const props = defineProps({
  command:{type:[String,Number],required:true}, disabled:Boolean, danger:Boolean, icon:String
})
const execute = inject(menuCommand)
function activate() {
  if (!props.disabled) { execute(props.command) }
}
</script>
<template>
  <button type="button" role="menuitem" tabindex="-1" :disabled="disabled" :class="{danger}" @click="activate">
    <Icon v-if="icon" :name="icon" :size="15"/><slot/>
  </button>
</template>
<style scoped>
button {display:flex;align-items:center;width:100%;gap:var(--space-2);padding:var(--space-2) var(--space-3);border-radius:var(--radius-sm);font-size:var(--text-label);text-align:left}
button:not(:disabled):is(:hover,:focus) {background:var(--soft);color:var(--accent);outline:none}
button.danger {color:var(--danger)}
button.danger:not(:disabled):is(:hover,:focus) {background:var(--danger-soft);color:var(--danger)}
</style>
