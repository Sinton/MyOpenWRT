<script setup>
import { controlSizeProp } from './controlSize.js'
import { Icon } from './Icon.js'
defineProps({
  variant: { type:String, default:'secondary', validator:value => ['primary','secondary','link','icon','plain'].includes(value) },
  type: { type:String, default:'button' },
  controlSize:controlSizeProp, disabled: Boolean, busy: Boolean,
  icon: String, size: Number, label: String
})
</script>
<template>
  <button :data-control-size="controlSize" :type="type" :class="variant" :aria-label="label" :disabled="disabled || busy" :aria-busy="busy || undefined">
    <Icon v-if="icon" :name="icon" :size="size"/><slot/>
  </button>
</template>
