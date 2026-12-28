import { portNames, ranges } from '../dashboard.js'

export const portOptions = portNames.map(value => ({ label: value, value }))
export const timeOptions = ranges.map(({ label, seconds }) => ({ label, value: seconds }))
// The preview store selects its generated series by index.
export const previewTimeOptions = ranges.map(({ label }, value) => ({ label, value }))

export function portOptionsFor(ports, usageDays) {
  if (Array.isArray(ports) && ports.length > 0) {
    return ports.map(port => ({ label: port.name, value: port.name }))
  }
  if (Array.isArray(usageDays) && usageDays.length > 0) {
    const names = []
    const seen = new Set()
    for (const row of usageDays) {
      if (typeof row?.port === 'string' && row.port && !seen.has(row.port)) {
        seen.add(row.port)
        names.push(row.port)
      }
    }
    if (names.length > 0) {
      return names.map(value => ({ label: value, value }))
    }
  }
  return portOptions
}

export function preferredPortName(ports, currentName) {
  if (!Array.isArray(ports) || !ports.length) {
    return currentName || portNames[0]
  }
  if (currentName && ports.some(port => port.name === currentName)) {
    return currentName
  }
  const wanPort = ports.find(port => port.role === 'wan' || port.name === 'WAN')
  if (wanPort) {
    return wanPort.name
  }
  const connectedPort = ports.find(port => port.speed > 0)
  return (connectedPort ?? ports[0]).name
}
