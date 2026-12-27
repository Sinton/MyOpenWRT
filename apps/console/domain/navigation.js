import { Page } from './dashboard.js'
import { LogTab } from './monitor/logs.js'
import { NetworkTab, SystemTab } from './network/management.js'

export const LivePage = Object.freeze({ TRAFFIC:'流量监控', PORTS:'网口诊断', LOGS:'日志中心', SYSTEM:'系统详情' })
export const liveViews = [Page.HOME, Page.WAN, Page.SYSTEM, Page.NETWORK, Page.DIAG, ...Object.values(LivePage)]
const previewNav = [Page.HOME, Page.WAN, Page.PROXY, Page.STATS, Page.DIAG]
const adminNav = [Page.HOME, Page.WAN, Page.NETWORK, Page.PROXY, LivePage.TRAFFIC, Page.DIAG, LivePage.LOGS, Page.SYSTEM]
const liveNav = [Page.HOME, Page.WAN, Page.PROXY, LivePage.TRAFFIC, LivePage.PORTS, LivePage.LOGS]
export const pageIcons = {
  [Page.HOME]:'LayoutDashboard', [Page.NETWORK]:'Router', [Page.WAN]:'Globe', [Page.PROXY]:'ShieldCheck',
  [Page.STATS]:'ChartNoAxesCombined', [Page.DIAG]:'Activity', [Page.SYSTEM]:'Settings',
  [LivePage.TRAFFIC]:'ChartNoAxesCombined', [LivePage.PORTS]:'EthernetPort', [LivePage.LOGS]:'ScrollText'
}

export function navigation(live,admin=false) {
  const pages = live ? liveNav : previewNav
  return (admin ? adminNav : pages).map(name => ({
    name, icon:pageIcons[name], preview:live && name!==Page.PROXY && !liveViews.includes(name)
  }))
}

const PAGE_TO_SLUG = Object.freeze({
  [Page.HOME]: 'overview',
  [Page.WAN]: 'wan',
  [Page.NETWORK]: 'network',
  [Page.PROXY]: 'proxy',
  [Page.STATS]: 'stats',
  [LivePage.TRAFFIC]: 'traffic',
  [Page.DIAG]: 'diagnostics',
  [LivePage.PORTS]: 'ports',
  [LivePage.LOGS]: 'logs',
  [Page.SYSTEM]: 'system',
  [LivePage.SYSTEM]: 'system-details'
})

const SLUG_TO_PAGE = Object.freeze(
  Object.fromEntries(Object.entries(PAGE_TO_SLUG).map(([page, slug]) => [slug, page]))
)

const NETWORK_TO_SLUG = Object.freeze({
  [NetworkTab.LAN]: 'lan',
  [NetworkTab.HOSTS]: 'leases',
  [NetworkTab.DNS]: 'dns',
  [NetworkTab.RADIO]: 'wireless',
  [NetworkTab.FORWARDS]: 'forwards'
})

const SLUG_TO_NETWORK = Object.freeze(
  Object.fromEntries(Object.entries(NETWORK_TO_SLUG).map(([tab, slug]) => [slug, tab]))
)

const SYSTEM_TO_SLUG = Object.freeze({
  [SystemTab.ACCOUNT]: 'account',
  [SystemTab.SERVICES]: 'services',
  [SystemTab.BACKUP]: 'backup',
  [SystemTab.TOOLS]: 'maintenance'
})

const SLUG_TO_SYSTEM = Object.freeze(
  Object.fromEntries(Object.entries(SYSTEM_TO_SLUG).map(([tab, slug]) => [slug, tab]))
)

const VALID_LOG_TABS = new Set(Object.values(LogTab))

export function formatRouteHash({ page, logTab, adminTabs }, { live = false, admin = false } = {}) {
  const slug = PAGE_TO_SLUG[page] ?? PAGE_TO_SLUG[Page.HOME]
  if (page === LivePage.LOGS) {
    const sub = VALID_LOG_TABS.has(logTab) ? logTab : LogTab.SYSLOG
    return `#/${slug}/${sub}`
  }
  if (live && admin && page === Page.NETWORK) {
    const sub = NETWORK_TO_SLUG[adminTabs?.[Page.NETWORK]] ?? NETWORK_TO_SLUG[NetworkTab.LAN]
    return `#/${slug}/${sub}`
  }
  if (live && admin && page === Page.SYSTEM) {
    const sub = SYSTEM_TO_SLUG[adminTabs?.[Page.SYSTEM]] ?? SYSTEM_TO_SLUG[SystemTab.ACCOUNT]
    return `#/${slug}/${sub}`
  }
  return `#/${slug}`
}

export function parseHashRoute(rawHash, { live = false, admin = false, readOnly = false } = {}) {
  if (typeof rawHash !== 'string') { return null }
  const cleaned = rawHash.replace(/^#\/?/, '').trim().toLowerCase()
  if (!cleaned) { return null }
  const [pageSlug, subSlug = ''] = cleaned.split('/')
  let page = SLUG_TO_PAGE[pageSlug]
  if (!page) { return { page: Page.HOME } }

  if (readOnly && page === Page.PROXY) {
    return { page: Page.HOME }
  }
  if (!live) {
    if (page === LivePage.TRAFFIC) { page = Page.STATS }
    else if (page === LivePage.PORTS) { page = Page.DIAG }
    else if (page === LivePage.SYSTEM) { page = Page.SYSTEM }
    else if (page === LivePage.LOGS || page === Page.NETWORK) { page = Page.HOME }
    return { page }
  }

  if (page === Page.STATS) { page = LivePage.TRAFFIC }
  if (!admin) {
    if (page === Page.DIAG) { page = LivePage.PORTS }
    else if (page === Page.SYSTEM) { page = LivePage.SYSTEM }
    else if (page === Page.NETWORK) { return { page: Page.HOME } }
  }

  const resolved = { page }
  if (page === LivePage.LOGS) {
    resolved.logTab = VALID_LOG_TABS.has(subSlug) ? subSlug : LogTab.SYSLOG
  } else if (admin && page === Page.NETWORK && SLUG_TO_NETWORK[subSlug]) {
    resolved.networkTab = SLUG_TO_NETWORK[subSlug]
  } else if (admin && page === Page.SYSTEM && SLUG_TO_SYSTEM[subSlug]) {
    resolved.systemTab = SLUG_TO_SYSTEM[subSlug]
  }
  return resolved
}
