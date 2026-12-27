<script setup>
import { computed, reactive, ref } from 'vue'
import { ActionBar, Alert, Button, Card, Disclosure, FormItem, Input, Modal, SettingRow, StatusDot, Switch } from '@myopenwrt/ui'
import { AdminAction, radioBands, securityModes, wifiError } from '@/domain/network/management.js'
import { useDashboard } from '@/stores/dashboard.js'
import { Page } from '@/domain/dashboard.js'
import MacAddress from '@/components/common/MacAddress.vue'

const props = defineProps({radio:{type:Object,required:true},revision:String,busy:Boolean,secured:Boolean,submit:Function})
const {navigate} = useDashboard()
const profile = props.radio.profile
const band = radioBands[props.radio.band] ?? props.radio.id
const running = computed(()=>props.radio.up && props.radio.accessPoints.length>0)
const form = reactive({enabled:profile?.enabled ?? false,ssid:profile?.ssid ?? '',password:''})
const expanded = ref(false)
const confirm = ref(false)
const checked = ref(false)
const error = computed(()=>checked.value ? wifiError(form,profile) : '')
const dirty = computed(()=>form.enabled!==profile.enabled || (form.enabled && (form.ssid!==profile.ssid || !!form.password)))
const encryption = computed(()=>profile.encryption==='none' ? securityModes.psk2 : securityModes[profile.encryption])
function reset() {
  Object.assign(form,{enabled:profile.enabled,ssid:profile.ssid,password:''})
  checked.value=false
}
function toggle(open) {
  expanded.value=open
  if (!open) { reset() }
}
function review() {
  checked.value=true
  if (!dirty.value || error.value || props.busy || (form.enabled && !props.secured)) { return }
  confirm.value=true
}
async function apply() {
  if (!confirm.value || props.busy) { return }
  confirm.value=false
  const request={id:props.radio.id,revision:props.revision,enabled:form.enabled}
  if (form.enabled) { Object.assign(request,{ssid:form.ssid,password:form.password}) }
  form.password=''
  checked.value=false
  await props.submit(AdminAction.WIRELESS,request)
}
</script>
<template>
  <Card :title="band">
    <template #actions>
      <StatusDot v-if="running" tone="positive">已启用 · 信道 {{radio.channel}}</StatusDot>
      <small v-else>未启用接入点</small>
    </template>
    <SettingRow label="无线 MAC 地址"><MacAddress :value="radio.mac" :label="band+' MAC 地址'"/></SettingRow>
    <template v-for="ap in radio.accessPoints" :key="ap.bssid || ap.ssid">
      <SettingRow :label="ap.ssid" :value="securityModes[ap.encryption] || ap.encryption"/>
      <SettingRow v-if="ap.bssid" label="接入点 BSSID"><MacAddress :value="ap.bssid" :label="band+' BSSID'"/></SettingRow>
    </template>
    <Disclosure v-if="profile && radio.writable" :model-value="expanded" :disabled="busy" :label="'配置 '+band"
      :summary="profile.enabled ? '已配置开启':'已配置关闭'" @update:model-value="toggle">
      <form class="stack" autocomplete="off" @submit.prevent="review">
        <SettingRow label="启用接入点">
          <Switch :label="'启用 '+band" :checked="form.enabled" :disabled="busy" @toggle="form.enabled=$event"/>
        </SettingRow>
        <template v-if="form.enabled">
          <SettingRow label="加密方式" :value="encryption"/>
          <FormItem label="Wi-Fi 名称" v-slot="{control}">
            <Input v-bind="control" v-model="form.ssid" :disabled="busy" autocomplete="off"/>
          </FormItem>
          <FormItem label="Wi-Fi 密码" v-slot="{control}">
            <Input v-bind="control" v-model="form.password" :disabled="busy" type="password" autocomplete="new-password"
              :placeholder="profile.hasKey ? '留空保留原密码':'8～63 位英文、数字或半角符号'"/>
          </FormItem>
          <Alert v-if="!secured" type="warning">开启前请先设置管理员密码。
            <template #action><Button variant="link" @click="navigate(Page.SYSTEM)">前往设置</Button></template>
          </Alert>
        </template>
        <Alert v-if="error" type="error">{{error}}</Alert>
        <ActionBar>
          <Button v-if="dirty" variant="link" :disabled="busy" @click="reset">撤销修改</Button>
          <Button type="submit" variant="primary" :busy="busy" :disabled="!dirty || (form.enabled && !secured)">保存无线设置</Button>
        </ActionBar>
      </form>
    </Disclosure>
  </Card>
  <Modal v-if="confirm" :title="'确认修改 '+band" :busy="busy" @dismiss="confirm=false">
    <p>{{form.enabled ? form.ssid+' · '+encryption : '关闭此频段的接入点'}}。连接此频段的设备可能断开。</p>
    <template #footer>
      <Button @click="confirm=false">取消</Button>
      <Button variant="primary" :busy="busy" @click="apply">确认应用</Button>
    </template>
  </Modal>
</template>
<style scoped>
form {gap:var(--space-3)}
form > :last-child {margin-top:var(--space-1)}
</style>
