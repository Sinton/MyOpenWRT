<script setup>
import { computed, reactive, ref } from 'vue'
import { ActionBar, Alert, Button, Card, FormItem, Input, Modal, Segmented, SettingRow, Tag } from '@myopenwrt/ui'
import { DnsAction, DnsMode, dnsModes, dnsDraft, dnsError, dnsValues, MAX_CACHE } from '@/domain/network/operations.js'
import { AdminAction } from '@/domain/network/management.js'

const props = defineProps({network:Object,submit:Function,busy:Boolean})
const profile = props.network.resolver
const form = reactive(dnsDraft(profile))
const pending = ref(null)
const values = computed(()=>dnsValues(form))
const dirty = computed(()=>form.mode!==dnsDraft(profile).mode || form.cache!==profile.cache ||
  values.value.servers.join()!==profile.servers.join())
const error = computed(()=>dnsError(form,props.network.lan.address))
const manual = computed(()=>form.mode===DnsMode.MANUAL)
const flushing = computed(()=>pending.value?.action===DnsAction.FLUSH)
function review(action) {
  if (props.busy || pending.value) { return }
  if (action===DnsAction.SAVE && (error.value || !dirty.value)) { return }
  pending.value = {action,revision:props.network.revision}
  if (action===DnsAction.SAVE) { Object.assign(pending.value,values.value) }
}
function apply() {
  if (!pending.value || props.busy) { return }
  const request = pending.value
  pending.value = null
  props.submit(AdminAction.DNS,request)
}
</script>
<template>
  <Card title="DNS 转发">
    <template #actions>
      <Tag v-if="!profile.writable">只读</Tag>
      <Button v-else-if="profile.flush" variant="link" :disabled="busy || dirty" @click="review(DnsAction.FLUSH)">清空缓存</Button>
    </template>
    <form class="stack" @submit.prevent="review(DnsAction.SAVE)">
      <Segmented inline label="上游来源" :options="dnsModes" v-model="form.mode" :disabled="busy || !profile.writable"/>
      <template v-if="manual">
        <FormItem label="DNS 服务器 1" v-slot="{control}">
          <Input v-bind="control" v-model.trim="form.first" :disabled="busy || !profile.writable" placeholder="IPv4 地址" autocomplete="off"/>
        </FormItem>
        <FormItem label="DNS 服务器 2" v-slot="{control}">
          <Input v-bind="control" v-model.trim="form.second" :disabled="busy || !profile.writable" placeholder="可选" autocomplete="off"/>
        </FormItem>
      </template>
      <FormItem label="缓存容量（条）" :help="'0 关闭缓存，最多 '+MAX_CACHE+' 条'" v-slot="{control}">
        <Input v-bind="control" v-model.trim="form.cache" :disabled="busy || !profile.writable" inputmode="numeric"/>
      </FormItem>
      <Alert v-if="error" type="error">{{error}}</Alert>
      <ActionBar v-if="profile.writable">
        <Button v-if="dirty" variant="link" :disabled="busy" @click="Object.assign(form,dnsDraft(profile))">撤销修改</Button>
        <Button type="submit" variant="primary" :disabled="!dirty || !!error" :busy="busy">保存 DNS</Button>
      </ActionBar>
    </form>
  </Card>
  <Modal v-if="pending" :title="flushing ? '清空 DNS 缓存':'确认 DNS 变更'" :busy="busy" @dismiss="pending=null">
    <p v-if="flushing">重载 dnsmasq 并清空缓存，下次查询将重新解析。</p>
    <template v-else>
      <SettingRow label="上游服务器" :value="pending.servers.join(' · ') || '跟随系统'"/>
      <SettingRow label="缓存容量" :value="pending.cache+' 条'"/>
      <p>应用时 DNS 与 DHCP 服务可能短暂中断。</p>
    </template>
    <template #footer>
      <Button @click="pending=null">取消</Button>
      <Button variant="primary" :busy="busy" @click="apply">{{flushing ? '确认清空':'确认应用'}}</Button>
    </template>
  </Modal>
</template>
<style scoped>
form {margin-top:var(--space-4);gap:var(--space-4)}
form > :last-child {margin-top:0}
</style>
