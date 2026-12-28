<script setup>
import { computed, shallowRef } from 'vue'
import { Button, Card, Feedback, Tabs } from '@myopenwrt/ui'
import { useManagement } from '@/composables/useManagement.js'
import { useDashboard } from '@/stores/dashboard.js'
import { Page } from '@/domain/dashboard.js'
import { AdminPage, NetworkTab, SystemTab, tabOptions } from '@/domain/network/management.js'
import PageSkeleton from '@/components/common/PageSkeleton.vue'
import BackupSettings from '@/components/admin/BackupSettings.vue'
import SettingsReview from '@/components/admin/SettingsReview.vue'
import SystemAdmin from '@/components/admin/SystemAdmin.vue'
import NetworkAdmin from '@/components/admin/NetworkAdmin.vue'
import DiagnosticTools from '@/components/admin/DiagnosticTools.vue'

const props = defineProps({monitor:{type:Object,required:true},page:String,luci:String})
const pages = {
  [Page.SYSTEM]:[AdminPage.SYSTEM,SystemTab,SystemAdmin],
  [Page.NETWORK]:[AdminPage.NETWORK,NetworkTab,NetworkAdmin]
}
const [section,tabs,view] = pages[props.page] ?? [AdminPage.ROUTES,{},DiagnosticTools]
const options = tabOptions(tabs)
const { state, notify } = useDashboard()
const tab = computed({
  get: () => state.adminTabs?.[props.page] ?? options[0]?.value,
  set: value => {
    if (state.adminTabs && props.page in state.adminTabs) {
      state.adminTabs[props.page] = value
    }
  }
})
const review = shallowRef(null)
function preview(settings,request) {
  if (review.value || busy.value) { return }
  review.value={settings,request:{...request,revision:settings.revision}}
}
function applied() {
  review.value=null
  notify('网络配置已保存')
  read()
}
const {data,loading,busy,error,failure,output,read,submit} = useManagement(section,props.monitor,notify)
</script>
<template>
  <div class="row management">
    <Tabs v-if="options.length" v-model="tab" :options="options" :label="page"/>
    <h2 v-else>网络工具</h2>
    <Button variant="icon" label="刷新管理信息" icon="RefreshCw" :busy="loading" :disabled="busy" @click="read"/>
  </div>
  <Card v-if="error">
    <Feedback state="error">{{error}}</Feedback>
  </Card>
  <PageSkeleton v-else-if="loading" :page="page" :network-tab="tab" :system-tab="tab"
    :animated="!state.reduceMotion" status-text="正在读取路由器配置…"/>
  <BackupSettings v-else-if="tab===SystemTab.BACKUP" :monitor="monitor" :temporary="data.rootfs==='initramfs'" :luci="luci" @review="preview"/>
  <component v-else-if="data" :is="view" v-bind="view===NetworkAdmin ? {reviewing:!!review} : {}" @review="preview" :tab="tab" @change-tab="tab=$event" :data="data" :monitor="monitor" :luci="luci" :busy="busy"
    :failure="failure" :submit="submit" :output="output"/>
  <SettingsReview v-if="review" :intent="review" :monitor="monitor" @dismiss="review=null" @applied="applied"/>
</template>
<style scoped>
.management {gap:var(--space-3)}
.management > :first-child {flex:1;min-width:0;margin:0}
.management > :last-child {flex-shrink:0}
</style>
