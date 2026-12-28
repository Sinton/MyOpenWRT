import { speedCommand } from './proxy.js'
import { requestId } from './requestId.js'
import { calculateMbps, summarizeLatencies, SpeedPhase, phaseNames } from '@/domain/network/speedtest.js'

const POLL_MS = 500
const TIMEOUT_MS = 40_000
const MIN_WINDOW_MS = 600
const stages = Object.freeze({ latency: 5, download: 20, upload: 75 })
const DOWNLOAD_MS = 6000
const UPLOAD_MS = 4500
const BYTES_PER_MB = 1_000_000

function readSnapshot(snapshot, { upload, limit }) {
  const { phase, status, down, downMs, up, upMs } = snapshot
  if (!Object.hasOwn(stages, phase) || ![down, downMs, up, upMs].every(n => Number.isFinite(n) && n >= 0)) {
    throw new Error('节点测速数据格式无效。')
  }
  const finished = status === 'done'
  const sending = phase === SpeedPhase.UPLOAD
  const budget = limit * BYTES_PER_MB
  const downBudget = upload ? budget * 0.8 : budget
  if (down + up > budget || (sending && !upload) ||
      (finished && (down === 0 || downMs === 0 || (upload && (!sending || up === 0 || upMs === 0))))) {
    throw new Error('节点测速结果不完整，请检查线路。')
  }
  const result = {
    phase, progress: stages[phase], bytes: down + up,
    ...summarizeLatencies(snapshot.latencies),
    liveMbps: null
  }
  if (phase === SpeedPhase.DOWNLOAD) {
    const end = upload ? stages.upload : 100
    const ratio = Math.min(1, Math.max(downMs / DOWNLOAD_MS, down / downBudget))
    result.progress += Math.round((end - stages.download) * ratio)
  } else if (sending) {
    const ratio = Math.min(1, Math.max(upMs / UPLOAD_MS, up / (budget - down)))
    result.progress += Math.round((100 - stages.upload) * ratio)
  }
  const download = calculateMbps(down, downMs)
  const uploaded = calculateMbps(up, upMs)
  if (finished || sending) {
    result.downloadMbps = download
    result.shortSample = downMs < MIN_WINDOW_MS
  }
  if (finished && upload) {
    result.uploadMbps = uploaded
    result.shortSample ||= upMs < MIN_WINDOW_MS
  }
  if (status === 'running') { result.liveMbps = sending ? uploaded : download }
  return result
}

export async function runNodeSpeed({ signal, onProgress, options }) {
  const id = requestId()
  const start = Date.now()
  let done = false
  let accepted = false
  try {
    let snapshot = await speedCommand('start', id, options)
    accepted = true
    while (!signal.aborted) {
      if (Date.now() - start > TIMEOUT_MS) { throw new Error('节点测速超时。') }
      const patch = readSnapshot(snapshot, options)
      onProgress(patch)
      done = snapshot.status !== 'running'
      if (snapshot.status === 'done') { return }
      if (done) { throw new Error('节点' + phaseNames[patch.phase] + '失败，请检查节点可用性。') }
      await new Promise(resolve => setTimeout(resolve, POLL_MS))
      if (signal.aborted) { break }
      snapshot = await speedCommand('poll', id)
    }
  } finally {
    if (!done && (accepted || signal.aborted)) {
      try {
        await speedCommand('cancel', id)
      } catch {
        onProgress({ stopWarning: '未确认任务停止，内核将在超时后自动结束。' })
      }
    }
  }
}
