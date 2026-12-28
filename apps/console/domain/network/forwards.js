import { FORMAT, newRule, ruleError } from './configuration.js'
import { subnet } from './management.js'

export const FORWARDS_FORMAT = 'myopenwrt-forwards-v1'
export const FORWARDS_PAGE_SIZE = 6
export const ImportMode = Object.freeze({ MERGE: 'merge', REPLACE: 'replace' })
export const importModes = Object.freeze([
  { label: '合并更新', value: ImportMode.MERGE },
  { label: '覆盖现有', value: ImportMode.REPLACE }
])

export function paginateForwards(rows, currentPage, pageSize = FORWARDS_PAGE_SIZE) {
  const list = Array.isArray(rows) ? rows : []
  const pages = Math.ceil(list.length / pageSize)
  const requested = Number.isInteger(currentPage) ? currentPage : 1
  const page = Math.max(1, Math.min(pages || 1, requested))
  const start = (page - 1) * pageSize
  return {
    page,
    pages,
    items: list.slice(start, start + pageSize)
  }
}

export const MAX_IMPORT_BYTES = 80 * 1024
const DEFAULT_RULE_LIMIT = 64
const MAX_RANGE_SPAN = 16
const MAX_PORT = 65535
const PROTO_SEP_RE = /\s*(?:\+|\/|&|和)\s*/g
const MULTI_SPACE_RE = /\s+/g
const PORT_RANGE_RE = /^(\d{1,5})\s*[-~]\s*(\d{1,5})$/
const PORT_MAP_RE = /^(\d{1,5})\s*(?::|->)\s*(\d{1,5})$/
const PORT_SINGLE_RE = /^[1-9]\d{0,4}$/
const IPV4_TOKEN_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/
const COMPOUND_PROTO_RE = /tcp\s*(?:\+|\/|&|和|\s)\s*udp|udp\s*(?:\+|\/|&|和|\s)\s*tcp/gi
const TOKEN_SPLIT_RE = /[\t,;]+|\s+/
const HEADER_LINE_RE = /^(?:规则名称|名称|服务名称|name)(?:\s|[,;|\t]).*(?:端口|port|协议|proto)/i
const RANGE_HEADER_RE = /起始端口|结束端口|start.*port/i
const SECTION_LINE_RE = /^(?:范围转发|单端口转发|端口转发)[^\d]*[:：]?$/

const TRAILING_IGNORED = new Set(['编辑', '删除', '操作'])
const ENABLED_TOKENS = new Set(['生效中', '已启用', '启用', 'enabled', 'on', 'true'])
const DISABLED_TOKENS = new Set(['未生效', '已停用', '停用', 'disabled', 'off', 'false'])
const PROTO_TOKENS = new Set(['tcp', 'udp', 'tcp+udp', 'both', 'all'])

export function protocolsOverlap(first, second) {
  return first === second || first === 'tcp udp' || second === 'tcp udp'
}

export function normalizeProtocol(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 'tcp'
  }
  const cleaned = String(raw).trim().toLowerCase().replace(PROTO_SEP_RE, ' ').replace(MULTI_SPACE_RE, ' ')
  if (cleaned === 'tcp' || cleaned === 'udp') {
    return cleaned
  }
  if (cleaned === 'tcp udp' || cleaned === 'udp tcp' || cleaned === 'both' || cleaned === 'all') {
    return 'tcp udp'
  }
  return ''
}

function validPortText(text) {
  return PORT_SINGLE_RE.test(text) && Number(text) <= MAX_PORT
}

function trimRuleName(base, suffix = '') {
  const cleanBase = String(base ?? '').trim() || '端口'
  const encoder = new TextEncoder()
  if (!suffix) {
    return cleanBase
  }
  let head = cleanBase
  while (head.length > 1 && encoder.encode(head + suffix).length > 64) {
    head = head.slice(0, -1)
  }
  return head + suffix
}

function buildDraftEntry(fields, prefix, relayMode) {
  const external = String(fields.external ?? '').trim()
  const hasExplicitInternal = fields.internal !== undefined && fields.internal !== null && String(fields.internal).trim() !== ''
  const originalInternal = hasExplicitInternal ? String(fields.internal).trim() : external
  const internal = relayMode ? external : originalInternal
  const name = String(fields.name ?? '').trim() || ('端口-' + external)
  if (!name || new TextEncoder().encode(name).length > 64) {
    throw new Error(prefix + '请输入不超过 64 字节的规则名称。')
  }
  if (!validPortText(external) || !validPortText(originalInternal)) {
    throw new Error(prefix + '端口须为 1～65535 的整数。')
  }
  return {
    name,
    proto: fields.proto,
    external,
    address: String(fields.address ?? '').trim(),
    internal,
    originalInternal,
    enabled: fields.enabled
  }
}

function expandDraftEntries(fields, prefix, relayMode) {
  const proto = normalizeProtocol(fields.proto)
  if (!proto) {
    throw new Error(prefix + '协议仅支持 TCP、UDP 或 TCP + UDP。')
  }
  if (typeof fields.enabled !== 'boolean') {
    throw new Error(prefix + '启用状态须为布尔值。')
  }
  const extText = String(fields.external ?? '').trim()
  const rangeMatch = fields.isRange
    ? [null, extText, String(fields.endPort ?? extText).trim()]
    : PORT_RANGE_RE.exec(extText)

  if (rangeMatch) {
    const start = Number(rangeMatch[1])
    const end = Number(rangeMatch[2])
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > MAX_PORT || start > end) {
      throw new Error(prefix + '端口范围须为 1～65535 且起始不大于结束。')
    }
    if (start === end) {
      return [buildDraftEntry({ ...fields, proto, external: String(start) }, prefix, relayMode)]
    }
    if (end - start + 1 > MAX_RANGE_SPAN) {
      throw new Error(prefix + `单条范围最多展开 ${MAX_RANGE_SPAN} 个端口，更大范围请在 LuCI 防火墙配置。`)
    }
    const expanded = []
    for (let port = start; port <= end; port++) {
      const portStr = String(port)
      const baseName = String(fields.name ?? '').trim() || '端口'
      expanded.push(buildDraftEntry({
        name: trimRuleName(baseName, '-' + portStr),
        proto,
        external: portStr,
        internal: portStr,
        address: fields.address,
        enabled: fields.enabled
      }, prefix, false))
    }
    return expanded
  }

  return [buildDraftEntry({ ...fields, proto, external: extText }, prefix, relayMode)]
}

function parseJsonDrafts(trimmed, overrideAddress, relayMode) {
  let parsed
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    throw new Error('JSON 格式有误，请检查括号、引号与逗号。')
  }
  let items = null
  let fallbackAddress = ''
  let jsonRelay = relayMode
  if (Array.isArray(parsed)) {
    items = parsed
  } else if (parsed && typeof parsed === 'object') {
    if (parsed.format && parsed.format !== FORWARDS_FORMAT && parsed.format !== FORMAT) {
      throw new Error('不支持此配置文件版本。')
    }
    if (Array.isArray(parsed.forwards)) {
      items = parsed.forwards
    }
    if (typeof parsed.defaultAddress === 'string') {
      fallbackAddress = parsed.defaultAddress.trim()
    }
    if (typeof parsed.relayMode === 'boolean' && !overrideAddress) {
      jsonRelay = parsed.relayMode
    }
  }
  if (!items) {
    throw new Error('JSON 中未找到 forwards 转发规则列表。')
  }
  const drafts = []
  items.forEach((item, index) => {
    const prefix = `第 ${index + 1} 条：`
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(prefix + '规则格式无效。')
    }
    const hasStartEnd = item.start !== undefined && item.end !== undefined
    const rawExternal = hasStartEnd ? item.start : (item.external ?? item.port ?? item.src_dport ?? '')
    const rawInternal = item.internal ?? item.dest_port ?? ''
    const rawAddress = overrideAddress || item.address || item.ip || item.dest_ip || fallbackAddress || ''
    const enabled = item.enabled === undefined ? true : item.enabled
    drafts.push(...expandDraftEntries({
      name: item.name,
      proto: item.proto ?? item.protocol ?? 'tcp',
      external: rawExternal,
      endPort: hasStartEnd ? item.end : undefined,
      isRange: hasStartEnd,
      internal: rawInternal,
      address: rawAddress,
      enabled
    }, prefix, jsonRelay))
  })
  return drafts
}

function parseLineDrafts(line, lineNo, overrideAddress, relayMode, inRangeSection) {
  const prefix = `第 ${lineNo} 行：`
  const collapsed = line.replace(/(\d{1,5})\s*(->|[:~-])\s*(\d{1,5})/g, '$1$2$3')
  const normalized = collapsed.replace(COMPOUND_PROTO_RE, 'tcp+udp')
  const tokens = normalized.split(TOKEN_SPLIT_RE).filter(Boolean)
  let enabled = true
  while (tokens.length) {
    const tail = tokens.at(-1)
    const lowerTail = tail.toLowerCase()
    if (TRAILING_IGNORED.has(tail)) {
      tokens.pop()
    } else if (DISABLED_TOKENS.has(tail) || DISABLED_TOKENS.has(lowerTail)) {
      enabled = false
      tokens.pop()
    } else if (ENABLED_TOKENS.has(tail) || ENABLED_TOKENS.has(lowerTail)) {
      enabled = true
      tokens.pop()
    } else {
      break
    }
  }
  let proto = ''
  let address = ''
  let ipIndex = -1
  const ports = []
  const portPositions = []
  const nameParts = []
  for (let idx = 0; idx < tokens.length; idx++) {
    const token = tokens[idx]
    const lower = token.toLowerCase()
    const mapped = PORT_MAP_RE.exec(token)
    if (!proto && PROTO_TOKENS.has(lower)) {
      proto = lower
    } else if (!address && IPV4_TOKEN_RE.test(token)) {
      address = token
      ipIndex = idx
    } else if (mapped && ports.length === 0) {
      ports.push(mapped[1], mapped[2])
      portPositions.push(idx, idx)
    } else if ((/^\d{1,5}$/.test(token) || PORT_RANGE_RE.test(token)) && (nameParts.length > 0 || tokens.length <= 4)) {
      ports.push(token)
      portPositions.push(idx)
    } else {
      nameParts.push(token)
    }
  }
  if (!ports.length || ports.length > 2) {
    throw new Error(prefix + '请按「名称 协议 外部端口 目标IP 内部端口」格式填写。')
  }
  const twoPortsBeforeIp = ports.length === 2 && ipIndex > 0 &&
    portPositions.length === 2 && portPositions[0] < ipIndex && portPositions[1] < ipIndex &&
    /^\d{1,5}$/.test(ports[0]) && /^\d{1,5}$/.test(ports[1]) &&
    Number(ports[0]) <= Number(ports[1])
  const treatAsRange = (inRangeSection || twoPortsBeforeIp) && ports.length === 2 &&
    /^\d{1,5}$/.test(ports[0]) && /^\d{1,5}$/.test(ports[1])

  return expandDraftEntries({
    name: nameParts.join(' '),
    proto: proto || 'tcp',
    external: ports[0],
    endPort: treatAsRange ? ports[1] : undefined,
    isRange: treatAsRange,
    internal: treatAsRange ? undefined : (ports[1] ?? ports[0]),
    address: overrideAddress || address,
    enabled
  }, prefix, relayMode)
}

export function parseForwardsDraft(rawText, { overrideAddress = '', relayMode = false } = {}) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('请选择配置文件或粘贴转发规则内容。')
  }
  if (new TextEncoder().encode(rawText).length > MAX_IMPORT_BYTES) {
    throw new Error('配置文件不能超过 80 KiB。')
  }
  const trimmed = rawText.trim()
  const targetOverride = String(overrideAddress ?? '').trim()
  let drafts
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    drafts = parseJsonDrafts(trimmed, targetOverride, relayMode)
  } else {
    drafts = []
    let inRangeSection = false
    const lines = trimmed.split(/\r?\n/)
    for (let index = 0; index < lines.length; index++) {
      const text = lines[index].trim()
      if (!text || text.startsWith('#') || text.startsWith('//')) {
        continue
      }
      if (SECTION_LINE_RE.test(text)) {
        inRangeSection = text.startsWith('范围转发')
        continue
      }
      if (HEADER_LINE_RE.test(text)) {
        inRangeSection = RANGE_HEADER_RE.test(text)
        continue
      }
      drafts.push(...parseLineDrafts(text, index + 1, targetOverride, relayMode, inRangeSection))
    }
  }
  if (!drafts.length) {
    throw new Error('未识别到有效的转发规则。')
  }
  return drafts
}

export function finalizeForwardsDraft(drafts, lan) {
  if (!Array.isArray(drafts) || !drafts.length) {
    throw new Error('当前列表中没有可导入的转发规则。')
  }
  const rules = drafts.map((entry, index) => {
    const label = entry.name ? `第 ${index + 1} 条（${entry.name}）：` : `第 ${index + 1} 条：`
    const proto = normalizeProtocol(entry.proto)
    if (!proto) {
      throw new Error(label + '协议仅支持 TCP、UDP 或 TCP + UDP。')
    }
    const rule = Object.assign(newRule(), {
      name: String(entry.name ?? '').trim(),
      proto,
      external: String(entry.external ?? '').trim(),
      address: String(entry.address ?? '').trim(),
      internal: String(entry.internal ?? '').trim(),
      enabled: Boolean(entry.enabled)
    })
    const issue = ruleError(rule, lan)
    if (issue) {
      throw new Error(label + issue)
    }
    return rule
  })
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      if (rules[i].external === rules[j].external && protocolsOverlap(rules[i].proto, rules[j].proto)) {
        throw new Error(`外部端口 ${rules[j].external}（${rules[j].name}）存在重复或协议冲突。`)
      }
    }
  }
  return rules
}

export function parseForwardsInput(rawText, { lan, overrideAddress = '', relayMode = false } = {}) {
  const drafts = parseForwardsDraft(rawText, { overrideAddress, relayMode })
  return finalizeForwardsDraft(drafts, lan)
}

export function applyTargetAddress(drafts, targetAddress, keepExternalPort = false) {
  const cleanIp = String(targetAddress ?? '').trim()
  return drafts.map(row => ({
    ...row,
    address: cleanIp || row.address,
    internal: keepExternalPort ? row.external : row.internal
  }))
}

export function compareForwards(existing, next) {
  const key = row => row.proto + ':' + row.external
  const before = new Map(existing.map(row => [key(row), row]))
  const added = []
  const updated = []
  const unchanged = []
  for (const row of next) {
    const original = before.get(key(row))
    if (!original) {
      added.push(row)
    } else if (original.name !== row.name || original.enabled !== row.enabled ||
        original.address !== row.address || original.internal !== row.internal) {
      updated.push({ original, row })
    } else {
      unchanged.push(row)
    }
    before.delete(key(row))
  }
  return { added, updated, unchanged, removed: [...before.values()] }
}

export function unmatchedForwards(existing, incoming, mode = ImportMode.MERGE) {
  const matches = mode === ImportMode.REPLACE
    ? (first, second) => first === second
    : protocolsOverlap
  return existing.filter(row => !incoming.some(item =>
    item.external === row.external && matches(item.proto, row.proto)))
}

export function mergeForwards(existing, incoming, mode = ImportMode.MERGE, limit = DEFAULT_RULE_LIMIT) {
  let next
  if (mode === ImportMode.REPLACE) {
    next = incoming.map(rule => ({ ...rule }))
  } else {
    next = existing.map(rule => ({ ...rule }))
    for (const item of incoming) {
      const matches = []
      for (let idx = 0; idx < next.length; idx++) {
        if (next[idx].external === item.external && protocolsOverlap(next[idx].proto, item.proto)) {
          matches.push(idx)
        }
      }
      if (!matches.length) {
        next.push({ ...item })
      } else {
        next[matches[0]] = { ...item }
        for (let m = matches.length - 1; m >= 1; m--) {
          next.splice(matches[m], 1)
        }
      }
    }
  }
  if (next.length > limit) {
    throw new Error(`转发规则总数不能超过 ${limit} 条。`)
  }
  if (JSON.stringify(existing) === JSON.stringify(next)) {
    throw new Error('导入内容与当前转发规则一致，无需更新。')
  }
  return next
}

export function serializeForwards(forwards) {
  return JSON.stringify({
    format: FORWARDS_FORMAT,
    forwards: forwards.map(rule => ({
      name: rule.name,
      proto: rule.proto,
      external: rule.external,
      address: rule.address,
      internal: rule.internal,
      enabled: rule.enabled
    }))
  }, null, 2)
}

export function downloadForwards(forwards) {
  const raw = serializeForwards(forwards)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  link.download = 'MyOpenWRT-forwards-' + new Date().toISOString().slice(0, 10) + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function sampleForwards(lan, suggestedIp = '') {
  const target = suggestedIp || (subnet(lan) + '100')
  return [
    { name: 'MinIO-9000', proto: 'tcp udp', external: '9000', address: target, internal: '9000', originalInternal: '9000', enabled: true },
    { name: 'Web-HTTPS', proto: 'tcp', external: '8443', address: target, internal: '8443', originalInternal: '8443', enabled: true }
  ]
}
