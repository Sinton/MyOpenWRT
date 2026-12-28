<script setup>
import { Card, Select, Icon } from '@myopenwrt/ui'
import { computed } from 'vue'
import { portOptionsFor, timeOptions } from '@/domain/traffic/filters.js'
import { trafficChart, trafficWindow } from '@/domain/monitor/telemetry.js'
import { useDashboard } from '@/stores/dashboard.js'
import './traffic-chart.css'

const { state } = useDashboard()

const props = defineProps({ sample: { type: Object, required: true }, stamp: String })
const selected = defineModel({ type: String, required: true })
const availablePorts = computed(() => portOptionsFor(props.sample?.ports))
const port = computed(() => props.sample.ports.find(item => item.name === selected.value))
const seconds = defineModel('seconds', {type:Number,required:true})
const chart = computed(() => trafficChart(trafficWindow(props.sample,seconds.value),selected.value,seconds.value,state.rateUnit))
const directions = [
  { name: '接收', icon: 'ArrowDown', color: 'down' },
  { name: '发送', icon: 'ArrowUp', color: 'up' }
]
</script>
<template>
<Card class="traffic" title="网口流量">
  <template #actions>
    <div class="inline filters">
      <Select label="监控网口" v-model="selected" :options="availablePorts"/>
      <Select label="流量时间范围" v-model="seconds" :options="timeOptions"/>
    </div>
  </template>
  <div class="rates">
    <div v-for="(direction,index) in directions" :key="direction.name" :class="direction.color">
      <span class="arrow"><Icon :name="direction.icon" :size="15"/></span>
      {{direction.name}}<strong>{{chart.curves[index].rate}}</strong>{{chart.unit}}
    </div>
  </div>
  <div class="plot" role="img" :aria-label="selected + ' 收发速率趋势'">
    <div v-for="tick in chart.ticks" :key="tick.top" class="gridline" :style="{top: tick.top + '%'}"><span>{{tick.label}}</span></div>
    <svg :viewBox="chart.viewBox" preserveAspectRatio="none" aria-hidden="true">
      <path v-for="(direction,index) in directions" :key="direction.name" :d="chart.curves[index].path"
        :class="direction.color" stroke="var(--series)" stroke-linecap="round" stroke-linejoin="round"
        stroke-width="2.3" vector-effect="non-scaling-stroke" fill="none"/>
    </svg>
    <span v-if="!chart.hasData" class="waiting">{{port?.speed ? '等待下一次采样' : selected + ' 未连接'}}</span>
    <span v-else-if="!port?.speed" class="link-note">{{selected}} 未连接</span>
    <div class="axis"><span>{{chart.start}}</span><span>{{chart.end}}</span></div>
  </div>
  <template v-if="stamp" #footer><small>{{stamp}}</small></template>
</Card>
</template>
<style scoped>
.waiting {position:absolute;inset:0;display:grid;place-items:center;color:var(--secondary)}
.link-note {position:absolute;top:var(--space-2);right:var(--space-2);color:var(--muted);font-size:var(--text-xs)}
.plot {cursor:default;margin-right:18px}
@media(max-width:560px) {
  .filters {gap:var(--space-1)}
}
</style>
