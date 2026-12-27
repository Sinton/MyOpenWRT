const BASE = 1024
const UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']
const amount = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })

export function formatBytes(bytes, missing = '未提供') {
  if (bytes === null || bytes === undefined) { return missing }
  let value = bytes
  let unit = 0
  while (value >= BASE && unit < UNITS.length - 1) {
    value /= BASE
    unit++
  }
  return amount.format(value) + ' ' + UNITS[unit]
}
