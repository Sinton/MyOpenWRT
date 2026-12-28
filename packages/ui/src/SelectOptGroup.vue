<script setup>
defineProps({ label:{type:String,required:true}, disabled:Boolean })
</script>
<template>
  <div role="group" :aria-label="label" :aria-disabled="disabled || undefined">
    <div class="group-title" aria-hidden="true">{{label}}</div>
    <slot/>
  </div>
</template>
<style scoped>
.group-title {color:var(--muted);padding:var(--space-2) var(--space-3);font-size:var(--text-caption)}
[role=group]+[role=group] {border-top:1px solid var(--line);margin-top:var(--space-1)}
</style>
