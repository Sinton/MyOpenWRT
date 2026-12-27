<script setup>
import { computed, inject } from 'vue'
import { collapseKey } from './collapseContext.js'
import Disclosure from './Disclosure.vue'

const props = defineProps({name:{type:String,required:true},disabled:Boolean})
const {active,toggle} = inject(collapseKey)
const expanded = computed(()=>active.value===props.name)
</script>
<template>
  <Disclosure grouped :model-value="expanded" :disabled="disabled" @update:model-value="toggle(name)">
    <template #header="state"><slot name="header" v-bind="state"/></template>
    <slot/>
  </Disclosure>
</template>
