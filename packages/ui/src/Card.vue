<script setup>
defineProps({title:String,compact:Boolean})
</script>
<template>
  <section class="card" :class="{'card-compact':compact}">
    <div v-if="title || $slots.heading || $slots.actions" class="row card-header">
      <div class="inline"><h2 v-if="title">{{title}}</h2><slot name="heading"/></div>
      <slot name="actions"/>
    </div>
    <slot/>
    <div v-if="$slots.footer" class="card-footer"><slot name="footer"/></div>
  </section>
</template>
<style scoped>
.card-compact {padding:min(var(--space-4),calc(var(--pad) - var(--space-1)))}
.card-header {flex-wrap:wrap}
.card-header .inline {min-width:0;overflow-wrap:anywhere}
.card-footer {margin-top:var(--space-3);color:var(--muted);font-size:var(--text-caption)}
</style>
