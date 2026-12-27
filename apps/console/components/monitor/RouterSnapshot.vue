<script setup>
import { Icon, Link, Table } from '@myopenwrt/ui'
import { computed } from 'vue'
import { duration } from '@/domain/dashboard.js'
import { luciBase } from '@/domain/tools/directory.js'

const props = defineProps({ sample: { type: Object, required: true } })
const root = luciBase(import.meta.env.VITE_LUCI_ORIGIN)
const unitsPerMiB = 1024 ** 2
const memory = bytes => (bytes / unitsPerMiB).toFixed(1)
const timestamp = computed(() => new Date(props.sample.captured).toLocaleString('zh-CN', { hour12: false }))
const duplex = { full: '全双工', half: '半双工' }
const views = [
  { title: '实时带宽', route: 'status/realtime/bandwidth' },
  { title: '内核日志', route: 'status/logs/dmesg' }
]
</script>
<template>
  <div class="sample-time">
    <span class="inline"><Icon name="Clock3" :size="15"/>{{ timestamp }}</span>
    <small>采集后不自动刷新</small>
  </div>
  <div class="sample-overview">
    <div><small>内存启动</small><strong>OpenWrt {{ sample.version }}</strong></div>
    <div><small>采集时已运行</small><strong>{{ duration(sample.uptime) }}</strong></div>
    <div><small>可用 / 总内存</small><strong>{{ memory(sample.memoryAvailable) }} / {{ memory(sample.memoryTotal) }} MiB</strong></div>
  </div>
  <div class="row sample-title"><h3>网口状态</h3><small>WAN · {{ sample.protocol }}</small></div>
  <Table label="网口状态" :columns="['网口', '协商速率', '建链 / 断链', '收 / 发错误']">
      <tr v-for="port in sample.ports" :key="port.name">
        <td><strong>{{ port.name }}</strong></td>
        <td v-if="port.speed"><span class="running">{{ port.speed }} Mbps</span><small>{{ duplex[port.duplex] }}</small></td>
        <td v-else><small>未连接</small></td>
        <td>{{ port.up }} / {{ port.down }}</td>
        <td>{{ port.rxErrors }} / {{ port.txErrors }}</td>
      </tr>
    </Table>
  <p class="note">计数从本次开机开始，包含手动插拔。断电后会退出临时系统。</p>
  <div class="sample-links" v-if="root">
    <small>实机 LuCI</small>
    <Link external v-for="view in views" :key="view.route" :href="root+'admin/'+view.route">{{view.title}}</Link>
  </div>
</template>
<style scoped>
.sample-time,.sample-links,.sample-overview {display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.sample-time {font-size:13px;color:var(--secondary)}
.sample-overview {margin:17px 0 22px;padding:17px;background:var(--soft);border-radius:10px}
.sample-overview strong,td small {display:block}
.sample-overview strong {font-size:14px;margin-top:5px}
.sample-title h3 {font-size:16px;margin:0}
.sample-links {margin-top:20px;border-top:1px solid var(--line);padding-top:16px}
.sample-links small {margin-right:auto}
.sample-links a {text-decoration:none}
@media(max-width:520px){
  .sample-overview {align-items:stretch;flex-direction:column}
  .sample-overview div {display:flex;justify-content:space-between;align-items:center}
  .sample-overview strong {margin:0;font-size:13px}
  .sample-time {gap:5px}
  table {font-size:var(--text-xs)}
}
</style>
