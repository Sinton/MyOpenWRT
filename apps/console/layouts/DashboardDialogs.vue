<script setup>
import { computed } from 'vue'
import { Modal } from '@myopenwrt/ui'
import { Panel, routerSample } from '@/domain/dashboard.js'
import { useDashboard } from '@/stores/dashboard.js'
import RouterSnapshot from '@/components/monitor/RouterSnapshot.vue'
import NodeSelector from '@/components/proxy/NodeSelector.vue'
import ToolDirectory from '@/components/tools/ToolDirectory.vue'
import SubscriptionDialog from '@/components/proxy/SubscriptionDialog.vue'

defineProps({ deviceMode: Boolean })

const { state } = useDashboard()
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
    <ToolDirectory v-else-if="state.panel===Panel.MORE" :hide-preview="true"/>
    <SubscriptionDialog v-else-if="subscriptionDialog"/>
    <RouterSnapshot v-else-if="state.panel===Panel.SNAPSHOT && routerSample" :sample="routerSample"/>
  </Modal>
</template>
<style scoped>
.snapshot {width:min(620px,94vw);max-height:90dvh}
</style>
