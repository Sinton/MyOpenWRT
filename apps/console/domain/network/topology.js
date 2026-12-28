import { Page, device, inactive, routerDisplayNames } from '../dashboard.js'
import { duration, linkRate } from '../monitor/telemetry.js'
import { LivePage } from '../navigation.js'
import { NetworkTab } from './management.js'

export const Peer = Object.freeze({ MESH:'mesh', LAN:'wired' })
export const Downstream = Object.freeze({ BE3600_PRO:'be3600-pro' })
export const MESH_DETAIL = '全屋路由套装'
export const TopologyNode = Object.freeze({
  INTERNET: 'internet',
  ROUTER: 'router',
  PEER: 'peer'
})

const DEGRADED_PREVIEW_SPEED = '100 Mbps'

function previewPort(port, healthy) {
  const connected = port.speed !== inactive
  return {
    ...port,
    connected,
    healthy: healthy === undefined ? connected : Boolean(healthy)
  }
}

function livePort(port, healthy) {
  const connected = port.speed > 0
  return {
    name: port.name,
    speed: linkRate(port),
    connected,
    healthy: healthy === undefined ? connected : Boolean(healthy)
  }
}

export function diagnoseDestination(admin) {
  return admin ? Page.DIAG : LivePage.PORTS
}

export function resolveTopologyLinkAction(port, { admin = false } = {}) {
  if (port?.healthy) {
    return { page: LivePage.TRAFFIC, port: port.name }
  }
  return { page: diagnoseDestination(admin), port: null }
}

export function resolveTopologyNodeAction(node, network, { admin = false, currentPage = '' } = {}) {
  if (node === TopologyNode.INTERNET) {
    if (currentPage === Page.WAN) {
      if (network?.wan?.healthy) {
        return null
      }
      return { page: diagnoseDestination(admin), port: null }
    }
    return { page: Page.WAN, port: null }
  }
  if (node === TopologyNode.ROUTER) {
    return { page: LivePage.SYSTEM, port: null }
  }
  if (node === TopologyNode.PEER) {
    if (admin) {
      return { page: Page.NETWORK, options: { networkTab: NetworkTab.LAN }, port: null }
    }
    return resolveTopologyLinkAction(network?.lan, { admin: false })
  }
  return null
}

export function previewNetwork(ports, uptime, protocol, online) {
  const wanHealthy = ports[0].speed !== inactive && Boolean(online) && ports[0].speed !== DEGRADED_PREVIEW_SPEED
  return {
    name:device.topologyName, address:device.lan, uptime,
    internet:online ? protocol + ' · ' + device.bandwidth + ' Mbps' : '宽带断开',
    wan:previewPort(ports[0], wanHealthy), lan:previewPort(ports[1]),
    peer:{ kind:Peer.MESH, name:device.downstream, detail:MESH_DETAIL }
  }
}

export function liveNetwork(sample, address) {
  const ports = Array.isArray(sample?.ports) ? sample.ports : []
  const wan = ports.find(port => port.role === 'wan') ?? ports.find(port => port.name === 'WAN') ?? ports[0]
  const local = ports.filter(port => port !== wan)
  const lan = local.find(port => port.speed > 0) ?? local[0] ?? wan
  const isMesh = sample.downstream === Downstream.BE3600_PRO
  const peer = isMesh
    ? { kind:Peer.MESH, name:device.downstream, detail:lan.speed ? MESH_DETAIL : inactive }
    : { kind:Peer.LAN, name:'有线局域网', detail:lan.speed ? '链路已建立' : inactive }
  const model = sample.system?.model
  const name = model ? routerDisplayNames(model, true).topology : device.topologyName
  return {
    name, address, uptime:duration(sample.uptime),
    internet:sample.protocol + ' · ' + (sample.wanUp ? '已启用' : '未接通'),
    wan:livePort(wan, Boolean(wan.speed > 0 && sample.wanUp)),
    lan:livePort(lan, Boolean(lan.speed > 0)),
    peer
  }
}
