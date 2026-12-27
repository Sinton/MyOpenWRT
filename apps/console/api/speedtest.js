import {
  calculateMbps,
  SPEED_ENDPOINTS,
  SpeedPhase,
  SpeedTarget,
  summarizeLatencies
} from '@/domain/network/speedtest.js'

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
        throw error
      }
    } finally {
      clearTimeout(timer)
      unlink()
    }
  }
  if (!samples.length) {
    throw new Error('Latency probe failed')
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
  if (totalBytes <= 0) {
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
      resolve(sent > 0 ? calculateMbps(sent, elapsed) : null)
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
        } else if (completedBytes + activeLoaded > 0) {
          finishWindow()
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
        if (completedBytes + activeLoaded > 0) {
          finishWindow()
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

export async function runSpeedTest({ target = SpeedTarget.GLOBAL, signal, onProgress }) {
  const endpoint = SPEED_ENDPOINTS[target] ?? SPEED_ENDPOINTS[SpeedTarget.GLOBAL]
  const dlWeight = endpoint.supportsUpload ? DOWNLOAD_WEIGHT : DOWNLOAD_ONLY_WEIGHT

  const state = {
    phase: SpeedPhase.LATENCY,
    progress: 0,
    endpointName: endpoint.name,
    supportsUpload: endpoint.supportsUpload,
    latencyMs: null,
    jitterMs: null,
    downloadMbps: null,
    uploadMbps: null
  }

  function emit(patch) {
    Object.assign(state, patch)
    onProgress?.({ ...state })
  }

  try {
    emit({ phase: SpeedPhase.LATENCY, progress: 2 })
    const latency = await measureLatency(endpoint, signal, (ratio, partial) => {
      emit({
        progress: Math.round(ratio * LATENCY_WEIGHT),
        latencyMs: partial.latencyMs,
        jitterMs: partial.jitterMs
      })
    })
    emit({
      latencyMs: latency.latencyMs,
      jitterMs: latency.jitterMs,
      phase: SpeedPhase.DOWNLOAD,
      progress: LATENCY_WEIGHT
    })

    const downloadMbps = await measureDownload(endpoint, signal, (ratio, liveMbps) => {
      emit({
        progress: LATENCY_WEIGHT + Math.round(ratio * dlWeight),
        downloadMbps: liveMbps ?? state.downloadMbps
      })
    })
    emit({
      downloadMbps,
      progress: LATENCY_WEIGHT + dlWeight
    })

    if (endpoint.supportsUpload) {
      emit({ phase: SpeedPhase.UPLOAD })
      const uploadMbps = await measureUpload(endpoint, signal, (ratio, liveMbps) => {
        emit({
          progress: LATENCY_WEIGHT + DOWNLOAD_WEIGHT + Math.round(ratio * UPLOAD_WEIGHT),
          uploadMbps: liveMbps ?? state.uploadMbps
        })
      })
      emit({ uploadMbps })
    }

    emit({ phase: SpeedPhase.DONE, progress: 100 })
    return { ...state }
  } catch (error) {
    if (isAbortError(error)) {
      emit({ phase: SpeedPhase.ABORTED })
      throw error
    }
    emit({ phase: SpeedPhase.ERROR })
    throw new Error('无法连接测速源，请确认路由器 WAN 已接通外网或当前代理节点可用。')
  }
}
