<script setup>
import { computed } from 'vue'
import { Modal } from '@myopenwrt/ui'
import { Panel } from '@/domain/dashboard.js'
import { useDashboard } from '@/stores/dashboard.js'
import NodeSelector from '@/components/proxy/NodeSelector.vue'
import ToolDirectory from '@/components/tools/ToolDirectory.vue'
import SubscriptionDialog from '@/components/proxy/SubscriptionDialog.vue'
import PreviewDialogs from './PreviewDialogs.vue'

defineProps({ deviceMode: Boolean })

const { state } = useDashboard()
const deviceOnly = import.meta.env.MODE === 'firmware' || import.meta.env.MODE === 'device'
const PreviewModalBody = deviceOnly ? null : PreviewDialogs
const subscriptionDialog = computed(() => [Panel.ADD, Panel.REMOVE, Panel.EDIT].includes(state.panel))

function dismiss() {
  if (!state.busy) {
    state.panel = null
  }
}
</script>
<template>
  <Modal :title="state.panel" :busy="!!state.busy" @dismiss="dismiss"
    :class="{directory:state.panel===Panel.MORE, snapshot:state.panel===Panel.SNAPSHOT}">
    <NodeSelector v-if="state.panel===Panel.NODES"/>
    <ToolDirectory v-else-if="state.panel===Panel.MORE" :hide-preview="deviceMode"/>
    <SubscriptionDialog v-else-if="subscriptionDialog"/>
    <component v-else-if="PreviewModalBody && state.panel" :is="PreviewModalBody" :dismiss="dismiss"/>
  </Modal>
</template>
<style scoped>
.snapshot {width:min(620px,94vw);max-height:90dvh}
</style>
