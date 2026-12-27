<script setup>
import Input from './Input.vue'
import { Icon } from './Icon.js'
import { controlSizeProp } from './controlSize.js'
const query = defineModel({type:String,required:true})
defineProps({label:{type:String,required:true},placeholder:String,disabled:Boolean,controlSize:controlSizeProp})
</script>
<template>
  <div class="filter">
    <Input v-model="query" type="search" :control-size="controlSize" :disabled="disabled"
      :aria-label="label" :placeholder="placeholder || label" autocomplete="off">
      <template #prefix><Icon name="Search" :size="16"/></template>
    </Input>
  </div>
</template>
<style scoped>
.filter {min-width:0;font-size:var(--text-label)}
</style>
