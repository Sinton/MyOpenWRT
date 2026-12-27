<script setup>
import NodeOption from './NodeOption.vue'
import { Pagination } from '@myopenwrt/ui'
import { useDashboard } from '@/stores/dashboard.js'
import { ref, computed } from 'vue'
import { Limits } from '@/domain/proxy/profiles.js'

const { state, choose, profile, nodeDelay, mutating } = useDashboard()
const page = ref(1)
const nodes = computed(() => profile.value?.nodes ?? [])
const pages = computed(() => Math.ceil(nodes.value.length / Limits.PAGE))
const sliced = computed(() => nodes.value.slice((page.value - 1) * Limits.PAGE, page.value * Limits.PAGE))
</script>
<template>
  <div class="nodes">
    <NodeOption v-for="node in sliced" :key="node.id" :node="node" :delay="nodeDelay(node.id)"
      :disabled="!!state.busy || mutating" :selected="profile.selected===node.id" @click="choose(node)"/>
  </div>
  <Pagination :pages="pages" v-model="page"/>
</template>
<style scoped>
.nodes {margin-top:var(--space-4);display:grid;gap:9px}
</style>
