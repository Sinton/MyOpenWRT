import { Protocol } from '../dashboard.js'

export const WanAction = Object.freeze({
  APPLY:'config', CONNECT:'connect', DISCONNECT:'disconnect', RECONNECT:'reconnect',
  CONFIRM:'confirm', ROLLBACK:'rollback'
})
export const actions = {
  [WanAction.APPLY]:'保存并应用', [WanAction.CONNECT]:'连接', [WanAction.DISCONNECT]:'断开连接',
  [WanAction.RECONNECT]:'重新拨号', [WanAction.CONFIRM]:'保留配置', [WanAction.ROLLBACK]:'恢复原配置'
}
export const protocols = [
  {value:Protocol.PPP,label:'宽带拨号 · PPPoE'}, {value:Protocol.AUTO,label:'自动获取 · DHCP'},
  {value:Protocol.STATIC,label:'静态 IP'}
]
export const WAN_LIMITS = Object.freeze({username:128,password:256,service:128,dns:256,mtu:4,keepalive:8})
export const maxMtu = protocol => protocol===Protocol.PPP ? 1492 : 1500
export const MIN_MTU = 1280
export const previewTimeout = 90
const bytes = new TextEncoder()
const keepalivePattern = /^[1-9]\d?[, ][1-9]\d?$/
const OCTET = 256
const ADDRESS_BITS = 32
export function ipv4Number(text) {
  if (!/^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(text)) { return null }
  const octets = text.split('.').map(Number)
  if (octets.some(part=>part>=OCTET) || !octets[0] || octets[0]===127 || octets[0]>=224) { return null }
  return octets.reduce((total,part)=>total*OCTET+part,0)
}
function validateStatic(data,errors) {
  const ip = ipv4Number(data.address)
  const gateway = ipv4Number(data.gateway)
  if (ip===null) { errors.address = '请输入有效的 IPv4 地址' }
  if (gateway===null) { errors.gateway = '请输入有效的网关地址' }
  if (!/^([1-9]|[12]\d|30)$/.test(data.prefix)) { errors.prefix = '请输入 1 至 30 的前缀长度' }
  if (Object.keys(errors).length) { return }
  const size = 2**(ADDRESS_BITS-Number(data.prefix))
  if ([0,size-1].includes(ip%size)) { errors.address = '不能使用网络地址或广播地址' }
  if ([0,size-1].includes(gateway%size) || ip===gateway || Math.floor(ip/size)!==Math.floor(gateway/size)) {
    errors.gateway = '网关须为同一网段内的另一台主机'
  }
}
export function validateWan(data, saved) {
  const errors = {}
  const ppp = data.protocol===Protocol.PPP
  if (data.protocol===Protocol.STATIC) { validateStatic(data,errors) }
  if (ppp && !data.username.trim()) { errors.username = '请输入运营商提供的宽带账号' }
  if (ppp && !data.password && (!saved.hasPassword || saved.username!==data.username.trim())) {
    errors.password = '请填写此账号的宽带密码'
  }
  if (data.mtu && (!/^\d{4}$/.test(data.mtu) || Number(data.mtu)<MIN_MTU || Number(data.mtu)>maxMtu(data.protocol))) {
    errors.mtu = '请输入 '+MIN_MTU+' 至 '+maxMtu(data.protocol)+' 的整数'
  }
  if ((!data.peerDns || data.protocol===Protocol.STATIC) && !data.dns.trim()) { errors.dns = '关闭自动获取后，至少填写一个 DNS 地址' }
  if (ppp && data.keepalive && data.keepalive!==saved.keepalive && !keepalivePattern.test(data.keepalive)) {
    errors.keepalive = '请输入失败次数和间隔秒数，例如 5 1'
  }
  for (const [key,limit] of Object.entries(WAN_LIMITS)) {
    if (!ppp && !['mtu','dns'].includes(key)) { continue }
    if (bytes.encode(data[key]).length>limit) { errors[key] = '最多 '+limit+' 字节' }
  }
  return errors
}
export function wanPayload(data) {
  const {protocol,mtu,dns,peerDns,username,password,service,keepalive,ipv6,reconnect} = data
  const base = {protocol,mtu,dns:dns.trim(),peerDns}
  if (protocol===Protocol.STATIC) {
    return {...base,peerDns:false,address:data.address,prefix:data.prefix,gateway:data.gateway}
  }
  if (protocol===Protocol.AUTO) { return base }
  return {...base,username:username.trim(),password,service,keepalive,ipv6,reconnect}
}
export function canConfirm(runtime) {
  return Boolean(runtime?.pending?.owned && runtime.pending.ready===true && runtime.up && !runtime.connecting &&
    runtime.protocol===runtime.pending.protocol && runtime.ipv4?.length)
}
const reasonLabels = {
  AUTH_FAILED:'宽带认证失败，请核对账号和密码。', USER_REQUEST:'连接已手动断开。',
  PEER_DEAD:'对端没有响应，请检查光猫与网线。', CONNECT_FAILED:'无法建立连接，请检查上游设备。',
  NO_DEVICE:'未找到 WAN 设备。', DEVICE_CLAIM_FAILED:'WAN 设备已被占用。'
}
export function wanReason(runtime) {
  if (!runtime?.reason) { return '' }
  return reasonLabels[runtime.reason] ?? '接口报告异常，可在系统日志中查看原因。'
}
export function connectionLabel(status) {
  if (status?.connecting) { return '连接中' }
  return status?.up ? '已连接' : '未连接'
}
export function readableStatus(sample) {
  if (!sample) { return null }
  return {protocol:sample.protocol,up:sample.wanUp,...sample.wan,writable:false}
}
