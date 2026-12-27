<script setup>
import { Button, Icon } from '@myopenwrt/ui'
import { computed } from 'vue'
import { useDashboard } from '@/stores/dashboard.js'
import { Page, Panel, routerSample } from '@/domain/dashboard.js'
import NetworkTopology from './NetworkTopology.vue'
import { previewNetwork } from '@/domain/network/topology.js'

const props = defineProps({protocol:String,connected:{type:Boolean,default:undefined}})
const { state, open, navigate, online, uptime, ports } = useDashboard()
const network = computed(() => previewNetwork(ports.value, uptime.value, props.protocol ?? state.settings.protocol, props.connected ?? online.value))
</script>
<template>
  <NetworkTopology :network="network" @internet="navigate(Page.WAN)" @router="navigate(Page.SYSTEM)"
    @diagnose="navigate(Page.DIAG)" @peer="open(Panel.MESH)">
    <Button v-if="routerSample" variant="link" :disabled="!!state.busy" aria-haspopup="dialog" @click="open(Panel.SNAPSHOT)">
      {{Panel.SNAPSHOT}}<Icon name="ChevronRight" :size="14"/>
    </Button>
  </NetworkTopology>
</template>
