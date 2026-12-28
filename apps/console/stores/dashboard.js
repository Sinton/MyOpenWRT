import { inject, onScopeDispose, reactive, ref } from 'vue'
import { createSubscriptions } from './subscriptions.js'
import { createPreviewSandbox, createPreviewState } from './previewSandbox.js'
import { LogTab } from '@/domain/monitor/logs.js'
import { LivePage } from '@/domain/navigation.js'
import { NetworkTab, SystemTab } from '@/domain/network/management.js'
import {
  readDarkPreference,
  readRatePreference,
  readReducedMotionPreference,
  writeDarkPreference,
  writeRatePreference,
  writeReducedMotionPreference
} from '@/domain/preferences.js'
import { Page, Timing } from '@/domain/dashboard.js'

export const dashboardKey = Symbol('dashboard')
export const useDashboard = () => inject(dashboardKey)

const LIVE_CLOCK_INTERVAL_MS = 30 * Timing.SECOND
const deviceOnly = import.meta.env.MODE === 'firmware' || import.meta.env.MODE === 'device'

export function createDashboard(liveConsole = false, readOnlyDevice = false, onSessionExpired = null) {
  const start = Date.now()
  const now = ref(start)
  const clockInterval = (!deviceOnly && !liveConsole) ? Timing.SECOND : LIVE_CLOCK_INTERVAL_MS
  let timer
  let hideMessage

  function syncTimer() {
    clearInterval(timer)
    if (!document.hidden) {
      now.value = Date.now()
      timer = setInterval(() => {
        now.value = Date.now()
      }, clockInterval)
    }
  }
  syncTimer()
  document.addEventListener('visibilitychange', syncTimer)

  const previewFields = (!deviceOnly && !liveConsole) ? createPreviewState(start) : {}
  const state = reactive({
    page: Page.HOME,
    logTab: LogTab.SYSLOG,
    adminTabs: {
      [Page.NETWORK]: NetworkTab.LAN,
      [Page.SYSTEM]: SystemTab.ACCOUNT
    },
    rateUnit: readRatePreference(),
    speedIntent: null,
    testingSpeed: false,
    dark: readDarkPreference(),
    reduceMotion: readReducedMotionPreference(),
    menu: false,
    panel: null,
    busy: null,
    profiles: [],
    currentId: null,
    editId: null,
    canFetchSubscriptions: liveConsole && !readOnlyDevice,
    notice: '',
    ...previewFields
  })

  onScopeDispose(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', syncTimer)
    clearTimeout(hideMessage)
  })

  function message(label) {
    state.notice = label
    clearTimeout(hideMessage)
    hideMessage = setTimeout(() => {
      state.notice = ''
    }, Timing.TOAST)
  }

  const sandbox = (!deviceOnly && !liveConsole)
    ? createPreviewSandbox(state, now, start, message)
    : null

  const log = sandbox
    ? sandbox.log
    : (label, port) => message(port ? port + ' · ' + label : label)

  function open(panel, id = state.currentId) {
    if (state.busy) {
      return
    }
    state.editId = id
    state.panel = panel
  }

  function navigate(page, options = {}) {
    if (state.panel && state.busy) {
      return
    }
    state.menu = false
    state.panel = null
    if (page === Page.NETWORK) {
      state.adminTabs[Page.NETWORK] = options.networkTab ?? NetworkTab.LAN
    } else if (page === Page.SYSTEM) {
      state.adminTabs[Page.SYSTEM] = options.systemTab ?? SystemTab.ACCOUNT
    } else if (page === LivePage.LOGS) {
      state.logTab = options.logTab ?? LogTab.SYSLOG
    }
    state.page = page
    window.scrollTo({ top: 0 })
  }

  function openLogs(tab = LogTab.SYSLOG) {
    navigate(LivePage.LOGS, { logTab: tab })
  }

  function toggleTheme() {
    state.dark = !state.dark
    writeDarkPreference(state.dark)
  }

  function setReduceMotion(reduced) {
    state.reduceMotion = Boolean(reduced)
    writeReducedMotionPreference(state.reduceMotion)
  }

  function setRateUnit(unit) {
    state.rateUnit = unit
    writeRatePreference(unit)
  }

  function testNodeSpeed(profileId, nodeId) {
    state.speedIntent = { profileId, nodeId }
    navigate(Page.DIAG)
  }

  const speedResults = reactive(new Map())
  const subscriptions = createSubscriptions(state, log, onSessionExpired)

  return {
    state,
    now,
    ...(sandbox ?? {}),
    ...subscriptions,
    speedResults,
    testNodeSpeed,
    setRateUnit,
    open,
    navigate,
    openLogs,
    toggleTheme,
    setReduceMotion,
    notify: message
  }
}
