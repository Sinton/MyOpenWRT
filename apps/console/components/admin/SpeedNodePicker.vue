<script setup>
import { computed, ref, watch } from 'vue'
import { Button, Dialog, Dropdown, Icon, Feedback, Pagination, Search } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { Limits } from '@/domain/proxy/profiles.js'
import NodeOption from '../proxy/NodeOption.vue'

const props = defineProps({ profile: Object, node: Object, disabled: Boolean })
const emit = defineEmits(['selectProfile','selectNode'])
const { state, proxyRuntime, nodeDelay } = useDashboard()
const open = ref(false)
const query = ref('')
const page = ref(1)
const profileOptions = computed(() => state.profiles.map(({ id, name }) => ({ value: id, label: name })))
const selected = computed({
  get: () => props.profile?.id ?? '',
  set: value => emit('selectProfile', value)
})
const matches = computed(() => {
  const filter = query.value.trim().toLowerCase()
  return (props.profile?.nodes ?? []).filter(item => (item.name + ' ' + item.type).toLowerCase().includes(filter))
})
const pages = computed(() => Math.ceil(matches.value.length / Limits.PAGE))
const items = computed(() => matches.value.slice((page.value - 1) * Limits.PAGE, page.value * Limits.PAGE))
function delay(item) {
  const value = props.profile?.id === state.currentId ? nodeDelay(item.id) : { text: '', cls: '' }
  if (props.profile?.id === proxyRuntime.profileId && item.id === proxyRuntime.selectedNodeId) {
    return { ...value, text: '使用中 ' + value.text }
  }
  return value
}
function pick(item) {
  emit('selectNode', item.id)
  open.value = false
}
watch(open, () => { query.value = '' })
watch([open, query, () => props.profile], () => { page.value = 1 })
</script>
<template>
  <div v-if="state.profiles.length" class="speed-picker">
    <Dropdown v-model="selected" label="测速订阅" :options="profileOptions"
      control-size="middle" block :disabled="disabled"/>
    <Button class="pick-node" label="选择测速节点" :disabled="disabled || !profile?.nodes.length" @click="open=true">
      <span>{{node?.name ?? '选择节点'}}</span>
      <small v-if="node">{{delay(node).text}}</small>
      <Icon name="ChevronDown" :size="15"/>
    </Button>
    <Dialog v-model:open="open" title="选择测速节点">
      <Search v-model="query" label="搜索节点或协议"/>
      <div class="speed-nodes">
        <NodeOption v-for="item in items" :key="item.id" :node="item" :selected="node?.id===item.id"
          :delay="delay(item)" :disabled="disabled" @click="pick(item)"/>
        <Feedback v-if="!items.length">没有匹配的节点</Feedback>
      </div>
      <Pagination :pages="pages" v-model="page"/>
    </Dialog>
  </div>
</template>
<style scoped>
.speed-picker {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:var(--space-3)}
.pick-node {min-width:0;width:100%;height:var(--control-middle);font-size:var(--text-label)}
.pick-node span {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:auto}
.pick-node small {white-space:nowrap;color:var(--secondary)}
.speed-nodes {display:grid;gap:var(--space-2);margin-block:var(--space-3)}
@media(max-width:560px) {
  .speed-picker {grid-template-columns:minmax(0,1fr);gap:var(--space-2)}
}
</style>
