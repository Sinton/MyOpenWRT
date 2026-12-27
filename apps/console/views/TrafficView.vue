<script setup>
import { Card, Statistic, Table } from '@myopenwrt/ui'
import PreviewTraffic from '@/components/traffic/PreviewTraffic.vue'
const totals = [
  { label: '今日下载', value: '18.26 GB', icon: 'ArrowDown' },
  { label: '今日上传', value: '2.54 GB', icon: 'ArrowUp' },
  { label: '本月总计', value: '384.71 GB', icon: 'ChartNoAxesCombined' }
]
const history = [
  ['今天', '18.26', '2.54', '20.80'], ['昨天', '29.70', '3.19', '32.89'],
  ['前天', '17.13', '1.83', '18.96']
]
</script>
<template>
<Card class="totals">
  <Statistic v-for="item in totals" :key="item.label" :label="item.label" :icon="item.icon" :value="item.value"/>
</Card>
<PreviewTraffic/>
<Card title="历史用量">
  <Table label="历史用量" :columns="['日期', '下载 / GB', '上传 / GB', '合计 / GB']">
    <tr v-for="[day,down,up,total] in history" :key="day">
      <td>{{day}}</td><td>{{down}}</td><td>{{up}}</td><td>{{total}}</td>
    </tr>
  </Table>
</Card>
</template>
<style scoped>
.totals {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0;text-align:center}
.totals :deep(> div + div) {border-left:1px solid var(--line)}
</style>
