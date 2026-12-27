<script setup>
defineProps({label:{type:String,required:true},options:{type:Array,required:true}})
const current = defineModel({type:[String,Number],required:true})
</script>
<template>
  <div class="detail-tabs" role="group" :aria-label="label">
    <button v-for="option in options" :key="option.value" type="button" :disabled="option.disabled"
      :aria-label="option.label" :aria-pressed="current===option.value" @click="current=option.value">
      {{option.label}}<small v-if="option.count!==undefined">{{option.count}}</small>
    </button>
  </div>
</template>
<style scoped>
.detail-tabs {display:flex;gap:clamp(var(--space-3),2.8vw,42px);margin:var(--space-4) 0;border-bottom:1px solid var(--line);overflow-x:auto}
button {min-height:43px;color:var(--muted);border-bottom:2px solid transparent;font-weight:var(--weight-medium);white-space:nowrap}
button[aria-pressed=true] {color:var(--ink);border-color:var(--accent)}
small {font-size:var(--text-xs);margin-left:var(--space-1);font-weight:400}
@media(max-width:770px) {
  .detail-tabs {gap:var(--space-2);justify-content:space-between}
}
</style>
