<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ActionBar, Alert, Button, Card, Feedback, FormItem, Input, Link, Pagination, Segmented, SettingRow, Switch, Tag } from '@myopenwrt/ui'
import { Change, Operation, newRule, protocolName, protocols, ruleError } from '@/domain/network/configuration.js'
import { FORWARDS_PAGE_SIZE, downloadForwards, paginateForwards } from '@/domain/network/forwards.js'
import { subnet } from '@/domain/network/management.js'
import { useDashboard } from '@/stores/dashboard.js'
import ForwardImportModal from './ForwardImportModal.vue'

const props = defineProps({reviewing:Boolean,settings:{type:Object,required:true},devices:{type:Array,default:()=>[]},busy:Boolean,luci:String})
const emit = defineEmits(['review'])
const {notify} = useDashboard()
const rules = computed(()=>props.settings.snapshot.forwards.map((rule,i)=>({id:props.settings.ruleIds[i],rule})))
const draft = reactive(newRule())
const editing = ref('')
const checked = ref(false)
const importing = ref(false)
const page = ref(1)
const nameInput = ref(null)
const paged = computed(()=>paginateForwards(rules.value,page.value))
const pages = computed(()=>paged.value.pages)
const pagedRules = computed(()=>paged.value.items)
const error = computed(()=>checked.value ? ruleError(draft,props.settings.snapshot.lan) : '')
const full = computed(()=>!editing.value && rules.value.length>=props.settings.limit)
const fields = [['external','外部端口'],['internal','内部端口']]
watch(pages,count=>{
  const clamped = Math.max(1,Math.min(count || 1,page.value))
  if (page.value!==clamped) {
    page.value = clamped
  }
})
watch(rules,(next,prev)=>{
  if (editing.value && !next.some(item=>item.id===editing.value)) {
    editing.value = ''
    Object.assign(draft,newRule())
    checked.value = false
  } else if (!importing.value && Array.isArray(prev) && next.length===prev.length+1) {
    page.value = Math.max(1,Math.ceil(next.length/FORWARDS_PAGE_SIZE))
  }
})
function edit(entry) {
  editing.value = entry?.id ?? ''
  Object.assign(draft,entry?.rule ?? newRule())
  checked.value=false
  nameInput.value?.querySelector('input')?.focus()
}
function review(action,id,rule) {
  if (props.busy) { return }
  emit('review',props.settings,{kind:Operation.FORWARD,action,id,rule})
}
function submit() {
  checked.value=true
  if (error.value || full.value) { return }
  review(editing.value ? Change.EDIT : Change.ADD,editing.value,{...draft})
}
function exportRules() {
  if (!rules.value.length) { return }
  try {
    downloadForwards(props.settings.snapshot.forwards)
    notify('已导出 '+rules.value.length+' 条转发规则')
  } catch {
    notify('导出失败，请重试')
  }
}
</script>
<template>
  <div class="equal forwards">
    <Card title="转发规则">
      <template v-if="rules.length" #heading><small>{{rules.length}}</small></template>
      <template #actions>
        <div class="inline header-actions">
          <Button v-if="settings.zones" control-size="small" icon="FileUp" :size="14" :disabled="busy" @click="importing=true">导入配置</Button>
          <Button v-if="rules.length" control-size="small" icon="ArrowDown" :size="14" :disabled="busy" @click="exportRules">导出配置</Button>
          <span v-if="luci && (settings.zones || rules.length)" class="action-sep" aria-hidden="true"/>
          <Link v-if="luci" external :href="luci+'admin/network/firewall/forwards'">LuCI</Link>
        </div>
      </template>
      <div v-if="rules.length" class="forward-list">
        <div v-for="entry in pagedRules" :key="entry.id" class="forward-item" :class="{inactive:!entry.rule.enabled}">
          <div class="row forward-head">
            <div class="inline forward-title">
              <strong>{{entry.rule.name}}</strong>
              <Tag :tone="entry.rule.enabled ? 'info' : 'neutral'">{{protocolName(entry.rule.proto)}}</Tag>
            </div>
            <div class="inline forward-controls">
              <Button variant="link" :disabled="busy" @click="edit(entry)">编辑</Button>
              <Button variant="link" :disabled="busy" @click="review(Change.REMOVE,entry.id)">删除</Button>
              <Switch :label="'启用 '+entry.rule.name" :disabled="busy" :checked="entry.rule.enabled"
                @toggle="review(Change.EDIT,entry.id,{...entry.rule,enabled:$event})"/>
            </div>
          </div>
          <code class="forward-target">WAN :{{entry.rule.external}} → {{entry.rule.address}}:{{entry.rule.internal}}</code>
        </div>
      </div>
      <Feedback v-else block>暂无端口转发规则</Feedback>
      <Pagination v-model="page" :pages="pages" :disabled="busy"/>
      <template #footer>
        <div v-if="settings.foreign">另有 {{settings.foreign}} 条规则由 LuCI 管理。</div>
        下级路由器处于路由模式时，需先转发至其 WAN 口 IP，再由下级路由器转发至内网终端。
      </template>
    </Card>
    <Card v-if="settings.zones" :title="editing ? '编辑转发':'新建转发'">
      <template #actions><small>WAN → LAN · IPv4</small></template>
      <form ref="nameInput" @submit.prevent="submit">
        <FormItem label="规则名称" v-slot="{control}">
          <Input v-bind="control" v-model.trim="draft.name" :disabled="busy" placeholder="例如 家庭服务"/>
        </FormItem>
        <Segmented v-model="draft.proto" label="传输协议" :options="protocols" :disabled="busy"/>
        <FormItem label="目标设备 IP" v-slot="{control}">
          <Input v-bind="control" v-model.trim="draft.address" :placeholder="subnet(settings.snapshot.lan)+'XXX'" :disabled="busy" inputmode="decimal"/>
        </FormItem>
        <div class="ports">
          <FormItem v-for="[key,label] in fields" :key="key" :label="label" v-slot="{control}">
            <Input v-bind="control" v-model.trim="draft[key]" :disabled="busy" inputmode="numeric" maxlength="5"/>
          </FormItem>
        </div>
        <SettingRow label="启用规则"><Switch label="启用规则" :checked="draft.enabled" :disabled="busy" @toggle="draft.enabled=$event"/></SettingRow>
        <Alert v-if="error || full" type="error">{{error || '已达到规则数量上限。'}}</Alert>
        <ActionBar>
          <Button v-if="editing" variant="link" :disabled="busy" @click="edit()">取消编辑</Button>
          <Button type="submit" variant="primary" :disabled="busy || full">预览规则</Button>
        </ActionBar>
      </form>
    </Card>
    <Feedback v-else>当前防火墙区域请在 LuCI 管理。</Feedback>
  </div>
  <ForwardImportModal :reviewing="reviewing" v-if="importing" :settings="settings" :devices="devices" :busy="busy"
    @dismiss="importing=false" @review="(cfg,req)=>emit('review',cfg,req)"/>
</template>
<style scoped>
.forwards {align-items:start}
.header-actions {flex-wrap:wrap;gap:var(--space-2)}
.action-sep {width:1px;height:16px;background:var(--line);margin-inline:var(--space-1)}
form,.forward-list {margin-top:var(--space-4)}
.forward-list {display:grid}
.forward-item {display:grid;grid-template-columns:minmax(0,1fr);gap:var(--space-1);padding:var(--space-3) 0}
.forward-item:first-child {padding-top:0}
.forward-item+.forward-item {border-top:1px solid var(--line)}
.forward-head {align-items:center;gap:var(--space-3);flex-wrap:wrap}
.forward-title {flex:1 1 160px;min-width:0;flex-wrap:wrap;gap:var(--space-2)}
.forward-title strong {font-size:var(--text-body);color:var(--ink);overflow-wrap:break-word}
.forward-controls {margin-left:auto;gap:var(--space-3);flex-shrink:0}
.forward-target {font-size:var(--text-caption);color:var(--secondary);overflow-wrap:anywhere}
.forward-item.inactive .forward-title strong,.forward-item.inactive .forward-target {color:var(--muted)}
.ports {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-3);margin-block:var(--space-4) var(--space-2)}
form > :last-child {margin-top:var(--space-3)}
</style>
