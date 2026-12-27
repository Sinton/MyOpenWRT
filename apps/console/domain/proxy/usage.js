import { formatBytes } from '../format/bytes.js'

const SECOND_MS = 1000
const UNKNOWN = '未提供'
const date = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
})
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null

export function usageSummary(usage, now) {
  const upload = count(usage?.upload)
  const download = count(usage?.download)
  const total = count(usage?.total)
  const expiry = count(usage?.expire)
  const used = upload !== null && download !== null ? count(upload + download) : null
  const quotaKnown = total > 0
  const remaining = quotaKnown && used !== null ? Math.max(0, total - used) : null
  const expiresAt = expiry > 0 ? new Date(expiry * SECOND_MS) : null
  const hasExpiry = expiresAt && Number.isFinite(expiresAt.getTime())
  return {
    upload: formatBytes(upload), download: formatBytes(download), used: formatBytes(used),
    total: quotaKnown ? formatBytes(total) : UNKNOWN, remaining: formatBytes(remaining),
    percent: quotaKnown && used !== null ? Math.min(100, used / total * 100) : null,
    expiry: hasExpiry ? date.format(expiresAt) : UNKNOWN,
    expired: Boolean(hasExpiry && expiresAt.getTime() <= now),
    hasUsage: used !== null || quotaKnown,
    hasExpiry: Boolean(hasExpiry)
  }
}
