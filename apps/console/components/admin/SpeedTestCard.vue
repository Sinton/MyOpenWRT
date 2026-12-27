<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { Alert, Button, Card, Progress, Segmented, Statistic, StatusDot } from '@myopenwrt/ui'
import { isAbortError, runSpeedTest } from '@/api/speedtest.js'
import {
  describeSpeedPhase,
  describeSpeedRoute,
  extractWanMbps,
  formatMbps,
  SPEED_ENDPOINTS,
  SpeedPhase,
  SpeedTarget,
  speedTargetOptions
} from '@/domain/network/speedtest.js'

const props = defineProps({
  monitor: Object,
  disabled: Boolean
})

const target = ref(SpeedTarget.GLOBAL)
const phase = ref(SpeedPhase.IDLE)
const progress = ref(0)
const errorMessage = ref('')
const wanPeakDown = ref(null)
const wanPeakUp = ref(null)

const metrics = reactive({
  downloadMbps: null,
  uploadMbps: null,
  latencyMs: null,
  jitterMs: null
})

let activeController = null

const endpoint = computed(() => SPEED_ENDPOINTS[target.value] ?? SPEED_ENDPOINTS[SpeedTarget.GLOBAL])
const running = computed(() => (
  phase.value === SpeedPhase.LATENCY ||
  phase.value === SpeedPhase.DOWNLOAD ||
  phase.value === SpeedPhase.UPLOAD
))
const routeInfo = computed(() => describeSpeedRoute(target.value, props.monitor?.sample))
const phaseCaption = computed(() => describeSpeedPhase(phase.value, endpoint.value.name))

function observeWanPeak(sample) {
  if (!sample) {
    return
  }
  const { downMbps, upMbps } = extractWanMbps(sample)
  if (downMbps !== null && (wanPeakDown.value === null || downMbps > wanPeakDown.value)) {
    wanPeakDown.value = downMbps
  }
  if (upMbps !== null && (wanPeakUp.value === null || upMbps > wanPeakUp.value)) {
    wanPeakUp.value = upMbps
  }
}

watch(() => props.monitor?.sample, sample => {
  if (running.value) {
    observeWanPeak(sample)
  }
})

watch(target, () => {
  if (running.value) {
    return
  }
  errorMessage.value = ''
})

const downloadText = computed(() => formatMbps(metrics.downloadMbps))
const uploadText = computed(() => {
  if (!endpoint.value.supportsUpload) {
    return '—'
  }
  return formatMbps(metrics.uploadMbps)
})
const latencyText = computed(() => (metrics.latencyMs !== null ? String(metrics.latencyMs) : '—'))
const wanPeakText = computed(() => formatMbps(wanPeakDown.value))

const downloadDescription = computed(() => endpoint.value.name)
const uploadDescription = computed(() => {
  if (!endpoint.value.supportsUpload) {
    return '国内 CDN 仅测下行'
  }
  if (phase.value === SpeedPhase.UPLOAD) {
    return '正在测量上行流…'
  }
  return '浏览器至测速源上行'
})
const latencyDescription = computed(() => {
  if (metrics.jitterMs !== null) {
    return `抖动 ${metrics.jitterMs} ms`
  }
  return 'HTTPS 往返延迟'
})
const wanPeakDescription = computed(() => {
  if (wanPeakUp.value !== null && wanPeakUp.value > 0) {
    return `上行峰值 ${formatMbps(wanPeakUp.value)} Mbps`
  }
  return '路由器 WAN 口实测'
})

function stopTest() {
  if (activeController) {
    activeController.abort()
    activeController = null
  }
}

async function startTest() {
  if (running.value || props.disabled) {
    return
  }
  errorMessage.value = ''
  metrics.downloadMbps = null
  metrics.uploadMbps = null
  metrics.latencyMs = null
  metrics.jitterMs = null
  wanPeakDown.value = null
  wanPeakUp.value = null
  observeWanPeak(props.monitor?.sample)

  const controller = new AbortController()
  activeController = controller
  try {
    await runSpeedTest({
      target: target.value,
      signal: controller.signal,
      onProgress(snapshot) {
        phase.value = snapshot.phase
        progress.value = snapshot.progress
        metrics.latencyMs = snapshot.latencyMs
        metrics.jitterMs = snapshot.jitterMs
        metrics.downloadMbps = snapshot.downloadMbps
        metrics.uploadMbps = snapshot.uploadMbps
        observeWanPeak(props.monitor?.sample)
      }
    })
    props.monitor?.refresh?.()
  } catch (error) {
    if (!isAbortError(error)) {
      errorMessage.value = error.message
    }
  } finally {
    if (activeController === controller) {
      activeController = null
      if (running.value) {
        phase.value = SpeedPhase.IDLE
      }
    }
  }
}

function toggleTest() {
  if (running.value) {
    stopTest()
  } else {
    startTest()
  }
}

onBeforeUnmount(stopTest)
</script>

<template>
  <Card title="宽带与链路测速" class="speedtest-card">
    <template #heading>
      <StatusDot :tone="routeInfo.tone" :glow="routeInfo.tone === 'positive'">{{routeInfo.label}}</StatusDot>
    </template>
    <template #actions>
      <div class="inline speedtest-actions">
        <Segmented
          v-model="target"
          inline
          control-size="small"
          label="测速线路"
          :options="speedTargetOptions"
          :disabled="running || disabled"
        />
        <Button
          :variant="running ? 'secondary' : 'primary'"
          control-size="small"
          :disabled="disabled && !running"
          @click="toggleTest"
        >
          {{running ? '停止测速' : '开始测速'}}
        </Button>
      </div>
    </template>

    <div v-if="running" class="speedtest-progress">
      <Progress
        show-value
        compact
        :label="phaseCaption"
        :value="progress"
        :tone="phase === SpeedPhase.UPLOAD ? 'teal' : 'accent'"
      />
    </div>

    <Alert v-if="errorMessage" type="warning" class="speedtest-alert">{{errorMessage}}</Alert>

    <div class="speed-metrics">
      <Statistic
        label="下载速率"
        icon="ArrowDown"
        :value="downloadText"
        :unit="metrics.downloadMbps !== null ? 'Mbps' : ''"
        :description="downloadDescription"
      />
      <Statistic
        label="上传速率"
        icon="ArrowUp"
        :value="uploadText"
        :unit="endpoint.supportsUpload && metrics.uploadMbps !== null ? 'Mbps' : ''"
        :description="uploadDescription"
      />
      <Statistic
        label="响应延迟"
        icon="Timer"
        :value="latencyText"
        :unit="metrics.latencyMs !== null ? 'ms' : ''"
        :description="latencyDescription"
      />
      <Statistic
        label="WAN 口峰值"
        icon="Gauge"
        :value="wanPeakText"
        :unit="wanPeakDown !== null ? 'Mbps' : ''"
        :description="wanPeakDescription"
      />
    </div>
  </Card>
</template>

<style scoped>
.speedtest-card {display:grid;gap:var(--space-4)}
.speedtest-actions {flex-wrap:wrap;gap:var(--space-2)}
.speedtest-progress {display:grid}
.speedtest-alert {margin:0}
.speed-metrics {
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:var(--space-4);
  padding-top:var(--space-1);
}
.speed-metrics > :not(:first-child) {
  border-left:1px solid var(--line);
  padding-left:var(--space-4);
}
@media(max-width:1080px) {
  .speed-metrics {
    grid-template-columns:repeat(2,minmax(0,1fr));
    gap:var(--space-4) var(--space-3);
  }
  .speed-metrics > :nth-child(2n+1) {
    border-left:none;
    padding-left:0;
  }
}
@media(max-width:560px) {
  .speedtest-actions {width:100%;justify-content:space-between}
  .speed-metrics {
    grid-template-columns:minmax(0,1fr);
    gap:var(--space-3);
  }
  .speed-metrics > :not(:first-child) {
    border-left:none;
    padding-left:0;
    border-top:1px solid var(--line);
    padding-top:var(--space-3);
  }
}
</style>
