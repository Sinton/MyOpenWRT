<script setup>
import { computed, ref, useId, watch } from 'vue'
import { Icon } from '../Icon.js'
import SelectOption from '../SelectOption.vue'
import SelectOptGroup from '../SelectOptGroup.vue'
import { filterOptions, selectProps } from '../selectOptions.js'
import { useFloatingPosition } from '../composables/useFloatingPosition.js'
import { moveFocus } from '../composables/useKeyboardNavigation.js'

const props = defineProps(selectProps)
const selected = defineModel({type:[String,Number],required:true})
const { root, trigger, panel, expanded, open, close, place } = useFloatingPosition()
const id = useId()
const query = ref('')
const active = ref(null)
const rows = computed(() => filterOptions(props.options,query.value))
const available = computed(() => rows.value.flatMap(row => {
  if (row.disabled) { return [] }
  return (row.options ?? [row]).filter(item => !item.disabled).map(item => item.value)
}))
const current = computed(() => props.options.flatMap(row => row.options ?? [row]).find(item => item.value === selected.value))
const caption = computed(() => {
  if (props.loading) { return '加载中…' }
  if (!props.options.some(row => !row.options || row.options.length)) { return '暂无选项' }
  return current.value?.label ?? props.placeholder
})
const blocked = computed(() => props.disabled || props.loading ||
  !props.options.some(row => !row.disabled && (!row.options || row.options.some(item => !item.disabled))))
const optionId = value => id + '-' + typeof value + '-' + encodeURIComponent(String(value))
const attributes = computed(() => ({
  role:'combobox', disabled:blocked.value, 'aria-label':props.label, 'aria-haspopup':'listbox',
  'aria-expanded':expanded.value, 'aria-controls':expanded.value ? id : undefined,
  'aria-busy':props.loading || undefined,
  'aria-activedescendant':expanded.value && active.value != null ? optionId(active.value) : undefined
}))
function resetActive() {
  active.value = available.value.includes(selected.value) ? selected.value : available.value[0]
}
function expand() {
  if (blocked.value || expanded.value) { return }
  resetActive()
  open()
}
function choose(value) {
  if (blocked.value || !available.value.includes(value)) { return }
  selected.value = value
  close(true)
}
function handleKey(event) {
  if (event.isComposing) { return }
  const key = event.key
  if (key === 'Escape' && expanded.value) {
    event.preventDefault()
    event.stopPropagation()
    close(true)
    return
  }
  if (key === 'Tab') {
    close()
    return
  }
  if (props.searchable && [' ','Home','End'].includes(key)) { return }
  if (['Enter',' '].includes(key)) {
    event.preventDefault()
    if (expanded.value) { choose(active.value) }
    else { expand() }
    return
  }
  if (!expanded.value && ['ArrowDown','ArrowUp'].includes(key)) {
    event.preventDefault()
    expand()
    return
  }
  if (key === 'Home' || key === 'End') { expand() }
  moveFocus(event,available.value,active.value,value => { active.value = value })
}
watch(expanded,visible => {
  if (!visible) { query.value = '' }
})
watch([available,blocked],() => {
  if (blocked.value) { close() }
  else if (!available.value.includes(active.value)) { resetActive() }
})
watch(rows,place,{flush:'post'})
watch([active,expanded],() => {
  if (!expanded.value || active.value == null) { return }
  const option = document.getElementById(optionId(active.value))
  const list = panel.value
  if (!option || !list) { return }
  const top = option.offsetTop
  const bottom = top + option.offsetHeight
  if (top < list.scrollTop) { list.scrollTop = top }
  else if (bottom > list.scrollTop + list.clientHeight) { list.scrollTop = bottom - list.clientHeight }
},{flush:'post'})
</script>
<template>
  <div class="floating-root" :class="{block}" ref="root" :data-control-size="controlSize" @keydown="handleKey">
    <template v-if="searchable">
      <input ref="trigger" v-bind="attributes" v-model="query" autocomplete="off" aria-autocomplete="list"
        :placeholder="caption" @input="expand" @click="expand">
      <Icon class="arrow" name="ChevronDown" :size="14"/>
    </template>
    <button v-else ref="trigger" type="button" v-bind="attributes" @click="expanded ? close() : expand()">
      <span>{{caption}}</span><Icon name="ChevronDown" :size="14"/>
    </button>
    <div v-if="expanded" ref="panel" :id="id" class="floating-panel" role="listbox" :aria-label="label" @mousedown.prevent>
      <component v-for="row in rows" :key="row.options ? 'group:' + row.label : optionId(row.value)"
        :is="row.options ? SelectOptGroup : 'div'" v-bind="row.options ? {label:row.label,disabled:row.disabled} : {}">
        <SelectOption v-for="option in row.options ?? [row]" :key="option.value" :id="optionId(option.value)"
          :value="option.value" :label="option.label" :disabled="row.disabled || option.disabled"
          :active="option.value === active" :selected="option.value === selected"
          @pointermove="!row.disabled && !option.disabled && (active=option.value)" @click="choose(option.value)">
          <slot name="option" :option="option" :selected="option.value === selected">
            <component v-if="typeof option.content === 'function'" :is="option.content"/>
            <template v-else>{{option.label}}</template>
          </slot>
        </SelectOption>
      </component>
      <div v-if="!rows.length" class="no-options" role="option" aria-disabled="true">没有匹配的选项</div>
    </div>
  </div>
</template>
<style scoped src="../floating.css"></style>
<style scoped>
.block,.block button,.block input {min-width:0;width:100%}
.block .floating-panel {width:var(--trigger-width);min-width:0}
button,input {display:flex;align-items:center;justify-content:space-between;gap:var(--space-2);padding:0 var(--space-3);white-space:nowrap;min-height:var(--item-height,var(--dropdown-height));border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--soft);color:inherit;font:inherit}
button span {overflow:hidden;text-overflow:ellipsis}
input {padding-right:var(--space-8)}
input::placeholder {color:inherit}
input:focus {border-color:var(--accent);outline:2px solid var(--wash);outline-offset:1px}
input:disabled {opacity:.55;cursor:not-allowed}
.arrow {position:absolute;right:var(--space-3);top:50%;translate:0 -50%;pointer-events:none}
[data-control-size] :is(button,input) {font-size:var(--text-label);border-radius:var(--control-radius)}
:is(button,input):hover,[aria-expanded=true] {border-color:var(--accent)}
button[aria-expanded=true] svg,input[aria-expanded=true]+svg {transform:rotate(180deg)}
.no-options {padding:var(--space-2);text-align:center;color:var(--muted)}
@media(max-width:560px){
  [data-control-size] :is(button,input) {font-size:var(--text-caption)}
  button {padding-inline:var(--space-2);gap:var(--space-1)}
}
</style>
