<script setup>
import { computed } from 'vue'
import { Progress, SettingRow } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { usageSummary } from '@/domain/proxy/usage.js'

const props = defineProps({ usage: Object, compact: Boolean })
const { now } = useDashboard()
const stats = computed(() => usageSummary(props.usage, now.value))
</script>
<template>
  <template v-if="compact">
    <span v-if="stats.hasUsage" class="row profile-meta"><span>已用 {{stats.used}}</span><span>总量 {{stats.total}}</span></span>
    <Progress compact v-if="stats.percent!==null" label="订阅已用流量比例" :value="stats.percent"/>
    <span v-if="stats.hasExpiry" class="row profile-meta" :class="{warn:stats.expired}">
      <span>{{stats.expired ? '已到期' : '到期'}}</span><time>{{stats.expiry}}</time>
    </span>
  </template>
  <dl v-else class="subscription-usage">
    <SettingRow><dt>已用 / 总流量</dt><dd>{{stats.used}} / {{stats.total}}</dd></SettingRow>
    <SettingRow><dt>剩余流量</dt><dd>{{stats.remaining}}</dd></SettingRow>
    <SettingRow><dt>上传 / 下载</dt><dd>{{stats.upload}} / {{stats.download}}</dd></SettingRow>
    <SettingRow><dt>到期时间</dt><dd :class="{warn:stats.expired}">{{stats.expiry}}</dd></SettingRow>
  </dl>
</template>
<style scoped>
.subscription-usage {margin:0}
dd {margin:0;text-align:right;color:var(--secondary)}
dd.warn {color:var(--warning)}
</style>
