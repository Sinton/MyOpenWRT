import { createApp, h, reactive, watchEffect } from 'vue'
import DashboardLayout from '@/layouts/DashboardLayout.vue'
import FirmwareSession from '@/components/monitor/FirmwareSession.vue'
import { useMonitor } from '@/composables/useMonitor.js'
import '@/styles/index.css'

const mode = import.meta.env.MODE
const firmware = mode === 'firmware'
const readOnlyDevice = mode === 'device'
const deviceMode = firmware || readOnlyDevice

const LiveConsole = {
  props: {
    admin: Boolean,
    initialSample: Object,
    onSessionExpired: Function,
    endSession: Function,
    signingOut: Boolean
  },
  setup(props) {
    const monitor = reactive(useMonitor(props.onSessionExpired, props.initialSample))
    monitor.firmware = firmware
    watchEffect(() => {
      monitor.admin = firmware && props.admin
    })
    return () => h(DashboardLayout, {
      monitor,
      deviceMode: true,
      readOnlyDevice,
      endSession: props.endSession,
      signingOut: props.signingOut
    })
  }
}

if (!deviceMode) {
  createApp(DashboardLayout).mount('#app')
} else {
  createApp({
    render() {
      if (!firmware) { return h(LiveConsole) }
      return h(FirmwareSession, null, { default: session => h(LiveConsole, session) })
    }
  }).mount('#app')
}
