<script setup>
import { Card, Skeleton } from '@myopenwrt/ui'
import { Page } from '@/domain/dashboard.js'
import { LivePage } from '@/domain/navigation.js'
import { NetworkTab, SystemTab } from '@/domain/network/management.js'

defineProps({
  page: { type: String, default: Page.HOME },
  networkTab: { type: String, default: NetworkTab.LAN },
  systemTab: { type: String, default: SystemTab.ACCOUNT },
  includeTopology: { type: Boolean, default: false },
  animated: { type: Boolean, default: true },
  statusText: { type: String, default: '正在读取设备状态…' }
})

const SECTION_TOPOLOGY = 'topology'
const SECTION_TRAFFIC_CHART = 'traffic-chart'
const SECTION_TRAFFIC_TOTALS = 'traffic-totals'
const SECTION_BACKUP = 'backup'
const TOPOLOGY_NODES = [1, 2, 3]
const RATE_ITEMS = [1, 2]
const GRID_TICKS = [16, 52, 88]
const RESOURCE_ITEMS = [1, 2, 3]
const PORT_ITEMS = [1, 2, 3]
const SPEED_ITEMS = [1, 2, 3, 4]
const FORWARD_ITEMS = [1, 2, 3, 4, 5, 6]
const POOL_FIELDS = [1, 2, 3]
const STORAGE_ITEMS = [1, 2]
const SUBSCRIPTION_ITEMS = [1, 2]
</script>

<template>
  <div class="page-skeleton" :class="{ animated }" role="status" aria-live="polite" aria-busy="true">
    <span class="sr-only">{{statusText}}</span>

    <!-- Standalone Topology Card -->
    <Card v-if="page===SECTION_TOPOLOGY || page===Page.HOME || (page===Page.WAN && includeTopology)">
      <div class="row sk-head" aria-hidden="true">
        <span class="sk-bone sk-title"/>
        <span class="sk-bone sk-meta"/>
      </div>
      <div class="sk-topo-stage" aria-hidden="true">
        <template v-for="node in TOPOLOGY_NODES" :key="node">
          <div class="sk-topo-node">
            <span class="sk-bone sk-topo-art" :class="{ main: node===2 }"/>
            <span class="sk-bone sk-topo-name"/>
            <span class="sk-bone sk-topo-detail"/>
          </div>
          <div v-if="node<3" class="sk-topo-link">
            <span class="sk-topo-line"/>
            <span class="sk-bone sk-topo-badge"/>
          </div>
        </template>
      </div>
    </Card>

    <!-- Standalone Traffic Chart Card (for Traffic Monitoring page slot) -->
    <Card v-if="page===SECTION_TRAFFIC_CHART" class="sk-chart-card sk-chart-expanded">
      <div class="row sk-head" aria-hidden="true">
        <span class="sk-bone sk-title"/>
        <div class="inline sk-filters">
          <span class="sk-bone sk-select-sm"/>
          <span class="sk-bone sk-select-md"/>
        </div>
      </div>
      <div class="sk-rates" aria-hidden="true">
        <div v-for="item in RATE_ITEMS" :key="item" class="inline sk-rate-item">
          <span class="sk-bone sk-dot-circle"/>
          <span class="sk-bone sk-rate-value"/>
        </div>
      </div>
      <div class="sk-plot-area" aria-hidden="true">
        <div v-for="top in GRID_TICKS" :key="top" class="sk-gridline" :style="{ top: top + '%' }"/>
        <div class="row sk-axis">
          <span class="sk-bone sk-time"/>
          <span class="sk-bone sk-time"/>
        </div>
      </div>
    </Card>

    <!-- Standalone Traffic Totals Card -->
    <Card v-else-if="page===SECTION_TRAFFIC_TOTALS">
      <div class="row sk-head" aria-hidden="true">
        <span class="sk-bone sk-title"/>
      </div>
      <Skeleton variant="table" :rows="3" :animated="animated" label="正在加载累计流量"/>
    </Card>

    <!-- Overview (Page.HOME) remaining rows -->
    <template v-else-if="page===Page.HOME">
      <div class="split">
        <Card class="sk-chart-card">
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title"/>
            <div class="inline sk-filters">
              <span class="sk-bone sk-select-sm"/>
              <span class="sk-bone sk-select-md"/>
            </div>
          </div>
          <div class="sk-rates" aria-hidden="true">
            <div v-for="item in RATE_ITEMS" :key="item" class="inline sk-rate-item">
              <span class="sk-bone sk-dot-circle"/>
              <span class="sk-bone sk-rate-value"/>
            </div>
          </div>
          <div class="sk-plot-area" aria-hidden="true">
            <div v-for="top in GRID_TICKS" :key="top" class="sk-gridline" :style="{ top: top + '%' }"/>
            <div class="row sk-axis">
              <span class="sk-bone sk-time"/>
              <span class="sk-bone sk-time"/>
            </div>
          </div>
        </Card>
        <Card class="sk-proxy-card">
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title"/>
            <span class="sk-bone sk-pill"/>
          </div>
          <div class="row sk-kv" aria-hidden="true">
            <span class="sk-bone sk-key"/>
            <span class="sk-bone sk-val"/>
          </div>
          <span class="sk-bone sk-node-box" aria-hidden="true"/>
          <div class="inline sk-btn-row" aria-hidden="true">
            <span class="sk-bone sk-btn"/>
            <span class="sk-bone sk-btn"/>
          </div>
          <span class="sk-bone sk-entry-bar" aria-hidden="true"/>
        </Card>
      </div>
      <div class="split">
        <Card compact>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title-sm"/>
            <span class="sk-bone sk-link"/>
          </div>
          <div class="sk-res-grid" aria-hidden="true">
            <div v-for="item in RESOURCE_ITEMS" :key="item" class="sk-res-item">
              <span class="sk-bone sk-res-label"/>
              <span class="sk-bone sk-res-val"/>
              <span v-if="item<3" class="sk-bone sk-track"/>
              <span v-else class="sk-bone sk-res-sub"/>
            </div>
          </div>
          <div class="row sk-res-foot" aria-hidden="true">
            <span class="sk-bone sk-meta"/>
            <span class="sk-bone sk-select-sm"/>
          </div>
        </Card>
        <Card compact class="sk-ports-card">
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title-sm"/>
            <span class="sk-bone sk-link"/>
          </div>
          <div class="sk-port-cols" aria-hidden="true">
            <div v-for="port in PORT_ITEMS" :key="port" class="sk-port-cell">
              <span class="sk-bone sk-port-name"/>
              <span class="sk-bone sk-port-speed"/>
            </div>
          </div>
        </Card>
      </div>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title-sm"/>
          <span class="sk-bone sk-link"/>
        </div>
        <Skeleton variant="table" :rows="2" :animated="animated" label="正在加载链路事件"/>
      </Card>
    </template>

    <!-- WAN Management (Page.WAN) -->
    <div v-else-if="page===Page.WAN" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-pill"/>
        </div>
        <span class="sk-bone sk-segmented" aria-hidden="true"/>
        <Skeleton variant="form" :rows="3" :animated="animated" label="正在加载宽带配置"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-link"/>
        </div>
        <Skeleton variant="card" headless :rows="7" :animated="animated" label="正在加载连接详情"/>
      </Card>
    </div>

    <!-- Network Settings (Page.NETWORK) matched to sub-tab -->
    <div v-else-if="page===Page.NETWORK && networkTab===NetworkTab.LAN" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="card" headless :rows="6" :animated="animated" label="正在加载 LAN 接口"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <div class="sk-inline-form" aria-hidden="true">
          <div v-for="field in POOL_FIELDS" :key="field" class="sk-inline-field">
            <span class="sk-bone sk-key"/>
            <span class="sk-bone sk-input"/>
          </div>
          <span class="sk-bone sk-btn-wide"/>
        </div>
      </Card>
      <Card class="sk-full">
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-search"/>
        </div>
        <Skeleton variant="table" :rows="4" :animated="animated" label="正在加载局域网设备"/>
      </Card>
      <Card class="sk-full">
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title-sm"/>
        </div>
        <Skeleton variant="card" headless :rows="4" :animated="animated" label="正在加载高级网络设置"/>
      </Card>
    </div>

    <div v-else-if="page===Page.NETWORK && networkTab===NetworkTab.HOSTS" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="table" :rows="4" :animated="animated" label="正在加载静态租约"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="form" :rows="3" :animated="animated" label="正在加载租约绑定表单"/>
      </Card>
    </div>

    <div v-else-if="page===Page.NETWORK && networkTab===NetworkTab.DNS" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-link"/>
        </div>
        <span class="sk-bone sk-segmented" aria-hidden="true"/>
        <Skeleton variant="form" :rows="2" :animated="animated" label="正在加载 DNS 设置"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-link"/>
        </div>
        <Skeleton variant="card" headless :rows="5" :animated="animated" label="正在加载 DNS 与 IPv6"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="table" :rows="3" :animated="animated" label="正在加载自定义域名解析"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="form" :rows="2" :animated="animated" label="正在加载域名添加表单"/>
      </Card>
      <Card class="sk-full">
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title-sm"/>
        </div>
        <Skeleton variant="card" headless :rows="4" :animated="animated" label="正在加载解析与路由"/>
      </Card>
    </div>

    <div v-else-if="page===Page.NETWORK && networkTab===NetworkTab.FORWARDS" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <div class="inline sk-filters">
            <span class="sk-bone sk-select-sm"/>
            <span class="sk-bone sk-select-sm"/>
          </div>
        </div>
        <div class="sk-fwd-list" aria-hidden="true">
          <div v-for="item in FORWARD_ITEMS" :key="item" class="sk-fwd-item">
            <div class="row">
              <span class="sk-bone sk-key"/>
              <span class="sk-bone sk-pill"/>
            </div>
            <span class="sk-bone sk-code-line"/>
          </div>
        </div>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-meta"/>
        </div>
        <div class="sk-form-stack" aria-hidden="true">
          <span class="sk-bone sk-input"/>
          <span class="sk-bone sk-segmented"/>
          <span class="sk-bone sk-input"/>
          <div class="sk-two-cols">
            <span class="sk-bone sk-input"/>
            <span class="sk-bone sk-input"/>
          </div>
          <span class="sk-bone sk-btn-wide"/>
        </div>
      </Card>
    </div>

    <div v-else-if="page===Page.NETWORK" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-pill"/>
        </div>
        <Skeleton variant="card" headless :rows="4" :animated="animated" label="正在加载无线状态"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title-sm"/>
        </div>
        <Skeleton variant="card" headless :rows="3" :animated="animated" label="正在加载无线管理"/>
      </Card>
    </div>

    <!-- Proxy Management (Page.PROXY, used during boot-shell on #/proxy) -->
    <div v-else-if="page===Page.PROXY" class="sk-profiles">
      <div class="stack">
        <Card class="sk-proxy-card">
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title"/>
            <span class="sk-bone sk-pill"/>
          </div>
          <Skeleton variant="card" headless :rows="2" :animated="animated" label="正在加载代理状态"/>
          <div class="inline sk-btn-row" aria-hidden="true">
            <span class="sk-bone sk-btn"/>
            <span class="sk-bone sk-btn"/>
          </div>
        </Card>
        <Card>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title"/>
            <span class="sk-bone sk-link"/>
          </div>
          <div class="sk-sub-list" aria-hidden="true">
            <div v-for="item in SUBSCRIPTION_ITEMS" :key="item" class="sk-sub-item">
              <div class="row">
                <span class="sk-bone sk-key"/>
                <span class="sk-bone sk-pill"/>
              </div>
              <span class="sk-bone sk-meta"/>
            </div>
          </div>
        </Card>
      </div>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <span class="sk-bone sk-tabs-bar" aria-hidden="true"/>
        <div class="row sk-toolbar" aria-hidden="true">
          <span class="sk-bone sk-search-wide"/>
          <span class="sk-bone sk-btn"/>
        </div>
        <Skeleton variant="table" :rows="6" :animated="animated" label="正在加载节点列表"/>
      </Card>
    </div>

    <!-- Traffic Monitoring (LivePage.TRAFFIC, used during boot-shell on #/traffic) -->
    <template v-else-if="page===LivePage.TRAFFIC || page===Page.STATS">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-select-sm"/>
        </div>
        <div class="sk-totals-grid" aria-hidden="true">
          <div v-for="item in PORT_ITEMS" :key="item" class="sk-total-cell">
            <span class="sk-bone sk-port-name"/>
            <span class="sk-bone sk-rate-value"/>
          </div>
        </div>
      </Card>
      <Card class="sk-chart-card sk-chart-expanded">
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <div class="inline sk-filters">
            <span class="sk-bone sk-select-sm"/>
            <span class="sk-bone sk-select-md"/>
          </div>
        </div>
        <div class="sk-rates" aria-hidden="true">
          <div v-for="item in RATE_ITEMS" :key="item" class="inline sk-rate-item">
            <span class="sk-bone sk-dot-circle"/>
            <span class="sk-bone sk-rate-value"/>
          </div>
        </div>
        <div class="sk-plot-area" aria-hidden="true">
          <div v-for="top in GRID_TICKS" :key="top" class="sk-gridline" :style="{ top: top + '%' }"/>
        </div>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-select-sm"/>
        </div>
        <Skeleton variant="table" :rows="7" :animated="animated" label="正在加载历史用量"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="table" :rows="3" :animated="animated" label="正在加载累计流量"/>
      </Card>
    </template>

    <!-- Network Diagnostics (Page.DIAG) -->
    <template v-else-if="page===Page.DIAG">
      <Card class="sk-speed-card">
        <div class="row sk-head" aria-hidden="true">
          <div class="inline">
            <span class="sk-bone sk-title"/>
            <span class="sk-bone sk-pill"/>
          </div>
          <div class="inline sk-filters">
            <span class="sk-bone sk-unit-seg"/>
            <span class="sk-bone sk-icon-btn"/>
          </div>
        </div>
        <div class="row sk-speed-bar" aria-hidden="true">
          <span class="sk-bone sk-mode-seg"/>
          <span class="sk-bone sk-btn"/>
        </div>
        <div class="sk-speed-metrics" aria-hidden="true">
          <div v-for="metric in SPEED_ITEMS" :key="metric" class="sk-speed-cell">
            <span class="sk-bone sk-res-label"/>
            <span class="sk-bone sk-rate-value"/>
          </div>
        </div>
        <div class="row sk-speed-foot" aria-hidden="true">
          <span class="sk-bone sk-meta"/>
          <span class="sk-bone sk-meta"/>
        </div>
      </Card>
      <div class="equal sk-start">
        <Card>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title"/>
          </div>
          <span class="sk-bone sk-segmented" aria-hidden="true"/>
          <Skeleton variant="form" :rows="1" :animated="animated" label="正在加载连通性测试"/>
        </Card>
        <div class="stack">
          <Card>
            <div class="row sk-head" aria-hidden="true">
              <span class="sk-bone sk-title"/>
              <span class="sk-bone sk-btn"/>
            </div>
            <Skeleton variant="lines" :rows="2" :animated="animated" label="正在加载互联网连通性"/>
          </Card>
          <Card>
            <div class="row sk-head" aria-hidden="true">
              <span class="sk-bone sk-title"/>
              <span class="sk-bone sk-link"/>
            </div>
            <Skeleton variant="card" headless :rows="2" :animated="animated" label="正在加载路由与连接"/>
          </Card>
        </div>
      </div>
    </template>

    <!-- Port Diagnostics & Link Events (LivePage.PORTS) -->
    <template v-else-if="page===LivePage.PORTS">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-meta"/>
        </div>
        <Skeleton variant="table" :rows="3" :animated="animated" label="正在加载网口状态"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-link"/>
        </div>
        <Skeleton variant="table" :rows="3" :animated="animated" label="正在加载链路事件"/>
      </Card>
    </template>

    <!-- Log Center (LivePage.LOGS, used during boot-shell on #/logs/*) -->
    <Card v-else-if="page===LivePage.LOGS" class="sk-logs-card">
      <div class="row sk-head" aria-hidden="true">
        <span class="sk-bone sk-log-tabs"/>
        <span class="sk-bone sk-meta"/>
      </div>
      <div class="inline sk-toolbar" aria-hidden="true">
        <span class="sk-bone sk-search"/>
        <span class="sk-bone sk-select-md"/>
        <span class="sk-bone sk-select-md"/>
      </div>
      <Skeleton variant="table" :rows="10" :animated="animated" label="正在加载日志中心"/>
    </Card>

    <!-- System Backup (BackupSettings.vue or Page.SYSTEM + SystemTab.BACKUP) -->
    <div v-else-if="page===SECTION_BACKUP || (page===Page.SYSTEM && systemTab===SystemTab.BACKUP)" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-pill"/>
        </div>
        <Skeleton variant="card" headless :rows="4" :animated="animated" label="正在加载网络配置备份"/>
        <span class="sk-bone sk-btn-wide sk-top-gap" aria-hidden="true"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="lines" :rows="2" :animated="animated" label="正在加载恢复网络配置"/>
        <span class="sk-bone sk-btn-wide sk-top-gap" aria-hidden="true"/>
      </Card>
    </div>

    <!-- System Management: Services & Storage -->
    <div v-else-if="page===Page.SYSTEM && systemTab===SystemTab.SERVICES" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="card" headless :rows="4" :animated="animated" label="正在加载系统服务"/>
      </Card>
      <div class="stack">
        <Card>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title"/>
          </div>
          <Skeleton variant="card" headless :rows="6" :animated="animated" label="正在加载系统运行信息"/>
        </Card>
        <Card>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title"/>
          </div>
          <div class="sk-storage-list" aria-hidden="true">
            <div v-for="mount in STORAGE_ITEMS" :key="mount" class="sk-storage-item">
              <div class="row">
                <span class="sk-bone sk-key"/>
                <span class="sk-bone sk-meta"/>
              </div>
              <span class="sk-bone sk-track"/>
            </div>
          </div>
        </Card>
      </div>
    </div>

    <!-- System Management: Maintenance Tools -->
    <div v-else-if="page===Page.SYSTEM && systemTab===SystemTab.TOOLS" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="card" headless :rows="4" :animated="animated" label="正在加载系统工具"/>
      </Card>
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
        </div>
        <Skeleton variant="card" headless :rows="2" :animated="animated" label="正在加载系统日志入口"/>
      </Card>
    </div>

    <!-- System Management: Account & Security (default SystemTab.ACCOUNT) -->
    <div v-else-if="page===Page.SYSTEM" class="equal sk-start">
      <Card>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title"/>
          <span class="sk-bone sk-pill"/>
        </div>
        <Skeleton variant="form" :rows="3" :animated="animated" label="正在加载管理员账号"/>
      </Card>
      <div class="stack">
        <Card>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title-sm"/>
          </div>
          <Skeleton variant="card" headless :rows="2" :animated="animated" label="正在加载登录状态"/>
        </Card>
        <Card>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title-sm"/>
          </div>
          <Skeleton variant="card" headless :rows="2" :animated="animated" label="正在加载设备地址"/>
        </Card>
        <Card>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title-sm"/>
          </div>
          <Skeleton variant="card" headless :rows="3" :animated="animated" label="正在加载访问管理"/>
        </Card>
      </div>
    </div>

    <!-- System Details (LivePage.SYSTEM) -->
    <template v-else-if="page===LivePage.SYSTEM">
      <div class="row" aria-hidden="true">
        <span class="sk-bone sk-link"/>
        <span class="sk-bone sk-meta"/>
      </div>
      <Card compact>
        <div class="row sk-head" aria-hidden="true">
          <span class="sk-bone sk-title-sm"/>
          <span class="sk-bone sk-meta"/>
        </div>
        <div class="sk-res-grid" aria-hidden="true">
          <div v-for="item in RESOURCE_ITEMS" :key="item" class="sk-res-item">
            <span class="sk-bone sk-res-label"/>
            <span class="sk-bone sk-res-val"/>
            <span v-if="item<3" class="sk-bone sk-track"/>
            <span v-else class="sk-bone sk-res-sub"/>
          </div>
        </div>
      </Card>
      <div class="equal sk-start">
        <Card>
          <div class="row sk-head" aria-hidden="true">
            <span class="sk-bone sk-title"/>
          </div>
          <Skeleton variant="card" headless :rows="10" :animated="animated" label="正在加载设备信息"/>
        </Card>
        <div class="stack">
          <Card>
            <div class="row sk-head" aria-hidden="true">
              <span class="sk-bone sk-title"/>
            </div>
            <Skeleton variant="card" headless :rows="4" :animated="animated" label="正在加载运行状态"/>
          </Card>
          <Card>
            <div class="row sk-head" aria-hidden="true">
              <span class="sk-bone sk-title"/>
            </div>
            <Skeleton variant="card" headless :rows="4" :animated="animated" label="正在加载系统维护"/>
          </Card>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.page-skeleton {display:grid;gap:var(--gap);grid-template-columns:minmax(0,1fr);align-content:start}
.sr-only {position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.sk-bone {display:block;border-radius:var(--radius-sm);background:var(--soft)}
.animated .sk-bone {
  background:linear-gradient(90deg,var(--soft) 20%,var(--shine) 50%,var(--soft) 80%);
  background-size:220% 100%;
  animation:sk-shimmer 1.6s ease-in-out infinite;
}
.sk-start {align-items:start}
.sk-full {grid-column:1 / -1}
.sk-head {gap:var(--space-3);margin-bottom:var(--space-4);flex-wrap:wrap}
.sk-title {width:112px;height:20px}
.sk-title-sm {width:88px;height:18px}
.sk-meta {width:104px;height:13px}
.sk-link {width:72px;height:15px}
.sk-pill {width:62px;height:20px;border-radius:var(--radius-control)}
.sk-filters {gap:var(--space-2);flex-wrap:wrap}
.sk-select-sm {width:78px;height:32px;border-radius:var(--radius-control)}
.sk-select-md {width:102px;height:32px;border-radius:var(--radius-control)}
.sk-search {width:min(100%,210px);height:34px;border-radius:var(--radius-control)}
.sk-search-wide {flex:1 1 180px;height:var(--control-middle);border-radius:var(--radius-control)}
.sk-segmented {width:100%;height:var(--control-middle);border-radius:var(--radius-control);margin-bottom:var(--space-4)}
.sk-input {width:100%;height:var(--control-middle);border-radius:var(--radius-control)}
.sk-btn {width:96px;height:var(--control-middle);border-radius:var(--radius-control)}
.sk-btn-wide {width:128px;height:var(--control-middle);border-radius:var(--radius-control)}
.sk-icon-btn {width:32px;height:32px;border-radius:var(--radius-control)}
.sk-top-gap {margin-top:var(--space-4)}

.sk-topo-stage {
  display:grid;
  grid-template-columns:1fr minmax(36px,.85fr) 1.15fr minmax(36px,.85fr) 1fr;
  align-items:center;
  gap:var(--space-3);
  padding:var(--space-3) var(--space-2) var(--space-1);
}
.sk-topo-node {display:grid;justify-items:center;gap:var(--space-2);min-width:0}
.sk-topo-art {width:56px;height:52px;border-radius:var(--radius-md)}
.sk-topo-art.main {width:68px;height:58px}
.sk-topo-name {width:76px;height:14px}
.sk-topo-detail {width:96px;height:12px}
.sk-topo-link {position:relative;display:grid;place-items:center;height:32px}
.sk-topo-line {position:absolute;inset:50% 0 auto;height:2px;background:var(--line)}
.sk-topo-badge {position:relative;width:64px;height:20px;border-radius:var(--radius-control)}

.sk-chart-card {display:flex;flex-direction:column;min-height:clamp(304px,34vh,394px)}
.sk-chart-expanded {min-height:46vh}
.sk-rates {display:flex;flex-wrap:wrap;gap:var(--space-6);margin:var(--space-2) 0 var(--space-5)}
.sk-rate-item {gap:var(--space-2)}
.sk-dot-circle {width:23px;height:23px;border-radius:50%}
.sk-rate-value {width:92px;height:26px}
.sk-plot-area {position:relative;flex:1;min-height:132px;margin:0 12px 24px 28px}
.sk-gridline {position:absolute;left:0;right:0;height:0;border-bottom:1px dashed var(--line)}
.sk-axis {position:absolute;left:0;right:0;top:calc(100% + 8px)}
.sk-time {width:44px;height:11px}

.sk-proxy-card {display:flex;flex-direction:column;gap:var(--space-3)}
.sk-kv {padding-block:var(--space-2);border-top:1px solid var(--line)}
.sk-key {width:78px;height:13px}
.sk-val {width:108px;height:13px}
.sk-node-box {width:100%;height:46px;border-radius:var(--radius-md)}
.sk-btn-row {gap:var(--space-2);margin-top:var(--space-1)}
.sk-entry-bar {width:100%;height:40px;border-radius:var(--radius-control);margin-top:auto}

.sk-res-grid {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8%;margin-top:var(--space-2)}
.sk-res-item {display:grid;gap:var(--space-2);min-width:0}
.sk-res-label {width:56px;height:13px}
.sk-res-val {width:68px;height:24px}
.sk-res-sub {width:76px;height:12px}
.sk-track {width:100%;height:6px;border-radius:var(--radius-control)}
.sk-res-foot {margin-top:var(--space-4);gap:var(--space-2)}

.sk-ports-card {display:flex;flex-direction:column}
.sk-port-cols,.sk-totals-grid {
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  margin-block:auto;
  padding-block:var(--space-2);
}
.sk-port-cell,.sk-total-cell {display:grid;justify-items:center;gap:var(--space-2);padding:var(--space-2)}
.sk-port-cell + .sk-port-cell,.sk-total-cell + .sk-total-cell {border-left:1px solid var(--line)}
.sk-port-name {width:58px;height:16px}
.sk-port-speed {width:52px;height:13px}

.sk-inline-form,.sk-form-stack {display:grid;gap:var(--space-4)}
.sk-inline-field {display:grid;grid-template-columns:5em minmax(0,1fr);align-items:center;gap:var(--space-3)}
.sk-two-cols {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-3)}
.sk-fwd-list,.sk-sub-list,.sk-storage-list {display:grid;gap:var(--space-3)}
.sk-fwd-item,.sk-sub-item,.sk-storage-item {display:grid;gap:var(--space-2);padding-top:var(--space-3);border-top:1px solid var(--line)}
.sk-fwd-item:first-child,.sk-sub-item:first-child,.sk-storage-item:first-child {padding-top:0;border-top:0}
.sk-code-line {width:72%;height:14px}

.sk-profiles {display:grid;gap:var(--gap);grid-template-columns:minmax(290px,360px) minmax(0,1fr);align-items:start}
.sk-tabs-bar {width:min(100%,260px);height:36px;border-radius:var(--radius-control);margin-bottom:var(--space-4)}
.sk-toolbar {gap:var(--space-2);margin-bottom:var(--space-4);flex-wrap:wrap}

.sk-speed-card {display:grid;gap:var(--space-4)}
.sk-speed-card .sk-head {margin-bottom:0}
.sk-unit-seg {width:140px;height:32px;border-radius:var(--radius-control)}
.sk-mode-seg {width:214px;height:var(--control-middle);border-radius:var(--radius-control)}
.sk-speed-bar {gap:var(--space-3);flex-wrap:wrap}
.sk-speed-metrics {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));row-gap:var(--space-4);padding-block:var(--space-1)}
.sk-speed-cell {display:grid;gap:var(--space-2);min-width:0}
.sk-speed-cell + .sk-speed-cell {border-left:1px solid var(--line);padding-left:var(--space-5)}
.sk-speed-foot {border-top:1px solid var(--line);padding-top:var(--space-3);gap:var(--space-2);flex-wrap:wrap}

.sk-logs-card {display:grid;gap:var(--space-4)}
.sk-logs-card .sk-head,.sk-logs-card .sk-toolbar {margin-bottom:0}
.sk-log-tabs {width:min(100%,440px);height:var(--control-middle);border-radius:var(--radius-control)}

@keyframes sk-shimmer {
  0% {background-position:100% 50%}
  100% {background-position:-100% 50%}
}
:global(.still .page-skeleton .sk-bone) {animation:none;background:var(--soft)}
@media(max-width:980px) {
  .sk-profiles {grid-template-columns:minmax(0,1fr)}
}
@media(max-width:770px) {
  .sk-chart-card {min-height:275px}
  .sk-speed-metrics {grid-template-columns:repeat(2,minmax(0,1fr))}
  .sk-speed-cell:nth-child(odd) {border-left:0;padding-left:0}
}
@media(max-width:560px) {
  .sk-topo-stage {grid-template-columns:1fr minmax(20px,.45fr) 1.05fr minmax(20px,.45fr) 1fr;gap:var(--space-1)}
  .sk-topo-name,.sk-topo-detail {width:56px}
  .sk-topo-badge {width:44px}
  .sk-inline-field {grid-template-columns:minmax(0,1fr)}
  .sk-two-cols {grid-template-columns:minmax(0,1fr)}
}
@media(prefers-reduced-motion:reduce) {
  .animated .sk-bone {animation:none;background:var(--soft)}
}
</style>
