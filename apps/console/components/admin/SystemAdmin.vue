<script setup>
import { duration } from '@/domain/dashboard.js'
import { computed, reactive, ref, watch } from 'vue'
import { ActionBar, Alert, Button, Card, Feedback, FormItem, Input, Modal, Progress, SettingRow, StatusDot, Tag } from '@myopenwrt/ui'
import { AdminAction, ServiceAction, services, SystemTab, passwordError } from '@/domain/network/management.js'
import MacAddress from '@/components/common/MacAddress.vue'
import AdminLinks from './AdminLinks.vue'

const props = defineProps({data:Object,luci:String,tab:String,busy:Boolean,failure:String,output:Object,submit:Function})
const form = reactive({current:'',password:'',repeat:''})
const check = ref(false)
const error = computed(()=>check.value ? passwordError(form) : '')
const temporary = computed(()=>props.data.rootfs==='initramfs')
const action = computed(()=>props.data.setup ? '设置管理密码':'修改管理密码')
const fields = computed(()=>{
  const rows = [['password','新密码'],['repeat','确认新密码']]
  if (!props.data.setup) { rows.unshift(['current','当前密码']) }
  return rows
})
const access = [['SSH 访问','system/admin/dropbear'],['SSH 公钥','system/admin/sshkeys'],['网页访问','system/admin/uhttpd']]
const tools = [['主机名与时间','system/system'],['启动项','system/startup'],['计划任务','system/crontab'],['进程列表','status/processes']]
const logs = [['系统日志','status/logs/syslog'],['内核日志','status/logs/dmesg']]
const pending = ref(null)
const serviceVerb = row=>row.running ? '重启':'启动'
function operate() {
  if (!pending.value || props.busy) { return }
  const {name,running} = pending.value
  pending.value=null
  props.submit(AdminAction.SERVICE,{name,action:running ? ServiceAction.RESTART:ServiceAction.START})
}
const MIB = 1024**2
const runtime = computed(()=>props.data.runtime)
const memory = computed(()=>{
  const {available,total} = runtime.value
  if (!Number.isFinite(available) || !total) { return '不可用' }
  return (available/MIB).toFixed(1)+' / '+(total/MIB).toFixed(1)+' MiB'
})
function serviceDetails(service) {
  const parts = [service.name]
  if (service.pids?.length) { parts.push('PID '+service.pids.join(', ')) }
  if (typeof service.enabled==='boolean') { parts.push(service.enabled ? '开机启动':'未自启') }
  return parts.join(' · ')
}
const used = mount=>Math.round((mount.size-mount.avail)/mount.size*100)
function clear() {
  check.value = false
  for (const key of Object.keys(form)) { form[key] = '' }
}
watch(()=>props.tab,clear)
async function update() {
  check.value = true
  if (error.value || props.busy) { return }
  const payload = {current:form.current,password:form.password}
  clear()
  await props.submit(AdminAction.PASSWORD,payload)
}
</script>
<template>
  <div class="equal">
    <template v-if="tab===SystemTab.ACCOUNT">
      <Card title="管理员账号">
        <template #actions><Tag>{{data.username}}</Tag></template>
        <form v-if="data.writable" class="stack" @submit.prevent="update">
          <FormItem v-for="[key,label] in fields" :key="key" :label="label" v-slot="{control}"
            :help="key==='password' ? '建议使用独立的长密码，不含控制字符和反斜杠' : ''">
            <Input v-bind="control" v-model="form[key]" required type="password" :disabled="busy"
              :autocomplete="key==='current' ? 'current-password':'new-password'"/>
          </FormItem>
          <Alert v-if="error || failure" type="error">{{error || failure}}</Alert>
          <ActionBar><Button type="submit" variant="primary" :busy="busy">{{action}}</Button></ActionBar>
        </form>
        <Feedback v-else>当前会话无法修改密码</Feedback>
        <template #footer>与 LuCI 和 SSH 共用 OpenWrt 账号，修改成功后需重新登录。</template>
      </Card>
      <div class="stack">
        <Card title="登录状态">
          <SettingRow label="管理密码">
            <StatusDot v-if="data.setup!==null" :tone="data.setup ? 'warning':'positive'">{{data.setup ? '尚未设置':'已设置'}}</StatusDot>
            <span v-else>未知</span>
          </SettingRow>
          <SettingRow label="启动方式" :value="temporary ? '内存启动':data.rootfs"/>
          <template v-if="temporary" #footer>当前系统重启后不保留修改。</template>
        </Card>
        <Card v-if="data.macs" title="设备地址">
          <SettingRow label="LAN MAC 地址"><MacAddress :value="data.macs.lan" label="LAN MAC 地址"/></SettingRow>
          <SettingRow label="WAN MAC 地址"><MacAddress :value="data.macs.wan" label="WAN MAC 地址"/></SettingRow>
        </Card>
        <AdminLinks title="访问管理" :luci="luci" :items="access"/>
      </div>
    </template>
    <template v-else-if="tab===SystemTab.SERVICES">
      <Card title="系统服务">
        <SettingRow v-for="service in data.services" :key="service.name">
          <div class="name">{{services[service.name] || service.name}}<small>{{serviceDetails(service)}}</small></div>
          <div class="inline">
            <StatusDot :tone="service.running ? 'positive':'warning'">{{service.running ? '运行中':'已停止'}}</StatusDot>
            <Button v-if="service.writable" variant="link" :disabled="busy" :label="serviceVerb(service)+' '+service.name" @click="pending=service">{{serviceVerb(service)}}</Button>
          </div>
        </SettingRow>
        <Alert v-if="failure" type="error">{{failure}}</Alert>
        <Feedback v-if="!data.services?.length" :state="data.services ? 'empty':'error'">暂无可用服务状态</Feedback>
      </Card>
      <div class="stack">
      <Card v-if="runtime" title="系统运行信息">
        <SettingRow label="主机名" :value="data.hostname"/>
        <SettingRow label="固件版本" :value="runtime.release || '未知'"/>
        <SettingRow label="内核版本" :value="runtime.kernel || '未知'"/>
        <SettingRow label="目标平台" :value="runtime.platform || '未知'"/>
        <SettingRow label="运行时间" :value="Number.isFinite(runtime.uptime) ? duration(runtime.uptime) : '未知'"/>
        <SettingRow label="可用内存" :value="memory"/>
      </Card>
      <Card title="存储空间">
        <div v-for="mount in data.mounts" :key="mount.mount">
          <SettingRow :label="mount.mount+' · '+mount.device" :value="'可用 '+(mount.avail/MIB).toFixed(1)+' / '+(mount.size/MIB).toFixed(1)+' MiB'"/>
          <Progress :label="mount.mount+' 已用空间'" :value="used(mount)"/>
        </div>
        <Feedback v-if="!data.mounts?.length" :state="data.mounts ? 'empty':'error'">暂无挂载信息</Feedback>
        <template v-if="temporary" #footer>内存启动，tmpfs 空间来自 RAM。</template>
      </Card>
      </div>
    </template>
    <template v-else>
      <AdminLinks title="系统工具" :luci="luci" :items="tools"/>
      <AdminLinks title="系统日志" :luci="luci" :items="logs"/>
    </template>
  </div>
  <Modal v-if="pending" :title="serviceVerb(pending)+' '+pending.name" :busy="busy" @dismiss="pending=null">
    <p>{{services[pending.name]}}可能短暂中断。</p>
    <template #footer>
      <Button @click="pending=null">取消</Button>
      <Button variant="primary" :busy="busy" @click="operate">确认操作</Button>
    </template>
  </Modal>
</template>
<style scoped>
.name {min-width:0;overflow-wrap:anywhere;display:grid;gap:var(--space-1);padding-block:var(--space-2)}
.equal {align-items:start}
.name + .inline {flex-shrink:0}
form {margin-top:var(--space-5);gap:var(--space-4)}
form > :last-child {margin-top:0}
</style>
