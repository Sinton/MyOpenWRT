<script setup>
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import Button from './Button.vue'

const expanded = defineModel({type:Boolean,default:false})
defineProps({label:{type:String,required:true}})
const id = useId()
const trigger = ref(null)
const panel = ref(null)
const narrow = window.matchMedia('(max-width:560px)')
function place() {
  if (!expanded.value || !panel.value) { return }
  const rect = trigger.value.getBoundingClientRect()
  const style = panel.value.style
  style.setProperty('--anchor-right', Math.max(0, window.innerWidth - rect.right) + 'px')
  const roomBelow = window.innerHeight - rect.bottom
  const above = rect.top > roomBelow
  panel.value.toggleAttribute('data-above',above)
  style.setProperty('--anchor-offset',(above ? window.innerHeight - rect.top : rect.bottom) + 'px')
}
function outside(event) {
  if (!panel.value.contains(event.target) && !trigger.value.contains(event.target)) { close(false) }
}
function close(restore = true) {
  expanded.value = false
  if (restore) { trigger.value?.focus({preventScroll:true}) }
}
function reposition() {
  if (!panel.value) { return }
  panel.value.close()
  if (narrow.matches) { panel.value.showModal() }
  else { panel.value.show() }
  place()
  panel.value.focus({preventScroll:true})
}
function unbind() {
  document.removeEventListener('pointerdown',outside,true)
  document.removeEventListener('focusin',outside)
  window.removeEventListener('resize',place)
  window.removeEventListener('scroll',place)
  narrow.removeEventListener('change',reposition)
}
watch(expanded,async visible => {
  unbind()
  if (!visible) {
    panel.value?.close()
    return
  }
  await nextTick()
  if (!expanded.value || !panel.value) { return }
  reposition()
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('focusin',outside)
  window.addEventListener('resize',place)
  window.addEventListener('scroll',place)
  narrow.addEventListener('change',reposition)
},{immediate:true})
onBeforeUnmount(unbind)
</script>
<template>
  <div class="popover">
    <button class="icon" type="button" ref="trigger" :aria-label="label" aria-haspopup="dialog"
      :aria-expanded="expanded" :aria-controls="id" @click="expanded=!expanded">
      <slot name="trigger"/>
    </button>
    <dialog ref="panel" :id="id" tabindex="-1" :aria-label="label" @cancel.prevent="close()"
      @keydown.esc.stop.prevent="close()" @click.self="close()">
      <section v-if="expanded">
        <div class="row panel-head">
          <h2>{{label}}</h2>
          <slot name="actions"/>
          <Button variant="icon" icon="X" label="关闭" @click="close()"/>
        </div>
        <slot :close="close"/>
      </section>
    </dialog>
  </div>
</template>
<style scoped>
.popover {position:relative}
.popover dialog {
  --panel-width:min(392px,calc(100vw - var(--space-6)));
  --offset:calc(var(--anchor-offset) + var(--space-2));
  position:fixed;
  inset:auto;
  right:clamp(var(--space-3),var(--anchor-right),calc(100vw - var(--panel-width) - var(--space-3)));
  top:var(--offset);
  margin:0;
  max-height:min(75dvh,calc(100dvh - var(--offset) - var(--space-4)));
  width:var(--panel-width);
  box-shadow:var(--dropdown-shadow);
  z-index:8;
  overscroll-behavior:contain;
  outline:none
}
@media(min-width:561px) {
  .popover dialog[data-above] {top:auto;bottom:var(--offset)}
}
.panel-head {padding:var(--space-3) var(--space-4);border-bottom:1px solid var(--line)}
h2 {margin-right:auto}
@media(max-width:560px) {
  .popover dialog {inset:auto 0 0;width:100%;max-width:none;max-height:82dvh;border-radius:var(--radius-card) var(--radius-card) 0 0;padding-bottom:env(safe-area-inset-bottom)}
}
</style>
