import { portNames } from '../domain/dashboard.js'
import { cgiFetch, DEVICE_CGI_ROOT, FirmwareSessionExpired, FORBIDDEN, UNAUTHORIZED, UNAVAILABLE } from './client.js'
import { firmwareRequest } from './firmware.js'

export { FirmwareSessionExpired }

const firmware = import.meta.env?.MODE === 'firmware'
const DEVICE_STATUS = DEVICE_CGI_ROOT + 'status'
const DEVICE_USAGE = DEVICE_CGI_ROOT + 'usage'

function assertSessionActive(response) {
  if (firmware && (response.status === UNAUTHORIZED || response.status === FORBIDDEN)) {
    throw new FirmwareSessionExpired()
  }
}

/**
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('@/types/contracts.js').StatusSample | null>}
 */
export async function readStatus(signal) {
  const response = firmware
    ? await firmwareRequest('status', { signal })
    : await cgiFetch(DEVICE_STATUS, { signal })
  assertSessionActive(response)
  if (response.status === UNAVAILABLE) {
    const { error } = await response.json().catch(() => ({}))
    if (error === 'waiting') {
      return null
    }
    throw new Error('设备采集暂不可用，正在等待下一次采样。')
  }
  if (!response.ok) {
    throw new Error('路由器状态接口返回异常，请稍后重试。')
  }
  const sample = await response.json()
  if (!portNames.every((name, index) => sample.ports?.[index]?.name === name) ||
      !sample.history?.length || !Array.isArray(sample.events) || !Number.isFinite(Date.parse(sample.captured))) {
    throw new Error('采集结果不完整。')
  }
  return sample
}

/**
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('@/types/contracts.js').TrafficUsagePayload>}
 */
export async function readTrafficUsage(signal) {
  const response = firmware
    ? await firmwareRequest('usage', { signal })
    : await cgiFetch(DEVICE_USAGE, { signal })
  assertSessionActive(response)
  if (!response.ok) {
    throw new Error('暂时无法读取历史用量。')
  }
  const usage = await response.json()
  if (typeof usage.today !== 'string' || !Array.isArray(usage.days)) {
    throw new Error('历史用量响应不完整。')
  }
  return usage
}
