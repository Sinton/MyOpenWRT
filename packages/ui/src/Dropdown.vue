<script setup>
import { controlSizeProp } from './controlSize.js'
import { computed, ref, useId, watch, onBeforeUnmount } from 'vue'
import { Icon } from './Icon.js'

const props = defineProps({
  controlSize:controlSizeProp,
  label: { type:String, required:true },
  options: { type:Array, required:true },
  disabled: Boolean,
  block: Boolean,
  placeholder: { type:String, default:'请选择' }
})
const selected = defineModel({ type:[String,Number],required:true })
const root = ref(null)
const expanded = ref(false)
const active = ref(null)
const id = useId()
const available = computed(() => props.options.filter(option => !option.disabled))
const current = computed(() => props.options.find(option => option.value===selected.value))
const blocked = computed(() => props.disabled || !available.value.length)
const optionId = value => id + '-' + encodeURIComponent(String(value))
const position = ref({})
const anchor = ref(null)
function place() {
  const box = root.value.getBoundingClientRect()
  const below = window.innerHeight - box.bottom
  const above = below < box.height * (props.options.length + 1) && box.top > below
  const left = box.right < window.innerWidth - box.left
  position.value = { above, left }
  if (root.value.closest('dialog')) {
    // 在弹窗内按视口定位，避免菜单被滚动容器裁切。
    anchor.value = {
      '--menu-x': (left ? box.left : window.innerWidth - box.right) + 'px',
      '--menu-y': (above ? window.innerHeight - box.top : box.bottom) + 'px',
      '--trigger-width': box.width + 'px'
    }
  }
}
function outside(event) {
  if (!root.value?.contains(event.target)) { close() }
}
function close() {
  expanded.value = false
  document.removeEventListener('pointerdown',outside,true)
  window.removeEventListener('resize',place)
  window.removeEventListener('scroll',place,true)
  anchor.value = null
}
function open() {
  if (blocked.value) { return }
  place()
  if (anchor.value) {
    window.addEventListener('resize',place)
    window.addEventListener('scroll',place,true)
  }
  active.value = available.value.find(item => item.value===selected.value)?.value ?? available.value[0].value
  expanded.value = true
  document.addEventListener('pointerdown',outside,true)
}
function choose(option) {
  if (!option || option.disabled || blocked.value) { return }
  selected.value = option.value
  close()
}
function handleKey(event) {
  const key = event.key
  if (key==='Escape' && expanded.value) {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (!['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(key)) { return }
  event.preventDefault()
  if (!expanded.value) {
    open()
    if (key!=='Home' && key!=='End') { return }
  }
  const items = available.value
  const index = items.findIndex(item => item.value===active.value)
  if (key==='Enter' || key===' ') {
    choose(items[index])
    return
  }
  const positions = { ArrowDown:index+1, ArrowUp:index-1, Home:0, End:items.length-1 }
  active.value = items[(positions[key]+items.length)%items.length].value
}
watch([available,blocked],() => {
  if (blocked.value || !available.value.some(option => option.value===active.value)) { close() }
})
watch(active,value => {
  if (expanded.value) { document.getElementById(optionId(value))?.scrollIntoView({block:'nearest'}) }
},{flush:'post'})
onBeforeUnmount(close)
</script>
<template>
  <div :data-control-size="controlSize" class="dropdown" :class="{block}" ref="root">
    <button type="button" role="combobox" :disabled="blocked" :aria-label="label" aria-haspopup="listbox"
      :aria-expanded="expanded" :aria-controls="expanded ? id : undefined"
      :aria-activedescendant="expanded ? optionId(active) : undefined" @keydown="handleKey"
      @click="expanded ? close() : open()" @blur="close">
      <span>{{current?.label ?? placeholder}}</span><Icon name="ChevronDown" :size="14"/>
    </button>
    <div v-if="expanded" :id="id" role="listbox" :aria-label="label" :class="[position,{anchored:anchor}]" :style="anchor" @mousedown.prevent>
      <div v-for="option in options" role="option" :key="option.value" :id="optionId(option.value)"
        :aria-selected="option.value===selected" :aria-disabled="!!option.disabled"
        :class="{active:option.value===active}" @pointermove="!option.disabled && (active=option.value)" @click="choose(option)">
        <span>{{option.label}}</span><Icon v-if="option.value===selected" name="Check" :size="14"/>
      </div>
    </div>
  </div>
</template>
<style scoped>
.dropdown {position:relative;flex-shrink:0;font-size:var(--text-caption);color:var(--secondary)}
button svg,[role=option] svg {flex-shrink:0}
.block,.block button {min-width:0;width:100%}
.block button span {overflow:hidden;text-overflow:ellipsis}
.block [role=option] span {white-space:normal;overflow-wrap:anywhere}
.block [role=listbox] {width:var(--trigger-width,100%);min-width:0}
button,[role=option] {display:flex;align-items:center;justify-content:space-between;gap:var(--space-2);padding:0 var(--space-3);white-space:nowrap;min-height:var(--item-height,var(--dropdown-height))}
button {border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--soft);color:inherit}
[data-control-size] button {font-size:var(--text-label);border-radius:var(--control-radius)}
button:hover,button[aria-expanded=true] {border-color:var(--accent)}
button[aria-expanded=true] svg {transform:rotate(180deg)}
[role=listbox] {position:absolute;right:0;top:calc(100% + var(--space-1));z-index:3;min-width:max(var(--trigger-width,100%),var(--dropdown-width));padding:var(--space-1);background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-md);box-shadow:var(--dropdown-shadow);max-height:32vh;overflow:auto}
[role=listbox].above {top:auto;bottom:calc(100% + var(--space-1))}
[role=listbox].left {right:auto;left:0}
[role=listbox].anchored {position:fixed;right:var(--menu-x);top:calc(var(--menu-y) + var(--space-1))}
[role=listbox].above.anchored {top:auto;bottom:calc(var(--menu-y) + var(--space-1))}
[role=listbox].left.anchored {right:auto;left:var(--menu-x)}
[role=option] {border-radius:var(--radius-sm);cursor:pointer;gap:var(--space-4)}
[role=option].active {background:var(--soft)}
[role=option][aria-selected=true] {color:var(--accent)}
[role=option][aria-disabled=true] {opacity:.5;cursor:not-allowed}
@media(max-width:560px){
  [data-control-size] button {font-size:var(--text-caption)}
  button {padding-inline:var(--space-2);gap:var(--space-1)}
}
</style>
