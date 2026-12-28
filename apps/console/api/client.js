import { requestId } from './requestId.js'
import { handlePreviewCgi } from './previewBackend.js'

export const FIRMWARE_CGI_ROOT = '../cgi-bin/my-openwrt/'
export const DEVICE_CGI_ROOT = './cgi-bin/telemetry/'
export const TELEMETRY_ACCEPT = 'application/vnd.myopenwrt.telemetry+json'

export const UNAUTHORIZED = 401
export const FORBIDDEN = 403
export const CONFLICT = 409
export const UNAVAILABLE = 503

const DEFAULT_TIMEOUT_MS = 15000
const EXPIRED_MESSAGE = '会话已失效，请重新登录。'

export class FirmwareSessionExpired extends Error {
  constructor(message = EXPIRED_MESSAGE) {
    super(message)
    this.name = 'FirmwareSessionExpired'
  }
}

export function combineSignal(signal, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return signal
  }
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  if (!signal) {
    return timeoutSignal
  }
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([signal, timeoutSignal])
  }
  return signal
}

export function cgiFetch(url, {
  method,
  payload,
  idempotent = false,
  signal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  credentials = 'same-origin'
} = {}) {
  const headers = { Accept: TELEMETRY_ACCEPT }
  let body
  if (payload !== undefined) {
    headers['Content-Type'] = 'application/json'
    if (idempotent) {
      const id = requestId()
      headers['Idempotency-Key'] = id
      body = JSON.stringify({ ...payload, requestId: id })
    } else {
      body = JSON.stringify(payload)
    }
  }
  const resolvedMethod = method ?? (payload !== undefined ? 'POST' : 'GET')
  if (import.meta.env?.MODE === 'preview') {
    return handlePreviewCgi(url, {
      method: resolvedMethod,
      headers,
      body,
      signal: combineSignal(signal, timeoutMs)
    })
  }
  return fetch(url, {
    method: resolvedMethod,
    headers,
    body,
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'error',
    credentials,
    signal: combineSignal(signal, timeoutMs)
  })
}

export async function cgiJson(url, {
  method,
  payload,
  idempotent = false,
  signal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  expireOnForbidden = false,
  messages,
  statusMessages,
  fallbackMessage = '请求失败，请稍后重试。',
  networkMessage,
  timeoutMessage
} = {}) {
  let response
  try {
    response = await cgiFetch(url, { method, payload, idempotent, signal, timeoutMs })
  } catch (error) {
    if (error?.name === 'AbortError' && signal?.aborted) {
      throw error
    }
    if (error?.name === 'TimeoutError' && timeoutMessage) {
      throw new Error(timeoutMessage)
    }
    if (networkMessage) {
      throw new Error(networkMessage)
    }
    throw error
  }

  if (response.status === UNAUTHORIZED || (expireOnForbidden && response.status === FORBIDDEN)) {
    throw new FirmwareSessionExpired()
  }

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const code = data?.error
    if (code && messages && Object.hasOwn(messages, code)) {
      throw new Error(messages[code])
    }
    if (statusMessages && Object.hasOwn(statusMessages, response.status)) {
      throw new Error(statusMessages[response.status])
    }
    throw new Error(fallbackMessage)
  }
  return data
}
