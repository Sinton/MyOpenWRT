<script setup>
import { shallowRef, watch } from 'vue'
import { Button, Feedback, Icon, Popover, Skeleton } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import MessageSummary from './MessageSummary.vue'

const RECENT_COUNT = 6
const {center,now} = useDashboard()
const recent = shallowRef(null)
// Take one snapshot after both log sources settle. Background samples must not reorder an open menu.
watch([()=>center.popover,()=>center.loading],([open,loading])=>{
  if (!open) { recent.value = null }
  else if (!loading && !recent.value) { recent.value = center.messages.slice(0,RECENT_COUNT) }
},{flush:'post'})
function retry() {
  recent.value = null
  center.reload()
}
</script>
<template>
  <Popover v-model="center.popover" label="最近事件">
    <template #trigger>
      <Icon name="ScrollText" :size="20"/>
    </template>
    <div class="recent">
      <Feedback v-if="center.error" state="error">{{center.error}}
        <template #action><Button variant="link" @click="retry">重试</Button></template>
      </Feedback>
      <Skeleton v-if="!recent" variant="lines" :rows="4" class="recent-skeleton">正在读取事件…</Skeleton>
      <Feedback v-else-if="!center.error && !recent.length">暂无事件</Feedback>
      <MessageSummary v-for="entry in recent" :key="entry.key" :entry="entry"
        :now="now" compact @click="center.openCenter(entry)"/>
    </div>
    <Button variant="link" class="all" @click="center.openCenter()">查看全部事件<Icon name="ChevronRight" :size="15"/></Button>
  </Popover>
</template>
<style scoped>
.recent {padding:var(--space-2)}
.recent-skeleton {padding:var(--space-3)}
.all {width:100%;justify-content:center;padding:var(--space-4);border-top:1px solid var(--line)}
</style>
