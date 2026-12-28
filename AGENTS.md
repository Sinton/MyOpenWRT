# MyOpenWRT 工程约定

## 模块与架构边界

- `packages/ui/` 维护零业务耦合的 `@myopenwrt/ui` 原子组件库、设计变量（`src/tokens/`）与组件官方文档站（`docs/UiDocsApp.vue` -> `dist/site/ui-docs/index.html`）。新增或更新任何公共控件及组件属性时，**必须同步更新**组件交互文档站、[设计规范](docs/standards/design-system.md)及 `tests/ui/` 回归测试（由 `tests/frontend/architecture.test.js` 自动校验 100% 导出覆盖率）。
- `apps/console/` 维护 MyOpenWRT 管理中台前端（业务组件置于 `apps/console/components/<模块>/`，跨模块共享置于 `common/`）。离线样板站（`--mode preview` -> `dist/site/console/index.html`）与实机管理后台（`--mode firmware` -> `dist/firmware/index.html`）**强制共用同一套 8 模块导航与业务视图树**（仅在 `api/` 层通过 `previewBackend.js` 提供零外网请求的离线内存沙盒），严禁拆出独立的预览分叉页面；每次修改管理中台业务功能或交互时，离线样板站必须同步生效并由 `tests/frontend/console-preview.test.js` 覆盖验证。
- `openwrt/` 维护运行于路由器上的 `ucode/` 服务端模块与 `rootfs/` 系统覆盖文件；`builder/` 维护固件归档、16 MiB 分区边界校验、`sing-box-slim` 离线编译与实机同步工具。
- 现场调试限于已核验的 R4A 千兆非 V2 系统。页面同步不执行首次启动脚本，不刷写闪存，不更改网络、凭据、订阅或代理运行状态。

## 管理后台交付流程

1. 在 WSL2 中使用根目录 `python3 build.py build` 验证，执行 `python3 build.py firmware-input` 生成并校验 `dist/firmware/myopenwrt-<版本>-<6位标识>.tar.gz` 固件输入包。确保交付工作区与验证用的源码和产物一致。
2. 涉及 MyOpenWRT 实机的变更按[运行中管理页的同步与验收](docs/guides/firmware-candidate.md#运行中管理页的同步与验收)执行。先比对设备文件与 HTTP 响应摘要；仅管理页有差异时原子替换页面并再次核验，后端有差异时先在设备侧校验 `ucode` / Shell 语法及回退方案后再同步对应文件。
3. 通过实机地址重新登录，验证受影响的页面、Hash 路由、接口和交互。涉及布局时覆盖深浅主题和窄屏。涉及写操作时用隔离测试验证，不在家庭线路上试拨。
4. 分别报告本地测试、固件输入包、实机同步与浏览器验收结果。设备离线、身份或接线不符、验证失败时说明原因及未完成项，禁止凭演示截图或本地打包结果宣称实机已更新。
