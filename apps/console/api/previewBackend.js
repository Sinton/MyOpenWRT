import { Change, FORMAT, Operation, Trial } from '../domain/network/configuration.js'
import { DnsAction } from '../domain/network/operations.js'
import { LeaseAction } from '../domain/network/management.js'
import { importProfile, makeProfile, Source } from '../domain/proxy/profiles.js'
import { compileSingBoxProfile } from '../domain/proxy/singbox.js'
import { Protocol } from '../domain/dashboard.js'
import { WanAction } from '../domain/network/wan.js'

const HTTP_OK = 200
const HTTP_BAD_REQUEST = 400
const HTTP_NOT_FOUND = 404
const HTTP_CONFLICT = 409

const SAMPLE_STEP_MS = 4000
const HOUR_STEP_MS = 60_000
const DAY_STEP_MS = 900_000
const RECENT_POINTS = 76
const HOUR_POINTS = 61
const DAY_POINTS = 97
const INITIAL_UPTIME_SEC = 290658
const WAN_TRIAL_TIMEOUT_SEC = 90
const LAN_TRIAL_TIMEOUT_SEC = 120
const TOTAL_MEMORY_BYTES = 124_977_152
const AVAIL_MEMORY_BYTES = 68_157_440
const GIB = 1024 ** 3
const MIB = 1024 ** 2

const SHOWCASE_YAML = `
mixed-port: 7890
mode: rule
dns:
  enable: true
  enhanced-mode: fake-ip
proxies:
  - name: "香港 BGP · 01"
    type: vless
    server: hk01.edge.invalid
    port: 443
    uuid: "11111111-2222-4333-8444-555555555501"
    tls: true
    servername: hk01.edge.invalid
  - name: "新加坡 CN2 · 02"
    type: trojan
    server: sg02.edge.invalid
    port: 443
    password: "showcase-placeholder"
    sni: sg02.edge.invalid
  - name: "东京 IEPL · 01"
    type: anytls
    server: jp01.edge.invalid
    port: 443
    password: "showcase-placeholder"
  - name: "法兰克福直连 · 01"
    type: ss
    server: de01.edge.invalid
    port: 8388
    cipher: aes-256-gcm
    password: "showcase-placeholder"
proxy-groups:
  - name: "节点选择"
    type: select
    proxies: ["自动优选", "香港 BGP · 01", "新加坡 CN2 · 02", "东京 IEPL · 01", "法兰克福直连 · 01", "DIRECT"]
  - name: "自动优选"
    type: url-test
    proxies: ["香港 BGP · 01", "新加坡 CN2 · 02", "东京 IEPL · 01"]
    interval: 300
rules:
  - "DOMAIN-SUFFIX,s3.example.com,DIRECT"
  - "DOMAIN-SUFFIX,cn,DIRECT"
  - "GEOIP,CN,DIRECT"
  - "MATCH,节点选择"
`

const DOWN_WAVE = [
  18.4, 24.2, 21.6, 32.8, 45.0, 38.6, 52.4, 64.8, 58.2, 41.5,
  29.4, 34.0, 48.6, 76.2, 92.4, 84.0, 61.2, 44.8, 36.5, 28.9
]
const UP_WAVE = [
  3.2, 4.1, 3.8, 5.6, 7.4, 6.2, 8.9, 11.2, 9.6, 6.8,
  4.9, 5.4, 7.8, 12.6, 15.4, 13.8, 9.4, 7.1, 5.8, 4.5
]

let sandbox = null

function jsonResponse(body, status = HTTP_OK) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  })
}

function mbpsToBps(mbps) {
  return Math.round(mbps * 1_000_000)
}

function buildSeries(nowMs, count, stepMs, wanConnected, scaleFactor = 1) {
  const rows = []
  for (let idx = 0; idx < count; idx += 1) {
    const stamp = nowMs - (count - 1 - idx) * stepMs
    const waveIdx = (Math.floor(stamp / stepMs) + idx) % DOWN_WAVE.length
    const wanDown = wanConnected ? mbpsToBps(DOWN_WAVE[waveIdx] * scaleFactor) : 0
    const wanUp = wanConnected ? mbpsToBps(UP_WAVE[waveIdx] * scaleFactor) : 0
    const lanDown = mbpsToBps(DOWN_WAVE[(waveIdx + 3) % DOWN_WAVE.length] * scaleFactor * 1.08)
    const lanUp = mbpsToBps(UP_WAVE[(waveIdx + 3) % UP_WAVE.length] * scaleFactor * 1.05)
    rows.push({
      time: new Date(stamp).toISOString(),
      ports: {
        WAN: [wanDown, wanUp],
        LAN1: [lanDown, lanUp],
        LAN2: [0, 0]
      }
    })
  }
  return rows
}

function buildInitialForwards() {
  return [
    { name: 'MinIO-9000', proto: 'tcp udp', external: '9000', address: '192.168.88.100', internal: '9000', enabled: true },
    { name: 'MinIO-9001', proto: 'tcp udp', external: '9001', address: '192.168.88.100', internal: '9001', enabled: true },
    { name: 'WebDAV', proto: 'tcp udp', external: '5005', address: '192.168.88.100', internal: '5005', enabled: true },
    { name: 'Yan-NAS', proto: 'tcp udp', external: '5667', address: '192.168.88.100', internal: '5667', enabled: true },
    { name: 'RustDesk-21115', proto: 'tcp', external: '21115', address: '192.168.88.100', internal: '21115', enabled: true },
    { name: 'RustDesk-21116', proto: 'tcp udp', external: '21116', address: '192.168.88.100', internal: '21116', enabled: true },
    { name: 'RustDesk-21117', proto: 'tcp', external: '21117', address: '192.168.88.100', internal: '21117', enabled: true },
    { name: 'HTTPS-Gateway', proto: 'tcp', external: '8443', address: '192.168.88.200', internal: '443', enabled: false }
  ]
}

function buildShowcaseSubscriptions(nowMs) {
  const parsed = importProfile(SHOWCASE_YAML)
  const compiled = compileSingBoxProfile(SHOWCASE_YAML, { geoipCN: true })
  const id = 'a1000000-b200-4c00-8d00-e50000000001'
  const profile = makeProfile(id, '全球边缘网络', {
    ...parsed,
    source: Source.FILE,
    usage: {
      upload: Math.round(6.4 * GIB),
      download: Math.round(36.1 * GIB),
      total: 200 * GIB,
      expire: Math.floor(nowMs / 1000) + 180 * 86400
    }
  }, nowMs - 3600_000)
  profile.nodes = profile.nodes.map(node => ({ ...node, supported: true }))
  return {
    id,
    profile,
    compiled,
    delays: {
      'local-0': 36,
      'local-1': 54,
      'local-2': 62,
      'local-3': 158
    }
  }
}

function createSandbox() {
  const bootAt = Date.now()
  const seed = buildShowcaseSubscriptions(bootAt)
  let revCounter = 1
  let hostCounter = 2
  let domainCounter = 3
  let speedJob = null

  const state = {
    bootAt,
    speedBurst: null,
    revision: 'preview-v1',
    wan: {
      protocol: Protocol.PPP,
      up: true,
      username: 'fiber_home@telecom',
      hasPassword: true,
      mtu: '1492',
      dns: '',
      service: '',
      keepalive: '5 20',
      reconnect: true,
      peerDns: true,
      ipv6: true,
      address: '192.0.2.18',
      prefix: '24',
      gateway: '192.0.2.1',
      connectedSince: bootAt - INITIAL_UPTIME_SEC * 1000,
      trial: null,
      backup: null
    },
    lanTrial: null,
    lanBackup: null,
    snapshot: {
      format: FORMAT,
      lan: '192.168.88.1',
      pool: { start: '100', limit: '101', leasetime: '12h' },
      hosts: [
        { ip: '192.168.88.100', mac: '58:ea:1f:15:cf:27', name: 'MiWiFi-RN04' }
      ],
      forwards: buildInitialForwards()
    },
    hostIds: ['host1'],
    domains: [
      { id: 'dom1', name: 's3.example.com', ip: '192.168.31.200', simple: true },
      { id: 'dom2', name: 'nas.lan', ip: '192.168.88.200', simple: true }
    ],
    resolver: { cache: '1000', servers: [], writable: true, flush: true },
    radios: [
      {
        id: 'radio0',
        band: '2g',
        channel: '6',
        up: true,
        writable: true,
        mac: '58:EA:1F:4A:88:03',
        profile: { enabled: true, ssid: 'MyOpenWRT-2.4G', encryption: 'psk2', hasKey: true },
        accessPoints: [{ ssid: 'MyOpenWRT-2.4G', encryption: 'psk2', bssid: '58:EA:1F:4A:88:03' }]
      },
      {
        id: 'radio1',
        band: '5g',
        channel: '149',
        up: true,
        writable: true,
        mac: '58:EA:1F:4A:88:04',
        profile: { enabled: true, ssid: 'MyOpenWRT-5G', encryption: 'sae-mixed', hasKey: true },
        accessPoints: [{ ssid: 'MyOpenWRT-5G', encryption: 'sae-mixed', bssid: '58:EA:1F:4A:88:04' }]
      }
    ],
    services: [
      { name: 'dnsmasq', writable: true, running: true, pids: [1842], enabled: true },
      { name: 'odhcpd', writable: true, running: true, pids: [1610], enabled: true },
      { name: 'firewall', writable: false, running: true, pids: [], enabled: true },
      { name: 'uhttpd', writable: false, running: true, pids: [2048], enabled: true },
      { name: 'dropbear', writable: false, running: true, pids: [1520], enabled: true },
      { name: 'myopenwrt', writable: false, running: true, pids: [2190], enabled: true },
      { name: 'network', writable: false, running: true, pids: [1294], enabled: true }
    ],
    subscriptions: {
      revision: 1,
      profiles: [seed.profile],
      currentId: seed.id,
      addresses: {},
      compiled: { [seed.id]: seed.compiled }
    },
    proxy: {
      available: true,
      nodeSpeed: true,
      geoipCN: true,
      probing: false,
      probeMemoryKiB: null,
      probeBatch: 8,
      running: true,
      tproxy: true,
      profileId: seed.id,
      selectedNodeId: seed.profile.selected,
      selectedNodeName: seed.profile.nodes[0].name,
      mixedPort: 17890,
      tproxyPort: 7893,
      skippedNodes: 0,
      delays: { [seed.id]: { ...seed.delays } },
      error: null
    },
    nextRev() {
      revCounter += 1
      state.revision = `preview-v${revCounter}`
      return state.revision
    },
    nextHostId() {
      const id = `host${hostCounter}`
      hostCounter += 1
      return id
    },
    nextDomainId() {
      const id = `dom${domainCounter}`
      domainCounter += 1
      return id
    },
    getSpeedJob() {
      return speedJob
    },
    setSpeedJob(job) {
      speedJob = job
    }
  }
  return state
}

function getSandbox() {
  if (!sandbox) {
    sandbox = createSandbox()
  }
  return sandbox
}

export function setPreviewWanSpeedBurst( burst ) {
  if (import.meta.env?.MODE !== 'preview') {
    return
  }
  getSandbox().speedBurst = burst
}

function syncTrials(st, nowMs) {
  if (st.wan.trial && nowMs >= st.wan.trial.expiresAt) {
    Object.assign(st.wan, st.wan.backup)
    st.wan.trial = null
    st.wan.backup = null
    st.nextRev()
  }
  if (st.lanTrial && nowMs >= st.lanTrial.expiresAt) {
    st.snapshot.lan = st.lanBackup
    st.lanTrial = null
    st.lanBackup = null
    st.nextRev()
  }
}

function buildProxyStatus(st) {
  const activeId = st.subscriptions.currentId ?? st.proxy.profileId
  return {
    available: st.proxy.available,
    nodeSpeed: st.proxy.nodeSpeed,
    geoipCN: st.proxy.geoipCN,
    probing: st.proxy.probing,
    probeMemoryKiB: st.proxy.probeMemoryKiB,
    probeBatch: st.proxy.probeBatch,
    delayProfileId: activeId,
    running: st.proxy.running,
    tproxy: st.proxy.running && st.proxy.tproxy,
    profileId: st.proxy.running ? st.proxy.profileId : null,
    selectedNodeId: st.proxy.running ? st.proxy.selectedNodeId : null,
    selectedNodeName: st.proxy.running ? st.proxy.selectedNodeName : null,
    mixedPort: st.proxy.running ? st.proxy.mixedPort : null,
    tproxyPort: st.proxy.running ? st.proxy.tproxyPort : null,
    skippedNodes: 0,
    delays: (activeId && st.proxy.delays[activeId]) ? { ...st.proxy.delays[activeId] } : {},
    error: st.proxy.error
  }
}

function buildStatusPayload(st, nowMs) {
  syncTrials(st, nowMs)
  const elapsedSec = INITIAL_UPTIME_SEC + Math.floor((nowMs - st.bootAt) / 1000)
  const history = buildSeries(nowMs, RECENT_POINTS, SAMPLE_STEP_MS, st.wan.up, 1)
  if (st.speedBurst && st.wan.up) {
    const latest = history.at(-1)
    latest.ports.WAN = [
      mbpsToBps(st.speedBurst.downMbps),
      mbpsToBps(st.speedBurst.upMbps)
    ]
  }
  const latestPorts = history.at(-1).ports
  const cpuCycle = [13.8, 15.2, 17.6, 14.4, 16.1, 12.9]
  const cpu = st.speedBurst ? 42.6 : cpuCycle[Math.floor(nowMs / SAMPLE_STEP_MS) % cpuCycle.length]
  const lanTrial = st.lanTrial
    ? {
        id: st.lanTrial.id,
        previous: st.lanTrial.previous,
        address: st.lanTrial.address,
        timeout: LAN_TRIAL_TIMEOUT_SEC,
        remaining: Math.max(0, Math.ceil((st.lanTrial.expiresAt - nowMs) / 1000))
      }
    : null

  return {
    version: '25.12.7',
    captured: new Date(nowMs).toISOString(),
    uptime: elapsedSec,
    load: st.speedBurst ? 0.64 : 0.18,
    memoryAvailable: AVAIL_MEMORY_BYTES,
    memoryTotal: TOTAL_MEMORY_BYTES,
    cpu,
    protocol: String(st.wan.protocol).toUpperCase(),
    wanUp: st.wan.up,
    downstream: 'be3600-pro',
    system: {
      hostname: 'MyOpenWRT',
      model: 'Xiaomi Mi Router 4A Gigabit Edition',
      processor: 'MediaTek MT7621 ver:1 eco:3',
      target: 'ramips/mt7621',
      revision: 'r28959-29397011cc',
      kernel: '6.12.122',
      rootfs: 'squashfs'
    },
    macs: {
      lan: '58:EA:1F:4A:88:01',
      wan: '58:EA:1F:4A:88:02',
      ports: {
        WAN: '58:EA:1F:4A:88:02',
        LAN1: '58:EA:1F:4A:88:01',
        LAN2: '58:EA:1F:4A:88:01'
      }
    },
    ports: [
      {
        name: 'WAN',
        role: 'wan',
        speed: st.wan.up ? 1000 : 0,
        duplex: st.wan.up ? 'full' : 'none',
        up: 1,
        down: st.wan.up ? 0 : 1,
        rxErrors: 0,
        txErrors: 0,
        rx: 28_450_912_000 + Math.floor((nowMs - st.bootAt) * 1800),
        tx: 4_120_640_000 + Math.floor((nowMs - st.bootAt) * 320),
        receive: latestPorts.WAN[0],
        transmit: latestPorts.WAN[1],
        mac: '58:EA:1F:4A:88:02'
      },
      {
        name: 'LAN1',
        role: 'lan',
        speed: 1000,
        duplex: 'full',
        up: 2,
        down: 1,
        rxErrors: 0,
        txErrors: 0,
        rx: 4_390_120_000 + Math.floor((nowMs - st.bootAt) * 340),
        tx: 29_180_440_000 + Math.floor((nowMs - st.bootAt) * 1840),
        receive: latestPorts.LAN1[0],
        transmit: latestPorts.LAN1[1],
        mac: '58:EA:1F:4A:88:01'
      },
      {
        name: 'LAN2',
        role: 'lan',
        speed: 0,
        duplex: 'none',
        up: 1,
        down: 1,
        rxErrors: 0,
        txErrors: 0,
        rx: 18_432_000,
        tx: 6_144_000,
        receive: null,
        transmit: null,
        mac: '58:EA:1F:4A:88:01'
      }
    ],
    events: [
      { port: 'LAN1', elapsed: elapsedSec - 240, connected: true },
      { port: 'LAN2', elapsed: elapsedSec - 4800, connected: false },
      { port: 'LAN2', elapsed: elapsedSec - 7200, connected: true }
    ],
    history,
    older: {
      3600: buildSeries(nowMs, HOUR_POINTS, HOUR_STEP_MS, st.wan.up, 1.35),
      86400: buildSeries(nowMs, DAY_POINTS, DAY_STEP_MS, st.wan.up, 1.85)
    },
    proxy: buildProxyStatus(st),
    lanTrial
  }
}

export function getInitialPreviewSample() {
  if (import.meta.env?.MODE !== 'preview') {
    return null
  }
  return buildStatusPayload(getSandbox(), Date.now())
}

function buildUsagePayload(nowMs) {
  const dayNames = []
  for (let offset = 0; offset < 7; offset += 1) {
    const d = new Date(nowMs - offset * 86_400_000)
    dayNames.push(d.toISOString().slice(0, 10))
  }
  const wanShapes = [
    [18.26, 2.54],
    [29.70, 3.19],
    [17.13, 1.83],
    [22.45, 2.91],
    [14.80, 1.62],
    [31.12, 4.05],
    [19.64, 2.18]
  ]
  const days = []
  for (let idx = 0; idx < dayNames.length; idx += 1) {
    const [downGiB, upGiB] = wanShapes[idx]
    const rx = Math.round(downGiB * GIB)
    const tx = Math.round(upGiB * GIB)
    days.push(
      { day: dayNames[idx], port: 'WAN', receive: rx, transmit: tx, seconds: idx === 0 ? 52400 : 86400 },
      { day: dayNames[idx], port: 'LAN1', receive: tx + 128 * MIB, transmit: rx + 256 * MIB, seconds: idx === 0 ? 52400 : 86400 }
    )
  }
  return { today: dayNames[0], days }
}

function buildLogsPayload(st, source, nowMs) {
  if (source === 'kernel') {
    return {
      source: 'kernel',
      captured: new Date(nowMs).toISOString(),
      entries: [
        { id: 1, elapsed: 1.84, msg: 'mt7530-mdio 1e110000.mdio-bus:1f: configuring for fixed/rgmii link mode' },
        { id: 2, elapsed: 8.42, msg: 'mt7530-mdio 1e110000.mdio-bus:1f wan: Link is Up - 1Gbps/Full - flow control rx/tx' },
        { id: 3, elapsed: 11.20, msg: 'mt7530-mdio 1e110000.mdio-bus:1f lan1: Link is Up - 1Gbps/Full - flow control rx/tx' },
        { id: 4, elapsed: 64.15, msg: 'mt7530-mdio 1e110000.mdio-bus:1f lan2: Link is Up - 1Gbps/Full' },
        { id: 5, elapsed: 92.80, msg: 'mt7530-mdio 1e110000.mdio-bus:1f lan2: Link is Down' },
        { id: 6, elapsed: 108.50, msg: 'nft_tproxy: MyOpenWRT transparent proxy table loaded on br-lan' }
      ]
    }
  }
  return {
    source: 'syslog',
    captured: new Date(nowMs).toISOString(),
    entries: [
      { id: 101, time: nowMs - 420_000, priority: 30, kernel: false, msg: 'dnsmasq[1842]: started, version 2.90 cachesize 1000' },
      { id: 102, time: nowMs - 360_000, priority: 30, kernel: false, msg: 'pppd[1728]: CHAP authentication succeeded: Welcome' },
      { id: 103, time: nowMs - 359_000, priority: 30, kernel: false, msg: "netifd: Interface 'wan' is now up" },
      { id: 104, time: nowMs - 300_000, priority: 30, kernel: false, msg: 'dnsmasq-dhcp[1842]: DHCPACK(br-lan) 192.168.88.100 58:ea:1f:15:cf:27 MiWiFi-RN04' },
      { id: 105, time: nowMs - 210_000, priority: 28, kernel: false, msg: 'odhcpd[1610]: No default route present, overriding ra_lifetime!' },
      {
        id: 106,
        time: nowMs - 140_000,
        priority: 30,
        kernel: false,
        msg: `sing-box[2310]: \u001b[36mINFO\u001b[0m[0000] inbound/tproxy[tproxy-in]: tcp server started at 127.0.0.1:7893 (${st.proxy.running ? 'active' : 'standby'})`
      },
      {
        id: 107,
        time: nowMs - 95_000,
        priority: 30,
        kernel: false,
        msg: 'sing-box[2310]: \u001b[32mINFO\u001b[0m[0001] dns: local-dns rule loaded for 2 custom domains'
      },
      { id: 108, time: nowMs - 32_000, priority: 86, kernel: false, msg: 'dropbear[2488]: Password auth succeeded for root from 192.168.88.100' }
    ]
  }
}

function buildSettingsView(st, nowMs) {
  syncTrials(st, nowMs)
  return {
    supported: true,
    revision: st.revision,
    zones: true,
    ruleIds: st.snapshot.forwards.map((_, idx) => `fwd${idx + 1}`),
    timeout: LAN_TRIAL_TIMEOUT_SEC,
    limit: 64,
    pending: Boolean(st.lanTrial),
    snapshot: structuredClone(st.snapshot)
  }
}

function buildNetworkView(st, nowMs) {
  const prefix = st.snapshot.lan.split('.').slice(0, 3).join('.') + '.'
  const hosts = st.snapshot.hosts.map((host, idx) => ({
    id: st.hostIds[idx] ?? `host${idx + 1}`,
    name: host.name,
    mac: host.mac,
    ip: host.ip,
    simple: true
  }))
  return {
    lan: {
      device: 'br-lan',
      address: st.snapshot.lan,
      prefix: 24,
      single: true,
      ipv6: ['fd4a:8801::1/60'],
      delegated: ['240e:3b0:2840:1200::/60']
    },
    writable: true,
    revision: st.revision,
    settings: buildSettingsView(st, nowMs),
    pool: {
      start: st.snapshot.pool.start,
      limit: st.snapshot.pool.limit,
      leasetime: st.snapshot.pool.leasetime,
      enabled: true,
      v6: 'server',
      ra: 'server'
    },
    hosts,
    domains: structuredClone(st.domains),
    domainsWritable: true,
    leases: [
      { ip: `${prefix}100`, mac: '58:ea:1f:15:cf:27', name: 'MiWiFi-RN04', remaining: 38400 },
      { ip: `${prefix}106`, mac: 'a4:83:e7:2b:91:14', name: 'Studio-Workstation', remaining: 41200 },
      { ip: `${prefix}200`, mac: '00:11:32:9c:44:20', name: 'Yan-NAS', remaining: 35600 }
    ],
    neighbors: [
      { ip: `${prefix}100`, mac: '58:ea:1f:15:cf:27', reachable: true },
      { ip: `${prefix}106`, mac: 'a4:83:e7:2b:91:14', reachable: true },
      { ip: `${prefix}200`, mac: '00:11:32:9c:44:20', reachable: true },
      { ip: `${prefix}118`, mac: 'd4:90:9c:6e:10:55', reachable: false }
    ],
    resolver: structuredClone(st.resolver),
    macs: {
      lan: '58:EA:1F:4A:88:01',
      wan: '58:EA:1F:4A:88:02',
      ports: { WAN: '58:EA:1F:4A:88:02', LAN1: '58:EA:1F:4A:88:01', LAN2: '58:EA:1F:4A:88:01' }
    },
    radios: structuredClone(st.radios),
    adminPasswordSet: true,
    dns: st.resolver.servers.length ? [...st.resolver.servers] : ['223.5.5.5', '119.29.29.29'],
    offload: { software: true, hardware: true }
  }
}

function computeSnapshotChange(st, payload) {
  const target = structuredClone(st.snapshot)
  const ruleIds = target.forwards.map((_, idx) => `fwd${idx + 1}`)
  if (payload.kind === Operation.LAN) {
    const oldPrefix = target.lan.split('.').slice(0, 3).join('.') + '.'
    const newPrefix = payload.address.split('.').slice(0, 3).join('.') + '.'
    target.lan = payload.address
    if (oldPrefix !== newPrefix) {
      target.hosts = target.hosts.map(item => ({
        ...item,
        ip: item.ip.startsWith(oldPrefix) ? newPrefix + item.ip.slice(oldPrefix.length) : item.ip
      }))
      target.forwards = target.forwards.map(item => ({
        ...item,
        address: item.address.startsWith(oldPrefix) ? newPrefix + item.address.slice(oldPrefix.length) : item.address
      }))
    }
  } else if (payload.kind === Operation.FORWARD) {
    const index = ruleIds.indexOf(payload.id)
    if (payload.action === Change.ADD) {
      target.forwards.push({ ...payload.rule })
    } else if (payload.action === Change.EDIT && index >= 0) {
      target.forwards[index] = { ...payload.rule }
    } else if (payload.action === Change.REMOVE && index >= 0) {
      target.forwards.splice(index, 1)
    }
  } else if (payload.kind === Operation.FORWARDS) {
    target.forwards = payload.forwards.map(rule => ({ ...rule }))
  } else if (payload.kind === Operation.RESTORE) {
    Object.assign(target, structuredClone(payload.snapshot))
  }
  return target
}

function handleWanRoute(st, subRoute, method, payload, nowMs) {
  syncTrials(st, nowMs)
  if (method === 'GET' && subRoute === 'status') {
    const pending = st.wan.trial
      ? {
          id: st.wan.trial.id,
          protocol: st.wan.protocol,
          owned: true,
          ready: st.wan.up,
          remaining: Math.max(0, Math.ceil((st.wan.trial.expiresAt - nowMs) / 1000))
        }
      : null
    return jsonResponse({
      protocol: st.wan.protocol,
      revision: st.revision,
      writable: true,
      up: st.wan.up,
      connecting: false,
      ipv4: st.wan.up ? [st.wan.protocol === Protocol.STATIC ? st.wan.address : '100.64.18.92'] : [],
      ipv6: st.wan.up && st.wan.ipv6 ? ['240e:3b0:2840:1200::1/64'] : [],
      gateway: st.wan.up ? (st.wan.protocol === Protocol.STATIC ? st.wan.gateway : '100.64.0.1') : '',
      dns: st.wan.dns ? st.wan.dns.split(/\s+/).filter(Boolean) : ['223.5.5.5', '119.29.29.29'],
      uptime: st.wan.up ? Math.max(1, Math.floor((nowMs - st.wan.connectedSince) / 1000)) : 0,
      timeout: WAN_TRIAL_TIMEOUT_SEC,
      pending
    })
  }
  if (method === 'GET' && subRoute === WanAction.APPLY) {
    return jsonResponse({
      protocol: st.wan.protocol,
      revision: st.revision,
      username: st.wan.username,
      hasPassword: st.wan.hasPassword,
      mtu: st.wan.mtu,
      dns: st.wan.dns,
      service: st.wan.service,
      keepalive: st.wan.keepalive,
      reconnect: st.wan.reconnect,
      peerDns: st.wan.peerDns,
      ipv6: st.wan.ipv6,
      address: st.wan.address,
      prefix: st.wan.prefix,
      gateway: st.wan.gateway
    })
  }
  if (subRoute === WanAction.APPLY && payload?.config) {
    const { backup: _b, trial: _t, ...snapshotWan } = st.wan
    st.wan.backup = structuredClone(snapshotWan)
    Object.assign(st.wan, payload.config)
    if (payload.config.password) {
      st.wan.hasPassword = true
    }
    st.wan.up = true
    st.wan.connectedSince = nowMs
    st.wan.trial = {
      id: payload.requestId || 'wan-preview-trial',
      expiresAt: nowMs + WAN_TRIAL_TIMEOUT_SEC * 1000
    }
    st.nextRev()
    return jsonResponse({ ok: true })
  }
  if (subRoute === WanAction.CONFIRM) {
    st.wan.trial = null
    st.wan.backup = null
    st.nextRev()
    return jsonResponse({ ok: true })
  }
  if (subRoute === WanAction.ROLLBACK) {
    if (st.wan.backup) {
      Object.assign(st.wan, st.wan.backup)
    }
    st.wan.trial = null
    st.wan.backup = null
    st.nextRev()
    return jsonResponse({ ok: true })
  }
  if (subRoute === WanAction.DISCONNECT) {
    st.wan.up = false
    return jsonResponse({ ok: true })
  }
  if (subRoute === WanAction.CONNECT || subRoute === WanAction.RECONNECT) {
    st.wan.up = true
    st.wan.connectedSince = nowMs
    return jsonResponse({ ok: true })
  }
  return jsonResponse({ error: 'wan_unavailable' }, HTTP_BAD_REQUEST)
}

function handleAdminRoute(st, subRoute, method, payload, nowMs) {
  syncTrials(st, nowMs)
  if (method === 'GET') {
    if (subRoute === 'network') {
      return jsonResponse(buildNetworkView(st, nowMs))
    }
    if (subRoute === 'settings') {
      return jsonResponse(buildSettingsView(st, nowMs))
    }
    if (subRoute === 'system') {
      return jsonResponse({
        username: 'root',
        writable: true,
        setup: false,
        rootfs: 'squashfs',
        hostname: 'MyOpenWRT',
        macs: { lan: '58:EA:1F:4A:88:01', wan: '58:EA:1F:4A:88:02' },
        runtime: {
          uptime: INITIAL_UPTIME_SEC + Math.floor((nowMs - st.bootAt) / 1000),
          kernel: '6.12.122',
          release: 'OpenWrt 25.12.7 r28959-29397011cc',
          platform: 'ramips/mt7621',
          available: AVAIL_MEMORY_BYTES,
          total: TOTAL_MEMORY_BYTES
        },
        mounts: [
          { mount: '/', device: '/dev/root', size: 13_893_632, avail: 13_893_632 },
          { mount: '/overlay', device: '/dev/mtdblock6', size: 1_572_864, avail: 1_351_680 },
          { mount: '/tmp', device: 'tmpfs', size: 62_488_576, avail: 60_817_408 }
        ],
        services: structuredClone(st.services)
      })
    }
    if (subRoute === 'routes') {
      return jsonResponse({
        ipv4: {
          success: true,
          text: `default via 100.64.0.1 dev pppoe-wan proto static\n100.64.0.1 dev pppoe-wan proto kernel scope link src 100.64.18.92\n${st.snapshot.lan.split('.').slice(0, 3).join('.')}.0/24 dev br-lan proto kernel scope link src ${st.snapshot.lan}`
        },
        ipv6: {
          success: true,
          text: '240e:3b0:2840:1200::/60 dev br-lan proto static metric 1024\nfe80::/64 dev br-lan proto kernel metric 256\ndefault via fe80::1 dev pppoe-wan proto ra metric 512'
        },
        probeHost: 'openwrt.org',
        connections: '142',
        maximum: '16384'
      })
    }
  }

  if (subRoute === 'preview') {
    return jsonResponse({ ok: true, snapshot: computeSnapshotChange(st, payload) })
  }
  if (subRoute === 'apply') {
    const previousLan = st.snapshot.lan
    const updated = computeSnapshotChange(st, payload)
    st.snapshot = updated
    if (payload.kind === Operation.RESTORE) {
      st.hostIds = updated.hosts.map(() => st.nextHostId())
    }
    st.nextRev()
    if (payload.kind === Operation.LAN && updated.lan !== previousLan) {
      st.lanBackup = previousLan
      st.lanTrial = {
        id: payload.requestId || 'lan-preview-trial',
        previous: previousLan,
        address: updated.lan,
        expiresAt: nowMs + LAN_TRIAL_TIMEOUT_SEC * 1000
      }
      return jsonResponse({
        ok: true,
        trial: {
          id: st.lanTrial.id,
          previous: previousLan,
          address: updated.lan,
          remaining: LAN_TRIAL_TIMEOUT_SEC,
          timeout: LAN_TRIAL_TIMEOUT_SEC
        }
      })
    }
    return jsonResponse({ ok: true })
  }
  if (subRoute === 'trial') {
    if (payload.action === Trial.UNDO && st.lanBackup) {
      st.snapshot.lan = st.lanBackup
    }
    st.lanTrial = null
    st.lanBackup = null
    st.nextRev()
    return jsonResponse({ ok: true })
  }
  if (subRoute === 'dhcp') {
    if (payload.action === LeaseAction.POOL) {
      st.snapshot.pool = {
        start: payload.start,
        limit: payload.limit,
        leasetime: payload.leasetime
      }
    } else if (payload.action === LeaseAction.ADD) {
      st.snapshot.hosts.push({ name: payload.name || '', ip: payload.ip, mac: payload.mac })
      st.hostIds.push(st.nextHostId())
    } else if (payload.action === LeaseAction.EDIT) {
      const idx = st.hostIds.indexOf(payload.id)
      if (idx >= 0) {
        st.snapshot.hosts[idx] = { name: payload.name || '', ip: payload.ip, mac: payload.mac }
      }
    } else if (payload.action === LeaseAction.REMOVE) {
      const idx = st.hostIds.indexOf(payload.id)
      if (idx >= 0) {
        st.snapshot.hosts.splice(idx, 1)
        st.hostIds.splice(idx, 1)
      }
    }
    st.nextRev()
    return jsonResponse({ ok: true })
  }
  if (subRoute === 'dns') {
    if (payload.action === DnsAction.SAVE) {
      st.resolver.cache = payload.cache
      st.resolver.servers = [...(payload.servers ?? [])]
      st.nextRev()
    } else if (payload.action === DnsAction.FLUSH) {
      return jsonResponse({ ok: true })
    } else if (payload.action === DnsAction.DOMAIN_ADD) {
      st.domains.push({
        id: st.nextDomainId(),
        name: payload.name,
        ip: payload.ip,
        simple: true
      })
      st.nextRev()
    } else if (payload.action === DnsAction.DOMAIN_EDIT) {
      const target = st.domains.find(item => item.id === payload.id)
      if (target) {
        target.name = payload.name
        target.ip = payload.ip
      }
      st.nextRev()
    } else if (payload.action === DnsAction.DOMAIN_REMOVE) {
      st.domains = st.domains.filter(item => item.id !== payload.id)
      st.nextRev()
    }
    return jsonResponse({ ok: true })
  }
  if (subRoute === 'wireless') {
    const radio = st.radios.find(item => item.id === payload.id)
    if (radio) {
      radio.profile.enabled = Boolean(payload.enabled)
      radio.up = Boolean(payload.enabled)
      if (payload.enabled) {
        radio.profile.ssid = payload.ssid
        radio.profile.hasKey = true
        if (radio.profile.encryption === 'none') {
          radio.profile.encryption = 'psk2'
        }
        radio.accessPoints = [{ ssid: payload.ssid, encryption: radio.profile.encryption, bssid: radio.mac }]
      } else {
        radio.accessPoints = []
      }
      st.nextRev()
    }
    return jsonResponse({ ok: true })
  }
  if (subRoute === 'service') {
    const svc = st.services.find(item => item.name === payload.name)
    if (svc) {
      svc.running = true
    }
    return jsonResponse({ ok: true })
  }
  if (subRoute === 'password') {
    return jsonResponse({ ok: true })
  }
  if (subRoute === 'diagnose') {
    if (payload.tool === 'internet') {
      return jsonResponse({
        ok: true,
        success: st.wan.up,
        checks: { route: st.wan.up, dns: st.wan.up, https: st.wan.up }
      })
    }
    const target = payload.target || 'openwrt.org'
    if (payload.tool === 'ping') {
      return jsonResponse({
        ok: true,
        success: st.wan.up,
        text: st.wan.up
          ? `PING ${target} (104.16.24.34): 56 data bytes\n64 bytes from 104.16.24.34: seq=0 ttl=57 time=14.2 ms\n64 bytes from 104.16.24.34: seq=1 ttl=57 time=13.8 ms\n64 bytes from 104.16.24.34: seq=2 ttl=57 time=14.0 ms\n\n--- ${target} ping statistics ---\n3 packets transmitted, 3 packets received, 0% packet loss\nround-trip min/avg/max = 13.8/14.0/14.2 ms`
          : `ping: sendto: Network unreachable`
      })
    }
    if (payload.tool === 'dns') {
      const localMatch = st.domains.find(item => item.name.toLowerCase() === target.toLowerCase())
      const answerIp = localMatch ? localMatch.ip : '104.16.24.34'
      return jsonResponse({
        ok: true,
        success: Boolean(localMatch || st.wan.up),
        text: `Server:\t\t127.0.0.1\nAddress:\t127.0.0.1:53\n\nNon-authoritative answer:\nName:\t${target}\nAddress: ${answerIp}`
      })
    }
    return jsonResponse({
      ok: true,
      success: st.wan.up,
      text: st.wan.up
        ? `traceroute to ${target} (104.16.24.34), 10 hops max, 46 byte packets\n 1  100.64.0.1  2.142 ms\n 2  61.152.84.1  4.815 ms\n 3  202.97.50.114  11.320 ms\n 4  104.16.24.34  14.086 ms`
        : 'traceroute: Network unreachable'
    })
  }
  return jsonResponse({ error: 'unavailable' }, HTTP_NOT_FOUND)
}

function handleProxyRoute(st, payload, nowMs) {
  const action = payload?.action
  if (action === 'stop') {
    st.proxy.running = false
    st.proxy.tproxy = false
    st.proxy.error = null
    return jsonResponse(buildProxyStatus(st))
  }
  if (action === 'release') {
    st.proxy.probing = false
    st.proxy.probeMemoryKiB = null
    return jsonResponse(buildProxyStatus(st))
  }
  if (action === 'start') {
    const pid = payload.profileId ?? st.subscriptions.currentId
    const prof = st.subscriptions.profiles.find(item => item.id === pid)
    if (!prof || !prof.nodes.length) {
      return jsonResponse({ error: 'no_profile' }, HTTP_BAD_REQUEST)
    }
    const chosenId = payload.nodeId ?? prof.selected ?? prof.nodes[0].id
    const chosen = prof.nodes.find(node => node.id === chosenId) ?? prof.nodes[0]
    st.proxy.running = true
    st.proxy.tproxy = true
    st.proxy.profileId = prof.id
    st.proxy.selectedNodeId = chosen.id
    st.proxy.selectedNodeName = chosen.name
    st.proxy.error = null
    return jsonResponse(buildProxyStatus(st))
  }
  if (action === 'select') {
    const pid = payload.profileId ?? st.proxy.profileId
    const prof = st.subscriptions.profiles.find(item => item.id === pid)
    const chosen = prof?.nodes.find(node => node.id === payload.nodeId)
    if (!chosen) {
      return jsonResponse({ error: 'unsupported_node' }, HTTP_BAD_REQUEST)
    }
    st.proxy.selectedNodeId = chosen.id
    st.proxy.selectedNodeName = chosen.name
    return jsonResponse(buildProxyStatus(st))
  }
  if (action === 'delay') {
    const pid = payload.profileId ?? st.subscriptions.currentId
    const prof = st.subscriptions.profiles.find(item => item.id === pid)
    if (!prof) {
      return jsonResponse({ error: 'unknown_profile' }, HTTP_NOT_FOUND)
    }
    const targets = payload.nodeIds ?? (payload.nodeId ? [payload.nodeId] : prof.nodes.map(n => n.id))
    const baseDelays = [34, 52, 66, 98, 124, 156, 44, 73]
    const measured = {}
    for (let idx = 0; idx < targets.length; idx += 1) {
      const nid = targets[idx]
      const numeric = Number(String(nid).replace(/\D+/g, '')) || idx
      measured[nid] = baseDelays[numeric % baseDelays.length] + (nowMs % 7)
    }
    st.proxy.delays[pid] = { ...(st.proxy.delays[pid] ?? {}), ...measured }
    return jsonResponse({ ...buildProxyStatus(st), measured })
  }
  if (action === 'speed') {
    const jobId = payload.jobId
    if (payload.operation === 'start') {
      st.setSpeedJob({
        id: jobId,
        startedAt: nowMs,
        upload: Boolean(payload.upload),
        limit: payload.limit || 100
      })
      return jsonResponse({
        id: jobId,
        status: 'running',
        phase: 'latency',
        latencies: [38, 35, 36],
        down: 0,
        downMs: 0,
        up: 0,
        upMs: 0
      })
    }
    const job = st.getSpeedJob()
    if (!job || job.id !== jobId) {
      return jsonResponse({ error: 'speed_expired' }, HTTP_NOT_FOUND)
    }
    if (payload.operation === 'cancel') {
      st.setSpeedJob(null)
      return jsonResponse({
        id: jobId,
        status: 'cancelled',
        phase: 'download',
        latencies: [38, 35, 36, 35],
        down: 12_500_000,
        downMs: 450,
        up: 0,
        upMs: 0
      })
    }
    const elapsed = nowMs - job.startedAt
    const downBytes = 42_600_000
    const downMs = 1200
    if (!job.upload || elapsed >= 900) {
      st.setSpeedJob(null)
      return jsonResponse({
        id: jobId,
        status: 'done',
        phase: job.upload ? 'upload' : 'download',
        latencies: [42, 35, 36, 34, 36],
        down: downBytes,
        downMs,
        up: job.upload ? 9_450_000 : 0,
        upMs: job.upload ? 1050 : 0
      })
    }
    return jsonResponse({
      id: jobId,
      status: 'running',
      phase: 'download',
      latencies: [42, 35, 36, 34, 36],
      down: Math.round(downBytes * 0.6),
      downMs: 720,
      up: 0,
      upMs: 0
    })
  }
  return jsonResponse({ error: 'invalid_action' }, HTTP_BAD_REQUEST)
}

export async function handlePreviewCgi(rawUrl, options = {}) {
  if (import.meta.env?.MODE !== 'preview') {
    return jsonResponse({ error: 'not_found' }, HTTP_NOT_FOUND)
  }
  if (options.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }
  const st = getSandbox()
  const nowMs = Date.now()
  const method = (options.method || 'GET').toUpperCase()
  const parsed = new URL(rawUrl, 'http://preview.local/my-openwrt/')
  const cleanPath = parsed.pathname
    .replace(/^\/cgi-bin\/my-openwrt\//, '')
    .replace(/^\/my-openwrt\/cgi-bin\/telemetry\//, '')
    .replace(/^\/cgi-bin\/telemetry\//, '')
  const payload = options.body ? JSON.parse(options.body) : null

  if (cleanPath === 'session') {
    return jsonResponse({ admin: true })
  }
  if (cleanPath === 'status') {
    return jsonResponse(buildStatusPayload(st, nowMs))
  }
  if (cleanPath === 'usage') {
    return jsonResponse(buildUsagePayload(nowMs))
  }
  if (cleanPath === 'logs') {
    const source = parsed.searchParams.get('source') || 'syslog'
    return jsonResponse(buildLogsPayload(st, source, nowMs))
  }
  if (cleanPath.startsWith('wan/')) {
    return handleWanRoute(st, cleanPath.slice(4), method, payload, nowMs)
  }
  if (cleanPath.startsWith('admin/')) {
    return handleAdminRoute(st, cleanPath.slice(6), method, payload, nowMs)
  }
  if (cleanPath === 'subscriptions') {
    if (method === 'GET') {
      return jsonResponse({
        revision: st.subscriptions.revision,
        profiles: structuredClone(st.subscriptions.profiles),
        currentId: st.subscriptions.currentId,
        addresses: { ...st.subscriptions.addresses },
        proxy: buildProxyStatus(st)
      })
    }
    if (payload.revision !== st.subscriptions.revision) {
      return jsonResponse({ error: 'revision_conflict' }, HTTP_CONFLICT)
    }
    st.subscriptions.revision += 1
    st.subscriptions.profiles = structuredClone(payload.profiles ?? [])
    st.subscriptions.currentId = payload.currentId ?? null
    st.subscriptions.addresses = { ...(payload.addresses ?? {}) }
    if (payload.compiledProfiles) {
      Object.assign(st.subscriptions.compiled, payload.compiledProfiles)
    }
    for (const prof of st.subscriptions.profiles) {
      if (!st.proxy.delays[prof.id]) {
        st.proxy.delays[prof.id] = {}
      }
    }
    return jsonResponse({
      revision: st.subscriptions.revision,
      proxy: buildProxyStatus(st)
    })
  }
  if (cleanPath === 'proxy') {
    return handleProxyRoute(st, payload, nowMs)
  }
  return jsonResponse({ error: 'not_found' }, HTTP_NOT_FOUND)
}
