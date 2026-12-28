<script setup>
import SelectControl from './internal/SelectControl.vue'
import { readSelectOptions, selectProps } from './selectOptions.js'

const props = defineProps(selectProps)
const selected = defineModel({type:[String,Number],required:true})
</script>
<template>
  <SelectControl v-model="selected" v-bind="props" :options="options ?? readSelectOptions($slots.default?.())">
    <template v-if="$slots.option" #option="scope"><slot name="option" v-bind="scope"/></template>
  </SelectControl>
</template>
