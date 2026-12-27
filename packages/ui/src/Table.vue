<script setup>
defineProps({
  label:{type:String,required:true},
  columns:{type:Array,required:true}, compact:Boolean, nowrap:Boolean
})
</script>
<template>
  <table :aria-label="label" :class="{'table-compact':compact,nowrap}">
    <thead><tr><th v-for="column in columns" :key="column" scope="col">{{column}}</th></tr></thead>
    <tbody><slot/></tbody>
  </table>
</template>
<style scoped>
table {width:100%;border-collapse:collapse;text-align:right;font-size:var(--text-label);--cell-space:var(--table-padding)}
.table-compact {--cell-space:var(--space-3)}
th,table :deep(td) {padding-block:var(--cell-space);padding-inline:0}
th {font-weight:var(--weight-medium);color:var(--muted)}
th:first-child,table :deep(td:first-child) {text-align:left}
table :deep(td) {border-top:1px solid var(--line)}
@media(max-width:560px) {
  .table-compact {font-size:var(--text-xs)}
}
.nowrap {white-space:nowrap}
@media(max-width:480px) {
  .nowrap th,.nowrap :deep(td) {padding-inline:var(--space-1)}
}
</style>
