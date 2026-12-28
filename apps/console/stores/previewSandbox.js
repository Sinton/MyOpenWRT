import { computed, onScopeDispose, ref } from 'vue'
import {
  clock,
  defaultSettings,
  device,
  diagnostics,
  duration,
  Panel,
  portNames,
  portStatus,
  Scenario,
  Task,
  Timing
} from '@/domain/dashboard.js'

const REFRESH_FRAME_MS = Timing.SECOND * Timing.SAMPLE
const HISTORY_LIMIT = 50
const INITIAL_EVENTS = [
  [48, '已连接', 'LAN1', '1 Gbps 全双工'],
  [52, '链路断开', 'LAN2', '—'],
  [96, '已恢复', 'LAN2', '1 Gbps 全双工'],
  [98, '链路断开', 'LAN2', '—'],
  [450, 'PPPoE 拨号成功']
]

export function createPreviewState(startMs) {
  return {
    settings: defaultSettings(),
    scenario: Scenario.OK,
    events: INITIAL_EVENTS.map(([ago, label, port, speed]) => ({
      time: startMs - ago * Timing.SECOND,
      label,
      port,
      speed
    })),
    checks: [],
    backup: null,
    range: 0
  }
}

export function createPreviewSandbox(state, now, startMs, notify) {
  const boot = ref(startMs - Timing.UPTIME * Timing.SECOND)
  let pending

  onScopeDispose(() => {
    clearTimeout(pending)
  })

  function log(label, port, speed) {
    state.events.unshift({ time: Date.now(), label, port, speed })
    state.events.length = Math.min(state.events.length, HISTORY_LIMIT)
    notify(port ? port + ' · ' + label : label)
  }

  const frame = computed(() => Math.floor((now.value - startMs) / REFRESH_FRAME_MS))
  const uptime = computed(() => duration(Math.floor((now.value - boot.value) / Timing.SECOND)))
  const online = computed(() => state.scenario !== Scenario.DOWN)
  const ports = computed(() => portNames.map((name, idx) => ({
    name,
    speed: portStatus(state.scenario)[idx],
    peer: ['光猫', device.downstream, '预留网口'][idx]
  })))
  const summary = computed(() => {
    if (!online.value) {
      return '宽带已断开'
    }
    if (state.scenario === Scenario.SLOW) {
      return 'WAN 速率偏低'
    }
    if (state.scenario === Scenario.NODE) {
      return '代理节点超时'
    }
    return '网络正常'
  })

  function change(key, value, label) {
    if (state.busy || state.settings[key] === value) {
      return
    }
    state.settings[key] = value
    state.checks = []
    log(label)
  }

  function switchScenario(scenario) {
    if (state.busy || scenario === state.scenario) {
      return
    }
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
      if (!online.value) {
        return '拨号失败，请先恢复 WAN 连接'
      }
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
    if (state.busy || !Object.hasOwn(actions, action)) {
      return
    }
    if (action === Panel.RESTORE && !state.backup) {
      return
    }
    state.busy = action
    pending = setTimeout(() => {
      const result = actions[action]()
      if (state.panel === action) {
        state.panel = null
      }
      state.busy = null
      log(result)
    }, Timing.ACTION)
  }

  function backup() {
    if (state.busy) {
      return
    }
    state.backup = { settings: { ...state.settings }, time: clock(Date.now(), true) }
    log('已在当前页面备份模拟配置')
  }

  return { log, frame, uptime, online, ports, summary, change, switchScenario, run, backup }
}
