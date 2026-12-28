import { computed, ref, shallowRef, watch, onMounted, onUnmounted } from 'vue'
import { FirmwareSessionExpired, readStatus } from '@/api/monitor.js'
import { SAMPLE_SECONDS, SECOND_MS } from '@/domain/monitor/refresh.js'

const POLL_MS = SAMPLE_SECONDS * SECOND_MS
const MAX_BACKOFF_MS = 30000
const TIMEOUT_MS = 15000

export function useMonitor(onSessionExpired, initialSample = null) {
  const sample = shallowRef(initialSample)
  const error = ref('')
  const lastSuccess = ref(initialSample?.captured ?? '')
  const resourceSample = shallowRef(initialSample)
  const resourceSeconds = ref(SAMPLE_SECONDS)
  let timer
  let resourceTimer
  let pending
  let generation = 0
  let consecutiveFailures = 0

  function stop() {
    generation++
    clearTimeout(timer)
    pending?.abort()
  }

  async function refresh() {
    stop()
    if (document.hidden) {
      return
    }
    const request = generation
    const controller = new AbortController()
    pending = controller
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const result = await readStatus(controller.signal)
      if (request === generation) {
        consecutiveFailures = 0
        sample.value = result
        if (result) {
          lastSuccess.value = result.captured
          if (!resourceSample.value || resourceSeconds.value === SAMPLE_SECONDS) {
            resourceSample.value = result
          }
        }
        error.value = ''
      }
    } catch (reason) {
      if (request === generation) {
        if (reason instanceof FirmwareSessionExpired) {
          stop()
          onSessionExpired?.()
          return
        }
        consecutiveFailures++
        sample.value = null
        resourceSample.value = null
        error.value = reason.constructor === Error ? reason.message : '路由器状态服务无响应，请检查网络连接。'
      }
    } finally {
      clearTimeout(timeout)
      if (request === generation) {
        const delay = consecutiveFailures <= 1
          ? POLL_MS
          : Math.min(POLL_MS * 2 ** (consecutiveFailures - 1), MAX_BACKOFF_MS)
        timer = setTimeout(refresh, delay)
      }
    }
  }

  function visibility() {
    if (document.hidden) {
      stop()
      clearInterval(resourceTimer)
      return
    }
    consecutiveFailures = 0
    error.value = ''
    scheduleResources()
    refresh()
  }

  function scheduleResources() {
    clearInterval(resourceTimer)
    if (document.hidden || resourceSeconds.value === SAMPLE_SECONDS) { return }
    resourceTimer = setInterval(() => {
      if (sample.value) { resourceSample.value = sample.value }
    }, resourceSeconds.value * SECOND_MS)
  }

  watch(resourceSeconds, () => {
    resourceSample.value = sample.value
    scheduleResources()
  })

  onMounted(() => {
    document.addEventListener('visibilitychange', visibility)
    if (sample.value) {
      timer = setTimeout(refresh, POLL_MS)
    } else {
      refresh()
    }
  })
  onUnmounted(() => {
    stop()
    clearInterval(resourceTimer)
    document.removeEventListener('visibilitychange', visibility)
  })
  const status = computed(() => {
    if (error.value) { return '采集异常' }
    if (!sample.value) { return '正在连接' }
    return '采集正常'
  })
  return { sample, error, lastSuccess, status, resourceSample, resourceSeconds, onSessionExpired }
}
