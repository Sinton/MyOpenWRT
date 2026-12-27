import { portNames } from '../domain/dashboard.js'
import { firmwareRequest, FORBIDDEN, TELEMETRY_ACCEPT, UNAUTHORIZED } from './firmware.js'

const firmware = import.meta.env?.MODE === 'firmware'
const DEVICE_STATUS = './cgi-bin/telemetry/status'
const DEVICE_USAGE = './cgi-bin/telemetry/usage'
const HEADERS = { Accept: TELEMETRY_ACCEPT }
const UNAVAILABLE = 503

export class FirmwareSessionExpired extends Error {}

/**
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('@/types/contracts.js').StatusSample | null>}
 */
export async function readStatus(signal) {
  const response = firmware
    ? await firmwareRequest('status', { signal })
    : await fetch(DEVICE_STATUS, { signal, headers: HEADERS, cache: 'no-store', mode: 'same-origin', redirect: 'error' })
  if (firmware && [UNAUTHORIZED, FORBIDDEN].includes(response.status)) {
    throw new FirmwareSessionExpired()
  }
  if (response.status === UNAVAILABLE) {
    const { error } = await response.json().catch(() => ({}))
    if (error === 'waiting') { return null }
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
    : await fetch(DEVICE_USAGE, { signal, headers: HEADERS, cache: 'no-store', mode: 'same-origin', redirect: 'error' })
  if (firmware && [UNAUTHORIZED, FORBIDDEN].includes(response.status)) {
    throw new FirmwareSessionExpired()
  }
  if (!response.ok) {
    throw new Error('暂时无法读取历史用量。')
  }
  const usage = await response.json()
  if (typeof usage.today !== 'string' || !Array.isArray(usage.days)) {
    throw new Error('历史用量响应不完整。')
  }
  return usage
}
