<script setup>
import { Button, Feedback, Icon, Link, Search } from '@myopenwrt/ui'
import { pageIcons } from '@/domain/navigation.js'
import { computed, ref } from 'vue'
import { useDashboard } from '@/stores/dashboard.js'
import { findTools, luciBase, managementOrigin } from '@/domain/tools/directory.js'
import './directory.css'

const { navigate } = useDashboard()
const props = defineProps({ hidePreview: Boolean })
const query = ref('')
const results = computed(() => findTools(query.value, !props.hidePreview))
const origin = managementOrigin()
const root = luciBase(origin)
</script>
<template>
  <Search v-model="query" label="搜索功能" placeholder="搜索功能，例如 LAN2、端口转发、SSH"/>
  <div class="local-tools" v-if="results.local.length">
    <button v-for="tool in results.local" :key="tool.page" @click="navigate(tool.page)" :aria-label="tool.page">
      <Icon :name="pageIcons[tool.page]"/>{{tool.page}}<small>模拟</small><Icon name="ChevronRight" :size="15"/>
    </button>
  </div>
  <template v-if="results.sections.length">
    <div class="native-entry">
      <div>
        <h3>OpenWrt · LuCI</h3>
        <small v-if="root">真实设备 · {{origin}}</small>
        <small v-else>临时系统菜单参考 · 未设置访问地址</small>
      </div>
      <Link external v-if="root" :href="root" variant="primary">打开完整后台</Link>
    </div>
    <p class="native-note" v-if="root">新标签页将打开真实路由器。请先核对设备，勿使用在线升级或通用固件刷写。</p>
    <section v-for="section in results.sections" :key="section.heading" class="tool-section">
      <h3>{{section.heading}}</h3>
      <div class="tool-grid">
        <template v-for="[label,path] in section.items" :key="path">
          <Link external v-if="root" :href="root+'admin/'+path" variant="plain">{{label}}</Link>
          <span v-else>{{label}}</span>
        </template>
      </div>
    </section>
  </template>
  <Feedback block v-else-if="!results.local.length">未找到匹配的入口
    <template #action><Button variant="link" @click="query=''">显示全部功能</Button></template>
  </Feedback>
</template>
