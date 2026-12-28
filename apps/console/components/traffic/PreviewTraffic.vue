<script setup>
import { Card, Dropdown, Icon } from '@myopenwrt/ui'
import { computed, ref } from 'vue'
import { useDashboard } from '@/stores/dashboard.js'
import { ranges, Timing, samples, clock } from '@/domain/dashboard.js'
import { previewTimeOptions } from '@/domain/traffic/filters.js'
import { displayRate, rateFactor } from '@/domain/monitor/rates.js'
import './traffic-chart.css'

const { state, now, frame } = useDashboard()
const focus = ref(null)
const range = computed(() => ranges[state.range])
const series = computed(() => samples(range.value, now.value, state.scenario, frame.value))
const current = computed(() => series.value.at(-1))
const maxX = 600
const maxY = 160
const divisions = 4
const tracks = [
  { id: 'down', label: '下载', icon: 'ArrowDown' },
  { id: 'up', label: '上传', icon: 'ArrowUp' }
]
const x = i => i * maxX / Timing.INTERVALS
const y = value => maxY * (1 - value / range.value.scale)
const axis = Array.from({ length: divisions + 1 }, (_, index) => 1 - index / divisions)
const ticks = Array.from({ length: Timing.TICKS + 1 }, (_, index) => index * Timing.INTERVALS / Timing.TICKS)
function curve(field) {
  const points = series.value
  return points.slice(1).reduce((path, item, index) => {
    const mid = x(index + 0.5)
    return path + ' C' + mid + ',' + y(points[index][field]) + ' ' + mid + ',' + y(item[field]) + ' ' + x(index + 1) + ',' + y(item[field])
  }, 'M0,' + y(points[0][field]))
}
const paths = computed(() => tracks.map(track => ({ ...track, path: curve(track.id) })))
function inspect(event) {
  const box = event.currentTarget.getBoundingClientRect()
  const fraction = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
  focus.value = Math.round(fraction * Timing.INTERVALS)
}
</script>
<template>
<Card class="traffic" title="实时流量">
  <template #actions>
    <Dropdown v-model="state.range" label="流量时间范围" :options="previewTimeOptions" @update:model-value="focus = null"/>
  </template>
  <div class="rates">
    <div v-for="track in tracks" :key="track.id" :class="track.id">
      <span class="arrow"><Icon :name="track.icon" :size="16"/></span>
      <span>{{ track.label }}</span><strong>{{ displayRate(current[track.id],state.rateUnit) }}</strong> {{state.rateUnit}}
    </div>
  </div>
  <div class="plot" @pointermove="inspect" @pointerdown="inspect" @pointerleave="focus = null" @pointercancel="focus = null">
    <div v-for="mark in axis" :key="mark" class="gridline" :style="{bottom: mark*100+'%'}">
      <span>{{mark * range.scale / rateFactor(state.rateUnit)}}</span>
    </div>
    <svg :viewBox="'0 0 '+maxX+' '+maxY" preserveAspectRatio="none" aria-hidden="true">
      <g v-for="track in paths" :key="track.id" :class="track.id">
        <defs><linearGradient :id="track.id" x1="0" x2="0" y1="0" y2="1">
          <stop stop-color="currentColor" stop-opacity=".25"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/>
        </linearGradient></defs>
        <path :d="track.path + ' L600,160 H0Z'" :fill="'url(#'+track.id+')'"/>
        <path :d="track.path" stroke="currentColor" stroke-linejoin="round" vector-effect="non-scaling-stroke" stroke-width="2.35" fill="none"/>
      </g>
    </svg>
    <div class="axis"><span v-for="index in ticks" :key="index">{{clock(series[index].time)}}</span></div>
    <div class="hair" v-if="focus !== null" :style="{left:focus*100/Timing.INTERVALS+'%'}">
      <div class="hint" :class="{flip:focus > Timing.INTERVALS/2}">
        <b>{{ clock(series[focus].time, true) }}</b>
        <span v-for="t in tracks" :key="t.id">{{t.label}} {{displayRate(series[focus][t.id],state.rateUnit)}} {{state.rateUnit}}</span>
      </div>
    </div>
  </div>
</Card>
</template>
