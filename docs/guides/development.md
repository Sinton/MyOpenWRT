# 本地开发、测试与接手指南

本文档面向克隆或接手 MyOpenWRT 的开发者，说明如何在**无需实体路由器**的条件下完成本地开发与全量自动化测试，以及如何进一步参与 OpenWrt 设备端服务与定制固件构建。

---

## 一、开发环境准备

工程统一以 **POSIX 环境**（macOS、Linux 或 Windows **WSL2**）为开发与构建基线，不维护原生 Windows `CMD` / `PowerShell` 脚本。

> [!TIP]
> 在 Windows 上开发时，请进入 WSL2 执行依赖安装与 `python3 build.py` 构建测试，建议将工作目录或构建缓存置于 WSL2 原生 Linux 文件系统内以获得最佳 I/O 性能并避免 `CRLF` 行尾污染（仓库已配置 `.gitattributes` 强制 `LF` 行尾）。

| 工具 / 依赖 | 是否必需 | 版本要求与用途 |
| --- | --- | --- |
| **Node.js + `pnpm`** | **必需** | Node.js `20+`，包管理器固定为 `pnpm@11.8.0`（与 `package.json` 的 `packageManager` 字段严格对齐，禁止混用 `npm` / `yarn` / `bun`） |
| **Python 3** | **必需** | Python `3.11+`（仅使用标准库，统一驱动根目录 `build.py` 与 `tests/build`、`tests/openwrt` 测试套件） |
| **Chromium / Playwright 浏览器** | 全量构建必需 | 运行 `tests/frontend/` 下的 Playwright 端到端测试（Linux / WSL2 使用 Playwright Chromium，Windows 本地调试自动兼容系统 Edge / Chromium） |
| **`ucode` CLI** | 可选 | 本地安装 OpenWrt `ucode` 解释器后，`tests/openwrt/` 会直接运行路由器服务端模块的本地单测；未安装时相关用例自动标记 `skipped`，不影响前端与构建开发 |
| **Docker + 离线构建缓存** | 仅制作刷机固件时按需准备 | 仅在远端 Linux 构建机执行 `firmware-candidate` 或 `proxy-*` 交叉编译 `sing-box-slim` 与组装 OpenWrt 刷机镜像时使用 |

---

## 二、免硬件本地开发工作流

绝大多数 UI 组件库（`@myopenwrt/ui`）与管理中台（`apps/console`）的研发、重构和交互验证**完全不需要连接实体路由器**：

```bash
# 1. 安装工作区依赖（严格锁定 pnpm-lock.yaml）
pnpm install --frozen-lockfile

# 2. 启动管理中台交互样板站（preview 模式，内置完整模拟拓扑、故障演练、宽带试用、订阅解析与日志流）
pnpm run dev

# 3. 启动 @myopenwrt/ui 组件库官方文档站（实时预览 Design Token、深浅色主题与全部基础控件）
pnpm run dev:ui
```

如果需要更新或新增 `package.json` 中的前端依赖，使用：

```bash
python3 build.py update
```

---

## 三、`build.py` 标准入口命令速查

工程所有构建、测试、打包与设备同步操作均集中于根目录 `build.py`，禁止在子目录私自新增构建脚本：

| 命令 | 运行环境 | 功能说明 |
| --- | --- | --- |
| `python3 build.py install` | 本地开发机 | 调用 `pnpm install --frozen-lockfile` 安装工作区依赖 |
| `python3 build.py update` | 本地开发机 | 更新 `pnpm-lock.yaml` 依赖锁文件 |
| `python3 build.py build` | 本地开发机（免硬件） | **核心交付验证命令**：依次执行离线依赖检查、`tests/openwrt` 与 `tests/build` 单测、JS 语法检查、`tests/ui` 与 `tests/frontend` 领域及静态架构测试、四套单文件 HTML 生产打包（`preview` / `device` / `firmware` / `ui-docs`）以及 Playwright 端到端回归测试，最终写入 `dist/verified.json` 校验清单 |
| `python3 build.py firmware-input` | 本地开发机（免硬件） | 基于已通过 `build` 验证的产物，在 `dist/firmware/` 生成供 ImageBuilder 使用的固件输入归档 `myopenwrt-<版本>-<6位标识>.tar.gz` |
| `python3 build.py firmware-audit ...` | 本地 -> 直连实验路由器 | 通过 SSH 与 HTTP 双通道比对运行中路由器的 15 个受管文件及管理页 SHA-256 摘要（参数详见[固件候选指南](firmware-candidate.md#运行中管理页的同步与验收)） |
| `python3 build.py firmware-sync-ui ...` | 本地 -> 直连实验路由器 | 当唯一差异为 `/www/my-openwrt/index.html` 时，向路由器执行同文件系统原子替换，失败自动回滚上一版页面 |
| `python3 build.py device-lab ...` | 本地 -> `initramfs` 实验路由器 | 在路由器内存系统独立端口（默认 `18642`）部署只读遥测实验服务并运行实机浏览器测试（详见[内存系统试验](device-lab.md)） |
| `python3 build.py firmware-lab ...` | 本地 -> `initramfs` 实验路由器 | 在干净的内存系统完整安装管理服务，自动验证登录鉴权、会话过期、日流量检查点恢复后清理实验文件 |
| `python3 build.py firmware-candidate --firmware-store <dir> [--core sing-box-slim]` | 远端 Linux Docker 构建机 | 在断网容器内驱动官方 ImageBuilder（可选离线交叉编译合入 `builder/speedtest.go` 的 `sing-box-slim`），产出刷机镜像 `.bin` 并完成 16 MiB 分区保护与 SquashFS 字节级核验 |
| `python3 build.py proxy-prepare / proxy-size / proxy-candidate / proxy-lab` | Linux / WSL2 Docker + 实验路由器 | 离线准备代理内核编译缓存、评估保留双频 Wi-Fi 后的 16 MiB 闪存余量，并在隔离设备上执行 Shadowsocks / VLESS REALITY 回环吞吐与内存压力试验 |

---

## 四、自动化测试分层说明

所有测试代码与测试样本数据统一收敛在根目录 `tests/` 下：

- `tests/ui/ui.test.js`：校验 `@myopenwrt/ui` 组件导出完整性、零业务依赖红线以及 `design.tokens.json` 编译规则（拦截重复、缺失或循环引用的 CSS 变量）。
- `tests/frontend/architecture.test.js`：前端静态架构守卫单测，强制拦截业务组件反向引用 `views/`、业务组件直调 `fetch()`、全局样式选择器泄漏等违规写法。
- `tests/frontend/state.test.js`：管理中台纯函数领域逻辑单测（路由解析、网络配置校验、Clash 订阅转 `sing-box` 编译、日志 ANSI 解析与中文诊断摘要、带宽与延迟换算等）。
- `tests/frontend/console-preview.test.js` & `tests/frontend/e2e/*.test.js`：基于 Playwright 对打包后的单文件生产产物按业务域（`ui-docs`、`proxy`、`network-admin`、`wan-monitor`、`logs`、`speedtest`）多进程并发执行真实浏览器端到端回归测试。
- `tests/openwrt/`：路由器 `ucode` 模块（配置校验、日流量跨午夜拆分、WAN 参数处理等）的单元测试。
- `tests/build/`：固件输入归档、16 MiB Flash 分区边界计算、SquashFS 镜像提取核验、实机同步原子回滚及 `sing-box-slim` 测速控制器的 Go/Python 测试。

---

## 五、常见功能的标准扩展路径

### 1. 新增或修改 `@myopenwrt/ui` 基础控件
1. 在 `packages/ui/src/` 下实现纯展示/交互控件（严禁引用 `apps/console` 或任何路由器业务状态），所有视觉属性引用 `packages/ui/src/tokens/design.tokens.json` 中的语义变量；
2. 在 `packages/ui/src/index.js` 导出控件；
3. 在 `packages/ui/docs/UiDocsApp.vue` 增加可交互示例，并同步更新 [设计语言与组件规范](../standards/design-system.md) 与 `tests/ui/ui.test.js`。

### 2. 在管理中台（`apps/console/`）新增业务模块
1. **领域先行**：在 `apps/console/domain/` 编写无副作用的纯函数校验、状态推导与格式化逻辑，并在 `tests/frontend/state.test.js` 补充单测；
2. **通信与契约**：在 `apps/console/types/contracts.d.ts` 声明接口数据结构，在 `apps/console/api/` 封装 HTTP 调用（组件层禁止直接调用 `fetch`）；
3. **状态与视图**：在 `stores/` 或 `composables/` 编排异步状态、防重提交与错误反馈，在 `components/<模块>/` 组合 `@myopenwrt/ui` 原子组件，并在 `tests/frontend/e2e/` 对应套件补充端到端用例。

### 3. 新增或调整路由器 CGI 接口
1. 在 `openwrt/ucode/` 对应模块（`gateway.uc`、`admin.uc`、`wan.uc`、`proxy.uc`、`collector.uc`）实现接口逻辑；若涉及新的 `ubus` / `uci` 权限，同步声明于 `openwrt/rootfs/usr/share/rpcd/acl.d/myopenwrt.json`；
2. 若新增了需要打入固件的文件，同步注册到 `builder/archive.py` 的 `overlay_files()` 与 `builder/image_check.py` 校验清单；
3. 同步更新 [CGI 网关接口与存储契约](../api/cgi-gateway.md) 及 `tests/openwrt/`、`tests/build/` 单元测试。
