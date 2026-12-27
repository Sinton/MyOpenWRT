<script setup>
import Badge from './Badge.vue'
const active = defineModel({type:Boolean, required:true})
defineProps({ count:Number, disabled:Boolean })
</script>
<template>
  <button type="button" :disabled="disabled" :aria-pressed="active" @click="active = !active">
    <slot/><Badge v-if="count" :count="count"/>
  </button>
</template>
<style scoped>
button {display:inline-flex;align-items:center;justify-content:center;gap:var(--space-1);height:var(--control-size);padding-inline:var(--space-3);border-radius:var(--control-radius);font-size:var(--text-label);font-weight:var(--weight-medium);color:var(--secondary);background:var(--soft);border:1px solid transparent;white-space:nowrap}
button:hover {color:var(--ink);border-color:var(--line)}
button[aria-pressed=true] {color:var(--accent);background:var(--wash);border-color:var(--accent)}
button[aria-pressed=true] .badge {background:var(--surface)}
@media(max-width:770px) {
  button {font-size:var(--text-caption);padding-inline:var(--space-2)}
}
</style>
