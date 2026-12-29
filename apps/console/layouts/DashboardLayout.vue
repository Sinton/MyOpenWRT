<script setup>
import { Button, Icon, Link, Mask, StatusDot, Tag, Toast } from '@myopenwrt/ui'
import { ref, provide, computed, watch, watchEffect } from 'vue'
import { Page, Panel, GITHUB_REPO_URL, appGitHash, appVersion, device, githubCommitUrl, portNames, ranges, routerDisplayNames } from '@/domain/dashboard.js'
import GithubMark from '@/components/common/GithubMark.vue'
import { preferredPortName } from '@/domain/traffic/filters.js'
import { dashboardKey, createDashboard } from '@/stores/dashboard.js'
import DashboardDialogs from './DashboardDialogs.vue'
import { LivePage, navigation } from '@/domain/navigation.js'
import { luciBase, managementOrigin } from '@/domain/tools/directory.js'
import MessageBell from '@/components/monitor/MessageBell.vue'
import { useHashRoute } from '@/composables/useHashRoute.js'
import { useMessageCenter } from '@/composables/useMessageCenter.js'
import MonitorView from '@/views/MonitorView.vue'
import ProxyView from '@/views/ProxyView.vue'

const props = defineProps({
  monitor:Object, isPreview:Boolean, deviceMode:Boolean, readOnlyDevice:Boolean,
  signingOut:Boolean, endSession:Function
})
const luci = luciBase(managementOrigin())
const readOnly = computed(() => props.readOnlyDevice ?? (props.deviceMode && !props.isPreview))
const context = createDashboard(
  Boolean(props.monitor),
  readOnly.value,
  props.isPreview ? msg => context.notify(msg || '已在样板站模拟会话更新') : props.monitor?.onSessionExpired
)
if (props.isPreview && props.monitor) {
  props.monitor.onSessionExpired = msg => context.notify(msg || '已在样板站模拟会话更新')
}
if (props.monitor) { context.center = useMessageCenter(context,props.monitor) }
watchEffect(() => {
  context.state.canTestNode = Boolean(props.monitor?.admin)
})
provide(dashboardKey, context)
const { state, navigate, open, toggleTheme } = context
useHashRoute(context, computed(() => ({
  live: Boolean(props.monitor),
  admin: Boolean(props.monitor?.admin),
  readOnly: Boolean(readOnly.value)
})))
const menuOpen = ref(null)
const selectedPort = ref(portNames[0])
const selectedRange = ref(ranges[0].seconds)
watch(() => props.monitor?.sample?.ports, ports => {
  if (ports?.length) {
    selectedPort.value = preferredPortName(ports, selectedPort.value)
  }
}, { immediate: true })
watch(() => props.monitor?.sample?.proxy, proxy => {
  if (proxy) { context.syncProxy(proxy) }
}, { immediate: true })
const activeNav = computed(() => {
  if (props.monitor?.admin && state.page===LivePage.PORTS) { return Page.DIAG }
  return state.page===LivePage.SYSTEM ? Page.HOME : state.page
})
const primary = computed(() =>
  navigation(Boolean(props.monitor), props.monitor?.admin)
    .filter(item => !readOnly.value || item.name !== Page.PROXY)
)
const firmware = computed(() => {
  if (!props.monitor) { return device.firmware }
  return props.monitor.sample ? 'OpenWrt ' + props.monitor.sample.version : ''
})
const modelLabel = computed(() => {
  if (!props.monitor) { return device.model }
  const model = props.monitor.sample?.system?.model
  return model ? routerDisplayNames(model, true).sidebar : (props.monitor.sample ? device.model : 'OpenWrt 路由器')
})
function more() {
  state.menu = false
  open(Panel.MORE)
}
function closeMenu() {
  state.menu = false
  menuOpen.value.focus()
}
</script>
<template>
<div class="shell" :class="{ dark:state.dark, visible:state.menu, still:state.reduceMotion }" @keydown.esc="state.menu && closeMenu()">
  <Mask v-if="state.menu" label="关闭侧栏" class="menu-mask" @dismiss="closeMenu"/>
  <aside>
    <div class="brand">
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <path d="M1 5H9L18 17L27 5H35L21 22L18 34L15 22Z" fill="currentColor"/>
        <path d="M17.9 12L13 5H23Z" fill="var(--accent)"/>
      </svg>
      {{device.name}}
      <Button class="mobile" variant="icon" label="收起菜单" icon="X" @click="closeMenu"/>
    </div>
    <nav aria-label="主导航">
      <div class="nav-group">
        <button v-for="item in primary" :key="item.name" :aria-label="item.name" :aria-current="activeNav===item.name ? 'page':undefined" @click="navigate(item.name)">
          <Icon :name="item.icon" :size="20"/>{{item.name}}<small v-if="item.preview">模拟</small>
        </button>
      </div>
      <div class="nav-group">
        <button :aria-current="primary.some(item => item.name===activeNav) ? undefined : 'page'" aria-haspopup="dialog" :disabled="!!state.busy" @click="more">
          <Icon name="SlidersHorizontal" :size="20"/>{{Panel.MORE}}<Icon name="ChevronRight" :size="15"/>
        </button>
        <template v-if="monitor">
          <Link external v-if="luci" :href="luci" variant="plain" :icon="false"><Icon name="ExternalLink"/>LuCI 完整后台</Link>
        </template>
      </div>
    </nav>
    <div class="side-device">
      <Icon name="Router" :size="23"/>
      <div>
        <strong>{{modelLabel}}</strong>
        <small v-if="firmware">{{firmware}}</small>
        <small class="side-version">MyOpenWRT {{appVersion}}</small>
        <small v-if="appGitHash" class="side-commit">git commit: <Link external variant="plain" :icon="false" class="commit-link" :label="'查看提交 '+appGitHash" :href="githubCommitUrl(appGitHash)"><code>{{appGitHash}}</code></Link></small>
      </div>
    </div>
  </aside>
  <main>
    <header>
      <button class="icon mobile" ref="menuOpen" aria-label="打开菜单" @click="state.menu=true"><Icon name="Menu" :size="22"/></button>
      <h1>{{state.page===LivePage.PORTS ? activeNav : state.page}}</h1>
      <Tag v-if="isPreview" tone="preview">模拟数据</Tag>
      <div class="tools">
        <span class="health" :class="{warn:monitor?.error || !monitor?.sample}"><StatusDot :tone="monitor?.error || !monitor?.sample ? 'warning' : 'positive'" glow>{{monitor?.status ?? '正在连接'}}</StatusDot></span>
        <span class="divider"/>
        <Link external variant="icon" label="GitHub 仓库" :href="GITHUB_REPO_URL"><GithubMark/></Link>
        <Button variant="icon" :aria-label="state.dark ? '浅色模式' : '深色模式'" @click="toggleTheme"><Icon :name="state.dark?'Sun':'Moon'" :size="20"/></Button>
        <MessageBell v-if="monitor"/>
        <Button v-if="endSession" variant="icon" label="退出登录" icon="LogOut" :busy="signingOut" @click="endSession"/>
      </div>
    </header>
    <div class="workspace">
      <ProxyView v-if="state.page===Page.PROXY"/>
      <MonitorView v-else v-model="selectedPort" v-model:seconds="selectedRange"
        v-model:resource-seconds="monitor.resourceSeconds" :monitor="monitor" :luci="luci"
        :device-mode="readOnly" :is-preview="isPreview"/>
    </div>
  </main>
  <DashboardDialogs :device-mode="deviceMode"/>
  <Toast v-if="state.notice">{{state.notice}}</Toast>
</div>
</template>
<style scoped>
.nav-group a {display:flex;align-items:center;gap:var(--space-3);color:var(--muted);padding:0 var(--space-4);height:45px;border-radius:var(--radius-md);text-decoration:none}
.nav-group a:hover {background:var(--soft);color:var(--ink)}
.nav-group small {margin-left:auto;font-size:var(--text-xs)}
.side-device>div {min-width:0}
.side-version,.side-commit {white-space:nowrap}
.commit-link {display:inline;color:inherit}
.side-commit code {font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:var(--text-xs);padding:1px 5px;border-radius:4px;background:var(--soft);color:var(--secondary);line-height:1.35;transition:color var(--motion-fast),background-color var(--motion-fast)}
.commit-link:hover code {color:var(--accent);background:var(--wash)}
@media(max-width:1240px){
  .side-device small {font-size:var(--text-xs)}
}
@media(max-width:1080px){
  .nav-group a,.nav-group button {gap:var(--space-2);padding-inline:var(--space-2)}
}
@media(max-height:840px){
  .brand {height:72px}
  .nav-group {padding:var(--space-3) 0;gap:4px}
  .nav-group+.nav-group {padding-top:var(--space-3)}
  .nav-group a,.nav-group button {height:42px}
  .side-device {padding-block:var(--space-4) var(--space-5)}
}
</style>
