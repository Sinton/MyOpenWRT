<script setup>
import { computed, ref } from 'vue'
import { Alert, Button, Card, SettingRow, StatusDot } from '@myopenwrt/ui'
import { AdminAction } from '@/domain/network/management.js'
import { checkLabels, INTERNET, internetMessage } from '@/domain/network/operations.js'
const props = defineProps({host:String,output:Object,busy:Boolean,submit:Function})
const checks = computed(()=>props.output?.checks)
const probing = ref(false)
async function run() {
  if (props.busy || probing.value) { return }
  probing.value = true
  try { await props.submit(AdminAction.DIAGNOSE,{tool:INTERNET}) }
  finally { probing.value = false }
}
</script>
<template>
  <Card title="互联网连通性">
    <template #actions><Button variant="link" :disabled="busy" :busy="probing" @click="run">{{probing ? '检测中…':'检测互联网'}}</Button></template>
    <SettingRow label="检测站点" :value="host"/>
    <template v-if="checks">
      <SettingRow v-for="(label,key) in checkLabels" :key="key" :label="label">
        <small v-if="checks[key]===null">{{key==='route' ? '读取失败':'未执行'}}</small>
        <StatusDot v-else :tone="checks[key] ? 'positive':'warning'">{{checks[key] ? '通过':'未通过'}}</StatusDot>
      </SettingRow>
      <Alert :type="output.success ? 'success':'warning'">{{internetMessage(checks)}}</Alert>
    </template>
  </Card>
</template>
