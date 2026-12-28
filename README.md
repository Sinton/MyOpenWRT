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

面向 OpenWrt `25.12.7` 嵌入式路由器的轻量原生管理后台、中台展示站点与独立 UI 设计系统工程（基准适配设备：小米路由器 4A 千兆非 V2 版，16 MiB NOR Flash / 128 MiB RAM）。

## 核心特性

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
