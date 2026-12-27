<script setup>
import { computed } from 'vue'
import { Button, Card, Icon, SettingRow, Switch } from '@myopenwrt/ui'
import { Page, appVersionLabel } from '@/domain/dashboard.js'
import { duration, memorySize } from '@/domain/monitor/telemetry.js'
import { useDashboard } from '@/stores/dashboard.js'
import MacAddress from '@/components/common/MacAddress.vue'
import SystemStatus from '@/components/common/SystemStatus.vue'

const props = defineProps({sample:{type:Object,required:true},resourceSample:Object,address:String,luci:String,stamp:String})
const resourceSeconds = defineModel('resourceSeconds',{type:Number,required:true})
const {state,navigate,setReduceMotion} = useDashboard()
const info = computed(() => {
  const {system,version,uptime} = props.sample
  return [
    ['主机名',system?.hostname], ['硬件型号',system?.model], ['处理器',system?.processor],
    ['固件版本','OpenWrt '+version], ['控制台版本','MyOpenWRT '+appVersionLabel],
    ['构建版本',system?.revision], ['内核版本',system?.kernel],
    ['目标平台',system?.target], ['运行时间',duration(uptime)], ['LAN 地址',props.address]
  ]
})
const links = [
  ['系统概览','status/overview'], ['系统日志','status/logs/syslog'],
  ['内核日志','status/logs/dmesg'], ['进程列表','status/processes']
]
</script>
<template>
  <div class="row">
    <Button variant="link" @click="navigate(Page.HOME)"><Icon class="back" name="ChevronRight" :size="16"/>返回概览</Button>
    <small>OpenWrt {{sample.version}}</small>
  </div>
  <SystemStatus :sample="resourceSample ?? sample" v-model:refresh-seconds="resourceSeconds" show-resources/>
  <div class="equal">
    <Card title="设备信息">
      <SettingRow v-for="[name,value] in info" :key="name" :label="name" :value="value || '—'"/>
      <template v-if="sample.macs">
        <SettingRow label="LAN MAC 地址"><MacAddress :value="sample.macs.lan" label="LAN MAC 地址"/></SettingRow>
        <SettingRow label="WAN MAC 地址"><MacAddress :value="sample.macs.wan" label="WAN MAC 地址"/></SettingRow>
      </template>
      <template v-if="stamp" #footer><small>{{stamp}}</small></template>
    </Card>
    <div class="stack">
      <Card title="运行状态">
        <SettingRow v-if="sample.system?.rootfs" label="启动方式" :value="sample.system.rootfs"/>
        <SettingRow label="可用内存"><b>{{memorySize(sample.memoryAvailable)}} MiB</b></SettingRow>
        <SettingRow label="WAN 协议" :value="sample.protocol"/>
        <SettingRow>减少界面动效<Switch label="减少界面动效" :checked="state.reduceMotion" @toggle="setReduceMotion($event)"/></SettingRow>
      </Card>
      <Card v-if="luci" title="系统维护">
        <template #actions><small>LuCI</small></template>
        <SettingRow as="a" v-for="[name,path] in links" :key="path" :href="luci+'admin/'+path" target="_blank" rel="noopener noreferrer">
          {{name}}<Icon name="ExternalLink" :size="15"/>
        </SettingRow>
      </Card>
    </div>
  </div>
</template>
<style scoped>
.back {transform:rotate(180deg)}
a {color:var(--secondary);text-decoration:none}
a:hover {color:var(--accent)}
</style>
