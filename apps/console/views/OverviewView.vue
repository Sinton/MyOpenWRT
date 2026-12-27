<script setup>
import PreviewTopology from '@/components/common/topology/PreviewTopology.vue'
import PreviewTraffic from '@/components/traffic/PreviewTraffic.vue'
import ProxyService from '@/components/common/ProxyService.vue'
import SystemStatus from '@/components/common/SystemStatus.vue'
</script>
<template>
<PreviewTopology/>
<div class="split"><PreviewTraffic/><ProxyService/></div>
<div class="split"><SystemStatus show-resources show-ports/></div>
</template>
