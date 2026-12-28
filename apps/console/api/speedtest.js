import {
  calculateMbps,
  SPEED_ENDPOINTS,
  SpeedPhase,
  SpeedTarget,
  summarizeLatencies
} from '../domain/network/speedtest.js'
import { setPreviewWanSpeedBurst } from './previewBackend.js'

const LATENCY_SAMPLES = 5
const PROBE_TIMEOUT_MS = 5000
const DOWNLOAD_CONCURRENCY = 3
const DOWNLOAD_DURATION_MS = 6000
const DOWNLOAD_WARMUP_MS = 600
const UPLOAD_DURATION_MS = 4500
const UPLOAD_CHUNK_BYTES = 1024 * 1024
const MIN_STREAM_ROUND_BYTES = 65536
const FAST_MOCK_YIELD_MS = 25
const PROGRESS_INTERVAL_MS = 160

const LATENCY_WEIGHT = 15
const DOWNLOAD_WEIGHT = 55
const UPLOAD_WEIGHT = 30
const DOWNLOAD_ONLY_WEIGHT = 85

function cacheBustUrl(baseUrl, tag) {
  const joiner = baseUrl.includes('?') ? '&' : '?'
  return `${baseUrl}${joiner}_st=${Date.now()}_${tag}_${Math.random().toString(36).slice(2, 8)}`
}

function createAbortError() {
  return new DOMException('Speed test aborted', 'AbortError')
}

export function isAbortError(error) {
  return Boolean(error && (error.name === 'AbortError' || error.code === 20))
}

function linkAbort(parentSignal, childController) {
  if (!parentSignal) {
    return () => {}
  }
  if (parentSignal.aborted) {
    childController.abort()
    return () => {}
  }
  const onAbort = () => childController.abort()
  parentSignal.addEventListener('abort', onAbort, { once: true })
  return () => parentSignal.removeEventListener('abort', onAbort)
}

async function measureLatency(endpoint, signal, onTick) {
  const samples = []
  for (let index = 0; index < LATENCY_SAMPLES; index += 1) {
    if (signal?.aborted) {
      throw createAbortError()
    }
    const probeController = new AbortController()
    const unlink = linkAbort(signal, probeController)
    const timer = setTimeout(() => probeController.abort(), PROBE_TIMEOUT_MS)
    const started = performance.now()
    try {
      const response = await fetch(cacheBustUrl(endpoint.latencyUrl, `lat${index}`), {
        method: endpoint.latencyMethod || 'GET',
        cache: 'no-store',
        mode: 'cors',
        credentials: 'omit',
        signal: probeController.signal
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      if (endpoint.latencyMethod !== 'HEAD' && response.body) {
        const reader = response.body.getReader()
        while (true) {
          const { done } = await reader.read()
          if (done) {
            break
          }
        }
      }
      samples.push(performance.now() - started)
      onTick((index + 1) / LATENCY_SAMPLES, summarizeLatencies(samples))
    } catch (error) {
      if (signal?.aborted) {
        throw createAbortError()
      }
      if (samples.length === 0 && index >= 1) {
        if (isAbortError(error)) { throw new Error('延迟探测超时，请检查线路或更换测速源。') }
        throw new Error('无法连接测速源，请检查网络或更换测速源。')
      }
    } finally {
      clearTimeout(timer)
      unlink()
    }
  }
  if (samples.length < 2) {
    throw new Error('有效延迟样本不足，请重新测速。')
  }
  return summarizeLatencies(samples)
}

async function measureDownload(endpoint, signal, onTick) {
  const phaseController = new AbortController()
  const unlink = linkAbort(signal, phaseController)
  const started = performance.now()
  let totalBytes = 0
  let warmupBytes = 0
  let warmupMark = 0
  let streamErrors = 0
  let windowEnded = false

  const endTimer = setTimeout(() => {
    windowEnded = true
    phaseController.abort()
  }, DOWNLOAD_DURATION_MS)

  const progressTimer = setInterval(() => {
    const elapsed = performance.now() - started
    const effectiveMbps = warmupMark > 0 && elapsed - warmupMark >= 350
      ? calculateMbps(totalBytes - warmupBytes, elapsed - warmupMark)
      : calculateMbps(totalBytes, elapsed)
    onTick(Math.min(1, elapsed / DOWNLOAD_DURATION_MS), effectiveMbps, totalBytes)
  }, PROGRESS_INTERVAL_MS)

  async function worker(workerIndex) {
    let round = 0
    while (!phaseController.signal.aborted) {
      round += 1
      try {
        const response = await fetch(cacheBustUrl(endpoint.downloadUrl, `dl${workerIndex}_${round}`), {
          method: 'GET',
          cache: 'no-store',
          mode: 'cors',
          credentials: 'omit',
          signal: phaseController.signal
        })
        if (!response.ok || !response.body) {
          throw new Error(`HTTP ${response.status}`)
        }
        const reader = response.body.getReader()
        let roundBytes = 0
        while (!phaseController.signal.aborted) {
          const { done, value } = await reader.read()
          if (done) {
            break
          }
          if (value) {
            roundBytes += value.byteLength
            totalBytes += value.byteLength
            const elapsed = performance.now() - started
            if (warmupMark === 0 && elapsed >= DOWNLOAD_WARMUP_MS) {
              warmupMark = elapsed
              warmupBytes = totalBytes
            }
          }
        }
        if (!phaseController.signal.aborted && roundBytes < MIN_STREAM_ROUND_BYTES) {
          await new Promise(resolve => setTimeout(resolve, FAST_MOCK_YIELD_MS))
        }
      } catch (error) {
        if (phaseController.signal.aborted || windowEnded) {
          return
        }
        streamErrors += 1
        if (totalBytes === 0 && streamErrors >= DOWNLOAD_CONCURRENCY) {
          phaseController.abort()
          throw error
        }
        return
      }
    }
  }

  try {
    const workers = Array.from({ length: DOWNLOAD_CONCURRENCY }, (_, idx) => worker(idx))
    await Promise.all(workers)
  } finally {
    clearTimeout(endTimer)
    clearInterval(progressTimer)
    unlink()
  }

  if (signal?.aborted) {
    throw createAbortError()
  }
  const totalElapsed = Math.min(performance.now() - started, DOWNLOAD_DURATION_MS + 400)
  if (!windowEnded || totalBytes <= 0) {
    throw new Error('Zero download bytes')
  }
  if (warmupMark > 0 && totalElapsed - warmupMark >= 600 && totalBytes > warmupBytes) {
    return calculateMbps(totalBytes - warmupBytes, totalElapsed - warmupMark)
  }
  return calculateMbps(totalBytes, totalElapsed)
}

function measureUpload(endpoint, signal, onTick) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }
    const payload = new Uint8Array(UPLOAD_CHUNK_BYTES)
    const started = performance.now()
    let completedBytes = 0
    let activeLoaded = 0
    let activeXhr = null
    let finished = false

    const progressTimer = setInterval(() => {
      const elapsed = performance.now() - started
      const sent = completedBytes + activeLoaded
      onTick(Math.min(1, elapsed / UPLOAD_DURATION_MS), calculateMbps(sent, elapsed))
    }, PROGRESS_INTERVAL_MS)

    function cleanup() {
      clearInterval(progressTimer)
      clearTimeout(endTimer)
      if (signal) {
        signal.removeEventListener('abort', onParentAbort)
      }
    }

    function finishWindow() {
      if (finished) {
        return
      }
      finished = true
      const sent = completedBytes + activeLoaded
      if (activeXhr) {
        activeXhr.abort()
      }
      cleanup()
      const elapsed = Math.min(performance.now() - started, UPLOAD_DURATION_MS + 300)
      if (completedBytes === 0) {
        reject(new Error('Upload incomplete'))
        return
      }
      resolve(calculateMbps(sent, elapsed))
    }

    function onParentAbort() {
      if (finished) {
        return
      }
      finished = true
      if (activeXhr) {
        activeXhr.abort()
      }
      cleanup()
      reject(createAbortError())
    }

    const endTimer = setTimeout(finishWindow, UPLOAD_DURATION_MS)
    if (signal) {
      signal.addEventListener('abort', onParentAbort, { once: true })
    }

    function sendNext(round) {
      if (finished) {
        return
      }
      const roundStarted = performance.now()
      const xhr = new XMLHttpRequest()
      activeXhr = xhr
      activeLoaded = 0
      xhr.open('POST', cacheBustUrl(endpoint.uploadUrl, `ul${round}`), true)
      xhr.upload.onprogress = event => {
        if (!finished && event.lengthComputable) {
          activeLoaded = event.loaded
        }
      }
      xhr.onload = () => {
        if (finished) {
          return
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          completedBytes += Math.max(activeLoaded, UPLOAD_CHUNK_BYTES)
          activeLoaded = 0
          if (performance.now() - started < UPLOAD_DURATION_MS) {
            if (performance.now() - roundStarted < FAST_MOCK_YIELD_MS) {
              setTimeout(() => sendNext(round + 1), FAST_MOCK_YIELD_MS)
            } else {
              sendNext(round + 1)
            }
          } else {
            finishWindow()
          }
        } else {
          finished = true
          cleanup()
          reject(new Error(`Upload HTTP ${xhr.status}`))
        }
      }
      xhr.onerror = () => {
        if (finished) {
          return
        }
        finished = true
        cleanup()
        reject(new Error('Upload network error'))
      }
      xhr.send(payload)
    }

    sendNext(1)
  })
}

async function runPreviewSpeedTest({ target, upload, signal, onProgress }) {
  const endpoint = target === SpeedTarget.DOMESTIC
    ? SPEED_ENDPOINTS[SpeedTarget.DOMESTIC]
    : SPEED_ENDPOINTS[SpeedTarget.GLOBAL]
  const send = Boolean(upload && endpoint.supportsUpload)
  const stepDelay = ms => new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(createAbortError())
    }, { once: true })
  })

  try {
    onProgress({ phase: SpeedPhase.LATENCY, progress: 8, endpoint: endpoint.id })
    await stepDelay(140)
    onProgress({
      latencyMs: endpoint.id === SpeedTarget.DOMESTIC ? 14 : 26,
      jitterMs: 1.8,
      phase: SpeedPhase.DOWNLOAD,
      progress: LATENCY_WEIGHT
    })
    const downSteps = [268.4, 412.6, 486.4]
    setPreviewWanSpeedBurst({ downMbps: 512.8, upMbps: 14.2 })
    for (let idx = 0; idx < downSteps.length; idx += 1) {
      await stepDelay(160)
      const weight = send ? DOWNLOAD_WEIGHT : DOWNLOAD_ONLY_WEIGHT
      onProgress({
        progress: LATENCY_WEIGHT + Math.round(((idx + 1) / downSteps.length) * weight),
        liveMbps: downSteps[idx]
      })
    }
    onProgress({ downloadMbps: 486.4, liveMbps: null })
    if (!send) {
      return
    }
    onProgress({ phase: SpeedPhase.UPLOAD, progress: LATENCY_WEIGHT + DOWNLOAD_WEIGHT })
    const upSteps = [34.2, 48.8, 52.6]
    setPreviewWanSpeedBurst({ downMbps: 8.4, upMbps: 55.2 })
    for (let idx = 0; idx < upSteps.length; idx += 1) {
      await stepDelay(150)
      onProgress({
        progress: LATENCY_WEIGHT + DOWNLOAD_WEIGHT + Math.round(((idx + 1) / upSteps.length) * UPLOAD_WEIGHT),
        liveMbps: upSteps[idx]
      })
    }
    onProgress({ uploadMbps: 52.6, liveMbps: null })
  } finally {
    setPreviewWanSpeedBurst(null)
  }
}

export async function runSpeedTest({ target, upload, signal, onProgress }) {
  if (import.meta.env?.MODE === 'preview') {
    return runPreviewSpeedTest({ target, upload, signal, onProgress })
  }
  let endpoint = SPEED_ENDPOINTS[target] ?? SPEED_ENDPOINTS[SpeedTarget.GLOBAL]
  let latency
  function probe() {
    onProgress({ phase: SpeedPhase.LATENCY, progress: 0, endpoint: endpoint.id })
    return measureLatency(endpoint, signal, ratio => {
      onProgress({ progress: Math.round(ratio * LATENCY_WEIGHT) })
    })
  }
  try {
    latency = await probe()
  } catch (error) {
    if (target !== SpeedTarget.AUTO || signal.aborted) { throw error }
    endpoint = SPEED_ENDPOINTS[SpeedTarget.DOMESTIC]
    latency = await probe()
  }
  const send = upload && endpoint.supportsUpload
  const weight = send ? DOWNLOAD_WEIGHT : DOWNLOAD_ONLY_WEIGHT
  onProgress({ ...latency, phase: SpeedPhase.DOWNLOAD, progress: LATENCY_WEIGHT })
  try {
    const downloadMbps = await measureDownload(endpoint, signal, (ratio, liveMbps) => {
      onProgress({ progress: LATENCY_WEIGHT + Math.round(ratio * weight), liveMbps })
    })
    onProgress({ downloadMbps, liveMbps: null })
  } catch {
    throw new Error('下载测速失败，未获得完整的下载样本。')
  }
  if (!send) { return }
  onProgress({ phase: SpeedPhase.UPLOAD, progress: LATENCY_WEIGHT + DOWNLOAD_WEIGHT })
  try {
    const uploadMbps = await measureUpload(endpoint, signal, (ratio, liveMbps) => {
      onProgress({ progress: LATENCY_WEIGHT + DOWNLOAD_WEIGHT + Math.round(ratio * UPLOAD_WEIGHT), liveMbps })
    })
    onProgress({ uploadMbps, liveMbps: null })
  } catch {
    throw new Error('上传测速失败，已保留下载和延迟结果。')
  }
}
