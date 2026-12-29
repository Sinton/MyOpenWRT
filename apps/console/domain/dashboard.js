export const Page = Object.freeze({
  HOME: '系统概览', WAN: '宽带管理', NETWORK: '网络设置', PROXY: '代理管理',
  STATS: '流量统计', DIAG: '网络诊断', SYSTEM: '系统管理'
})
export const Panel = Object.freeze({
  SNAPSHOT: '实机快照',
  MORE: '更多功能',
  NODES: '选择节点', LOG: '事件记录', REBOOT: '重启设备',
  DIAL: '重新拨号', RESTORE: '恢复配置', UPDATE: '固件版本', MESH: '下游网络',
  ADD: '添加订阅', EDIT: '编辑订阅', REMOVE: '删除订阅'
})
export const Mode = Object.freeze({ DIRECT: '直连', RULE: '规则', GLOBAL: '全局' })
export const routerSample = JSON.parse(import.meta.env?.VITE_ROUTER_SNAPSHOT || 'null')
export const Protocol = Object.freeze({ PPP: 'PPPoE', AUTO: 'DHCP', STATIC: 'STATIC' })
export const Scenario = Object.freeze({
  OK: '正常连接', SLOW: 'WAN 降至百兆', DOWN: '宽带断开', NODE: '代理节点超时'
})
export const GITHUB_REPO_URL = 'https://github.com/Sinton/MyOpenWRT'
const GIT_HASH_RE = /^[0-9a-f]{6,40}$/i
export const SHORT_GIT_HASH_LEN = 6
export function normalizeGitHash(gitHash) {
  const value = typeof gitHash === 'string' ? gitHash.trim().toLowerCase() : ''
  return GIT_HASH_RE.test(value) ? value.slice(0, SHORT_GIT_HASH_LEN) : ''
}
export const appVersion = typeof __MYOPENWRT_VERSION__ === 'string' ? __MYOPENWRT_VERSION__ : '0.1.0-rc.1'
export const appGitHash = typeof __MYOPENWRT_GIT_HASH__ === 'string' ? normalizeGitHash(__MYOPENWRT_GIT_HASH__) : ''
export function githubCommitUrl(gitHash = appGitHash) {
  const shortHash = normalizeGitHash(gitHash)
  return shortHash ? `${GITHUB_REPO_URL}/commit/${shortHash}` : GITHUB_REPO_URL
}
export function formatAppVersion(version = appVersion, gitHash = appGitHash) {
  const shortHash = normalizeGitHash(gitHash)
  return shortHash ? `${version} (git commit: ${shortHash})` : version
}
export const appVersionLabel = formatAppVersion()
export const device = Object.freeze({
  name: 'MyOpenWRT', model: '小米 R4A 千兆版', topologyName: 'Xiaomi 路由器 4A 千兆版',
  firmware: 'OpenWrt 25.12.7', platform: 'MediaTek MT7621A', lan: '192.168.88.1',
  downstream: 'Xiaomi BE3600 Pro', mesh: '192.168.31.1', bandwidth: 500
})
const R4A_MODEL_RE = /mi router 4a gigabit/i
export function routerDisplayNames(boardModel, isLive = false) {
  const model = typeof boardModel === 'string' ? boardModel.trim() : ''
  if (!model) {
    return isLive
      ? { sidebar: 'OpenWrt 路由器', topology: 'OpenWrt 路由器' }
      : { sidebar: device.model, topology: device.topologyName }
  }
  if (R4A_MODEL_RE.test(model)) {
    return { sidebar: device.model, topology: device.topologyName }
  }
  return { sidebar: model, topology: model }
}
export const ranges = [
  { label: '近 5 分钟', seconds: 300, scale: 200 },
  { label: '近 1 小时', seconds: 3600, scale: 300 },
  { label: '近 24 小时', seconds: 86400, scale: 500 }
]
export const defaultSettings = () => ({
  enabled: true, mode: Mode.RULE, fallback: false,
  protocol: Protocol.PPP, reconnect: true, ipv6: true, offload: false
})
export const Timing = Object.freeze({
  SECOND: 1000, MINUTE: 60, HOUR: 3600, DAY: 86400, TOAST: 2400, ACTION: 1150,
  SAMPLE: 3, UPTIME: 290658, INTERVALS: 60, TICKS: 5
})
export const Task = Object.freeze({ SCAN: '诊断' })
export const portNames = ['WAN', 'LAN1', 'LAN2']
export const inactive = '未连接'
export const portStatus = (scenario) => {
  const gigabit = '1 Gbps'
  const wan = { [Scenario.DOWN]: inactive, [Scenario.SLOW]: '100 Mbps' }
  return [wan[scenario] ?? gigabit, gigabit, inactive]
}
export function duration(seconds) {
  const days = Math.floor(seconds / Timing.DAY)
  const fields = [Timing.HOUR, Timing.MINUTE, 1].map(unit => {
    const divisor = unit === Timing.HOUR ? 24 : Timing.MINUTE
    return String(Math.floor(seconds / unit) % divisor).padStart(2, '0')
  })
  return days + ' 天 ' + fields.join(':')
}
export function proxyAvailable(settings, scenario) {
  return settings.enabled && settings.mode !== Mode.DIRECT && scenario !== Scenario.DOWN
}
export function diagnostics(settings, scenario) {
  const online = scenario !== Scenario.DOWN
  const slow = scenario === Scenario.SLOW
  const timeout = scenario === Scenario.NODE
  const skipped = '跳过'
  const ok = '正常'
  const blocked = '异常'
  const failAction = settings.fallback ? '代理请求已切至直连' : '已阻断需代理的请求'
  const result = [
    ['网口协商', portStatus(scenario)[0], ok],
    ['上网连接', settings.protocol + ' 已连接', ok],
    ['DNS 解析', '解析耗时 12 ms', ok],
    ['代理出口', '节点连通', ok]
  ]
  if (!online) {
    return [['网口协商', '请检查 WAN 网线', blocked],
      ...result.slice(1).map(([name]) => [name, 'WAN 未连接', skipped])]
  }
  if (slow) {
    result[0] = ['网口协商', '仅 100 Mbps，建议检查网线', blocked]
  }
  if (!proxyAvailable(settings, scenario)) {
    result[3] = ['代理出口', '当前使用直连', skipped]
  } else if (timeout) {
    result[3] = ['代理出口', failAction, blocked]
  }
  return result
}
export function clock(time, seconds = false) {
  const stamp = new Date(time).toTimeString()
  return stamp.slice(0, seconds ? 8 : 5)
}
const downloadShape = [
  46,52,48,57,65,63,82,78,92,88,132,156,148,107,115,83,71,80,67,59,
  71,67,93,99,122,117,134,166,158,129,112,80,65,68,53,63,76,68,85,120,
  107,122,95,78,61,72,59,76,105,111,146,139,168,151,102,90,103,85,116,120,128.6
]
const uploadShape = [
  11,14,10,11,7,9,15,10,12,19,22,31,36,34,20,19,13,16,14,9,
  10,14,9,16,18,25,24,37,41,30,27,12,14,12,8,11,14,13,15,25,
  27,20,18,13,12,11,15,8,12,14,24,29,32,26,24,19,15,14,17,16,18.4
]
const degradedCapacity = 96
export function samples(range, time, scenario, frame) {
  const multiplier = { [Scenario.SLOW]: degradedCapacity / range.scale, [Scenario.DOWN]: 0 }
  const factor = multiplier[scenario] ?? 1
  const last = Timing.INTERVALS
  const offset = Math.floor(range.seconds / ranges[0].seconds)
  return downloadShape.map((_, index) => {
    const seed = (index + offset - 1 + frame) % downloadShape.length
    const step = range.seconds / last
    const dataFactor = range.scale / ranges[0].scale * factor
    return {
      time: time - (last - index) * step * Timing.SECOND,
      down: downloadShape[seed] * dataFactor,
      up: uploadShape[seed] * dataFactor
    }
  })
}
