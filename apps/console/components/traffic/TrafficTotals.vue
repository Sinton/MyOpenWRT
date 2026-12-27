<script setup>
import { Card, Table } from '@myopenwrt/ui'
import { memorySize } from '@/domain/monitor/telemetry.js'

defineProps({ ports:{type:Array,required:true} })
</script>
<template>
  <Card title="累计流量">
    <Table label="累计流量" compact :columns="['网口', '接收 MiB', '发送 MiB']">
      <tr v-for="port in ports" :key="port.name">
        <td>{{port.name}}</td>
        <td>{{memorySize(port.rx)}}</td><td>{{memorySize(port.tx)}}</td>
      </tr>
    </Table>
    <small>以当前路由器为收发端，包含管理与监控连接的流量。</small>
  </Card>
</template>
