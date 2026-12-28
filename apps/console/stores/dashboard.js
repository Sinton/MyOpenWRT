import { computed, ref, reactive, onScopeDispose, inject } from 'vue'
import { createSubscriptions } from './subscriptions.js'
import { LogTab } from '@/domain/monitor/logs.js'
import { LivePage } from '@/domain/navigation.js'
import { NetworkTab, SystemTab } from '@/domain/network/management.js'
import {
  readRatePreference, writeRatePreference, readDarkPreference,
  readReducedMotionPreference,
  writeDarkPreference,
  writeReducedMotionPreference
} from '@/domain/preferences.js'
import { Page, Panel, Scenario, Task, Timing, device, diagnostics, portNames,
  defaultSettings, portStatus, duration, clock } from '@/domain/dashboard.js'

export const dashboardKey = Symbol('dashboard')
export const useDashboard = () => inject(dashboardKey)
const refreshFrame = Timing.SECOND * Timing.SAMPLE
const historyLimit = 50
const initialEvents = [
  [48, '已连接', 'LAN1', '1 Gbps 全双工'],
  [52, '链路断开', 'LAN2', '—'],
  [96, '已恢复', 'LAN2', '1 Gbps 全双工'],
  [98, '链路断开', 'LAN2', '—'],
  [450, 'PPPoE 拨号成功']
]
export function createDashboard(liveConsole = false, readOnlyDevice = false) {
  const start = Date.now()
  const now = ref(start)
  const boot = ref(start - Timing.UPTIME * Timing.SECOND)
  let timer
  function syncTimer() {
    clearInterval(timer)
    if (!document.hidden) {
      now.value = Date.now()
      timer = setInterval(() => { now.value = Date.now() }, Timing.SECOND)
    }
  }
  syncTimer()
  document.addEventListener('visibilitychange', syncTimer)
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
    settings: defaultSettings(), scenario: Scenario.OK, notice: '',
    events: initialEvents.map(([ago, label, port, speed]) => ({
      time: start - ago * Timing.SECOND, label, port, speed
    })),
    checks: [], backup: null, range: 0
  })
  const frame = computed(() => Math.floor((now.value - start) / refreshFrame))
  const uptime = computed(() => duration(Math.floor((now.value - boot.value) / Timing.SECOND)))
  const online = computed(() => state.scenario !== Scenario.DOWN)
  const ports = computed(() => portNames.map((name, i) => ({
    name, speed: portStatus(state.scenario)[i],
    peer: ['光猫', device.downstream, '预留网口'][i]
  })))
  const summary = computed(() => {
    if (!online.value) { return '宽带已断开' }
    if (state.scenario === Scenario.SLOW) { return 'WAN 速率偏低' }
    if (state.scenario === Scenario.NODE) { return '代理节点超时' }
    return '网络正常'
  })
  let hideMessage
  let pending
  onScopeDispose(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', syncTimer)
    clearTimeout(hideMessage)
    clearTimeout(pending)
  })
  function message(label) {
    state.notice = label
    clearTimeout(hideMessage)
    hideMessage = setTimeout(() => { state.notice = '' }, Timing.TOAST)
  }
  function log(label, port, speed) {
    state.events.unshift({ time: Date.now(), label, port, speed })
    state.events.length = Math.min(state.events.length, historyLimit)
    message(port ? port + ' · ' + label : label)
  }
  function open(panel, id = state.currentId) {
    if (state.busy) { return }
    state.editId = id
    state.panel = panel
  }
  function navigate(page, options = {}) {
    if (state.panel && state.busy) { return }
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
  function change(key, value, label) {
    if (state.busy || state.settings[key] === value) { return }
    state.settings[key] = value
    state.checks = []
    log(label)
  }
  function switchScenario(scenario) {
    if (state.busy || scenario === state.scenario) { return }
    const previous = ports.value[0].speed
    state.scenario = scenario
    state.checks = []
    const wan = ports.value[0]
    if (wan.speed !== previous) {
      const status = {
        [Scenario.DOWN]: '链路断开',
        [Scenario.SLOW]: '协商速率降低'
      }
      log(status[scenario] ?? '已恢复', wan.name, wan.speed)
      return
    }
    log('模拟场景 · ' + scenario)
  }
  const actions = {
    [Panel.DIAL]() {
      if (!online.value) { return '拨号失败，请先恢复 WAN 连接' }
      return '模拟拨号成功'
    },
    [Panel.REBOOT]() {
      now.value = Date.now()
      boot.value = now.value
      state.checks = []
      return '模拟重启完成'
    },
    [Panel.RESTORE]() {
      state.settings = { ...state.backup.settings }
      state.checks = []
      return '已恢复模拟配置'
    },
    [Task.SCAN]() {
      state.checks = diagnostics(state.settings, state.scenario)
      return '网络诊断完成'
    }
  }
  function run(action) {
    if (state.busy || !Object.hasOwn(actions, action)) { return }
    if (action === Panel.RESTORE && !state.backup) { return }
    state.busy = action
    pending = setTimeout(() => {
      const result = actions[action]()
      if (state.panel === action) { state.panel = null }
      state.busy = null
      log(result)
    }, Timing.ACTION)
  }
  function backup() {
    if (state.busy) { return }
    state.backup = { settings: { ...state.settings }, time: clock(Date.now(), true) }
    log('已在当前页面备份模拟配置')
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
  const subscriptions = createSubscriptions(state, log)
  return { state, now, frame, uptime, online, ports, ...subscriptions,
    speedResults, testNodeSpeed, setRateUnit, summary, open, navigate, openLogs, toggleTheme, setReduceMotion,
    notify: message, change, switchScenario, run, backup }
}
