import { nextTick, onBeforeUnmount, ref } from 'vue'

export function useFloatingPosition() {
  const root = ref(null)
  const trigger = ref(null)
  const panel = ref(null)
  const expanded = ref(false)
  function place() {
    if (!expanded.value || !panel.value) { return }
    const box = trigger.value.getBoundingClientRect()
    const menu = panel.value
    const fixed = Boolean(root.value.closest('dialog'))
    menu.toggleAttribute('data-fixed',fixed)
    menu.style.setProperty('--trigger-width',box.width + 'px')
    const below = window.innerHeight - box.bottom
    const gap = parseFloat(getComputedStyle(menu).marginTop)
    const above = below < menu.offsetHeight + gap && box.top > below
    const left = box.right < window.innerWidth - box.left
    const preferred = left ? box.left : box.right - menu.offsetWidth
    const x = Math.max(0,Math.min(preferred,window.innerWidth - menu.offsetWidth))
    menu.toggleAttribute('data-above',above)
    menu.style.setProperty('--menu-x',(fixed ? x : x - box.left) + 'px')
    if (fixed) {
      menu.style.setProperty('--menu-y',(above ? window.innerHeight - box.top : box.bottom) + 'px')
    }
  }
  function outside(event) {
    if (!root.value?.contains(event.target)) { close() }
  }
  function close(restore = false) {
    expanded.value = false
    document.removeEventListener('pointerdown',outside,true)
    document.removeEventListener('focusin',outside)
    window.removeEventListener('resize',place)
    window.removeEventListener('scroll',place,true)
    if (restore) { trigger.value?.focus({preventScroll:true}) }
  }
  async function open() {
    expanded.value = true
    await nextTick()
    if (!expanded.value) { return }
    place()
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside)
    window.addEventListener('resize',place)
    window.addEventListener('scroll',place,true)
  }
  onBeforeUnmount(() => close())
  return { root, trigger, panel, expanded, open, close, place }
}
