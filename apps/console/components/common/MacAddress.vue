<script setup>
import { CopyText } from '@myopenwrt/ui'
defineProps({value:String,label:{type:String,default:'MAC 地址'}})
</script>
<template>
  <CopyText v-if="value" class="mac-address" :value="value.toUpperCase()" :label="label"/>
  <span v-else>未获取</span>
</template>
<style scoped>
.mac-address {font-size:var(--text-label);letter-spacing:.01em}
@media(max-width:560px) {
  .mac-address {font-size:var(--text-caption);letter-spacing:normal}
}
</style>
