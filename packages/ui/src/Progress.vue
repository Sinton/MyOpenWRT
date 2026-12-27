<script setup>
import { computed } from 'vue'
const props = defineProps({
  label:{type:String,required:true}, value:Number,
  tone:{type:String,default:'accent',validator:value=>['accent','teal','violet','positive','warning','danger'].includes(value)},
  compact:Boolean, showValue:Boolean
})
const MAX = 100
const progress = computed(()=>Number.isFinite(props.value) ? Math.max(0,Math.min(MAX,props.value)) : undefined)
</script>
<template>
  <span v-if="showValue" class="row progress-caption">
    {{label}}<strong>{{progress===undefined ? '—' : progress+'%'}}</strong>
  </span>
  <span class="track" :class="{'track-small':compact}" :data-tone="tone" role="progressbar"
    :aria-label="label" :aria-valuenow="progress">
    <b v-if="progress!==undefined" :style="{width:progress+'%'}"/>
  </span>
</template>
<style scoped>
.progress-caption {margin-bottom:var(--space-2);font-size:var(--text-label);color:var(--secondary)}
.progress-caption strong {color:var(--ink)}
.track-small {height:var(--track-compact-height)}
[data-tone=teal] b {background:var(--teal)}
[data-tone=violet] b {background:var(--violet)}
[data-tone=positive] b {background:var(--positive)}
[data-tone=warning] b {background:var(--warning)}
[data-tone=danger] b {background:var(--danger)}
</style>
