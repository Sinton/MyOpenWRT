export const AdminPage = Object.freeze({SETTINGS:'settings',SYSTEM:'system',NETWORK:'network',ROUTES:'routes'})
export const AdminAction = Object.freeze({DNS:'dns',PASSWORD:'password',WIRELESS:'wireless',SERVICE:'service',DHCP:'dhcp',DIAGNOSE:'diagnose'})
export const ServiceAction = Object.freeze({START:'start',RESTART:'restart'})
export const services = Object.freeze({network:'网络接口',rpcd:'管理接口',sysntpd:'时间同步',cron:'计划任务',log:'系统日志',dnsmasq:'DNS 与 DHCP',odhcpd:'IPv6 地址分配',uhttpd:'网页服务',dropbear:'SSH 服务',myopenwrt:'状态采集'})
export const radioBands = Object.freeze({'2g':'2.4 GHz','5g':'5 GHz'})
export const securityModes = Object.freeze({none:'无加密',psk2:'WPA2 个人版',sae:'WPA3 个人版','sae-mixed':'WPA2 / WPA3'})
const SSID_BYTES = 32
export function wifiError(form,profile) {
  if (!form.enabled) { return '' }
  if (!form.ssid.trim() || new TextEncoder().encode(form.ssid).length>SSID_BYTES || /[\x00-\x1f\x7f]/.test(form.ssid)) {
    return 'Wi-Fi 名称需为 1～32 字节，不能包含控制字符。'
  }
  if (!form.password && profile.hasKey) { return '' }
  if (!/^[ -~]{8,63}$/.test(form.password) || !form.password.trim()) {
    return 'Wi-Fi 密码需为 8～63 位英文、数字或半角符号。'
  }
  return ''
}
export const LeaseAction = Object.freeze({ADD:'add',EDIT:'edit',REMOVE:'remove',POOL:'pool'})
export const NetworkTab = Object.freeze({LAN:'局域网',HOSTS:'静态租约',DNS:'DNS 与 IPv6',RADIO:'无线',FORWARDS:'端口转发'})
export const SystemTab = Object.freeze({ACCOUNT:'账号与安全',SERVICES:'服务与存储',BACKUP:'备份与恢复',TOOLS:'系统维护'})
export const tabOptions = tabs=>Object.values(tabs).map(value=>({label:value,value}))
export const probes = [{label:'Ping',value:'ping'},{label:'DNS 查询',value:'dns'},{label:'路由追踪',value:'trace'}]
export const subnet = address=>address.slice(0,address.lastIndexOf('.')+1)
export const endHost = pool=>Number(pool.start)+Number(pool.limit)-1
const LAST_HOST = 254
const MIN_LEASE_MINUTES = 2
const MAX_LEASE_HOURS = 168
const MINUTES_PER_HOUR = 60
export const leaseHelp = `租期 ${MIN_LEASE_MINUTES} 分钟至 ${MAX_LEASE_HOURS} 小时，如 30m、12h。`
export function validLease(value) {
  const parts = typeof value==='string' && /^([1-9]\d{0,4})([mh])$/.exec(value)
  if (!parts) { return false }
  const minutes = Number(parts[1]) * (parts[2]==='h' ? MINUTES_PER_HOUR : 1)
  return minutes>=MIN_LEASE_MINUTES && minutes<=MAX_LEASE_HOURS*MINUTES_PER_HOUR
}
export function passwordError(form) {
  if (!form.password.trim()) { return '请输入新密码。' }
  if (/[\x00-\x1f\x7f\\]/.test(form.password) || /^-[neE]+$/.test(form.password)) {
    return '密码不能含控制字符、反斜杠或仅由 echo 选项组成。'
  }
  if (form.password===form.current) { return '新密码与当前密码相同。' }
  return form.password===form.repeat ? '' : '两次输入的新密码不一致。'
}
export function poolError(draft,address) {
  const first = Number(draft.start)
  const last = Number(draft.end)
  const gateway = Number(address.split('.').at(-1))
  if (![draft.start,draft.end].every(value=>/^[1-9]\d{0,2}$/.test(value)) ||
    first>last || last>LAST_HOST || (first<=gateway && gateway<=last)) {
    return '请填写 1～254 的有效范围，并排除路由器地址。'
  }
  return validLease(draft.leasetime) ? '' : leaseHelp
}
const HOSTNAME = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/
export function normalizeMac(text) {
  const trimmed = text.trim().toLowerCase()
  if (/^[0-9a-f]{12}$/.test(trimmed)) { return trimmed.match(/../g).join(':') }
  return trimmed.replaceAll('-',':')
}
export function clients(network) {
  const rows = new Map()
  const bindings = new Map(network.hosts.flatMap(row=>row.mac.toLowerCase().split(' ').map(mac=>[mac,row])))
  function add(row,dhcp) {
    const mac = normalizeMac(row.mac)
    const key = row.ip+'-'+mac
    const known = rows.get(key)
    if (known) {
      known.neighbor ||= !dhcp
      known.reachable ||= row.reachable
      return
    }
    const binding = bindings.get(mac)
    rows.set(key,{...row,key,mac,dhcp,neighbor:!dhcp,bound:!!binding,binding,name:binding?.name || row.name})
  }
  for (const row of network.leases ?? []) { add(row,true) }
  for (const row of network.neighbors ?? []) { add(row,false) }
  return [...rows.values()]
}
export function reservationDraft(row) {
  return {ip:row.ip,mac:row.mac.toUpperCase(),name:row.name && HOSTNAME.test(row.name) ? row.name : ''}
}
export function reservationError(draft,network,editingId) {
  const prefix = subnet(network.lan.address)
  const suffix = draft.ip.slice(prefix.length)
  if (!draft.ip.startsWith(prefix) || !/^[1-9]\d{0,2}$/.test(suffix) ||
      Number(suffix)>LAST_HOST || draft.ip===network.lan.address) { return '请输入当前 LAN 网段内可用的主机地址。' }
  const mac = normalizeMac(draft.mac)
  const local = [network.macs?.lan,network.macs?.wan,...Object.values(network.macs?.ports ?? {}),
    ...(network.radios ?? []).map(radio=>radio.mac)]
  if (local.some(value=>value && value.toLowerCase()===mac)) { return '不能绑定路由器自身的 MAC 地址。' }
  if (!/^[0-9a-f][02468ace](:[0-9a-f]{2}){5}$/.test(mac) || mac==='00:00:00:00:00:00') { return '请输入有效的单播 MAC 地址。' }
  if (draft.name && !HOSTNAME.test(draft.name)) { return '请使用英文、数字和中间的短横线。' }
  const other = network.hosts.filter(row=>!editingId || row.id!==editingId)
  if (draft.name && other.some(row=>row.name?.toLowerCase()===draft.name.toLowerCase())) { return '主机名已被占用。' }
  if (other.some(row=>row.ip===draft.ip || row.mac.toLowerCase().split(' ').includes(mac)) ||
    clients(network).some(row=>row.ip===draft.ip && row.mac!==mac)) { return 'IP 或 MAC 已被占用。' }
  return ''
}
