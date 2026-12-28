# 构建与验收 MyOpenWRT 固件候选

适用于已核对分区布局的小米 R4A 千兆非 V2 版。基线为 OpenWrt 25.12.7，保留中文 LuCI、PPPoE 和默认 WAN 入站拒绝策略。候选文件须在独立安装评审通过后再进入闪存测试。

## 打包输入与远端构建

在工作区执行 `python3 build.py build` 和 `python3 build.py firmware-input`。输入压缩包位于 `dist/firmware/myopenwrt-0.1.0-rc.1-<6位标识>.tar.gz`（版本号统一读取自 `package.json`；当仓库已有 Git 提交时使用 `HEAD` 提交哈希前 6 位，尚未初始化提交时使用包内容 SHA-256 前 6 位）。包内只包含项目构建入口、离线构建所需源码、设备服务与已构建的管理页。

将压缩包解包到有 Docker 和 Compose 权限的远端 x86-64 Linux 构建机。远端制品目录的 `downloads/` 准备官方 ImageBuilder 压缩包和匹配版本的 `feeds-25.12.7/` 缓存，`output/` 用于接收结果。在远端 SSH 会话中从解包目录运行以下命令。

```sh
python3 build.py firmware-candidate --firmware-store /path/to/r4a-artifacts
```

ImageBuilder 容器断网运行，校验工具包、官方内核和软件包签名。成功后，`output/myopenwrt-0.1.0-rc.1-<6位标识>/` 包含刷机镜像 `myopenwrt-0.1.0-rc.1-<6位标识>.bin`、包清单、元数据、校验报告和 SHA-256 摘要（`<6位标识>` 优先取 Git `HEAD` 前 6 位，无 Git 提交时取刷机镜像 SHA-256 前 6 位）。报告核对最终 SquashFS 中的服务、文件权限、启动链接以及引导区、环境区和 factory 的分区保护。

### 启用指定节点带宽测速

如需支持节点吞吐量测试，在上述远端构建命令增加 `--core sing-box-slim`。输入包包含定制控制器源码和构建逻辑。远端 `downloads/proxy-cache/` 需要 `builder/singbox_builder.py` 固定版本的 Go、sing-box 源码、离线模块缓存、ucode-mod-uclient 和代理内核模块。构建时检查缓存摘要，最终验证 SquashFS 中的内核和能力标记。普通版固件仍支持浏览器测速。仅同步页面和 ucode 无法增加内核的测速能力。

## 运行中管理页的同步与验收

适用于已经在隔离的 R4A 内存系统中运行的 `/my-openwrt/`。确认电脑直连 LAN1，WAN 和 LAN2 空置，设备没有默认路由。使用本次内存启动已核验的 SSH 主机密钥文件。地址和密钥路径由执行环境提供，不在仓库保存凭据。

在 WSL2 的 Bash 中指定 `ROUTER_IP` 和 `KNOWN_HOSTS` 后执行。WSL2 使用 NAT 时 SSH 绑定 WSL 路由选择的源地址。以下命令使用工程配置的 Python 环境。

```bash
python3 build.py build && python3 build.py firmware-input
source_ip=$(ip -4 route get "${ROUTER_IP:?}" | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1);exit}}')
router=(--luci-origin "http://$ROUTER_IP" --snapshot-source "${source_ip:?}" --known-hosts "${KNOWN_HOSTS:?}")
python3 build.py firmware-audit "${router[@]}"
```

仅在构建与打包成功后进入核验。审计检查固件版页面的构建摘要、输入包的文件内容和权限标记、设备型号、内存启动、网口隔离及已部署文件的 SHA-256。它会直接读取 HTTP 页面并与 SSH 所见文件比对。首次启动脚本 `99-myopenwrt` 不属于运行文件。检测出差异时审计返回非零状态。

若唯一差异为 `www/my-openwrt/index.html`，执行以下命令。

```bash
python3 build.py firmware-sync-ui "${router[@]}" && python3 build.py firmware-audit "${router[@]}"
```

同步命令重复检查设备和版本。内容相同则跳过写入。页面先写入内存系统的临时文件，核对新旧摘要后原子替换。替换后回读失败时尝试恢复上一版，并再次核对 HTTP 响应。连接中断导致结果不明时先重新审计。若接口、权限或其他后端文件也有差异，命令拒绝只更新页面。核对变更并保存旧文件，在隔离设备上验证新模块的 ucode 编译和接口兼容性后再同步对应文件，最后重新审计。保留设备配置和采样数据。

使用新会话访问 `/my-openwrt/`，验证登录、采集、改动涉及的接口响应和实际操作。禁止在同步验收中提交真实拨号参数。界面截图中避免包含密钥、账号和订阅地址。内存系统重启会丢失本次更新。`device-lab` 提供独立只读页面，`firmware-lab` 在干净的内存系统安装并清理试验文件，两者均不用于更新正在运行的管理页。

## 设备管理与采样

- 管理页兼容路由器当前 LAN IPv4 地址的 HTTP 与 HTTPS。按候选首次启动的默认地址，可直接打开 `http://192.168.88.1/my-openwrt/`（或 `https://192.168.88.1/my-openwrt/`），与原生 LuCI 一致：未设密码时支持 `root` 空密码直接登录，设置 OpenWrt 管理密码后自动按密码鉴权。
- MyOpenWRT 通过 OpenWrt rpcd 校验会话和只读遥测权限。页面提供状态、系统详情、速率和日用量。固件版的「宽带管理」支持 PPPoE、DHCP 和静态 IPv4。高级网络设置沿用 LuCI。
- procd 在启动时运行采集器。实时状态和曲线每 4 秒写入 `/tmp/myopenwrt`，服务重启时重新采样。
- 日用量按路由器本地日期汇总，保留最近 32 个日历日，每日每个网口一条。正常采集时每约 15 分钟有变更才通过同目录原子替换保存到 `/etc/myopenwrt/daily.json`，正常停止也尝试保存。界面可查今天、近 3 天和近 7 天。
- 服务重新启动时读取最近一次成功保存的检查点。突然掉电可能丢失上次成功保存后的增量。时钟未达到可用日期时跳过日汇总累加。

## 初始网络与管理员操作

新装默认 LAN 为 `192.168.88.1/24`，动态地址池为 `192.168.88.100` 至 `192.168.88.200`。首次启动脚本仅在原始 LAN、WAN 协议和主机名仍符合出厂条件时应用。同步运行页面不会调用该脚本。管理页始终显示设备当前 LAN 地址。

- **系统管理** 使用原生 OpenWrt 账号。root 可在「账号与安全」首次设置或修改密码。新密码不可为空白，禁止控制字符、反斜杠和会被 LuCI 的 echo 命令解释为选项的值。建议使用独立的长密码。修改会影响 LuCI 和 SSH 密码登录，现有 MyOpenWRT 管理员会话需重新登录。默认 HTTP 缺少传输加密，只在可信的隔离有线环境或可信的 HTTPS 连接中输入凭据。内存系统重启后配置会丢失。
- **网络设置** 在单个 /24 LAN 且 DHCPv4 已启用时可调整地址池起止地址和租期（2 分钟至 7 天，输入 2m～10080m 或 1h～168h，导入备份时同样校验），添加、编辑或删除简单静态租约。可从「局域网设备」选择绑定，核对预填的 IP 和 MAC 后再提交。DHCP 租约与同一 LAN 接口的 ARP 邻居记录按 IP、MAC 合并，两者都不能单独证明设备当前在线。DHCP 配置写入前校验版本，应用后回读核对。复杂租约和 DHCP 开关通过 LuCI 操作。
- **局域网设备** 按设备名、IP 或 MAC 搜索，优先显示静态租约名称。仅当内核邻居表的 IP、MAC 同时匹配且状态为 REACHABLE 时标记「最近可达」。租约剩余时间为读取时的快照。可从设备记录创建或编辑普通绑定。BE 作为下游路由器时，BE 内网终端仍在 BE 后台管理。
- **DNS 与 IPv6** 「配置上游 DNS」调整 WAN 接口参数。「DNS 转发」管理本机 dnsmasq，支持跟随系统或指定一至两个不同的 IPv4 服务器。指定服务器时不读取自动生成的上游列表，切回自动后移除自定义服务器。缓存容量为 0～4096 条，0 表示禁用缓存。清空缓存通过 rc.init 重载 dnsmasq，同时重新载入主机记录。多实例、分域转发及自定义解析文件等配置请在 LuCI 管理。网络备份不包含 DNS 转发配置。
- **下游路由** 正式切换后由 BE 的 WAN 口通过 DHCP 接入 R4A。可使用 BE 的 WAN MAC 绑定 `192.168.88.2`，初始配置不预设绑定。BE 继续管理家庭网段及 Mesh。R4A 无线默认关闭。
- **设备地址** 在「网络设置 → 局域网」或「系统详情」核对 LAN 与 WAN 的当前 MAC 地址。「网络诊断」按物理端口显示系统报告的地址，LAN1 和 LAN2 可能相同。无线硬件按设备路径匹配，实际接入点的 BSSID 另外显示。未取到的地址不会从相邻地址推算。
- **无线设置** 在「网络设置 → 无线」分别管理单一 LAN 接入点的频段。先设置管理员密码，再填写无线名称和独立密码。原来未加密的接入点启用时使用 WPA2 个人版，已有 WPA3 配置保留原加密模式。无线配置写入后重新读取核对再确认，实际接入点启动需要时间，稍后刷新检查。多个接入点、中继、混合网络或无法匹配硬件的配置由 LuCI 管理。
- **服务管理** 在「系统管理 → 服务与存储」查看运行时间、内核、内存、存储及服务状态。服务列表按可用信息展示进程 ID 和开机启动状态。仅对后端允许的 dnsmasq 和 odhcpd 提供启动或重启，操作可能影响地址分配或 DNS 解析。SSH 和网页服务只读。
- **网络诊断** 从路由器发起单目标 Ping、DNS 查询或路由追踪，并显示网口、路由表和连接跟踪数量。隔离时可用 `127.0.0.1` 自检，「检测互联网」仅在点击后检查 IPv4 默认路由、openwrt.org 的 A 记录和该站点的 HTTPS 访问。前一步失败后跳过后续步骤，单个站点的检测结果不能代表所有互联网服务。进程、连接详情、启动项、无线高级配置和流量分载由对应的 LuCI 页面提供。

## LAN 地址切换、端口转发与网络备份

以下功能由固件版管理后台提供。要求当前账号有相应的网络、DHCP、防火墙和 UCI 应用权限。快速配置适用于单个私有 IPv4 /24 LAN 且已启用 DHCPv4 的设备。提交前核对配置版本，修改后回读核对。试用期间不要同时从 LuCI 提交配置。

### 切换管理地址

1. 在「网络设置 → 局域网 → 修改管理地址」输入新地址，或选用新装默认值。选择「预览切换」，核对目标网段、地址池、静态租约和转发目标。不能占用上游网段、地址池或已知主机的地址。普通租约和本后台管理的转发目标保留原地址末段。复杂租约和其他转发规则可能引用旧网段，需先单独处理。
2. 记录新旧管理地址后开始切换。DHCP 客户端需重新获取 IP。固定 IP 客户端需在新网段选择一个空闲地址。访问新地址的 `/my-openwrt/` 并重新登录，检查网络后点击「保留新地址」。
3. 从新地址确认的期限为 120 秒。手动恢复或超时后，切回原网段并从原地址重新登录。回滚依赖 rpcd 运行，不能覆盖中途断电、重启或服务异常。

### 管理端口转发

「网络设置 → 端口转发」仅管理本后台创建的单端口 IPv4 WAN 到 LAN 转发。协议可选 TCP、UDP 或两者。新增默认停用，支持导出与可视化批量导入 `myopenwrt-forwards-v1` JSON 配置或多行规则列表。检查外部端口冲突、目标地址及服务访问控制后再启用。其他防火墙配置在 LuCI 管理。下级路由器采用路由模式时，主路由转发目标应为下级路由器的 WAN 地址，再由下级路由器将流量转发给内网终端。如果运营商没有提供可从公网访问的地址，转发规则无法自行解决上游限制。

导入时可选择或拖入一个 JSON、TXT、CSV 文件，也可直接粘贴小米路由器的转发表。文件和文本上限为 80 KiB。编辑时可逐条修改目标地址，也能点选设备替换全部地址，再撤销本次替换。选中「内外端口相同」会使内部端口跟随外部端口，再次点选可恢复之前填写的值。手工改成不同的内部端口会退出同端口模式。

默认「合并更新」会替换外部端口相同、协议有重叠的现有规则。「覆盖现有」只保留导入列表。预览按外部端口和协议对照当前配置，协议改变会分别显示旧规则删除和新规则新增。点击「返回编辑」保留草稿，仅「确认应用」会提交更改。

### 导出与恢复

「系统管理 → 备份与恢复」导出版本为 `myopenwrt-network-v1` 的 JSON，保存在浏览器下载目录。仅包含 LAN 地址、DHCP 地址池与租期、普通静态租约和 MyOpenWRT 转发规则。文件包含 IP、MAC 和设备名称，不包含密码、WAN、订阅或代理配置。只导入可信文件。文件在浏览器校验结构后发送给同源管理员接口复核，预览不会应用新配置。恢复会替换范围内的设置，文件中缺少的普通租约和受管规则会删除。恢复涉及管理地址时同样需要从新地址确认。

完整系统归档由正式安装后的 LuCI 提供，可能包含敏感凭据。内存系统仅开放本后台的网络配置备份与恢复，重启不保留修改。

## 宽带管理与回滚

- 家庭网络使用前请设置 OpenWrt 管理密码。局域网默认可用 HTTP 管理，HTTPS 可选。HTTP 明文传输管理和宽带凭据，输入真实密码时建议使用可信的 HTTPS 连接。两种管理方式均支持 PPPoE 拨号。默认拥有全部权限的 root 可操作 WAN。自定义账号需要 `myopenwrt-monitor` 的读取权限以及 `myopenwrt-wan` 的读写权限。后者包含 UCI 的 network 权限，仅授予可信的网络管理员。单独的监控账号不能获取宽带配置或修改连接。
- 在「宽带管理」中选择 PPPoE、DHCP 或静态 IP。静态 IPv4 需要地址、前缀长度、同网段网关和 DNS，不能与 LAN 网段重叠。多个地址或独立掩码的现有复杂配置请用 LuCI 管理。更换拨号账号须重新输入密码，同一账号留空保留原密码。切换到 DHCP 或静态 IP 后保留原拨号凭据。密码由 OpenWrt 存在网络配置中，配置备份需妥善保护。管理接口不回传密码。
- 「保存并应用」会中断 WAN。通过 LAN 保持管理连接，在 90 秒内核对新连接的 IPv4、DNS 和下游上网情况。获得 IPv4 不代表互联网已可用。确认正常后在原登录会话中选择「保留配置」，也可立即「恢复原配置」。试用期间避免在 LuCI 同时改动网络配置。
- 超时回滚由 rpcd 执行，关闭浏览器不会取消计时。该保护依赖 rpcd 持续运行，不能保证断电、重启或服务异常后的恢复。手动连接、断开、重新拨号属于即时操作，不适用配置回滚。
- 实机拨号验收应在独立测试线路或隔离的 PPPoE 服务端上进行。保留原主路由拨号，分别验证成功认证、错误凭据、手动重拨、手动恢复、超时回滚和 DHCP 切换。下述 RAM 试验只验证 WAN 状态读取和越权拒绝，不会提交有效的拨号请求。

## 隔离验收

通过电脑扩展网口直连 LAN1，保持 WAN 和 LAN2 空置。使用[已核验的内存系统访问参数](device-lab.md)，执行：

```bash
python3 build.py build "${router[@]}" && python3 build.py firmware-lab "${router[@]}"
```

试验以实际固件路径在内存系统安装服务，验证 HTTPS、错误密码、权限不足、会话失效和退出。正常停止后读取检查点，重新启动服务并检查日用量延续。浏览器执行登录、刷新、历史用量和退出。测试账号和文件在结束后清理。

RAM 试验验证集成服务与应用重启恢复。最终镜像构建后的 SquashFS 检查、闪存启动、设备重启及断电恢复、可写层余量和 PPPoE 接管均须单独验收。

## 固件版代理管理

- 在「代理管理」中添加 HTTP 或 HTTPS 订阅，也可以导入本地 Clash / Mihomo 配置。远程订阅由路由器下载，要求路由器能够访问该地址。只有提供方返回 Subscription-Userinfo 时才显示相应流量和到期数据。建议在可信的管理网络操作，避免以明文 HTTP 传输私密配置。
- 下载时使用 Clash.Meta 客户端标识请求完整配置。部分服务将 YAML 标记为 `text/html`，此时按正文中的 `proxies` 或 `proxy-providers` 字段识别，再由管理页解析配置。登录页、验证页及仅包含 Base64 节点链接的响应不能直接导入。请使用服务方提供的 Clash / Mihomo 订阅地址，排查时不要公开完整链接。
- 导入时显示的规则数来自原始订阅。固件内置中国大陆目标 IP 规则集，更新或重新导入订阅后支持 `GEOIP,CN,DIRECT`，按原顺序匹配已知目标 IP。源地址匹配、其他国家代码及额外域名解析暂不支持。未更新的旧订阅继续使用原有策略。
- 规则数据取自 [SagerNet/sing-geoip 固定版本](https://github.com/SagerNet/sing-geoip/tree/c948ee42f8a031c96bda72b172dc97a9906083d5)，含 [MaxMind](https://www.maxmind.com/) 创建的 GeoLite2 数据。只打包 `geoip-cn.srs`，不在线更新。升级需更换数据文件、核对来源和授权、同步 `builder/archive.py` 的 SHA-256 并重新构建。对外发布前需核对数据时效和再分发条款。
- 可连续点击不同节点的测速按钮和不同订阅的更新按钮。操作按提交顺序执行，同一项完成前不能再次提交。等待期间订阅节点发生变化时，取消受影响的测速。
- 可以在节点列表中单独测速或全部测速。测速以 HTTPS 请求测量延迟，不测吞吐量。每次提交最多 8 个节点，路由器最多并发 4 个。优先复用当前代理。代理未运行时仅为本批节点创建临时测速配置，正常完成后退出。旧版保留的测速进程可用「释放内存」关闭。内核不支持的节点在新导入时标记。外部节点源和规则集不能直接转换成内联规则，导入后需核对分流结果。
- 设备将订阅索引和连接参数分别保存在 `/etc/myopenwrt/subscriptions.json` 和 `/etc/myopenwrt/profiles/`。两者都含敏感信息。成功写入新的私有配置后才替换索引，旧格式文件可继续读取。修改订阅后如需降级旧版程序，须先备份并准备重新导入。内存启动的设备断电会丢失所有修改。测速结果位于临时目录，不写入闪存。
- 「开启代理」会改变 LAN 的 IPv4 TCP、UDP 和 DNS 流量路径。受管策略路由使用表 100 和标记 0x1eb，已占用的路由表会阻止接管。局域网私有 IPv4 目标默认直连，端口 53 的 DNS 查询优先交给 sing-box。直连域名使用本机 DNS，其他查询由所选节点通过 TCP 转发至 8.8.8.8。IPv6 和加密 DNS 没有强制接管。
- procd 分别管理 sing-box 和分流检查进程。每 2 秒检查一次监听端口，端口消失时撤销受管规则，监听恢复后重新挂接。故障期间流量可能直接出网。该机制无法识别端口仍在监听但上游节点不可达的情况。正式切换前需在独立链路验证故障恢复、DNS、运营商线路及实际吞吐量。

## 容量与代理回环试验（保留双频 Wi-Fi 版与纯有线版对照）

以下命令独立于正式候选构建。准备完整工作区、已通过 `python3 build.py build "${router[@]}"` 验证的管理页、已有构建镜像和同版本的 ImageBuilder 离线缓存。`@router` 的定义见[设备试验指南](device-lab.md)。Linux 上通过 `--firmware-store` 传入制品目录。本项目获准使用的 WSL2 测试环境可在 Windows 从根目录调用同一入口，通过 Ubuntu 的 Docker 使用既有镜像和挂载目录。构建容器断网运行，退出时移除。

```bash
python3 build.py proxy-prepare --firmware-store /mnt/h/R4A-OpenWrt --core sing-box-slim
python3 build.py proxy-size --firmware-store /mnt/h/R4A-OpenWrt --core sing-box-slim
python3 build.py proxy-candidate --firmware-store /mnt/h/R4A-OpenWrt
python3 build.py proxy-lab "${router[@]}" --core sing-box-slim --reality-loopback
python3 build.py proxy-prepare --firmware-store /mnt/h/R4A-OpenWrt
python3 build.py proxy-size --firmware-store /mnt/h/R4A-OpenWrt
python3 build.py proxy-lab "${router[@]}" --core sing-box --reality-loopback
python3 build.py proxy-lab "${router[@]}" --core xray --reality-loopback
python3 build.py proxy-lab "${router[@]}" --core mihomo
```

1. `proxy-prepare` 下载固定版本和摘要的依赖。`sing-box-slim` 在断网容器内使用固定摘要的 Go 1.26.12、sing-box 1.13.21 源码与离线模块缓存静态编译 MIPSLE 程序（裁剪路由器无需使用的 `with_gvisor` 与 `with_quic`，保留 `with_utls` 与 `with_clash_api`）。OpenWrt 包由 ImageBuilder 使用签名索引解析。独立代理镜像采用 256 KiB 分块的 XZ SquashFS，构建后重新提取程序并逐字节比对。仅使用自己生成的本地镜像和校验清单。
2. `proxy-size` 中，`--core sing-box-slim` **完整保留 2.4G / 5G 双频无线驱动（`kmod-mt7603`、`kmod-mt76x2`）与 `wpad-basic-mbedtls`**，同时打包 PPPoE、中文 LuCI、firewall4、nft socket、TPROXY、`kmod-tun`、现有管理页与自编译 `sing-box`，报告写入 `images/sing-box-slim-wifi.txt`。其余有线对照项（`loop`、`sing-box`、`xray`）移除无线驱动并测试官方源二进制。所有变体均检查板型、分区、代理程序和 14,848 KiB 构建上限，输出仅含检查报告和包清单，不导出刷机镜像。镜像按 64 KiB 对齐，报告里的剩余构建空间与设备可写层容量需分别评估。
3. `proxy-lab` 要求隔离的 R4A 运行 OpenWrt 25.12.7 initramfs，内核为 6.12.122。逐次把指定镜像传到 tmpfs，通过 loop 只读挂载，临时进程仅监听回环接口。默认请求通过 Shadowsocks AES-256-GCM 到达本机 LuCI 首页。`--reality-loopback` 在 Shadowsocks 前增加本地 VLESS REALITY + Vision 客户端和服务端，使用本机 443 端口作为 TLS 握手目标，密钥每轮随机生成。测试要求连续 5 次取得 HTTP 200 和 LuCI 页面标识。退出时停止代理、卸载镜像和本次加载的模块，并移除测试目录。

报告位于 `dist/proxy-lab/`。查看 `images/*-wired.txt`、`images/*-wired.manifest` 和 `*-trial.json`。检查 `passed`、`cleaned`、成功次数、进程峰值常驻内存与系统可用内存最低采样值。未完成启动的内存值不能用于估算正常运行开销。SSH 意外断开时须复核测试端口、挂载和临时目录。

试验使用 5 个合成 VLESS 节点、1 个合成 Shadowsocks 节点及 650 个测试域名。相同策略的域名在 sing-box 和 Xray 中合并。真实订阅的进程规则、GeoIP 和策略组需要单独适配。试验不加载个人凭据，不接管 LAN 转发、DNS 或拨号。正式纳入固件前仍需验证订阅转换、并发转发、内存压力、异常恢复和实际带宽。
