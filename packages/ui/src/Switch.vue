<script setup>
defineProps({ label: { type: String, required: true }, checked: Boolean, disabled: Boolean })
defineEmits(['toggle'])
</script>
<template>
  <button type="button" class="toggle" role="switch" :aria-label="label" :aria-checked="checked"
    :disabled="disabled" @click="$emit('toggle', !checked)"><span/></button>
</template>
