<script setup>
import { Icon } from './Icon.js'
const selection = defineModel({ type:[String,Number], required:true })
defineProps({ label:{type:String,required:true}, disabled:Boolean })
</script>
<template>
  <label class="picker">
    <select v-model="selection" :aria-label="label" :disabled="disabled"><slot/></select>
    <Icon name="ChevronDown" :size="15"/>
  </label>
</template>
