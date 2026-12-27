<script setup>
import { nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { Icon } from './Icon.js'
defineProps({text:{type:String,required:true},label:{type:String,required:true}})
const id = useId()
const anchor = ref(null)
const tip = ref(null)
const visible = ref(false)
const edge = 12
const gap = 8
function place() {
  if (!tip.value || !anchor.value) { return }
  const rect = anchor.value.getBoundingClientRect()
  const {width,height} = tip.value.getBoundingClientRect()
  const center = rect.left + (rect.width-width)/2
  const left = Math.max(edge,Math.min(center,window.innerWidth-width-edge))
  const above = rect.top-height-gap
  const preferred = above>=edge ? above : rect.bottom+gap
  const top = Math.max(edge,Math.min(preferred,window.innerHeight-height-edge))
  Object.assign(tip.value.style,{left:left+'px',top:top+'px'})
}
function show() {
  visible.value = true
  nextTick(place)
  window.addEventListener('resize',place)
  window.addEventListener('scroll',place,true)
}
function hide() {
  visible.value = false
  window.removeEventListener('resize',place)
  window.removeEventListener('scroll',place,true)
}
onBeforeUnmount(hide)
</script>
<template>
  <button type="button" ref="anchor" :aria-label="label" :aria-describedby="id"
    @mouseenter="show" @mouseleave="hide" @focus="show" @blur="hide" @click="show" @keydown.esc.stop="hide">
    <slot><Icon name="Info" :size="14"/></slot>
  </button>
  <Teleport defer to=".shell">
    <span v-show="visible" :id="id" ref="tip" role="tooltip">{{text}}</span>
  </Teleport>
</template>
<style scoped>
button {display:inline-flex;min-width:var(--space-5);min-height:var(--space-5);align-items:center;justify-content:center;color:var(--muted);border-radius:var(--radius-sm)}
button:hover,button:focus-visible {color:var(--accent)}
[role=tooltip] {position:fixed;z-index:var(--layer-toast);max-width:min(18rem,calc(100vw - var(--space-6)));pointer-events:none;
  color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-control);box-shadow:var(--dropdown-shadow);
  padding:var(--space-2) var(--space-3);font-size:var(--text-caption);line-height:1.6;overflow-wrap:anywhere}
</style>
