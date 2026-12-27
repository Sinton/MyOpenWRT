import { requestId } from './requestId.js'
import { TELEMETRY_ACCEPT } from './firmware.js'
import { importProfile, Source } from '@/domain/proxy/profiles.js'
import { compileSingBoxProfile } from '@/domain/proxy/singbox.js'

const FETCH_TIMEOUT_MS = 15000
const LIBRARY = '../cgi-bin/my-openwrt/subscriptions'
const FETCH = '../cgi-bin/my-openwrt/subscriptions/fetch'
const downloadError = '订阅服务器连接失败，请检查路由器 WAN 网络连接后重试。'
const errors = Object.freeze({
  invalid_url: '请输入有效的 HTTP 或 HTTPS 订阅 URL。',
  blocked_redirect: '订阅地址跳转到不受支持的位置，请使用最终的订阅 URL。',
  upstream_http_error: '订阅服务器拒绝请求，请检查链接是否有效或已过期。',
  upstream_unavailable: downloadError,
  timeout: '获取订阅超时，请稍后重试。',
  subscription_webpage: '订阅地址返回了网页，请检查链接是否为客户端订阅地址。',
  unsupported_content: '链接未返回可读取的 Clash / Mihomo 配置。',
  too_large: '订阅配置不能超过 2 MB。',
  busy: '当前正在获取其他订阅，请稍后重试。'
})

function request(path, body) {
  const headers = { Accept: TELEMETRY_ACCEPT }
  if (body) {
    headers['Content-Type'] = 'application/json'
    const id = requestId()
    headers['Idempotency-Key'] = id
    body = { ...body, requestId: id }
  }
  return fetch(path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'error',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers,
    body: body ? JSON.stringify(body) : undefined
  })
}

/**
 * @returns {Promise<import('@/types/contracts.js').SubscriptionLibraryPayload>}
 */
export async function readSubscriptions() {
  const response = await request(LIBRARY)
  if (!response.ok) { throw new Error('暂时无法读取路由器订阅。') }
  return response.json()
}

/**
 * @param {import('@/types/contracts.js').SubscriptionLibraryPayload} library
 * @returns {Promise<{ revision: number, proxy?: import('@/types/contracts.js').ProxyRuntimeStatus }>}
 */
export async function writeSubscriptions(library) {
  const response = await request(LIBRARY, library)
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}))
    if (failure.error === 'active_profile') { throw new Error('请先关闭正在运行的代理，再删除订阅。') }
    if (failure.error === 'busy') { throw new Error('路由器正在处理其他代理操作。') }
    if (failure.error === 'no_supported_nodes') { throw new Error('更新内容没有兼容节点，已保留原订阅。') }
    if (failure.error === 'unsupported_node') { throw new Error('所选节点不兼容，请重新选择。') }
  }
  if (response.status === 409) { throw new Error('另一标签页已修改订阅，请重新载入后再试。') }
  if (!response.ok) { throw new Error('无法保存订阅，原有配置仍可查看。') }
  return response.json()
}

export function attachRawContent(profileData, rawContent, capabilities) {
  if (profileData && typeof rawContent === 'string' && rawContent.trim()) {
    Object.defineProperty(profileData, 'rawContent', { value: rawContent, enumerable: false })
    const compiled = compileSingBoxProfile(rawContent, capabilities)
    if (compiled) {
      Object.defineProperty(profileData, 'compiledProfile', { value: compiled, enumerable: false })
    }
  }
  return profileData
}

export async function fetchSubscription(url, capabilities) {
  let response
  try {
    response = await request(FETCH, { url })
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? errors.timeout : downloadError)
  }
  const result = await response.json().catch(() => ({}))
  if (!response.ok || typeof result.content !== 'string') {
    throw new Error(Object.hasOwn(errors, result.error) ? errors[result.error] : downloadError)
  }
  return attachRawContent(
    { ...importProfile(result.content), source: Source.URL, usage: result.usage ?? null },
    result.content, capabilities
  )
}
