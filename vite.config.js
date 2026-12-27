import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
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

const appVersion = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).version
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

const sameOriginPolicy = {
  name: 'myopenwrt-same-origin-csp',
  transformIndexHtml(html) {
    return html.replace("connect-src 'none'", "connect-src 'self'")
  }
}

export default defineConfig(({ mode }) => {
  const target = targets[mode] ?? targets.preview
  return {
    root: target.root,
    envDir: resolve('.'),
    define: { __MYOPENWRT_VERSION__: JSON.stringify(appVersion) },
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
