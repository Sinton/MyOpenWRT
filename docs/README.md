# MyOpenWRT 文档索引

本目录按职责划分为系统架构、接口契约、开发与运维指南及工程规范四类受控文档：

## 系统架构（`architecture/`）

- [系统架构与多语言技术栈边界](architecture/overview.md)：浏览器、OpenWrt 路由器与构建宿主机三端运行拓扑，五种语言职责选型矩阵，以及 `sing-box-slim` 与 `builder/speedtest.go` 的编译合入机制
- [前端与工作区架构](architecture/frontend.md)：`pnpm` 工作区模块划分、四类 Vite 单文件构建产物矩阵、`apps/console` 分层约束与双模式测速设计

## 接口契约（`api/`）

- [路由器 CGI 网关接口与存储契约](api/cgi-gateway.md)：`/cgi-bin/my-openwrt/*` 安全基线、`rpcd` 会话与幂等约定、全量路由清单及 `/tmp/myopenwrt` 与 `/etc/myopenwrt` 存储布局

## 开发与运维指南（`guides/`）

- [本地开发、测试与接手指南](guides/development.md)：开发环境准备、免硬件本地预览、`build.py` 全命令速查、测试套件分层与标准功能扩展路径
- [在 R4A 内存系统中运行 MyOpenWRT](guides/device-lab.md)：在 OpenWrt `initramfs` 内存系统中隔离部署与验证只读遥测服务
- [构建与验收 MyOpenWRT 固件候选](guides/firmware-candidate.md)：固件输入归档、远端离线 ImageBuilder 构建、运行中管理页原子热同步、网络/宽带/代理操作说明与容量回环试验

## 研发与设计规范（`standards/`）

- [设计语言与组件规范](standards/design-system.md)：Design Token 语义变量体系、`@myopenwrt/ui` 基础控件契约、响应式断点与拓扑真实性约束
- [Git 提交信息规范](standards/git-commit-rule.md)：版本库提交说明的前缀分类与结构约定
