<script setup>
import { computed, ref, onScopeDispose, watch } from 'vue'
import { Alert, Button, Card, Link, Progress } from '@myopenwrt/ui'
import { managementUrl, Route, Trial } from '@/domain/network/configuration.js'
import { adminRequest } from '@/api/admin.js'
import { FirmwareSessionExpired } from '@/api/monitor.js'

const props = defineProps({trial:Object,monitor:Object})
const now=ref(Date.now())
const deadline=ref(0)
const busy=ref(false)
const failure=ref('')
const complete=ref('')
const SECOND=1000
const timer=setInterval(()=>{now.value=Date.now()},SECOND)
onScopeDispose(()=>clearInterval(timer))
watch(()=>props.trial.remaining,value=>{deadline.value=Date.now()+value*SECOND},{immediate:true})
const remaining=computed(()=>Math.max(0,Math.ceil((deadline.value-now.value)/SECOND)))
const atNew=computed(()=>import.meta.env.MODE==='preview' || location.hostname===props.trial.address)
const address=computed(()=>managementUrl(props.trial.address,location.href))
const previous=computed(()=>managementUrl(props.trial.previous,location.href))
async function submit(action) {
  if (busy.value || complete.value || !remaining.value) { return }
  busy.value=true
  failure.value=''
  try {
    await adminRequest(Route.TRIAL,{action,trial:props.trial.id})
    complete.value=action
  } catch (reason) {
    if (reason instanceof FirmwareSessionExpired) { props.monitor.onSessionExpired(); return }
    failure.value=reason.constructor===Error ? reason.message : '连接中断，请检查当前地址。'
  } finally { busy.value=false }
}
</script>
<template>
  <Card title="确认 LAN 地址">
    <template #actions><strong>{{remaining}} 秒</strong></template>
    <div class="trial">
      <Alert v-if="complete===Trial.KEEP" type="success">已保留新地址。</Alert>
      <template v-else-if="complete===Trial.UNDO || !remaining">
        <Link external :href="previous">返回原管理地址 {{trial.previous}}</Link>
      </template>
      <template v-else>
        <Alert type="warning">{{trial.previous}} → {{trial.address}}，超时将恢复原配置。</Alert>
        <Progress label="剩余确认时间" :value="remaining/trial.timeout*100" tone="warning"/>
        <div class="inline">
          <Button :disabled="busy" @click="submit(Trial.UNDO)">恢复原地址</Button>
          <Button v-if="atNew" variant="primary" :disabled="busy" @click="submit(Trial.KEEP)">保留新地址</Button>
          <Link v-else external :href="address">访问新地址</Link>
        </div>
      </template>
      <Alert v-if="failure" type="error">{{failure}}</Alert>
    </div>
  </Card>
</template>
<style scoped>
.trial {display:grid;gap:var(--space-3);padding-top:var(--space-3)}
.inline {flex-wrap:wrap}
</style>
