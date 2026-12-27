<script setup>
import { computed } from 'vue'
import { ActionBar, Button, Modal, SettingRow } from '@myopenwrt/ui'
import { Panel, appVersionLabel, clock, device, routerSample } from '@/domain/dashboard.js'
import { useDashboard } from '@/stores/dashboard.js'
import NodeSelector from '@/components/proxy/NodeSelector.vue'
import ToolDirectory from '@/components/tools/ToolDirectory.vue'
import RouterSnapshot from '@/components/monitor/RouterSnapshot.vue'
import SubscriptionDialog from '@/components/proxy/SubscriptionDialog.vue'

defineProps({ deviceMode: Boolean })

const { state, run } = useDashboard()
const deviceOnly = import.meta.env?.MODE === 'firmware' || import.meta.env?.MODE === 'device'
const hasSnapshot = !deviceOnly && Boolean(routerSample)
const descriptions = {
  [Panel.DIAL]: '模拟重新建立 PPPoE 连接，不会中断家庭网络。',
  [Panel.REBOOT]: '模拟重启将重置页面内的运行时间，不会重启真实设备。',
  [Panel.RESTORE]: '使用本次会话中的备份覆盖当前模拟配置。',
  [Panel.UPDATE]: 'MyOpenWRT ' + appVersionLabel + ' · 基于 ' + device.firmware + '。当前为离线原型，未连接路由器，无法检查或安装更新。',
  [Panel.MESH]: 'BE 3600 Pro 使用 WAN 口连接 MyOpenWRT 的 LAN1。Wi-Fi、Mesh 和终端权限继续在小米路由器上管理。'
}
const confirmable = computed(() => [Panel.REBOOT,Panel.DIAL,Panel.RESTORE].includes(state.panel))
const subscriptionDialog = computed(() => [Panel.ADD, Panel.REMOVE, Panel.EDIT].includes(state.panel))
function dismiss() {
  if (!state.busy) { state.panel = null }
}
</script>
<template>
  <Modal :title="state.panel" :busy="!!state.busy" @dismiss="dismiss"
    :class="{directory:state.panel===Panel.MORE, snapshot:state.panel===Panel.SNAPSHOT}">
      <NodeSelector v-if="state.panel===Panel.NODES"/>
      <ToolDirectory v-else-if="state.panel===Panel.MORE" :hide-preview="deviceMode"/>
      <RouterSnapshot v-else-if="state.panel===Panel.SNAPSHOT && hasSnapshot" :sample="routerSample"/>
      <SubscriptionDialog v-else-if="subscriptionDialog"/>
      <template v-else-if="state.panel===Panel.LOG">
        <div class="log" v-for="event in state.events" :key="event.time + event.label">
          <time>{{clock(event.time,true)}}</time><span>{{[event.port,event.label,event.speed].filter(Boolean).join(' ')}}</span>
        </div>
      </template>
      <template v-else>
        <p>{{descriptions[state.panel]}}</p>
        <SettingRow v-if="state.panel===Panel.MESH" label="家庭网关" :value="device.mesh"/>
        <ActionBar>
          <Button variant="secondary" @click="dismiss" :disabled="!!state.busy">{{confirmable ? '取消':'关闭'}}</Button>
          <Button v-if="confirmable" variant="primary" @click="run(state.panel)" :disabled="!!state.busy">{{state.busy ? '模拟中…':'确认模拟'}}</Button>
        </ActionBar>
      </template>
  </Modal>
</template>
<style scoped>
.snapshot {width:min(620px,94vw);max-height:90dvh}
.log {font-size:var(--text-label);line-height:1.85;color:var(--secondary);padding:var(--space-3) 0;display:flex;gap:18px;border-top:1px solid var(--line)}
.log time {color:var(--muted)}
</style>
