<script setup>
import { Icon } from './Icon.js'
defineProps({selected:Boolean,disabled:Boolean,plain:Boolean})
</script>
<template>
  <button type="button" class="choice" :class="{plain}" :aria-pressed="selected" :disabled="disabled">
    <slot/>
    <slot v-if="selected && !plain" name="indicator"><Icon name="Check" :size="16"/></slot>
    <slot name="extra"/>
  </button>
</template>
<style scoped>
.choice.plain {display:block}
.choice {display:flex;align-items:center;justify-content:space-between;gap:var(--space-3);min-width:0;width:100%;text-align:left;overflow-wrap:anywhere}
.choice:not(.plain) {padding:var(--space-3);border:1px solid var(--line);border-radius:var(--control-radius)}
.choice:not(.plain):hover:enabled {background:var(--soft);color:var(--accent)}
.choice:not(.plain)[aria-pressed=true] {border-color:var(--accent);color:var(--accent);background:var(--wash)}
@media(max-width:560px) {
  .choice {gap:var(--space-2)}
}
</style>
