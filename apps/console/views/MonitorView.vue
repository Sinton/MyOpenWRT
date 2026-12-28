<script setup>
import { Button, Card, Feedback, Icon } from '@myopenwrt/ui'
import { computed, toRefs } from 'vue'
import { Page, Panel, routerSample } from '@/domain/dashboard.js'
import { LogTab } from '@/domain/monitor/logs.js'
import { LivePage } from '@/domain/navigation.js'
import { useDashboard } from '@/stores/dashboard.js'
import { clockTime } from '@/domain/monitor/telemetry.js'
import { TopologyNode, liveNetwork, resolveTopologyLinkAction, resolveTopologyNodeAction } from '@/domain/network/topology.js'
import PageSkeleton from '@/components/common/PageSkeleton.vue'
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

const props = defineProps({ monitor:{type:Object,required:true}, luci:String, deviceMode:Boolean, isPreview:Boolean })
const { sample, error, lastSuccess, resourceSample } = toRefs(props.monitor)
const { state, open, navigate, openLogs } = useDashboard()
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
function applyTopologyAction(action) {
  if (!action) { return }
  if (action.port) {
    selected.value = action.port
  }
  navigate(action.page, action.options)
}
function handleTopologyNode(node) {
  applyTopologyAction(resolveTopologyNodeAction(node, network.value, {
    admin: Boolean(props.monitor.admin),
    currentPage: page.value
  }))
}
function handleTopologyLink(port) {
  applyTopologyAction(resolveTopologyLinkAction(port, {
    admin: Boolean(props.monitor.admin)
  }))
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
<PageSkeleton v-else-if="!sample && page!==traffic && page!==logs && page!==Page.WAN && !adminPage"
  :page="page" :animated="!state.reduceMotion"/>
<WanView v-if="page===Page.WAN" :monitor="monitor" :luci="luci" @select-port="selected=$event"/>
<AdminView v-if="adminPage" :key="page" :monitor="monitor" :page="page" :luci="luci"/>
<PageSkeleton v-if="!sample && !error && adminPage && diagnose"
  :page="ports" :animated="!state.reduceMotion" status-text="正在读取网口状态…"/>
<template v-if="sample && page!==traffic && page!==logs && page!==Page.WAN">
  <SystemDetailsView v-if="page===LivePage.SYSTEM" :sample="sample" :resource-sample="resourceSample"
    v-model:resource-seconds="resourceSeconds" :luci="luci" :address="address" :stamp="stamp"/>
  <NetworkTopology v-if="overview" :network="network"
    @internet="handleTopologyNode(TopologyNode.INTERNET)"
    @router="handleTopologyNode(TopologyNode.ROUTER)"
    @peer="handleTopologyNode(TopologyNode.PEER)"
    @link="handleTopologyLink">
    <Button v-if="isPreview && routerSample" variant="link" :disabled="!!state.busy" aria-haspopup="dialog" @click="open(Panel.SNAPSHOT)">
      {{Panel.SNAPSHOT}}<Icon name="ChevronRight" :size="14"/>
    </Button>
  </NetworkTopology>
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
    <div class="stack expanded">
      <LiveTraffic v-if="sample" v-model="selected" v-model:seconds="seconds" :sample="sample" :stamp="stamp"/>
      <PageSkeleton v-else-if="!error" page="traffic-chart" :animated="!state.reduceMotion" status-text="正在读取实时流量…"/>
    </div>
  </TrafficUsage>
  <TrafficTotals v-if="sample" :ports="sample.ports"/>
  <PageSkeleton v-else-if="!error" page="traffic-totals" :animated="!state.reduceMotion" status-text="正在读取累计流量…"/>
</template>
</template>
<style scoped>
.expanded .traffic {min-height:46vh}
</style>
