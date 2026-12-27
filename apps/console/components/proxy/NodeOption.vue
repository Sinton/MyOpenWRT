<script setup>
import { SelectableItem } from '@myopenwrt/ui'
defineProps({node:{type:Object,required:true},delay:{type:Object,required:true},selected:Boolean,disabled:Boolean})
</script>
<template>
  <SelectableItem :selected="selected" :disabled="disabled || node.supported===false">
    <strong>{{node.name}}</strong>
    <small>{{node.type}}</small>
    <template #extra><small v-if="node.supported===false">不兼容</small><small v-else :class="delay.cls">{{delay.text}}</small></template>
  </SelectableItem>
</template>
<style scoped>
strong {font-size:var(--text-body);font-weight:var(--weight-medium)}
@media(max-width:770px) {
  small {font-size:var(--text-xs)}
}
</style>
