import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { readTrafficUsage } from '@/api/monitor.js'

const REFRESH_MS = 30000
const TIMEOUT_MS = 10000

export function useTrafficUsage() {
  const usage = shallowRef(null)
  const loading = ref(true)
  const error = ref('')
  let timer
  let pending

  function stop() {
    clearTimeout(timer)
    pending?.abort()
    pending = null
  }

  async function refresh() {
    stop()
    if (document.hidden) { return }
    const controller = new AbortController()
    pending = controller
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const result = await readTrafficUsage(controller.signal)
      if (pending === controller) {
        usage.value = result
        error.value = ''
      }
    } catch {
      if (pending === controller) { error.value = '无法读取历史用量，请稍后重试。' }
    } finally {
      clearTimeout(timeout)
      if (pending === controller) {
        loading.value = false
        if (!document.hidden) { timer = setTimeout(refresh, REFRESH_MS) }
      }
    }
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', refresh)
    refresh()
  })
  onUnmounted(() => {
    stop()
    document.removeEventListener('visibilitychange', refresh)
  })
  return { usage, loading, error, refresh }
}
