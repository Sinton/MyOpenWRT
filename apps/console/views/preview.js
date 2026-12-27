import { Page } from '@/domain/dashboard.js'
import OverviewView from './OverviewView.vue'
import WanView from './WanView.vue'
import ProxyView from './ProxyView.vue'
import TrafficView from './TrafficView.vue'
import DiagnosticsView from './DiagnosticsView.vue'
import SystemView from './SystemView.vue'

const deviceOnly = import.meta.env?.MODE === 'firmware' || import.meta.env?.MODE === 'device'
export const previewViews = Object.freeze(deviceOnly
  ? { [Page.PROXY]: ProxyView }
  : {
      [Page.HOME]: OverviewView,
      [Page.WAN]: WanView,
      [Page.PROXY]: ProxyView,
      [Page.STATS]: TrafficView,
      [Page.DIAG]: DiagnosticsView,
      [Page.SYSTEM]: SystemView
    })
