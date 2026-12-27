<script setup>
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { Alert, Button, CopyText, Disclosure, Link, Modal, SettingRow, Skeleton } from '@myopenwrt/ui'
import { adminRequest } from '@/api/admin.js'
import { FirmwareSessionExpired } from '@/api/monitor.js'
import ForwardImportReview from './ForwardImportReview.vue'
import { compareForwards } from '@/domain/network/forwards.js'
import { Operation, Change, Route, managementUrl, poolText, ruleText } from '@/domain/network/configuration.js'

const props = defineProps({intent:Object,monitor:Object})
const emit = defineEmits(['applied','dismiss'])
const {settings,request} = props.intent
const current = settings.snapshot
const next = ref(null)
const error = ref('')
const busy = ref(false)
const waiting = ref(false)
const moving = computed(()=>next.value && current.lan!==next.value.lan)
const link = computed(()=>moving.value ? managementUrl(next.value.lan,location.href) : '')
const forward = request.kind===Operation.FORWARD
const batchForwards = request.kind===Operation.FORWARDS
const removed = request.action===Change.REMOVE
const rule = removed ? current.forwards[settings.ruleIds.indexOf(request.id)] : request.rule
const titles = {[Operation.LAN]:'切换 LAN 地址',[Operation.RESTORE]:'恢复网络配置',[Operation.FORWARD]:'保存转发规则',[Operation.FORWARDS]:'导入转发规则'}
const title = removed ? '删除转发规则' : titles[request.kind]
const enabled = computed(()=>next.value?.forwards.filter(item=>item.enabled) ?? [])
const changes = computed(() => compareForwards(current.forwards, next.value.forwards))
const returning = computed(() => batchForwards && !waiting.value)
const cancelLabel = computed(() => {
  if (returning.value) { return '返回编辑' }
  return waiting.value || error.value ? '关闭' : '取消'
})
const controller = new AbortController()
let disposed = false
let timer
onScopeDispose(()=>{ disposed=true; clearTimeout(timer); controller.abort() })
function failure(reason,message) {
  if (reason instanceof FirmwareSessionExpired) { props.monitor.onSessionExpired(); return }
  error.value=reason.constructor===Error ? reason.message : message
}
onMounted(async()=>{
  timer=setTimeout(()=>controller.abort(),12000)
  try {
    const data=await adminRequest(Route.PREVIEW,request,controller.signal)
    if (!disposed && data.snapshot?.lan) { next.value=data.snapshot }
    else if (!disposed) { error.value='预览数据不完整。' }
  } catch (reason) {
    if (!disposed) { failure(reason,'无法预览配置，请检查网络。') }
  } finally { clearTimeout(timer) }
})
async function apply() {
  if (busy.value || waiting.value || error.value || !next.value) { return }
  busy.value=true
  try {
    const data=await adminRequest(Route.APPLY,request)
    if (disposed) { return }
    if (data.trial || moving.value) { waiting.value=true }
    else { emit('applied') }
  } catch (reason) {
    if (disposed) { return }
    if (moving.value && reason.constructor!==Error && !(reason instanceof FirmwareSessionExpired)) { waiting.value=true }
    failure(reason,'连接已中断，结果未知。请核对管理地址，暂勿再次提交。')
  } finally { busy.value=false }
}
</script>
<template>
  <Modal :class="{'import-review':batchForwards}" :title="title" :busy="busy" :mask-closable="!waiting" @dismiss="emit('dismiss')">
    <Skeleton v-if="!next && !error" variant="card" :rows="4">正在核对配置…</Skeleton>
    <template v-if="next">
      <template v-if="forward">
        <SettingRow label="名称" :value="rule.name"/>
        <SettingRow label="WAN → LAN" :value="ruleText(rule)"/>
        <Alert v-if="removed" type="warning">删除后此规则将不再转发流量。</Alert>
        <Alert v-else-if="rule.enabled" type="warning">上游网络将可通过此端口访问目标设备，请确认服务已设置访问控制。</Alert>
        <SettingRow v-else label="保存状态" value="已停用"/>
      </template>
      <template v-else-if="batchForwards">
        <SettingRow label="规则数量" :value="current.forwards.length+' → '+next.forwards.length"/>
        <ForwardImportReview :changes="changes"/>
      </template>
      <template v-else>
        <SettingRow label="LAN 地址" :value="moving ? current.lan+' → '+next.lan : current.lan"/>
        <SettingRow label="新地址池" :value="poolText(next)"/>
        <Disclosure label="静态租约" :summary="current.hosts.length+' → '+next.hosts.length">
          <SettingRow v-for="row in next.hosts" :key="row.mac" :label="row.name || row.mac" :value="row.ip"/>
          <small v-if="!next.hosts.length">恢复后无普通租约</small>
        </Disclosure>
        <Disclosure label="转发规则" :summary="current.forwards.length+' → '+next.forwards.length">
          <SettingRow v-for="row in next.forwards" :key="row.proto+row.external" :label="row.name" :value="ruleText(row)+(row.enabled ? ' · 启用':' · 停用')"/>
          <small v-if="!next.forwards.length">恢复后无转发规则</small>
        </Disclosure>
        <Alert v-if="request.kind===Operation.RESTORE" type="warning">将替换上述配置，备份中未列出的普通租约和 MyOpenWRT 规则会删除。</Alert>
        <Alert v-if="enabled.length" type="warning">将开放 {{enabled.map(item=>item.proto.toUpperCase()+' '+item.external).join('、')}}</Alert>
      </template>
      <div v-if="moving" class="reconnect">
        <Alert type="warning">更换地址后请在 {{settings.timeout}} 秒内从新地址登录并确认，超时将自动回退。</Alert>
        <p>请重新获取电脑 IP。使用固定 IP 时，需切换到新的 /24 网段。</p>
        <CopyText :value="link" label="新管理地址"/>
        <Link v-if="waiting || busy" external :href="link">打开新管理页</Link>
      </div>
    </template>
    <Alert v-if="error" type="error">{{error}}</Alert>
    <template #footer>
      <Button :disabled="busy" @click="emit('dismiss')">{{cancelLabel}}</Button>
      <Button v-if="next && !waiting && !error" variant="primary" :busy="busy" @click="apply">{{moving ? '开始切换':'确认应用'}}</Button>
    </template>
  </Modal>
</template>
<style scoped>
.import-review {--dialog-width:560px;max-height:92dvh}
.import-review :deep(.modal-content) {display:flex;flex-direction:column;max-height:calc(92dvh - 2px)}
.import-review :deep(.actions) {margin-top:var(--space-4)}
@media(max-height:520px) {
  .import-review :deep(.modal-content) {max-height:none}
}
.reconnect {display:grid;justify-items:start;gap:var(--space-3);padding-top:var(--space-3);font-size:var(--text-label)}
.reconnect p {line-height:1.6;color:var(--secondary)}
</style>
