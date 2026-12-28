<script setup>
import { Alert, Button, Card, Icon, SelectableItem, Skeleton, StatusDot } from '@myopenwrt/ui'
import { Panel, clock } from '@/domain/dashboard.js'
import { Source } from '@/domain/proxy/profiles.js'
import { useDashboard } from '@/stores/dashboard.js'
import SubscriptionUsage from './SubscriptionUsage.vue'
const { state, open, activate, profile, library, locked, mutating, canQueue, updateState, queued, loadSubscriptions, refreshSubscription } = useDashboard()
const sourceLabels = {
  [Source.FILE]: '本地配置', [Source.URL]: 'URL 订阅'
}
function updated(value) {
  const date = new Date(value)
  return (date.getMonth()+1) + '/' + date.getDate() + ' ' + clock(value)
}
</script>
<template>
<Card class="profile-list" title="订阅管理">
  <template #heading><small>{{state.profiles.length}}</small></template>
  <template #actions>
    <Button variant="link" :disabled="!!state.busy || locked" @click="open(Panel.ADD)"><Icon name="Plus" :size="16"/>添加订阅</Button>
  </template>
  <Skeleton v-if="library.loading" variant="card" headless :rows="3">正在读取订阅…</Skeleton>
  <Alert v-else-if="library.error" type="error" class="note">
    {{library.error}}
    <template #action><Button variant="link" :disabled="library.saving || queued" @click="loadSubscriptions">重新载入</Button></template>
  </Alert>
  <article v-for="item in state.profiles" :key="item.id" class="profile-entry" :class="{chosen:item.id===profile?.id}">
    <SelectableItem plain class="activate" :aria-label="'切换订阅 '+item.name" :disabled="!!state.busy || mutating" :selected="item.id===profile?.id" @click="activate(item)">
      <span class="row">
        <strong>{{item.name}}</strong>
        <StatusDot v-if="item.id===profile?.id" tone="info" class="live">已选中</StatusDot>
        <span v-else class="inline switch-label">切换<Icon name="ArrowRight" :size="14"/></span>
      </span>
      <span class="profile-meta">{{sourceLabels[item.source]}} · {{item.nodes.length}} 个节点<span v-if="item.nodeProviders.length"> · {{item.nodeProviders.length}} 个外部节点源</span></span>
      <SubscriptionUsage v-if="item.usage" :usage="item.usage" compact/>
    </SelectableItem>
    <div class="row profile-tools">
      <small v-if="updateState(item.id)" role="status">{{updateState(item.id)}}</small>
      <small v-else>{{updated(item.updated)}} 更新</small>
      <Button v-if="item.source===Source.URL" variant="icon" :aria-label="'更新订阅 '+item.name" title="更新订阅"
        :disabled="!canQueue" :busy="!!updateState(item.id)" @click="refreshSubscription(item)"><Icon name="RefreshCw" :size="15"/></Button>
      <Button variant="icon" :aria-label="'编辑订阅 '+item.name" title="编辑订阅" :disabled="!!state.busy || locked" @click="open(Panel.EDIT,item.id)"><Icon name="Pencil" :size="15"/></Button>
      <Button variant="icon" :aria-label="'删除 '+item.name" title="删除" :disabled="!!state.busy || locked" @click="open(Panel.REMOVE,item.id)"><Icon name="Trash2" :size="15"/></Button>
    </div>
    <Alert v-if="library.updateError[item.id]" class="note profile-error" type="error">{{library.updateError[item.id]}}</Alert>
  </article>
</Card>
</template>
