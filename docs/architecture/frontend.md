# MyOpenWRT 前端与工作区架构

工程采用 `pnpm` 工作区（Workspace）顶层并列组织，将通用 UI 组件库、管理中台前端、OpenWrt 路由器服务端与固件构建工具清晰解耦。

## 顶层目录与职责

| 目录 | 负责内容 |
| --- | --- |
| `packages/ui/` | 独立 `@myopenwrt/ui` 组件库包：`src/` 存放设计变量（`tokens/`）与 33 个无业务依赖原子组件；`docs/` 存放 UI 组件库官方文档站源码 |
| `apps/console/` | MyOpenWRT 管理中台前端：通过 `@myopenwrt/ui` 引入基础控件，单一 `index.html` + `main.js` 入口按构建模式编译为离线 Pro 样板站与实机固件管理页 |
| `openwrt/` | OpenWrt 路由器原生运行代码：`ucode/` 存放 `gateway.uc` CGI 网关及采集、网络、宽带、代理模块；`rootfs/` 存放 `init.d`、`sysctl.d`、`tproxy.sh`、`rpcd` ACL 与 `geoip-cn.srs` |
| `builder/` | 固件归档（`archive.py`）、16 MiB 分区与 SquashFS 校验（`layout.py`、`image_check.py`）、`sing-box-slim` 离线构建（`singbox_builder.py`）与实机 SSH 审计同步（`sync.py`） |
| `tests/` | 统一测试根目录，细分为 `ui/`、`frontend/`、`openwrt/`、`build/` 与 `support/` |
| `dist/` | 统一构建输出目录（列入 `.gitignore`，不入版本库，可随时清空重建） |

## 构建目标与产物矩阵

| 构建模式 | 源码入口 | 输出路径 | 角色定位 |
| --- | --- | --- | --- |
| `firmware` | `apps/console/index.html` | `dist/firmware/index.html` | 路由器 `/www/my-openwrt/index.html` 正式管理后台，对接同源 `/cgi-bin/my-openwrt/*` 与受控测速源（`speed.cloudflare.com`、`cdn.npmmirror.com`） |
| `device` | `apps/console/index.html` | `dist/device/index.html` | 隔离内存实验只读遥测控制台 |
| `preview` | `apps/console/index.html` | `dist/site/console/index.html` | MyOpenWRT Pro 管理中台在线交互样板站（`connect-src 'none'`，免硬件体验） |
| `ui-docs` | `packages/ui/docs/index.html` | `dist/site/ui-docs/index.html` | `@myopenwrt/ui` 设计语言与原子组件官方文档站 |

## 管理中台（`apps/console/`）内部层次

- `components/<模块>/`：按领域组织业务组件（`admin/`、`common/`、`monitor/`、`proxy/`、`tools/`、`traffic/`、`wan/`），严禁反向引用 `views/` 或直接发起 `fetch`。
- `views/` 与 `layouts/`：组合业务组件、管理侧边栏、页头与全局跨页弹窗。
- `domain/`：纯函数领域模型（导航与 Hash 路由解析、主题偏好持久化、Clash 到 `sing-box` 编译、端口转发解析、日志 ANSI 着色与中文诊断）。
- `composables/` 与 `stores/`：管理响应式状态树、URL Hash 双向同步、请求轮询与连续异常指数退避。
- `api/` 与 `types/`：同源 CGI 通信封装与 `contracts.d.ts` 静态接口契约（配合根目录 `jsconfig.json` `checkJs` 检查）。
- `styles/`：仅承载应用外壳布局（App Shell），业务专属样式下沉至对应业务组件。

## 构建与验证

根目录执行 `python3 build.py build`，依次完成离线依赖校验、`tests/openwrt` 与 `tests/build` 单元测试、JS 语法检查、`tests/ui` 与 `tests/frontend` 静态架构及领域测试、四组 `dist/` 单文件页面构建以及 Playwright 端到端回归测试；执行 `python3 build.py firmware-input` 在 `dist/firmware/` 下生成 `myopenwrt-<版本>-<6位标识>.tar.gz` 固件输入包。
