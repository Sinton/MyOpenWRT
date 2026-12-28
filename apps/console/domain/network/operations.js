import { ipv4Number } from './wan.js'
import { normalizeMac } from './management.js'

export const DnsMode = Object.freeze({AUTO:'auto',MANUAL:'manual'})
export const DnsAction = Object.freeze({
  SAVE:'save',
  FLUSH:'flush',
  DOMAIN_ADD:'domain_add',
  DOMAIN_EDIT:'domain_edit',
  DOMAIN_REMOVE:'domain_remove'
})
export const dnsModes = [{label:'跟随系统',value:DnsMode.AUTO},{label:'指定服务器',value:DnsMode.MANUAL}]
export const MAX_CACHE = 4096
export const MAX_DOMAINS = 128
const MAX_DOMAIN_LENGTH = 253
const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const NUMERIC_DOTS_RE = /^\d+(?:\.\d+)*$/
const LOOPBACK_FIRST_OCTET = 127
const MULTICAST_FIRST_OCTET = 224
export const INTERNET = 'internet'
export const checkLabels = Object.freeze({route:'IPv4 默认路由',dns:'域名解析',https:'HTTPS 访问'})
export const PAGE_SIZE = 6
const SECONDS_PER_MINUTE = 60
const MINUTES_PER_HOUR = 60
export function dnsDraft(profile) {
  const [first='',second=''] = profile.servers
  return {mode:first ? DnsMode.MANUAL:DnsMode.AUTO,first,second,cache:profile.cache}
}
export function dnsValues(form) {
  const servers = form.mode===DnsMode.MANUAL ? [form.first,form.second].filter(Boolean) : []
  return {servers,cache:form.cache}
}
export function dnsError(form,local) {
  if (!/^(0|[1-9]\d{0,3})$/.test(form.cache) || Number(form.cache)>MAX_CACHE) {
    return '缓存容量需为 0～'+MAX_CACHE+' 的整数。'
  }
  if (form.mode===DnsMode.AUTO) { return '' }
  if (!form.first || dnsValues(form).servers.some(ip=>ipv4Number(ip)===null || ip===local)) {
    return '请填写有效的上游 IPv4 地址，不能指向路由器自身。'
  }
  return form.first===form.second ? '两个服务器地址不能相同。':''
}
export function compareClients(a,b) {
  const priority = Number(!!b.reachable)-Number(!!a.reachable)
  return priority || ipv4Number(a.ip)-ipv4Number(b.ip) || a.mac.localeCompare(b.mac)
}
export function filterClients(rows,query,active) {
  const term = query.trim().toLowerCase()
  const macTerm = normalizeMac(term).replaceAll(':','')
  return rows.filter(row=>{
    if (active && !row.reachable) { return false }
    return !term || row.ip.includes(term) || row.name?.toLowerCase().includes(term) ||
      (macTerm && row.mac.replaceAll(':','').includes(macTerm))
  })
}
export function leaseText(row) {
  if (!row.dhcp || row.remaining===undefined) { return '' }
  if (row.remaining===null) { return '永久租约' }
  if (!row.remaining) { return '租约已到期' }
  const minutes = Math.ceil(row.remaining/SECONDS_PER_MINUTE)
  const hours = Math.floor(minutes/MINUTES_PER_HOUR)
  const rest = minutes%MINUTES_PER_HOUR
  const duration = [hours && hours+' 小时',rest && rest+' 分钟'].filter(Boolean).join(' ')
  return '租约剩余 '+duration
}
export function internetMessage(checks) {
  if (checks.route===null) { return '无法读取 IPv4 路由表。' }
  if (!checks.route) { return '没有 IPv4 默认路由，请检查 WAN 接线和上网设置。' }
  if (!checks.dns) { return '目标域名未解析成功，请检查上游 DNS。' }
  if (!checks.https) { return '目标站点访问失败，请检查上游连接、系统时间和证书。' }
  return '已通过 IPv4 访问目标站点。'
}
export function normalizeDomainName(value) {
  if (typeof value !== 'string') { return '' }
  return value.trim().toLowerCase()
}
export function validDomainName(value) {
  const clean = normalizeDomainName(value)
  if (!clean || clean.length > MAX_DOMAIN_LENGTH || NUMERIC_DOTS_RE.test(clean)) {
    return false
  }
  const labels = clean.split('.')
  for (const label of labels) {
    if (!DOMAIN_LABEL_RE.test(label)) {
      return false
    }
  }
  return true
}
export function validDomainIp(value) {
  if (typeof value !== 'string') { return false }
  const trimmed = value.trim()
  if (ipv4Number(trimmed) === null) { return false }
  const firstOctet = Number(trimmed.split('.')[0])
  return firstOctet > 0 && firstOctet !== LOOPBACK_FIRST_OCTET && firstOctet < MULTICAST_FIRST_OCTET
}
export function domainError(draft, domains = [], editingId = '') {
  const name = normalizeDomainName(draft?.name)
  const ip = typeof draft?.ip === 'string' ? draft.ip.trim() : ''
  if (!name || !validDomainName(name)) {
    return '请输入有效的域名或主机名，例如 s3.example.com。'
  }
  if (!ip || !validDomainIp(ip)) {
    return '请输入有效的单播 IPv4 地址。'
  }
  if (!editingId && domains.length >= MAX_DOMAINS) {
    return '自定义域名数量已达上限（' + MAX_DOMAINS + ' 条）。'
  }
  const duplicated = domains.some(item => item.id !== editingId && normalizeDomainName(item.name) === name)
  if (duplicated) {
    return '该域名已存在解析记录。'
  }
  return ''
}
export function filterDomains(rows, query) {
  const term = typeof query === 'string' ? query.trim().toLowerCase() : ''
  if (!term) { return rows }
  return rows.filter(row => row.name?.toLowerCase().includes(term) || row.ip?.includes(term))
}
