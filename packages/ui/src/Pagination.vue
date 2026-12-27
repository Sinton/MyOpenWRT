<script setup>
import Button from './Button.vue'
defineProps({pages:{type:Number,required:true},disabled:Boolean})
const page = defineModel({type:Number,required:true})
</script>
<template>
  <div v-if="pages>1" role="group" aria-label="分页" class="row pagination">
    <Button variant="link" :disabled="disabled || page<=1" @click="page--">上一页</Button>
    <small aria-live="polite">{{page}} / {{pages}}</small>
    <Button variant="link" :disabled="disabled || page>=pages" @click="page++">下一页</Button>
  </div>
</template>
<style scoped>
.pagination {margin-top:var(--space-4)}
</style>
