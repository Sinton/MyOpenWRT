<script setup>
import { Button } from '@myopenwrt/ui'
defineProps({ label:{type:String,required:true}, detail:String })
</script>
<template>
  <Button variant="plain" class="endpoint">
    <slot/><strong>{{label}}</strong><small>{{detail}}</small>
  </Button>
</template>
