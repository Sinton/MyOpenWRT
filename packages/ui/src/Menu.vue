<script setup>
import { provide, ref } from 'vue'
import { menuCommand } from './menuContext.js'
import { moveFocus } from './composables/useKeyboardNavigation.js'
import MenuItem from './MenuItem.vue'

defineProps({ label:{type:String,required:true}, items:Array })
const emit = defineEmits(['command'])
const list = ref(null)
provide(menuCommand,command => emit('command',command))
function enabled() {
  return Array.from(list.value.querySelectorAll('[role=menuitem]:not(:disabled)'))
}
function focus(last = false) {
  const target = enabled().at(last ? -1 : 0) ?? list.value
  target.focus()
}
function handleKey(event) {
  moveFocus(event,enabled(),document.activeElement,item => item.focus())
}
defineExpose({ focus })
</script>
<template>
  <div ref="list" role="menu" :aria-label="label" tabindex="0" @keydown="handleKey">
    <slot>
      <MenuItem v-for="item in items" :key="item.command" :command="item.command" :icon="item.icon"
        :danger="item.danger" :disabled="item.disabled">{{item.label}}</MenuItem>
    </slot>
  </div>
</template>
