<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { Alert, Button, Card, Feedback, FormItem, Icon, Input, Link, Skeleton, Toast } from '@myopenwrt/ui'
import { firmwareRequest, FORBIDDEN, UNAUTHORIZED } from '@/api/firmware.js'
import { readStatus } from '@/api/monitor.js'
import PageSkeleton from '@/components/common/PageSkeleton.vue'
import { Page, appGitHash, appVersion, device } from '@/domain/dashboard.js'
import { parseHashRoute } from '@/domain/navigation.js'
import { readDarkPreference, readReducedMotionPreference } from '@/domain/preferences.js'

const SESSION_ROLE_KEY = 'myopenwrtRole'
const ROLE_ADMIN = 'admin'
const ROLE_VIEWER = 'viewer'

function readSessionRole() {
  try {
    const value = window.history.state?.[SESSION_ROLE_KEY]
    if (value === ROLE_ADMIN || value === ROLE_VIEWER) {
      return value
    }
  } catch {
    return null
  }
  return null
}

function writeSessionRole(isAdmin) {
  try {
    const current = window.history.state && typeof window.history.state === 'object'
      ? window.history.state
      : {}
    const role = isAdmin ? ROLE_ADMIN : ROLE_VIEWER
    if (current[SESSION_ROLE_KEY] === role) { return }
    window.history.replaceState({ ...current, [SESSION_ROLE_KEY]: role }, '')
  } catch {
    // Ignore history state errors in restricted browsing contexts
  }
}

function clearSessionRole() {
  try {
    const current = window.history.state
    if (!current || typeof current !== 'object' || !(SESSION_ROLE_KEY in current)) { return }
    const next = { ...current }
    delete next[SESSION_ROLE_KEY]
    window.history.replaceState(Object.keys(next).length ? next : null, '')
  } catch {
    // Ignore history state errors in restricted browsing contexts
  }
}

const cachedRole = readSessionRole()
const username = ref('root')
const password = ref('')
const admin = ref(cachedRole === ROLE_ADMIN)
const authenticated = ref(cachedRole !== null)
const checking = ref(cachedRole === null)
const prefetchedSample = shallowRef(null)
const offline = ref(false)
const busy = ref(false)
const error = ref('')
const dark = ref(readDarkPreference())
const reduceMotion = ref(readReducedMotionPreference())
const bootRoute = computed(() =>
  parseHashRoute(window.location.hash, { live: true, admin: true }) ?? { page: Page.HOME }
)

function syncPreferences() {
  dark.value = readDarkPreference()
  reduceMotion.value = readReducedMotionPreference()
}

async function verifySessionSilently() {
  try {
    const response = await firmwareRequest('session')
    if (response.ok) {
      const nextAdmin = (await response.json()).admin === true
      admin.value = nextAdmin
      writeSessionRole(nextAdmin)
    } else if ([UNAUTHORIZED, FORBIDDEN].includes(response.status)) {
      expire()
    }
  } catch {
    // Transient offline states while mounted are handled by useMonitor polling
  }
}

async function checkSession() {
  syncPreferences()
  checking.value = true
  error.value = ''
  try {
    const [response, initialSample] = await Promise.all([
      firmwareRequest('session'),
      readStatus().catch(() => null)
    ])
    if (response.ok) {
      const nextAdmin = (await response.json()).admin === true
      prefetchedSample.value = initialSample
      admin.value = nextAdmin
      writeSessionRole(nextAdmin)
      authenticated.value = true
      offline.value = false
    } else {
      clearSessionRole()
      prefetchedSample.value = null
      admin.value = false
      authenticated.value = false
      offline.value = ![UNAUTHORIZED, FORBIDDEN].includes(response.status)
    }
  } catch {
    offline.value = true
  } finally {
    checking.value = false
  }
}

async function signIn() {
  if (busy.value) { return }
  const credentials = { username: username.value, password: password.value }
  busy.value = true
  error.value = ''
  try {
    const response = await firmwareRequest('login', { credentials })
    if (response.ok) {
      const nextAdmin = (await response.json()).admin === true
      prefetchedSample.value = null
      admin.value = nextAdmin
      writeSessionRole(nextAdmin)
      authenticated.value = true
    } else if (response.status === UNAUTHORIZED) {
      error.value = '账号或密码不正确。'
    } else if (response.status === FORBIDDEN) {
      error.value = '登录被拒绝。请使用路由器的 LAN 地址并核对账号权限。'
    } else {
      error.value = '登录失败，请检查 OpenWrt 登录服务。'
    }
  } catch {
    error.value = '路由器登录服务暂不可用。'
  } finally {
    password.value = ''
    busy.value = false
  }
}

function expire(message) {
  syncPreferences()
  clearSessionRole()
  prefetchedSample.value = null
  authenticated.value = false
  error.value = message || '会话已失效，请重新登录。'
}

async function signOut() {
  if (busy.value) { return }
  busy.value = true
  error.value = ''
  try {
    const response = await firmwareRequest('logout')
    if (response.ok || [UNAUTHORIZED, FORBIDDEN].includes(response.status)) {
      syncPreferences()
      clearSessionRole()
      prefetchedSample.value = null
      authenticated.value = false
    } else {
      error.value = '退出失败，请重试。'
    }
  } catch {
    error.value = '退出失败，请重试。'
  } finally {
    busy.value = false
  }
}

function syncHistoryRole() {
  if (authenticated.value) {
    writeSessionRole(admin.value)
  }
}

onMounted(() => {
  window.addEventListener('hashchange', syncHistoryRole)
  if (authenticated.value) {
    verifySessionSilently()
  } else {
    checkSession()
  }
})

onUnmounted(() => {
  window.removeEventListener('hashchange', syncHistoryRole)
})
</script>

<template>
  <template v-if="authenticated">
    <slot :admin="admin" :initial-sample="prefetchedSample" :on-session-expired="expire" :end-session="signOut" :signing-out="busy"/>
    <div v-if="error" class="shell login-notice" :class="{ dark, still: reduceMotion }"><Toast alert>{{error}}</Toast></div>
  </template>
  <div v-else-if="checking" class="shell boot-shell" :class="{ dark, still: reduceMotion }">
    <aside aria-hidden="true">
      <div class="brand">
        <svg width="36" height="36" viewBox="0 0 36 36">
          <path d="M1 5H9L18 17L27 5H35L21 22L18 34L15 22Z" fill="currentColor"/>
          <path d="M17.9 12L13 5H23Z" fill="var(--accent)"/>
        </svg>
        {{device.name}}
      </div>
      <div class="boot-nav">
        <Skeleton variant="lines" :rows="6" :animated="!reduceMotion" label="正在加载导航"/>
      </div>
      <div class="side-device">
        <Icon name="Router" :size="23"/>
        <div>
          <strong>OpenWrt 路由器</strong>
          <small class="side-version">MyOpenWRT {{appVersion}}</small>
          <small v-if="appGitHash" class="side-commit">git commit: <code>{{appGitHash}}</code></small>
        </div>
      </div>
    </aside>
    <main>
      <header class="boot-header">
        <Skeleton variant="block" :animated="!reduceMotion" class="boot-title" label="正在加载页面标题"/>
      </header>
      <div class="workspace">
        <PageSkeleton :page="bootRoute.page" :network-tab="bootRoute.networkTab"
          :system-tab="bootRoute.systemTab" :animated="!reduceMotion"/>
      </div>
    </main>
  </div>
  <main v-else class="shell login-shell" :class="{ dark, still: reduceMotion }">
    <Card class="login-card">
      <div class="login-heading">
        <Icon name="Router" :size="24"/>
        <h1>MyOpenWRT</h1>
      </div>
      <Feedback v-if="offline" state="error">
        OpenWrt 登录服务暂不可用。
        <template #action><Button @click="checkSession">重试</Button></template>
      </Feedback>
      <form v-else class="login-form" @submit.prevent="signIn">
        <FormItem label="OpenWrt 账号" required v-slot="{control}">
          <Input v-bind="control" v-model.trim="username" name="username" autocomplete="username" :disabled="busy"/>
        </FormItem>
        <FormItem label="密码" v-slot="{control}">
          <Input v-bind="control" v-model="password" name="password" type="password" autocomplete="current-password" :disabled="busy"/>
        </FormItem>
        <Alert v-if="error" type="error">{{error}}</Alert>
        <Button type="submit" variant="primary" :busy="busy">{{busy ? '登录中…' : '登录'}}</Button>
        <Link href="../cgi-bin/luci/">打开 LuCI</Link>
      </form>
    </Card>
  </main>
</template>

<style scoped>
.boot-nav {padding:var(--space-5) var(--space-3)}
.boot-header {display:flex;align-items:center}
.boot-title {width:136px;height:28px;border-radius:var(--radius-sm)}
.side-device>div {min-width:0}
.side-version,.side-commit {white-space:nowrap}
.side-commit code {font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:var(--text-xs);padding:1px 5px;border-radius:4px;background:var(--soft);color:var(--secondary);line-height:1.35}
@media(max-width:1240px){
  .side-device small {font-size:var(--text-xs)}
}
@media(max-height:840px){
  .brand {height:72px}
  .side-device {padding-block:var(--space-4) var(--space-5)}
}
.login-shell {display:grid;place-items:center;min-height:100dvh;padding:var(--space-4);background:var(--page);color:var(--ink)}
.login-card {display:grid;gap:var(--space-6);width:min(100%,24rem);padding:var(--space-8)}
.login-heading {display:flex;gap:var(--space-3);align-items:center}
.login-heading h1 {margin:0;font-size:var(--text-display)}
.login-form {display:grid;gap:var(--space-4);--input-background:var(--pale)}
.login-notice {display:contents}
</style>
