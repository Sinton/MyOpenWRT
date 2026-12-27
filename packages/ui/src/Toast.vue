<script setup>
defineProps({alert:Boolean})
</script>
<template>
  <div class="notice" :role="alert ? 'alert':'status'"><slot/></div>
</template>
<style scoped>
.notice {position:fixed;left:50%;bottom:calc(var(--space-7) + env(safe-area-inset-bottom));transform:translateX(-50%);padding:var(--space-3) var(--space-5);border-radius:var(--radius-md);color:var(--surface);background:var(--ink);box-shadow:var(--raised);z-index:var(--layer-toast);width:max-content;max-width:calc(100vw - var(--space-6));overflow-wrap:anywhere}
</style>
