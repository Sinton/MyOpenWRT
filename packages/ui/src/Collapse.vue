<script setup>
import { provide, ref } from 'vue'
import { collapseKey } from './collapseContext.js'

const root = ref(null)
const active = defineModel({type:String,required:true})
function toggle(name) {
  active.value = active.value===name ? '' : name
}
function focusActive() {
  const trigger = root.value?.querySelector('button.disclosure[aria-expanded=true]')
  trigger?.focus({preventScroll:true})
  trigger?.scrollIntoView({block:'center'})
}
defineExpose({focusActive})
provide(collapseKey,{active,toggle})
</script>
<template>
  <div ref="root"><slot/></div>
</template>
