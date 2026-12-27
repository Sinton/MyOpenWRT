/**
 * Pure domain constants and calculations for browser-driven + R4A WAN hardware-linked speed testing.
 */

const BITS_PER_BYTE = 8
const KILO = 1000
const MEGA_BPS = 1000 * 1000
const HIGH_RATE_THRESHOLD = 100

export const SpeedTarget = Object.freeze({
  GLOBAL: 'global',
  DOMESTIC: 'domestic'
})

export const SpeedPhase = Object.freeze({
  IDLE: 'idle',
  LATENCY: 'latency',
  DOWNLOAD: 'download',
  UPLOAD: 'upload',
  DONE: 'done',
  ABORTED: 'aborted',
  ERROR: 'error'
})

export const speedTargetOptions = Object.freeze([
  { label: '国际 / 代理', value: SpeedTarget.GLOBAL },
  { label: '国内直连', value: SpeedTarget.DOMESTIC }
])

export const SPEED_ENDPOINTS = Object.freeze({
  [SpeedTarget.GLOBAL]: Object.freeze({
    id: SpeedTarget.GLOBAL,
    name: 'Cloudflare 全球测速源',
    latencyUrl: 'https://speed.cloudflare.com/__down?bytes=0',
    latencyMethod: 'GET',
    downloadUrl: 'https://speed.cloudflare.com/__down?bytes=25000000',
    uploadUrl: 'https://speed.cloudflare.com/__up',
    supportsUpload: true
  }),
  [SpeedTarget.DOMESTIC]: Object.freeze({
    id: SpeedTarget.DOMESTIC,
    name: '阿里云国内多线 CDN',
    latencyUrl: 'https://cdn.npmmirror.com/packages/typescript/5.6.3/typescript-5.6.3.tgz',
    latencyMethod: 'HEAD',
    downloadUrl: 'https://cdn.npmmirror.com/packages/%40next/swc-linux-x64-gnu/15.0.0/swc-linux-x64-gnu-15.0.0.tgz',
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

export function formatMbps(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—'
  }
  if (value <= 0) {
    return '0'
  }
  if (value >= HIGH_RATE_THRESHOLD) {
    return value.toFixed(1)
  }
  return value.toFixed(2)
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
    jitterMs: Math.round(jitter * 10) / 10
  }
}

export function extractWanMbps(sample) {
  const ports = Array.isArray(sample?.ports) ? sample.ports : []
  const wan = ports.find(port => port.name === 'WAN')
  const rxBps = Number.isFinite(wan?.receive) && wan.receive >= 0 ? wan.receive : null
  const txBps = Number.isFinite(wan?.transmit) && wan.transmit >= 0 ? wan.transmit : null
  return {
    wanUp: Boolean(sample?.wanUp),
    downMbps: rxBps !== null ? Math.round((rxBps / MEGA_BPS) * 100) / 100 : null,
    upMbps: txBps !== null ? Math.round((txBps / MEGA_BPS) * 100) / 100 : null
  }
}

export function describeSpeedRoute(target, sample) {
  if (sample && sample.wanUp === false) {
    return { tone: 'warning', label: 'WAN 未连接' }
  }
  const proxyRunning = Boolean(sample?.proxy?.running)
  if (target === SpeedTarget.DOMESTIC) {
    if (proxyRunning) {
      return { tone: 'positive', label: '国内直连分流' }
    }
    return { tone: 'positive', label: 'WAN 国内直连' }
  }
  if (proxyRunning) {
    const nodeName = sample?.proxy?.selectedNodeName
    if (nodeName) {
      return { tone: 'info', label: `代理分流 · ${nodeName}` }
    }
    return { tone: 'info', label: '代理分流运行中' }
  }
  return { tone: 'positive', label: 'WAN 国际直连' }
}

export function describeSpeedPhase(phase, endpointName) {
  if (phase === SpeedPhase.LATENCY) {
    return `正在测量响应延迟与抖动 · ${endpointName}`
  }
  if (phase === SpeedPhase.DOWNLOAD) {
    return `正在并发测量下载带宽 · ${endpointName}`
  }
  if (phase === SpeedPhase.UPLOAD) {
    return `正在测量上传带宽 · ${endpointName}`
  }
  return ''
}
