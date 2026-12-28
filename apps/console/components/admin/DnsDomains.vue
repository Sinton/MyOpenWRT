<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ActionBar, Alert, Button, Card, Feedback, FormItem, Input, Modal, Pagination, Search, Table, Tag } from '@myopenwrt/ui'
import { AdminAction } from '@/domain/network/management.js'
import { DnsAction, PAGE_SIZE, domainError, filterDomains, normalizeDomainName } from '@/domain/network/operations.js'

const props = defineProps({ network: { type: Object, required: true }, submit: Function, busy: Boolean })

const domains = computed(() => props.network.domains ?? [])
const writable = computed(() => props.network.domainsWritable ?? Boolean(props.network.resolver?.writable))
const draft = reactive({ name: '', ip: '' })
const editing = ref('')
const checked = ref(false)
const query = ref('')
const page = ref(1)
const pending = ref(null)
const formRef = ref(null)

const editingEntry = computed(() => domains.value.find(item => item.id === editing.value) ?? null)
const unchanged = computed(() => {
  if (!editingEntry.value) { return false }
  return normalizeDomainName(draft.name) === normalizeDomainName(editingEntry.value.name) &&
    draft.ip.trim() === editingEntry.value.ip
})
const error = computed(() => {
  if (!checked.value) { return '' }
  return domainError(draft, domains.value, editing.value)
})

const filtered = computed(() => filterDomains(domains.value, query.value))
const pages = computed(() => Math.ceil(filtered.value.length / PAGE_SIZE))
const paged = computed(() => filtered.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE))

watch(query, () => {
  page.value = 1
})
watch(pages, count => {
  page.value = Math.max(1, Math.min(count || 1, page.value))
})

function resetForm() {
  editing.value = ''
  checked.value = false
  draft.name = ''
  draft.ip = ''
}

async function startEdit(row) {
  if (props.busy) { return }
  editing.value = row.id
  checked.value = false
  draft.name = row.name
  draft.ip = row.ip
  await nextTick()
  formRef.value?.querySelector('input')?.focus()
}

function reviewSave() {
  if (props.busy || pending.value) { return }
  checked.value = true
  if (error.value || unchanged.value) { return }
  const payload = {
    action: editing.value ? DnsAction.DOMAIN_EDIT : DnsAction.DOMAIN_ADD,
    name: normalizeDomainName(draft.name),
    ip: draft.ip.trim(),
    revision: props.network.revision
  }
  if (editing.value) {
    payload.id = editing.value
  }
  pending.value = payload
}

function reviewRemove(row) {
  if (props.busy || pending.value) { return }
  pending.value = {
    action: DnsAction.DOMAIN_REMOVE,
    id: row.id,
    name: row.name,
    ip: row.ip,
    revision: props.network.revision
  }
}

async function apply() {
  if (props.busy || !pending.value) { return }
  const request = pending.value
  pending.value = null
  const ok = await props.submit(AdminAction.DNS, request)
  if (ok && (request.action !== DnsAction.DOMAIN_REMOVE || editing.value === request.id)) {
    resetForm()
  }
}
</script>

<template>
  <Card title="自定义域名解析">
    <template v-if="domains.length" #heading><small>{{domains.length}}</small></template>
    <template v-if="!writable" #actions><Tag>只读</Tag></template>
    <Search v-if="domains.length > PAGE_SIZE" class="domain-search" v-model="query" label="搜索域名或目标 IP"/>
    <Table v-if="paged.length" compact label="自定义域名解析" :columns="['域名', '目标 IP', '操作']">
      <tr v-for="row in paged" :key="row.id">
        <td><strong>{{row.name}}</strong></td>
        <td><code class="domain-ip">{{row.ip}}</code></td>
        <td>
          <div v-if="writable && row.simple" class="domain-actions">
            <Button variant="link" :disabled="busy" :label="'编辑 ' + row.name" @click="startEdit(row)">编辑</Button>
            <Button variant="link" :disabled="busy" :label="'删除 ' + row.name" @click="reviewRemove(row)">删除</Button>
          </div>
          <span v-else>只读</span>
        </td>
      </tr>
    </Table>
    <Feedback v-else>{{query ? '没有匹配的域名记录' : '暂无自定义域名解析'}}</Feedback>
    <Pagination v-if="pages > 1" v-model="page" :pages="pages"/>
  </Card>

  <Card v-if="writable" :title="editing ? '编辑域名解析' : '添加域名解析'">
    <form ref="formRef" class="stack domain-form" @submit.prevent="reviewSave">
      <FormItem label="域名" v-slot="{control}">
        <Input v-bind="control" name="domainName" v-model.trim="draft.name" :disabled="busy"
          placeholder="例如 s3.example.com" autocomplete="off"/>
      </FormItem>
      <FormItem label="目标 IP" v-slot="{control}">
        <Input v-bind="control" name="domainIp" v-model.trim="draft.ip" :disabled="busy"
          placeholder="例如 192.168.31.200" inputmode="decimal" autocomplete="off"/>
      </FormItem>
      <Alert v-if="error" type="error">{{error}}</Alert>
      <ActionBar>
        <Button v-if="editing" variant="link" :disabled="busy" @click="resetForm">取消编辑</Button>
        <Button type="submit" variant="primary" :busy="busy" :disabled="unchanged">{{editing ? '保存修改' : '添加解析'}}</Button>
      </ActionBar>
    </form>
  </Card>

  <Modal v-if="pending" :title="pending.action===DnsAction.DOMAIN_REMOVE ? '删除域名解析' : '确认域名解析'" :busy="busy" @dismiss="pending=null">
    <p v-if="pending.action===DnsAction.DOMAIN_REMOVE">删除 {{pending.name}}（{{pending.ip}}）的本地解析记录？</p>
    <p v-else>{{pending.name}} → {{pending.ip}}</p>
    <template #footer>
      <Button @click="pending=null">取消</Button>
      <Button variant="primary" :busy="busy" @click="apply">确认应用</Button>
    </template>
  </Modal>
</template>

<style scoped>
.domain-search {margin-top:var(--space-4)}
.domain-form {margin-top:var(--space-5);gap:var(--space-4)}
.domain-form > :last-child {margin-top:0}
.domain-ip {font-family:var(--font-mono);font-size:var(--text-caption);color:var(--secondary)}
.domain-actions {display:flex;justify-content:flex-end;gap:var(--space-3)}
td {overflow-wrap:anywhere}
@media(max-width:560px) {
  .domain-actions {flex-direction:column;align-items:flex-end;gap:var(--space-1)}
}
</style>
