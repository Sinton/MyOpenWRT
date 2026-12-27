<script setup>
defineProps({label:{type:String,required:true},local:Boolean})
defineEmits(['dismiss'])
</script>
<template>
  <button type="button" class="shade" :class="{local}" :aria-label="label" @click="$emit('dismiss')"/>
</template>
<style scoped>
.shade {position:fixed;inset:0;z-index:var(--layer-mask)}
.local {position:absolute;border-radius:inherit}
</style>
