<script setup>
import { Card, Icon, SettingRow } from '@myopenwrt/ui'
defineProps({title:String,luci:String,items:{type:Array,required:true}})
</script>
<template>
  <Card v-if="luci" :title="title">
    <template #actions><small>LuCI</small></template>
    <SettingRow as="a" v-for="[name,path] in items" :key="path" :href="luci+'admin/'+path" target="_blank" rel="noopener noreferrer">
      {{name}}<Icon name="ExternalLink" :size="15"/>
    </SettingRow>
  </Card>
</template>
<style scoped>
a {color:var(--secondary);text-decoration:none}
a:hover {color:var(--accent)}
</style>
