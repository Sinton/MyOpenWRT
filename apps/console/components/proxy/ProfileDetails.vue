<script setup>
import NodeOption from './NodeOption.vue'
import { Alert, Button, Card, Feedback, Pagination, Search, SettingRow, Skeleton, Tabs } from '@myopenwrt/ui'
import { ref, computed, watch } from 'vue'
import { useDashboard } from '@/stores/dashboard.js'
import { Source, View, Limits } from '@/domain/proxy/profiles.js'
import SubscriptionUsage from './SubscriptionUsage.vue'
const { testNodeSpeed, state, profile, library, locked, mutating, canQueue, probeState, choose, proxyRuntime, probeDelays, nodeDelay } = useDashboard()
const tab = ref(View.SERVERS)
const query = ref('')
const page = ref(1)
const list = computed(() => ({
  [View.SERVERS]: profile.value?.nodes,
  [View.GROUPS]: profile.value?.groups,
  [View.RULES]: profile.value?.rules
}))
const tabs = computed(()=>Object.values(View).map(label=>({label,value:label,count:list.value[label]?.length})))
const placeholder = computed(() => ({
  [View.SERVERS]: '搜索节点或协议', [View.GROUPS]: '搜索策略组', [View.RULES]: '搜索域名、规则类型或策略'
})[tab.value])
const visible = computed(() => {
  const items = list.value[tab.value] ?? []
  const filter = query.value.toLowerCase().trim()
  if (!filter) { return items }
  return items.filter(entry => [entry.name, entry.type, entry.kind, entry.match, entry.target]
    .join(' ').toLowerCase().includes(filter))
})
const pages = computed(() => Math.ceil(visible.value.length / Limits.PAGE))
const sliced = computed(() => visible.value.slice((page.value - 1)*Limits.PAGE, page.value*Limits.PAGE))
watch([tab, profile], () => {
  query.value = ''
  page.value = 1
})
watch(query, () => { page.value = 1 })
const details = computed(() => {
  const item = profile.value
  return [
    ['配置来源',item.source],
    ['配置声明模式',item.mode],
    ['DNS 增强模式',item.dns],
    ['节点协议',[...new Set(item.nodes.map(node => node.type))].join(' / ') || '无内联节点'],
    ['外部节点源',item.nodeProviders.join('、') || '无'],
    ['规则集引用',item.providers.join('、') || '无'],
    ['节点数量', item.nodes.length],['策略组数量',item.groups.length],['规则数量',item.rules.length]
  ]
})
</script>
<template>
<Card v-if="profile" class="profiles-detail" :title="profile.name">
  <Alert v-if="profile.skippedRules" type="warning">{{profile.skippedRules}} 条规则暂不支持，未写入分流配置。</Alert>
  <Tabs label="订阅内容" :options="tabs" v-model="tab"/>
  <template v-if="tab===View.CONFIG">
    <template v-if="profile.source===Source.URL">
      <h3>订阅信息</h3>
      <SubscriptionUsage :usage="profile.usage"/>
    </template>
    <SettingRow v-for="[key,value] in details" :key="key">{{key}}<span>{{value}}</span></SettingRow>
  </template>
  <template v-else>
    <div class="row detail-search">
      <Search v-model="query" :label="placeholder"/>
      <Button v-if="tab===View.SERVERS && proxyRuntime.available && profile.nodes.some(node=>node.supported!==false)"
        variant="secondary" :busy="proxyRuntime.busy==='delay'"
        :disabled="!!state.busy || locked" @click="probeDelays()">
        {{proxyRuntime.busy==='delay' ? '正在测延迟…' : '全部测延迟'}}
      </Button>
    </div>
    <Feedback v-if="!visible.length" block>
      <template v-if="query">没有匹配项</template>
      <template v-else-if="tab===View.SERVERS && profile.nodeProviders.length">节点由 {{profile.nodeProviders.length}} 个外部源提供，尚未加载。</template>
      <template v-else>这份订阅没有提供{{tab}}</template>
    </Feedback>
    <div v-else-if="tab===View.SERVERS" class="nodes">
      <div v-for="node in sliced" :key="node.id" class="node-line">
        <NodeOption :node="node" :delay="nodeDelay(node.id)" :disabled="!!state.busy || mutating"
          :selected="profile.selected===node.id" @click="choose(node)"/>
        <Button v-if="proxyRuntime.probeBatch && node.supported!==false" variant="link"
          :label="'测延迟 '+node.name" :disabled="!canQueue" :busy="!!probeState(node.id)" @click="probeDelays(node.id)">测延迟</Button>
        <Button v-if="state.canTestNode && proxyRuntime.nodeSpeed && node.supported!==false" variant="link"
          :label="'测速 '+node.name" :disabled="mutating" @click="testNodeSpeed(profile.id,node.id)">测速</Button>
      </div>
    </div>
    <div v-else-if="tab===View.GROUPS" class="group-list">
      <article v-for="group in sliced" :key="group.id">
        <div class="row"><strong>{{group.name}}</strong><small>{{group.type}}</small></div>
        <p>{{group.members.join(' · ') || '无内联成员'}}</p>
        <p v-if="group.providers.length">引用节点源 · {{group.providers.join('、')}}</p>
      </article>
    </div>
    <div v-else class="rules">
      <div class="rule rule-title"><span>顺序</span><span>匹配条件</span><span>策略</span></div>
      <div v-for="rule in sliced" :key="rule.order" class="rule">
        <small>{{rule.order}}</small>
        <div><small>{{rule.kind}} {{rule.extra}}</small><p>{{rule.match}}</p></div>
        <span>{{rule.target}}</span>
      </div>
    </div>
    <Pagination :pages="pages" v-model="page"/>
  </template>
</Card>
<Card v-else-if="library.loading" class="profiles-detail">
  <div class="detail-skeleton" aria-hidden="true">
    <Skeleton variant="block" class="detail-title-bone" :animated="!state.reduceMotion"/>
    <Skeleton variant="block" class="detail-tabs-bone" :animated="!state.reduceMotion"/>
    <div class="row detail-search">
      <Skeleton variant="block" class="detail-search-bone" :animated="!state.reduceMotion"/>
      <Skeleton variant="block" class="detail-action-bone" :animated="!state.reduceMotion"/>
    </div>
  </div>
  <Skeleton variant="table" :rows="6" :animated="!state.reduceMotion">正在读取节点列表…</Skeleton>
</Card>
<Card v-else class="profiles-detail">
  <Feedback block>添加订阅后，可查看节点、策略组和分流规则</Feedback>
</Card>
</template>

<style scoped>
.node-line {display:flex;align-items:center;gap:var(--space-3);min-width:0}
.node-line > :not(:first-child) {flex-shrink:0}
.detail-skeleton {display:grid;gap:var(--space-4);margin-bottom:var(--space-4)}
.detail-title-bone {--skeleton-width:140px;--skeleton-height:22px}
.detail-tabs-bone {--skeleton-width:min(100%,260px);--skeleton-height:36px}
.detail-search-bone {flex:1 1 180px;--skeleton-height:var(--control-middle)}
.detail-action-bone {--skeleton-width:108px;--skeleton-height:var(--control-middle)}
</style>
