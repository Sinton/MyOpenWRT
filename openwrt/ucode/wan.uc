import { open, readfile, stat, unlink } from 'fs';
import { lan_trial } from './configuration.uc';
import { save_json } from './history.uc';

const TIMEOUT = 90;
const ROLLBACK_GRACE = 2;
const PPP = 'pppoe';
const DHCP = 'dhcp';
const STATIC = 'static';
const IPV4_BITS = 32;

function address_number(ip) {
	if (type(ip) != 'string' || match(ip, /[[:cntrl:]]/) || index(ip, '\x00') >= 0 || !match(ip, /^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$/)) { return null; }
	let octets = iptoarr(ip);
	if (length(octets) != 4 || !octets[0] || octets[0] == 127 || octets[0] >= 224) { return null; }
	let value = 0;
	for (let part in octets) { value = value * 256 + part; }
	return value;
}

function valid_text(value, limit) {
	return type(value) == 'string' && length(value) <= limit && index(value, '\x00') < 0 && !match(value, /[[:cntrl:]]/);
}

function static_address(data) {
	let ip = address_number(data.address);
	let gw = address_number(data.gateway);
	if (ip == null || gw == null || ip == gw || !valid_text(data.prefix, 2) ||
	    !match(data.prefix, /^([1-9]|[12][0-9]|30)$/)) { return false; }
	let size = 1 << (IPV4_BITS - int(data.prefix));
	if (ip - ip % size != gw - gw % size) { return false; }
	for (let host in [ip, gw]) {
		if (host % size == 0 || host % size == size - 1) { return false; }
	}
	return true;
}

const WAN = 'network.interface.wan';
const NETWORK = { config: 'network' };
const SECTION = { ...NETWORK, section: 'wan' };
const REQUEST_ID = /^[0-9a-f]{32}$/;
const MAX_DNS = 4;
const BUSY = '409 Conflict';
const UNAVAILABLE = '503 Service Unavailable';
const INVALID = '400 Bad Request';
const ROOT = '/tmp/myopenwrt';
const MAX_SEEN = 24;

function result(status, data) {
	return { status, body: sprintf('%J', data) };
}

function fail(code, status) {
	return result(status ?? UNAVAILABLE, { error: code });
}

// ubus 的无响应体方法成功时也返回 null，须立即读取错误状态。
function invoke(bus, object, method, args) {
	let value = bus.call(object, method, args ?? {});
	if (bus.error() != null) { die('wan_rpc_failed'); }
	return value;
}

function overlaps_lan(bus, data) {
	let lan = invoke(bus, 'network.interface.lan', 'status');
	if (!length(lan?.['ipv4-address'])) { return true; }
	for (let entry in lan['ipv4-address']) {
		let shift = IPV4_BITS - min(int(data.prefix), entry.mask);
		if ((address_number(data.address) >> shift) == (address_number(entry.address) >> shift)) { return true; }
	}
	return false;
}

function supported(cfg) {
	return cfg?.['.type'] == 'interface' && (cfg.proto == DHCP || cfg.proto == PPP || cfg.proto == STATIC);
}

function as_list(value) {
	if (type(value) == 'array') { return value; }
	return value ? split(value, ' ') : [];
}

function protocol_name(proto) {
	return proto == PPP ? 'PPPoE' : uc(proto);
}

function connection_ready(runtime, pending, now) {
	if (!runtime.up || runtime.connecting || !length(runtime.ipv4) ||
	    runtime.protocol != protocol_name(pending.proto)) { return false; }
	// 凭据变更时，排除 netifd 尚未断开的上一条拨号连接。
	if (pending.proto == STATIC && (index(runtime.ipv4, pending.address) < 0 ||
	    runtime.gateway != pending.gateway)) { return false; }
	return !pending.redial || runtime.uptime <= now - pending.started;
}

function public_config(cfg) {
	let addresses = as_list(cfg.ipaddr);
	let ip = split(addresses[0] ?? '', '/');
	return {
		address: ip[0], prefix: ip[1] ?? '', gateway: cfg.gateway ?? '',
		protocol: protocol_name(cfg.proto), username: cfg.username ?? '', hasPassword: !!length(cfg.password ?? ''),
		mtu: cfg.mtu ?? '', service: cfg.service ?? '', ipv6: cfg.ipv6 != '0',
		reconnect: cfg.persist != '0', dns: join(' ', as_list(cfg.dns)),
		peerDns: cfg.peerdns != '0', keepalive: cfg.keepalive ?? ''
	};
}

export function wan_changes(cfg, data) {
	if (!supported(cfg) || type(data) != 'object') { return null; }
	let proto = null;
	if (data.protocol === 'PPPoE') { proto = PPP; }
	if (data.protocol === 'DHCP') { proto = DHCP; }
	if (data.protocol === 'STATIC') { proto = STATIC; }
	if (!proto || !valid_text(data.mtu, 4) || !valid_text(data.dns, 256) ||
	    type(data.peerDns) != 'bool') { return null; }
	let values = { proto };
	let remove = [];
	let original = public_config(cfg);
	if (cfg.proto == STATIC && (length(as_list(cfg.ipaddr)) != 1 || cfg.netmask != null)) { return null; }
	if (proto == STATIC) {
		if (!static_address(data) || data.peerDns) { return null; }
		let cidr = data.address + '/' + data.prefix;
		if (as_list(cfg.ipaddr)[0] != cidr) { values.ipaddr = [cidr]; }
		if (data.gateway != cfg.gateway) { values.gateway = data.gateway; }
	} else if (cfg.proto == STATIC) {
		for (let key in ['ipaddr','gateway']) {
			if (cfg[key] != null) { push(remove, key); }
		}
	}
	if (data.mtu != original.mtu || proto != cfg.proto) {
		if (data.mtu) {
			if (!match(data.mtu, /^[0-9]{4}$/) || int(data.mtu) < 1280 ||
			    int(data.mtu) > (proto == PPP ? 1492 : 1500)) { return null; }
			values.mtu = data.mtu;
		} else if (cfg.mtu != null) { push(remove, 'mtu'); }
	}
	if (data.peerDns != original.peerDns) { values.peerdns = data.peerDns ? '1' : '0'; }
	if (data.dns != original.dns || !data.peerDns) {
		let servers = trim(data.dns) ? split(trim(data.dns), /[ ,]+/) : [];
		if (length(servers) > MAX_DNS || (!data.peerDns && !length(servers))) { return null; }
		for (let server in servers) {
			if (!valid_text(server, 64) || !iptoarr(server)) { return null; }
		}
		if (length(servers)) {
			if (data.dns != original.dns) { values.dns = servers; }
		} else if (cfg.dns != null) { push(remove, 'dns'); }
	}
	if (proto == PPP) {
		if (!valid_text(data.username, 128) || !trim(data.username) ||
		    !valid_text(data.password, 256) || !valid_text(data.service, 128) ||
		    !valid_text(data.keepalive, 8) || type(data.ipv6) != 'bool' ||
		    type(data.reconnect) != 'bool') { return null; }
		values.username = trim(data.username);
		if (length(data.password)) { values.password = data.password; }
		else if (!original.hasPassword || original.username != values.username) { return null; }
		if (data.ipv6 != original.ipv6 || (cfg.proto != PPP && cfg.ipv6 == null)) {
			values.ipv6 = data.ipv6 ? 'auto' : '0';
		}
		if (data.reconnect != original.reconnect || cfg.proto != PPP) {
			values.persist = data.reconnect ? '1' : '0';
			values.maxfail = data.reconnect ? '0' : '1';
		}
		if (data.keepalive != original.keepalive && data.keepalive &&
		    !match(data.keepalive, /^[1-9][0-9]?[, ][1-9][0-9]?$/)) { return null; }
		for (let option in ['service', 'keepalive']) {
			if (data[option] == original[option]) { continue; }
			if (data[option]) { values[option] = data[option]; }
			else if (cfg[option] != null) { push(remove, option); }
		}
	}
	for (let key in keys(values)) {
		if (cfg[key] === values[key]) { delete values[key]; }
	}
	return { values, remove, proto };
}

function addresses(status, key) {
	return map(status?.[key] ?? [], (item) => item.address);
}

export function wan_runtime(bus) {
	let status = invoke(bus, WAN, 'status');
	if (!status?.proto) { die('wan_unavailable'); }
	let v6 = bus.call('network.interface.wan_6', 'status');
	if (!v6?.up) { v6 = bus.call('network.interface.wan6', 'status'); }
	let gateway = null;
	for (let route in status.route ?? []) {
		if (route.target == '0.0.0.0' && route.mask == 0) { gateway = route.nexthop; }
	}
	let errors = map(status.errors ?? [], (item) => item.code);
	return {
		protocol: protocol_name(status.proto), up: !!status.up, connecting: !!status.pending,
		uptime: status.uptime ?? 0, ipv4: addresses(status, 'ipv4-address'),
		ipv6: [ ...addresses(status, 'ipv6-address'), ...addresses(v6, 'ipv6-address') ],
		gateway, dns: [ ...(status['dns-server'] ?? []), ...(v6?.['dns-server'] ?? []) ],
		reason: errors[0] ?? null
	};
}

function can_write(bus, token) {
	let request = { ubus_rpc_session: token, function: 'write' };
	return bus.call('session', 'access', { ...request, scope: 'myopenwrt', object: 'wan' })?.access == true &&
	       bus.call('session', 'access', { ...request, scope: 'uci', object: 'network' })?.access == true &&
	       bus.call('session', 'access', { ...request, scope: 'uci', object: 'network', function: 'read' })?.access == true;
}

function stage(bus, sid, change) {
	if (length(keys(change.values))) {
		invoke(bus, 'uci', 'set', { ...SECTION, ...sid, values: change.values });
	}
	if (length(change.remove)) {
		invoke(bus, 'uci', 'delete', { ...SECTION, ...sid, options: change.remove });
	}
}

function discard(bus, sid) {
	invoke(bus, 'uci', 'revert', { ...NETWORK, ...sid });
}

function operate(bus, sid, route, data, state, now, path, version) {
	let permissions = can_write(bus, sid.ubus_rpc_session);
	let pending = state.pending;
	let session = invoke(bus, 'session', 'get', { ...sid, keys: ['wanTrial', 'wanRequests'] })?.values ?? {};
	let trial = session.wanTrial;
	if (trial && (trial.cleanup || now >= trial.deadline + ROLLBACK_GRACE)) {
		// rpcd 回滚后会恢复该会话的暂存修改，避免下一次保存再次应用。
		discard(bus, sid);
		invoke(bus, 'session', 'set', { ...sid, values: { wanTrial: false } });
		trial = null;
	}
	if (pending && pending.deadline + ROLLBACK_GRACE <= now) {
		unlink(path);
		pending = null;
	}
	let owner = permissions && pending && trial && trial.id == pending.id;
	if (route == '/wan/status') {
		let runtime = wan_runtime(bus);
		return result('200 OK', {
			...runtime, writable: permissions, revision: version, timeout: TIMEOUT,
			pending: pending ? { remaining: max(0, pending.deadline - now), owned: !!owner,
				ready: now < pending.deadline && connection_ready(runtime, pending, now),
				id: owner ? pending.id : null, protocol: protocol_name(pending.proto) } : null
		});
	}
	if (!permissions) { return fail('wan_forbidden', '403 Forbidden'); }
	let cfg = invoke(bus, 'uci', 'get', SECTION)?.values;
	if (route == '/wan/config' && data == null) {
		if (!supported(cfg) || (cfg.proto == STATIC && (length(as_list(cfg.ipaddr)) != 1 || cfg.netmask != null))) {
			return fail('unsupported_wan', BUSY);
		}
		return result('200 OK', { ...public_config(cfg), revision: version });
	}
	if (type(data?.requestId) != 'string' || !match(data.requestId, REQUEST_ID)) {
		return fail('invalid_request', INVALID);
	}
	let seen = session.wanRequests ?? [];
	if (index(seen, data.requestId) >= 0) { return fail('duplicate_request', BUSY); }
	push(seen, data.requestId);
	invoke(bus, 'session', 'set', { ...sid, values: { wanRequests: slice(seen, -MAX_SEEN) } });
	if (route == '/wan/confirm' || route == '/wan/rollback') {
		if (!owner || now >= pending.deadline || data.trial !== pending.id) { return fail('trial_expired', BUSY); }
		if (route == '/wan/confirm') {
			let runtime = wan_runtime(bus);
			if (!connection_ready(runtime, pending, now) || cfg.proto != pending.proto) { return fail('wan_not_ready', BUSY); }
			invoke(bus, 'uci', 'confirm', sid);
		} else {
			invoke(bus, 'uci', 'rollback', sid);
			discard(bus, sid);
		}
		unlink(path);
		invoke(bus, 'session', 'set', { ...sid, values: { wanTrial: false } });
		return result('200 OK', { ok: true });
	}
	if (pending || trial) { return fail('trial_active', BUSY); }
	if (!supported(cfg)) { return fail('unsupported_wan', BUSY); }
	if (data.revision !== version) { return fail('stale_config', BUSY); }
	if (route == '/wan/config') {
		let change = wan_changes(cfg, data.config);
		if (!change) { return fail('invalid_wan', INVALID); }
		if (change.proto == STATIC && overlaps_lan(bus, data.config)) { return fail('lan_overlap', INVALID); }
		if (!length(keys(change.values)) && !length(change.remove)) { return fail('unchanged', BUSY); }
		let deltas = invoke(bus, 'uci', 'changes', sid)?.changes;
		if (type(deltas) != 'object' || length(keys(deltas))) { return fail('uci_busy', BUSY); }
		let redial = change.proto == PPP && (cfg.proto != PPP || change.values.username != null ||
			change.values.password != null || change.values.service != null || index(change.remove, 'service') >= 0);
		let next = { id: data.requestId, proto: change.proto, started: now, deadline: now + TIMEOUT, redial };
		if (change.proto == STATIC) {
			next.address = data.config.address;
			next.gateway = data.config.gateway;
		}
		if (!save_json(path, { pending: next })) { return fail('wan_unavailable'); }
		try {
			invoke(bus, 'session', 'set', { ...sid, values: { wanTrial: next } });
			stage(bus, sid, change);
			let staged = invoke(bus, 'uci', 'changes', sid)?.changes;
			if (!staged?.network || length(keys(staged)) != 1) { die('unexpected_delta'); }
			invoke(bus, 'uci', 'apply', { ...sid, rollback: true, timeout: TIMEOUT });
		} catch (e) {
			// 其他会话正在试用配置时 rpcd 会拒绝 revert，保留清理标记供后续请求重试。
			unlink(path);
			invoke(bus, 'session', 'set', { ...sid, values: { wanTrial: { cleanup: true } } });
			discard(bus, sid);
			invoke(bus, 'session', 'set', { ...sid, values: { wanTrial: false } });
			return fail('apply_failed');
		}
		let applied = invoke(bus, 'uci', 'get', SECTION)?.values;
		let valid = applied?.proto == change.proto;
		for (let key in keys(change.values)) {
			if (sprintf('%J', applied?.[key]) != sprintf('%J', change.values[key])) { valid = false; }
		}
		for (let key in change.remove) {
			if (applied?.[key] != null) { valid = false; }
		}
		if (!valid) {
			invoke(bus, 'uci', 'rollback', sid);
			discard(bus, sid);
			unlink(path);
			invoke(bus, 'session', 'set', { ...sid, values: { wanTrial: false } });
			return fail('apply_failed');
		}
		return result('200 OK', { ok: true });
	}
	if (route == '/wan/disconnect' || route == '/wan/reconnect') {
		invoke(bus, WAN, 'down');
	}
	if (route == '/wan/connect' || route == '/wan/reconnect') {
		invoke(bus, WAN, 'up');
	}
	return result('200 OK', { ok: true });
}

export function handle_wan(bus, token, route, data, directory, revision) {
	let root = directory ?? ROOT;
	let path = root + '/wan-trial.json';
	let lock = open(root + '/admin.lock', 'a', 0x180);
	if (!lock || !lock.lock('xn')) { return fail('wan_busy', BUSY); }
	let response;
	try {
		let meta = stat('/etc/config/network');
		let version = revision ?? sprintf('%d:%d:%d', meta.inode, meta.mtime, meta.size);
		let state = json(readfile(path) ?? '{}');
		if (data && lan_trial(root,clock(true)[0])) { response = fail('uci_busy',BUSY); }
		else { response = operate(bus, { ubus_rpc_session: token }, route, data, state, clock(true)[0], path, version); }
	} catch (e) {
		response = fail('wan_unavailable');
	}
	lock.close();
	return response;
}
