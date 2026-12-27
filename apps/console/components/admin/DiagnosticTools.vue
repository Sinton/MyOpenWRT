<script setup>
import InternetCheck from './InternetCheck.vue'
import SpeedTestCard from './SpeedTestCard.vue'
import { computed, ref } from 'vue'
import { ActionBar, Alert, Button, Card, Disclosure, Feedback, FormItem, Input, Link, Segmented, SettingRow } from '@myopenwrt/ui'
import { AdminAction, probes } from '@/domain/network/management.js'
const props = defineProps({data:Object,monitor:Object,luci:String,busy:Boolean,failure:String,tab:String,output:Object,submit:Function})
const target = ref('')
const tool = ref(probes[0].value)
const expanded = ref(false)
const routeSections = [
  ['ipv4', 'IPv4'],
  ['ipv6', 'IPv6']
]
const current = computed(()=>props.output?.tool===tool.value && props.output.target===target.value)
const testing = ref(false)
async function run() {
  if (props.busy || testing.value || !target.value) { return }
  testing.value = true
  try { await props.submit(AdminAction.DIAGNOSE,{target:target.value,tool:tool.value}) }
  finally { testing.value = false }
}
</script>
<template>
  <Alert v-if="failure" type="error">{{failure}}</Alert>
  <SpeedTestCard :monitor="monitor" :disabled="busy"/>
  <div class="equal">
    <Card title="连通性测试">
      <form @submit.prevent="run">
        <Segmented label="诊断方式" :options="probes" v-model="tool" :disabled="busy"/>
        <FormItem label="目标地址" v-slot="{control}">
          <Input v-bind="control" v-model.trim="target" :disabled="busy" placeholder="IPv4 地址或域名" autocomplete="off"/>
        </FormItem>
        <ActionBar><Button variant="primary" type="submit" :disabled="busy || !target" :busy="testing">{{testing ? '诊断中…':'开始诊断'}}</Button></ActionBar>
      </form>
      <template v-if="current">
        <Alert :type="output.success ? 'success':'warning'">{{output.target}} · {{output.success ? '执行完成':'诊断未通过'}}</Alert>
        <pre class="diag-output">{{output.text}}</pre>
      </template>
    </Card>
    <div class="stack">
    <InternetCheck v-if="data.probeHost" :host="data.probeHost" :busy="busy" :output="output" :submit="submit"/>
    <Card title="路由与连接">
      <template #actions><Link v-if="luci" external :href="luci+'admin/status/realtime/connections'">连接跟踪</Link></template>
      <SettingRow label="跟踪连接数" :value="data.connections && data.maximum ? data.connections+' / '+data.maximum : '不可用'"/>
      <Disclosure v-model="expanded" label="内核路由表">
        <div class="route-list">
          <section v-for="[key, label] in routeSections" :key="key" class="route-section">
            <strong class="route-heading">{{label}}</strong>
            <Feedback v-if="!data[key].success" state="error">无法读取路由表</Feedback>
            <pre v-else class="diag-output">{{data[key].text || '暂无路由'}}</pre>
          </section>
        </div>
      </Disclosure>
      <template #footer><Link v-if="luci" external :href="luci+'admin/status/routes'">完整路由表</Link></template>
    </Card>
    </div>
  </div>
</template>
<style scoped>
.equal {align-items:start}
.route-list {display:grid;gap:var(--space-3)}
.route-section {display:grid;gap:var(--space-2)}
.route-heading {font-size:var(--text-label);color:var(--secondary);font-weight:var(--weight-medium)}
.diag-output {margin:0;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--soft);padding:var(--space-3);border-radius:var(--radius-md);font-family:var(--font-mono);font-size:var(--text-caption);line-height:1.65;color:var(--ink)}
form {margin-bottom:var(--space-4)}
</style>
