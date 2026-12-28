import { computed, reactive, onMounted, onScopeDispose } from 'vue'
import { FirmwareSessionExpired } from '@/api/client.js'
import { profileId } from '@/api/requestId.js'
import { controlProxy, proxyError } from '@/api/proxy.js'
import { fetchSubscription, readSubscriptions, writeSubscriptions } from '@/api/subscriptions.js'
import { createProxyQueue, JobState } from './proxyQueue.js'
import { makeProfile } from '@/domain/proxy/profiles.js'
import { Panel } from '@/domain/dashboard.js'

export function createSubscriptions(state, log, onSessionExpired = null) {
  const persistent = state.persistentSubscriptions ?? state.canFetchSubscriptions
  let disposed = false
  onScopeDispose(()=>{ disposed = true })

  function handleExpired(error) {
    if (error instanceof FirmwareSessionExpired) {
      onSessionExpired?.()
      return true
    }
    return false
  }
  let revision = 0
  let addresses = {}
  const library = reactive({ ready: !persistent, loading: persistent, saving: false, error: '', updateError: {} })
  const proxyRuntime = reactive({
    nodeSpeed:false, geoipCN:false, probing:false, probeMemoryKiB:null, probeBatch:null, completed:0, total:0,
    available: false, running: false, tproxy: false, profileId: null, selectedNodeId: null,
    selectedNodeName: null, mixedPort: null, skippedNodes: 0, delays: {}, error: '', busy: null
  })
  const profile = computed(() => state.profiles.find(item => item.id === state.currentId))
  const editing = computed(() => state.profiles.find(item => item.id === state.editId))
  const selectedNode = computed(() => profile.value?.nodes.find(node => node.id === profile.value.selected))
  const queue = createProxyQueue()
  const queued = queue.pending
  const mutating = computed(() =>
    !library.ready || library.loading || library.saving ||
    proxyRuntime.busy === 'toggle' || proxyRuntime.busy === 'switch' || queue.profiles.size > 0
  )
  const locked = computed(()=>queued.value || !!proxyRuntime.busy || !library.ready || library.loading || library.saving)
  const canQueue = computed(()=>!state.busy && library.ready && !library.loading && (queued.value || !locked.value))
  const updateState = id=>queue.profiles.get(id)
  const probeState = id=>queue.nodes.get(id)

  function syncProxy(next) {
    if (!next || typeof next !== 'object') { return }
    proxyRuntime.nodeSpeed = next.nodeSpeed === true
    proxyRuntime.geoipCN = next.geoipCN===true
    proxyRuntime.probing = Boolean(next.probing)
    proxyRuntime.probeMemoryKiB = next.probeMemoryKiB
    proxyRuntime.probeBatch = next.probeBatch
    proxyRuntime.available = Boolean(next.available)
    proxyRuntime.running = Boolean(next.running)
    proxyRuntime.tproxy = Boolean(next.tproxy)
    proxyRuntime.profileId = next.profileId ?? null
    proxyRuntime.selectedNodeId = next.selectedNodeId ?? null
    proxyRuntime.selectedNodeName = next.selectedNodeName ?? null
    proxyRuntime.mixedPort = next.mixedPort ?? null
    proxyRuntime.skippedNodes = next.skippedNodes ?? 0
    if (next.delays && typeof next.delays === 'object') {
      proxyRuntime.delays = next.delayProfileId && next.delayProfileId!==state.currentId ? {} : next.delays
    }
    proxyRuntime.error = next.error ? proxyError(next.error) : ''
  }

  function apply(next) {
    state.profiles = next.profiles
    state.currentId = next.currentId
    addresses = next.addresses
    if (next.proxy) { syncProxy(next.proxy) }
    else { proxyRuntime.delays = {} }
  }

  async function load() {
    if (!persistent || library.saving || queued.value || proxyRuntime.busy) { return }
    library.loading = true
    library.error = ''
    try {
      const result = await readSubscriptions()
      apply(result)
      revision = result.revision
      library.ready = true
    } catch (error) {
      if (handleExpired(error)) { return }
      library.error = '无法读取路由器订阅，请重试。'
    } finally {
      library.loading = false
    }
  }

  onMounted(load)

  async function commit(profiles, currentId, nextAddresses = addresses, extraPayload = null) {
    if (!library.ready || library.saving) { throw new Error('订阅正在同步，请稍后重试。') }
    library.saving = true
    try {
      const next = { revision, profiles, currentId, addresses: nextAddresses }
      const payload = extraPayload ? { ...next, ...extraPayload } : next
      if (persistent) {
        try {
          const saved = await writeSubscriptions(payload)
          revision = saved.revision
          next.proxy = saved.proxy
        } catch (error) {
          handleExpired(error)
          throw error
        }
      }
      apply(next)
    } finally {
      library.saving = false
    }
  }

  async function select(item) {
    if (locked.value || state.busy || proxyRuntime.busy || state.currentId === item.id) { return }
    try {
      library.error = ''
      if (proxyRuntime.available && proxyRuntime.running) {
        proxyRuntime.busy = 'toggle'
        try {
          const updated = await controlProxy({ action: 'start', profileId: item.id, nodeId: item.selected })
          syncProxy(updated)
          await commit(state.profiles,item.id)
          log('已切换代理至 · ' + item.name)
          return
        } finally {
          proxyRuntime.busy = null
        }
      }
      await commit(state.profiles,item.id)
      log('已切换订阅 · ' + item.name)
    } catch (error) {
      if (handleExpired(error)) { return }
      library.error = error.message
    }
  }

  async function choose(node) {
    if (locked.value || state.busy || proxyRuntime.busy || !profile.value) { return }
    try {
      if (node.supported===false) { return }
      const live = proxyRuntime.running && proxyRuntime.profileId===state.currentId
      const changed = profile.value.selected !== node.id
      if (live && proxyRuntime.selectedNodeId!==node.id) {
        proxyRuntime.busy = 'switch'
        const updated = await controlProxy({action:'select',profileId:state.currentId,nodeId:node.id})
        syncProxy(updated)
        if (updated.selectedNodeId!==node.id) { throw new Error('节点切换未生效。') }
      }
      if (changed) {
        const next = state.profiles.map(item => item.id===state.currentId ? {...item,selected:node.id} : item)
        await commit(next,state.currentId)
        log(live ? '已切换节点 · '+node.name : '已选择节点')
      }
      state.panel = null
    } catch (error) {
      if (handleExpired(error)) { return }
      library.error = error.message
      log(error.message)
    } finally {
      proxyRuntime.busy = null
    }
  }

  function prepareProfile(previous,name,data) {
    const item = makeProfile(previous?.id ?? profileId(),name,data,Date.now(),previous)
    if (!persistent) { return item }
    const map = data.compiledProfile?.nodeMap
    if (!map && previous) { throw new Error('没有兼容的内联节点，已保留原订阅。') }
    item.nodes = item.nodes.map(node=>({...node,supported:!!map?.[node.id]}))
    if (!map?.[item.selected]) { item.selected = item.nodes.find(node=>node.supported)?.id ?? null }
    item.skippedRules = data.compiledProfile?.skippedRules ?? 0
    return item
  }

  function buildSecretPayload(id, data) {
    if (persistent && data?.compiledProfile) {
      return { compiledProfiles: { [id]: data.compiledProfile } }
    }
    return null
  }

  async function save(name, data, address) {
    const adding = state.panel === Panel.ADD
    const previous = adding ? null : editing.value
    if (!adding && !previous) { return }
    const item = data
      ? prepareProfile(previous,name,data)
      : { ...previous, name }
    const next = adding ? [...state.profiles, item] : state.profiles.map(row => row.id === item.id ? item : row)
    await commit(
      next,
      adding ? item.id : state.currentId,
      address ? { ...addresses, [item.id]: address } : addresses,
      buildSecretPayload(item.id, data)
    )
    state.panel = null
    if (data && proxyRuntime.running && item.id===state.currentId) {
      proxyRuntime.busy = 'toggle'
      try {
        syncProxy(await controlProxy({action:'start',profileId:item.id,nodeId:item.selected}))
      } catch (reason) {
        if (handleExpired(reason)) { return }
        library.error = '订阅已保存，代理未切换。'+reason.message
        return
      } finally { proxyRuntime.busy = null }
    }
    log(adding ? '已添加订阅 · ' + item.name : '订阅已保存')
  }

  async function remove() {
    if (!editing.value) { return }
    const id = state.editId
    if (proxyRuntime.available && proxyRuntime.running && proxyRuntime.profileId === id) {
      try {
        const result = await controlProxy({action:'stop'})
        syncProxy(result)
        if (result.running || result.tproxy) { throw new Error('代理仍在运行，未删除订阅。') }
      } catch (error) {
        handleExpired(error)
        throw error
      }
    }
    const next = state.profiles.filter(item => item.id !== id)
    const nextAddresses = { ...addresses }
    delete nextAddresses[id]
    await commit(next, state.currentId === id ? next[0]?.id ?? null : state.currentId, nextAddresses)
    delete library.updateError[id]
    state.panel = null
    log('已移除订阅')
  }

  function refresh(item) {
    const id = item.id
    if (!canQueue.value || updateState(id) || !addresses[id]) { return }
    delete library.updateError[id]
    return queue.enqueue(queue.profiles,[id],async()=>{
      queue.profiles.set(id,JobState.UPDATING)
      const previous = state.profiles.find(row=>row.id===id)
      if (!previous) { return }
      try {
        const data = await fetchSubscription(addresses[id],proxyRuntime)
        if (disposed) { return }
        const updated = prepareProfile(previous,previous.name,data)
        const next = state.profiles.map(row=>row.id===id ? updated : row)
        await commit(next,state.currentId,addresses,buildSecretPayload(id,data))
        if (!disposed && proxyRuntime.available && proxyRuntime.running && proxyRuntime.profileId===id) {
          syncProxy(await controlProxy({action:'start',profileId:id,nodeId:updated.selected}))
        }
      } catch (error) {
        if (handleExpired(error)) { return }
        library.updateError[id] = error.message
      }
    })
  }

  async function toggleProxy() {
    if (!proxyRuntime.available || proxyRuntime.busy || locked.value) { return }
    if (!proxyRuntime.running && !proxyRuntime.tproxy && !selectedNode.value) {
      log('请先选择包含可用节点的订阅')
      return
    }
    const stopping = proxyRuntime.running || proxyRuntime.tproxy
    proxyRuntime.busy = 'toggle'
    try {
      const result = stopping
        ? await controlProxy({ action: 'stop' })
        : await controlProxy({ action: 'start', profileId: state.currentId, nodeId: profile.value?.selected })
      syncProxy(result)
      if (stopping && (result.running || result.tproxy)) { throw new Error('未确认代理已停止，请核对分流状态。') }
      if (!stopping && !result.running) { throw new Error('代理未启动，请检查状态。') }
      log(stopping ? '代理服务已停止' : '代理服务已开启 · ' + (result.selectedNodeName ?? profile.value.name))
    } catch (error) {
      if (handleExpired(error)) { return }
      proxyRuntime.error = error.message
      log(error.message)
    } finally {
      proxyRuntime.busy = null
    }
  }

  async function releaseProbe() {
    if (!proxyRuntime.probing || locked.value) { return }
    proxyRuntime.busy = 'release'
    try {
      const result = await controlProxy({action:'release'})
      syncProxy(result)
      if (result.probing) { throw new Error('测速进程仍在运行，请刷新核对。') }
      log('已释放测速进程')
    } catch (error) {
      if (handleExpired(error)) { return }
      log(error.message)
    }
    finally { proxyRuntime.busy = null }
  }

  function probeDelays(nodeId = null) {
    if (!proxyRuntime.available || !canQueue.value || !profile.value?.nodes.length) { return }
    const original = profile.value
    const nodes = original.nodes.filter(node=>node.supported!==false && !probeState(node.id) && (!nodeId || node.id===nodeId))
    if (!nodes.length) { return }
    return queue.enqueue(queue.nodes,nodes.map(node=>node.id),async finish=>{
      const current = profile.value
      if (original.id!==current?.id) { return }
      // The ordinal IDs in a refreshed subscription may now refer to different endpoints.
      const byId = new Map(current.nodes.map(node=>[node.id,node]))
      const valid = nodes.filter(node=>{
        const next = byId.get(node.id)
        return next && next.supported!==false && next.name===node.name && next.type===node.type
      })
      if (valid.length!==nodes.length) {
        log('订阅节点已变化，请重新测速。')
        return
      }
      await measure(valid.map(node=>node.id),nodeId,finish)
    })
  }

  async function measure(ids,nodeId,finish) {
    const size = proxyRuntime.probeBatch
    const chunk = Number.isInteger(size) && size>0 ? size : ids.length
    proxyRuntime.busy = 'delay'
    proxyRuntime.completed = 0
    proxyRuntime.total = ids.length
    let success = 0
    try {
      for (let offset=0;offset<ids.length;offset+=chunk) {
        if (disposed) { return }
        const batch = ids.slice(offset,offset+chunk)
        for (const id of batch) { queue.nodes.set(id,JobState.TESTING) }
        const payload = {action:'delay',profileId:state.currentId}
        if (nodeId) { payload.nodeId = nodeId }
        else if (size) { payload.nodeIds = batch }
        const result = await controlProxy(payload)
        syncProxy(result)
        const measured = result.measured ?? result.delays ?? {}
        success += batch.filter(id=>measured[id]>0).length
        proxyRuntime.completed += batch.length
        for (const id of batch) { finish(id) }
      }
      log(success ? '延迟测试完成 · '+success+' 个节点可用' : '延迟测试完成 · 节点响应超时')
    } catch (error) {
      if (handleExpired(error)) { return }
      log(error.message)
    } finally {
      proxyRuntime.busy = null
    }
  }

  function nodeDelay(nodeId) {
    if (probeState(nodeId)) { return {text:probeState(nodeId),cls:'untested'} }
    if (!nodeId || !Object.hasOwn(proxyRuntime.delays, nodeId)) {
      return { text: '未测延迟', cls: 'untested' }
    }
    const ms = proxyRuntime.delays[nodeId]
    if (typeof ms !== 'number' || ms <= 0) {
      return { text: '超时', cls: 'untested delay-timeout' }
    }
    return { text: ms + ' ms', cls: ms < 260 ? 'untested delay-fast' : 'untested delay-slow' }
  }

  return {
    libraryRevision: () => revision, profile, editing, selectedNode, choose, library, locked, mutating, canQueue, queued, updateState, probeState, loadSubscriptions: load,
    activate: select, saveSubscription: save, removeSubscription: remove, refreshSubscription: refresh,
    subscriptionAddress: id => addresses[id],
    proxyRuntime, syncProxy, toggleProxy, probeDelays, releaseProbe, nodeDelay
  }
}
