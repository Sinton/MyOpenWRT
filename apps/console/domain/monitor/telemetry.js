import { SECOND_MS } from './refresh.js'

const MINUTE = 60
const HOUR = MINUTE * MINUTE
const MIB = 1024 ** 2
const KILO = 1000
const MEGA = KILO ** 2
const CHART_HEIGHT = 100
const CHART_WIDTH = 600
const GRID_STEPS = 4
const TIME_FORMAT = { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }
const DAY = 24 * HOUR
const LONG_TIME_FORMAT = { hourCycle: 'h23', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }

export const clockTime = iso => new Date(iso).toLocaleTimeString('zh-CN', TIME_FORMAT)
export const memorySize = bytes => (bytes / MIB).toFixed(1)
export const linkRate = port => port.speed ? port.speed + ' Mbps' : '未连接'
export const duration = seconds => [seconds / HOUR, seconds / MINUTE % MINUTE, seconds % MINUTE]
  .map(value => String(Math.floor(value)).padStart(2, '0')).join(':')

export function trafficWindow(sample, seconds) {
  const earlier = sample.older?.[seconds] ?? []
  const start = Date.parse(sample.captured) - seconds * SECOND_MS
  return [...earlier, ...sample.history].filter(point => Date.parse(point.time) >= start)
}

export function trafficChart(history, name, seconds) {
  const last = history.length - 1
  const series = history.map(point => point.ports[name])
  const maximum = Math.max(0, ...series.flat().filter(value => value !== null))
  let scale = 1
  let unit = 'bps'
  if (maximum >= MEGA) {
    scale = MEGA
    unit = 'Mbps'
  } else if (maximum >= KILO) {
    scale = KILO
    unit = 'kbps'
  }
  const step = Math.max(1, Math.ceil(maximum / (scale * GRID_STEPS)))
  const ticks = Array.from({ length: GRID_STEPS + 1 }, (_, index) => ({
    top: index * CHART_HEIGHT / GRID_STEPS, label: step * (GRID_STEPS - index)
  }))
  const end = Date.parse(history[last].time)
  const range = seconds * SECOND_MS
  const start = end - range
  const format = value => seconds >= DAY
    ? new Date(value).toLocaleString('zh-CN', LONG_TIME_FORMAT)
    : clockTime(value)
  const curves = series[last].map((value, channel) => {
    let path = ''
    let move = true
    for (const [index, pair] of series.entries()) {
      if (history[index].gaps?.includes(name)) { move = true }
      if (pair[channel] === null) {
        move = true
        continue
      }
      const x = CHART_WIDTH * (Date.parse(history[index].time) - start) / range
      const y = CHART_HEIGHT * (1 - pair[channel] / (scale * step * GRID_STEPS))
      path += (move ? 'M' : 'L') + x + ',' + y
      if (move) {
        path += 'h0'
      }
      move = false
    }
    const rate = value === null ? '—' : Number((value / scale).toFixed(2))
    return { path, rate }
  })
  return { curves, unit, ticks, start: format(start), end: format(end),
    hasData: series.some(pair => pair[0] !== null || pair[1] !== null),
    viewBox: [0, 0, CHART_WIDTH, CHART_HEIGHT].join(' ') }
}

