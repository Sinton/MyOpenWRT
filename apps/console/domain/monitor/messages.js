import { LogCategory, LogLevel, LogTab, logCategoryOptions, parseAnsiSegments, redactLogText } from './logs.js'
import { explainLink, portLink } from './logExplanation.js'
import { duration } from './telemetry.js'
import { SECOND_MS } from './refresh.js'

export const MESSAGE_LIMIT = 100
export const Source = Object.freeze({
  ...LogCategory, SUBSCRIPTION:'subscription', LINK:'link', RESOURCES:'resources'
})
export const messageTypes = [
  ...logCategoryOptions,
  {value:Source.SUBSCRIPTION,label:'订阅管理'},
  {value:Source.LINK,label:'网口链路'},
  {value:Source.RESOURCES,label:'系统资源'}
]
const labels = new Map(messageTypes.map(item => [item.value,item.label]))
const icons = {
  [Source.SUBSCRIPTION]:'FileText', [Source.LINK]:'EthernetPort', [Source.RESOURCES]:'Cpu',
  [Source.NETWORK]:'Globe', [Source.SYSTEM]:'Settings', [Source.PROXY]:'ShieldCheck', [Source.DNS]:'Router'
}
export const Tone = Object.freeze({ ERROR:'danger', WARN:'warning', INFO:'info', OK:'positive' })
export const toneLabels = {danger:'错误',warning:'警告',info:'通知',positive:'正常'}
const DAY_MS = 86400 * SECOND_MS
const EXPIRY_WINDOW = 3 * DAY_MS
const MEMORY_LOW = 0.1
const CPU_HIGH = 90
const CPU_SAMPLES = 3
const minute = 60
const hour = 60 * minute
const day = 24 * hour
const MAX_TIMESTAMP = 8640000000000000
const clock = new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
const date = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'})
export const messageTime = time => time ? clock.format(time) : '时间未知'
export function messageDay(time, now) {
  if (!time) { return '时间未知' }
  if (date.format(time) === date.format(now)) { return '今天' }
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate()-1)
  return date.format(time) === date.format(yesterday) ? '昨天' : date.format(time)
}
export function relativeTime(time, now) {
  if (!time) { return '时间未知' }
  const seconds = Math.floor((now-time)/SECOND_MS)
  if (seconds < 0 || seconds >= day) { return date.format(time) }
  if (seconds < minute) { return '刚刚' }
  if (seconds < hour) { return Math.floor(seconds/minute) + ' 分钟前' }
  return Math.floor(seconds/hour) + ' 小时前'
}

const origins = {
  [LogTab.SYSLOG]:'系统日志', [LogTab.KERNEL]:'内核日志', [LogTab.EVENTS]:'网口记录'
}
const derivedOrigins = {
  [Source.SUBSCRIPTION]:'订阅检查', [Source.PROXY]:'代理状态'
}
function item(key,time,category,tone,title,body,source=LogTab.INBOX,advice='',segments=null) {
  const cleanBody = redactLogText(body)
  return {
    origin:origins[source] ?? derivedOrigins[category] ?? '监控分析',
    key,time,category,tone,title,source,advice,body:cleanBody,
    segments:segments ?? parseAnsiSegments(body),
    tag:labels.get(category),
    icon:icons[category],isAlert:tone===Tone.ERROR || tone===Tone.WARN
  }
}
function elapsedTime(sample, elapsed) {
  if (!sample || !Number.isFinite(elapsed)) { return null }
  const time = Date.parse(sample.captured) - (sample.uptime-elapsed)*SECOND_MS
  return time > 0 ? time : null
}

export function linkMessages(sample) {
  return (sample?.events ?? []).map(event => {
    const {port,elapsed,connected} = event
    const {title,advice} = explainLink(port,connected)
    return item(['link',port,elapsed,connected].join('-'),elapsedTime(sample,elapsed),Source.LINK,
      connected ? Tone.OK : Tone.WARN,title,port+' · 开机后 '+duration(elapsed),LogTab.EVENTS,advice)
  })
}

export function importantLogs(entries,source,sample) {
  const messages = []
  for (const entry of entries) {
    if (!entry.isAlert && entry.level!==LogLevel.NOTICE) { continue }
    if (source===LogTab.KERNEL) {
      const link = portLink(entry.raw)
      if (link && sample?.events?.some(event => event.elapsed===entry.elapsed &&
        event.port===link.port && event.connected===link.connected)) {
        continue
      }
    }
    const time = source===LogTab.KERNEL ? elapsedTime(sample,entry.elapsed) : entry.time
    const category = entry.category
    const tone = { [LogLevel.WARN]:Tone.WARN, [LogLevel.ERROR]:Tone.ERROR }[entry.level] ?? Tone.INFO
    const {title,advice} = entry.explanation
    messages.push(item(entry.key,time>0 && time<=MAX_TIMESTAMP ? time : null,category,tone,title,entry.raw,source,advice,entry.rawSegments))
  }
  return messages
}

export function subscriptionWarnings(profiles,errors,now) {
  const result = []
  for (const profile of profiles) {
    const expires = profile.usage?.expire * SECOND_MS
    if (expires>0 && expires<=MAX_TIMESTAMP && expires-now<=EXPIRY_WINDOW) {
      const expired = expires<=now
      result.push(item(['expiry',profile.id,expires,expired].join('-'),now,Source.SUBSCRIPTION,Tone.WARN,
        expired ? '订阅已到期' : '订阅即将到期',profile.name+' · 到期时间 '+date.format(expires)+' '+clock.format(expires)))
    }
    if (errors[profile.id]) {
      result.push(item('update-'+profile.id+'-'+now,now,Source.SUBSCRIPTION,Tone.ERROR,
        '订阅更新失败',profile.name+' · '+errors[profile.id]))
    }
  }
  return result
}

export function observeHealth() {
  let previous
  let cpuSamples = 0
  let low = false
  let lastCapture
  return sample => {
    const result = []
    if (!sample) {
      cpuSamples = 0
      return result
    }
    if (sample.captured===lastCapture) { return result }
    lastCapture = sample.captured
    const time = Date.parse(sample.captured)
    if (previous && previous.uptime>sample.uptime) {
      previous = null
      cpuSamples = 0
      low = false
    }
    if (previous && previous.wanUp!==sample.wanUp) {
      result.push(item('wan-'+time,time,Source.NETWORK,sample.wanUp ? Tone.OK : Tone.WARN,
        sample.wanUp ? '上网接口已恢复' : '上网接口已断开',sample.protocol+' · 监控检测到 WAN 接口状态变化'))
    }
    const limited = sample.memoryTotal>0 && sample.memoryAvailable/sample.memoryTotal<MEMORY_LOW
    if (limited && !low) {
      result.push(item('mem-'+time,time,Source.RESOURCES,Tone.WARN,'可用内存不足','可用内存低于总量的 10%'))
    }
    low = limited
    cpuSamples = sample.cpu>=CPU_HIGH ? cpuSamples+1 : 0
    if (cpuSamples===CPU_SAMPLES) {
      result.push(item('cpu-'+time,time,Source.RESOURCES,Tone.WARN,'CPU 持续高负载','连续 3 次采样使用率达到 90% 或以上'))
    }
    previous = sample
    return result
  }
}

export function mergeMessages(...sources) {
  const distinct = new Map()
  for (const message of sources.flat()) {
    if (!distinct.has(message.key)) { distinct.set(message.key,message) }
  }
  return [...distinct.values()].sort((a,b)=>b.time-a.time).slice(0,MESSAGE_LIMIT)
}

export function matchingMessages(items,category,search) {
  const term = search.trim().toLowerCase()
  return items.filter(entry => (category===Source.ALL || entry.category===category) &&
    (!term || [entry.title,entry.tag,entry.origin,entry.advice,entry.body,toneLabels[entry.tone]].join(' ').toLowerCase().includes(term)))
}

export function proxyTransition(running,time) {
  return item('service-'+time,time,Source.PROXY,running ? Tone.OK : Tone.INFO,
    running ? '代理服务已启动' : '代理服务已停止','监控检测到代理程序 sing-box 的运行状态变化')
}

export function proxyError(reason,time) {
  return item('proxy-'+time,time,Source.PROXY,Tone.ERROR,'代理服务异常',reason)
}

export async function copyMessage(text,notify,success) {
  if (!navigator.clipboard?.writeText) {
    notify('当前环境不支持复制，请手动选择文本')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    notify(success)
  } catch {
    notify('复制失败，请检查剪贴板权限')
  }
}
