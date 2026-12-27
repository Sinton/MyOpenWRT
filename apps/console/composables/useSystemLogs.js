import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { readSystemLogs } from '@/api/logs.js'
import { FirmwareSessionExpired } from '@/api/monitor.js'
import { LogTab, normalizeLogEntries } from '@/domain/monitor/logs.js'
import { SECOND_MS } from '@/domain/monitor/refresh.js'

export const AUTO_REFRESH_SECONDS = 6
const REQUEST_TIMEOUT_MS = 12000
const sources = [LogTab.SYSLOG,LogTab.KERNEL]
export function useSystemLogs(activeTab,onSessionExpired) {
  const logs = shallowRef({})
  const captured = ref('')
  const loading = ref(false)
  const error = ref('')
  const autoRefresh = ref(false)
  const ready = computed(() => {
    const tab = activeTab.value
    if (!tab || tab === LogTab.EVENTS) { return true }
    const required = tab === LogTab.INBOX ? sources : [tab]
    return required.every(source => Object.hasOwn(logs.value, source))
  })
  let pending
  let timer
  function cancel() {
    clearTimeout(timer)
    pending?.abort()
    pending = null
    loading.value = false
  }
  function schedule() {
    clearTimeout(timer)
    if (autoRefresh.value && !loading.value && !document.hidden && activeTab.value && activeTab.value!==LogTab.EVENTS) {
      timer = setTimeout(reload,AUTO_REFRESH_SECONDS * SECOND_MS)
    }
  }
  async function reload() {
    cancel()
    const tab = activeTab.value
    if (!tab || tab===LogTab.EVENTS || document.hidden) { return }
    const selected = tab===LogTab.INBOX ? sources : [tab]
    const controller = new AbortController()
    pending = controller
    const timeout = setTimeout(() => controller.abort(),REQUEST_TIMEOUT_MS)
    loading.value = true
    error.value = ''
    try {
      const results = await Promise.allSettled(selected.map(source=>readSystemLogs(source,controller.signal)))
      if (pending!==controller) { return }
      const next = {...logs.value}
      const failures = []
      for (const [index,result] of results.entries()) {
        const source = selected[index]
        if (result.status==='fulfilled') {
          next[source] = normalizeLogEntries(result.value.entries,source)
          captured.value = result.value.captured ?? ''
        } else if (result.reason instanceof FirmwareSessionExpired) {
          cancel()
          onSessionExpired?.()
          return
        } else {
          const label = source===LogTab.SYSLOG ? '系统日志' : '内核日志'
          const reason = controller.signal.aborted ? '读取超时' : '读取失败'
          const fallback = next[source]?.length ? '，保留上次结果' : ''
          failures.push(label + reason + fallback)
        }
      }
      logs.value = next
      error.value = failures.join('，')
    } finally {
      clearTimeout(timeout)
      if (pending===controller) {
        pending = null
        loading.value = false
        schedule()
      }
    }
  }
  watch(activeTab,(nextTab,prevTab) => {
    error.value = ''
    captured.value = ''
    if (!nextTab) {
      cancel()
      logs.value = {}
      return
    }
    if (!prevTab) {
      logs.value = {}
    }
    reload()
  },{flush:'sync'})
  watch(autoRefresh,schedule)
  onMounted(() => {
    document.addEventListener('visibilitychange',reload)
    reload()
  })
  onUnmounted(() => {
    cancel()
    document.removeEventListener('visibilitychange',reload)
  })
  return { logs,captured,loading,ready,error,autoRefresh,reload }
}
