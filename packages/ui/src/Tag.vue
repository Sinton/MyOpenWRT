<script setup>
defineProps({ tone: {type:String,default:'neutral',validator:value => ['neutral','preview','positive','warning','danger','info'].includes(value)} })
</script>
<template>
  <span class="demo" :data-tone="tone"><slot/></span>
</template>
