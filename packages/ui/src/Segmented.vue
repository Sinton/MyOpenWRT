<script setup>
import { controlSizeProp } from './controlSize.js'
defineProps({
  controlSize:controlSizeProp, inline:Boolean,
  label:{type:String,required:true},
  options:{type:Array,required:true},
  modelValue:{type:String,required:true},
  disabled:Boolean
})
defineEmits(['update:modelValue'])
</script>
<template>
  <div :data-control-size="controlSize" class="segments" :class="{inlineMode:inline}" role="group" :aria-label="label">
    <button type="button" v-for="option in options" :key="option.value" :disabled="disabled || option.disabled"
      :aria-pressed="option.value===modelValue" @click="$emit('update:modelValue',option.value)">
      {{option.label}}
    </button>
  </div>
</template>
<style scoped>
.segments.inlineMode {margin:0}
.segments button {height:var(--item-height,var(--segment-height));white-space:nowrap}
@media(max-width:770px) {
  .inlineMode button {font-size:var(--text-caption)}
}
</style>
