<script setup>
import { controlSizeProp } from './controlSize.js'
defineOptions({inheritAttrs:false})
defineProps({multiline:Boolean,controlSize:controlSizeProp})
const text = defineModel({type:String})
</script>
<template>
  <textarea v-if="multiline" v-model="text" class="text-input" v-bind="$attrs"/>
  <span v-else-if="$slots.prefix || $slots.suffix" class="affix" :data-control-size="controlSize">
    <span v-if="$slots.prefix" class="prefix"><slot name="prefix"/></span>
    <input v-model="text" class="text-input" v-bind="$attrs">
    <span v-if="$slots.suffix" class="suffix"><slot name="suffix"/></span>
  </span>
  <input v-else v-model="text" class="text-input" :data-control-size="controlSize" v-bind="$attrs">
</template>
<style scoped>
.text-input {display:block;background:var(--input-background,var(--soft));color:var(--ink);font:inherit;min-width:0;width:100%;border:1px solid var(--line);border-radius:var(--control-radius);padding:var(--space-3)}
.text-input::placeholder {color:var(--muted)}
.text-input:focus {border-color:var(--accent);outline:2px solid var(--wash);outline-offset:1px}
.text-input:disabled {opacity:.55;cursor:not-allowed}
textarea {resize:vertical}
input {height:var(--item-height,auto)}
input[data-control-size],.affix[data-control-size] input {padding-block:0}
.text-input[aria-invalid=true] {border-color:var(--danger)}
.affix {display:block;position:relative;min-width:0}
.prefix,.suffix {position:absolute;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none}
.prefix {left:var(--space-3)}
.suffix {right:var(--space-3)}
.prefix+input {padding-left:calc(var(--space-5) * 2)}
input:has(+.suffix) {padding-right:calc(var(--space-5) * 2)}
</style>
