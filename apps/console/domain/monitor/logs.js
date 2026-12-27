import { parseAnsiSegments, redactLogText, redactSecretsOnly, stripTerminalCodes } from './ansi.js'
import { explainLog } from './logExplanation.js'

export { parseAnsiSegments, redactLogText, stripTerminalCodes }

export const LOG_PAGE_SIZE = 20

export const LogTab = Object.freeze({
  INBOX: 'inbox',
  SYSLOG: 'syslog',
  KERNEL: 'kernel',
  EVENTS: 'events'
})

export const logTabOptions = Object.freeze([
  { value: LogTab.SYSLOG, label: '系统日志' },
  { value: LogTab.KERNEL, label: '内核日志' },
  { value: LogTab.INBOX, label: '事件摘要' },
  { value: LogTab.EVENTS, label: '链路事件' }
])

export const LogCategory = Object.freeze({
  ALL: 'all',
  PROXY: 'proxy',
  NETWORK: 'network',
  DNS: 'dns',
  SYSTEM: 'system'
})

export const logCategoryOptions = Object.freeze([
  { value: LogCategory.ALL, label: '全部' },
  { value: LogCategory.PROXY, label: '代理服务' },
  { value: LogCategory.NETWORK, label: '网络与拨号' },
  { value: LogCategory.DNS, label: 'DNS 解析' },
  { value: LogCategory.SYSTEM, label: '系统与认证' }
])

export const LogLevel = Object.freeze({
  ERROR: 'error',
  WARN: 'warn',
  NOTICE: 'notice',
  INFO: 'info',
  DEBUG: 'debug'
})

export const ALL_LOG_LEVELS = 'all'

export const logLevelOptions = Object.freeze([
  { value: ALL_LOG_LEVELS, label: '全部级别' },
  { value: LogLevel.ERROR, label: 'ERROR' },
  { value: LogLevel.WARN, label: 'WARN' },
  { value: LogLevel.NOTICE, label: 'NOTICE' },
  { value: LogLevel.INFO, label: 'INFO' },
  { value: LogLevel.DEBUG, label: 'DEBUG' }
])

const LEVEL_CODES = Object.freeze({
  [LogLevel.ERROR]: 'ERROR',
  [LogLevel.WARN]: 'WARN',
  [LogLevel.NOTICE]: 'NOTICE',
  [LogLevel.INFO]: 'INFO',
  [LogLevel.DEBUG]: 'DEBUG'
})

const CATEGORY_LABELS = Object.freeze(
  Object.fromEntries(logCategoryOptions.map(item => [item.value, item.label]))
)

export function logCategoryLabel(category) {
  return CATEGORY_LABELS[category] ?? CATEGORY_LABELS[LogCategory.SYSTEM]
}

const SEVERITY_MASK = 7
const SEVERITY_ERROR_MAX = 3
const SEVERITY_WARN = 4
const SEVERITY_NOTICE = 5
const SEVERITY_DEBUG = 7

const LEVEL_LABELS = Object.freeze({
  [LogLevel.ERROR]: '错误',
  [LogLevel.WARN]: '警告',
  [LogLevel.NOTICE]: '通知',
  [LogLevel.INFO]: '信息',
  [LogLevel.DEBUG]: '调试'
})

const BODY_SEVERITY_RE = /^(FATAL|PANIC|ERROR|WARN(?:ING)?)(?:\[\d+\]|:|\s)/
const TAG_PREFIX_RE = /^([A-Za-z0-9_.-]+)(?:\[\d+\])?:\s*(.*)$/
const KERNEL_PREFIX_RE = /^kernel:\s*(?:\[\s*\d+(?:\.\d+)?\]\s*)?(.*)$/i
const KERNEL_ERROR_RE = /\b(error|err|fail|failed|panic|oops|bug|oom|out of memory|corrupt|segfault)\b/i
const KERNEL_WARN_RE = /\b(warn|warning|timeout|dropped|link is down|unreachable|refused)\b/i

const PROXY_TAGS = new Set(['sing-box', 'myopenwrt-proxy', 'tproxy', 'nft'])
const DNS_TAGS = new Set(['dnsmasq'])
const NETWORK_TAGS = new Set([
  'pppd', 'pppoe', 'netifd', 'odhcpd', 'odhcp6c', 'udhcpc', 'firewall',
  'firewall4', 'mt7530', 'mt76', 'hostapd', 'wpa_supplicant'
])

function padTwo(num) {
  return String(num).padStart(2, '0')
}

function formatEpochTime(epochMs) {
  if (!Number.isFinite(epochMs) || epochMs <= 0) {
    return '—'
  }
  const date = new Date(epochMs)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  const month = padTwo(date.getMonth() + 1)
  const day = padTwo(date.getDate())
  const hours = padTwo(date.getHours())
  const minutes = padTwo(date.getMinutes())
  const seconds = padTwo(date.getSeconds())
  return `${month}-${day} ${hours}:${minutes}:${seconds}`
}

function formatElapsedTime(elapsed) {
  if (!Number.isFinite(elapsed) || elapsed < 0) {
    return '—'
  }
  return `+${elapsed.toFixed(2)}s`
}

function levelFromPriority(priority) {
  const code = Number.isInteger(priority) ? (priority & SEVERITY_MASK) : 6
  if (code <= SEVERITY_ERROR_MAX) {
    return LogLevel.ERROR
  }
  if (code === SEVERITY_WARN) {
    return LogLevel.WARN
  }
  if (code === SEVERITY_NOTICE) {
    return LogLevel.NOTICE
  }
  if (code === SEVERITY_DEBUG) {
    return LogLevel.DEBUG
  }
  return LogLevel.INFO
}

function levelFromKernelText(message) {
  if (KERNEL_ERROR_RE.test(message)) {
    return LogLevel.ERROR
  }
  if (KERNEL_WARN_RE.test(message)) {
    return LogLevel.WARN
  }
  return LogLevel.INFO
}

function splitTagAndBody(rawMessage, isKernel) {
  const sanitized = redactLogText(rawMessage).trim()
  if (!sanitized) {
    return { tag: isKernel ? 'kernel' : 'system', body: '—' }
  }
  const kernelMatch = sanitized.match(KERNEL_PREFIX_RE)
  if (kernelMatch) {
    const inner = kernelMatch[1].trim()
    const subMatch = inner.match(TAG_PREFIX_RE)
    if (subMatch) {
      return { tag: subMatch[1], body: subMatch[2] || inner }
    }
    return { tag: 'kernel', body: inner || sanitized }
  }
  const tagMatch = sanitized.match(TAG_PREFIX_RE)
  if (tagMatch) {
    return { tag: tagMatch[1], body: tagMatch[2] || sanitized }
  }
  return { tag: isKernel ? 'kernel' : 'system', body: sanitized }
}

export function classifyLogCategory(tag, body, isKernel = false) {
  const lowerTag = String(tag || '').toLowerCase()
  const lowerBody = String(body || '').toLowerCase()
  if (PROXY_TAGS.has(lowerTag) || lowerBody.includes('sing-box') || lowerBody.includes('myopenwrt_tproxy') || lowerBody.includes('tproxy')) {
    return LogCategory.PROXY
  }
  if (lowerTag === 'dnsmasq-dhcp' || (lowerTag === 'dnsmasq' && /^DHCP/i.test(body))) {
    return LogCategory.NETWORK
  }
  if (DNS_TAGS.has(lowerTag)) {
    return LogCategory.DNS
  }
  if (
    NETWORK_TAGS.has(lowerTag) ||
    lowerTag.startsWith('mt7530') ||
    lowerTag.startsWith('mt76') ||
    /\b(wan|lan1|lan2|br-lan|pppoe|dhcp|ra_lifetime|link is up|link is down)\b/i.test(lowerBody)
  ) {
    return LogCategory.NETWORK
  }
  if (isKernel) {
    return LogCategory.SYSTEM
  }
  return LogCategory.SYSTEM
}

function extractStyledBody(rawMessage, isKernel) {
  const safe = redactSecretsOnly(String(rawMessage ?? '')).trim()
  if (!safe) {
    return isKernel ? '—' : '—'
  }
  const kernelMatch = safe.match(KERNEL_PREFIX_RE)
  if (kernelMatch) {
    const inner = kernelMatch[1].trim()
    const subMatch = inner.match(TAG_PREFIX_RE)
    if (subMatch) {
      return subMatch[2] || inner
    }
    return inner || safe
  }
  const tagMatch = safe.match(TAG_PREFIX_RE)
  if (tagMatch) {
    return tagMatch[2] || safe
  }
  return safe
}
// dmesg 每次截取时会重新编号，按时间与内容生成稳定的展开行标识。
const FNV_OFFSET = 2166136261
const FNV_PRIME = 16777619
function logFingerprint(text) {
  let hash = FNV_OFFSET
  for (const character of text) {
    hash = Math.imul(hash ^ character.codePointAt(0), FNV_PRIME)
  }
  return (hash >>> 0).toString(36)
}

export function normalizeLogEntries(rawEntries, source = LogTab.SYSLOG) {
  if (!Array.isArray(rawEntries)) {
    return []
  }
  const isKernelSource = source === LogTab.KERNEL
  const occurrences = new Map()
  return rawEntries.map((item, index) => {
    const isKernel = isKernelSource || Boolean(item?.kernel)
    const { tag, body } = splitTagAndBody(String(item?.msg ?? ''), isKernel)
    const bodySeverity = body.match(BODY_SEVERITY_RE)?.[1]
    let level = isKernelSource
      ? levelFromKernelText(body)
      : levelFromPriority(item?.priority)
    if (bodySeverity === 'FATAL' || bodySeverity === 'PANIC' || bodySeverity === 'ERROR') {
      level = LogLevel.ERROR
    } else if (bodySeverity === 'WARN' || bodySeverity === 'WARNING') {
      level = LogLevel.WARN
    }
    const timeLabel = isKernelSource
      ? formatElapsedTime(item?.elapsed)
      : formatEpochTime(item?.time)
    const category = classifyLogCategory(tag, body, isKernel)
    const rawSource = String(item?.msg ?? '')
    const raw = redactLogText(rawSource)
    const rawSegments = parseAnsiSegments(rawSource)
    const bodySegments = parseAnsiSegments(extractStyledBody(rawSource, isKernel))
    const timestamp = isKernelSource ? item?.elapsed : item?.time
    const signature = [source, Number.isFinite(timestamp) ? timestamp : '', level, logFingerprint(raw)].join('-')
    const occurrence = (occurrences.get(signature) ?? 0) + 1
    occurrences.set(signature, occurrence)
    return {
      key: signature + '-' + occurrence,
      time: item?.time,
      elapsed: item?.elapsed,
      raw,
      rawSegments,
      bodySegments,
      explanation: explainLog(tag,body,raw,isKernel),
      order: index,
      timeLabel,
      uptimeLabel: isKernelSource && timeLabel!=='—' ? '开机后 '+timeLabel.slice(1,-1)+' 秒' : '',
      level,
      levelCode: LEVEL_CODES[level] ?? LEVEL_CODES[LogLevel.INFO],
      levelLabel: LEVEL_LABELS[level] ?? LEVEL_LABELS[LogLevel.INFO],
      isAlert: level === LogLevel.ERROR || level === LogLevel.WARN,
      tag,
      body,
      category
    }
  })
}

export function countAlerts(entries) {
  if (!Array.isArray(entries)) {
    return 0
  }
  let count = 0
  for (const entry of entries) {
    if (entry.isAlert) {
      count += 1
    }
  }
  return count
}

export function filterLogEntries(entries, {
  category = LogCategory.ALL,
  level = ALL_LOG_LEVELS,
  alertsOnly = false,
  query = '',
  newestFirst = true
} = {}) {
  if (!Array.isArray(entries) || !entries.length) {
    return []
  }
  const term = query.trim().toLowerCase()
  const matched = entries.filter(entry => {
    if (category !== LogCategory.ALL && entry.category !== category) {
      return false
    }
    if (level !== ALL_LOG_LEVELS && entry.level !== level) {
      return false
    }
    if (alertsOnly && !entry.isAlert) {
      return false
    }
    if (!term) {
      return true
    }
    const haystack = `${entry.timeLabel} ${entry.levelCode ?? ''} ${entry.levelLabel} ${entry.tag} ${entry.raw} ${entry.explanation?.title ?? ""} ${entry.explanation?.advice ?? ""}`.toLowerCase()
    return haystack.includes(term)
  })
  if (newestFirst) {
    return [...matched].reverse()
  }
  return matched
}

export function formatLogsForCopy(entries) {
  if (!Array.isArray(entries) || !entries.length) {
    return ''
  }
  return entries
    .map(entry => `[${entry.timeLabel}] [${entry.levelLabel}] ${entry.tag}: ${entry.body}`)
    .join('\n')
}
