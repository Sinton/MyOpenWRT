/**
 * Core domain and OpenWrt CGI JSON contracts for MyOpenWRT.
 */

export interface PortTelemetry {
  name: 'WAN' | 'LAN1' | 'LAN2' | string
  role?: 'wan' | 'lan'
  speed: number
  rx: number
  tx: number
  rxErrors: number
  txErrors: number
  up: number
  down: number
  mac?: string
  receive: number | null
  transmit: number | null
}

export interface LinkEventRecord {
  port: string
  elapsed: number
  connected: boolean
  speed?: number
}

export interface HistoryPoint {
  time: string
  ports: Record<string, [number | null, number | null]>
  gaps?: string[]
}

export interface SystemBoardSummary {
  hostname?: string
  model?: string
  processor?: string
  revision?: string
  kernel?: string
  target?: string
  rootfs?: string
}

export interface ProxyRuntimeStatus {
  available: boolean
  nodeSpeed?: boolean
  geoipCN?: boolean
  probing?: boolean
  probeMemoryKiB?: number | null
  probeBatch?: number
  delayProfileId?: string | null
  running: boolean
  tproxy?: boolean
  profileId: string | null
  selectedNodeId: string | null
  selectedNodeName: string | null
  mixedPort: number | null
  tproxyPort?: number | null
  skippedNodes: number
  delays: Record<string, number | null>
  measured?: Record<string, number | null>
  error: string | null
}

export interface StatusSample {
  version: string
  captured: string
  uptime: number
  load: number
  memoryAvailable: number
  memoryTotal: number
  cpu: number | null
  protocol: string
  wanUp: boolean
  system?: SystemBoardSummary
  macs?: { lan?: string; wan?: string }
  lanTrial?: { id: string; address: string; remaining: number } | null
  proxy?: ProxyRuntimeStatus
  ports: PortTelemetry[]
  events: LinkEventRecord[]
  history: HistoryPoint[]
  older?: Record<number, HistoryPoint[]>
}

export interface DailyPortUsage {
  day: string
  port: string
  receive: number
  transmit: number
  seconds: number
}

export interface TrafficUsagePayload {
  today: string
  days: DailyPortUsage[]
}

export interface RawSystemLogEntry {
  id: number
  time?: number
  elapsed?: number
  priority?: number
  kernel?: boolean
  msg: string
}

export interface SystemLogsPayload {
  source: 'syslog' | 'kernel'
  captured: string
  entries: RawSystemLogEntry[]
}

export interface SubscriptionUsageInfo {
  upload?: number | null
  download?: number | null
  total?: number | null
  expire?: number | null
}

export interface SubscriptionNodeSummary {
  id: string
  name: string
  type: string
  supported?: boolean
}

export interface SubscriptionProfile {
  id: string
  name: string
  source: '订阅 URL' | '本地配置'
  updated: number
  selected: string | null
  mode: string
  dns: string
  skippedRules?: number
  bundleRevision?: number
  usage?: SubscriptionUsageInfo | null
  nodes: SubscriptionNodeSummary[]
  groups: Array<{ id: string; name: string; type: string; members: string[]; providers: string[] }>
  rules: Array<{ order: number; kind: string; match: string; target: string; extra?: string }>
  nodeProviders: string[]
  providers: string[]
}

export interface CompiledSingBoxBundle {
  nodeMap: Record<string, { name: string; tag: string; type: string }>
  outbounds: Array<Record<string, unknown>>
  groupOutbounds: Array<Record<string, unknown>>
  routeRules: Array<Record<string, unknown>>
  dnsDirectRules?: Array<Record<string, unknown>>
  finalOutbound: string
  skippedNodes?: number
  skippedRules?: number
}

export interface SubscriptionLibraryPayload {
  revision: number
  profiles: SubscriptionProfile[]
  currentId: string | null
  addresses: Record<string, string>
  compiledProfiles?: Record<string, CompiledSingBoxBundle>
  proxy?: ProxyRuntimeStatus
}

export interface ProxyControlRequest {
  action: 'start' | 'stop' | 'select' | 'delay' | 'release'
  profileId?: string | null
  nodeId?: string | null
  nodeIds?: string[]
  testUrl?: string
}

export interface NodeSpeedOptions {
  profileId: string
  nodeId: string
  revision: number
  limit: 50 | 100 | 250 | 500
  upload: boolean
}

export interface NodeSpeedSnapshot {
  id: string
  status: 'running' | 'done' | 'failed' | 'cancelled'
  phase: 'latency' | 'download' | 'upload'
  latencies: number[] | null
  down: number
  up: number
  downMs: number
  upMs: number
}

export interface PortForwardRule {
  id?: string
  name: string
  proto: 'tcp' | 'udp' | 'tcp udp'
  srcPort: number | string
  destIp: string
  destPort: number | string
  enabled: boolean
}

export interface CustomDomainRecord {
  id: string
  name: string
  ip: string
  simple: boolean
}

export interface ParsedHashRoute {
  page: string
  logTab?: string
  networkTab?: string
  systemTab?: string
}

declare global {
  const __MYOPENWRT_VERSION__: string | undefined
  const __MYOPENWRT_GIT_HASH__: string | undefined
}

