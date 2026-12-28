import { onMounted, onScopeDispose, watch } from 'vue'
import { Page } from '@/domain/dashboard.js'
import { formatRouteHash, parseHashRoute } from '@/domain/navigation.js'

export function useHashRoute(dashboard, capabilitiesRef) {
  const { state } = dashboard
  let syncingFromLocation = false
  let initialized = false

  function applyLocationHash() {
    const parsed = parseHashRoute(window.location.hash, capabilitiesRef.value)
    if (!parsed) { return }
    syncingFromLocation = true
    try {
      state.menu = false
      state.panel = null
      state.page = parsed.page
      if (parsed.logTab) {
        state.logTab = parsed.logTab
      }
      if (parsed.networkTab) {
        state.adminTabs[Page.NETWORK] = parsed.networkTab
      }
      if (parsed.systemTab) {
        state.adminTabs[Page.SYSTEM] = parsed.systemTab
      }
    } finally {
      syncingFromLocation = false
    }
  }

  watch(capabilitiesRef, () => {
    if (window.location.hash) {
      applyLocationHash()
    }
  })

  watch(
    () => [
      state.page,
      state.logTab,
      state.adminTabs[Page.NETWORK],
      state.adminTabs[Page.SYSTEM]
    ],
    () => {
      if (!initialized || syncingFromLocation) { return }
      const nextHash = formatRouteHash(state, capabilitiesRef.value)
      if (!window.location.hash && state.page === Page.HOME) { return }
      if (window.location.hash !== nextHash) {
        window.history.pushState(window.history.state, '', nextHash)
      }
    },
    { flush: 'sync' }
  )

  applyLocationHash()

  onMounted(() => {
    initialized = true
    window.addEventListener('hashchange', applyLocationHash)
    window.addEventListener('popstate', applyLocationHash)
  })

  onScopeDispose(() => {
    window.removeEventListener('hashchange', applyLocationHash)
    window.removeEventListener('popstate', applyLocationHash)
  })
}
