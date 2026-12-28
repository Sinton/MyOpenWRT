<script setup>
import { Button, Card, Select, Icon, Progress, Statistic, Tooltip } from '@myopenwrt/ui'
import { computed } from 'vue'
import { useDashboard } from '@/stores/dashboard.js'
import { clockTime, memorySize, linkRate } from '@/domain/monitor/telemetry.js'
import { resourceRefreshOptions } from '@/domain/monitor/refresh.js'
import { LivePage } from '@/domain/navigation.js'
import { Page, inactive, Scenario } from '@/domain/dashboard.js'
const { navigate, state, ports, frame } = useDashboard()
const props = defineProps({ showResources:Boolean, showPorts:Boolean, sample:Object })
const refreshSeconds = defineModel('refreshSeconds', { type:Number })
const MAX_PORT_GRID_COLS = 4
const portList = computed(() => {
  if (!props.sample) { return ports.value }
  return props.sample.ports.map(port => ({ name:port.name, speed:linkRate(port) }))
})
const portColumns = computed(() => Math.min(MAX_PORT_GRID_COLS, Math.max(1, portList.value.length)))
const systemPage = computed(() => props.sample ? LivePage.SYSTEM : Page.SYSTEM)
const destination = computed(() => props.sample ? LivePage.PORTS : Page.DIAG)
const cpuValues = [18, 17, 21, 19, 20, 14, 16, 16]
const resources = computed(() => {
  const sample = props.sample
  if (sample) {
    const used = (1 - sample.memoryAvailable / sample.memoryTotal) * 100
    return [
      { name:'CPU', icon:'Cpu', value:sample.cpu?.toFixed(1) ?? null, text:'使用率' },
      { name:'内存', icon:'MemoryStick', tone:'teal', value:used.toFixed(1), text:'可用 '+memorySize(sample.memoryAvailable)+' MiB' },
      {
        name: '平均负载', icon: 'Activity', value: sample.load.toFixed(2), text: '任务数 · 1 分钟', scalar: true,
        detail: '近 1 分钟运行、等待 CPU 或处于不可中断等待状态的平均任务数'
      }
    ]
  }
  return [
  { name: 'CPU', icon: 'Cpu', value: cpuValues[frame.value % cpuValues.length], text: '双核' },
  { name: '内存', icon: 'MemoryStick', tone:'teal', value: 42, text: '54 / 128 MB' },
  { name: '闪存', icon: 'HardDrive', tone:'violet', value: 46, text: '7.38 / 16 MB' }
  ]
})
</script>
<template>
<Card v-if="showResources" class="compact resources" title="系统资源">
  <template #actions>
    <small v-if="sample && state.page===systemPage">内存启动 · {{memorySize(sample.memoryTotal)}} MiB</small>
    <Button v-else-if="state.page !== systemPage" variant="link" @click="navigate(systemPage)">系统详情<Icon name="ChevronRight" :size="14"/></Button>
  </template>
  <div class="resource-grid">
    <div v-for="item in resources" :key="item.name">
      <Statistic :label="item.name" :icon="item.icon" :value="item.value"
        :unit="item.scalar ? undefined : '%'" :description="item.text">
        <template v-if="item.detail" #extra><Tooltip :label="item.name+'说明'" :text="item.detail"/></template>
      </Statistic>
      <Progress v-if="!item.scalar" :tone="item.tone" :label="item.name" :value="item.value===null ? undefined : Number(item.value)"/>
    </div>
  </div>
  <div v-if="sample" class="row resource-refresh">
    <small>更新于 {{clockTime(sample.captured)}}</small>
    <div v-if="refreshSeconds" class="inline">
      <small>刷新周期</small>
      <Select v-model="refreshSeconds" label="系统资源刷新周期" :options="resourceRefreshOptions"/>
    </div>
  </div>
</Card>
<Card v-if="showPorts" class="compact ports" title="网口状态">
  <template #actions>
    <Button v-if="state.page !== Page.DIAG" variant="link" @click="navigate(destination)">网络诊断<Icon name="ChevronRight" :size="14"/></Button>
  </template>
  <div class="port-grid" :style="{ '--port-cols': portColumns }" :data-cols="portColumns">
    <div v-for="port in portList" :key="port.name" :class="{ disconnected: port.speed === inactive, slow: !sample && port.name===ports[0].name && state.scenario===Scenario.SLOW }">
      <span class="inline"><Icon name="EthernetPort" :size="24"/>{{port.name}}</span>
      <small>{{port.speed}}</small>
    </div>
  </div>
</Card>
</template>
<style scoped>
.resource-grid {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin-top:var(--space-5);gap:10%}
.resource-grid > div {min-width:0}
.port-grid {
  display:grid;
  grid-template-columns:repeat(var(--port-cols,3),minmax(0,1fr));
  row-gap:var(--space-3);
  margin-top:var(--space-5);
  text-align:center;
  margin-block:auto;
}
.port-grid > div {padding:var(--space-1) 0;min-width:0}
.port-grid > div + div {border-left:1px solid var(--line)}
.port-grid[data-cols="4"] > div:nth-child(4n+1) {border-left:none}
.port-grid .inline {justify-content:center;gap:6px;font-size:var(--text-label);font-weight:600}
.port-grid :deep(svg) {color:var(--positive)}
.port-grid small {display:block;margin-top:9px;font-size:var(--text-label)}
.port-grid .disconnected :deep(svg) {color:var(--inactive)}
.port-grid .slow :deep(svg) {color:var(--warning)}
.ports {display:flex;flex-direction:column;gap:15px}
.dark .port-grid .inline {letter-spacing:.4px}
.resource-refresh {margin-top:var(--space-4);gap:var(--space-2);flex-wrap:wrap}
@media(max-width:1240px) {
  .resource-grid {gap:6%}
}
@media(max-width:1080px) {
  .resource-grid {gap:5%}
}
@media(max-width:770px) {
  .resource-grid {margin-top:14px}
  .port-grid > div {padding:0}
}
@media(max-width:560px) {
  .resource-grid {gap:6%}
}
@media(min-width:1081px) and (max-height:820px) {
  .resource-grid {margin-top:var(--space-3)}
}
</style>
