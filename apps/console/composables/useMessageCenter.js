import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { LivePage } from '@/domain/navigation.js'
import { LogTab } from '@/domain/monitor/logs.js'
import { proxyError, proxyTransition, importantLogs, linkMessages, mergeMessages, observeHealth, subscriptionWarnings } from '@/domain/monitor/messages.js'
import { useSystemLogs } from './useSystemLogs.js'

const MINUTE_MS = 60000
export function useMessageCenter(dashboard,monitor) {
  const {state,openLogs,library,proxyRuntime} = dashboard
  const popover = ref(false)
  const focusKey = ref(null)
  const active = computed(() => {
    if (popover.value) { return LogTab.INBOX }
    return state.page===LivePage.LOGS ? state.logTab : null
  })
  const data = useSystemLogs(active,monitor.onSessionExpired)
  const history = shallowRef([])
  const health = observeHealth()
  const warnings = shallowRef([])
  const logMessages = computed(() => {
    const result = []
    for (const [source,entries] of Object.entries(data.logs.value)) {
      result.push(...importantLogs(entries,source,monitor.sample))
    }
    return result
  })
  const messages = computed(() => mergeMessages(warnings.value,history.value,logMessages.value))
  function openCenter(entry) {
    focusKey.value = entry?.key ?? ''
    openLogs(LogTab.INBOX)
    popover.value = false
  }
  watch(()=>monitor.sample,sample=>{
    history.value = mergeMessages(history.value,linkMessages(sample),health(sample))
  },{immediate:true})
  const minute = computed(()=>Math.floor(dashboard.now.value/MINUTE_MS))
  watch([()=>state.profiles,minute],()=>{
    const previous = new Map(warnings.value.map(entry=>[entry.key,entry]))
    warnings.value = subscriptionWarnings(state.profiles,{},Date.now()).map(entry=>previous.get(entry.key) ?? entry)
  },{immediate:true})
  watch(()=>({...library.updateError}),(current,prior)=>{
    const changes = state.profiles.filter(p=>current[p.id] && prior[p.id]!==current[p.id])
    const failures = subscriptionWarnings(changes,current,Date.now()).filter(item=>item.key.startsWith('update-'))
    history.value = mergeMessages(failures,history.value)
  })
  watch(()=>proxyRuntime.running,(running,prior)=>{
    if (proxyRuntime.available && (prior || proxyRuntime.busy)) {
      history.value = mergeMessages([proxyTransition(running,Date.now())],history.value)
    }
  },{flush:'sync'})
  watch(()=>proxyRuntime.error,reason=>{
    if (reason) { history.value = mergeMessages([proxyError(reason,Date.now())],history.value) }
  })
  watch(()=>state.page,()=>{ popover.value=false })
  return reactive({ ...data,messages,openCenter,popover,focusKey })
}
