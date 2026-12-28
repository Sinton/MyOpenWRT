<script setup>
import { computed } from 'vue'
import { Alert, Button, Card, Icon, Progress, SettingRow, Skeleton, StatusDot } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { Page, Panel } from '@/domain/dashboard.js'

const { state, profile, selectedNode, open, navigate, proxyRuntime, library, toggleProxy, probeDelays, releaseProbe, nodeDelay, locked, mutating } = useDashboard()
defineProps({ deviceMode: Boolean })

const stopping = computed(()=>proxyRuntime.running || proxyRuntime.tproxy)
const available = computed(()=>profile.value?.nodes.some(node=>node.supported!==false))
const probeMemory = computed(()=>proxyRuntime.probeMemoryKiB ? (proxyRuntime.probeMemoryKiB/1024).toFixed(1)+' MiB' : '运行中')
const statusTag = computed(() => {
  if (!proxyRuntime.available) { return { tone: 'neutral', text: '未接入' } }
  if (proxyRuntime.tproxy && !proxyRuntime.running) { return {tone:'warning',text:'分流未清理'} }
  if (proxyRuntime.running && proxyRuntime.probeBatch && !proxyRuntime.tproxy) { return {tone:'warning',text:'分流未生效'} }
  if (proxyRuntime.running) { return { tone: 'positive', text: '运行中' } }
  if (proxyRuntime.error) { return { tone: 'warning', text: '异常' } }
  return { tone: 'neutral', text: '已停止' }
})
const currentDelay = computed(() => nodeDelay(selectedNode.value?.id))
</script>
<template>
<Card class="proxy" title="代理服务">
  <template #heading><StatusDot :tone="statusTag.tone" glow>{{statusTag.text}}</StatusDot></template>
  <SettingRow v-if="proxyRuntime.probing" label="测速进程">
    <small>{{probeMemory}}</small>
    <Button v-if="!proxyRuntime.busy" variant="link" :disabled="locked" @click="releaseProbe">释放内存</Button>
  </SettingRow>
  <Alert v-if="proxyRuntime.error" type="warning">{{proxyRuntime.error}}</Alert>
  <template v-if="profile">
    <SettingRow><span>当前配置</span><strong class="truncate">{{profile.name}}</strong></SettingRow>
    <button v-if="selectedNode && state.page===Page.HOME" type="button" class="node row"
      :disabled="!!state.busy || mutating" @click="open(Panel.NODES)">
      <strong class="truncate">{{selectedNode.name}}</strong>
      <small :class="currentDelay.cls">{{currentDelay.text}}</small>
      <Icon name="ChevronDown" :size="16"/>
    </button>
    <SettingRow v-else>
      <span>已选节点</span>
      <strong class="truncate">{{selectedNode?.name ?? '无内联节点'}}</strong>
    </SettingRow>
    <SettingRow v-if="proxyRuntime.running && (proxyRuntime.profileId!==profile.id || proxyRuntime.selectedNodeId!==profile.selected)"
      label="实际运行节点" :value="proxyRuntime.selectedNodeName || '未知'"/>
    <SettingRow v-if="proxyRuntime.available && proxyRuntime.running && proxyRuntime.tproxy">
      <span>透明分流</span>
      <strong>LAN TPROXY · DNS</strong>
    </SettingRow>
    <SettingRow v-else-if="proxyRuntime.available && proxyRuntime.running && proxyRuntime.mixedPort">
      <span>本地入口</span>
      <strong>127.0.0.1:{{proxyRuntime.mixedPort}}</strong>
    </SettingRow>
    <Progress v-if="proxyRuntime.busy==='delay' && proxyRuntime.total" label="节点测速进度" :value="proxyRuntime.completed/proxyRuntime.total*100"/>
    <div v-if="proxyRuntime.available && (available || stopping)" class="row proxy-actions">
      <Button :variant="stopping ? 'secondary' : 'primary'"
        :busy="proxyRuntime.busy==='toggle'" :disabled="!!state.busy || locked"
        @click="toggleProxy">
        {{stopping ? '关闭代理' : '开启代理'}}
      </Button>
      <Button v-if="available" variant="secondary" :busy="proxyRuntime.busy==='delay'"
        :disabled="!!state.busy || locked" @click="probeDelays()">
        {{proxyRuntime.busy==='delay' ? proxyRuntime.completed+' / '+proxyRuntime.total : '节点测速'}}
      </Button>
    </div>
  </template>
  <Button v-else-if="stopping" :disabled="locked" @click="toggleProxy">关闭代理</Button>
  <Skeleton v-else-if="library.loading" variant="card" headless :rows="2" :animated="!state.reduceMotion">正在读取代理配置…</Skeleton>
  <p v-else-if="!deviceMode" class="note">暂无订阅</p>
  <Button v-if="state.page===Page.HOME && !deviceMode" variant="plain" class="proxy-link" @click="navigate(Page.PROXY)">
    管理代理<Icon name="ChevronRight" :size="15"/>
  </Button>
</Card>
</template>
<style scoped>
.proxy {display:flex;flex-direction:column;align-items:stretch}
.proxy > .setting-row {margin:0;gap:var(--space-2)}
.proxy-actions {margin-top:var(--space-3);gap:var(--space-2);flex-wrap:wrap}
.node {border-radius:var(--radius-md);border:1px solid var(--line);padding:13px;gap:10px}
.node:hover {border-color:var(--accent)}
.node strong {font-weight:600}
.node :deep(svg) {color:var(--muted)}
.proxy-link {display:flex;align-items:center;margin:auto auto 0;justify-content:center;width:100%;font-size:var(--text-body);font-weight:var(--weight-medium);gap:var(--space-1);padding:10px;border-radius:var(--radius-control);background:var(--wash);color:var(--accent)}
.proxy-link:hover {color:var(--accent-hover)}
.dark .node {border-color:var(--selected);background:var(--surface)}
.dark .node:hover {background:var(--soft)}
.dark .proxy-link {background:var(--selected);color:var(--ink);box-shadow:inset 0 1px 0 var(--outline)}
.dark .proxy-link:hover {background:var(--grid)}
.dark .proxy-link :deep(svg) {margin-left:3px}
@media(min-width:1530px) {
  .proxy-link {margin:auto auto 6px}
}
@media(max-width:1080px) {
  .node {padding:11px}
}
@media(max-width:770px) {
  .proxy-link {margin-top:14px}
}
</style>
