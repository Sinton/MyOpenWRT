<script setup>
import { computed, useId } from 'vue'
const props = defineProps({ label:{type:String,required:true}, required:Boolean, inline:Boolean, help:String, error:String })
const id = useId()
const description = id + '-description'
const control = computed(() => ({
  id, required:props.required || undefined,
  'aria-invalid':props.error ? true : undefined,
  'aria-describedby':props.error || props.help ? description : undefined
}))
</script>
<template>
  <div class="form-item" :class="{horizontal:inline}">
    <label :for="id">{{label}}<span v-if="required" aria-hidden="true"> *</span></label>
    <slot :control="control"/>
    <small v-if="error" :id="description" role="alert">{{error}}</small>
    <small v-else-if="help" :id="description">{{help}}</small>
  </div>
</template>
<style scoped>
.form-item {display:grid;gap:var(--space-2);min-width:0;overflow-wrap:anywhere}
.horizontal {grid-template-columns:var(--form-label-width,8em) minmax(0,1fr);align-items:center}
.horizontal small {grid-column:2}
label {font-size:var(--text-label);color:var(--secondary)}
span,[role=alert] {color:var(--danger)}
</style>
