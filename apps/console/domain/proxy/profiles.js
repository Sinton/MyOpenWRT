import { parseDocument } from 'yaml'

export const Source = Object.freeze({ URL: '订阅 URL', FILE: '本地配置' })
export const View = Object.freeze({ SERVERS: '节点', GROUPS: '策略组', RULES: '分流规则', CONFIG: '配置' })
export const Limits = Object.freeze({ FILE: 2 * 1024 * 1024, NAME: 28, URL: 4096, PAGE: 12, NODE: 3000, RULE: 30000 })
const formatError = '未能读取配置，请使用包含 proxies 或 proxy-providers 的 Clash / Mihomo YAML。'
const invalidName = '请输入不含链接的订阅名称。'
const unsafeText = /(?:[a-z][\w+.-]*:\/\/|(?:token|secret|password|uuid|authorization|api[_-]?key)\s*[:=]|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b)/i
const hidden = '已隐藏'
const defaultValue = '未指定'
const textLimit = 180
const allowedProtocol = /^[a-z][a-z\d-]{0,24}$/i
const display = value => {
  if (typeof value !== 'string' || !value.trim()) { return defaultValue }
  if (unsafeText.test(value)) { return hidden }
  return value.trim().slice(0, textLimit)
}
const list = value => Array.isArray(value) ? value : []
const keys = value => value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : []
export function validateName(name, profiles, exceptId) {
  const label = name.trim()
  if (!label || label.length > Limits.NAME || unsafeText.test(label)) { return invalidName }
  if (profiles.some(item => item.id !== exceptId && item.name.toLowerCase() === label.toLowerCase())) {
    return '已有同名订阅，请换一个名称。'
  }
  return ''
}
export function validAddress(value, allowHttp = false) {
  if (value.length > Limits.URL || /[\s\\]/u.test(value) || !URL.canParse(value)) { return false }
  const address = new URL(value)
  const supported = address.protocol === 'https:' || (allowHttp && address.protocol === 'http:')
  return supported && !address.username && !address.password
}
const ruleModifiers = new Set(['no-resolve', 'src'])
export function parseRule(raw, order) {
  const line = display(raw)
  const parts = line.split(',').map(part => part.trim())
  const kind = parts.shift()
  const modifiers = []
  while (ruleModifiers.has(parts.at(-1))) {
    modifiers.unshift(parts.pop())
  }
  const target = parts.pop() || defaultValue
  const match = parts.join(',') || '全部连接'
  return { order, kind, match, target, extra: modifiers.join(', ') }
}
function normalizedNode(node, index) {
  if (typeof node?.name !== 'string' || !node.name.trim() ||
      typeof node.type !== 'string' || !allowedProtocol.test(node.type)) {
    throw new Error('节点缺少名称或协议，未更改现有订阅。')
  }
  return {
    id: 'local-' + index, name: display(node.name), type: node.type.toUpperCase()
  }
}
export function importProfile(text) {
  if (new TextEncoder().encode(text).length > Limits.FILE) { throw new Error('配置文件不能超过 2 MB。') }
  let root
  try {
    const document = parseDocument(text, { schema: 'core', logLevel: 'silent', prettyErrors: false })
    if (document.errors.length || document.warnings.length) { throw new Error(formatError) }
    root = document.toJS({ maxAliasCount: 50 })
  } catch {
    throw new Error(formatError)
  }
  const rawNodes = list(root?.proxies)
  const nodeProviders = keys(root?.['proxy-providers']).map(display)
  if (!rawNodes.length && !nodeProviders.length) { throw new Error(formatError) }
  const rawRules = list(root.rules)
  if (rawNodes.length > Limits.NODE || rawRules.length > Limits.RULE) {
    throw new Error('超出预览容量，最多支持 3000 个节点和 30000 条规则。')
  }
  if (rawRules.some(item => typeof item !== 'string')) { throw new Error('规则格式无效。') }
  const groups = list(root['proxy-groups']).map((group, id) => ({
    id, name: display(group?.name), type: display(group?.type),
    members: list(group?.proxies).map(display), providers: list(group?.use).map(display)
  }))
  return {
    source: Source.FILE,
    nodes: rawNodes.map(normalizedNode),
    groups, rules: rawRules.map((rule, index) => parseRule(rule, index + 1)),
    mode: display(root.mode), dns: display(root.dns?.['enhanced-mode']),
    nodeProviders,
    providers: keys(root['rule-providers']).map(display)
  }
}

export function makeProfile(id, name, data, time, previous) {
  const prior = previous?.nodes.find(node => node.id === previous.selected)
  const next = prior && data.nodes.find(node => node.name === prior.name && node.type === prior.type)
  return { ...data, id, name, selected: next?.id ?? data.nodes[0]?.id ?? null, updated: time }
}
