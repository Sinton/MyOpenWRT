<script setup>
import { computed, ref } from 'vue'
import { Alert, Button, Card, Dropdown, Feedback, Skeleton, Statistic, Table } from '@myopenwrt/ui'
import { formatBytes } from '@/domain/format/bytes.js'
import { portOptions } from '@/domain/traffic/filters.js'
import { useTrafficUsage } from '@/composables/useTrafficUsage.js'

defineProps({ showPortPicker: Boolean })
const port = defineModel('port', { type: String, required: true })
const { usage, loading, error, refresh } = useTrafficUsage()
const DEFAULT_HISTORY_DAYS = 7
const historyOptions = [
  { value: 1, label: '今天' },
  { value: 3, label: '近 3 天' },
  { value: DEFAULT_HISTORY_DAYS, label: '近 7 天' }
]
const range = ref(DEFAULT_HISTORY_DAYS)
const month = computed(() => usage.value?.today.slice(0, 7))
const days = computed(() => usage.value?.days.filter(row => row.port === port.value) ?? [])
const today = computed(() => days.value.find(row => row.day === usage.value?.today))
const monthTotal = computed(() => {
  const rows = days.value.filter(row => row.day.startsWith(month.value ?? ''))
  if (!rows.length) { return undefined }
  return rows.reduce((total, row) => total + row.receive + row.transmit, 0)
})
const totals = computed(() => [
  { label: '今日接收', value: today.value?.receive, icon: 'ArrowDown' },
  { label: '今日发送', value: today.value?.transmit, icon: 'ArrowUp' },
  { label: '本月合计', value: monthTotal.value, icon: 'ChartNoAxesCombined' }
])
const history = computed(() => {
  if (!usage.value) { return [] }
  const cutoff = new Date(usage.value.today+'T00:00:00Z')
  cutoff.setUTCDate(cutoff.getUTCDate() - range.value + 1)
  const first = cutoff.toISOString().slice(0, 10)
  return days.value.filter(row => row.day >= first)
})
</script>
<template>
  <Card class="recorded-traffic" title="流量统计">
    <template #actions>
      <Dropdown v-if="showPortPicker" label="统计网口" :options="portOptions" v-model="port"/>
      <small v-else>{{port}}</small>
    </template>
    <div class="totals">
      <Statistic v-for="item in totals" :key="item.label" :label="item.label" :icon="item.icon" :value="formatBytes(item.value, '—')"/>
    </div>
  </Card>
  <slot/>
  <Card class="recorded-traffic" title="历史用量">
    <template #actions>
      <Dropdown label="历史用量日期范围" :options="historyOptions" v-model="range"/>
    </template>
    <Alert v-if="error" type="error" class="note">
      {{error}}<template #action><Button variant="link" :disabled="loading" @click="refresh">重试</Button></template>
    </Alert>
    <template v-if="history.length">
      <Table label="历史用量" compact nowrap :columns="['日期', '接收', '发送', '合计']">
        <tr v-for="day in history" :key="day.day">
          <td>{{day.day}}</td><td>{{formatBytes(day.receive)}}</td>
          <td>{{formatBytes(day.transmit)}}</td><td>{{formatBytes(day.receive + day.transmit)}}</td>
        </tr>
      </Table>
      <small>按有效采样区间累计，停机或失联期间留空。</small>
    </template>
    <Skeleton v-else-if="loading && !error" variant="table" :rows="5">正在读取历史用量…</Skeleton>
    <Feedback v-else-if="usage && !error" block>{{port}} 在此范围内暂无用量记录</Feedback>
  </Card>
</template>
<style scoped>
.totals {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:var(--space-4) 0 0;text-align:center}
.totals > :deep(div) {padding:var(--space-3)}
.totals > :deep(div + div) {border-left:1px solid var(--line)}
@media(max-width:480px) {
  .totals > :deep(div) {padding:var(--space-2)}
}
</style>
