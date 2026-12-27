<script setup>
import { computed, ref, watch } from 'vue'
import { Button, Card, Icon, Link, Pagination, Table } from '@myopenwrt/ui'
import { LOG_PAGE_SIZE } from '@/domain/monitor/logs.js'
import { duration } from '@/domain/monitor/telemetry.js'

const props = defineProps({ records:{type:Array,required:true}, embedded:Boolean, overview:Boolean, luci:String, stamp:String })
defineEmits(['expand'])
const RECENT_EVENTS = 3
const page = ref(1)
const pages = computed(() => props.overview ? 1 : Math.ceil(props.records.length / LOG_PAGE_SIZE))
watch(pages, count => { page.value = Math.max(1, Math.min(count || 1, page.value)) })
const events = computed(() => {
  if (props.overview) {
    return props.records.slice(0, RECENT_EVENTS)
  }
  return props.records.slice((page.value - 1) * LOG_PAGE_SIZE, page.value * LOG_PAGE_SIZE)
})
</script>
<template>
  <component :is="embedded ? 'section' : Card">
    <div class="row"><h2>链路事件</h2>
      <Button v-if="overview && events.length" variant="link" @click="$emit('expand')">全部<Icon name="ChevronRight" :size="14"/></Button>
      <Link external v-else-if="!overview && luci" :href="luci+'admin/status/logs/dmesg'">内核日志</Link>
    </div>
    <Table label="链路事件" v-if="events.length" compact :columns="['开机后', '网口', '状态']">
      <tr v-for="event in events" :key="[event.elapsed,event.port,event.connected].join('-')">
        <td>{{duration(event.elapsed)}}</td><td>{{event.port}}</td>
        <td :class="event.connected ? 'running' : 'warn'">{{event.connected ? '已连接' : '已断开'}}</td>
      </tr>
    </Table>
    <p v-else class="note">暂无链路事件</p>
    <Pagination v-if="!overview" v-model="page" :pages="pages"/>
    <small v-if="stamp" class="card-stamp">{{stamp}}</small>
  </component>
</template>
<style scoped>
a {text-decoration:none}
.card-stamp {display:block;margin-top:var(--space-3)}
</style>
