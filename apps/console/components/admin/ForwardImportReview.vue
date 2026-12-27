<script setup>
import { computed } from 'vue'
import { Alert, Tag } from '@myopenwrt/ui'
import { ruleText } from '@/domain/network/configuration.js'

const props = defineProps({ changes: { type: Object, required: true } })
const entries = computed(() => {
  const { added, updated, removed, unchanged } = props.changes
  return [
    ...removed.map(row => ({ row, label: '删除', tone: 'danger' })),
    ...updated.map(change => ({ ...change, label: '更新', tone: 'info' })),
    ...added.map(row => ({ row, label: '新增', tone: 'positive' })),
    ...unchanged.map(row => ({ row, label: '不变', tone: 'neutral' }))
  ]
})
const exposures = computed(() => {
  const { added, updated } = props.changes
  return added.filter(row => row.enabled).length + updated.filter(({ original, row }) =>
    row.enabled && (!original.enabled || original.address !== row.address || original.internal !== row.internal)).length
})
function describe(row) {
  return ruleText(row) + (row.enabled ? ' · 启用' : ' · 停用')
}
</script>
<template>
  <div class="counts">
    <span>新增 {{changes.added.length}}</span><span>更新 {{changes.updated.length}}</span>
    <span :class="{danger:changes.removed.length}">删除 {{changes.removed.length}}</span>
    <span>不变 {{changes.unchanged.length}}</span>
  </div>
  <div class="batch-rules" role="region" aria-label="转发规则变更明细" tabindex="0">
    <div v-for="entry in entries" :key="entry.row.proto+entry.row.external" class="change">
      <Tag :tone="entry.tone">{{entry.label}}</Tag>
      <div>
        <strong>{{entry.row.name}}</strong>
        <small v-if="entry.original">原配置 · {{entry.original.name}} · {{describe(entry.original)}}</small>
        <div>{{describe(entry.row)}}</div>
      </div>
    </div>
  </div>
  <Alert v-if="exposures" type="warning">{{exposures}} 条规则将允许上游网络访问新的目标服务，请确认访问权限。</Alert>
</template>
<style scoped>
.counts,.change {display:flex;gap:var(--space-3);padding-block:var(--space-2);font-size:var(--text-label)}
.counts {color:var(--secondary);flex-wrap:wrap;border-bottom:1px solid var(--line)}
.danger {color:var(--danger)}
.batch-rules {border-bottom:1px solid var(--line);margin-bottom:var(--space-3);min-height:0;overflow:auto;overscroll-behavior:contain}
.change {align-items:baseline;line-height:1.7;overflow-wrap:anywhere}
.change+.change {border-top:1px solid var(--line)}
.change small {display:block}
</style>
