<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ActionBar, Alert, Button, Card, Feedback, FormItem, Input, Modal, SettingRow, StatusDot, Table, Tag } from '@myopenwrt/ui'
import { AdminAction, LeaseAction, NetworkTab, clients, endHost, normalizeMac, reservationDraft, validLease, leaseHelp, poolError, reservationError, subnet } from '@/domain/network/management.js'
import { Page } from '@/domain/dashboard.js'
import { useDashboard } from '@/stores/dashboard.js'
import DnsDomains from './DnsDomains.vue'
import DnsSettings from './DnsSettings.vue'
import LanAddress from './LanAddress.vue'
import PortForwards from './PortForwards.vue'
import MacAddress from '@/components/common/MacAddress.vue'
import WirelessRadio from './WirelessRadio.vue'
import NetworkClients from './NetworkClients.vue'
import AdminLinks from './AdminLinks.vue'

const props = defineProps({reviewing:Boolean,data:Object,luci:String,tab:String,busy:Boolean,failure:String,output:Object,submit:Function})
const {navigate} = useDashboard()
const emit = defineEmits(['change-tab','review'])
const network = props.data
function reviewSettings(settings,request) { emit('review',settings,request) }
const prefix = subnet(network.lan.address)
const initial = {start:network.pool.start,end:String(endHost(network.pool)),leasetime:network.pool.leasetime}
const pool = reactive({...initial})
const lease = reactive({name:'',ip:'',mac:''})
const fields = [['start','起始地址'],['end','结束地址'],['leasetime','租期']]
const editing = ref('')
const leaseForm = ref(null)
function resetLease() {
  editing.value = ''
  error.value = ''
  Object.assign(lease,{name:'',ip:'',mac:''})
}
async function prepareLease(row,edit=false) {
  if (props.busy) { return }
  resetLease()
  editing.value = edit ? row.id : ''
  Object.assign(lease,reservationDraft(row))
  emit('change-tab',NetworkTab.HOSTS)
  await nextTick()
  leaseForm.value?.querySelector('[name="ip"]')?.focus()
}
const leaseFields = [['name','主机名','可选'],['ip','IP 地址',prefix+'XXX'],['mac','MAC 地址','XX:XX:XX:XX:XX:XX']]
const links = [['LAN 地址与接口','network/network'],['DHCP 服务器','network/dhcp'],['端口转发','network/firewall/forwards'],['流量分载','network/firewall/zones']]
const dnsLinks = [['DNS 转发','network/dns'],['主机名映射','network/dhcp'],['IPv6 接口','network/network'],['静态路由','network/routes']]
const wireless = [['无线设置','network/wireless'],['信道分析','status/channel_analysis'],['无线统计','status/realtime/wireless']]
const dirty = computed(()=>Object.keys(initial).some(key=>pool[key]!==initial[key]))
const leaseError = computed(()=>validLease(pool.leasetime) ? '' : leaseHelp)
const error = ref('')
const pending = ref(null)
const mode = {server:'服务器',disabled:'关闭',relay:'中继',hybrid:'混合'}
const onOff = state=>state ? '开启':'关闭'
function review(action,row) {
  if (props.busy) { return }
  error.value = ''
  if (action===LeaseAction.POOL) {
    error.value = poolError(pool,network.lan.address)
    if (error.value) { return }
    pending.value = {action,start:pool.start,limit:String(Number(pool.end)-Number(pool.start)+1),leasetime:pool.leasetime}
  } else if (action===LeaseAction.ADD) {
    error.value = reservationError(lease,network,editing.value)
    if (error.value) { return }
    pending.value = {action,...lease,mac:normalizeMac(lease.mac)}
    if (editing.value) {
      pending.value.action = LeaseAction.EDIT
      pending.value.id = editing.value
    }
  } else { pending.value = {action,id:row.id,ip:row.ip} }
}
watch(()=>props.tab,()=>{error.value=''})
async function apply() {
  if (props.busy || !pending.value) { return }
  const payload = {...pending.value,revision:network.revision}
  pending.value = null
  await props.submit(AdminAction.DHCP,payload)
}
</script>
<template>
  <Alert v-if="error || failure" type="error">{{error || failure}}</Alert>
  <div v-if="tab===NetworkTab.LAN" class="equal">
    <div class="stack">
      <Card title="LAN 接口">
        <LanAddress v-if="network.settings?.supported" :settings="network.settings"
          :busy="busy || network.settings.pending" @review="reviewSettings"/>
        <SettingRow v-else label="管理地址" :value="network.lan.address+'/'+network.lan.prefix"/>
        <SettingRow v-if="network.macs" label="LAN MAC 地址"><MacAddress :value="network.macs.lan" label="LAN MAC 地址"/></SettingRow>
        <SettingRow v-if="network.macs" label="WAN MAC 地址"><MacAddress :value="network.macs.wan" label="WAN MAC 地址"/></SettingRow>
        <SettingRow label="DHCP 服务器"><StatusDot :tone="network.pool.enabled ? 'positive':'warning'">{{onOff(network.pool.enabled)}}</StatusDot></SettingRow>
        <SettingRow label="静态租约" :value="network.hosts.length"/>
        <template v-if="network.offload">
          <SettingRow label="软件流量分载" :value="onOff(network.offload.software)"/>
          <SettingRow label="硬件流量分载" :value="onOff(network.offload.hardware)"/>
        </template>
      </Card>
    </div>
    <div class="stack">
      <Card title="DHCP 地址池">
        <template #actions><Tag v-if="!network.writable">只读</Tag></template>
        <form v-if="network.lan.prefix===24" class="stack" @submit.prevent="review(LeaseAction.POOL)">
          <FormItem v-for="[key,label] in fields" :key="key" inline :label="label" v-slot="{control}"
            :help="key==='leasetime' ? leaseHelp : ''" :error="key==='leasetime' ? leaseError : ''">
            <Input v-bind="control" :class="{address:key!=='leasetime'}" v-model.trim="pool[key]" :disabled="!network.writable || busy" :inputmode="key==='leasetime' ? 'text':'numeric'">
              <template v-if="key!=='leasetime'" #prefix>{{prefix}}</template>
            </Input>
          </FormItem>
          <ActionBar v-if="network.writable">
            <Button v-if="dirty" variant="link" :disabled="busy" @click="Object.assign(pool,initial)">撤销修改</Button>
            <Button type="submit" variant="primary" :busy="busy" :disabled="!dirty || !!leaseError">保存地址池</Button>
          </ActionBar>
        </form>
        <Feedback v-else>此网段请在 LuCI 管理地址池。</Feedback>
      </Card>
    </div>
    <NetworkClients class="full" :network="network" :busy="busy" @bind="prepareLease" @edit="prepareLease($event,true)"/>
    <AdminLinks class="full" title="高级网络设置" :luci="luci" :items="links"/>
  </div>
  <div v-else-if="tab===NetworkTab.HOSTS" class="equal">
    <Card title="静态租约">
      <Table v-if="network.hosts.length" compact label="静态租约" :columns="['设备','IP 地址','操作']">
        <tr v-for="row in network.hosts" :key="row.id">
          <td>{{row.name}}<small><MacAddress :value="row.mac" :label="row.ip+' MAC 地址'"/></small></td><td>{{row.ip}}</td>
          <td><div v-if="network.writable && row.simple && row.ip.startsWith(prefix)" class="lease-actions">
            <Button variant="link" :disabled="busy" @click="prepareLease(row,true)">编辑</Button>
            <Button variant="link" :disabled="busy" @click="review(LeaseAction.REMOVE,row)">删除</Button>
          </div><span v-else>只读</span></td>
        </tr>
      </Table>
      <Feedback v-else>暂无静态租约</Feedback>
    </Card>
    <Card v-if="network.writable" :title="editing ? '编辑静态租约':'绑定 IP 与 MAC'">
      <form ref="leaseForm" class="stack" @submit.prevent="review(LeaseAction.ADD)">
        <FormItem v-for="[key,label,hint] in leaseFields" :key="key" :label="label" v-slot="{control}">
          <Input v-bind="control" :name="key" v-model.trim="lease[key]" :disabled="busy" :placeholder="hint" autocomplete="off"/>
        </FormItem>
        <ActionBar>
          <Button v-if="editing" variant="link" :disabled="busy" @click="resetLease">取消编辑</Button>
          <Button type="submit" variant="primary" :busy="busy">{{editing ? '保存修改':'添加静态租约'}}</Button>
        </ActionBar>
      </form>
      <template #footer>下游路由器请使用 WAN 口的 MAC 地址。新地址在客户端重新获取租约后生效。</template>
    </Card>
  </div>
  <div v-else-if="tab===NetworkTab.DNS" class="equal">
    <DnsSettings v-if="network.resolver" :network="network" :submit="submit" :busy="busy"/>
    <Card v-else title="DNS 转发"><Feedback>当前 DNS 配置请在 LuCI 管理。</Feedback></Card>
    <Card title="DNS 与 IPv6">
      <template #actions><Button variant="link" @click="navigate(Page.WAN)">配置上游 DNS</Button></template>
      <SettingRow label="WAN DNS" :value="network.dns.join(' · ') || '未获取'"/>
      <SettingRow label="LAN IPv6" :value="network.lan.ipv6.join(' · ') || '未分配'"/>
      <SettingRow label="分配前缀" :value="network.lan.delegated.join(' · ') || '未分配'"/>
      <SettingRow label="DHCPv6" :value="mode[network.pool.v6] || network.pool.v6"/>
      <SettingRow label="路由通告" :value="mode[network.pool.ra] || network.pool.ra"/>
    </Card>
    <DnsDomains :network="network" :submit="submit" :busy="busy"/>
    <AdminLinks class="full" title="解析与路由" :items="dnsLinks" :luci="luci"/>
  </div>
  <template v-else-if="tab===NetworkTab.FORWARDS">
    <PortForwards :reviewing="reviewing" v-if="network.settings?.supported" :settings="network.settings" :devices="clients(network)" :luci="luci"
      :busy="busy || network.settings.pending" @review="reviewSettings"/>
    <AdminLinks v-else title="端口转发" :luci="luci" :items="[['管理转发规则','network/firewall/forwards']]"/>
  </template>
  <div v-else class="equal">
    <div class="stack">
      <h2>本机 Wi-Fi</h2>
      <WirelessRadio v-for="radio in network.radios" :key="radio.id" :radio="radio" :revision="network.revision"
        :secured="network.adminPasswordSet" :submit="submit" :busy="busy"/>
      <Feedback v-if="!network.radios" state="error">无线状态不可用</Feedback>
      <Feedback v-else-if="!network.radios.length">未识别无线设备</Feedback>
    </div>
    <div class="stack">
      <AdminLinks title="无线管理" :items="wireless" :luci="luci"/>
      <small>仅管理当前路由器无线接口。多节点 Mesh 或下级无线网络请在对应设备上管理。</small>
    </div>
  </div>
  <Modal v-if="pending" title="确认 DHCP 变更" :busy="busy" @dismiss="pending=null">
    <p v-if="pending.action===LeaseAction.POOL">{{prefix}}{{pool.start}} 至 {{prefix}}{{pool.end}} · {{pool.leasetime}}</p>
    <p v-else-if="pending.action!==LeaseAction.REMOVE">{{pending.mac}} → {{pending.ip}}</p>
    <p v-else>删除 {{pending.ip}} 的静态租约？</p>
    <template #footer>
      <Button @click="pending=null">取消</Button>
      <Button variant="primary" :busy="busy" @click="apply">确认应用</Button>
    </template>
  </Modal>
</template>
<style scoped>
.equal {align-items:start}
.full {grid-column:1/-1}
form {margin-top:var(--space-5);gap:var(--space-4);--form-label-width:5em}
form > :last-child {margin-top:0}
form :deep(input.address) {padding-left:9em}
td {overflow-wrap:anywhere}
td small {display:block}
.lease-actions {display:flex;justify-content:flex-end;gap:var(--space-3)}
@media(max-width:560px) {
  .lease-actions {flex-direction:column;align-items:flex-end;gap:var(--space-1)}
  td:nth-child(2) {padding-inline:var(--space-1)}
}
</style>
