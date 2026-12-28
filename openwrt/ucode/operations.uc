import { popen, stat } from 'fs';

const MAX_UPSTREAMS = 2;
const MAX_CACHE = 4096;
const MAX_DOMAINS = 128;
const DEFAULT_CACHE = '150';
const RESOLVER = '/tmp/resolv.conf.d/resolv.conf.auto';
const PROBE_HOST = 'openwrt.org';
const REACHABLE = 'REACHABLE';
const DOMAIN_LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

function valid_server(value) {
	if (type(value) != 'string' || index(value,'\x00') >= 0 ||
	    match(value,/^[0-9]{1,3}(\.[0-9]{1,3}){3}$/)?.[0] !== value) { return false; }
	let ip = iptoarr(value);
	return length(ip) == 4 && arrtoip(ip) === value && ip[0] > 0 && ip[0] != 127 && ip[0] < 224;
}
function valid_cache(value) {
	return type(value) == 'string' && index(value,'\x00') < 0 &&
		match(value,/^(0|[1-9][0-9]{0,3})$/)?.[0] === value && int(value) <= MAX_CACHE;
}
function valid_servers(servers) {
	return type(servers) == 'array' && length(servers) <= MAX_UPSTREAMS &&
		!length(filter(servers,value => !valid_server(value))) &&
		(length(servers) < 2 || servers[0] !== servers[1]);
}
// Keep split DNS, additional resolver files and multi-instance configurations in LuCI.
export function resolver(cfg) {
	let sections = filter(keys(cfg),key => cfg[key]['.type'] == 'dnsmasq');
	if (length(sections) != 1) { return null; }
	let section = sections[0];
	let row = cfg[section];
	let cache = row.cachesize ?? DEFAULT_CACHE;
	let servers = row.server ?? [];
	let manual = row.noresolv === '1';
	if (row.disabled == '1' || row.port == '0' || row.serversfile || row.confdir ||
	    (row.resolvfile ?? RESOLVER) !== RESOLVER || index(['0','1'],row.noresolv ?? '0') < 0 ||
	    !valid_cache(cache) || !valid_servers(servers) || manual != (length(servers) > 0)) { return null; }
	return {section,cache,servers};
}
export function dns_plan(current, data, local) {
	if (!current || !valid_cache(data.cache) || !valid_servers(data.servers) ||
	    length(filter(data.servers,value => index(local,value) >= 0))) { return null; }
	let section = current.section;
	let values = {};
	let changes = [];
	if (data.cache !== current.cache) { values.cachesize = data.cache; }
	if (sprintf('%J',data.servers) != sprintf('%J',current.servers)) {
		values.noresolv = length(data.servers) ? '1' : '0';
		if (length(data.servers)) { values.server = data.servers; }
		else { push(changes,{method:'delete',args:{section,option:'server'}}); }
	}
	if (length(keys(values))) { push(changes,{method:'set',args:{section,values}}); }
	return changes;
}
export function flush_dns(bus,section) {
	let instance = bus.call('service','list',{name:'dnsmasq'})?.dnsmasq?.instances?.[section];
	if (!instance?.running) { return false; }
	// OpenWrt's dnsmasq reload_service sends SIGHUP after refreshing the configuration.
	let result = bus.call('rc','init',{name:'dnsmasq',action:'reload'});
	return bus.error() == null && (result == null || result === 0);
}

export function valid_domain_name(value) {
	if (type(value) != 'string' || index(value, '\x00') >= 0) { return false; }
	let length_val = length(value);
	if (length_val < 1 || length_val > 253 || value !== lc(trim(value))) { return false; }
	if (match(value, /^[0-9.]+$/)) { return false; }
	for (let label in split(value, '.')) {
		if (match(label, DOMAIN_LABEL)?.[0] !== label) { return false; }
	}
	return true;
}

export function domains(cfg) {
	let rows = [];
	for (let key in keys(cfg ?? {})) {
		let item = cfg[key];
		if (item?.['.type'] != 'domain') { continue; }
		let name = type(item.name) == 'string' ? item.name : '';
		let ip = type(item.ip) == 'string' ? item.ip : '';
		let extra = filter(keys(item), k => substr(k, 0, 1) != '.' && k != 'name' && k != 'ip');
		let simple = !length(extra) && valid_domain_name(lc(name)) && valid_server(ip);
		push(rows, { id: key, name, ip, simple });
	}
	return rows;
}

export function domain_plan(cfg, data) {
	if (type(data) != 'object') { return null; }
	let entries = domains(cfg);
	if (data.action == 'domain_remove') {
		let target = filter(entries, row => row.id === data.id && row.simple)?.[0];
		if (!target) { return null; }
		return [{ method: 'delete', args: { section: target.id } }];
	}
	let edit = data.action == 'domain_edit';
	if (!edit && data.action != 'domain_add') { return null; }
	let current = edit ? filter(entries, row => row.id === data.id && row.simple)?.[0] : null;
	if (edit && !current) { return null; }
	if (!edit && length(entries) >= MAX_DOMAINS) { return null; }
	let name = type(data.name) == 'string' ? lc(trim(data.name)) : '';
	let ip = type(data.ip) == 'string' ? trim(data.ip) : '';
	if (!valid_domain_name(name) || !valid_server(ip)) { return null; }
	for (let entry in entries) {
		if (edit && entry.id === current.id) { continue; }
		if (lc(entry.name) === name) { return null; }
	}
	if (edit) {
		if (lc(current.name) === name && current.ip === ip) { return []; }
		return [{ method: 'set', args: { section: current.id, values: { name, ip } } }];
	}
	return [{ method: 'add', args: { type: 'domain', values: { name, ip } } }];
}

export function reachable_neighbors(text) {
	let active = {};
	for (let line in split(text,'\n')) {
		let row = split(trim(line),/[[:space:]]+/);
		let mac = index(row,'lladdr');
		if (mac > 0 && row[-1] == REACHABLE) { active[row[0]] = lc(row[mac+1]); }
	}
	return active;
}
export function mark_neighbors(device,rows) {
	if (!rows || !length(rows) || type(device) != 'string' || match(device,/^[a-zA-Z0-9_.][a-zA-Z0-9_.-]{0,14}$/)?.[0] !== device) { return rows; }
	let file = popen('/sbin/ip -4 neigh show dev '+device+' 2>/dev/null','r');
	if (!file) { return rows; }
	let text = file.read(32768) ?? '';
	if (file.close() != 0) { return rows; }
	let active = reachable_neighbors(text);
	for (let row in rows) { row.reachable = active[row.ip] === row.mac; }
	return rows;
}

export function internet_status(routes, probe) {
	let result = {host:PROBE_HOST,route:null,dns:null,https:null};
	if (!routes.success) { return result; }
	result.route = !!match(routes.text,/(^|\n)default[[:space:]]/);
	if (!result.route) { return result; }
	result.dns = probe('/usr/bin/nslookup -type=A '+PROBE_HOST,4096).success;
	if (result.dns) {
		result.https = probe('/usr/bin/wget -4 -q --no-proxy -T 5 --spider https://'+PROBE_HOST+'/',512).success;
	}
	return result;
}
export function probe_host() {
	if (stat('/usr/bin/wget') && stat('/usr/bin/nslookup')) { return PROBE_HOST; }
	return null;
}
