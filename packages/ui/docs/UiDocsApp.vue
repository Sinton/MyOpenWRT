<script setup>
import { ActionBar, Alert, Badge, Button, Card, CopyText, Collapse, CollapseItem, Dialog, Disclosure, Dropdown, FormItem, Link, Menu, SelectableItem, Skeleton, StatusDot, Tooltip, Feedback, FilterChip, Icon, Input, Mask, Modal,
  Pagination, Popover, Progress, Search, Segmented, Select, SelectOption, SelectOptGroup, MenuItem, SettingRow, Statistic, Switch, Table, Tabs, Tag, Toast } from '@myopenwrt/ui'
import tokens from '@myopenwrt/ui/tokens'
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { GITHUB_REPO_URL, device, Protocol, Scenario, portStatus, portNames } from '@/domain/dashboard.js'
import GithubMark from '@/components/common/GithubMark.vue'
import { previewNetwork, Peer } from '@/domain/network/topology.js'
import { timeOptions } from '@/domain/traffic/filters.js'
import NetworkTopology from '@/components/common/topology/NetworkTopology.vue'

const expanded = ref('')
const sectionOpen = ref(false)
const inlineMenuOpen = ref(false)
const skeletonHeadless = ref(false)
const exampleValue = ref('')
const sizes = [
  {name:'small',label:'紧凑'},
  {name:'middle',label:'标准'},
  {name:'large',label:'宽松'}
]
const defaultSize = 'middle'
const size = ref(defaultSize)
const compact = ref(false)
const masked = ref(false)
const notice = ref(false)
const title = ref('')
const note = ref('')
const modalOpen = ref(false)
const toastDuration = 2400
const feedbackOptions = [
  {value:'empty',label:'空状态'}, {value:'loading',label:'加载中'}, {value:'error',label:'读取失败'}
]
const feedback = ref(feedbackOptions[0].value)
const feedbackText = {loading:'正在读取…',empty:'暂无记录',error:'读取失败'}
const skeletonOptions = [
  {value:'lines',label:'文本行'},
  {value:'card',label:'卡片'},
  {value:'form',label:'表单'},
  {value:'table',label:'表格'},
  {value:'panel',label:'面板'},
  {value:'block',label:'数值块'}
]
const skeletonVariant = ref(skeletonOptions[0].value)
const page = ref(1)
const pageSize = 2
const traffic = [
  {day:'今天',received:'8.42 GB',sent:'1.06 GB'},
  {day:'昨天',received:'12.08 GB',sent:'2.24 GB'},
  {day:'前天',received:'9.63 GB',sent:'1.78 GB'},
  {day:'3 天前',received:'6.52 GB',sent:'1.52 GB'}
]
const pages = Math.ceil(traffic.length/pageSize)
const visible = computed(()=>traffic.slice((page.value-1)*pageSize,page.value*pageSize))
let timer
function confirmExample() {
  modalOpen.value = false
  showNotice()
}
function showNotice() {
  notice.value = true
  clearTimeout(timer)
  timer = setTimeout(()=>{notice.value=false},toastDuration)
}
onBeforeUnmount(()=>clearTimeout(timer))
const selectedChip = ref(false)
const dark = ref(true)
const online = ref(true)
const peer = ref(Peer.MESH)
const query = ref('')
const dialog = ref('')
const interval = ref(timeOptions[0].value)
const shell = ref(null)
const values = ref({})
const palette = Object.entries(tokens.catalog.colors)
const spaces = Object.keys(tokens.foundation.spacing)
const peers = [{label:device.downstream,value:Peer.MESH},{label:'有线局域网',value:Peer.LAN}]
const fonts = tokens.catalog.textStyles
const levels = Object.keys(fonts)
const selected = ref(levels[0])
const region = ref('east')
const command = ref('')
const actions = [
  {command:'preview', label:'预览', icon:'FileText'},
  {command:'edit', label:'编辑', icon:'Pencil', disabled:true},
  {command:'remove', label:'移除', icon:'Trash2', danger:true}
]
function previewCommand(key) {
  command.value = actions.find(action => action.command === key)?.label ?? ''
}
const network = computed(() => {
  const rates = portStatus(online.value ? Scenario.OK : Scenario.DOWN)
  const ports = portNames.map((name,i) => ({ name, speed:rates[i] }))
  const data = previewNetwork(ports, '00:00:00', Protocol.PPP, online.value)
  if (peer.value===Peer.LAN) {
    data.peer = { kind:Peer.LAN, name:'有线局域网', detail:'链路已建立' }
  }
  return data
})
const filtered = computed(() => palette.filter(([key,name]) => (key+name).includes(query.value.trim().toLowerCase())))
function refreshTokens() {
  if (!shell.value) { return }
  const style = getComputedStyle(shell.value)
  const keys = [...palette.map(([key]) => key), ...spaces, ...Object.values(fonts)]
  values.value = Object.fromEntries(keys.map(key => [key,style.getPropertyValue('--'+key).trim()]))
}
onMounted(refreshTokens)
watch(dark,refreshTokens,{flush:'post'})
function reset() {
  size.value = defaultSize
  expanded.value = ''
  sectionOpen.value = false
  inlineMenuOpen.value = false
  skeletonHeadless.value = false
  exampleValue.value = ''
  compact.value = false
  masked.value = false
  notice.value = false
  title.value = ''
  note.value = ''
  page.value = 1
  feedback.value = feedbackOptions[0].value
  skeletonVariant.value = skeletonOptions[0].value
  selectedChip.value = false
  interval.value = timeOptions[0].value
  online.value = true
  peer.value = Peer.MESH
  query.value = ''
  selected.value = levels[0]
  region.value = 'east'
  command.value = ''
}
</script>
<template>
<div class="shell" :class="{dark}" ref="shell">
  <div class="catalog stack">
    <div class="row">
      <div><small class="eyebrow">MYOPENWRT / UI</small><h1>设计语言与组件</h1></div>
      <div class="inline top-actions">
        <Button variant="link" icon="RefreshCw" :size="15" @click="reset">重置示例</Button>
        <Link external variant="icon" label="GitHub 仓库" :href="GITHUB_REPO_URL"><GithubMark/></Link>
        <Button variant="icon" :icon="dark ? 'Sun':'Moon'" :label="dark ? '浅色模式':'深色模式'" @click="dark=!dark"/>
      </div>
    </div>
    <nav class="inline jump" aria-label="组件分类">
      <a href="#display">数据展示</a><a href="#overlay">弹层与反馈</a><a href="#controls">表单与筛选</a>
      <a href="#tokens">设计变量</a><a href="#business">业务组件</a>
    </nav>

    <div class="equal" id="display">
      <Card title="卡片与信息行" :compact="compact">
        <template #actions><small>Card · SettingRow</small></template>
        <SettingRow label="紧凑模式"><Switch label="紧凑模式" :checked="compact" @toggle="compact=$event"/></SettingRow>
        <SettingRow label="设备名称" :value="device.name"/>
        <SettingRow label="复制文本"><CopyText value="02:00:00:00:00:01" label="示例地址"/></SettingRow>
        <SettingRow label="连接状态">
          <Tag :tone="online ? 'positive':'warning'">{{online ? '已连接':'未连接'}}</Tag>
        </SettingRow>
        <template #footer>
          <div class="row"><span>卡片页脚</span><Button variant="link" @click="dialog='状态详情'">查看详情<Icon name="ChevronRight" :size="15"/></Button></div>
        </template>
      </Card>
      <Card title="进度条" class="meters">
        <template #actions><small>Progress</small></template>
        <div class="stack tracks">
          <div><Progress label="示例进度" :value="online ? 72 : 0" show-value/></div>
          <div><Progress label="内存使用率" :value="42" tone="teal" show-value/></div>
          <div><Progress label="订阅用量" :value="86" tone="warning" show-value/></div>
        </div>
        <template #footer>
          <div class="row">联动 WAN 状态<Button variant="link" @click="online=!online">{{online ? '断开示例':'连接示例'}}</Button></div>
        </template>
      </Card>
    </div>
    <div id="overlay" class="equal" @keydown.esc="masked=false">
      <Card title="弹窗与遮罩">
        <template #actions><small>Modal · Dialog · Mask · Toast</small></template>
        <div class="examples inline">
          <Button variant="primary" @click="modalOpen=true">打开弹窗</Button>
          <Button @click="masked=!masked">{{masked ? '移除遮罩':'显示遮罩'}}</Button>
          <Button @click="showNotice">轻提示</Button>
        </div>
        <div class="preview">
          <div class="inline"><Icon name="Layers"/>遮罩预览</div>
          <Mask v-if="masked" local label="移除示例遮罩" @dismiss="masked=false"/>
        </div>
      </Card>
      <Card title="状态反馈">
        <template #actions><small>Tabs · Feedback · Skeleton</small></template>
        <Tabs v-model="feedback" :options="feedbackOptions" label="反馈类型"/>
        <Feedback :state="feedback">{{feedbackText[feedback]}}
          <template v-if="feedback==='error'" #action><Button variant="link" @click="feedback='empty'">重试</Button></template>
        </Feedback>
      </Card>
    </div>
    <Card title="骨架占位">
      <template #actions>
        <div class="inline">
          <Switch label="无头部骨架" :checked="skeletonHeadless" @toggle="skeletonHeadless=$event"/>
          <small>Skeleton</small>
        </div>
      </template>
      <Tabs v-model="skeletonVariant" :options="skeletonOptions" label="骨架布局"/>
      <div class="skeleton-demo">
        <Skeleton :variant="skeletonVariant" :headless="skeletonHeadless" :rows="3" label="正在加载示例内容"/>
      </div>
    </Card>
    <div class="equal" id="controls">
      <Card title="文本输入">
        <template #actions><small>FormItem · Input · ActionBar</small></template>
        <div class="stack fields">
          <FormItem label="名称" v-slot="{control}">
            <Input v-bind="control" v-model="title" :control-size="size" placeholder="请输入名称"/>
          </FormItem>
          <FormItem label="备注" v-slot="{control}">
            <Input v-bind="control" v-model="note" multiline rows="2" placeholder="输入多行内容"/>
          </FormItem>
        </div>
        <ActionBar>
          <Button variant="link" @click="title='';note=''">清空输入</Button>
          <Button variant="primary" @click="modalOpen=true">预览输入</Button>
        </ActionBar>
      </Card>
      <Card title="提醒与筛选">
        <template #actions><small>Badge · FilterChip · Popover</small></template>
        <div class="examples inline">
          <Badge :count="8"/>
          <FilterChip v-model="selectedChip" :count="3">警告</FilterChip>
          <Tag tone="info">通知</Tag><Tag tone="warning">警告</Tag><Tag tone="danger">错误</Tag>
          <Popover label="消息示例"><template #trigger><Icon name="Bell"/></template>
            <Feedback>暂无消息</Feedback>
          </Popover>
        </div>
        <SettingRow label="下拉选择"><Select label="时间范围示例" v-model="interval" :options="timeOptions"/></SettingRow>

        <SettingRow label="按钮">
          <div class="inline"><Button disabled>已禁用</Button><Button variant="link" @click="reset">重置</Button></div>
        </SettingRow>
      </Card>
    </div>
    <div class="equal">
      <Card title="选择器">
        <template #actions><small>Select · SelectOption · SelectOptGroup</small></template>
        <div class="stack fields">
          <Select block control-size="middle" label="等宽时间范围示例" v-model="interval" :options="timeOptions">
            <template #option="{option}"><span class="inline"><Icon name="Clock3" :size="14"/>{{option.label}}</span></template>
          </Select>
          <Select block searchable control-size="middle" label="搜索区域" v-model="region">
            <SelectOptGroup label="常用区域">
              <SelectOption value="east">华东</SelectOption>
              <SelectOption value="south" disabled>华南</SelectOption>
            </SelectOptGroup>
            <SelectOptGroup label="其他区域">
              <SelectOption value="north" label="华北"><strong>华北</strong></SelectOption>
              <SelectOption value="west">西部</SelectOption>
            </SelectOptGroup>
          </Select>
          <div class="inline">
            <Select label="加载选项示例" loading model-value=""/>
            <Select label="空选项示例" :options="[]" model-value=""/>
          </div>
        </div>
      </Card>
      <Card title="操作菜单">
        <template #actions><small>Dropdown · Menu · MenuItem</small></template>
        <SettingRow label="数据配置">
          <Dropdown label="更多操作" :items="actions" @command="previewCommand"/>
        </SettingRow>
        <SettingRow label="自定义菜单">
          <Dropdown label="示例设置" @command="previewCommand">
            <template #trigger><Icon name="SlidersHorizontal" :size="16"/></template>
            <MenuItem command="preview" icon="FileText">预览</MenuItem>
            <MenuItem command="edit" icon="Pencil">编辑</MenuItem>
          </Dropdown>
        </SettingRow>
        <Disclosure v-model="inlineMenuOpen" label="内联菜单容器" summary="Menu">
          <Menu label="内联菜单示例" :items="actions" @command="previewCommand"/>
        </Disclosure>
        <SettingRow label="最近操作" :value="command || '—'"/>
      </Card>
    </div>
    <div class="equal">
      <Card title="控件尺寸">
        <template #actions><small>SelectableItem · Tooltip</small></template>
        <div class="size-options">
          <SelectableItem v-for="option in sizes" :key="option.name"
            :selected="size===option.name" @click="size=option.name">{{option.label}}</SelectableItem>
        </div>
        <div class="inline example-size">
          <Button :control-size="size" variant="primary" @click="size=defaultSize">恢复标准</Button>
          <Select :control-size="size" v-model="interval" label="尺寸示例时间范围" :options="timeOptions"/>
          <Tooltip label="尺寸说明" text="同时调整名称输入框、示例按钮和下拉框的高度。"/>
        </div>
      </Card>
      <Card title="状态与详情">
        <template #actions><small>Collapse · StatusDot</small></template>
        <Collapse v-model="expanded" class="sample-disclosures">
          <CollapseItem name="connection">
            <template #header>
              <StatusDot :tone="online ? 'positive':'warning'" glow>网络连接</StatusDot>
            </template>
            <Alert :type="online ? 'success':'warning'">{{online ? '已连接互联网':'WAN 连接已断开'}}</Alert>
          </CollapseItem>
          <CollapseItem name="equipment">
            <template #header><StatusDot tone="info">下游设备</StatusDot></template>
            <div class="row"><span>{{network.peer.name}}</span><Link href="#business">查看拓扑</Link></div>
          </CollapseItem>
        </Collapse>
        <Disclosure v-model="sectionOpen" label="单项展开" summary="Disclosure">
          <FormItem inline label="示例值" v-slot="{control}">
            <Input v-bind="control" v-model="exampleValue" control-size="middle"/>
          </FormItem>
        </Disclosure>
      </Card>
    </div>
    <Card title="统计与表格">
      <template #actions><small>Statistic · Table · Pagination</small></template>
      <div class="stats">
        <Statistic label="今日接收" icon="ArrowDown" :value="traffic[0].received"/>
        <Statistic label="今日发送" icon="ArrowUp" :value="traffic[0].sent"/>
      </div>
      <Table label="用量示例" compact :columns="['日期','接收','发送']">
        <tr v-for="row in visible" :key="row.day"><td>{{row.day}}</td><td>{{row.received}}</td><td>{{row.sent}}</td></tr>
      </Table>
      <Pagination v-model="page" :pages="pages"/>
    </Card>

    <h2 id="tokens" class="section-title">设计变量</h2>
    <Card title="语义色彩">
      <template #actions><Search v-model="query" label="搜索颜色"/></template>
      <div v-if="filtered.length" class="colors">
        <div v-for="[key,name] in filtered" :key="key">
          <div class="swatch" :style="{background:'var(--'+key+')'}"></div>
          <b>{{name}}</b><small>{{values[key]}}</small>
        </div>
      </div>
      <p v-else class="note">没有匹配的颜色</p>
    </Card>

    <Card title="间距与字号">
      <template #actions><Select v-model="selected" label="文字样式">
        <SelectOption v-for="level in levels" :key="level" :value="level">{{level}}</SelectOption>
      </Select></template>
      <div class="spacing">
        <div v-for="n in spaces" :key="n"><i :style="{height:'var(--'+n+')'}"/><small>{{values[n]}}</small></div>
      </div>
      <div class="row"><span :style="{fontSize:'var(--'+fonts[selected]+')'}">MyOpenWRT 管理控制台</span>
        <small>{{values[fonts[selected]]}}</small></div>
    </Card>
    <h2 id="business" class="section-title">业务组件</h2>
    <NetworkTopology :network="network" @internet="dialog='互联网'" @router="dialog=network.name"
      @peer="dialog=network.peer.name" @diagnose="dialog='网口连线'">
      <Tag tone="preview">示例</Tag>
    </NetworkTopology>
    <div class="controls row">
      <div class="inline"><Icon name="EthernetPort"/>WAN 连接<Switch label="WAN 连接" :checked="online" @toggle="online=$event"/></div>
      <Segmented label="下游设备" v-model="peer" :options="peers"/>
    </div>
    <Dialog :title="dialog" @dismiss="dialog=''">
      <SettingRow label="WAN" :value="network.wan.speed"/>
      <SettingRow label="LAN1" :value="network.peer.name"/>
    </Dialog>
    <Modal v-model:open="modalOpen" title="弹窗示例">
      <SettingRow label="名称" :value="title || device.name"/>
      <SettingRow label="备注" :value="note || '—'"/>
      <template #footer="{ close }">
        <Button @click="close">取消</Button>
        <Button variant="primary" @click="confirmExample">确认</Button>
      </template>
    </Modal>
    <Toast v-if="notice">操作成功</Toast>
  </div>
</div>
</template>
<style scoped>
.catalog {max-width:1190px;margin:auto;padding:var(--space-8) var(--pad)}
.eyebrow {letter-spacing:.18em;color:var(--accent);font-size:var(--text-xs)}
h1 {margin-top:var(--space-1)}
.jump {gap:var(--space-6);flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:var(--space-4)}
.jump a {text-decoration:none;color:var(--secondary);font-weight:var(--weight-medium)}
.jump a:hover,.jump a:focus-visible {color:var(--accent)}
[id] {scroll-margin-top:var(--space-5)}
.section-title {margin-top:var(--space-4)}
.tracks,.fields {margin-top:var(--space-5)}
.tracks {gap:var(--space-4)}
.size-options {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-2);margin-block:var(--space-5)}
.example-size {flex-wrap:wrap;min-height:var(--control-large);gap:var(--space-3)}
.sample-disclosures {margin-top:var(--space-4)}
.sample-disclosures .alert,.sample-disclosures .row {padding:var(--space-3)}
@media(max-width:560px) {
  .size-options {font-size:var(--text-caption)}
}
.meters {display:flex;flex-direction:column;justify-content:space-between}
.preview {position:relative;display:grid;place-items:center;min-height:88px;background:var(--soft);color:var(--muted);border-radius:var(--radius-control)}
.preview .inline {font-size:var(--text-label)}
.skeleton-demo {padding-top:var(--space-4)}
.stats {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin-block:var(--space-6)}
.stats>:last-child {border-left:1px solid var(--line)}
.top-actions {gap:var(--space-4)}
.controls {padding:0 var(--space-2);margin-bottom:var(--space-5)}
.controls .inline {gap:var(--space-3)}
.controls .segments {margin:0;width:min(330px,100%)}
.filter {width:min(180px,50%)}
.colors,.spacing {display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:var(--space-3);margin-top:var(--space-5)}
.colors {grid-template-columns:repeat(9,minmax(0,1fr))}
.colors small {display:block;font-variant-numeric:tabular-nums}
.swatch {border-radius:var(--radius-control);height:55px;margin-bottom:var(--space-2);border:1px solid var(--line)}
.spacing {align-items:end;margin-block:var(--space-5)}
.spacing i {display:block;background:var(--accent);border-radius:2px;margin-bottom:var(--space-1)}
.examples {flex-wrap:wrap;margin:var(--space-6) 0;gap:var(--space-2)}
@media(max-width:770px){
  .colors {grid-template-columns:repeat(3,minmax(0,1fr))}
  .jump {justify-content:space-between;gap:var(--space-1);font-size:var(--text-caption)}
  .top-actions {gap:var(--space-2)}
  .catalog {padding-top:var(--space-5)}
  .controls {flex-wrap:wrap;row-gap:var(--space-4)}
  .controls .segments {order:3;width:100%}
  .spacing {gap:var(--space-1)}
  .spacing small,.colors small {font-size:var(--text-xs)}
}
</style>
