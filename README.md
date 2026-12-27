# MyOpenWRT

面向 OpenWrt `25.12.7` 路由器的轻量原生管理后台、中台展示站点与独立 UI 设计系统工程。

## 顶层目录结构

- `packages/ui/`：`@myopenwrt/ui` 零业务耦合基础 UI 组件库、Design Token 编译链与官方交互文档站点（`packages/ui/docs/`）
- `apps/console/`：MyOpenWRT 管理控制台前端应用（同时驱动实机固件 `/my-openwrt/` 与离线完整中台管理系统展示页）
- `openwrt/`：路由器端原生 `ucode` CGI 网关、遥测采集与透明代理控制服务（`openwrt/ucode/`）及 RootFS 覆盖层文件（`openwrt/rootfs/`）
- `builder/`：固件输入包封装、16 MiB Flash 分区与 SquashFS 校验、`sing-box-slim` 离线交叉编译与实机热同步工具
- `tests/`：统一自动化测试套件（`ui/`、`frontend/`、`openwrt/`、`build/`、`support/`）
- `docs/`：工程架构边界、运维交付指南与设计系统规范

## 快速启动与构建验证

研发与构建统一在 POSIX 环境（macOS 或 Windows WSL2）中执行：

```bash
# 安装工作区依赖
pnpm install --frozen-lockfile

# 本地开发预览（管理中台展示模式 / UI 组件库文档站点）
pnpm run dev
pnpm run dev:ui

# 执行全量静态检查、单测、多目标生产打包与 Playwright 端到端回归测试
python3 build.py build

# 生成并校验固件构建输入包（输出至 dist/firmware/myopenwrt-<version>-<id>.tar.gz）
python3 build.py firmware-input
```

构建产物统一输出至 `dist/`：

- `dist/firmware/index.html`：部署至路由器 `/www/my-openwrt/index.html` 的单页管理控制台
- `dist/device/index.html`：内存试验只读监控页
- `dist/site/console/index.html`：基于 `@myopenwrt/ui` 的离线管理中台展示站点（Pro Showcase）
- `dist/site/ui-docs/index.html`：`@myopenwrt/ui` 组件库交互文档站点

详细架构与交付流程参见 [docs/README.md](docs/README.md)。
