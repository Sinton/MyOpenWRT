<script setup>
import { ActionBar, Alert, Button, FormItem, Icon, Input, Segmented } from '@myopenwrt/ui'
import { ref, computed } from 'vue'
import { useDashboard } from '@/stores/dashboard.js'
import { Panel } from '@/domain/dashboard.js'
import { Source, Limits, validAddress, validateName, importProfile } from '@/domain/proxy/profiles.js'
import { attachRawContent, fetchSubscription } from '@/api/subscriptions.js'

const { state, proxyRuntime, editing, saveSubscription, removeSubscription, subscriptionAddress } = useDashboard()
const adding = state.panel === Panel.ADD
const editingProfile = state.panel === Panel.EDIT
const removing = state.panel === Panel.REMOVE
const defaultSource = state.canFetchSubscriptions ? Source.URL : Source.FILE
const source = ref(adding ? defaultSource : editing.value.source)
const savedAddress = !adding && !removing && source.value === Source.URL
  ? subscriptionAddress(state.editId) ?? ''
  : ''
const name = ref(adding ? '' : editing.value.name)
const address = ref(editingProfile ? savedAddress : '')
const file = ref(null)
const content = ref('')
const error = ref('')
const nameError = ref('')
function clearErrors() {
  nameError.value = ''
  error.value = ''
}
const sources = Object.values(Source).map(value => ({ value, label: value }))
const requiresService = computed(() => source.value === Source.URL && !state.canFetchSubscriptions && !removing)
const action = computed(() => {
  if (state.busy) { return '正在读取…' }
  if (adding) { return '添加并切换' }
  if (removing) { return '确认删除' }
  return '保存订阅'
})

const fileLabel = computed(()=>{
  if (file.value) { return '已选中本地配置' }
  return editingProfile ? '替换配置文件（可选）' : '选择 Clash 配置文件'
})

function selectFile(event) {
  file.value = event.target.files?.[0] ?? null
  if (file.value) { content.value = '' }
  error.value = ''
}

async function readData(url) {
  if (source.value === Source.URL) {
    if (editingProfile && url === savedAddress) { return null }
    return fetchSubscription(url,proxyRuntime)
  }
  if (content.value.trim()) {
    return attachRawContent(importProfile(content.value), content.value, proxyRuntime)
  }
  if (!file.value) {
    if (editingProfile) { return null }
    throw new Error('请选择文件或粘贴配置内容。')
  }
  if (file.value.size > Limits.FILE) { throw new Error('配置文件不能超过 2 MB。') }
  let text
  try { text = await file.value.text() } catch { throw new Error('文件读取失败，请重新选择。') }
  return attachRawContent(importProfile(text), text, proxyRuntime)
}

async function submit() {
  if (state.busy || requiresService.value) { return }
  const label = name.value.trim()
  clearErrors()
  nameError.value = removing ? '' : validateName(label, state.profiles, adding ? null : state.editId)
  if (nameError.value) { return }
  state.busy = state.panel
  try {
    if (removing) {
      await removeSubscription()
      return
    }
    let url = ''
    if (source.value === Source.URL) {
      const raw = address.value
      if (!validAddress(raw, true)) { throw new Error('请输入有效的 HTTP 或 HTTPS 订阅 URL。') }
      url = new URL(raw).href
    }
    await saveSubscription(label, await readData(url), url)
  } catch (reason) {
    error.value = reason.message
    return
  } finally {
    state.busy = null
  }
}
const urlHelp = computed(()=>{
  if (requiresService.value) { return '请在路由器管理后台打开此页面，即可从 URL 获取订阅。' }
  return editingProfile ? '更换 URL 后，保存时会重新获取订阅。' : ''
})
</script>
<template>
<form @submit.prevent="submit" autocomplete="off" class="source-form">
  <Segmented v-if="adding" v-model="source" label="订阅来源" :options="sources" :disabled="!!state.busy"
    @update:model-value="clearErrors"/>
  <p v-if="removing">确认删除「{{name}}」及其节点、策略组和规则？</p>
  <FormItem v-if="adding || editingProfile" v-slot="{control}" label="订阅名称" :error="nameError">
    <Input v-bind="control" v-model="name" @update:model-value="nameError=''" :maxlength="Limits.NAME" placeholder="例如，旅行备用" :disabled="!!state.busy"/>
  </FormItem>
  <template v-if="!removing">
    <template v-if="source===Source.URL">
      <FormItem label="订阅 URL" v-slot="{control}" :help="urlHelp">
        <Input v-bind="control" type="text" inputmode="url" spellcheck="false" autocapitalize="off" :maxlength="Limits.URL" v-model.trim="address"
          placeholder="粘贴 HTTP 或 HTTPS 订阅 URL"
          :disabled="!!state.busy || requiresService"/>
      </FormItem>
    </template>
    <template v-else>
      <label class="file-zone">
        <Icon name="FileUp" :size="24"/>
        {{fileLabel}}
        <input aria-label="选择配置文件" type="file" accept=".yaml,.yml,.json" :disabled="!!state.busy" @change="selectFile">
      </label>
      <FormItem label="或粘贴 YAML / JSON 内容" v-slot="{control}" help="最大 2 MB。外部节点源和规则集仅显示引用名称。">
        <Input v-bind="control" multiline v-model="content" rows="3" :maxlength="Limits.FILE" :disabled="!!state.busy || !!file"
          spellcheck="false" autocomplete="off" placeholder="粘贴下载后的配置正文"/>
      </FormItem>
    </template>
  </template>
  <Alert v-if="error" type="error">{{error}}</Alert>
  <ActionBar>
    <Button variant="secondary" type="button" :disabled="!!state.busy" @click="state.panel=null">取消</Button>
    <Button variant="primary" type="submit" :disabled="!!state.busy || requiresService">{{action}}</Button>
  </ActionBar>
</form>
</template>
<style scoped>
.form-item {margin-block:var(--space-4);font-size:var(--text-label)}
.alert {margin-top:var(--space-3)}
</style>
