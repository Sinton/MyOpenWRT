<script setup>
import { Button, Card, Icon, Table } from '@myopenwrt/ui'
import MacAddress from '@/components/common/MacAddress.vue'
import { linkRate } from '@/domain/monitor/telemetry.js'

defineProps({ ports:{type:Array,required:true} })
defineEmits(['select'])
</script>
<template>
  <Card title="网口状态">
    <template #actions><small>本次启动累计</small></template>
    <Table label="网口状态" compact :columns="['网口', '协商速率', '连接 / 断开', '收 / 发错误']">
      <tr v-for="port in ports" :key="port.name">
        <td><Button variant="plain" class="inline" @click="$emit('select',port)"><Icon name="EthernetPort" :class="port.speed ? 'running' : 'disconnected'"/>{{port.name}}</Button>
          <div v-if="port.mac" class="mac"><MacAddress :value="port.mac" :label="port.name+' MAC 地址'"/></div>
        </td>
        <td>{{linkRate(port)}}</td><td>{{port.up}} / {{port.down}}</td>
        <td :class="{warn:port.rxErrors || port.txErrors}">{{port.rxErrors}} / {{port.txErrors}}</td>
      </tr>
    </Table>
    <small>断开次数包含手动拔线。点击网口查看流量。</small>
  </Card>
</template>
<style scoped>
.mac {margin-top:var(--space-1)}
@media(max-width:650px) {
  tr:has(.mac) {position:relative}
  tr:has(.mac) td {padding-bottom:var(--space-8)}
  .mac {position:absolute;left:0;bottom:var(--space-1)}
}
td button:hover {color:var(--accent)}
@media(max-width:560px){
  td button {gap:var(--space-1)}
  td svg {width:14px}
}
</style>
