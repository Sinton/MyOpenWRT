<script setup>
import { onScopeDispose, ref, watch } from 'vue'
import Button from './Button.vue'

const props = defineProps({value:{type:String,required:true},label:{type:String,required:true}})
const emit = defineEmits(['copied','failed'])
const text = ref(null)
const busy = ref(false)
const feedback = ref('')
const SUCCESS = '已复制'
const MANUAL = '请手动复制'
const FEEDBACK_MS = 2200
let timer
let generation = 0
function clear() {
  generation++
  clearTimeout(timer)
  feedback.value = ''
  busy.value = false
}
watch(()=>props.value,clear)
onScopeDispose(clear)
function selectAndCopy() {
  const selection = window.getSelection()
  if (!selection || !text.value) { return false }
  selection.selectAllChildren(text.value)
  if (!document.execCommand?.('copy')) { return false }
  selection.removeAllRanges()
  return true
}
async function copy() {
  if (!props.value || busy.value) { return }
  clear()
  const current = generation
  busy.value = true
  let copied = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(props.value)
      copied = true
    } else {
      copied = selectAndCopy()
    }
  } catch {
    if (current===generation && text.value) { window.getSelection()?.selectAllChildren(text.value) }
  }
  if (current!==generation) { return }
  busy.value = false
  feedback.value = copied ? SUCCESS : MANUAL
  emit(copied ? 'copied':'failed')
  timer = setTimeout(clear,FEEDBACK_MS)
}
</script>
<template>
  <span class="copy-text">
    <span ref="text">{{value}}</span>
    <Button v-if="value" variant="plain" :label="'复制'+label" :busy="busy"
      :icon="feedback===SUCCESS ? 'Check':'Copy'" :size="14" @click="copy"/>
    <span role="status" class="feedback-text">{{feedback}}</span>
  </span>
</template>
<style scoped>
.copy-text {display:inline-flex;align-items:center;position:relative;min-width:0;max-width:100%;gap:var(--space-1);color:var(--ink)}
.copy-text > :first-child {overflow-wrap:anywhere;user-select:all;font-variant-numeric:tabular-nums}
button {display:inline-grid;place-items:center;flex:none;color:var(--muted);width:var(--space-6);height:var(--space-6)}
button:hover,button:focus-visible {color:var(--accent)}
.feedback-text:not(:empty) {position:absolute;right:0;bottom:100%;z-index:1;white-space:nowrap;padding:var(--space-1) var(--space-2);border:1px solid var(--line);background:var(--surface);border-radius:var(--radius-sm);font-size:var(--text-caption)}
</style>
