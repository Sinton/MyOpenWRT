import { onMounted, onScopeDispose, ref } from 'vue'
import { DnsAction } from '@/domain/network/operations.js'
import { adminRequest } from '@/api/admin.js'
import { FirmwareSessionExpired } from '@/api/monitor.js'
import { AdminAction, AdminPage } from '@/domain/network/management.js'

const savedMessages = {
  [AdminAction.DNS]:'DNS 配置已保存',
  [AdminAction.DHCP]:'DHCP 配置已保存',
  [AdminAction.WIRELESS]:'无线配置已保存，稍后刷新查看接入点状态',
  [AdminAction.SERVICE]:'已提交服务操作，请刷新核对运行状态'
}
const DOMAIN_DNS_ACTIONS = new Set([
  DnsAction.DOMAIN_ADD,
  DnsAction.DOMAIN_EDIT,
  DnsAction.DOMAIN_REMOVE
])
const READ_TIMEOUT = 12000
function valid(page,data) {
  if (page===AdminPage.SETTINGS) {
    return typeof data?.supported==='boolean' && (!data.supported || (data.revision && data.snapshot))
  }
  if (page===AdminPage.NETWORK) {
    return data?.lan?.address && data.pool && data.revision && Array.isArray(data.hosts) &&
      (data.domains===undefined || Array.isArray(data.domains)) &&
      (data.leases===null || Array.isArray(data.leases)) && (data.radios===null || Array.isArray(data.radios))
  }
  if (page===AdminPage.SYSTEM) { return data?.username && typeof data.writable==='boolean' }
  return data?.ipv4 && data.ipv6
}
export function useManagement(page,monitor,notify) {
  const data = ref(null)
  const loading = ref(false)
  const busy = ref(false)
  const error = ref('')
  const failure = ref('')
  const output = ref(null)
  let controller
  let disposed = false
  function message(reason,fallback) {
    if (reason instanceof FirmwareSessionExpired) {
      monitor.onSessionExpired()
      return ''
    }
    return reason.constructor===Error ? reason.message : fallback
  }
  async function read() {
    if (disposed || busy.value) { return }
    controller?.abort()
    const request = new AbortController()
    controller = request
    const timer = setTimeout(()=>request.abort(),READ_TIMEOUT)
    loading.value = true
    output.value = null
    error.value = ''
    failure.value = ''
    try {
      const result = await adminRequest(page,null,request.signal)
      if (disposed || controller!==request) { return }
      if (!valid(page,result)) { throw new Error('设备返回的管理信息不完整。') }
      data.value = result
    } catch (reason) {
      if (controller===request && !disposed) { error.value = message(reason,'无法读取设置，请检查连接。') }
    } finally {
      clearTimeout(timer)
      if (controller===request) { loading.value = false }
    }
  }
  async function submit(action,payload) {
    if (busy.value || loading.value || disposed) { return false }
    busy.value = true
    failure.value = ''
    output.value = null
    try {
      const result = await adminRequest(action,payload)
      if (action===AdminAction.PASSWORD) {
        monitor.onSessionExpired('密码已更新，请重新登录。')
      } else if (action===AdminAction.DIAGNOSE) {
        if (disposed) { return false }
        output.value = {...result,target:payload.target,tool:payload.tool}
      } else if (!disposed) {
        let toastText = savedMessages[action]
        if (action===AdminAction.DNS) {
          if (payload.action===DnsAction.FLUSH) {
            toastText = '已发送 DNS 缓存清理请求'
          } else if (DOMAIN_DNS_ACTIONS.has(payload.action)) {
            toastText = '自定义域名解析已保存'
          }
        }
        notify(toastText)
        busy.value = false
        await read()
      }
      return true
    } catch (reason) {
      if (!disposed) { failure.value = message(reason,'操作结果未知，请核对设备状态后再操作。') }
      return false
    } finally {
      busy.value = false
    }
  }
  onMounted(read)
  onScopeDispose(()=>{ disposed=true; controller?.abort() })
  return {data,loading,busy,error,failure,output,read,submit}
}
