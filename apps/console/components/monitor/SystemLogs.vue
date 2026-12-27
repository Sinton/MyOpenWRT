<script setup>
import { computed, ref, watch } from 'vue'
import { Button, Card, Dropdown, Feedback, FilterChip, Link, Pagination, Search, Segmented, Skeleton, Switch } from '@myopenwrt/ui'
import { AUTO_REFRESH_SECONDS } from '@/composables/useSystemLogs.js'
import { useDashboard } from '@/stores/dashboard.js'
import { clockTime } from '@/domain/monitor/telemetry.js'
import { countAlerts, filterLogEntries, formatLogsForCopy, LOG_PAGE_SIZE, LogCategory, logCategoryOptions,
  LogTab, logTabOptions } from '@/domain/monitor/logs.js'
import { copyMessage, matchingMessages, messageTypes } from '@/domain/monitor/messages.js'
import LogStream from './LogStream.vue'
import LinkEvents from './LinkEvents.vue'
import MessageList from './MessageList.vue'

const props = defineProps({events:{type:Array,default:()=>[]},luci:String,stamp:String,readOnly:Boolean})
const tab = defineModel('tab',{type:String,required:true})
const {center,notify} = useDashboard()
const category = ref(LogCategory.ALL)
const alertsOnly = ref(false)
const expanded = ref('')
const newestFirst = ref(true)
const query = ref('')
const page = ref(1)
const copying = ref(false)
const inbox = computed(()=>tab.value===LogTab.INBOX)
const entries = computed(()=>center.logs[tab.value] ?? [])
const kernel = computed(()=>tab.value===LogTab.KERNEL)
const tabReady = computed(()=>{
  if (tab.value===LogTab.EVENTS) { return true }
  if (inbox.value) {
    return Object.hasOwn(center.logs,LogTab.SYSLOG) && Object.hasOwn(center.logs,LogTab.KERNEL)
  }
  return Object.hasOwn(center.logs,tab.value)
})
const hasFilters = computed(()=>category.value!==LogCategory.ALL || query.value || alertsOnly.value)
const options = computed(()=>inbox.value ? messageTypes : logCategoryOptions)

function reset() {
  category.value = LogCategory.ALL
  alertsOnly.value = false
  query.value = ''
  page.value = 1
  expanded.value = ''
}
watch(tab,reset)
watch([category,query,alertsOnly,newestFirst],()=>{
  page.value = 1
  expanded.value = ''
},{flush:'sync'})
watch(page,()=>{ expanded.value='' })
watch(()=>center.focusKey,key=>{
  if (key===null) { return }
  reset()
  if (!key) { center.focusKey=null }
},{immediate:true,flush:'sync'})
const matches = computed(()=>{
  if (inbox.value) {
    return matchingMessages(center.messages,category.value,query.value)
  }
  return filterLogEntries(entries.value,{category:category.value,query:query.value,newestFirst:newestFirst.value})
})
const alertCount = computed(()=>countAlerts(matches.value))
const filtered = computed(()=>alertsOnly.value ? matches.value.filter(entry=>entry.isAlert) : matches.value)
const pages = computed(()=>Math.ceil(filtered.value.length/LOG_PAGE_SIZE))
const paged = computed(()=>filtered.value.slice((page.value-1)*LOG_PAGE_SIZE,page.value*LOG_PAGE_SIZE))
watch(pages,count=>{ page.value=Math.max(1,Math.min(count || 1,page.value)) })
watch([()=>center.focusKey,filtered],([key])=>{
  if (!key) { return }
  const index = filtered.value.findIndex(entry=>entry.key===key)
  if (index>=0) { page.value=Math.floor(index/LOG_PAGE_SIZE)+1 }
},{immediate:true,flush:'sync'})
const total = computed(()=>inbox.value ? center.messages.length : entries.value.length)
const luciLogHref = computed(()=>{
  if (!props.luci || inbox.value) { return '' }
  return props.luci + (kernel.value ? 'admin/status/logs/dmesg' : 'admin/status/logs/syslog')
})
const summary = computed(()=>{
  const count = filtered.value.length
  const text = count===total.value ? '共 '+count+' 条' : '显示 '+count+' / '+total.value+' 条'
  return center.captured ? text+' · 更新于 '+clockTime(center.captured) : text
})
async function copyFiltered() {
  if (copying.value || !filtered.value.length) { return }
  copying.value = true
  try {
    await copyMessage(formatLogsForCopy(filtered.value),notify,'已复制 '+filtered.value.length+' 条日志')
  } finally {
    copying.value = false
  }
}
</script>
<template>
  <Card class="message-center">
    <div class="row heading">
      <Segmented class="log-tabs" inline label="日志视图" :options="logTabOptions" v-model="tab"/>
      <div v-if="tab!==LogTab.EVENTS" class="inline actions-bar">
        <div v-if="!inbox" class="inline log-tools">
          <Button variant="icon" icon="ArrowDownUp" :label="newestFirst ? '最新在前' : '时间正序'"
            :title="newestFirst ? '最新在前，切换时间正序' : '时间正序，切换最新在前'" @click="newestFirst=!newestFirst"/>
          <Button variant="icon" icon="Copy" label="复制" title="复制筛选结果" :disabled="!filtered.length || copying" @click="copyFiltered"/>
        </div>
        <span class="interval">自动刷新 · {{AUTO_REFRESH_SECONDS}} 秒</span>
        <Switch :label="'自动刷新日志，每 '+AUTO_REFRESH_SECONDS+' 秒'" :checked="center.autoRefresh" @toggle="center.autoRefresh=$event"/>
        <Button variant="icon" icon="RefreshCw" label="刷新" title="刷新" :busy="center.loading" @click="center.reload"/>
      </div>
    </div>
    <template v-if="tab!==LogTab.EVENTS">
      <div class="toolbar">
        <Search class="log-search" control-size="middle" v-model="query" :label="inbox ? '搜索事件' : '搜索日志'" :placeholder="inbox ? '搜索事件、网口或服务' : '搜索进程、网口或日志'"/>
        <Dropdown control-size="middle" v-if="!kernel" label="日志分类" :options="options" v-model="category"/>
        <FilterChip v-model="alertsOnly" :count="alertCount" aria-label="仅看警告 / 错误">警告 / 错误</FilterChip>
        <small v-if="!center.error && tabReady" class="summary">{{summary}}</small>
      </div>
      <Feedback v-if="center.error" state="error">{{center.error}}
        <template #action><Button variant="link" :disabled="center.loading" @click="center.reload">重试</Button></template>
      </Feedback>
      <Skeleton v-else-if="!tabReady" variant="table" :rows="6">正在读取…</Skeleton>
      <Feedback v-else-if="!filtered.length">
        {{hasFilters ? '没有符合条件的记录' : '暂无记录'}}
        <template v-if="hasFilters" #action><Button variant="link" @click="reset">清除筛选</Button></template>
      </Feedback>
      <MessageList v-else-if="inbox && paged.length" :items="paged" v-model:expanded="expanded" :read-only="readOnly"/>
      <LogStream v-else-if="paged.length" :entries="paged" v-model:expanded="expanded"/>
      <div v-if="pages>1 || luciLogHref" class="row log-footer">
        <Pagination v-model="page" :pages="pages"/>
        <Link external v-if="luciLogHref" :href="luciLogHref">LuCI 原始日志</Link>
      </div>
    </template>
    <LinkEvents v-else :records="events" :luci="luci" :stamp="stamp" embedded/>
  </Card>
</template>
<style scoped>
.message-center {display:grid;gap:var(--space-4);grid-template-columns:minmax(0,1fr)}
.heading,.toolbar,.actions-bar {flex-wrap:wrap}
.heading {gap:var(--space-3)}
.log-tabs {width:min(100%,440px);margin:0}
.actions-bar {margin-left:auto;color:var(--muted);font-size:var(--text-caption)}
.toolbar {display:flex;align-items:center;gap:var(--space-2)}
.log-search {width:min(100%,310px)}
.summary {margin-left:auto;font-size:var(--text-caption)}
.log-footer {flex-wrap:wrap;gap:var(--space-3)}
.log-footer :deep(.pagination) {margin-top:0;flex:1 1 220px}
.log-footer > :only-child:not(.pagination) {margin-left:0}
@media(max-width:1080px) {
  .summary {display:none}
}
@media(max-width:770px) {
  .message-center {gap:var(--space-3)}
  .heading {gap:var(--space-2)}
  .log-tabs {width:100%}
  .actions-bar {width:100%;gap:var(--space-1);margin-left:0;justify-content:flex-end}
  .log-tools {margin-right:auto;gap:var(--space-1)}
  .log-search {width:100%}
}
</style>
