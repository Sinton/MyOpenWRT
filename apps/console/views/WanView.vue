<script setup>
import { computed, ref, watch } from 'vue'
import { Alert, Button, Card, Feedback, Link, Modal, Progress, SettingRow, Skeleton, StatusDot, Switch, Tag } from '@myopenwrt/ui'
import PageSkeleton from '@/components/common/PageSkeleton.vue'
import NetworkTopology from '@/components/common/topology/NetworkTopology.vue'
import PreviewTopology from '@/components/common/topology/PreviewTopology.vue'
import MacAddress from '@/components/common/MacAddress.vue'
import WanForm from '@/components/wan/WanForm.vue'
import { useDashboard } from '@/stores/dashboard.js'
import { useWan } from '@/composables/useWan.js'
import { Protocol, Page, duration } from '@/domain/dashboard.js'
import { LivePage } from '@/domain/navigation.js'
import { LogTab } from '@/domain/monitor/logs.js'
import { TopologyNode, liveNetwork, resolveTopologyLinkAction, resolveTopologyNodeAction } from '@/domain/network/topology.js'
import { actions, canConfirm, connectionLabel, WanAction, wanReason } from '@/domain/network/wan.js'

const props = defineProps({monitor:Object,luci:String})
const emit = defineEmits(['select-port'])
const dashboard = useDashboard()
const {navigate,openLogs,ports,state,change} = dashboard
const {runtime,saved,loading,error,actionError,busy,action,ready,remaining,prepare,cancel,execute,reload} = useWan(props.monitor,dashboard)
const deviceOnly = import.meta.env?.MODE === 'firmware' || import.meta.env?.MODE === 'device'
const preview = !deviceOnly && !props.monitor
const sample = computed(()=>props.monitor?.sample)
const network = computed(()=>{
  if (!sample.value) { return null }
  const current = runtime.value
  const info = current ? {...sample.value,protocol:current.protocol,wanUp:current.up} : sample.value
  return liveNetwork(info,props.luci ? new URL(props.luci).hostname : '')
})
const FULL_PERCENT = 100
const remainingPercent = computed(()=>Math.round(remaining.value*FULL_PERCENT/runtime.value.timeout))
const pending = computed(()=>runtime.value?.pending)
const form = ref(null)
const draftProtocol = ref('')
watch(saved,config=>{draftProtocol.value=config?.protocol ?? ''})
const redial = computed(()=>draftProtocol.value===Protocol.PPP && runtime.value?.protocol===Protocol.PPP)
const title = computed(()=>actions[action.value] ?? '')
const reason = computed(()=>wanReason(runtime.value))
const degraded = computed(()=>error.value || actionError.value)
const confirmText = computed(()=>{
  if (preview) { return '仅模拟操作，不会更改路由器配置。' }
  if (action.value===WanAction.APPLY) {
    return '应用 '+draftProtocol.value+' 设置将中断 WAN 连接。请在 '+runtime.value.timeout+' 秒内检查上网情况并确认保留，否则路由器会恢复原配置。'
  }
  if (action.value===WanAction.DISCONNECT) { return '所有通过此路由器上网的设备将断网，手动连接后恢复。' }
  if (action.value===WanAction.RECONNECT) { return '重新拨号将短暂中断所有下游设备的网络连接。' }
  return '将尝试使用已保存的配置连接上游网络。'
})
const details = computed(()=>{
  const status = runtime.value
  if (!status) { return [] }
  const rows = [['当前协议',status.protocol],['WAN 协商速率',preview ? ports.value[0].speed : network.value?.wan.speed]]
  if (status.uptime!==undefined) {
    rows.push(['本次在线时长',status.up ? duration(status.uptime) : '—'],
      ['IPv4 地址',status.ipv4?.join(' · ')],['IPv6 地址',status.ipv6?.join(' · ')],
      ['默认网关',status.gateway],['DNS 服务器',status.dns?.join(' · ')])
  }
  return rows
})
function submit() {
  if (action.value===WanAction.APPLY) { form.value?.clearPassword() }
  execute()
}
function applyTopologyAction(target) {
  if (!target) { return }
  if (target.port) {
    emit('select-port', target.port)
  }
  navigate(target.page, target.options)
}
function handleTopologyNode(node) {
  applyTopologyAction(resolveTopologyNodeAction(node, network.value, {
    admin: Boolean(props.monitor?.admin),
    currentPage: state.page
  }))
}
function handleTopologyLink(port) {
  applyTopologyAction(resolveTopologyLinkAction(port, {
    admin: Boolean(props.monitor?.admin)
  }))
}
</script>
<template>
  <PreviewTopology v-if="preview" :protocol="runtime?.protocol" :connected="runtime?.up"/>
  <NetworkTopology v-else-if="sample" :network="network"
    @internet="handleTopologyNode(TopologyNode.INTERNET)"
    @router="handleTopologyNode(TopologyNode.ROUTER)"
    @peer="handleTopologyNode(TopologyNode.PEER)"
    @link="handleTopologyLink"/>
  <PageSkeleton v-else-if="!degraded && (runtime || !loading)" page="topology" :animated="!state.reduceMotion"/>
  <Card v-if="degraded">
    <Alert type="error">{{degraded}}
      <template #action><Button variant="link" :disabled="busy || loading" @click="reload">重新读取</Button></template>
    </Alert>
  </Card>
  <PageSkeleton v-if="!runtime && loading" :page="Page.WAN" :include-topology="!preview && !sample && !degraded"
    :animated="!state.reduceMotion" status-text="正在读取宽带状态…"/>
  <div v-if="runtime" class="equal wan-panels">
    <Card title="宽带连接">
      <template #heading>
        <Tag v-if="!runtime.writable">只读</Tag>
      </template>
      <template #actions>
        <StatusDot v-if="!error" :tone="runtime.up ? 'positive':'warning'" glow>{{connectionLabel(runtime)}}</StatusDot>
        <Tag v-else tone="warning">状态未更新</Tag>
      </template>
      <template v-if="pending">
        <div class="trial">
          <Alert type="warning">正在试用 {{pending.protocol}} 配置</Alert>
          <strong>{{remaining}} 秒</strong>
          <div class="timer"><Progress label="剩余确认时间" :value="remainingPercent" tone="warning"/></div>
          <p v-if="!remaining">确认时间已结束，正在核对恢复结果。</p>
          <p v-else-if="!pending.owned">请在提交配置的浏览器会话中确认。</p>
          <p v-else-if="!canConfirm(runtime)">正在等待新连接获得 IPv4 地址，超时将恢复原配置。</p>
          <p v-else>请验证下游设备能否上网，超时将恢复原配置。</p>
          <div v-if="pending.owned" class="inline">
            <Button :disabled="busy || !remaining" @click="execute(WanAction.ROLLBACK)">恢复原配置</Button>
            <Button variant="primary" :disabled="!!error || busy || !remaining || !canConfirm(runtime)" @click="execute(WanAction.CONFIRM)">保留配置</Button>
          </div>
        </div>
      </template>
      <template v-else-if="saved">
        <WanForm ref="form" :key="saved.revision" :saved="saved" :preview="preview" :disabled="busy || !ready"
          @apply="prepare(WanAction.APPLY,$event)" @protocol="draftProtocol=$event"/>
      </template>
      <Skeleton v-else-if="loading" variant="form" :rows="4">正在读取配置…</Skeleton>
      <template v-else-if="!runtime.writable">
        <SettingRow label="上网方式" :value="runtime.protocol"/>
        <p class="note">{{monitor.firmware ? '当前账号仅有查看权限。' : '当前页面仅提供状态查看。请登录路由器管理后台修改宽带配置。'}}</p>
      </template>
    </Card>
    <Card title="连接详情">
      <template #actions>
        <div v-if="ready && !pending" class="inline">
          <Button v-if="runtime.up && redial" variant="link" icon="RefreshCw" :size="15" :disabled="busy" @click="prepare(WanAction.RECONNECT)">重新拨号</Button>
          <Button v-if="runtime.up || runtime.connecting" variant="link" :disabled="busy" @click="prepare(WanAction.DISCONNECT)">断开连接</Button>
          <Button v-else variant="link" :disabled="busy" @click="prepare(WanAction.CONNECT)">连接</Button>
        </div>
      </template>
      <SettingRow v-if="sample?.macs" label="WAN MAC 地址">
        <MacAddress :value="sample.macs.wan" label="WAN MAC 地址"/>
      </SettingRow>
      <SettingRow v-for="[label,value] in details" :key="label" :label="label" :value="value || '—'"/>
      <SettingRow v-if="preview" label="流量分载加速">
        <Switch label="流量分载加速" :checked="state.settings.offload" :disabled="!!pending || busy"
          @toggle="change('offload',$event,$event ? '模拟开启流量分载' : '模拟关闭流量分载')"/>
      </SettingRow>
      <Alert v-if="reason" class="reason" type="warning">{{reason}}</Alert>
      <template #footer v-if="!preview">
        <div class="inline links">
          <Button variant="link" icon="ScrollText" :size="15" @click="openLogs(LogTab.SYSLOG)">系统日志</Button>
          <Link v-if="luci" external :href="luci+'admin/network/network'">网络接口</Link>
          <Link v-if="luci" external :href="luci+'admin/network/firewall/zones'">流量分载</Link>
        </div>
      </template>
    </Card>
  </div>
  <Modal v-if="action" :title="title" :busy="busy" @dismiss="cancel">
    <p>{{confirmText}}</p>
    <template #footer>
      <Button :disabled="busy" @click="cancel">取消</Button>
      <Button variant="primary" :busy="busy" @click="submit">{{preview ? '确认模拟':'确认操作'}}</Button>
    </template>
  </Modal>
</template>
<style scoped>
.wan-panels {align-items:start}
.links {flex-wrap:wrap;gap:var(--space-4)}
.reason {margin-top:var(--space-4)}
.trial {display:grid;justify-items:start;gap:var(--space-4);margin-top:var(--space-6)}
.trial .timer {width:100%}
.trial strong {font-size:var(--text-display);letter-spacing:-.04em}
.trial p {color:var(--secondary);font-size:var(--text-label)}
.trial .inline {flex-wrap:wrap}
</style>
