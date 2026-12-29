# MyOpenWRT 设计语言

在构建产物 `dist/site/ui-docs/index.html` 中查看 `@myopenwrt/ui` 交互示例与文档。切换主题、下游设备和 WAN 状态不会发出网络请求。

## 视觉规范

默认使用深色主题。页面采用中性黑背景、略浅的卡片和细边框。蓝色指示可操作内容和接收流量，青色表示发送流量，绿色表示正常，橙色提示需要关注的状态，红色表示错误。必须同时给出文字或图形提示。重要数据使用等宽数字，标签与数值分层。

前端设计变量以 `packages/ui/src/tokens/design.tokens.json` 为唯一来源，使用项目内部 JSON 格式。根容器使用 `.shell`，附加 `.dark` 切换深色。页面通过语义变量引用主题，展示页从计算样式读取当前值。

| 类别 | 变量与用途 |
| --- | --- |
| 背景与层级 | `--page` 页面、`--surface` 卡片、`--soft` 控件、`--line` 边界 |
| 文字 | `--ink` 正文、`--secondary` 次要信息、`--muted` 注释 |
| 交互与状态 | `--accent` 操作、`--teal` 发送、`--positive` 正常、`--warning` 警告、`--danger` 错误。低强调背景使用 `--warning-soft` 和 `--danger-soft` |
| 字阶 | 正文 14、标签 13、辅助 12、卡片标题 17、页面标题 25、主要数值 23 px |
| 空间 | `--space-1` 至 `--space-8` 为 4 至 32 px。常规页面间距 `--gap` 为 20 px，卡片内边距 `--pad` 为 24 px |
| 圆角 | 标签 7、按钮 9、分段选择 10、深色卡片 14、浅色卡片 16 px |
| 动效 | 反馈 160 ms、设备悬停 250 ms、进度变化 500 ms。关闭动效或偏好减少动态效果时停用流光 |

宽屏侧栏固定，950 px 及以下切换为抽屉，770 px 及以下转为单列。窄屏保留端口名称、状态和操作入口。

## 前端 Token 约定

| JSON 分组 | 定义 | 使用方式 |
| --- | --- | --- |
| `foundation` | typography、spacing、radius、motion | 基础字阶、间距、圆角与动效 |
| `themes` | light、dark | 浅色定义默认值，深色覆盖有差异的值 |
| `layout` | rail、gap、pad | 导航宽度、栅格间距、卡片内边距 |
| `responsive` | 媒体查询对应的布局覆盖值 | 按声明顺序应用，限于已有布局变量 |
| `controls` | 控件尺寸与引用 | 例如 control-radius 引用 radius-control |
| `catalog` | 色彩与字阶的展示名称 | 组件展示页从中读取名称，并从计算样式读取实际值 |

键名使用小写字母、数字和连字符，首字符为字母。值使用带单位的 CSS 字符串，复用已有变量时写成 `var(--名称)`。基础层、布局、控件和默认主题共享变量名空间。构建会检查重复声明、未定义引用和循环引用。

构建时，Vite 通过 `packages/ui/src/tokens/tokensToCss.js` 生成虚拟样式模块 `virtual:design-tokens.css`。组件库入口加载该模块，各构建入口都内联样式。发布时无需另行部署 JSON 或启动远程样式服务。

## 组件边界

1. `packages/ui/src/index.js`（包名 `@myopenwrt/ui`）是基础组件的唯一导入入口。组件接收属性、插槽和事件，不读取路由器、订阅或页面状态。
2. `apps/console/components/common/topology/` 包含设备图形、节点、连线和网络拓扑。两种数据来源的转换函数位于 `apps/console/domain/network/topology.js`。代理服务、订阅列表、网口状态等业务组件组合基础组件，并通过业务状态读取数据。
3. `apps/console/layouts/DashboardLayout.vue` 负责主导航和视图选择，`DashboardDialogs.vue` 负责跨页弹窗。实时视图与预览视图共用布局。代理页面与卡片共用当前会话，运行状态由当前环境提供。实机读取失败时保留导航，隐藏失效读数。

| 组件 | 主要接口 |
| --- | --- |
| FormItem | label 关联输入框。默认插槽接收 control，通过 v-bind 传给 Input。required 标记必填项，error 优先于 help，业务层负责校验。inline 将标签和输入框排在同一行，错误信息对齐输入框，可在容器上通过 --form-label-width 调整标签宽度 |
| Alert | 持续展示行内消息。type 支持 info、success、warning、error，action 插槽可放重试操作 |
| Disclosure | 单项展开。布尔 v-model、label、summary、disabled，header 插槽接收 expanded，默认插槽展示展开内容。支持回车或空格切换，Esc 收起并返回标题。收起时卸载内容，表单草稿由父组件保留 |
| Collapse / CollapseItem | v-model 为当前展开项的字符串名称，空字符串表示全部收起。子项 name 在组内唯一，header 插槽接收 expanded。按回车或空格展开，focusActive() 将焦点移到展开项 |
| Link | href 指定目标，external 在新标签页打开并设置 noopener noreferrer，label 提供无障碍名称。variant 支持 link、primary、plain、icon，icon 可关闭外链图标 |
| StatusDot | tone 支持 neutral、positive、info、warning、danger。glow 为正常状态添加光晕。默认插槽放状态文字 |
| SelectableItem | selected 控制选中状态，disabled 禁用操作，click 通知父组件。indicator 和 extra 插槽提供选中图标与补充内容。plain 用于业务自定义选中标记 |
| Tooltip | label 为触发按钮名称，text 提供说明。支持悬停、点击、聚焦及 Esc 关闭 |
| Button | variant 控制主按钮、次按钮、文字、图标或无装饰按钮。busy 和 disabled 阻止提交，图标按钮提供 label |
| Icon | name 和 size，统一调用 Lucide 图标 |
| CopyText | value 提供可选文本，label 用于复制按钮的无障碍名称，成功和失败分别发出 copied、failed 事件。HTTP 环境可使用选区复制，失败后提示手动复制 |
| Card | title 为标题，compact 切换紧凑内边距。heading、actions、默认插槽和 footer 分别放标题附加内容、右侧操作、正文和页脚 |
| SettingRow | label 和 value 显示标题和值。可用默认插槽放开关、链接或按钮。as 可选 div、button、a |
| Statistic | label、value、icon、unit 和 description。数值缺失时隐藏单位，保留 0 值。可通过 extra、value、description 插槽扩展 |
| Table | label 为无障碍名称，columns 为列名唯一的字符串数组。默认插槽接收带稳定业务键的 tr，compact 使用紧凑行距，nowrap 保持单元格内容在同一行 |
| Pagination | v-model 绑定从 1 开始的页码，pages 为总页数。边界按钮自动禁用，单页隐藏，调用方负责切片和筛选后的页码重置 |
| Tabs | label、options 和 v-model，选项提供 value、label、可选 count 和 disabled。适合带数量的内容分类切换 |
| Input | v-model 绑定文本，multiline 切换多行输入。原生 type、autocomplete、required、maxlength 等属性传给输入元素，配合 FormItem 或 aria-label 使用。单行输入支持 prefix、suffix 装饰插槽 |
| Tag | tone 支持 neutral、preview、positive、warning、danger 和 info |
| Badge | count 为正数时显示数量，超过 max 时显示上限和加号，默认上限为 99 |
| FilterChip | v-model 绑定布尔选中状态，默认插槽提供名称，可选 count 和 disabled。使用 aria-pressed 表达多项独立筛选 |
| Skeleton | 页面与区块加载骨架。variant 支持 block、lines、card、form、table、panel，headless 可隐藏 card 与 panel 内置骨架标题头以便嵌入外层 Card，rows 控制占位行数，animated 控制微光动效并遵循减少动态效果偏好，默认插槽或 label 提供无障碍状态说明 |
| Feedback | state 支持 loading、empty 和 error，loading 状态委托 Skeleton 展示骨架占位；block 用于大块内容，icon 可指定状态图标。默认插槽提供状态文案，action 插槽提供重试、清除筛选等操作 |
| Popover | label 提供标题和触发按钮名称，v-model 控制开关。trigger 插槽放触发图标，actions 插槽放标题操作，默认插槽接收 close。桌面锚定按钮，宽度不超过 560 px 时切换为底部模态面板。Esc 关闭后焦点返回触发按钮 |
| Switch | label、checked、disabled，触发 toggle |
| Segmented | label、options 和 v-model，选项提供稳定 value 和 label |
| Select | 单选值控件。使用 label、v-model、options、placeholder、disabled、loading、searchable、block。网口、时间、日志、模拟场景和测速参数均使用此组件 |
| SelectOption、SelectOptGroup | 声明式选项与单层分组。选项 value 在整个选择器内唯一，分组 label 唯一。disabled 可禁用单项或整组 |
| Dropdown | 操作菜单触发器。label 提供可访问名称，trigger 插槽自定义按钮内容，items 或默认插槽提供菜单项，command 事件返回操作标识 |
| Menu、MenuItem | 菜单与操作项。每项使用唯一 command、label、可选 icon、disabled、danger。声明式 MenuItem 使用默认插槽提供文案 |
| Search | label、placeholder、disabled 和 v-model，复用 Input 的前缀插槽和焦点样式 |
| Progress | label 和 0 至 100 的 value，缺失时保留未定状态。show-value 显示数值，compact 减小高度，tone 可选 accent、teal、violet、positive、warning 和 danger |
| Modal | title 为标题，v-model:open 控制可见性。busy 阻止交互关闭，mask-closable 控制点击背景关闭。默认插槽和 footer 提供 close 方法。Dialog 为兼容名称，未绑定 open 时由标题控制显示，dismiss 请求父组件关闭 |
| Mask | label 为关闭操作名称，点击触发 dismiss。默认覆盖整个视口，local 限制在已定位的父容器中 |
| ActionBar | 默认插槽放操作按钮，自动右对齐并在窄屏换行。Modal 的 footer 内置同一组件 |
| Toast | 默认插槽放提示内容。普通提示使用 status，传入 alert 时使用告警语义。可见时长由调用方控制 |

Button、单行 Input、Search、Select、Dropdown 和 Segmented 使用 `control-size` 选择尺寸。small、middle、large 分别对应 `--control-small`、`--control-middle`、`--control-large`，高度为 28、35、44 px。省略时沿用各控件的原始尺寸。Button 的 `size` 仍表示图标大小。Segmented 的 inline 用于工具栏内取消上下留白。

业务页面通过属性与插槽组合 UI 组件，页面样式只安排外层布局。节点名称、协议、延迟和测速状态由代理模块的 NodeOption 组合展示。日志流与事件列表由监控模块以等宽终端行结合点击悬浮详情面板展示；通用互斥折叠面板由 Collapse 管理展开和焦点，CollapseItem 复用 Disclosure 的按钮与内容区域。单独的表单分区直接使用 Disclosure，校验失败时由业务组件展开并聚焦首个错误字段。加载、无内容、读取失败使用 Feedback，持续性的局部消息使用 Alert，短时提示使用 Toast。

Modal 使用原生 dialog 的模态行为和 ::backdrop，浏览器负责限制焦点与阻止背景操作。侧栏与局部遮挡使用 Mask。两者共享 `--backdrop` 和 `--mask-blur`，不要在 Modal 外重复叠加遮罩。

表格行距、信息行高度、遮罩层级和提示层级分别使用 `--table-padding`、`--row-height`、`--layer-mask` 和 `--layer-toast`。进度条颜色由业务数据对应的 tone 明确指定，组件顺序变化不影响颜色。

Select 保留字符串或数字值的类型。使用 `block` 让触发器和菜单占满所在列，长名称在按钮中省略，在菜单中完整换行。弹窗内的菜单按视口定位，随滚动和窗口尺寸变化更新位置。展开后用方向键、Home、End 移动，Enter 或空格确认，Esc 或点击外部取消。高度、菜单最小宽度及阴影使用 `--dropdown-height`、`--dropdown-width`、`--dropdown-shadow`。

优先传入 `options` 数组，每项包含 `{ value, label, disabled? }`，分组使用 `{ label, options, disabled? }`。使用 `#option="{ option, selected }"` 自定义内容。也可在默认插槽中声明 `SelectOption` 或 `SelectOptGroup`，复杂内容需指定纯文本 label，用于回显和搜索。两种来源择一，传入 options 时优先使用数组。搜索时 Home、End 用于编辑输入，方向键切换匹配项。加载、无选项、无匹配分别展示，数据请求错误由调用方单独反馈。

Dropdown 只派发操作。Enter、空格或方向键展开，方向键、Home、End 在可用项间移动，执行或 Esc 后焦点返回按钮。业务层保留权限校验、确认和提交中状态。复杂节点选择继续使用带搜索和分页的弹窗。

## 拓扑与数据真实性

- 互联网、路由器、BE 3600 Pro、有线局域网分别使用 InternetArt、RouterArt、MeshArt、WiredLanArt。图形内部使用实例唯一的 SVG 标识。
- NetworkNode 组合图形、名称和说明。NetworkLink 独立表达物理连接，断开时用虚线和“未连接”，停用流光。WAN 逻辑状态由互联网下方的文字单独表示，不能通过网口建链推断互联网可达。
- 预览模式展示 Mesh 组网拓扑示例。实机模式仅当有效 DHCP 租约明确匹配已知下游 Mesh 套装路由器型号特征（如小米 BE 3600 Pro 的 `MiWiFi-RN04` 标识）时才渲染对应双机套装图形；其他场景在确认有线网口建链时统一渲染通用的有线局域网图形，不可仅凭链路速率猜测对端硬件型号。
- 首页、代理管理和更多功能使用同一应用状态。单独打开的功能预览使用独立会话。

## 验证

统一在 POSIX（macOS 或 WSL2）环境执行根目录 `python3 build.py build`。连接实机试验时使用[设备试验指南](../guides/device-lab.md)中的设备参数。浏览器测试核对主题的实际计算值、组件交互、代理跨页面选择、模拟操作的请求范围和移动端布局。

切换 WAN 状态时，地球组件的 SVG 结构、边界、颜色、透明度和滤镜须保持一致。截图排除相邻连线后逐像素比较，对 8 位颜色通道允许最多 2 级的渲染舍入误差。测试截图位于 `output/playwright/`。
