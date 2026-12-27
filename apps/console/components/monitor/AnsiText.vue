<script setup>
defineProps({segments:{type:Array,required:true}})
</script>
<template>
  <template v-for="(segment,index) in segments" :key="index">
    <span v-if="segment.cls" :class="segment.cls">{{segment.text}}</span>
    <template v-else>{{segment.text}}</template>
  </template>
</template>
<style scoped>
.ansi-bold {font-weight:var(--weight-bold)}
.ansi-dim,.ansi-muted {color:var(--muted)}
.ansi-red {color:var(--danger);font-weight:var(--weight-medium)}
.ansi-green {color:var(--positive)}
.ansi-yellow {color:var(--warning)}
.ansi-blue {color:var(--accent)}
.ansi-magenta {color:var(--violet)}
.ansi-cyan {color:var(--teal)}
.ansi-bg-red {background:var(--danger-soft);color:var(--danger);border-radius:var(--radius-sm);padding-inline:var(--space-1)}
.ansi-bg-green {background:var(--positive-soft);color:var(--positive);border-radius:var(--radius-sm);padding-inline:var(--space-1)}
.ansi-bg-yellow {background:var(--warning-soft);color:var(--warning);border-radius:var(--radius-sm);padding-inline:var(--space-1)}
.ansi-bg-blue {background:var(--wash);color:var(--accent);border-radius:var(--radius-sm);padding-inline:var(--space-1)}
</style>
