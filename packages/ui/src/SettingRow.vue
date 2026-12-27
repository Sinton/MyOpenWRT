<script setup>
defineProps({
  as:{type:String,default:'div',validator:value=>['div','button','a'].includes(value)},
  label:String, value:[String,Number]
})
</script>
<template>
  <component :is="as" class="setting-row" :type="as==='button' ? 'button' : undefined">
    {{label}}<slot><b v-if="value!==undefined">{{value}}</b></slot>
  </component>
</template>
<style scoped>
.setting-row {display:flex;align-items:center;justify-content:space-between;gap:var(--space-2);min-height:var(--row-height);width:100%;font-size:var(--text-body)}
.setting-row+.setting-row {border-top:1px solid var(--line)}
:is(h2,.row)+.setting-row {margin-top:var(--space-3)}
.setting-row :deep(b) {font-weight:var(--weight-medium);max-width:70%;text-align:right;overflow-wrap:anywhere}
.setting-row :slotted(span) {font-size:var(--text-label);text-align:right;overflow-wrap:anywhere}
button.setting-row:hover {color:var(--accent-hover)}
@media(max-width:1080px) {
  .setting-row {font-size:var(--text-label)}
}
@media(max-width:560px) {
  .setting-row :slotted(span) {font-size:var(--text-caption)}
}
@media(max-width:380px) {
  .setting-row {font-size:var(--text-caption)}
}
</style>
