import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { FirmwareSessionExpired } from '@/api/client.js'
import { runSpeedTest } from '@/api/speedtest.js'
import { runNodeSpeed } from '@/api/nodeSpeed.js'
import { useDashboard } from '@/stores/dashboard.js'
import { collectPeak, SpeedMode, SpeedPhase, speedStatus, SpeedTarget, SPEED_ENDPOINTS } from '@/domain/network/speedtest.js'

const DEFAULT_LIMIT = 100
const SESSION_RESULTS = 40
const TIME_FORMAT = { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }

export function useSpeedTest(props) {
  const { state, proxyRuntime, library, libraryRevision, speedResults, locked } = useDashboard()
  const intent = state.speedIntent
  state.speedIntent = null
  const mode = ref(intent ? SpeedMode.NODE : SpeedMode.WAN)
  const target = ref(SpeedTarget.AUTO)
  const upload = ref(true)
  const limit = ref(DEFAULT_LIMIT)
  const profileId = ref(intent?.profileId ?? '')
  const nodeId = ref(intent?.nodeId ?? '')
  const proxy = computed(() => mode.value === SpeedMode.NODE)
  const profile = computed(() => state.profiles.find(item => item.id === profileId.value))
  const node = computed(() => profile.value?.nodes.find(item => item.id === nodeId.value))
  const running = ref(false)
  const stopping = ref(false)
  let controller
  let active
  function selectProfile(id) {
    profileId.value = id
    const nodes = profile.value?.nodes ?? []
    const selected = id === proxyRuntime.profileId ? proxyRuntime.selectedNodeId : profile.value?.selected
    const preferred = nodes.find(item => item.id === selected && item.supported !== false)
    nodeId.value = preferred?.id ?? nodes.find(item => item.supported !== false)?.id ?? ''
  }
  watch([mode, () => library.ready, () => state.profiles], () => {
    if (!running.value && proxy.value && library.ready && !profileId.value) {
      selectProfile(proxyRuntime.profileId ?? state.currentId ?? state.profiles[0]?.id ?? '')
    }
  }, { immediate: true })
  const reason = computed(() => {
    if (!proxy.value) { return '' }
    if (library.loading) { return '正在读取订阅…' }
    if (library.error && !library.ready) { return library.error }
    if (!state.profiles.length) { return '请先在代理管理中添加订阅。' }
    if (!proxyRuntime.nodeSpeed) { return '当前固件未提供指定节点带宽测速。' }
    if (proxyRuntime.running && proxyRuntime.profileId !== profileId.value) {
      return '代理运行期间仅支持当前运行订阅内的节点。'
    }
    if (!node.value || node.value.supported === false) { return '请选择兼容的代理节点。' }
    if (locked.value) { return '请等待代理操作完成。' }
    return ''
  })
  const key = computed(() => {
    if (proxy.value) {
      return JSON.stringify([mode.value, profileId.value, profile.value?.updated, nodeId.value, limit.value, upload.value])
    }
    return JSON.stringify([mode.value, target.value, upload.value])
  })
  const result = computed(() => speedResults.get(key.value))
  const status = computed(() => speedStatus(result.value))
  const endpoint = computed(() => SPEED_ENDPOINTS[result.value?.endpoint ?? target.value])
  const canUpload = computed(() => proxy.value || endpoint.value?.supportsUpload !== false)
  const blocked = computed(() => props.disabled || Boolean(reason.value) || state.testingSpeed)
  const used = computed(() => ((result.value?.bytes ?? 0) / 1_000_000).toFixed(1))
  function measuredRate(phase, field) {
    const row = result.value
    if (running.value && row?.phase === phase) { return row.liveMbps }
    return row?.[field]
  }
  const down = computed(() => measuredRate(SpeedPhase.DOWNLOAD, 'downloadMbps'))
  const up = computed(() => measuredRate(SpeedPhase.UPLOAD, 'uploadMbps'))
  watch(() => props.monitor?.sample, sample => {
    if (active && !proxy.value && !stopping.value) { collectPeak(active, sample) }
  })
  function stop() {
    if (controller) {
      stopping.value = true
      controller.abort()
    }
  }
  onScopeDispose(stop)
  async function start() {
    if (blocked.value || running.value) { return }
    const id = key.value
    const row = reactive({
      phase: SpeedPhase.LATENCY, progress: 0, seenFresh: false,
      lastStamp: Date.parse(props.monitor?.sample?.captured) || 0
    })
    speedResults.delete(id)
    if (speedResults.size >= SESSION_RESULTS) { speedResults.delete(speedResults.keys().next().value) }
    speedResults.set(id, row)
    controller = new AbortController()
    active = row
    running.value = true
    state.testingSpeed = true
    const signal = controller.signal
    const onProgress = patch => Object.assign(row, patch)
    try {
      if (proxy.value) {
        const options = { profileId: profileId.value, nodeId: nodeId.value, revision: libraryRevision(),
          limit: limit.value, upload: upload.value }
        await runNodeSpeed({ signal, onProgress, options })
      } else {
        await runSpeedTest({ signal, onProgress, target: target.value, upload: upload.value })
      }
      if (!signal.aborted) { row.completed = new Date().toLocaleTimeString('zh-CN', TIME_FORMAT) }
    } catch (error) {
      if (error instanceof FirmwareSessionExpired) {
        props.monitor?.onSessionExpired?.()
        return
      }
      if (!signal.aborted) { row.error = error.message }
    } finally {
      row.cancelled = signal.aborted
      active = null
      controller = null
      running.value = false
      stopping.value = false
      state.testingSpeed = false
    }
  }
  return { mode, proxy, target, upload, limit, profileId, profile, node, nodeId, selectProfile,
    running, stopping, blocked, reason, result, status, endpoint, canUpload, used, down, up, start, stop }
}
