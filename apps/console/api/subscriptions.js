import { cgiJson, CONFLICT, FIRMWARE_CGI_ROOT } from './client.js'
import { importProfile, Source } from '@/domain/proxy/profiles.js'
import { compileSingBoxProfile } from '@/domain/proxy/singbox.js'

const FETCH_TIMEOUT_MS = 15000
const LIBRARY = FIRMWARE_CGI_ROOT + 'subscriptions'
const FETCH = FIRMWARE_CGI_ROOT + 'subscriptions/fetch'
const downloadError = '订阅服务器连接失败，请检查路由器 WAN 网络连接后重试。'

const writeMessages = Object.freeze({
  active_profile: '请先关闭正在运行的代理，再删除订阅。',
  busy: '路由器正在处理其他代理操作。',
  no_supported_nodes: '更新内容没有兼容节点，已保留原订阅。',
  unsupported_node: '所选节点不兼容，请重新选择。'
})

const writeStatusMessages = Object.freeze({
  [CONFLICT]: '另一标签页已修改订阅，请重新载入后再试。'
})

const fetchMessages = Object.freeze({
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

/**
 * @returns {Promise<import('@/types/contracts.js').SubscriptionLibraryPayload>}
 */
export function readSubscriptions() {
  return cgiJson(LIBRARY, {
    timeoutMs: FETCH_TIMEOUT_MS,
    fallbackMessage: '暂时无法读取路由器订阅。',
    networkMessage: '暂时无法读取路由器订阅。',
    timeoutMessage: '暂时无法读取路由器订阅。'
  })
}

/**
 * @param {import('@/types/contracts.js').SubscriptionLibraryPayload} library
 * @returns {Promise<{ revision: number, proxy?: import('@/types/contracts.js').ProxyRuntimeStatus }>}
 */
export function writeSubscriptions(library) {
  return cgiJson(LIBRARY, {
    payload: library,
    idempotent: true,
    timeoutMs: FETCH_TIMEOUT_MS,
    messages: writeMessages,
    statusMessages: writeStatusMessages,
    fallbackMessage: '无法保存订阅，原有配置仍可查看。'
  })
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
  const result = await cgiJson(FETCH, {
    payload: { url },
    idempotent: true,
    timeoutMs: FETCH_TIMEOUT_MS,
    messages: fetchMessages,
    fallbackMessage: downloadError,
    networkMessage: downloadError,
    timeoutMessage: fetchMessages.timeout
  })
  if (typeof result.content !== 'string') {
    throw new Error(downloadError)
  }
  return attachRawContent(
    { ...importProfile(result.content), source: Source.URL, usage: result.usage ?? null },
    result.content,
    capabilities
  )
}
