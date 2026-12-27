<script setup>
import { Button } from '@myopenwrt/ui'
defineProps({ port:{type:Object,required:true} })
</script>
<template>
  <Button variant="plain" class="connection" :class="{offline:!port.connected}">
    <span>{{port.name}}</span><i/><small>{{port.speed}}</small>
  </Button>
</template>
