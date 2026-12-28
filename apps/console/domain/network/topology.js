import { device, inactive, routerDisplayNames } from '../dashboard.js'
import { duration, linkRate } from '../monitor/telemetry.js'

export const Peer = Object.freeze({ MESH:'mesh', LAN:'wired' })
export const Downstream = Object.freeze({ BE3600_PRO:'be3600-pro' })
const previewPort = port => ({ ...port, connected:port.speed!==inactive })
const livePort = port => ({ name:port.name, speed:linkRate(port), connected:port.speed>0 })

export function previewNetwork(ports, uptime, protocol, online) {
  return {
    name:device.topologyName, address:device.lan, uptime,
    internet:online ? protocol + ' · ' + device.bandwidth + ' Mbps' : '宽带断开',
    wan:previewPort(ports[0]), lan:previewPort(ports[1]),
    peer:{ kind:Peer.MESH, name:device.downstream, detail:'Mesh 主路由' }
  }
}

export function liveNetwork(sample, address) {
  const ports = Array.isArray(sample?.ports) ? sample.ports : []
  const wan = ports.find(port => port.role === 'wan') ?? ports.find(port => port.name === 'WAN') ?? ports[0]
  const local = ports.filter(port => port !== wan)
  const lan = local.find(port => port.speed > 0) ?? local[0] ?? wan
  const isMesh = sample.downstream === Downstream.BE3600_PRO
  const peer = isMesh
    ? { kind:Peer.MESH, name:device.downstream, detail:lan.speed ? 'Mesh 主路由' : inactive }
    : { kind:Peer.LAN, name:'有线局域网', detail:lan.speed ? '链路已建立' : inactive }
  const model = sample.system?.model
  const name = model ? routerDisplayNames(model, true).topology : device.topologyName
  return {
    name, address, uptime:duration(sample.uptime),
    internet:sample.protocol + ' · ' + (sample.wanUp ? '已启用' : '未接通'),
    wan:livePort(wan), lan:livePort(lan), peer
  }
}
