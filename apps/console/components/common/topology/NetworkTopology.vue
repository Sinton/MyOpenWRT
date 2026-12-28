<script setup>
import { Card, Icon } from '@myopenwrt/ui'
import './network.css'
import NetworkLink from './NetworkLink.vue'
import NetworkNode from './NetworkNode.vue'
import InternetArt from './InternetArt.vue'
import RouterArt from './RouterArt.vue'
import MeshArt from './MeshArt.vue'
import WiredLanArt from './WiredLanArt.vue'
import { Peer } from '@/domain/network/topology.js'

defineProps({ network:{type:Object,required:true} })
defineEmits(['internet','router','peer','link','diagnose'])
</script>
<template>
  <Card class="topology" title="网络拓扑">
    <template #heading><slot/></template>
    <template #actions>
      <span class="uptime"><Icon name="Clock3" :size="15"/>已运行 <b>{{network.uptime}}</b></span>
    </template>
    <div class="network">
      <NetworkNode label="互联网" :detail="network.internet" @click="$emit('internet')"><InternetArt/></NetworkNode>
      <NetworkLink :port="network.wan" @click="$emit('link',network.wan); $emit('diagnose')"/>
      <NetworkNode :label="network.name" :detail="network.address" @click="$emit('router')"><RouterArt/></NetworkNode>
      <NetworkLink :port="network.lan" @click="$emit('link',network.lan); $emit('diagnose')"/>
      <NetworkNode :label="network.peer.name" :detail="network.peer.detail" @click="$emit('peer')">
        <MeshArt v-if="network.peer.kind===Peer.MESH"/>
        <WiredLanArt v-else/>
      </NetworkNode>
    </div>
  </Card>
</template>
