<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { Button, Collapse, CollapseItem, Icon, Tag } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { copyMessage, messageDay, messageTime, Source, toneLabels } from '@/domain/monitor/messages.js'
import { LogTab } from '@/domain/monitor/logs.js'
import { LivePage } from '@/domain/navigation.js'
import { Page } from '@/domain/dashboard.js'
import MessageSummary from './MessageSummary.vue'
import AnsiText from './AnsiText.vue'

const props = defineProps({items:{type:Array,required:true},readOnly:Boolean})
const {center,now,openLogs,navigate,notify} = useDashboard()
const expanded = defineModel('expanded',{type:String,required:true})
const list = ref(null)
const groups = computed(()=>{
  const result = new Map()
  for (const entry of props.items) {
    const day = messageDay(entry.time,now.value)
    if (!result.has(day)) { result.set(day,[]) }
    result.get(day).push(entry)
  }
  return result
})
function related(entry) {
  if ([Source.PROXY,Source.SUBSCRIPTION].includes(entry.category) && !props.readOnly) { return Page.PROXY }
  if (entry.category===Source.RESOURCES) { return LivePage.SYSTEM }
  if (entry.category===Source.LINK) { return LivePage.PORTS }
  if (entry.source===LogTab.KERNEL) { return '内核日志' }
  return '系统日志'
}
function visit(entry) {
  const page = related(entry)
  if ([LivePage.SYSTEM,LivePage.PORTS,Page.PROXY].includes(page)) { navigate(page) }
  else { openLogs(entry.source===LogTab.KERNEL ? LogTab.KERNEL : LogTab.SYSLOG) }
}
function stamp(entry) {
  return entry.time ? new Date(entry.time).toLocaleDateString('zh-CN')+' '+messageTime(entry.time) : '时间未知'
}
watch(()=>center.focusKey,async key=>{
  if (!key) { return }
  expanded.value = key
  center.focusKey = null
  await nextTick()
  list.value?.focusActive()
},{immediate:true})
</script>
<template>
  <Collapse ref="list" v-model="expanded" class="feed">
    <section v-for="[day,rows] in groups" :key="day">
      <h2>{{day}} <small>{{rows.length}}</small></h2>
      <article v-for="entry in rows" :key="entry.key">
        <CollapseItem :name="entry.key">
          <template #header="{expanded:open}"><MessageSummary :entry="entry" :expanded="open"/></template>
          <div class="detail">
            <div class="inline metadata">
              <Tag :tone="entry.tone">{{toneLabels[entry.tone]}}</Tag>
              {{entry.origin}} · {{entry.tag}} <time>{{stamp(entry)}}</time>
            </div>
            <p v-if="entry.advice">{{entry.advice}}</p>
            <small>{{entry.source===LogTab.SYSLOG || entry.source===LogTab.KERNEL ? '日志原文' : '事件详情'}}</small>
            <pre><AnsiText v-if="entry.segments?.length" :segments="entry.segments"/><template v-else>{{entry.body}}</template></pre>
            <div class="inline">
              <Button variant="link" icon="Copy" :size="15" @click="copyMessage(entry.body,notify,'已复制内容')">复制内容</Button>
              <Button variant="link" @click="visit(entry)">{{related(entry)}}<Icon name="ChevronRight" :size="14"/></Button>
            </div>
          </div>
        </CollapseItem>
      </article>
    </section>
  </Collapse>
</template>
<style scoped>
h2 {font-size:var(--text-label);color:var(--secondary);display:flex;gap:var(--space-2);align-items:center;padding:var(--space-3) 0}
h2::after {content:'';height:1px;flex:1;background:var(--line)}
article+article {border-top:1px solid var(--line)}
.detail {padding:var(--space-4);background:var(--pale);border-radius:var(--radius-control);margin:var(--space-1) 0 var(--space-3)}
.detail .inline {flex-wrap:wrap;gap:var(--space-4)}
.detail .metadata {gap:var(--space-2);color:var(--secondary);font-size:var(--text-caption)}
time {color:var(--muted)}
.detail p {margin:var(--space-3) 0;line-height:1.7}
.detail>small {display:block;margin-top:var(--space-3)}
pre {white-space:pre-wrap;overflow-wrap:anywhere;font-size:var(--text-label);line-height:1.7;margin:var(--space-1) 0 var(--space-4)}
</style>
