<script setup>
defineProps({
  tone:{type:String,default:'neutral',validator:value=>['neutral','positive','warning','danger','info'].includes(value)},
  glow:Boolean
})
</script>
<template>
  <span class="status-dot" :data-tone="tone" :class="{glow}"><i aria-hidden="true"/><slot/></span>
</template>
<style scoped>
.status-dot {display:inline-flex;align-items:center;gap:var(--space-2);--dot-color:var(--muted)}
[data-tone=positive] {--dot-color:var(--positive)}
[data-tone=warning] {--dot-color:var(--warning)}
[data-tone=danger] {--dot-color:var(--danger)}
[data-tone=info] {--dot-color:var(--accent)}
i {display:block;width:var(--status-size);height:var(--status-size);flex:none;border-radius:50%;background:var(--dot-color)}
.glow[data-tone=positive] i {box-shadow:var(--status-shadow)}
</style>
