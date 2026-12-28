import { createApp, h, reactive, watchEffect } from 'vue'
import DashboardLayout from '@/layouts/DashboardLayout.vue'
import FirmwareSession from '@/components/monitor/FirmwareSession.vue'
import { useMonitor } from '@/composables/useMonitor.js'
import { getInitialPreviewSample } from '@/api/previewBackend.js'
import '@/styles/index.css'

const mode = import.meta.env.MODE
const firmware = mode === 'firmware'
const isPreview = mode === 'preview'
const readOnlyDevice = mode === 'device'
const deviceMode = firmware || readOnlyDevice

const LiveConsole = {
  props: {
    admin: Boolean,
    isPreview: Boolean,
    initialSample: Object,
    onSessionExpired: Function,
    endSession: Function,
    signingOut: Boolean
  },
  setup(props) {
    const monitor = reactive(useMonitor(props.onSessionExpired, props.initialSample))
    monitor.firmware = firmware || Boolean(props.isPreview)
    monitor.isPreview = Boolean(props.isPreview)
    watchEffect(() => {
      monitor.admin = (firmware || Boolean(props.isPreview)) && props.admin
    })
    return () => h(DashboardLayout, {
      monitor,
      isPreview: props.isPreview,
      deviceMode: !props.isPreview,
      readOnlyDevice,
      endSession: props.endSession,
      signingOut: props.signingOut
    })
  }
}

if (!deviceMode) {
  createApp({
    render() {
      return h(LiveConsole, {
        admin: true,
        isPreview: true,
        initialSample: isPreview ? getInitialPreviewSample() : null
      })
    }
  }).mount('#app')
} else {
  createApp({
    render() {
      if (!firmware) { return h(LiveConsole) }
      return h(FirmwareSession, null, { default: session => h(LiveConsole, session) })
    }
  }).mount('#app')
}
