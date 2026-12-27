// 只解释能由日志确认的事件。排查建议独立展示，不推断故障原因。
const PORT_LINK = /\b(wan|lan1|lan2):\s*Link is (Up|Down)\b/i
const INTERFACE = /\bInterface ['"]?(wan6?|lan)['"]? is (?:now )?(up|down)\b/i
const IPV6_PREFIX = /no public prefix|no default route present.*ra_lifetime|no (?:public )?prefix available/i
const DHCP = /^DHCP(DISCOVER|OFFER|REQUEST|ACK|NAK|RELEASE)\b/i
const BRIDGE = /\bport \d+\((wan|lan1|lan2)\) entered (forwarding|blocking|disabled) state/i
const DHCP_EVENTS = {
  DISCOVER:'设备正在寻找地址分配服务', OFFER:'路由器已提供可用的 IP 地址',
  REQUEST:'设备正在申请或续租 IP 地址', ACK:'路由器已确认设备的 IP 地址',
  NAK:'设备申请的 IP 地址未获批准', RELEASE:'设备已释放 IP 地址'
}
const BRIDGE_STATES = {
  forwarding:'已开始转发局域网数据', blocking:'暂未转发局域网数据', disabled:'已停止转发局域网数据'
}
const SERVICE_NAMES = {
  odhcpd:'IPv6 地址服务', odhcp6c:'IPv6 客户端', netifd:'网络接口管理', pppd:'宽带拨号',
  dnsmasq:'域名解析与地址分配', 'dnsmasq-dhcp':'地址分配', dropbear:'SSH 登录',
  uhttpd:'网页管理服务', procd:'系统服务管理', kernel:'路由器内核', hostapd:'无线接入',
  'sing-box':'代理服务', 'myopenwrt-proxy':'代理服务', firewall:'防火墙', system:'系统服务'
}
const explain = (title,advice='')=>({title,advice})

export function portLink(raw) {
  const match = raw.match(PORT_LINK)
  if (!match) { return null }
  return {port:match[1].toUpperCase(),connected:match[2].toLowerCase()==='up'}
}

export function explainLink(port,connected) {
  if (connected) {
    return explain(port+' 已连接','网口与对端设备已建立物理连接。能否上网还取决于上网接口和拨号状态。')
  }
  return explain(port+' 已断开','拔线、对端关机或重启都可能触发这条记录。若没有主动断开，先检查两端网线和对端电源。')
}

function networkService(tag,body) {
  if (tag==='pppd' || tag==='pppoe') {
    if (/authentication failed|authentication failure|access denied/i.test(body)) {
      return explain('宽带拨号认证失败','核对拨号账号和密码。若信息无误且反复失败，请联系运营商。')
    }
    if (/timeout waiting for PADO/i.test(body)) {
      return explain('宽带拨号未收到上游回应','检查光猫与 WAN 口的连线，以及光猫是否处于桥接模式。')
    }
    if (/connection terminated|modem hangup|LCP terminated/i.test(body)) {
      return explain('宽带连接已断开','查看后续是否已重新拨号。如果频繁断开，请检查光猫和 WAN 口的连接。')
    }
    if (/local\s+IP address/i.test(body)) { return explain('拨号连接已获得 IP 地址') }
    if (/authentication succeeded/i.test(body)) { return explain('宽带拨号认证通过') }
  }
  if (tag==='odhcpd' && IPV6_PREFIX.test(body)) {
    if (/no default route present/i.test(body)) {
      return explain('IPv6 暂时缺少默认路由','路由器暂时无法提供 IPv6 出口。IPv4 可能仍可正常使用。需要 IPv6 时请检查上游连接。')
    }
    return explain('局域网暂时没有公网 IPv6 前缀','设备可能无法通过 IPv6 上网。若 IPv4 正常且不使用 IPv6，可先观察。')
  }
  if (tag==='netifd' || tag==='udhcpc') {
    const link = body.match(INTERFACE)
    if (link) {
      const name = {wan:'上网接口',wan6:'IPv6 上网接口',lan:'局域网接口'}[link[1].toLowerCase()]
      if (link[2].toLowerCase()==='up') { return explain(name+'已启用','接口已启动，能否访问外网还要看上游网络。') }
      return explain(name+'已停用','重新配置网络时可能短暂出现。若持续无法连接，请检查接口状态。')
    }
    if (/lease of .* obtained/i.test(body)) { return explain('路由器已从上游获得 IP 地址') }
    if (/sending discover|broadcasting discover/i.test(body)) { return explain('路由器正在向上游申请 IP 地址') }
    if (/no lease, failing/i.test(body)) { return explain('路由器未能从上游获得 IP 地址','检查上游设备是否可用，并确认它已开启自动分配地址。') }
  }
}

function addressService(tag,body) {
  if (tag!=='dnsmasq' && tag!=='dnsmasq-dhcp') { return }
  const dhcp = body.match(DHCP)
  if (dhcp) { return explain(DHCP_EVENTS[dhcp[1].toUpperCase()]) }
  if (/no servers found|no upstream servers/i.test(body)) {
    return explain('暂时没有可用的 DNS 服务器','如果持续出现，网站域名可能无法解析。请检查上网连接和 DNS 配置。')
  }
  if (/possible DNS-rebind attack/i.test(body)) {
    return explain('DNS 安全检查拦截了一次解析','域名返回了内网地址。先核对域名用途，单条记录无法确认是否存在攻击。')
  }
  if (/timeout|timed out/i.test(body)) {
    return explain('DNS 查询超时','域名解析未及时返回，网页可能暂时打不开。若反复出现，请检查上游 DNS 和网络连接。')
  }
  if (/^started,/i.test(body)) { return explain('域名解析服务已启动') }
  if (/^using nameserver/i.test(body)) { return explain('已选用上游 DNS 服务器') }
  if (/^reading |^read .*addresses/i.test(body)) { return explain('域名解析服务正在读取配置') }
}

function systemService(tag,body) {
  if (tag==='dropbear') {
    if (/auth succeeded|accepted (?:password|publickey)/i.test(body)) {
      return explain('有设备通过 SSH 登录了路由器','电脑端监控也可能通过 SSH 连接。若来源不明，请核对原文中的登录地址。')
    }
    if (/bad password|auth failed|invalid user|nonexistent user/i.test(body)) {
      return explain('SSH 登录未通过验证','请检查原文中的来源地址。一次登录失败不能说明设备已被入侵。')
    }
    if (/child connection from/i.test(body)) { return explain('收到新的 SSH 连接请求','收到请求并不表示已成功登录。') }
    if (/exit .*disconnect|exit before auth|exit .*closed/i.test(body)) { return explain('SSH 连接已结束') }
  }
  if (tag==='uhttpd' && /accepted login/i.test(body)) { return explain('有人登录了网页管理后台') }
  if (tag==='uhttpd' && /failed login/i.test(body)) { return explain('网页管理后台登录失败') }
  if (tag==='firewall' && /reloading firewall/i.test(body)) { return explain('防火墙正在重新加载规则') }
  if (tag==='procd' && /crash loop/i.test(body)) {
    return explain('系统服务反复退出','查看原文中的服务名称，再检查相邻的错误记录。')
  }
  if (tag==='sing-box' || tag==='myopenwrt-proxy') {
    if (/interval must be less or equal than idle_timeout/i.test(body)) {
      return explain('自动测速策略组间隔超出空闲超时','订阅中的自动测速间隔大于默认空闲超时，重新开启代理或更新订阅后将自动对齐参数。')
    }
    if (/^(?:FATAL|PANIC)\b|start service:|decode config|failed to start|start.*failed/i.test(body)) {
      return explain('代理服务启动失败','需要代理的连接可能受影响。请检查当前订阅配置，并展开查看原文中的具体原因。')
    }
    if (/connection refused/i.test(body)) { return explain('代理连接被对端拒绝','检查节点地址和端口，必要时切换节点。') }
    if (/i\/o timeout|timed out|context deadline exceeded/i.test(body)) { return explain('代理连接超时','检查网络是否正常，再试其他节点。') }
    if (/inbound.*started/i.test(body)) { return explain('代理入口已启动') }
    if (/sing-box started/i.test(body)) { return explain('代理服务已启动') }
  }
}

export function explainLog(tag,body,raw,isKernel) {
  const name = tag.toLowerCase()
  const link = portLink(raw)
  if (link) { return explainLink(link.port,link.connected) }
  const bridge = body.match(BRIDGE)
  if (bridge) {
    return explain(bridge[1].toUpperCase()+' '+BRIDGE_STATES[bridge[2].toLowerCase()],'网桥在接口初始化或插拔网线时会切换转发状态。')
  }
  if (isKernel && /out of memory: killed process|oom-kill:/i.test(body)) {
    return explain('系统因内存不足终止了进程','检查原文中的进程名和系统可用内存，减少同时运行的服务。')
  }
  if (isKernel && /entered promiscuous mode/i.test(body)) {
    return explain('网卡已开启混杂模式','网桥工作时可能需要接收发往其他设备的数据帧。')
  }
  const result = networkService(name,body) ?? addressService(name,body) ?? systemService(name,body)
  if (result) { return result }
  const service = Object.hasOwn(SERVICE_NAMES,name) ? SERVICE_NAMES[name] : tag+' · '
  return {title:service+'记录',advice:'',unknown:true}
}
