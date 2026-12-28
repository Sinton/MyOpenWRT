import { resolver, dns_plan, flush_dns, domains, domain_plan, mark_neighbors, internet_status, probe_host } from './operations.uc';
import { configure, finish_trial, lan_trial, settings_view, valid_lease } from './configuration.uc';
import { discover_ports } from './ports.uc';
import { open, readfile, stat, popen, glob, realpath } from 'fs';

const OK = '200 OK';
const BAD = '400 Bad Request';
const DENIED = '403 Forbidden';
const BUSY = '409 Conflict';
const FAILED = '503 Service Unavailable';
const ADMIN = 'root';
const ROOT = '/tmp/myopenwrt';
const MAX_HOST = 254;
const MAC = /^([0-9a-f][02468ace]:)([0-9a-f]{2}:){4}[0-9a-f]{2}$/;
const HOST = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const SEEN = 24;
const POOL_FIELDS = [ 'start', 'limit', 'leasetime' ];
const COMMANDS = {
	ping: '/bin/ping -c 3 -W 2 -w 6 ',
	dns: '/usr/bin/nslookup ',
	trace: '/bin/traceroute -n -m 10 -q 1 -w 1 '
};

function complete(text, pattern) {
	return type(text) == 'string' && index(text, '\x00') < 0 && match(text, pattern)?.[0] === text;
}
const NET = '/sys/class/net/';
const PHY = '/sys/class/ieee80211/';
const IFNAME = /^[a-zA-Z0-9_.-]{1,15}$/;
const MAX_NEIGHBORS = 256;
function mac_file(path) {
	let value = lc(trim(readfile(path) ?? ''));
	if (!complete(value, MAC) || value == '00:00:00:00:00:00') { return null; }
	return uc(value);
}
function interface_mac(name) {
	if (!complete(name, IFNAME) || name == '.' || name == '..') { return null; }
	return mac_file(NET + name + '/address');
}
export function wired_macs(bus, sample_ports) {
	let lan = bus.call('network.interface.lan', 'status')?.device;
	let wan = bus.call('network.interface.wan', 'status')?.device;
	let port_macs = {};
	let entries = (type(sample_ports) == 'array' && length(sample_ports)) ? sample_ports : discover_ports(bus);
	for (let item in entries) {
		let key = item?.name;
		let ifname = item?.device ?? (type(key) == 'string' ? lc(key) : null);
		if (type(key) == 'string' && length(key)) {
			port_macs[key] = interface_mac(ifname);
		}
	}
	return { lan:interface_mac(lan), wan:interface_mac(wan), ports:port_macs };
}
export function matching_phy(path, devices) {
	if (type(path) != 'string' || !length(path)) { return null; }
	let matches = filter(devices, row => row.path && substr(row.path, -length(path)-1) == '/' + path);
	return length(matches) == 1 ? matches[0].mac : null;
}
function phy_addresses() {
	return map(glob(PHY + 'phy*') ?? [], dir => ({
		path:realpath(dir + '/device'), mac:mac_file(dir + '/macaddress')
	}));
}
export function neighbor_row(line, device) {
	let parts = split(trim(line), /[[:space:]]+/);
	if (length(parts) != 6 || parts[5] != device || !(int(parts[2], 16) & 2) ||
	    !complete(lc(parts[3]), MAC) || parts[3] == '00:00:00:00:00:00' || length(iptoarr(parts[0])) != 4) { return null; }
	return { ip:parts[0], mac:lc(parts[3]) };
}
function neighbors(device) {
	let file = open('/proc/net/arp', 'r');
	if (!file) { return null; }
	let result = [];
	let line;
	while ((line = file.read('line'))) {
		let entry = neighbor_row(line, device);
		if (entry) { push(result, entry); }
		if (length(result) >= MAX_NEIGHBORS) { break; }
	}
	file.close();
	return result;
}

function answer(status, data) {
	return { status, body: sprintf('%J', data) };
}
function fail(code, status) {
	return answer(status ?? FAILED, { error: code });
}
function rpc(bus, name, method, args) {
	let response = bus.call(name, method, args ?? {});
	if (bus.error() != null) { die('admin_rpc'); }
	return response;
}
function access(bus, token, scope, object, method) {
	return bus.call('session', 'access', { ubus_rpc_session: token, scope, object, function: method })?.access == true;
}
function revision() {
	let parts = [];
	for (let name in ['dhcp','network','wireless']) {
		let metadata = stat('/etc/config/' + name);
		push(parts, metadata ? sprintf('%d:%d:%d', metadata.inode, metadata.mtime, metadata.size) : 'missing');
	}
	return join('-', parts);
}
function first_setup() {
	let file = open('/etc/shadow', 'r');
	if (!file) { return null; }
	let row;
	while ((row = file.read('line'))) {
		if (index(row, 'root:') == 0) {
			file.close();
			return index(row, 'root::') == 0;
		}
	}
	file.close();
	return null;
}
function permission(bus, session, object, method) {
	return session.data?.username == ADMIN && access(bus, session.ubus_rpc_session, 'ubus', object, method);
}

function password(bus, session, data) {
	if (!permission(bus, session, 'luci', 'setPassword')) { return fail('forbidden', DENIED); }
	if (type(data.current) != 'string' || type(data.password) != 'string' ||
	    match(data.password, /^-[neE]+$/) ||
	    index(data.password, '\x00') >= 0 || match(data.password, /[[:cntrl:]\\]/) || !trim(data.password) || data.password == data.current ||
	    index(data.current, '\x00') >= 0) { return fail('invalid_password', BAD); }
	let proof = bus.call('session', 'login', { username: ADMIN, password: data.current, timeout: 5 });
	if (!proof?.ubus_rpc_session) { return fail('wrong_password', DENIED); }
	rpc(bus, 'session', 'destroy', { ubus_rpc_session: proof.ubus_rpc_session });
	if (!rpc(bus, 'luci', 'setPassword', { username: ADMIN, password: data.password })?.result) {
		return fail('password_failed');
	}
	rpc(bus, 'session', 'destroy', { ubus_rpc_session: session.ubus_rpc_session });
	return answer(OK, { ok: true });
}

function list(value) {
	if (type(value) == 'array') { return value; }
	return value ? [value] : [];
}
function hosts(cfg) {
	let rows = [];
	for (let key in cfg) {
		let host = cfg[key];
		if (host['.type'] != 'host') { continue; }
		let macs = list(host.mac);
		push(rows, { id: key, name: host.name ?? '', mac: join(' ', macs), ip: host.ip ?? '',
			simple: length(macs) == 1 && !!match(lc(macs[0]), MAC) && type(host.ip) == 'string' &&
				!length(filter(keys(host), k => substr(k, 0, 1) != '.' && index(['name','mac','ip'], k) < 0)) });
	}
	return rows;
}
function leases() {
	let file = open('/tmp/dhcp.leases', 'r');
	if (!file) { return stat('/tmp/dhcp.leases') ? null : []; }
	let row;
	let result = [];
	while ((row = file.read('line'))) {
		if (length(result) >= MAX_HOST) { file.close(); return null; }
		let parts = split(trim(row), /[[:space:]]+/);
		if (length(parts) < 4) { continue; }
		let expiry = int(parts[0]);
		push(result, { remaining:expiry == 0 ? null : max(0,expiry-time()), mac: parts[1], ip: parts[2], name: parts[3] == '*' ? '' : parts[3] });
	}
	file.close();
	return result;
}
const PSK = 'psk2';
const ENCRYPTION = ['none', PSK, 'sae', 'sae-mixed'];
const MAX_SSID_BYTES = 32;
function valid_key(key) {
	return complete(key, /^[ -~]{8,63}$/) && !!trim(key);
}
// 仅管理一个频段对应一个 LAN 接入点的配置，避免同时影响中继或访客网络。
export function radio_profile(cfg, id) {
	if (!complete(id, /^radio[0-9]+$/)) { return null; }
	let device = cfg?.[id];
	if (device?.['.type'] != 'wifi-device') { return null; }
	let ids = filter(keys(cfg), k => cfg[k]['.type'] == 'wifi-iface' && cfg[k].device == id);
	if (length(ids) != 1) { return null; }
	let ap = cfg[ids[0]];
	if (ap.mode != 'ap' || join(' ', list(ap.network)) != 'lan' || index(ENCRYPTION, ap.encryption) < 0) { return null; }
	return { section:ids[0], ssid:ap.ssid ?? '', encryption:ap.encryption,
		enabled:device.disabled != '1' && ap.disabled != '1',
		hasKey:ap.encryption != 'none' && valid_key(ap.key) };
}
export function wireless_change(cfg, data) {
	let profile = radio_profile(cfg, data.id);
	if (!profile || type(data.enabled) != 'bool') { return null; }
	let values = { disabled:data.enabled ? '0' : '1' };
	if (data.enabled) {
		if (type(data.ssid) != 'string' || !trim(data.ssid) || length(data.ssid) > MAX_SSID_BYTES ||
		    index(data.ssid, '\x00') >= 0 || match(data.ssid, /[[:cntrl:]]/) || type(data.password) != 'string') { return null; }
		if (length(data.password)) {
			if (!valid_key(data.password)) { return null; }
			values.key = data.password;
		} else if (!profile.hasKey) { return null; }
		values.encryption = profile.encryption == 'none' ? PSK : profile.encryption;
		values.ssid = data.ssid;
	}
	let changes = [{ method:'set', args:{ section:profile.section, values } }];
	if (data.enabled && cfg[data.id].disabled == '1') {
		push(changes, { method:'set', args:{ section:data.id, values:{ disabled:'0' } } });
	}
	return changes;
}

function radios(bus, cfg, writable) {
	let state = bus.call('network.wireless', 'status');
	if (state == null) { return null; }
	let rows = [];
	let devices = phy_addresses();
	let ids = keys(state);
	for (let id in cfg) {
		if (cfg[id]['.type'] == 'wifi-device' && index(ids,id) < 0) { push(ids,id); }
	}
	for (let key in ids) {
		let radio = state[key] ?? {};
		let config = cfg[key] ?? {};
		let aps = filter(radio.interfaces ?? [], item => item.config?.mode == 'ap' && !item.config?.disabled);
		let profile = radio_profile(cfg, key);
		let mac = matching_phy(radio.config?.path ?? config.path, devices);
		push(rows, { id:key, mac, band:radio.config?.band ?? config.band, channel:radio.config?.channel ?? config.channel,
			profile, writable:!!(writable && profile && mac),
			up:!!radio.up, accessPoints:map(aps, item => ({ ssid:item.config.ssid, encryption:item.config.encryption,
				bssid:interface_mac(item.ifname) })) });
	}
	return rows;
}

export function apply_changes(bus, sid, config, changes, verify) {
	let deltas = rpc(bus, 'uci', 'changes', sid)?.changes;
	if (type(deltas) != 'object' || length(keys(deltas))) { return fail('uci_busy', BUSY); }
	let applied = false;
	try {
		for (let change in changes) {
			rpc(bus, 'uci', change.method, { ...sid, config, ...change.args });
		}
		let staged = rpc(bus, 'uci', 'changes', sid)?.changes;
		if (!staged?.[config] || length(keys(staged)) != 1) { die('no_delta'); }
		rpc(bus, 'uci', 'apply', { ...sid, rollback:true, timeout:30 });
		applied = true;
		let updated = rpc(bus, 'uci', 'get', {config}).values;
		verify(updated);
		rpc(bus, 'uci', 'confirm', sid);
	} catch (e) {
		if (applied) { rpc(bus, 'uci', 'rollback', sid); }
		rpc(bus, 'uci', 'revert', { ...sid, config });
		return fail('apply_failed');
	}
	return answer(OK, { ok:true });
}

function can_wireless(bus, session) {
	let token = session.ubus_rpc_session;
	return permission(bus, session, 'uci', 'apply') && access(bus, token, 'uci', 'wireless', 'read') &&
		access(bus, token, 'uci', 'wireless', 'write') && !!stat('/usr/sbin/hostapd');
}
function apply_wireless(bus, session, data, directory) {
	if (!can_wireless(bus, session)) { return fail('forbidden', DENIED); }
	if (stat(directory + '/wan-trial.json')) { return fail('uci_busy', BUSY); }
	if (data.revision !== revision()) { return fail('stale_config', BUSY); }
	let cfg = rpc(bus, 'uci', 'get', {config:'wireless'}).values;
	let changes = wireless_change(cfg, data);
	if (!changes || !matching_phy(cfg[data.id].path, phy_addresses())) { return fail('invalid_wifi', BAD); }
	if (data.enabled && first_setup() !== false) { return fail('admin_password_required', DENIED); }
	return apply_changes(bus, {ubus_rpc_session:session.ubus_rpc_session}, 'wireless', changes, (updated) => {
		for (let change in changes) {
			for (let key in change.args.values) {
				if (updated?.[change.args.section]?.[key] !== change.args.values[key]) { die('wifi_mismatch'); }
			}
		}
	});
}
function lan_status(bus) {
	let lan = rpc(bus, 'network.interface.lan', 'status');
	let addresses = lan?.['ipv4-address'] ?? [];
	let primary = addresses[0];
	if (!primary) { die('lan_unavailable'); }
	return { device:lan.device, address: primary.address, prefix: primary.mask, single: length(addresses) == 1,
		ipv6: map(lan['ipv6-address'] ?? [], a => a.address + '/' + a.mask),
		delegated: map(lan['ipv6-prefix-assignment'] ?? [], a => a.address + '/' + a.mask) };
}
function settings_context(bus,lan) {
	let local = wired_macs(bus);
	let wan = bus.call('network.interface.wan','status');
	let routes = [...(wan?.['ipv4-address'] ?? [])];
	for (let route in wan?.route ?? []) {
		if (route.mask > 0) { push(routes,{address:route.target,mask:route.mask}); }
	}
	return {lan,routes,localMacs:[local.lan,local.wan,...values(local.ports),...map(phy_addresses(),row => row.mac)],
		active:[...(leases() ?? []),...(neighbors(lan.device) ?? [])]};
}
function dns_rights(bus,session) {
	let token = session.ubus_rpc_session;
	return permission(bus,session,'uci','apply') && permission(bus,session,'uci','confirm') &&
		access(bus,token,'uci','dhcp','read') && access(bus,token,'uci','dhcp','write');
}
function dns_view(bus,session,dhcp) {
	let profile = resolver(dhcp);
	if (!profile) { return null; }
	let running = bus.call('service','list',{name:'dnsmasq'})?.dnsmasq?.instances?.[profile.section]?.running;
	return {cache:profile.cache,servers:profile.servers,writable:dns_rights(bus,session),
		flush:!!running && permission(bus,session,'rc','init')};
}
function apply_dns(bus,session,data,directory) {
	if (!dns_rights(bus,session)) { return fail('forbidden',DENIED); }
	if (stat(directory + '/wan-trial.json')) { return fail('uci_busy',BUSY); }
	if (data.revision !== revision()) { return fail('stale_config',BUSY); }
	let dhcp_cfg = rpc(bus,'uci','get',{config:'dhcp'}).values;
	if (index(['domain_add','domain_edit','domain_remove'], data.action) >= 0) {
		let domain_changes = domain_plan(dhcp_cfg, data);
		if (!domain_changes) { return fail('invalid_domain', BAD); }
		if (!length(domain_changes)) { return fail('unchanged', BUSY); }
		let target_name = type(data.name) == 'string' ? lc(trim(data.name)) : '';
		let target_ip = type(data.ip) == 'string' ? trim(data.ip) : '';
		return apply_changes(bus, { ubus_rpc_session: session.ubus_rpc_session }, 'dhcp', domain_changes, (updated) => {
			if (data.action == 'domain_remove') {
				if (updated[data.id]) { die('domain_delete_failed'); }
			} else {
				let matched = filter(domains(updated), row =>
					lc(row.name) == target_name && row.ip == target_ip &&
					(data.action != 'domain_edit' || row.id == data.id)
				);
				if (!length(matched)) { die('domain_save_failed'); }
			}
		});
	}
	let current = resolver(dhcp_cfg);
	if (!current) { return fail('invalid_dns',BAD); }
	if (data.action === 'flush') {
		if (!permission(bus,session,'rc','init')) { return fail('forbidden',DENIED); }
		if (!flush_dns(bus,current.section)) { return fail('service_failed'); }
		return answer(OK,{ok:true});
	}
	if (data.action !== 'save') { return fail('invalid_dns',BAD); }
	let interfaces = rpc(bus,'network.interface','dump').interface;
	let local = [];
	for (let iface in interfaces) {
		for (let address in iface['ipv4-address'] ?? []) { push(local,address.address); }
	}
	if (!length(local)) { return fail('unavailable'); }
	let changes = dns_plan(current,data,local);
	if (!changes) { return fail('invalid_dns',BAD); }
	if (!length(changes)) { return fail('unchanged',BUSY); }
	if (data.revision !== revision()) { return fail('stale_config',BUSY); }
	return apply_changes(bus,{ubus_rpc_session:session.ubus_rpc_session},'dhcp',changes,(updated) => {
		let after = resolver(updated);
		if (!after || after.cache !== data.cache || sprintf('%J',after.servers) != sprintf('%J',data.servers)) {
			die('dns_mismatch');
		}
	});
}
function network(bus, session, directory) {
	let before = revision();
	let wifi = bus.call('uci', 'get', {config:'wireless'})?.values ?? {};
	let wireless_writable = can_wireless(bus, session);
	let lan = lan_status(bus);
	let dhcp = rpc(bus, 'uci', 'get', { config:'dhcp' }).values;
	let pool = dhcp.lan;
	if (!pool || pool.interface != 'lan') { return fail('unsupported_lan', BUSY); }
	let defaults = bus.call('uci', 'get', { config:'firewall', type:'defaults' })?.values;
	let firewall = defaults ? defaults[keys(defaults)[0]] : null;
	let wan = bus.call('network.interface.wan', 'status');
	let v6 = bus.call('network.interface.wan6', 'status');
	let version = revision();
	if (version != before) { return fail('stale_config', BUSY); }
	let writable = lan.single && lan.prefix == 24 && permission(bus, session, 'uci', 'apply') &&
		access(bus, session.ubus_rpc_session, 'uci', 'dhcp', 'write') && pool.ignore != '1' && pool.dhcpv4 != 'disabled';
	return answer(OK, {
		lan, writable, revision: version, settings:settings_view(bus,session,settings_context(bus,lan),directory), pool: { start: pool.start, limit: pool.limit, leasetime: pool.leasetime,
			enabled: pool.ignore != '1' && pool.dhcpv4 != 'disabled', v6: pool.dhcpv6 ?? 'disabled', ra: pool.ra ?? 'disabled' },
		hosts: hosts(dhcp), domains: domains(dhcp), domainsWritable: dns_rights(bus,session), leases: leases(), neighbors:mark_neighbors(lan.device,neighbors(lan.device)), resolver:dns_view(bus,session,dhcp), macs:wired_macs(bus), radios: radios(bus, wifi, wireless_writable),
		adminPasswordSet:first_setup() === false,
		dns: [...(wan?.['dns-server'] ?? []), ...(v6?.['dns-server'] ?? [])],
		offload: firewall ? { software: firewall.flow_offloading == '1', hardware: firewall.flow_offloading_hw == '1' } : null
	});
}

function host_octet(address, lan) {
	if (type(address) != 'string') { return null; }
	let parts = split(address, '.');
	let prefix = join('.', slice(split(lan.address, '.'), 0, 3));
	if (length(parts) != 4 || join('.', slice(parts, 0, 3)) != prefix ||
	    !complete(parts[3], /^[1-9][0-9]{0,2}$/) || int(parts[3]) > MAX_HOST) { return null; }
	return int(parts[3]);
}
export function dhcp_change(data, lan, cfg, active) {
	if (!lan.single || lan.prefix != 24 || cfg.lan?.interface != 'lan' || cfg.lan.ignore == '1' ||
	    cfg.lan.dhcpv4 == 'disabled') { return null; }
	if (data.action == 'pool') {
		for (let key in POOL_FIELDS) {
			if (type(data[key]) != 'string' || match(data[key], /[^0-9mh]/)) { return null; }
		}
		if (!complete(data.start, /^[1-9][0-9]{0,2}$/) || !complete(data.limit, /^[1-9][0-9]{0,2}$/) ||
		    !valid_lease(data.leasetime)) { return null; }
		let start = int(data.start);
		let end = start + int(data.limit) - 1;
		let gateway = host_octet(lan.address, lan);
		if (end > MAX_HOST || (start <= gateway && gateway <= end)) { return null; }
		return { method:'set', args:{ section:'lan', values:{
			start:data.start, limit:data.limit, leasetime:data.leasetime } } };
	}
	let entries = hosts(cfg);
	if (data.action == 'remove') {
		for (let entry in entries) {
			if (entry.id === data.id && entry.simple && host_octet(entry.ip, lan)) {
				return { method:'delete', args:{ section:entry.id } };
			}
		}
		return null;
	}
	let edit = data.action == 'edit';
	let current = filter(entries, row => row.id === data.id && row.simple && host_octet(row.ip, lan))?.[0];
	if ((edit && !current) || (!edit && data.action != 'add') || !host_octet(data.ip, lan) || data.ip == lan.address ||
	    type(data.mac) != 'string' || length(data.mac) != 17 || !complete(data.mac, MAC) || data.mac == '00:00:00:00:00:00' ||
	    type(data.name) != 'string' || (data.name && (match(data.name, /[^a-zA-Z0-9-]/) || !complete(data.name, HOST))) || active == null) { return null; }
	for (let entry in entries) {
		if (edit && entry.id === data.id) { continue; }
		if (entry.ip == data.ip || index(split(lc(entry.mac), ' '), data.mac) >= 0 ||
		    (data.name && lc(data.name) == lc(entry.name))) { return null; }
	}
	for (let lease in active) {
		if (lease.ip == data.ip && lc(lease.mac) != data.mac) { return null; }
	}
	let values = { mac:[data.mac], ip:data.ip };
	if (data.name) { values.name = data.name; }
	if (edit) {
		return { method:'set', args:{ section:current.id, values }, clearName:!!current.name && !data.name };
	}
	return { method:'add', args:{ type:'host', values } };
}

function apply_dhcp(bus, session, data, directory) {
	let sid = { ubus_rpc_session:session.ubus_rpc_session };
	if (!permission(bus, session, 'uci', 'apply') || !access(bus, sid.ubus_rpc_session, 'uci', 'dhcp', 'write')) {
		return fail('forbidden', DENIED);
	}
	if (stat(directory + '/wan-trial.json')) { return fail('uci_busy', BUSY); }
	if (data.revision !== revision()) { return fail('stale_config', BUSY); }
	let config = { config:'dhcp' };
	let cfg = rpc(bus, 'uci', 'get', config).values;
	let lan = lan_status(bus);
	let active = leases();
	let peers = neighbors(lan.device);
	if (data.action == 'add' || data.action == 'edit') {
		let local = wired_macs(bus);
		let reserved = [local.lan, local.wan, ...values(local.ports), ...map(phy_addresses(), row => row.mac)];
		if (type(data.mac) != 'string' || index(reserved, uc(data.mac)) >= 0) { return fail('invalid_dhcp', BAD); }
	}
	let change = dhcp_change(data, lan, cfg, active == null ? null : [...active, ...(peers ?? [])]);
	if (!change) { return fail('invalid_dhcp', BAD); }
	let changes = [change];
	if (change.clearName) {
		push(changes, { method:'delete', args:{ section:change.args.section, option:'name' } });
	}
	return apply_changes(bus, sid, 'dhcp', changes, (updated) => {
		if (data.action == 'pool') {
			for (let key in POOL_FIELDS) {
				if (updated.lan[key] !== data[key]) { die('pool_mismatch'); }
			}
		} else if (data.action == 'remove') {
			if (updated[data.id]) { die('delete_failed'); }
		} else if (!length(filter(hosts(updated), row => row.ip == data.ip && lc(row.mac) == data.mac && row.name == data.name && (data.action != 'edit' || row.id == data.id)))) {
			die('reservation_failed');
		}
	});
}

const SERVICE_NAMES = ['dnsmasq','odhcpd'];
function service_action(bus, session, data, directory) {
	if (!permission(bus, session, 'rc', 'init')) { return fail('forbidden', DENIED); }
	if (stat(directory + '/wan-trial.json')) { return fail('uci_busy', BUSY); }
	if (type(data.name) != 'string' || index(SERVICE_NAMES, data.name) < 0 ||
	    (data.action !== 'start' && data.action !== 'restart')) { return fail('invalid_service', BAD); }
	// rc.init succeeds with an empty response. Check the ubus status before any other call.
	let result = bus.call('rc', 'init', {name:data.name, action:data.action});
	if (bus.error() != null || (result != null && result !== 0)) { return fail('service_failed'); }
	return answer(OK, {ok:true});
}
function system_status(bus, session) {
	let mounts = bus.call('luci', 'getMountPoints')?.result;
	let board = rpc(bus, 'system', 'board');
	let info = bus.call('system','info');
	let services = bus.call('service', 'list');
	let service_rows = [];
	let manage = permission(bus, session, 'rc', 'init');
	let scripts = manage ? bus.call('rc', 'list', {skip_running_check:true}) : null;
	if (services) {
		for (let key in ['dnsmasq','odhcpd','firewall','uhttpd','dropbear','myopenwrt','network','rpcd','sysntpd','cron','log']) {
			let instances = services[key]?.instances;
			let writable = !!scripts?.[key] && index(SERVICE_NAMES,key) >= 0;
			if (!writable && (!instances || !length(keys(instances)))) { continue; }
			let running = !!length(filter(keys(instances ?? {}), k => instances[k].running));
			let pids = map(filter(keys(instances ?? {}),k => instances[k].running && instances[k].pid),k => instances[k].pid);
			push(service_rows, { name:key, writable, running, pids, enabled:scripts?.[key]?.enabled });
		}
	}
	return answer(OK, { username:session.data.username, macs:wired_macs(bus), setup:first_setup(), rootfs:board.rootfs_type,
		writable:permission(bus, session, 'luci', 'setPassword'), hostname:board.hostname,
		runtime:{uptime:info?.uptime,kernel:board.kernel,release:board.release?.description,
			platform:board.release?.target,available:info?.memory?.available,total:info?.memory?.total},
		mounts:mounts ? filter(mounts, m => index(['/','/tmp','/overlay'], m.mount) >= 0) : null,
		services:services ? service_rows : null });
}
function capture(command, limit) {
	let fd = popen(command + ' 2>&1', 'r');
	if (!fd) { die('command_unavailable'); }
	let text = fd.read(limit) ?? '';
	let status = fd.close();
	return { text:trim(text), success:status == 0 };
}
export function valid_target(target) {
	if (type(target) != 'string' || length(target) > 253 || !length(target) || match(target, /[^A-Za-z0-9.-]/) || index(target, '\x00') >= 0) { return false; }
	for (let label in split(target, '.')) {
		if (!complete(label, HOST)) { return false; }
	}
	return true;
}
function diagnostics(data) {
	if (data.tool === 'internet' && probe_host()) {
		let checks = internet_status(capture('/sbin/ip -4 route show',8192),capture);
		return answer(OK,{ok:true,checks,success:checks.https === true});
	}
	if (type(data.tool) != 'string' || index(keys(COMMANDS), data.tool) < 0 || !valid_target(data.target)) {
		return fail('invalid_target', BAD);
	}
	return answer(OK, { ok:true, ...capture(COMMANDS[data.tool] + data.target, 8192) });
}
function routes() {
	let ipv4 = capture('/sbin/ip -4 route show', 8192);
	let ipv6 = capture('/sbin/ip -6 route show', 8192);
	return answer(OK, { ipv4, ipv6, probeHost:probe_host(), connections:trim(readfile('/proc/sys/net/netfilter/nf_conntrack_count') ?? ''),
		maximum:trim(readfile('/proc/sys/net/netfilter/nf_conntrack_max') ?? '') });
}
function dispatch(bus, session, route, data, directory) {
	if (route == '/admin/settings') {
		return answer(OK,settings_view(bus,session,settings_context(bus,lan_status(bus)),directory));
	}
	if (route == '/admin/system') { return system_status(bus, session); }
	if (route == '/admin/network') { return network(bus, session, directory); }
	if (route == '/admin/routes') { return routes(); }
	if (type(data?.requestId) != 'string' || !complete(data.requestId, /^[0-9a-f]{32}$/)) { return fail('bad_request', BAD); }
	let sid = { ubus_rpc_session:session.ubus_rpc_session };
	let seen = rpc(bus, 'session', 'get', { ...sid, keys:['adminRequests'] })?.values?.adminRequests ?? [];
	if (index(seen, data.requestId) >= 0) { return fail('duplicate_request', BUSY); }
	push(seen, data.requestId);
	rpc(bus, 'session', 'set', { ...sid, values:{ adminRequests:slice(seen, -SEEN) } });
	if (route == '/admin/trial') {
		return finish_trial(bus,session,data,directory,clock(true)[0],getenv('SERVER_ADDR'));
	}
	if (lan_trial(directory,clock(true)[0])) { return fail('uci_busy', BUSY); }
	if (route == '/admin/apply' || route == '/admin/preview') {
		return configure(bus,session,settings_context(bus,lan_status(bus)),data,directory,route == '/admin/preview');
	}
	if (route == '/admin/password') {
		if (stat(directory + '/wan-trial.json')) { return fail('uci_busy', BUSY); }
		return password(bus, session, data);
	}
	if (route == '/admin/wireless') { return apply_wireless(bus, session, data, directory); }
	if (route == '/admin/service') { return service_action(bus, session, data, directory); }
	if (route == '/admin/dns') { return apply_dns(bus,session,data,directory); }
	if (route == '/admin/dhcp') { return apply_dhcp(bus, session, data, directory); }
	if (route == '/admin/diagnose') { return diagnostics(data); }
	return fail('forbidden', DENIED);
}
export function handle_admin(bus, session, route, data, directory) {
	if (session.data?.username !== ADMIN) { return fail('forbidden', DENIED); }
	let root = directory ?? ROOT;
	let lock;
	let response;
	try {
		if (data) {
			lock = open(root + '/admin.lock', 'a', 0x180);
			if (!lock || !lock.lock('xn')) { return fail('busy', BUSY); }
		}
		response = dispatch(bus, session, route, data, root);
	} catch (e) {
		response = fail('unavailable');
	}
	if (lock) { lock.close(); }
	return response;
}
