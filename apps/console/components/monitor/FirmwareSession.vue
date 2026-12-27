<script setup>
import { onMounted, ref } from 'vue'
import { Alert, Button, Card, Feedback, FormItem, Icon, Input, Link, Skeleton, Toast } from '@myopenwrt/ui'
import { firmwareRequest, FORBIDDEN, UNAUTHORIZED } from '@/api/firmware.js'

const username = ref('root')
const password = ref('')
const admin = ref(false)
const authenticated = ref(false)
const checking = ref(true)
const offline = ref(false)
const busy = ref(false)
const error = ref('')

async function checkSession() {
  checking.value = true
  error.value = ''
  try {
    const response = await firmwareRequest('session')
    admin.value = response.ok && (await response.json()).admin===true
    authenticated.value = response.ok
    offline.value = ![UNAUTHORIZED, FORBIDDEN].includes(response.status) && !response.ok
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
      admin.value = (await response.json()).admin===true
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

onMounted(checkSession)
</script>

<template>
  <template v-if="authenticated">
    <slot :admin="admin" :on-session-expired="expire" :end-session="signOut" :signing-out="busy"/>
    <div v-if="error" class="shell dark login-notice"><Toast alert>{{error}}</Toast></div>
  </template>
  <main v-else class="shell dark login-shell">
    <Card class="login-card">
      <div class="login-heading">
        <Icon name="Router" :size="24"/>
        <h1>MyOpenWRT</h1>
      </div>
      <Skeleton v-if="checking" variant="form" :rows="2">正在检查 OpenWrt 会话…</Skeleton>
      <Feedback v-else-if="offline" state="error">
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
.login-shell {display:grid;place-items:center;min-height:100dvh;padding:var(--space-4)}
.login-card {display:grid;gap:var(--space-6);width:min(100%,24rem);padding:var(--space-8)}
.login-heading {display:flex;gap:var(--space-3);align-items:center}
.login-heading h1 {margin:0;font-size:var(--text-display)}
.login-form {display:grid;gap:var(--space-4);--input-background:var(--pale)}
.login-notice {display:contents}
</style>
