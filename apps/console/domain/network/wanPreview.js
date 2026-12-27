import { Protocol, Scenario, Timing } from '../dashboard.js'
import { WanAction, previewTimeout } from './wan.js'

// 预览只保留非敏感选项，不写入浏览器存储。
export function previewWan(dashboard) {
  const {state,switchScenario} = dashboard
  let settings = {protocol:state.settings.protocol,address:'',prefix:'',gateway:'',username:'demo-user',hasPassword:true,mtu:'',dns:'',
    service:'',peerDns:true,keepalive:'',reconnect:state.settings.reconnect,ipv6:state.settings.ipv6}
  let previous
  let deadline = 0
  let connected = state.scenario!==Scenario.DOWN
  let since = Date.now()-Timing.UPTIME*Timing.SECOND
  function apply(values) {
    settings = values
    if (!previous) {
      for (const key of ['protocol','reconnect','ipv6']) { state.settings[key] = settings[key] }
    }
  }
  function status() {
    const remaining = Math.ceil((deadline-Date.now())/Timing.SECOND)
    if (previous && remaining<=0) {
      apply(previous)
      previous = null
    }
    const up = connected && state.scenario!==Scenario.DOWN
    const fixed = settings.protocol===Protocol.STATIC
    const address = fixed ? settings.address : '192.0.2.8'
    const gateway = fixed ? settings.gateway : '192.0.2.1'
    return {protocol:settings.protocol,up,writable:true,connecting:false,timeout:previewTimeout,
      pending:previous ? {remaining,owned:true,ready:up,id:'preview',protocol:settings.protocol} : null,
      uptime:up ? Math.floor((Date.now()-since)/Timing.SECOND) : 0,ipv4:up ? [address] : [],
      ipv6:up && settings.ipv6 ? ['2001:db8::8'] : [],gateway:up ? gateway:null,
      dns:up ? [...(settings.peerDns ? ['192.0.2.53']:[]),...settings.dns.split(/[ ,]+/).filter(Boolean)]:[]}
  }
  function change(action,{config}) {
    if (action===WanAction.APPLY) {
      previous = settings
      const {password,...options} = config
      apply({...settings,...options})
      deadline = Date.now()+previewTimeout*Timing.SECOND
    }
    if (action===WanAction.ROLLBACK) { apply(previous) }
    if ([WanAction.ROLLBACK,WanAction.CONFIRM].includes(action)) {
      previous = null
      apply(settings)
    }
    if (action===WanAction.DISCONNECT) { connected=false }
    if ([WanAction.CONNECT,WanAction.RECONNECT].includes(action)) {
      if (state.scenario===Scenario.DOWN) { switchScenario(Scenario.OK) }
      connected=true
      since=Date.now()
    }
  }
  return {status,config:()=>({...settings}),change}
}
