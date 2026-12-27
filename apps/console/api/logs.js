import { firmwareRequest, FORBIDDEN, TELEMETRY_ACCEPT, UNAUTHORIZED } from './firmware.js'
import { FirmwareSessionExpired } from './monitor.js'

const firmware = import.meta.env?.MODE === 'firmware'
const DEVICE_ENDPOINT = './cgi-bin/telemetry/logs'
const HEADERS = { Accept: TELEMETRY_ACCEPT }
const DEFAULT_LINES = 250

/**
 * @param {'syslog' | 'kernel'} [source]
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('@/types/contracts.js').SystemLogsPayload>}
 */
export async function readSystemLogs(source = 'syslog', signal) {
  const query = `?source=${encodeURIComponent(source)}&lines=${DEFAULT_LINES}`
  const response = firmware
    ? await firmwareRequest('logs', { signal, query })
    : await fetch(DEVICE_ENDPOINT + query, {
      signal,
      headers: HEADERS,
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error'
    })
  if (firmware && [UNAUTHORIZED, FORBIDDEN].includes(response.status)) {
    throw new FirmwareSessionExpired()
  }
  if (!response.ok) {
    throw new Error(source === 'kernel' ? '暂时无法读取内核日志。' : '暂时无法读取系统日志。')
  }
  const payload = await response.json()
  if (payload?.source !== source || !Array.isArray(payload.entries)) {
    throw new Error('日志响应结构不完整。')
  }
  return payload
}
