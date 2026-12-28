<script setup>
import { onScopeDispose, ref } from 'vue'
import { Alert, Button, Card, Feedback, Link, SettingRow } from '@myopenwrt/ui'
import { useManagement } from '@/composables/useManagement.js'
import PageSkeleton from '@/components/common/PageSkeleton.vue'
import { AdminPage } from '@/domain/network/management.js'
import { downloadBackup, Operation, poolText, readBackup } from '@/domain/network/configuration.js'

const props = defineProps({monitor:Object,luci:String,temporary:Boolean})
const emit = defineEmits(['review'])
const {data,loading,error,read} = useManagement(AdminPage.SETTINGS,props.monitor)
const input = ref(null)
const reading = ref(false)
const failure = ref('')
let disposed=false
onScopeDispose(()=>{disposed=true})
function save() {
  failure.value=''
  try { downloadBackup(data.value.snapshot) }
  catch { failure.value='导出失败，请核对当前配置或使用 LuCI。' }
}
async function select(event) {
  const file=event.target.files[0]
  event.target.value=''
  if (!file || reading.value) { return }
  reading.value=true
  failure.value=''
  try {
    const snapshot=await readBackup(file)
    if (!disposed) { emit('review',data.value,{kind:Operation.RESTORE,snapshot}) }
  } catch (reason) {
    failure.value=reason.constructor===Error ? reason.message : '无法读取文件。'
  } finally { reading.value=false }
}
</script>
<template>
  <Card v-if="error">
    <Feedback state="error">{{error}}
      <template #action><Button variant="link" @click="read">重试</Button></template>
    </Feedback>
  </Card>
  <PageSkeleton v-else-if="loading" page="backup" status-text="正在读取网络配置…"/>
  <div v-else-if="data?.supported" class="equal">
    <Card title="网络配置备份">
      <template #actions><small>JSON</small></template>
      <SettingRow label="LAN 地址" :value="data.snapshot.lan+'/24'"/>
      <SettingRow label="DHCP 地址池" :value="poolText(data.snapshot)"/>
      <SettingRow label="普通静态租约" :value="data.snapshot.hosts.length"/>
      <SettingRow label="转发规则" :value="data.snapshot.forwards.length"/>
      <Alert v-if="data.issue" type="warning">当前设置存在冲突，建议在 LuCI 核对后再备份。</Alert>
      <Alert v-if="data.pending" type="warning">请先确认 LAN 地址变更。</Alert>
      <Button variant="primary" icon="FileUp" :disabled="data.pending || reading || !!data.issue" @click="save">下载网络备份</Button>
      <template #footer>仅包含以上四项，不含密码、订阅和 LuCI 的复杂规则。文件含设备 IP 和 MAC，请妥善保存。</template>
    </Card>
    <Card title="恢复网络配置">
      <p>选择 MyOpenWRT 备份文件，核对地址、租约和转发规则后再应用。</p>
      <input ref="input" hidden type="file" accept=".json,application/json" aria-label="网络备份文件" @change="select">
      <Button icon="FileUp" :busy="reading" :disabled="data.pending" @click="input.click()">选择备份文件</Button>
      <Alert v-if="failure" type="error">{{failure}}</Alert>
      <template #footer>
        <span v-if="temporary">当前为内存系统，重启后修改会丢失。</span>
        <Link v-else-if="luci" external :href="luci+'admin/system/flash'">OpenWrt 完整备份与恢复</Link>
      </template>
    </Card>
  </div>
  <Card v-else><Feedback>当前网络配置不支持快速备份。
    <template v-if="luci && !temporary" #action><Link external :href="luci+'admin/system/flash'">完整备份与恢复</Link></template>
  </Feedback></Card>
</template>
<style scoped>
.equal {align-items:start}
p {color:var(--secondary);line-height:1.7;margin-top:var(--space-4)}
button {margin-block:var(--space-4)}
</style>
