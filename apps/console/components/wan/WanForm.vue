<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ActionBar, Button, Disclosure, FormItem, Icon, Input, Segmented, SettingRow, Switch } from '@myopenwrt/ui'
import { Protocol } from '@/domain/dashboard.js'
import { WAN_LIMITS, maxMtu, protocols, validateWan } from '@/domain/network/wan.js'

const props = defineProps({saved:{type:Object,required:true},disabled:Boolean,preview:Boolean})
const emit = defineEmits(['apply','protocol'])
const form = reactive({...props.saved,password:''})
const expanded = ref(false)
const formElement = ref(null)
const advancedFields = ['mtu','dns','peerDns']
const dialFields = ['service','keepalive','ipv6']
const validated = ref(false)
const fixed = computed(()=>form.protocol===Protocol.STATIC)
const staticFields = [
  ['address','IPv4 地址','上游分配的 IP'],['prefix','前缀长度','例如 24'],['gateway','默认网关','上游网关地址']
]
const ppp = computed(()=>form.protocol===Protocol.PPP)
const keepPassword = computed(()=>props.saved.hasPassword && form.username.trim()===props.saved.username)
const errors = computed(()=>validated.value ? validateWan(form,props.saved) : {})
const dirty = computed(()=>Boolean(form.password || Object.keys(props.saved).some(key=>form[key]!==props.saved[key])))
const advancedSummary = computed(()=>{
  const fields = [...advancedFields]
  if (ppp.value) { fields.push(...dialFields) }
  else if (props.preview) { fields.push('ipv6') }
  if (fields.some(key=>errors.value[key])) { return '请检查设置' }
  if (fields.some(key=>form[key]!==props.saved[key])) { return '已修改' }
  let dns = '自动'
  if (!form.peerDns) { dns = '手动' }
  else if (form.dns) { dns = '自动 + 手动' }
  return 'MTU '+(form.mtu || '自动')+' · DNS '+dns
})
async function toggleAdvanced(open) {
  expanded.value = open
  if (open) {
    await nextTick()
    formElement.value?.querySelector('[type=submit]')?.scrollIntoView({block:'nearest'})
  }
}
function select(protocol) {
  if (form.protocol===protocol) { return }
  if (fixed.value) { form.peerDns = props.saved.protocol===Protocol.STATIC || props.saved.peerDns }
  form.protocol = protocol
  if (fixed.value) { form.peerDns = false }
  form.password = ''
  validated.value = false
  emit('protocol',protocol)
}
function reset() {
  Object.assign(form,props.saved,{password:''})
  validated.value = false
  emit('protocol',form.protocol)
}
watch(()=>props.saved,reset)
async function submit() {
  if (props.disabled || !dirty.value) { return }
  validated.value = true
  if (Object.keys(errors.value).length) {
    if ([...advancedFields,...dialFields].some(key=>errors.value[key])) { expanded.value = true }
    await nextTick()
    const invalid = formElement.value?.querySelector('[aria-invalid=true]')
    invalid?.focus({preventScroll:true})
    invalid?.scrollIntoView({block:'center'})
    return
  }
  emit('apply',form)
}
defineExpose({clearPassword:()=>{form.password='';validated.value=false}})
</script>
<template>
  <form ref="formElement" autocomplete="off" @submit.prevent="submit">
    <Segmented class="protocol" :model-value="form.protocol" :options="protocols" label="上网方式" :disabled="disabled" @update:model-value="select"/>
    <div v-if="ppp" class="credentials">
      <FormItem label="宽带账号" :error="errors.username" v-slot="{control}">
        <Input v-bind="control" v-model="form.username" :maxlength="WAN_LIMITS.username" autocomplete="off"
          :disabled="disabled" autocapitalize="off" spellcheck="false" placeholder="运营商提供的账号"/>
      </FormItem>
      <FormItem label="宽带密码" :error="errors.password" v-slot="{control}">
        <Input v-bind="control" v-model="form.password" :maxlength="WAN_LIMITS.password" type="password" autocomplete="new-password"
          :disabled="disabled" :placeholder="keepPassword ? '已设置，留空保留原密码' : '输入宽带密码'"/>
      </FormItem>
    </div>
    <div v-else-if="fixed" class="credentials">
      <FormItem v-for="[key,label,hint] in staticFields" :key="key" :label="label" :error="errors[key]" v-slot="{control}">
        <Input v-bind="control" v-model.trim="form[key]" :disabled="disabled" :placeholder="hint" inputmode="decimal"/>
      </FormItem>
      <FormItem label="DNS 服务器" :error="errors.dns" v-slot="{control}">
        <Input v-bind="control" v-model="form.dns" :disabled="disabled" :maxlength="WAN_LIMITS.dns" placeholder="空格分隔，限 4 个"/>
      </FormItem>
    </div>
    <p v-else class="dhcp">由光猫或上级路由器自动分配 IP 地址。</p>
    <SettingRow v-if="ppp" label="拨号断线自动重连">
      <Switch label="拨号断线自动重连" :checked="form.reconnect" :disabled="disabled" @toggle="form.reconnect=$event"/>
    </SettingRow>
    <div class="advanced">
      <Disclosure label="高级设置" :model-value="expanded" :summary="advancedSummary" :disabled="disabled" @update:model-value="toggleAdvanced">
        <template #header><span class="inline"><Icon name="SlidersHorizontal" :size="16"/>高级设置</span></template>
        <div class="fields">
          <FormItem inline label="MTU" :error="errors.mtu" v-slot="{control}">
            <Input control-size="middle" v-bind="control" v-model.trim="form.mtu" inputmode="numeric" :maxlength="WAN_LIMITS.mtu"
              :disabled="disabled" :placeholder="'自动 · '+maxMtu(form.protocol)"/>
          </FormItem>
          <template v-if="ppp">
            <FormItem inline label="PPPoE 服务名称" v-slot="{control}" :error="errors.service">
              <Input control-size="middle" v-bind="control" v-model="form.service" :disabled="disabled" :maxlength="WAN_LIMITS.service" placeholder="可选"/>
            </FormItem>
            <FormItem inline label="断线检测" v-slot="{control}" :error="errors.keepalive">
              <Input control-size="middle" v-bind="control" v-model.trim="form.keepalive" :disabled="disabled" :maxlength="WAN_LIMITS.keepalive" placeholder="次数 秒数，如 5 1"/>
            </FormItem>
            <SettingRow class="option" label="IPv6 协商"><Switch label="IPv6 协商" :checked="form.ipv6" :disabled="disabled" @toggle="form.ipv6=$event"/></SettingRow>
          </template>
          <SettingRow class="option" v-else-if="preview" label="IPv6">
            <Switch label="IPv6" :checked="form.ipv6" :disabled="disabled" @toggle="form.ipv6=$event"/>
          </SettingRow>
          <SettingRow v-if="!fixed" class="option" label="自动获取 DNS">
            <Switch label="自动获取 DNS" :checked="form.peerDns" :disabled="disabled" @toggle="form.peerDns=$event"/>
          </SettingRow>
          <FormItem v-if="!fixed" inline label="自定义 DNS" v-slot="{control}" :error="errors.dns">
            <Input control-size="middle" v-bind="control" v-model="form.dns" :disabled="disabled" :maxlength="WAN_LIMITS.dns" placeholder="空格分隔，限 4 个"/>
          </FormItem>
        </div>
      </Disclosure>
    </div>
    <ActionBar>
      <Button v-if="dirty" variant="link" :disabled="disabled" @click="reset">撤销修改</Button>
      <Button type="submit" variant="primary" :disabled="disabled || !dirty">{{preview ? '模拟应用' : '保存并应用'}}</Button>
    </ActionBar>
  </form>
</template>
<style scoped>
form {container-type:inline-size}
@container (max-width:410px) {
  .protocol {display:grid;grid-template-columns:1fr; height:auto}
}
.credentials,.fields {display:grid;gap:var(--space-4);grid-template-columns:minmax(0,1fr)}
.credentials {margin-bottom:var(--space-2)}
.advanced {border-block:1px solid var(--line)}
.fields {padding-block:var(--space-1) var(--space-4);gap:var(--space-3);container-type:inline-size}
.option {min-height:var(--control-middle);color:var(--secondary);font-size:var(--text-label)}
.option+.option {padding-top:var(--space-3)}
button[type=submit] {scroll-margin-bottom:var(--space-6)}
@container (max-width:360px) {
  .fields > * {--form-label-width:7.5em}
}
.dhcp {color:var(--muted);margin-bottom:var(--space-5);font-size:var(--text-label)}
</style>
