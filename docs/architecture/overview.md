# 系统架构与多语言技术栈边界

MyOpenWRT 面向硬件资源严格受限的嵌入式路由器（基准设备为小米路由器 4A 千兆非 V2 版：**16 MiB NOR Flash / 128 MiB RAM**，运行 OpenWrt `25.12.7`）。为了在 16 MiB 闪存内完整保留 2.4G / 5G 双频无线驱动、PPPoE 拨号、中文 LuCI、现代化管理中台与透明代理能力，工程在架构上严格划分**「浏览器端 — 路由器固件运行时 — 开发与构建宿主机」**三端边界，按每一端的原生运行环境选型对应语言。

---

## 一、三端运行拓扑

```mermaid
flowchart LR
  subgraph Host["开发与构建宿主机 (WSL2 / Linux)"]
    PY["Python 3 构建与校验<br/>build.py / builder/*.py"]
    VITE["Vite + pnpm 前端打包<br/>packages/ui + apps/console"]
    GOBUILD["离线 Go 交叉编译<br/>sing-box 源码 + builder/speedtest.go"]
    PY --> VITE
    PY --> GOBUILD
  end

  subgraph Router["OpenWrt 路由器运行时 (16 MiB Flash / 128 MiB RAM)"]
    HTML["静态单页管理台<br/>/www/my-openwrt/index.html"]
    UCODE["ucode CGI 网关与采集服务<br/>/www/cgi-bin/my-openwrt<br/>/usr/lib/myopenwrt/*.uc"]
    ASH["BusyBox ash 服务与 TPROXY<br/>/etc/init.d/* + tproxy.sh"]
    SB["定制 sing-box-slim 单一二进制<br/>/usr/bin/sing-box"]
    UCODE -->|"127.0.0.1 鉴权控制器"| SB
    UCODE -->|"procd / ubus / uci"| ASH
  end

  subgraph Browser["管理员浏览器"]
    SPA["Vue 3 单页应用运行时<br/>宽带流式测速 / 状态可视化"]
  end

  VITE -->|"单文件内联产物"| HTML
  GOBUILD -->|"MIPSLE 静态可执行文件"| SB
  HTML -->|"uhttpd 静态响应"| SPA
  SPA <-->|"同源 JSON (/cgi-bin/my-openwrt/*)"| UCODE
```

> [!IMPORTANT]
> 路由器固件内**不安装** Node.js、Python 或 Go 运行时。所有 `.py`、`.go` 及前端工程源码仅在宿主机开发与构建阶段执行，路由器端仅部署编译后的静态单文件 HTML、原生 `ucode` / POSIX Shell 脚本以及单一的 `/usr/bin/sing-box` 可执行文件。

---

## 二、多语言技术栈职责与选型矩阵

| 语言 / 技术 | 所在目录或文件 | 实际运行位置 | 是否进入路由器固件 | 核心职责与选型原因 |
| --- | --- | --- | --- | --- |
| **Vue 3 + JavaScript + CSS** | `packages/ui/`<br/>`apps/console/`<br/>`vite.config.js` | 管理员浏览器 | 仅编译后的单个 `index.html` 入库 | 构建 `@myopenwrt/ui` 原子组件库与管理中台。经 `vite-plugin-singlefile` 内联为无外部资源依赖的单文件 HTML，由路由器 `uhttpd` 直接静态托管，浏览器端承担图表渲染、Clash 订阅规则编译与宽带流式测速。 |
| **`ucode`（`.uc`）** | `openwrt/ucode/*.uc`<br/>`openwrt/ucode/proxy/*.uc`<br/>`tests/openwrt/*.uc` | OpenWrt 路由器 | 是（源码直装，约数十 KB） | OpenWrt 22.03+ 官方原生内置脚本引擎（替代早期 Lua，原生绑定 `ubus`、`uci`、`rtnl` 与系统调用）。无需安装任何第三方解释器，以百 KB 级常驻内存承载 CGI 鉴权网关、4 秒级网口遥测与日流量汇总、宽带/局域网/端口转发配置及模块化代理编排（`proxy/{library,config,controller}.uc` + `proxy.uc`）。 |
| **POSIX Shell（`.sh`）** | `openwrt/rootfs/`<br/>`builder/imagebuilder.sh` | 路由器 BusyBox `ash` / 离线构建容器 | `openwrt/rootfs/` 下的脚本进入固件 | 路由器侧使用兼容 BusyBox `ash` 的标准 POSIX Shell 编写 `procd` 守护服务（`init.d`）、首次启动网络初始化（`uci-defaults`）与 `nftables` 透明代理策略路由挂载/卸载（`tproxy.sh`）；`imagebuilder.sh` 仅在离线 Docker 容器内组装固件镜像。 |
| **Go（`.go`）** | `builder/speedtest.go`<br/>`tests/build/singbox/` | **仅构建期交叉编译**（编译产物运行于路由器） | `.go` 源码不进固件；编译合入 `/usr/bin/sing-box` | **并非独立 Go 后端服务**，而是定制版 `sing-box-slim` 内核的源码补丁模块（详见第三节）。 |
| **Python 3（`.py`）** | `build.py`<br/>`builder/*.py`<br/>`tests/build/`、`tests/openwrt/` | 开发机（WSL2 / macOS）与远端 Linux 构建机 | **否（绝不进入固件）** | 工程唯一标准构建与校验入口：编排离线前端构建与测试、执行 16 MiB Flash 分区边界（保护 `Bootloader`、`Config`、`Factory` 无线校准分区）与 SquashFS 校验、调度 `sing-box-slim` 离线交叉编译，并通过 SSH 执行实机文件 SHA-256 审计与原子热同步。 |

---

## 三、`sing-box-slim` 与 `builder/speedtest.go` 的编译合入机制

初看代码仓时，`builder/speedtest.go`（声明为 `package clashapi`）最容易引起“项目是否多了一套 Go 后端服务”的疑问。它的真实定位如下：

1. **为什么自编译 `sing-box-slim` 可执行文件**：
   - R4A 整机闪存仅 16 MiB（固件分区上限 `14,848 KiB`）。官方通用版 `sing-box` 包含桌面与服务器场景模块，体积过大，若直接打入固件将挤占 2.4G / 5G 双频无线驱动（`kmod-mt7603`、`kmod-mt76x2`、`wpad-basic-mbedtls`）空间。
   - 因此，`builder/singbox_builder.py` 在断网容器内使用固定 SHA-256 摘要的 Go 工具链、`sing-box 1.13.21` 官方源码与离线模块缓存，交叉编译面向 `linux/mipsle`（`GOMIPS=softfloat`）的裁剪版可执行文件（构建代号 **`sing-box-slim`**，裁剪路由器无需使用的 `with_gvisor` 与 `with_quic`，保留 `with_utls`、`with_clash_api` 及主流加密代理协议），最终在固件中安装为 `/usr/bin/sing-box`。
2. **为什么需要注入 `builder/speedtest.go`**：
   - **宽带测速**由管理员浏览器直接请求受控 HTTPS 测速源，测试的是路由器**当前全局出口**。
   - **指定代理节点带宽测速**则要求在**不切换全局正在使用的代理节点、不中断局域网其他终端正常通信**的前提下，单独测量订阅中任意一个候选节点的上下行吞吐。浏览器无法直接指定 `sing-box` 内部未激活的出站节点，而路由器端 `ucode` 不内置各类加密代理协议栈。
   - 由于 `sing-box` 本身由 Go 编写且内置了仅监听本机回环（`127.0.0.1`）的鉴权 Clash API 控制器，`singbox_builder.py` 在编译前将 `builder/speedtest.go` 复制到 `sing-box` 源码树内的 `experimental/clashapi/myopenwrt_speed.go`，并在路由表注册 `POST /myopenwrt-speed`，连同统一延迟测速补丁一起**编译进同一个 `/usr/bin/sing-box` 二进制文件**。
   - 运行时由路由器 `openwrt/ucode/proxy.uc` 经本机回环鉴权调用该端点，`sing-box` 直接通过目标节点的 `outbound.DialContext` 向固定 Cloudflare HTTPS 测速源发起受流量上限（50 / 100 / 250 / 500 MB）和超时（26 秒）约束的测速，既无额外常驻进程，也几乎不增加闪存占用。

---

## 四、不同语言改动的实机生效路径

理解上述运行边界后，日常迭代可按修改涉及的文件类型判断生效方式：

| 修改范围 | 影响的产物 | 实机生效方式 |
| --- | --- | --- |
| `packages/ui/`、`apps/console/`、`vite.config.js` | `dist/firmware/index.html`（对应路由器 `/www/my-openwrt/index.html`） | 执行 `python3 build.py build && python3 build.py firmware-input` 后，通过 `firmware-sync-ui` 原子替换管理页即可立即生效，无需重刷固件。 |
| `openwrt/ucode/*.uc`、`openwrt/rootfs/*` | 路由器 `/www/cgi-bin/my-openwrt`、`/usr/lib/myopenwrt/*`、`/etc/init.d/*` | 在隔离设备上校验 `ucode` / POSIX Shell 语法与接口兼容性后同步对应文件（首次启动脚本 `99-myopenwrt` 仅在新刷固件首次启动时运行）；制作正式刷机镜像时随 SquashFS 固化。 |
| `builder/speedtest.go`、`builder/singbox_builder.py` | 路由器 `/usr/bin/sing-box` 二进制内核 | 仅同步前端 HTML 或 `ucode` **不会**更新已安装的二进制内核；需在远端 Linux 构建机通过 `--core sing-box-slim` 重新交叉编译并更新固件镜像（或更新设备侧 `sing-box` 二进制）后生效。 |
| `build.py`、`builder/archive.py`、`builder/layout.py`、`tests/*` | 仅宿主机构建、校验与自动化测试逻辑 | 在 WSL2 / Linux 宿主机运行 `python3 build.py build` 时直接生效，不产生设备侧运行时变更。 |

---

## 五、延伸阅读

- **前端模块分层与构建产物矩阵**：[前端与工作区架构](frontend.md)
- **路由器端 HTTP 接口、鉴权与文件存储约定**：[路由器 CGI 网关接口与存储契约](../api/cgi-gateway.md)
- **新开发者本地上手、`build.py` 命令速查与扩展流程**：[本地开发、测试与接手指南](../guides/development.md)
- **离线固件镜像制作与实机原子热同步流程**：[构建与验收 MyOpenWRT 固件候选](../guides/firmware-candidate.md)
