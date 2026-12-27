<script setup>
defineProps({
  count: { type: Number, required: true },
  max: { type: Number, default: 99 }
})
</script>
<template>
  <span v-if="count > 0" class="badge">{{count > max ? max + '+' : count}}</span>
</template>
<style scoped>
.badge {display:inline-grid;place-items:center;min-width:1.65em;height:1.65em;padding-inline:var(--space-1);border-radius:1em;font-size:var(--text-xs);line-height:1;font-weight:var(--weight-bold);background:var(--wash);color:var(--accent)}
</style>
