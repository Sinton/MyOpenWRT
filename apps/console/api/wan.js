import { TELEMETRY_ACCEPT, UNAUTHORIZED } from './firmware.js'
import { FirmwareSessionExpired } from './monitor.js'
import { WanAction } from '@/domain/network/wan.js'

const ROOT = '../cgi-bin/my-openwrt/wan/'
const TIMEOUT_MS = 12000
import { requestId } from './requestId.js'
export { requestId }
const messages = {
  wan_forbidden:'当前账号没有宽带管理权限。', unsupported_wan:'当前 WAN 类型需通过 LuCI 配置。',
  lan_overlap:'WAN 与 LAN 网段重叠，请核对上游分配的地址。',
  invalid_wan:'请核对上网方式、地址、凭据、MTU 和 DNS 设置。', trial_active:'已有配置等待确认。',
  trial_expired:'确认时间已结束，请刷新连接状态。', stale_config:'网络配置已被修改，请重新读取后再操作。',
  wan_not_ready:'请等待新连接获得 IPv4 地址。', duplicate_request:'已处理过这次请求，请刷新状态。',
  unchanged:'配置没有变化。', uci_busy:'当前会话存在未提交的网络配置，请先处理。',
  apply_failed:'路由器未能应用设置，请检查是否有其他配置等待确认。',
  wan_busy:'路由器正在处理其他宽带请求。', wan_unavailable:'暂时无法读取或操作 WAN，请刷新状态。'
}
async function request(route,signal,payload) {
  const headers = {Accept:TELEMETRY_ACCEPT}
  let body
  if (payload) {
    const id = requestId()
    headers['Content-Type'] = 'application/json'
    headers['Idempotency-Key'] = id
    body = JSON.stringify({...payload,requestId:id})
  }
  const response = await fetch(ROOT+route,{
    method:payload ? 'POST' : 'GET', headers,body,cache:'no-store',credentials:'same-origin',
    mode:'same-origin',redirect:'error',signal:signal ?? AbortSignal.timeout(TIMEOUT_MS)
  })
  if (response.status===UNAUTHORIZED) { throw new FirmwareSessionExpired() }
  const data = await response.json()
  if (!response.ok) { throw new Error(messages[data.error] ?? '宽带管理请求被拒绝，请检查权限或固件版本。') }
  return data
}
export async function readWanStatus(signal) {
  const state = await request('status',signal)
  if (typeof state.up!=='boolean' || typeof state.writable!=='boolean' || !state.protocol ||
      !state.revision || !Number.isFinite(state.timeout) || !Array.isArray(state.ipv4)) {
    throw new Error('WAN 状态数据不完整。')
  }
  return state
}
export async function readWanConfig(signal) {
  const data = await request(WanAction.APPLY,signal)
  if (!data.revision || typeof data.hasPassword!=='boolean' || typeof data.username!=='string' ||
      typeof data.dns!=='string' || !data.protocol) { throw new Error('宽带配置数据不完整。') }
  return data
}
export async function changeWan(action,payload) {
  const result = await request(action,undefined,payload)
  if (result.ok!==true) { throw new Error('操作结果未知，请刷新连接状态。') }
}
