import { requestId } from './requestId.js'
import { TELEMETRY_ACCEPT } from './firmware.js'

const PROXY_ENDPOINT = '../cgi-bin/my-openwrt/proxy'
const PROXY_TIMEOUT_MS = 25000
const fallbackError = '代理内核操作失败，请检查订阅配置后重试。'
const errors = Object.freeze({
  speed_unavailable:'当前代理内核未提供节点带宽测速，请检查固件版本。',
  speed_expired:'测速任务已结束或失效，请重新测速。',
  core_down:'代理内核未运行，请检查服务状态。',
  busy:'路由器正在处理其他代理操作。',
  duplicate_request:'请求已处理，请刷新状态。',
  different_profile:'测速前请先切换至正在运行的订阅。',
  revision_conflict:'订阅已变更，请重新载入。',
  no_profile: '请先添加并选择一份订阅。',
  unknown_profile: '未找到所选订阅，请刷新页面后重试。',
  missing_raw_profile: '该订阅缺少完整连接参数，请重新更新或导入一次配置文件。',
  empty_profile: '订阅内容为空，无法启动代理。',
  invalid_yaml: '订阅 YAML 格式无效，无法生成代理配置。',
  no_inline_nodes: '当前订阅没有内联节点，暂不支持直接启动。',
  no_supported_nodes: '当前订阅中没有受支持的代理协议节点。',
  unsupported_node: '所选节点协议暂不受支持，请切换其他节点。',
  core_unavailable: '未检测到可用的 sing-box 代理内核。',
  core_start_failed: 'sing-box 启动失败，请检查节点参数是否完整。',
  core_start_timeout: 'sing-box 启动超时，请稍后重试。',
  switch_failed: '切换代理节点失败，请重试。',
  proxy_unavailable: '代理控制服务暂不可用。'
})

export function proxyError(reason) {
  return Object.hasOwn(errors,reason) ? errors[reason] : fallbackError
}
/**
 * @param {import('@/types/contracts.js').ProxyControlRequest} payload
 * @returns {Promise<import('@/types/contracts.js').ProxyRuntimeStatus>}
 */
export async function controlProxy(payload) {
  const result = await proxyRequest(payload)
  if (typeof result.running!=='boolean') { throw new Error('未能确认代理状态，请刷新。') }
  return result
}

async function proxyRequest(payload) {
  const id = requestId()
  const headers = {
    Accept: TELEMETRY_ACCEPT,
    'Idempotency-Key': id,
    'Content-Type': 'application/json'
  }
  let response
  try {
    response = await fetch(PROXY_ENDPOINT, {
      method: 'POST',
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
      headers,
      body: JSON.stringify({ ...payload, requestId: id })
    })
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? '操作超时，请先核对路由器当前状态。' : fallbackError)
  }
  const result = await response.json().catch(() => ({}))
  if (response.status === 401) { throw new Error('会话已失效，请重新登录。') }
  if (!response.ok) {
    throw new Error(Object.hasOwn(errors, result.error) ? errors[result.error] : fallbackError)
  }
  return result
}

/**
 * @param {'start'|'poll'|'cancel'} operation
 * @param {string} jobId
 * @param {Partial<import('@/types/contracts.js').NodeSpeedOptions>} options
 * @returns {Promise<import('@/types/contracts.js').NodeSpeedSnapshot>}
 */
export async function speedCommand(operation, jobId, options = {}) {
  const result = await proxyRequest({ ...options, action: 'speed', operation, jobId })
  if (result.id !== jobId || !['running','failed','done','cancelled'].includes(result.status)) {
    throw new Error('无法确认节点测速任务状态。')
  }
  return result
}
