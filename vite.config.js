import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tokensToCss } from './packages/ui/src/tokens/tokensToCss.js'

const targets = {
  preview: {
    root: resolve('apps/console'),
    input: resolve('apps/console/index.html'),
    outDir: resolve('dist/site/console'),
    sameOriginConnect: false
  },
  'ui-docs': {
    root: resolve('packages/ui/docs'),
    input: resolve('packages/ui/docs/index.html'),
    outDir: resolve('dist/site/ui-docs'),
    sameOriginConnect: false
  },
  device: {
    root: resolve('apps/console'),
    input: resolve('apps/console/index.html'),
    outDir: resolve('dist/device'),
    sameOriginConnect: true
  },
  firmware: {
    root: resolve('apps/console'),
    input: resolve('apps/console/index.html'),
    outDir: resolve('dist/firmware'),
    sameOriginConnect: true
  }
}

const SHORT_HASH_LEN = 6
const GIT_HASH_RE = /^[0-9a-f]{6,40}$/

function resolveGitShortHash() {
  const fromEnv = (process.env.VITE_GIT_HASH || '').trim().toLowerCase()
  if (GIT_HASH_RE.test(fromEnv)) {
    return fromEnv.slice(0, SHORT_HASH_LEN)
  }
  try {
    const commit = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: resolve('.'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim().toLowerCase()
    return /^[0-9a-f]{40}$/.test(commit) ? commit.slice(0, SHORT_HASH_LEN) : ''
  } catch {
    return ''
  }
}

const appVersion = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).version
const appGitHash = resolveGitShortHash()
const tokenPath = resolve('packages/ui/src/tokens/design.tokens.json')
const tokenModule = 'virtual:design-tokens.css'

const designTokens = {
  name: 'myopenwrt-design-tokens',
  resolveId(id) {
    if (id === tokenModule) { return '\0' + tokenModule }
  },
  load(id) {
    if (id !== '\0' + tokenModule) { return }
    this.addWatchFile(tokenPath)
    return tokensToCss(JSON.parse(readFileSync(tokenPath, 'utf8')))
  }
}

const SPEEDTEST_ORIGINS = { global: 'https://speed.cloudflare.com', domestic: 'https://cdn.npmmirror.com' }

const sameOriginPolicy = {
  name: 'myopenwrt-same-origin-csp',
  transformIndexHtml(html) {
    return html.replace("connect-src 'none'", `connect-src 'self' ${Object.values(SPEEDTEST_ORIGINS).join(' ')}`)
  }
}

export default defineConfig(({ mode }) => {
  const target = targets[mode] ?? targets.preview
  return {
    root: target.root,
    envDir: resolve('.'),
    define: {
      __SPEED_ORIGINS__: JSON.stringify(SPEEDTEST_ORIGINS),
      __MYOPENWRT_VERSION__: JSON.stringify(appVersion),
      __MYOPENWRT_GIT_HASH__: JSON.stringify(appGitHash)
    },
    resolve: {
      alias: [
        { find: '@myopenwrt/ui/tokens', replacement: tokenPath },
        { find: '@myopenwrt/ui', replacement: resolve('packages/ui/src/index.js') },
        { find: '@', replacement: resolve('apps/console') }
      ]
    },
    base: './',
    plugins: [
      designTokens,
      vue(),
      viteSingleFile(),
      ...(target.sameOriginConnect ? [sameOriginPolicy] : [])
    ],
    build: {
      outDir: target.outDir,
      rollupOptions: {
        input: target.input
      },
      emptyOutDir: true,
      target: 'es2020',
      modulePreload: false
    }
  }
})
