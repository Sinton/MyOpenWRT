import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { FirmwareSessionExpired } from '@/api/monitor.js'
import { changeWan, readWanConfig, readWanStatus } from '@/api/wan.js'
import { SAMPLE_SECONDS, SECOND_MS } from '@/domain/monitor/refresh.js'
import { WanAction, readableStatus, wanPayload } from '@/domain/network/wan.js'
import { previewWan } from '@/domain/network/wanPreview.js'

const POLL_MS = SAMPLE_SECONDS*SECOND_MS
const READ_TIMEOUT = 12000
const done = {
  [WanAction.CONNECT]:'已请求连接', [WanAction.DISCONNECT]:'已请求断开', [WanAction.RECONNECT]:'已请求重拨',
  [WanAction.CONFIRM]:'已保留宽带配置', [WanAction.ROLLBACK]:'已请求恢复原配置'
}

const deviceOnly = import.meta.env?.MODE === 'firmware' || import.meta.env?.MODE === 'device'

export function useWan(monitor,dashboard) {
  const preview = deviceOnly || monitor ? null : previewWan(dashboard)
  const managed = Boolean(preview || monitor?.firmware)
  const snapshot = ref(null)
  const runtime = computed(()=>managed ? snapshot.value : readableStatus(monitor.sample))
  const saved = ref(null)
  const error = ref('')
  const actionError = ref('')
  const loading = ref(false)
  const busy = ref(false)
  const action = ref('')
  const remaining = ref(0)
  const ready = computed(()=>Boolean(runtime.value?.writable && saved.value && !error.value))
  let formValues
  let controller
  let timer
  let countdown
  let generation = 0
  let disposed = false
  let deadline = 0

  function stopRead() {
    generation++
    clearTimeout(timer)
    controller?.abort()
  }
  function expire(reason) {
    if (!(reason instanceof FirmwareSessionExpired)) { return false }
    monitor?.onSessionExpired?.()
    return true
  }
  function tick() {
    remaining.value = Math.max(0,Math.ceil((deadline-Date.now())/SECOND_MS))
  }
  async function refresh(reset = false) {
    if (!managed || disposed || busy.value) { return }
    stopRead()
    const current = generation
    const request = new AbortController()
    controller = request
    const timeout = setTimeout(()=>request.abort(),READ_TIMEOUT)
    loading.value = true
    try {
      const status = preview ? preview.status() : await readWanStatus(request.signal)
      if (current!==generation) { return }
      const ended = snapshot.value?.pending && !status.pending
      snapshot.value = status
      deadline = Date.now()+(status.pending?.remaining ?? 0)*SECOND_MS
      tick()
      if (!status.writable || status.pending) {
        saved.value = null
      } else if (reset || ended || !saved.value) {
        const config = preview ? preview.config() : await readWanConfig(request.signal)
        if (current!==generation) { return }
        saved.value = config
      }
      error.value = ''
      if (ended && !reset) { dashboard.notify('试用已结束，已重新读取路由器配置') }
    } catch (reason) {
      if (current!==generation || expire(reason)) { return }
      error.value = reason.constructor===Error ? reason.message : '宽带管理服务无响应，请检查连接。'
    } finally {
      clearTimeout(timeout)
      if (current===generation) {
        loading.value = false
        if (!error.value && !document.hidden) { timer = setTimeout(()=>refresh(),POLL_MS) }
      }
    }
  }
  function prepare(next,values) {
    if (busy.value || action.value || error.value) { return }
    formValues = values ? wanPayload(values) : null
    if (preview && values) { formValues.ipv6 = values.ipv6 }
    action.value = next
  }
  function cancel() {
    if (busy.value) { return }
    action.value = ''
    formValues = null
  }
  async function execute(next = action.value) {
    if (!next || busy.value || !managed || !runtime.value?.writable) { return }
    stopRead()
    busy.value = true
    loading.value = false
    actionError.value = ''
    const configChange = next===WanAction.APPLY
    const pending = runtime.value.pending
    const payload = pending ? {trial:pending.id} : {revision:saved.value?.revision}
    if (configChange) { payload.config = formValues }
    let reload = false
    try {
      if (preview) { preview.change(next,payload) }
      else { await changeWan(next,payload) }
      reload = configChange || Boolean(pending)
      if (!disposed && done[next]) { dashboard.notify((preview ? '模拟 · ' : '')+done[next]) }
    } catch (reason) {
      if (!disposed && !expire(reason)) {
        actionError.value = reason.constructor===Error ? reason.message : '操作结果未知，请核对连接状态后再操作。'
      }
    } finally {
      busy.value = false
      cancel()
      if (!disposed) { await refresh(reload) }
    }
  }
  function reload() {
    actionError.value = ''
    refresh(true)
  }
  function handleVisibility() {
    if (document.hidden) { clearTimeout(timer) }
    else if (!loading.value) { refresh() }
  }
  onMounted(()=>{
    if (!managed) { return }
    document.addEventListener('visibilitychange',handleVisibility)
    refresh()
    countdown = setInterval(tick,SECOND_MS)
  })
  onScopeDispose(()=>{
    disposed = true
    stopRead()
    clearInterval(countdown)
    document.removeEventListener('visibilitychange',handleVisibility)
    formValues = null
  })
  return {runtime,saved,loading,error,actionError,busy,action,ready,remaining,prepare,cancel,execute,reload}
}
