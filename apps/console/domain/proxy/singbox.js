import { parseDocument } from 'yaml'

export const SELECTOR_TAG = 'myopenwrt-selected'
export const DIRECT_TAG = 'direct'
const DEFAULT_TEST_URL = 'https://www.gstatic.com/generate_204'
const DEFAULT_URLTEST_IDLE_SECONDS = 1800
const MAX_YAML_BYTES = 2 * 1024 * 1024
const SAFE_HOST = /^[A-Za-z0-9._:-]{1,253}$/
const IPV4_CIDR = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/
const IPV6_CIDR = /^[0-9a-fA-F:]+\/\d{1,3}$/
const SUPPORTED_SS = new Set([
  '2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm', '2022-blake3-chacha20-poly1305',
  'none', 'aes-128-gcm', 'aes-192-gcm', 'aes-256-gcm',
  'chacha20-ietf-poly1305', 'xchacha20-ietf-poly1305',
  'aes-128-ctr', 'aes-192-ctr', 'aes-256-ctr',
  'aes-128-cfb', 'aes-192-cfb', 'aes-256-cfb',
  'rc4-md5', 'chacha20-ietf', 'xchacha20'
])

function cleanStr(value) {
  if (value == null || typeof value === 'boolean') { return '' }
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value).trim()
    return text.includes('\x00') ? '' : text
  }
  return ''
}

function parsePort(value) {
  if (typeof value === 'boolean') { throw new Error('invalid_port') }
  const raw = cleanStr(value)
  if (!/^[0-9]{1,5}$/.test(raw)) { throw new Error('invalid_port') }
  const port = Number(raw)
  if (!Number.isInteger(port) || port < 1 || port > 65535) { throw new Error('invalid_port') }
  return port
}

function parseHost(value) {
  let host = cleanStr(value)
  if (host.startsWith('[') && host.endsWith(']')) { host = host.slice(1, -1) }
  if (!host || !SAFE_HOST.test(host)) { throw new Error('invalid_host') }
  return host
}

function buildTls(node, server, forceEnabled = false) {
  const ro = node['reality-opts']
  const hasReality = Boolean(ro && typeof ro === 'object' && cleanStr(ro['public-key']))
  const enabled = forceEnabled || Boolean(node.tls) || hasReality
  if (!enabled) { return null }
  const tls = {
    enabled: true,
    server_name: cleanStr(node.servername) || cleanStr(node.sni) || server
  }
  if (node['skip-cert-verify'] === true) { tls.insecure = true }
  if (Array.isArray(node.alpn)) {
    const alpn = node.alpn.map(cleanStr).filter(Boolean)
    if (alpn.length) { tls.alpn = alpn }
  } else if (cleanStr(node.alpn)) {
    tls.alpn = [cleanStr(node.alpn)]
  }
  const fp = cleanStr(node['client-fingerprint']) || cleanStr(node.fingerprint)
  if (fp || hasReality) {
    tls.utls = { enabled: true, fingerprint: fp || 'chrome' }
  }
  if (hasReality) {
    tls.reality = {
      enabled: true,
      public_key: cleanStr(ro['public-key']),
      short_id: cleanStr(ro['short-id'])
    }
  }
  return tls
}

function buildTransport(node) {
  const net = (cleanStr(node.network) || 'tcp').toLowerCase()
  if (net === 'tcp') {
    const ho = node['http-opts']
    if (ho && typeof ho === 'object') {
      const t = { type: 'http' }
      const p = Array.isArray(ho.path) ? cleanStr(ho.path[0]) : cleanStr(ho.path)
      if (p) { t.path = p }
      return t
    }
    return null
  }
  if (net === 'ws') {
    const wo = node['ws-opts'] && typeof node['ws-opts'] === 'object' ? node['ws-opts'] : {}
    const t = { type: 'ws' }
    const path = cleanStr(wo.path) || cleanStr(node['ws-path'])
    if (path) { t.path = path }
    const rawHeaders = wo.headers || node['ws-headers']
    if (rawHeaders && typeof rawHeaders === 'object' && !Array.isArray(rawHeaders)) {
      const headers = {}
      for (const [k, v] of Object.entries(rawHeaders)) {
        const hk = cleanStr(k), hv = cleanStr(v)
        if (hk && hv) { headers[hk] = hv }
      }
      if (Object.keys(headers).length) { t.headers = headers }
    }
    if (Number.isInteger(wo['max-early-data']) && wo['max-early-data'] > 0) {
      t.max_early_data = wo['max-early-data']
      const h = cleanStr(wo['early-data-header-name'])
      if (h) { t.early_data_header_name = h }
    }
    return t
  }
  if (net === 'grpc') {
    const go = node['grpc-opts'] && typeof node['grpc-opts'] === 'object' ? node['grpc-opts'] : {}
    const t = { type: 'grpc' }
    const service = cleanStr(go['grpc-service-name'])
    if (service) { t.service_name = service }
    return t
  }
  if (net === 'h2' || net === 'http') {
    const ho = node['h2-opts'] && typeof node['h2-opts'] === 'object' ? node['h2-opts'] : {}
    const t = { type: 'http' }
    const p = cleanStr(ho.path)
    if (p) { t.path = p }
    if (Array.isArray(ho.host)) {
      const hosts = ho.host.map(cleanStr).filter(Boolean)
      if (hosts.length) { t.host = hosts }
    } else if (cleanStr(ho.host)) {
      t.host = [cleanStr(ho.host)]
    }
    return t
  }
  throw new Error('unsupported_transport')
}

function convertOutbound(node, tag) {
  const kind = cleanStr(node.type).toLowerCase()
  const server = parseHost(node.server)
  const server_port = parsePort(node.port)
  const base = { tag, server, server_port }

  if (kind === 'vless') {
    const uuid = cleanStr(node.uuid)
    if (!uuid) { throw new Error('invalid_vless') }
    const out = { type: 'vless', ...base, uuid }
    const flow = cleanStr(node.flow)
    if (flow) { out.flow = flow }
    const enc = cleanStr(node['packet-encoding'])
    if (enc) { out.packet_encoding = enc }
    if (node.udp === false) { out.network = 'tcp' }
    const tls = buildTls(node, server)
    if (tls) { out.tls = tls }
    const transport = buildTransport(node)
    if (transport) { out.transport = transport }
    return out
  }
  if (kind === 'ss') {
    const method = cleanStr(node.cipher).toLowerCase()
    const password = cleanStr(node.password)
    if (!SUPPORTED_SS.has(method) || !password || node.plugin) { throw new Error('unsupported_ss') }
    const out = { type: 'shadowsocks', ...base, method, password }
    if (node.udp === false) { out.network = 'tcp' }
    return out
  }
  if (kind === 'trojan') {
    const password = cleanStr(node.password)
    if (!password) { throw new Error('invalid_trojan') }
    const out = { type: 'trojan', ...base, password }
    if (node.udp === false) { out.network = 'tcp' }
    const tls = buildTls(node, server, node.tls !== false)
    if (tls) { out.tls = tls }
    const transport = buildTransport(node)
    if (transport) { out.transport = transport }
    return out
  }
  if (kind === 'anytls') {
    const password = cleanStr(node.password)
    if (!password) { throw new Error('invalid_anytls') }
    return { type: 'anytls', ...base, password, tls: buildTls(node, server, true) }
  }
  if (kind === 'vmess') {
    const uuid = cleanStr(node.uuid)
    if (!uuid) { throw new Error('invalid_vmess') }
    const alter = Number.isInteger(node.alterId) && node.alterId >= 0 ? node.alterId : 0
    const out = { type: 'vmess', ...base, uuid, security: cleanStr(node.cipher) || 'auto', alter_id: alter }
    if (node.udp === false) { out.network = 'tcp' }
    const tls = buildTls(node, server)
    if (tls) { out.tls = tls }
    const transport = buildTransport(node)
    if (transport) { out.transport = transport }
    return out
  }
  if (kind === 'socks5') {
    const out = { type: 'socks', version: '5', ...base }
    const username = cleanStr(node.username)
    if (username) {
      out.username = username
      out.password = cleanStr(node.password)
    }
    if (node.udp === false) { out.network = 'tcp' }
    const tls = buildTls(node, server)
    if (tls) { out.tls = tls }
    return out
  }
  if (kind === 'http') {
    const out = { type: 'http', ...base }
    const username = cleanStr(node.username)
    if (username) {
      out.username = username
      out.password = cleanStr(node.password)
    }
    const tls = buildTls(node, server)
    if (tls) { out.tls = tls }
    return out
  }
  throw new Error('unsupported_protocol')
}

function uniqueTag(rawName, used) {
  let base = cleanStr(rawName) || 'node'
  if ([SELECTOR_TAG, DIRECT_TAG, 'DIRECT', 'REJECT', 'GLOBAL'].includes(base)) {
    base = 'node-' + base
  }
  let tag = base
  let n = 2
  while (used.has(tag)) { tag = `${base} #${n++}` }
  used.add(tag)
  return tag
}

function resolveTarget(rawTarget, groupMap, nameMap) {
  const upper = rawTarget.toUpperCase()
  if (upper === 'DIRECT') { return ['direct', DIRECT_TAG] }
  if (upper === 'REJECT' || upper === 'REJECT-DROP') { return ['reject', null] }
  if (groupMap.has(rawTarget)) { return ['route', groupMap.get(rawTarget)] }
  if (nameMap.has(rawTarget)) { return ['route', nameMap.get(rawTarget)] }
  return ['route', SELECTOR_TAG]
}

const CN_RULE_SET = 'geoip-cn'
export function compileSingBoxProfile(yamlText,capabilities={}) {
  if (typeof yamlText !== 'string' || !yamlText.trim() ||
      new TextEncoder().encode(yamlText).length > MAX_YAML_BYTES) {
    return null
  }
  let root
  try {
    const doc = parseDocument(yamlText, { schema: 'core', logLevel: 'silent', prettyErrors: false })
    if (doc.errors.length) { return null }
    root = doc.toJS({ maxAliasCount: 50 })
  } catch {
    return null
  }
  if (!root || typeof root !== 'object' || !Array.isArray(root.proxies) || !root.proxies.length) {
    return null
  }

  const usedTags = new Set([SELECTOR_TAG, DIRECT_TAG])
  const outbounds = []
  const nodeMap = {}
  const nameMap = new Map()
  let skippedNodes = 0

  root.proxies.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') { return }
    const nodeId = 'local-' + index
    const rawName = cleanStr(entry.name) || nodeId
    const tag = uniqueTag(rawName, usedTags)
    try {
      const outbound = convertOutbound(entry, tag)
      outbounds.push(outbound)
      nodeMap[nodeId] = { tag, name: rawName, type: outbound.type }
      if (!nameMap.has(rawName)) { nameMap.set(rawName, tag) }
    } catch {
      usedTags.delete(tag)
      skippedNodes++
    }
  })

  const allNodeTags = Object.values(nodeMap).map(item => item.tag)
  if (!allNodeTags.length) { return null }

  const rawGroups = Array.isArray(root['proxy-groups']) ? root['proxy-groups'] : []
  const groupDefs = []
  const groupMap = new Map()
  for (const group of rawGroups) {
    if (!group || typeof group !== 'object') { continue }
    const gname = cleanStr(group.name)
    if (!gname || groupMap.has(gname)) { continue }
    const gtag = uniqueTag(gname, usedTags)
    groupMap.set(gname, gtag)
    groupDefs.push({ gname, gtag, gtype: cleanStr(group.type).toLowerCase(), group })
  }

  const groupOutbounds = []
  for (const { gtag, gtype, group } of groupDefs) {
    const members = []
    for (const item of Array.isArray(group.proxies) ? group.proxies : []) {
      const mname = cleanStr(item)
      if (!mname) { continue }
      const upper = mname.toUpperCase()
      let target = null
      if (upper === 'DIRECT') { target = DIRECT_TAG }
      else if (upper === 'REJECT' || upper === 'REJECT-DROP') { continue }
      else if (groupMap.has(mname) && groupMap.get(mname) !== gtag) { target = groupMap.get(mname) }
      else if (nameMap.has(mname)) { target = nameMap.get(mname) }
      if (target && !members.includes(target)) { members.push(target) }
    }
    if (gtype === 'url-test' || gtype === 'fallback') {
      const urlMembers = members.filter(m => m !== DIRECT_TAG)
      const sec = Number.isInteger(group.interval) && group.interval >= 30 && group.interval <= 86400 ? group.interval : 300
      const urltestOutbound = {
        type: 'urltest',
        tag: gtag,
        outbounds: urlMembers.length ? urlMembers : allNodeTags,
        url: cleanStr(group.url) || DEFAULT_TEST_URL,
        interval: `${sec}s`,
        interrupt_exist_connections: false
      }
      if (sec > DEFAULT_URLTEST_IDLE_SECONDS) {
        urltestOutbound.idle_timeout = `${sec}s`
      }
      groupOutbounds.push(urltestOutbound)
    } else {
      const selMembers = [SELECTOR_TAG, ...members.filter(m => m !== SELECTOR_TAG)]
      if (!selMembers.includes(DIRECT_TAG)) { selMembers.push(DIRECT_TAG) }
      groupOutbounds.push({
        type: 'selector',
        tag: gtag,
        outbounds: selMembers,
        default: SELECTOR_TAG,
        interrupt_exist_connections: true
      })
    }
  }

  const buckets = []
  const directDomains = { domain: [], domain_suffix: ['.cn', '.lan'], domain_keyword: [] }
  let skippedRules = 0
  let finalAction = ['route', SELECTOR_TAG]

  function addMatch(actionPair, field, value) {
    const key = actionPair[0] + ':' + (actionPair[1] ?? '')
    const prev = buckets.at(-1)
    if (prev && prev.key === key && prev.fields[field]) {
      if (!prev.fields[field].includes(value)) { prev.fields[field].push(value) }
      return
    }
    buckets.push({ key, actionPair, fields: { [field]: [value] } })
  }

  for (const rawRule of Array.isArray(root.rules) ? root.rules : []) {
    if (typeof rawRule !== 'string' || !rawRule.trim()) { continue }
    const parts = rawRule.split(',').map(p => p.trim())
    const kind = parts[0].toUpperCase()
    const sourceMatch = parts.slice(3).some(value=>value.toLowerCase()==='src')
    while (parts.length > 2 && ['no-resolve', 'src'].includes(parts.at(-1).toLowerCase())) {
      parts.pop()
    }
    if (kind === 'MATCH' && parts.length >= 2) {
      finalAction = resolveTarget(parts[1], groupMap, nameMap)
      continue
    }
    if (parts.length < 3) { skippedRules++; continue }
    const matchVal = parts[1]
    const actionPair = resolveTarget(parts[2], groupMap, nameMap)
    const isDirect = actionPair[0] === 'direct'

    if (kind === 'DOMAIN' && matchVal) {
      addMatch(actionPair, 'domain', matchVal)
      if (isDirect && !directDomains.domain.includes(matchVal)) { directDomains.domain.push(matchVal) }
    } else if (kind === 'DOMAIN-SUFFIX' && matchVal) {
      addMatch(actionPair, 'domain_suffix', matchVal)
      if (isDirect && !directDomains.domain_suffix.includes(matchVal)) { directDomains.domain_suffix.push(matchVal) }
    } else if (kind === 'DOMAIN-KEYWORD' && matchVal) {
      addMatch(actionPair, 'domain_keyword', matchVal)
      if (isDirect && !directDomains.domain_keyword.includes(matchVal)) { directDomains.domain_keyword.push(matchVal) }
    } else if (kind === 'DOMAIN-REGEX' && matchVal) {
      addMatch(actionPair, 'domain_regex', matchVal)
    } else if ((kind === 'IP-CIDR' || kind === 'IP-CIDR6') && (IPV4_CIDR.test(matchVal) || IPV6_CIDR.test(matchVal))) {
      addMatch(actionPair, 'ip_cidr', matchVal)
    } else if (kind === 'SRC-IP-CIDR' && (IPV4_CIDR.test(matchVal) || IPV6_CIDR.test(matchVal))) {
      addMatch(actionPair, 'source_ip_cidr', matchVal)
    } else if (kind==='GEOIP' && matchVal.toUpperCase()==='CN' && capabilities.geoipCN===true &&
      parts.length===3 && !sourceMatch) {
      addMatch(actionPair,'rule_set',CN_RULE_SET)
    } else if (kind === 'GEOSITE' && matchVal.toUpperCase() === 'CN') {
      addMatch(actionPair, 'domain_suffix', '.cn')
      addMatch(actionPair, 'domain_suffix', '.xn--fiqs8s')
    } else { skippedRules++ }
  }

  const routeRules = buckets.map(({ actionPair, fields }) => (
    actionPair[0] === 'reject'
      ? { ...fields, action: 'reject' }
      : { ...fields, action: 'route', outbound: actionPair[1] }
  ))
  if (finalAction[0] === 'reject') {
    routeRules.push({ network: ['tcp', 'udp'], action: 'reject' })
  }

  const dnsRule = {}
  for (const key of ['domain', 'domain_suffix', 'domain_keyword']) {
    if (directDomains[key].length) { dnsRule[key] = directDomains[key] }
  }

  return {
    nodeMap,
    groupOutbounds,
    outbounds,
    routeRules,
    dnsDirectRules: Object.keys(dnsRule).length ? [{ ...dnsRule, action: 'route', server: 'local-dns' }] : [],
    finalOutbound: finalAction[0] === 'route' ? finalAction[1] : DIRECT_TAG,
    skippedNodes, skippedRules
  }
}
