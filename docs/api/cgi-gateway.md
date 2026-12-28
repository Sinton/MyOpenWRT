# 路由器 CGI 网关接口与存储契约

MyOpenWRT 实机管理后台通过 OpenWrt `uhttpd` 托管单一 CGI 入口 `/www/cgi-bin/my-openwrt`（源码位于 `openwrt/ucode/gateway.uc`），由路由器原生 `ucode` 引擎解释执行并与 `ubus` / `rpcd` / `uci` 通信。前端对应接口封装与 TypeScript 声明集中于 `apps/console/api/` 与 `apps/console/types/contracts.d.ts`。

---

## 一、安全基线与通用请求契约

所有发往 `/cgi-bin/my-openwrt/<route>` 的请求均须满足以下安全约束，任一校验不通过即直接拒绝：

1. **专用媒体类型头**：
   - 请求必须携带 `Accept: application/vnd.myopenwrt.telemetry+json`；缺少或不匹配的请求统一返回 `403 Forbidden`，阻断跨站表单提交与普通网页资源探测。
2. **局域网同源与同子网边界**：
   - 网关通过 `ubus` 读取路由器当前 `network.interface.lan` 的活动 IPv4 地址与子网掩码，仅允许来自同一 LAN 子网客户端的请求，且 `Host` 必须等于路由器当前 LAN IPv4 地址。
   - 所有 `POST` 请求强制校验 `Origin` 头与当前协议及 `Host` 完全一致。
3. **会话鉴权（OpenWrt `rpcd` 联动）**：
   - 除 `POST /login` 外，其余接口均校验 `Cookie: myopenwrt_session=<32位十六进制令牌>`（属性：`HttpOnly; SameSite=Strict; Path=/cgi-bin/my-openwrt`，HTTPS 下自动附加 `Secure`，默认会话超时 `900` 秒）。
   - 登录成功后网关记录 `/etc/shadow` 元数据快照（`passwordRevision`）；管理员修改 OpenWrt 密码后，旧会话立即失效并返回 `401 Unauthorized`。
   - 权限通过 `usr/share/rpcd/acl.d/myopenwrt.json` 细粒度控制：只读访问校验 `myopenwrt.telemetry:read`，代理与订阅写操作校验 `myopenwrt.proxy:write`，系统与网络管理校验 `root` 管理员身份及对应 UCI ACL。
4. **写操作幂等与互斥锁**：
   - 管理写接口与代理写接口支持携带 `Idempotency-Key: <32位十六进制ID>` 请求头，且必须与 JSON 请求体中的 `requestId` 一致；重复提交的 `requestId` 返回 `409 Conflict`（`{"error":"duplicate_request"}`）。
   - 代理与订阅变更通过 `/tmp/myopenwrt/proxy.lock` 非阻塞排他文件锁串行化，并发冲突时返回 `409 Conflict`（`{"error":"busy"}`）。

---

## 二、接口路由清单

### 1. 会话认证

| 方法 | 路径（相对于 `/cgi-bin/my-openwrt`） | 权限 | 说明 |
| --- | --- | --- | --- |
| `POST` | `/login` | 局域网匿名 | 提交 `{ username, password }` 调用 `rpcd` `session.login`（支持 OpenWrt 出厂未设密码时的空密码 `root` 登录），下发 `myopenwrt_session` Cookie 并返回 `{ admin: boolean }` |
| `GET` | `/session` | 已登录 | 校验当前会话有效性，返回 `{ admin: boolean }` |
| `POST` | `/logout` | 已登录 | 销毁 `rpcd` 会话并清除客户端 Cookie |

### 2. 实时遥测与日志（只读）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/status` | `telemetry:read` | 返回最新 4 秒采样快照（`StatusSample`：系统看板、CPU/内存/负载、物理网口速率与累计字节、链路事件、代理运行状态；管理员额外返回有线 MAC 与 LAN 试用倒计时）。采样超过 16 秒未更新时返回 `503` |
| `GET` | `/usage` | `telemetry:read` | 返回按路由器本地日期汇总的近 32 天各网口上下行字节统计（`TrafficUsagePayload`） |
| `GET` | `/logs` | `telemetry:read` | 支持查询参数 `source=syslog\|kernel` 与 `lines=1..300`（默认 `250`），分别读取 `ubus log.read` 与 `/bin/dmesg`，服务端输出前自动脱敏 `token`、`password`、`secret`、`api_key` 等敏感键值对 |

### 3. 宽带接入管理与超时回滚

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/wan/status` | `telemetry:read` | 读取 WAN 接口协议、连接状态、IPv4 地址、网关、DNS 与连接时长 |
| `GET` | `/wan/config` | WAN 管理权限 | 读取当前 WAN 配置（PPPoE / DHCP / 静态 IPv4，**不回传已保存的宽带密码明文**） |
| `POST` | `/wan/config` | WAN 管理权限 | 提交新 WAN 配置并启动 90 秒试用回滚计时器 |
| `POST` | `/wan/confirm` | WAN 管理权限 | 确认保留试用中的 WAN 配置并取消自动回滚 |
| `POST` | `/wan/rollback` | WAN 管理权限 | 立即手动恢复试用前的原 WAN 配置 |
| `POST` | `/wan/connect` / `/wan/disconnect` / `/wan/reconnect` | WAN 管理权限 | 即时触发 WAN 接口连接、断开或重新拨号 |

### 4. 网络、无线、系统管理与连通性诊断

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/admin/network` | 管理员 | 读取 LAN 地址、DHCP 地址池、静态租约、活动 DHCP 租约、ARP 邻居表、无线射频状态及 `dnsmasq` 转发配置 |
| `GET` | `/admin/settings` | 管理员 | 读取受管网络快照（`myopenwrt-network-v1`：LAN、DHCP 池、普通静态租约、受管端口转发规则及配置修订号 `revision`） |
| `GET` | `/admin/system` | 管理员 | 读取设备存储余量、根文件系统类型、管理密码设置状态与受管系统服务（`dnsmasq`、`odhcpd` 等）运行状态 |
| `GET` | `/admin/routes` | 管理员 | 读取连接跟踪计数（`conntrack`）、IPv4/IPv6 内核路由表与连通性探测基准域名 |
| `POST` | `/admin/preview` | 管理员 | 校验并预览 LAN 切换、端口转发导入或网络备份恢复的变更差异，不写入生效配置 |
| `POST` | `/admin/apply` | 管理员 | 校验 `revision` 后应用受管网络变更（若变更 LAN 管理 IP，则启动 120 秒新地址确认回滚保护） |
| `POST` | `/admin/trial` | 管理员 | 在新管理地址确认保留（`confirm`）或主动回滚（`rollback`）LAN 地址变更 |
| `POST` | `/admin/dhcp` | 管理员 | 保存 DHCP 地址池或增删改单条静态租约 |
| `POST` | `/admin/dns` | 管理员 | 保存 `dnsmasq` 上游 DNS 服务器与缓存容量，或触发清空 DNS 缓存 |
| `POST` | `/admin/wireless` | 管理员 | 更新 2.4G / 5G 无线启用状态、SSID 与密钥（启用无线前须先设置路由器管理密码） |
| `POST` | `/admin/service` | 管理员 | 对白名单系统服务执行受控启动或重启 |
| `POST` | `/admin/password` | 管理员 | 设置或更新 OpenWrt `root` 管理密码，成功后立即注销当前会话要求重新登录 |
| `POST` | `/admin/diagnose` | 管理员 | 在路由器侧执行单目标 `ping`、DNS 查询、路由追踪或三步互联网连通性自检 |

### 5. 代理订阅、透明代理与节点测速

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/subscriptions` | `telemetry:read` | 读取订阅索引、脱敏后的节点/策略组/分流规则摘要与当前代理运行态（具备 `proxy:write` 权限时才返回订阅源 URL 字典 `addresses`） |
| `POST` | `/subscriptions` | `proxy:write` | 乐观锁（`revision`）保存订阅库与前端编译生成的 `sing-box` 出站配置包（请求体上限 `8 MiB`） |
| `POST` | `/subscriptions/fetch` | `proxy:write` | 由路由器端以 `Clash.Meta` 标识拉取远程 HTTP/HTTPS 订阅原始内容与 `Subscription-Userinfo` 流量配额头 |
| `GET` | `/proxy` | `telemetry:read` | 读取 `sing-box` 运行态、`nftables` TPROXY 挂载状态、节点测速能力标记（`nodeSpeed`）及节点延迟字典 |
| `POST` | `/proxy` | `proxy:write` | 执行代理控制动作：`start`（启动代理并挂载 TPROXY）、`stop`（停止并清理规则）、`select`（热切换节点）、`delay`（分批测量节点延迟）、`release`（释放临时测速进程）、`speed`（调用定制 `sing-box-slim` 回环 `/myopenwrt-speed` 执行指定节点带宽测速的 `start` / `poll` / `cancel`） |

> [!NOTE]
> `device-lab` 隔离内存实验模式下，独立 `uhttpd` 将同一 `gateway.uc` 挂载为 `/cgi-bin/telemetry`，此时仅开放只读 `GET /status`、`GET /usage` 与 `GET /logs`，不暴露任何管理写接口。

---

## 三、路由器端文件系统存储布局

为减少 16 MiB NOR Flash（`jffs2` 可写层 `/overlay`）擦写损耗并保护敏感凭据，路由器端运行态与持久化数据严格分离：

| 路径 | 所在介质 | 权限建议 | 用途说明 |
| --- | --- | --- | --- |
| `/tmp/myopenwrt/status.json` | 内存 `tmpfs` | `0644` | `collector.uc` 每 4 秒原子更新的实时状态与短期速率历史曲线，掉电清空 |
| `/tmp/myopenwrt/usage.json` | 内存 `tmpfs` | `0644` | 内存态日流量累计快照 |
| `/tmp/myopenwrt/proxy.lock` | 内存 `tmpfs` | `0600` | 代理与订阅写操作互斥锁及临时运行期状态文件 |
| `/etc/myopenwrt/daily.json` | 闪存 `/overlay` | `0644` | 近 32 个日历日的网口日流量持久化检查点（每约 15 分钟仅在有增量变化时同目录原子替换写入，服务正常停止时同步刷盘） |
| `/etc/myopenwrt/subscriptions.json` | 闪存 `/overlay` | `0600` | 订阅库元数据、远程订阅地址与当前选中配置索引 |
| `/etc/myopenwrt/profiles/<id>.json` | 闪存 `/overlay` | `0600` | 各订阅编译后的 `sing-box` 节点连接凭据与分流规则，含私密连接参数 |
| `/usr/share/myopenwrt/geoip-cn.srs` | 只读 SquashFS | `0644` | 随固件打包的中国大陆 IP 规则集（用于离线支持 `GEOIP,CN,DIRECT` 分流） |
