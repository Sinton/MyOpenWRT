<script setup>
import { Button, Card, Feedback, Icon, Select, SettingRow, Skeleton, Table } from '@myopenwrt/ui'
import { computed } from 'vue'
import { Panel, Scenario, Task, inactive, clock } from '@/domain/dashboard.js'
import { useDashboard } from '@/stores/dashboard.js'
import SystemStatus from '@/components/common/SystemStatus.vue'

const { state, open, run, ports, switchScenario } = useDashboard()
const scenarios = Object.values(Scenario).map(value => ({ value, label:value }))
const recentPorts = computed(() => state.events.filter(event => event.port))
</script>
<template>
<div class="equal">
  <Card title="网络检测">
    <template #actions>
      <Button variant="primary" :disabled="!!state.busy" @click="run(Task.SCAN)">
        {{state.busy===Task.SCAN ? '检测中…' : '开始检测'}}
      </Button>
    </template>
    <SettingRow>模拟场景
      <Select label="模拟场景" :options="scenarios" :disabled="!!state.busy"
        :model-value="state.scenario" @update:model-value="switchScenario"/>
    </SettingRow>
    <Skeleton v-if="state.busy===Task.SCAN" variant="card" :rows="4">正在检查网络连接…</Skeleton>
    <Feedback block v-else-if="!state.checks.length" icon="Activity">尚未检测</Feedback>
    <SettingRow v-else v-for="([label,detail,result]) in state.checks" :key="label">
      {{label}}<span class="inline" :class="{warn:result==='异常',running:result==='正常'}">
        {{detail}}<Icon v-if="result!=='跳过'" :name="result==='正常' ? 'CircleCheck' : 'CircleAlert'" :size="16"/>
      </span>
    </SettingRow>
  </Card>
  <div class="stack"><SystemStatus show-ports/>
    <Card title="连接详情">
      <template #actions>
        <Button variant="link" @click="open(Panel.LOG)">事件记录<Icon name="History" :size="15"/></Button>
      </template>
      <SettingRow v-for="port in ports" :key="port.name">{{port.name}}<span>{{port.speed===inactive ? inactive : port.peer+' · 全双工'}}</span></SettingRow>
    </Card>
  </div>
</div>
<Card title="网口事件">
  <Table label="网口事件" v-if="recentPorts.length" class="port-history" :columns="['时间', '网口', '事件', '链路速率']">
    <tr v-for="event in recentPorts" :key="event.time + event.port">
      <td>{{clock(event.time,true)}}</td><td>{{event.port}}</td>
      <td :class="{warn:event.speed===inactive || event.speed==='—'}">{{event.label}}</td><td>{{event.speed}}</td>
    </tr>
  </Table>
  <p v-else class="note">暂无网口事件</p>
</Card>
</template>
<style scoped>
@media(max-width:560px) {
  .port-history {font-size:var(--text-xs)}
  .port-history :deep(td) {padding:var(--space-3) 1px}
}
</style>
