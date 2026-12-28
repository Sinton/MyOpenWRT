# MyOpenWRT

![Version 0.1.0-rc.1](https://img.shields.io/badge/version-0.1.0--rc.1-2563EB?style=flat-square)
![OpenWrt 25.12.7](https://img.shields.io/badge/OpenWrt-25.12.7-00B5E2?style=flat-square&logo=openwrt&logoColor=white)
![Vue 3.5](https://img.shields.io/badge/Vue-3.5-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white)
![Vite 6.4](https://img.shields.io/badge/Vite-6.4-646CFF?style=flat-square&logo=vite&logoColor=white)
![pnpm 11.8.0](https://img.shields.io/badge/pnpm-11.8.0-F69220?style=flat-square&logo=pnpm&logoColor=white)
![Backend ucode + rpcd](https://img.shields.io/badge/Backend-ucode_%2B_rpcd-0F766E?style=flat-square)
![sing-box 1.13.21-slim](https://img.shields.io/badge/sing--box-1.13.21--slim-18181B?style=flat-square&logo=go&logoColor=00ADD8)
![Builder Python 3.11+](https://img.shields.io/badge/Builder-Python_3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white)
![Hardware MT7621 · 16 MiB Flash](https://img.shields.io/badge/Hardware-MT7621_%C2%B7_16_MiB_Flash-334155?style=flat-square)
[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-DC2626?style=flat-square)](LICENSE)

面向 OpenWrt `25.12.7` 嵌入式路由器的现代化轻量原生管理控制台、离线交互展示站点与独立 `@myopenwrt/ui` 设计系统工程（基准适配设备：小米路由器 4A 千兆非 V2 版，**16 MiB NOR Flash / 128 MiB RAM**）。

## 产品简介

传统 OpenWrt 原生 LuCI 界面直接映射底层 UCI 配置表，日常查看组网拓扑、宽带状态、网口流量与排障操作门槛较高；而常见的第三方现代化面板或全量代理软件包往往体积庞大，难以装入 16 MiB 闪存设备，甚至会挤占无线驱动空间。

**MyOpenWRT** 专为资源受限的家用与边缘 OpenWrt 路由器打造：在**完整保留 2.4G / 5G 双频无线、PPPoE 拨号与原厂中文 LuCI 后台**的前提下，以单文件静态前端配合路由器内置 `ucode` 轻量网关与裁剪版 `sing-box-slim` 内核，提供开箱即用的可视化网络拓扑、实时流量观测、防失联宽带/局域网变更、透明代理订阅编排与双模式带宽测速体验。同时工程内置免硬件离线样板站与 UI 组件交互文档站，无需连接实体路由器即可在浏览器中完整体验或二次开发。

## 界面预览

![系统概览](docs/assets/console-overview.png)

<p align="center">系统概览</p>

## 功能模块概览

| 模块 | 路由入口 | 核心能力说明 |
| --- | --- | --- |
| **系统概览** | `#/overview` | 实时渲染「互联网 — 路由器 — 下游 Mesh / 有线局域网」动态连接拓扑、物理网口协商速率、4 秒级收发流量趋势、透明代理快捷开关及 CPU / 内存 / 平均负载状态看板 |
| **宽带管理** | `#/wan` | 可视化配置 PPPoE 拨号、DHCP 与静态 IPv4 上网方式，支持一键重拨、公网/网关/DNS 状态核对，以及变更后 **90 秒超时自动回滚**防断网保护 |
| **网络设置** | `#/network/*` | 集中管理 LAN 管理网段迁移（含 **120 秒新地址确认回滚**）、DHCP 地址池与静态租约绑定、`dnsmasq` 上游 DNS、`2.4 GHz / 5 GHz` 双频 Wi-Fi 及带差异预览的端口转发批量导入导出 |
| **代理管理** | `#/proxy` | 支持远程 Clash / Mihomo 订阅拉取与本地配置导入，浏览器端编译为 `sing-box` 出站配置，配合 `nftables` TPROXY 实现局域网透明代理、离线 `GEOIP,CN,DIRECT` 分流、节点批量延迟探测与热切换 |
| **流量监控** | `#/traffic` | 自动发现多物理网口，提供近 5 分钟 / 1 小时 / 24 小时实时速率曲线切换、`Mbps` 与 `MB/s` 单位换算，以及低闪存擦写持久化的近 32 天按日流量汇总 |
| **网络诊断** | `#/diagnostics` | 集成浏览器全局出口流式测速（联动路由器 WAN 口实测吞吐峰值）与**不切换全局出口的指定代理节点独立带宽测速**，并提供路由器侧 Ping、DNS 查询、路由追踪与连通性自检 |
| **日志中心** | `#/logs/*` | 统一呈现系统日志（`syslog`）、内核日志（`dmesg`）与网口链路事件终端视图，内置常见事件中文诊断摘要与 `token`、`password`、`secret` 等敏感凭据自动脱敏 |
| **系统管理** | `#/system/*` | 提供路由器管理密码设置、白名单系统服务受控启停、存储余量查看、受管网络配置备份恢复以及原生 LuCI 完整后台一键直达 |

## 核心工程特性

- **零外部运行时依赖的单文件部署**：前端内联编译为单个 `/www/my-openwrt/index.html`，后端依托 OpenWrt 原生内置 `ucode` CGI 网关与 `rpcd` 鉴权，路由器端无需安装 Node.js、Python 或 Lua。
- **16 MiB 闪存内双频 Wi-Fi 与透明代理并存**：离线裁剪交叉编译 `sing-box-slim` 并结合 `nftables` TPROXY，在完整保留 2.4G / 5G 无线驱动、PPPoE 与中文 LuCI 的前提下，支持 Clash / Mihomo 订阅转换、`GEOIP,CN,DIRECT` 分流、节点延迟探测以及不切换全局出口的单节点带宽测速。
- **独立 `@myopenwrt/ui` 设计系统与免硬件体验**：沉淀零业务耦合原子组件库与 Design Token 编译链，同时产出组件交互文档站（`ui-docs`）与离线管理中台样板站（`preview`），无需接入实体路由器即可在本地完成全部前端研发与端到端回归测试。
- **防失联安全配置与超时回滚**：宽带接入变更、LAN 管理网段迁移与可视化端口转发批量导入均提供变更预览与超时自动回滚保护。

## 顶层目录结构

- `packages/ui/`：`@myopenwrt/ui` 零业务耦合基础 UI 组件库、Design Token 编译链与官方交互文档站点（`packages/ui/docs/`）
- `apps/console/`：MyOpenWRT 管理控制台前端应用（按构建模式编译为实机固件管理后台与离线完整中台样板站）
- `openwrt/`：路由器端原生 `ucode` CGI 网关、遥测采集与透明代理控制服务（`openwrt/ucode/`）及 RootFS 覆盖层文件（`openwrt/rootfs/`）
- `builder/`：固件输入包封装、16 MiB Flash 分区与 SquashFS 校验、`sing-box-slim` 离线交叉编译（含 `speedtest.go` 控制器注入）与实机热同步工具
- `tests/`：统一自动化测试套件（`ui/`、`frontend/`、`openwrt/`、`build/`、`support/`）
- `docs/`：系统架构、CGI 接口契约、开发与固件交付指南及设计系统规范

## 多语言技术栈与运行边界

工程围绕 16 MiB 闪存约束严格划分「浏览器 — 路由器运行时 — 构建宿主机」三端，路由器内**不安装** Node.js、Python 或 Go 运行时（架构详述见 [docs/architecture/overview.md](docs/architecture/overview.md)）：

| 语言 | 所在目录 | 运行位置 | 职责说明 |
| --- | --- | --- | --- |
| Vue 3 + JS + CSS | `packages/ui/`、`apps/console/` | 管理员浏览器 | 编译为单文件零外部依赖 `index.html`，由路由器 `uhttpd` 静态托管 |
| `ucode`（`.uc`） | `openwrt/ucode/` | OpenWrt 路由器 | 依托 OpenWrt 原生内置 `ucode` 引擎提供 CGI 接口、实时遥测与代理编排 |
| POSIX Shell（`.sh`） | `openwrt/rootfs/`、`builder/` | 路由器 BusyBox `ash` / 构建容器 | 管理 `procd` 服务生命周期、`nftables` TPROXY 透明代理规则与离线镜像组装 |
| Go（`.go`） | `builder/speedtest.go` | **仅构建期交叉编译** | 非独立后端服务；在交叉编译裁剪版 `sing-box-slim` 时合入 `/usr/bin/sing-box` 二进制，提供不切换全局出口的单节点带宽测速 |
| Python 3（`.py`） | `build.py`、`builder/` | 开发与构建宿主机（WSL2 / Linux） | 统一承载构建测试编排、16 MiB 分区安全校验与实机 SSH 原子热同步，不进入固件 |

## 环境要求与快速启动

研发与构建统一在 **POSIX 环境**（macOS、Linux 或 Windows **WSL2**）中执行，需准备 **Node.js `20+`**、**`pnpm@11.8.0`** 与 **Python `3.11+`**：

```bash
# 1. 安装工作区依赖
pnpm install --frozen-lockfile

# 2. 免硬件本地开发预览（管理中台交互样板站 / UI 组件库交互文档站）
pnpm run dev
pnpm run dev:ui

# 3. 执行全量静态架构检查、单测、多目标生产打包与 Playwright 端到端回归测试
python3 build.py build

# 4. 生成并校验固件构建输入包（输出至 dist/firmware/myopenwrt-<version>-<id>.tar.gz）
python3 build.py firmware-input
```

构建产物统一输出至 `dist/`：

- `dist/firmware/index.html`：部署至路由器 `/www/my-openwrt/index.html` 的单页管理控制台
- `dist/device/index.html`：内存试验只读遥测控制台
- `dist/site/console/index.html`：基于 `@myopenwrt/ui` 的离线管理中台展示站点（Pro Showcase）
- `dist/site/ui-docs/index.html`：`@myopenwrt/ui` 组件库交互文档站点

## 文档导航

完整工程文档索引见 [docs/README.md](docs/README.md)：

- **系统架构**：[系统架构与多语言技术栈边界](docs/architecture/overview.md) · [前端与工作区架构](docs/architecture/frontend.md)
- **接口契约**：[路由器 CGI 网关接口与存储契约](docs/api/cgi-gateway.md)
- **开发与运维**：[本地开发、测试与接手指南](docs/guides/development.md) · [构建与验收固件候选](docs/guides/firmware-candidate.md) · [内存系统试验指南](docs/guides/device-lab.md)
- **工程规范**：[设计语言与组件规范](docs/standards/design-system.md) · [Git 提交信息规范](docs/standards/git-commit-rule.md)

## 许可协议

本项目采用 [MIT + No Capture License (`MITNC-1.1`)](LICENSE)（`SPDX-License-Identifier: LicenseRef-MITNC-1.1`）发布。
