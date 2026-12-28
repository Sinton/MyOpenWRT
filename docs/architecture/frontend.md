# MyOpenWRT 前端与工作区架构

工程采用 `pnpm` 工作区（Workspace）顶层并列组织，将通用 UI 组件库、管理中台前端、OpenWrt 路由器服务端与固件构建工具清晰解耦。全栈多语言分工与三端运行边界详见[系统架构与多语言技术栈边界](overview.md)。

## 顶层目录与职责

| 目录 | 负责内容 |
| --- | --- |
| `packages/ui/` | 独立 `@myopenwrt/ui` 组件库包：`src/` 存放设计变量（`tokens/`）与无业务依赖的基础原子组件；`docs/` 存放 UI 组件库官方文档站源码 |
| `apps/console/` | MyOpenWRT 管理中台前端：通过 `@myopenwrt/ui` 引入基础控件，单一 `index.html` + `main.js` 入口按构建模式编译为离线 Pro 样板站与实机固件管理页 |
| `openwrt/` | OpenWrt 路由器原生运行代码：`ucode/` 存放 `gateway.uc` CGI 网关及采集、网络、宽带、代理模块；`rootfs/` 存放 `init.d`、`sysctl.d`、`tproxy.sh`、`rpcd` ACL 与 `geoip-cn.srs` |
| `builder/` | 固件归档（`archive.py`）、16 MiB 分区与 SquashFS 校验（`layout.py`、`image_check.py`）、`sing-box-slim` 离线交叉编译与节点测速控制器注入（`singbox_builder.py`、`speedtest.go`）及实机 SSH 审计同步（`sync.py`） |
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
- `views/` 与 `layouts/`：组合业务组件、管理侧边栏、页头与全局跨页弹窗。离线样板站（`preview`）与实机固件（`firmware`）完全共用同一套 8 模块视图树（`MonitorView` + `ProxyView`），杜绝双套视图分叉失步。
- `domain/`：纯函数领域模型（导航与 Hash 路由解析、主题偏好持久化、Clash 到 `sing-box` 编译、端口转发解析与分页、自定义域名校验、日志 ANSI 着色与中文诊断）。
- `composables/` 与 `stores/`：管理响应式状态树、URL Hash 双向同步、请求轮询与连续异常指数退避。
- `api/` 与 `types/`：以 `api/client.js` 为单一同源 CGI 传输底座（统一请求头、幂等键、超时控制与 `401` 会话过期拦截），配合 `contracts.d.ts` 与根目录 `jsconfig.json` `checkJs` 检查；离线样板站内存态 CGI 模拟器独立集中于 `api/previewBackend.js`，在构建实机目标（`firmware` / `device`）时由编译期常量自动剔除。
- `styles/`：仅承载应用外壳布局（App Shell），业务专属样式下沉至对应业务组件。

## 网络诊断与测速

- 宽带测速由浏览器发起，自动模式仅在 Cloudflare 延迟探测失败时切换国内 CDN。国内源不提供上传。WAN 峰值取测试期内完整的接口采样区间，覆盖所有设备，不推断出口。
- 代理管理的延迟测试走原有批量探测接口。带宽测速入口经内存状态预选订阅和节点，跳转到网络诊断后等待用户确认。结果按目标和设置区分，仅在当前会话保留。MB/s 和 Mbps 按十进制换算，只将单位偏好写入本机浏览器存储。
- 固件通过 `proxy.nodeSpeed` 声明支持。管理员使用同源 `POST /cgi-bin/my-openwrt/proxy`，传入 `action=speed`、任务标识、独立请求标识和操作 start、poll、cancel。启动时验证订阅版本、节点、上传开关及流量上限。内核取对应节点的出站连接，仅允许固定的 HTTPS 测速源，禁止重定向。代理运行时仅支持当前运行订阅，停用时可以启动只加载一个节点的临时进程。不会修改默认出口或订阅选择。
- 代理测速的 50、100、250、500 MB 上限针对 HTTP 测速数据，默认 100 MB。含上传时预留至少 20% 给上行。协议开销和服务商计费可能产生差异。任务最长 26 秒，临时进程另有退出保护。节点结果受 R4A 的 CPU 和加密性能影响。
- 设置 `MYOPENWRT_TEST_SINGBOX` 指向已解压的固定版本 sing-box 源码，配置离线 Go 工具链后，根构建还会验证控制器及 MIPS 交叉编译。

## 构建与验证

根目录执行 `python3 build.py build`，依次完成离线依赖校验、`tests/openwrt` 与 `tests/build` 单元测试、JS 语法检查、`tests/ui` 与 `tests/frontend` 静态架构及领域测试、四组 `dist/` 单文件页面构建以及 Playwright 端到端回归测试；执行 `python3 build.py firmware-input` 在 `dist/firmware/` 下生成 `myopenwrt-<版本>-<6位标识>.tar.gz` 固件输入包。
