<script setup>
import { computed, ref, watch } from 'vue'
import { Button, Card, Feedback, StatusDot, Search, Pagination, FilterChip } from '@myopenwrt/ui'
import { filterClients, leaseText, compareClients, PAGE_SIZE } from '@/domain/network/operations.js'
import { clients, subnet } from '@/domain/network/management.js'
import MacAddress from '@/components/common/MacAddress.vue'

const props = defineProps({network:{type:Object,required:true},busy:Boolean})
defineEmits(['bind','edit'])
const rows = computed(()=>clients(props.network).sort(compareClients))
const query = ref('')
const active = ref(false)
const page = ref(1)
const reachable = computed(()=>rows.value.filter(row=>row.reachable).length)
const filtered = computed(()=>filterClients(rows.value,query.value,active.value))
const pages = computed(()=>Math.ceil(filtered.value.length/PAGE_SIZE))
const visible = computed(()=>filtered.value.slice((page.value-1)*PAGE_SIZE,page.value*PAGE_SIZE))
watch([query,active],()=>{page.value=1})
watch(pages,count=>{ page.value=Math.max(1,Math.min(count,page.value)) })
function source(row) {
  if (row.dhcp && row.neighbor) { return 'DHCP · ARP' }
  return row.dhcp ? 'DHCP 租约' : 'ARP 邻居'
}
function editable(row) {
  return props.network.writable && row.binding?.simple && row.binding.ip.startsWith(subnet(props.network.lan.address))
}
</script>
<template>
  <Card class="clients" title="局域网设备">
    <template v-if="rows.length" #actions><small>{{filtered.length}} / {{rows.length}} 条记录</small></template>
    <Feedback v-if="network.leases===null" state="error">无法读取 DHCP 租约</Feedback>
    <Feedback v-if="network.neighbors===null" state="error">无法读取 LAN 邻居表</Feedback>
    <Feedback v-if="!rows.length && network.leases && network.neighbors!==null">暂无租约或邻居记录</Feedback>
    <div v-if="rows.length" class="filters">
      <Search v-model="query" label="搜索局域网设备" placeholder="设备名、IP 或 MAC"/>
      <FilterChip v-if="reachable" v-model="active" :count="reachable">最近可达</FilterChip>
    </div>
    <Feedback v-if="rows.length && !filtered.length">没有匹配的设备</Feedback>
    <div v-if="visible.length" class="records">
      <div class="columns labels" aria-hidden="true">
        <span>设备 / 状态</span><span>IP 地址 / MAC 地址</span><span>记录来源 / 租期</span><span>静态租约</span>
      </div>
      <article v-for="row in visible" :key="row.key" class="columns client">
        <div class="identity">
          <strong>{{row.name || '未命名设备'}}</strong>
          <StatusDot :tone="row.reachable ? 'positive':'neutral'">{{row.reachable ? '最近可达':'在线状态未知'}}</StatusDot>
        </div>
        <div class="addresses">
          <strong>{{row.ip}}</strong>
          <MacAddress :value="row.mac" :label="row.ip+' MAC 地址'"/>
        </div>
        <div class="lease">
          <span>{{source(row)}}</span>
          <small>{{leaseText(row) || '无租期信息'}}</small>
        </div>
        <div class="binding">
          <small v-if="row.binding?.ip && row.binding.ip!==row.ip">已绑定 {{row.binding.ip}}</small>
          <Button v-if="editable(row)" variant="link" :disabled="busy" :label="'编辑绑定 '+row.ip" @click="$emit('edit',row.binding)">编辑绑定</Button>
          <small v-else-if="row.bound">已绑定</small>
          <Button v-else-if="network.writable && network.leases" variant="link" :disabled="busy"
            :label="'绑定 '+row.ip" @click="$emit('bind',row)">绑定 IP</Button>
          <small v-else>未绑定</small>
        </div>
      </article>
    </div>
    <Pagination v-model="page" :pages="pages"/>
    <template v-if="rows.length" #footer>仅显示当前路由器可见的设备。租约和邻居记录可能在设备离线后保留。</template>
  </Card>
</template>
<style scoped>
.clients {container-type:inline-size;min-width:0}
.filters,.lease,.identity,.binding,.addresses {display:flex;gap:var(--space-1);min-width:0}
.filters {align-items:center;gap:var(--space-2);margin-block:var(--space-4);flex-wrap:wrap}
.filters > :first-child {flex:1 1 12em;max-width:28em;min-width:0}
.columns {display:grid;grid-template-columns:minmax(0,1fr) minmax(16em,1.2fr) minmax(12em,1fr) minmax(8em,.8fr);align-items:center;gap:var(--space-3);font-size:var(--text-label)}
.labels {color:var(--muted);padding-bottom:var(--space-2)}
.labels span:last-child {text-align:right}
.client {border-top:1px solid var(--line);padding-block:var(--space-4);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.identity,.binding,.addresses,.lease {flex-direction:column;align-items:flex-start}
.identity strong,.addresses strong {font-size:var(--text-body);font-weight:var(--weight-medium)}
.status-dot {font-size:var(--text-caption);color:var(--secondary)}
.binding {align-items:flex-end;text-align:right}
@container (max-width:690px) {
  .labels {display:none}
  .client {grid-template-columns:minmax(0,1fr) auto}
  .identity {grid-column:1/-1;flex-direction:row;justify-content:space-between;align-items:center}
  .status-dot {flex:none}
  .lease {grid-row:3;grid-column:1/-1;flex-direction:row;gap:var(--space-3);align-items:center;color:var(--muted);flex-wrap:wrap;font-size:var(--text-caption)}
  .binding {max-width:9em}
}
</style>
