<script setup>
import { Card, Feedback, Skeleton } from '@myopenwrt/ui'
import { computed, toRefs } from 'vue'
import { Page } from '@/domain/dashboard.js'
import { LogTab } from '@/domain/monitor/logs.js'
import { LivePage } from '@/domain/navigation.js'
import { useDashboard } from '@/stores/dashboard.js'
import { clockTime } from '@/domain/monitor/telemetry.js'
import { liveNetwork } from '@/domain/network/topology.js'
import NetworkTopology from '@/components/common/topology/NetworkTopology.vue'
import TrafficTotals from '@/components/traffic/TrafficTotals.vue'
import TrafficUsage from '@/components/traffic/TrafficUsage.vue'
import PortDiagnostics from '@/components/monitor/PortDiagnostics.vue'
import LinkEvents from '@/components/monitor/LinkEvents.vue'
import SystemLogs from '@/components/monitor/SystemLogs.vue'
import LiveTraffic from '@/components/traffic/LiveTraffic.vue'
import ProxyService from '@/components/common/ProxyService.vue'
import LanTrial from '@/components/admin/LanTrial.vue'
import AdminView from './AdminView.vue'
import WanView from './WanView.vue'
import SystemDetailsView from './SystemDetailsView.vue'
import SystemStatus from '@/components/common/SystemStatus.vue'

const props = defineProps({ monitor:{type:Object,required:true}, luci:String, deviceMode:Boolean })
const { sample, error, lastSuccess, resourceSample } = toRefs(props.monitor)
const { state, navigate, openLogs } = useDashboard()
const page = computed(() => state.page)
const { TRAFFIC:traffic, PORTS:ports, LOGS:logs } = LivePage
const selected = defineModel({type:String,required:true})
const seconds = defineModel('seconds',{type:Number,required:true})
const resourceSeconds = defineModel('resourceSeconds',{type:Number,required:true})
const overview = computed(() => page.value===Page.HOME)
const address = props.luci ? new URL(props.luci).hostname : ''
const network = computed(() => liveNetwork(sample.value,address))
const diagnose = computed(()=>page.value===ports || page.value===Page.DIAG)
const adminPage = computed(()=>props.monitor.admin && (diagnose.value || [Page.SYSTEM,Page.NETWORK].includes(page.value)))
const stamp = computed(() => sample.value ? `OpenWrt ${sample.value.version} · 更新于 ${clockTime(lastSuccess.value)}` : '')
function showTraffic(port) {
  selected.value = port.name
  navigate(traffic)
}
</script>
<template>
<LanTrial v-if="monitor.admin && sample?.lanTrial" :key="sample.lanTrial.id" :trial="sample.lanTrial" :monitor="monitor"/>
<Card v-if="error">
  <Feedback block state="error">
    <strong>{{error}}</strong>
    <span v-if="lastSuccess">上次成功采集 {{clockTime(lastSuccess)}}</span>
    <small>正在自动重连</small>
  </Feedback>
</Card>
<Card v-else-if="!sample && page!==traffic && page!==logs && page!==Page.WAN && !adminPage">
  <Skeleton variant="panel" :rows="3">正在读取设备状态…</Skeleton>
</Card>
<div v-if="!sample && !error && overview" class="split">
  <Card><Skeleton variant="card" :rows="4" label="正在加载实时流量"/></Card>
  <Card><Skeleton variant="card" :rows="4" label="正在加载代理服务"/></Card>
</div>
<WanView v-if="page===Page.WAN" :monitor="monitor" :luci="luci"/>
<AdminView v-if="adminPage" :key="page" :monitor="monitor" :page="page" :luci="luci"/>
<template v-if="sample && page!==traffic && page!==logs && page!==Page.WAN">
  <SystemDetailsView v-if="page===LivePage.SYSTEM" :sample="sample" :resource-sample="resourceSample"
    v-model:resource-seconds="resourceSeconds" :luci="luci" :address="address" :stamp="stamp"/>
  <NetworkTopology v-if="overview" :network="network" @internet="showTraffic(network.wan)"
    @router="navigate(ports)" @diagnose="navigate(ports)" @peer="showTraffic(network.lan)"/>
  <div v-if="overview" class="split">
    <LiveTraffic v-model="selected" v-model:seconds="seconds" :sample="sample"/>
    <ProxyService :device-mode="deviceMode"/>
  </div>
  <div v-if="overview" class="split">
    <SystemStatus :sample="resourceSample ?? sample" v-model:refresh-seconds="resourceSeconds" show-resources/>
    <SystemStatus :sample="sample" show-ports/>
  </div>
  <div v-if="overview || diagnose" class="stack">
    <PortDiagnostics v-if="diagnose" :ports="sample.ports" @select="showTraffic"/>
    <LinkEvents v-if="overview || diagnose" :records="sample.events"
      :overview="overview" :luci="luci" :stamp="stamp" @expand="openLogs(LogTab.EVENTS)"/>
  </div>
</template>
<template v-if="page===logs">
  <SystemLogs
    v-model:tab="state.logTab"
    :events="sample?.events ?? []"
    :luci="luci"
    :stamp="stamp"
    :read-only="deviceMode"
  />
</template>
<template v-if="page===traffic">
  <TrafficUsage v-model:port="selected" :ports="sample?.ports" :show-port-picker="!sample">
    <div v-if="sample" class="stack expanded">
      <LiveTraffic v-model="selected" v-model:seconds="seconds" :sample="sample" :stamp="stamp"/>
    </div>
  </TrafficUsage>
  <TrafficTotals v-if="sample" :ports="sample.ports"/>
</template>
</template>
<style scoped>
.expanded .traffic {min-height:46vh}
</style>
