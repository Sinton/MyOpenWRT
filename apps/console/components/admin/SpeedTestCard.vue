<script setup>
import { computed } from 'vue'
import { Alert, Button, Card, Icon, Popover, Progress, Segmented, Select, SettingRow, Statistic, StatusDot, Switch } from '@myopenwrt/ui'
import { useSpeedTest } from '@/composables/useSpeedTest.js'
import { useDashboard } from '@/stores/dashboard.js'
import { displayRate, rateOptions } from '@/domain/monitor/rates.js'
import { SAMPLE_SECONDS } from '@/domain/monitor/refresh.js'
import { budgets, modeOptions, SpeedTarget, speedTargetOptions } from '@/domain/network/speedtest.js'
import SpeedNodePicker from './SpeedNodePicker.vue'

const props = defineProps({ monitor: Object, disabled: Boolean })
const { state, setRateUnit, loadSubscriptions, library } = useDashboard()
const { mode, proxy, target, upload, limit, profile, node, nodeId, selectProfile,
  running, stopping, blocked, reason, result, status, endpoint, canUpload, used, down, up, start, stop } = useSpeedTest(props)
const rate = value => displayRate(value, state.rateUnit)
const caption = computed(() => {
  if (stopping.value) { return '正在停止…' }
  if (running.value) { return '停止测速' }
  return result.value ? '重新测速' : '开始测速'
})
const uploadLabel = computed(() => {
  if (!canUpload.value) { return '不支持' }
  if (!upload.value) { return '未启用' }
  return rate(up.value)
})
const source = computed(() => endpoint.value?.name ?? '自动选择')
</script>
<template>
  <Card class="speedtest-card" title="宽带与链路测速">
    <template #heading>
      <StatusDot :tone="status.tone" aria-live="polite">{{status.label}}</StatusDot>
    </template>
    <template #actions>
      <div class="inline speed-controls">
        <Segmented inline control-size="small" label="速率单位" :options="rateOptions"
          :model-value="state.rateUnit" @update:model-value="setRateUnit"/>
        <Popover label="测速设置">
          <template #trigger><Icon name="SlidersHorizontal"/></template>
          <div class="speed-settings">
            <SettingRow v-if="!proxy" label="测速服务器">
              <Select label="测速服务器" v-model="target" :disabled="running">
                <option v-for="option in speedTargetOptions" :key="option.value" :value="option.value">{{option.label}}</option>
              </Select>
            </SettingRow>
            <SettingRow v-else label="流量上限">
              <Select label="流量上限" v-model="limit" :disabled="running">
                <option v-for="option in budgets" :key="option.value" :value="option.value">{{option.label}}</option>
              </Select>
            </SettingRow>
            <SettingRow label="上传测试">
              <Switch label="上传测试" :checked="upload && (proxy || target!==SpeedTarget.DOMESTIC)"
                :disabled="running || (!proxy && target===SpeedTarget.DOMESTIC)" @toggle="upload=$event"/>
            </SettingRow>
          </div>
        </Popover>
      </div>
    </template>
    <div class="row speed-actions">
      <Segmented inline label="测速模式" :options="modeOptions" v-model="mode" :disabled="running"/>
      <Button :variant="running ? 'secondary' : 'primary'" :disabled="stopping || (!running && blocked)"
        @click="running ? stop() : start()">{{caption}}</Button>
    </div>
    <SpeedNodePicker v-if="proxy" :profile="profile" :node="node" :disabled="running"
      @select-profile="selectProfile" @select-node="nodeId=$event"/>
    <div v-if="running" class="speed-progress"><Progress compact label="测速进度" :value="result.progress"/></div>
    <Alert v-if="reason" type="info">{{reason}}
      <template v-if="!library.ready && !library.loading" #action>
        <Button variant="link" @click="loadSubscriptions">重试</Button>
      </template>
    </Alert>
    <Alert v-if="result?.error || result?.stopWarning" class="speedtest-alert" type="warning">
      {{result.error}} {{result.stopWarning}}
    </Alert>
    <div class="speed-metrics">
      <Statistic label="下载速率" icon="ArrowDown" :value="rate(down)" :unit="state.rateUnit"/>
      <Statistic label="上传速率" icon="ArrowUp" :value="uploadLabel" :unit="canUpload && upload ? state.rateUnit : ''"/>
      <Statistic label="HTTPS 延迟" icon="Timer" :value="result?.latencyMs" unit="ms"/>
      <Statistic label="延迟抖动" icon="Activity" :value="result?.jitterMs" unit="ms"/>
    </div>
    <div v-if="proxy" class="speed-note">
      <span>测速数据 {{used}} / {{limit}} MB</span>
      <span v-if="result?.shortSample">采样时间较短，结果仅供参考</span>
      <span>路由器经指定节点 → Cloudflare</span>
    </div>
    <div v-else class="speed-note">
      <span>本机浏览器 → {{source}} · 出口未验证</span>
      <div v-if="result" class="inline speed-wan">
        <span>WAN 采样峰值</span>
        <template v-if="result.peakDown != null && result.peakUp != null">
          <span><Icon name="ArrowDown" :size="14"/>{{rate(result.peakDown)}} {{state.rateUnit}}</span>
          <span><Icon name="ArrowUp" :size="14"/>{{rate(result.peakUp)}} {{state.rateUnit}}</span>
        </template>
        <span v-else>{{running ? '采集中' : '采样不足'}}</span>
        <span>全部设备 · 每 {{SAMPLE_SECONDS}} 秒</span>
      </div>
      <span v-else>测速会消耗网络流量</span>
    </div>
  </Card>
</template>
<style scoped>
.speedtest-card {display:grid;gap:var(--space-4);grid-template-columns:minmax(0,1fr);position:relative}
.speedtest-card :deep(.card-header) {gap:var(--space-2)}
.speedtest-card :deep(.status-dot) {font-size:var(--text-caption);color:var(--secondary)}
.speed-controls {margin-left:auto}
.speed-controls [role=group] {width:140px}
.speed-actions [role=group] {width:214px}
.speed-actions button {min-width:100px}
.speed-settings {padding:0 var(--space-4) var(--space-2)}
.speed-progress {position:relative;height:0;top:calc(0px - var(--space-2))}
.speed-metrics {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));row-gap:var(--space-4);padding-block:var(--space-1)}
.speed-metrics > :not(:first-child) {border-left:1px solid var(--line);padding-left:var(--space-5)}
.speed-metrics :deep(.statistic) {text-align:left}
.speed-metrics :deep(.inline) {justify-content:flex-start}
.speed-metrics :deep(.value strong) {font-weight:var(--weight-medium);font-size:var(--text-value);font-variant-numeric:tabular-nums}
.speed-metrics :deep(strong small) {margin-left:var(--space-2);font-size:var(--text-label);color:var(--muted)}
.speed-metrics > :first-child :deep(svg),.speed-wan span:nth-child(2) svg {color:var(--accent)}
.speed-metrics > :nth-child(2) :deep(svg),.speed-wan span:nth-child(3) svg {color:var(--teal)}
.speed-note {border-top:1px solid var(--line);padding-top:var(--space-3);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;color:var(--secondary);font-size:var(--text-caption);gap:var(--space-2)}
.speed-wan {flex-wrap:wrap}
.speed-wan span {display:inline-flex;align-items:center;gap:var(--space-1)}
.speed-note > span:last-child,.speed-wan span:last-child {color:var(--muted)}
@media(max-width:770px) {
  .speed-metrics {grid-template-columns:repeat(2,minmax(0,1fr))}
  .speed-metrics > :nth-child(odd) {padding-left:0;border:0}
}
@media(max-width:560px) {
  .speed-controls {width:100%;justify-content:space-between}
  .speed-controls [role=group] {width:148px}
  .speed-actions [role=group] {width:60%}
  .speed-actions button {min-width:0;padding-inline:var(--space-3)}
  .speed-metrics > :nth-child(even) {padding-left:var(--space-3)}
  .speed-metrics :deep(.value strong) {font-size:var(--text-title)}
  .speed-metrics :deep(strong small) {margin-left:var(--space-1);font-size:var(--text-caption)}
}
</style>
