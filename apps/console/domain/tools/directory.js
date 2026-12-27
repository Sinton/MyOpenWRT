import { Page } from '../dashboard.js'

export const localTools = [
  { page: Page.SYSTEM, terms: '备份 恢复 固件 重启 动效 日志' }
]

// Snapshot of the R4A initramfs menu. Only navigational views are linked.
export const luciSections = [
  {
    heading: '状态与排障',
    items: [
      ['系统概览', 'status/overview', '硬件 版本 运行时间'],
      ['网络诊断', 'network/diagnostics', 'Ping Traceroute Nslookup DNS'],
      ['系统日志', 'status/logs/syslog', '日志 logread 拨号'],
      ['内核日志', 'status/logs/dmesg', '日志 网口 LAN1 LAN2 掉线 dmesg'],
      ['实时带宽', 'status/realtime/bandwidth', '流量 下载 上传'],
      ['连接跟踪', 'status/realtime/connections', 'TCP UDP'],
      ['实时负载', 'status/realtime/load', 'CPU'],
      ['进程列表', 'status/processes', '内存 CPU'],
      ['路由表', 'status/routes', '路由 IPv6'],
      ['防火墙状态', 'status/nftables', 'nftables']
    ]
  },
  {
    heading: '网络与防火墙',
    items: [
      ['网络接口', 'network/network', 'WAN LAN PPPoE VLAN IPv6 网桥 拨号'],
      ['静态路由', 'network/routes', 'IPv6 路由规则'],
      ['DHCP', 'network/dhcp', '静态租约 IP 分配'],
      ['DNS', 'network/dns', '域名解析 dnsmasq'],
      ['防火墙区域', 'network/firewall/zones', '转发 加速'],
      ['端口转发', 'network/firewall/forwards', '防火墙 端口映射 DNAT'],
      ['流量规则', 'network/firewall/rules', '防火墙 访问控制'],
      ['NAT 规则', 'network/firewall/snats', '防火墙 SNAT'],
      ['IP 集合', 'network/firewall/ipsets', '防火墙 IP sets'],
      ['无线设置', 'network/wireless', '无线 Wi-Fi wifi 信道'],
      ['信道分析', 'status/channel_analysis', '无线 Wi-Fi wifi'],
      ['无线统计', 'status/realtime/wireless', '无线 Wi-Fi wifi']
    ]
  },
  {
    heading: '系统与维护',
    items: [
      ['系统设置', 'system/system', '时区 时间 同步 主机名'],
      ['管理密码', 'system/admin/password', '登录'],
      ['SSH 访问', 'system/admin/dropbear', 'Dropbear'],
      ['SSH 公钥', 'system/admin/sshkeys', '密钥'],
      ['网页访问', 'system/admin/uhttpd', 'HTTP HTTPS uhttpd'],
      ['软件包管理', 'system/package-manager', '插件 APK 安装'],
      ['软件源公钥', 'system/admin/repokeys', '仓库'],
      ['启动项', 'system/startup', '开机 服务'],
      ['计划任务', 'system/crontab', '定时 cron'],
      ['指示灯', 'system/leds', 'LED 灯光']
    ]
  }
]
export function findTools(query, includePreview = true) {
  const term = query.trim().toLowerCase()
  const match = values => values.join(' ').toLowerCase().includes(term)
  const local = includePreview ? localTools.filter(tool => match([tool.page, tool.terms])) : []
  const sections = luciSections.map(section => ({
    ...section,
    items: section.items.filter(item => match([section.heading, ...item]))
  })).filter(section => section.items.length)
  return { local, sections }
}

export function luciBase(origin) {
  return origin ? new URL('/cgi-bin/luci/', origin).href : ''
}

export function managementOrigin() {
  if (import.meta.env.MODE === 'firmware') { return location.origin }
  return import.meta.env.VITE_LUCI_ORIGIN
}
