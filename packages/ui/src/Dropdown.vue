<script setup>
import { ref, useId, watch } from 'vue'
import Menu from './Menu.vue'
import { Icon } from './Icon.js'
import { controlSizeProp } from './controlSize.js'
import { useFloatingPosition } from './composables/useFloatingPosition.js'

const props = defineProps({
  label:{type:String,required:true}, items:Array, disabled:Boolean, controlSize:controlSizeProp
})
const emit = defineEmits(['command'])
const id = useId()
const menu = ref(null)
const { root, trigger, panel, expanded, open, close } = useFloatingPosition()
async function expand(last = false) {
  if (props.disabled) { return }
  await open()
  menu.value?.focus(last)
}
function execute(command) {
  if (!expanded.value || props.disabled) { return }
  close(true)
  emit('command',command)
}
watch(() => props.disabled,disabled => {
  if (disabled) { close() }
})
</script>
<template>
  <div ref="root" class="floating-root">
    <button ref="trigger" type="button" class="secondary inline" :data-control-size="controlSize" :aria-label="label"
      aria-haspopup="menu" :aria-expanded="expanded" :aria-controls="expanded ? id : undefined"
      :disabled="disabled || (!$slots.default && !items?.length)" @click="expanded ? close(true) : expand()"
      @keydown.down.prevent="expand()" @keydown.up.prevent="expand(true)">
      <slot name="trigger">{{label}}<Icon name="ChevronDown" :size="14"/></slot>
    </button>
    <div v-if="expanded" ref="panel" class="floating-panel"
      @keydown.esc.stop.prevent="close(true)" @keydown.tab="close(true)">
      <Menu ref="menu" :id="id" :label="label" :items="items" @command="execute">
        <template v-if="$slots.default" #default><slot/></template>
      </Menu>
    </div>
  </div>
</template>
<style scoped src="./floating.css"></style>
