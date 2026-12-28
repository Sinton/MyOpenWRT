/**
 * Speed test capabilities, display states and WAN sampling.
 */

const BITS_PER_BYTE = 8
const KILO = 1000
const MEGA_BPS = 1000 * 1000

export const SpeedTarget = Object.freeze({
  AUTO: 'auto',
  GLOBAL: 'global',
  DOMESTIC: 'domestic'
})

export const SpeedPhase = Object.freeze({
  LATENCY: 'latency',
  DOWNLOAD: 'download',
  UPLOAD: 'upload'
})

export const speedTargetOptions = Object.freeze([
  { label: '自动选择', value: SpeedTarget.AUTO },
  { label: 'Cloudflare', value: SpeedTarget.GLOBAL },
  { label: '国内 CDN', value: SpeedTarget.DOMESTIC }
])

const origins = typeof __SPEED_ORIGINS__ === 'undefined' ? {} : __SPEED_ORIGINS__
export const SPEED_ENDPOINTS = Object.freeze({
  [SpeedTarget.GLOBAL]: Object.freeze({
    id: SpeedTarget.GLOBAL,
    name: 'Cloudflare',
    latencyUrl: origins.global + '/__down?bytes=0',
    latencyMethod: 'GET',
    downloadUrl: origins.global + '/__down?bytes=25000000',
    uploadUrl: origins.global + '/__up',
    supportsUpload: true
  }),
  [SpeedTarget.DOMESTIC]: Object.freeze({
    id: SpeedTarget.DOMESTIC,
    name: '国内 CDN',
    latencyUrl: origins.domestic + '/packages/typescript/5.6.3/typescript-5.6.3.tgz',
    latencyMethod: 'HEAD',
    downloadUrl: origins.domestic + '/packages/%40next/swc-linux-x64-gnu/15.0.0/swc-linux-x64-gnu-15.0.0.tgz',
    uploadUrl: '',
    supportsUpload: false
  })
})

export function calculateMbps(bytes, elapsedMs) {
  if (!Number.isFinite(bytes) || !Number.isFinite(elapsedMs) || bytes < 0 || elapsedMs <= 0) {
    return null
  }
  const mbps = (bytes * BITS_PER_BYTE) / (elapsedMs * KILO)
  return Math.round(mbps * 100) / 100
}

export function summarizeLatencies(samplesMs) {
  if (!Array.isArray(samplesMs)) {
    return { latencyMs: null, jitterMs: null }
  }
  const valid = samplesMs.filter(val => Number.isFinite(val) && val >= 0)
  if (!valid.length) {
    return { latencyMs: null, jitterMs: null }
  }
  // Exclude initial DNS + TLS cold handshake sample when enough warm probes exist.
  const warm = valid.length >= 3 ? valid.slice(1) : valid
  const sorted = [...warm].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  let median = sorted[mid]
  if (sorted.length % 2 === 0) {
    median = (sorted[mid - 1] + sorted[mid]) / 2
  }
  let jitter = 0
  if (warm.length >= 2) {
    let deltaSum = 0
    for (let idx = 1; idx < warm.length; idx += 1) {
      deltaSum += Math.abs(warm[idx] - warm[idx - 1])
    }
    jitter = deltaSum / (warm.length - 1)
  }
  return {
    latencyMs: Math.max(1, Math.round(median)),
    jitterMs: warm.length < 2 ? null : Math.round(jitter * 10) / 10
  }
}

export function extractWanMbps(sample) {
  const ports = Array.isArray(sample?.ports) ? sample.ports : []
  const wan = ports.find(port => port.role === 'wan') ?? ports.find(port => port.name === 'WAN')
  const rxBps = Number.isFinite(wan?.receive) && wan.receive >= 0 ? wan.receive : null
  const txBps = Number.isFinite(wan?.transmit) && wan.transmit >= 0 ? wan.transmit : null
  return {
    wanUp: Boolean(sample?.wanUp),
    downMbps: rxBps !== null ? Math.round((rxBps / MEGA_BPS) * 100) / 100 : null,
    upMbps: txBps !== null ? Math.round((txBps / MEGA_BPS) * 100) / 100 : null
  }
}

export const SpeedMode = Object.freeze({ WAN: 'wan', NODE: 'node' })
export const modeOptions = [
  { label: '宽带测速', value: SpeedMode.WAN },
  { label: '代理测速', value: SpeedMode.NODE }
]
export const budgets = [50, 100, 250, 500].map(value => ({ label: value + ' MB', value }))
export const phaseNames = Object.freeze({
  [SpeedPhase.LATENCY]: '测试延迟', [SpeedPhase.DOWNLOAD]: '测试下载', [SpeedPhase.UPLOAD]: '测试上传'
})
export function speedStatus(result) {
  if (!result) { return { label: '尚未测速', tone: 'neutral' } }
  if (result.cancelled) { return { label: '已停止', tone: 'neutral' } }
  if (result.error) {
    const partial = result.latencyMs != null || result.downloadMbps != null
    return { label: partial ? '部分完成' : '测速失败', tone: 'warning' }
  }
  if (result.completed) {
    return { label: '已完成 · ' + result.completed, tone: 'positive' }
  }
  return { label: phaseNames[result.phase], tone: 'info' }
}

// The first new interval can straddle the test start. Require two fresh
// router timestamps instead of comparing the router clock to the PC clock.
export function collectPeak(result, sample) {
  const stamp = Date.parse(sample?.captured)
  if (!Number.isFinite(stamp) || stamp <= result.lastStamp) { return }
  const previous = result.lastStamp
  result.lastStamp = stamp
  if (sample.wanUp !== true || !result.seenFresh || stamp - previous > 6000) {
    result.seenFresh = sample.wanUp === true
    return
  }
  const { downMbps, upMbps } = extractWanMbps(sample)
  if (downMbps !== null) { result.peakDown = Math.max(result.peakDown ?? 0, downMbps) }
  if (upMbps !== null) { result.peakUp = Math.max(result.peakUp ?? 0, upMbps) }
}
