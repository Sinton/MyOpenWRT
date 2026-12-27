import { TELEMETRY_ACCEPT, UNAUTHORIZED } from './firmware.js'
import { FirmwareSessionExpired } from './monitor.js'
import { requestId } from './wan.js'

const ROOT = '../cgi-bin/my-openwrt/admin/'
const TIMEOUT = 18000
const messages = {
  invalid_dns:'请检查 DNS 服务器、缓存容量或 LuCI 中的高级配置。',
  invalid_lan:'请使用私有网段的 IPv4 主机地址。', pool_overlap:'管理地址不能落在 DHCP 地址池内。',
  lan_in_use:'这个地址已被局域网设备占用。', lan_overlap:'LAN 与上游网段重叠，请更换地址。',
  invalid_backup:'备份文件的格式或字段无效。', complex_lan:'现有复杂租约或转发规则需先在 LuCI 中处理。',
  invalid_forward:'请核对转发协议、端口和局域网目标地址。', port_conflict:'外部端口与现有转发或防火墙规则冲突。',
  unchanged:'与当前配置一致，无需应用。', trial_expired:'确认已过期，请核对路由器当前地址。',
  wrong_address:'请从新地址重新登录后确认。',
  invalid_wifi:'请检查频段、Wi-Fi 名称和密码。', admin_password_required:'请先在系统管理中设置管理员密码。',
  invalid_service:'此服务不支持该操作。', service_failed:'未能执行服务操作，请检查系统日志。',
  forbidden:'当前账号没有权限。', unavailable:'管理服务暂不可用。', busy:'其他管理操作正在进行。',
  wrong_password:'当前密码有误。', invalid_password:'请核对密码格式，新密码需与原密码不同。',
  password_failed:'未能修改 OpenWrt 管理密码。', duplicate_request:'请求已处理，请刷新状态。',
  stale_config:'配置已变更，请刷新后再操作。', invalid_dhcp:'请检查地址范围、主机名或已有的 IP 与 MAC 绑定。',
  unsupported_lan:'当前局域网配置需在 LuCI 管理。', uci_busy:'请先处理待确认的网络配置。',
  apply_failed:'未能应用配置，请重新读取。', invalid_target:'请输入单个 IPv4 地址或域名。'
}
export async function adminRequest(route,values,signal) {
  const headers = {Accept:TELEMETRY_ACCEPT}
  let body
  if (values) {
    const id = requestId()
    headers['Content-Type'] = 'application/json'
    headers['Idempotency-Key'] = id
    body = JSON.stringify({...values,requestId:id})
  }
  const response = await fetch(ROOT+route,{
    headers,body,method:values ? 'POST':'GET',cache:'no-store',credentials:'same-origin',mode:'same-origin',
    redirect:'error',signal:signal ?? AbortSignal.timeout(TIMEOUT)
  })
  if (response.status===UNAUTHORIZED) { throw new FirmwareSessionExpired() }
  const result = await response.json()
  if (!response.ok) { throw new Error(messages[result.error] ?? '请求被拒绝，请刷新并检查管理权限。') }
  if (values && !result.ok) { throw new Error('结果未知，请先核对当前状态。') }
  return result
}
