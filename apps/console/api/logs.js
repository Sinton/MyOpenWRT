import { cgiFetch, DEVICE_CGI_ROOT, FirmwareSessionExpired, FORBIDDEN, UNAUTHORIZED } from './client.js'
import { firmwareRequest } from './firmware.js'

const firmware = import.meta.env?.MODE === 'firmware' || import.meta.env?.MODE === 'preview'
const DEVICE_ENDPOINT = DEVICE_CGI_ROOT + 'logs'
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
    : await cgiFetch(DEVICE_ENDPOINT + query, { signal })
  if (firmware && (response.status === UNAUTHORIZED || response.status === FORBIDDEN)) {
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
