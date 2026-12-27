import { ipv4Number } from './wan.js'
import { subnet, endHost, validLease, leaseHelp } from './management.js'

export const Operation = Object.freeze({LAN:'lan',FORWARD:'forward',FORWARDS:'forwards',RESTORE:'restore'})
export const Change = Object.freeze({ADD:'add',EDIT:'edit',REMOVE:'remove'})
export const Trial = Object.freeze({KEEP:'confirm',UNDO:'rollback'})
export const Route = Object.freeze({PREVIEW:'preview',APPLY:'apply',TRIAL:'trial'})
export const protocols = [
  {label:'TCP',value:'tcp'}, {label:'UDP',value:'udp'}, {label:'TCP + UDP',value:'tcp udp'}
]
export const protocolName = value=>protocols.find(option=>option.value===value)?.label ?? value
export const newRule = ()=>({name:'',external:'',proto:protocols[0].value,address:'',internal:'',enabled:false})
export const ruleText = rule=>protocolName(rule.proto)+' '+rule.external+' → '+rule.address+':'+rule.internal
const MAX_BYTES = 80*1024
const MAX_PORT = 65535
const BROADCAST = 255
const privateNet = /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/
function validIp(value) {
  if (typeof value!=='string' || ipv4Number(value)===null || !privateNet.test(value)) { return false }
  const suffix = Number(value.split('.').at(-1))
  return suffix>0 && suffix<BROADCAST
}
export function managementUrl(address,base) {
  if (!validIp(address)) { return '' }
  const url = new URL(base)
  url.hostname = address
  url.search = ''
  url.hash = ''
  return url.href
}
export function poolText(snapshot) {
  return subnet(snapshot.lan)+snapshot.pool.start+' – '+endHost(snapshot.pool)+' · '+snapshot.pool.leasetime
}
export function lanError(address,snapshot) {
  if (!validIp(address)) { return '请输入私有 IPv4 地址，末段为 1～254。' }
  const suffix = Number(address.split('.').at(-1))
  if (suffix>=Number(snapshot.pool.start) && suffix<=endHost(snapshot.pool)) { return '管理地址不能落在 DHCP 地址池内。' }
  if (snapshot.hosts.some(row=>Number(row.ip.split('.').at(-1))===suffix)) { return '该地址与静态租约冲突。' }
  return ''
}
export function validTargetIp(address, lan) {
  return validIp(address) && subnet(address) === subnet(lan) && address !== lan
}

export function ruleIssues(rule, lan) {
  const issues = {}
  if (!rule.name.trim() || new TextEncoder().encode(rule.name).length > 64) {
    issues.name = '请输入不超过 64 字节的规则名称。'
  }
  for (const key of ['external', 'internal']) {
    if (!/^[1-9]\d{0,4}$/.test(rule[key]) || Number(rule[key]) > MAX_PORT) {
      issues[key] = '端口须为 1～65535 的整数。'
    }
  }
  if (!validTargetIp(rule.address, lan)) {
    issues.address = '请输入同一 LAN 网段的其他设备地址。'
  }
  return issues
}

export function ruleError(rule, lan) {
  return Object.values(ruleIssues(rule, lan))[0] || ''
}

export const FORMAT = 'myopenwrt-network-v1'
function exactKeys(object,keys) {
  return object && typeof object==='object' && !Array.isArray(object) &&
    keys.length===Object.keys(object).length && keys.every(key=>Object.hasOwn(object,key))
}
export function parseBackup(raw) {
  if (new TextEncoder().encode(raw).length>MAX_BYTES) { throw new Error('文件超过 80 KiB。') }
  let snapshot
  try { snapshot=JSON.parse(raw) }
  catch { throw new Error('请选择 MyOpenWRT 导出的 JSON 网络备份。') }
  if (!exactKeys(snapshot,['format','lan','pool','hosts','forwards']) || snapshot.format!==FORMAT ||
      !validIp(snapshot.lan) || !exactKeys(snapshot.pool,['start','limit','leasetime']) ||
      !Object.values(snapshot.pool).every(value=>typeof value==='string') ||
      !Array.isArray(snapshot.hosts) || !snapshot.hosts.every(row=>exactKeys(row,['ip','mac','name']) &&
        Object.values(row).every(value=>typeof value==='string')) ||
      !Array.isArray(snapshot.forwards) || !snapshot.forwards.every(row=>exactKeys(row,Object.keys(newRule())) &&
        typeof row.enabled==='boolean' && Object.entries(row).every(([key,value])=>key==='enabled' || typeof value==='string'))) {
    throw new Error('不支持此备份版本或字段，请核对文件。')
  }
  if (!validLease(snapshot.pool.leasetime)) { throw new Error(leaseHelp) }
  return snapshot
}
export async function readBackup(file) {
  if (!file || file.size>MAX_BYTES) { throw new Error('请选择 80 KiB 以内的网络备份。') }
  return parseBackup(await file.text())
}
export function downloadBackup(snapshot) {
  const raw = JSON.stringify(snapshot)
  parseBackup(raw)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([raw],{type:'application/json'}))
  link.download = 'MyOpenWRT-network-'+new Date().toISOString().slice(0,10)+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
