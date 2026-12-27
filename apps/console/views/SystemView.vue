<script setup>
import { Button, Card, Icon, SettingRow, Switch } from '@myopenwrt/ui'
import { computed } from 'vue'
import { Panel, device } from '@/domain/dashboard.js'
import { useDashboard } from '@/stores/dashboard.js'
import SystemStatus from '@/components/common/SystemStatus.vue'

const { state, open, backup, uptime } = useDashboard()
const info = computed(() => [
  ['主机名',device.name], ['硬件型号',device.model], ['处理器', device.platform],
  ['固件版本',device.firmware], ['运行时间',uptime.value], ['LAN 地址',device.lan]
])
</script>
<template>
<SystemStatus show-resources/>
<div class="equal">
  <Card title="设备信息">
    <SettingRow v-for="[label,value] in info" :key="label" :label="label" :value="value"/>
  </Card>
  <Card title="系统维护">
    <SettingRow>减少界面动效<Switch label="减少界面动效" :checked="state.reduceMotion" @toggle="state.reduceMotion=$event"/></SettingRow>
    <SettingRow>{{state.backup ? '备份于 '+state.backup.time : '本次会话未备份'}}<Button variant="link" :disabled="!!state.busy" @click="backup">备份配置</Button></SettingRow>
    <SettingRow as="button" v-if="state.backup" @click="open(Panel.RESTORE)">恢复配置<Icon name="History"/></SettingRow>
    <SettingRow as="button" @click="open(Panel.UPDATE)">固件版本<Icon name="ChevronRight"/></SettingRow>
    <SettingRow as="button" @click="open(Panel.LOG)">事件记录<Icon name="FileText"/></SettingRow>
    <SettingRow as="button" @click="open(Panel.REBOOT)" class="warn">重启设备<Icon name="Power"/></SettingRow>
    <p class="note">仅模拟当前页面的配置。刷新页面后恢复初始状态。</p>
  </Card>
</div>
</template>
