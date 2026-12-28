import { lsdir, stat } from 'fs';

const NET_ROOT = '/sys/class/net/';
const IFNAME_RE = /^[a-zA-Z0-9_.-]{1,15}$/;
const VIRTUAL_PREFIX_RE = /^(lo|br-|pppoe-|tun|tap|wg|tailscale|zt|docker|veth|virbr|ifb|teql|sit|gre|gretap|ip6tnl|ip6gre|erspan|wlan|mon\.|apcli|ra[0-9]|rai[0-9]|phy[0-9]|mihomo|utun)/;
const FALLBACK_PORTS = [
	{ device: 'wan', name: 'WAN', role: 'wan' },
	{ device: 'lan1', name: 'LAN1', role: 'lan' },
	{ device: 'lan2', name: 'LAN2', role: 'lan' }
];

export function valid_port_ifname(name) {
	if (type(name) != 'string' || name == '.' || name == '..' || index(name, '\x00') >= 0) {
		return false;
	}
	if (match(name, IFNAME_RE)?.[0] !== name) {
		return false;
	}
	if (match(lc(name), VIRTUAL_PREFIX_RE)) {
		return false;
	}
	return true;
}

export function sysfs_wired_inspector(ifname) {
	if (!valid_port_ifname(ifname)) {
		return false;
	}
	let dir = NET_ROOT + ifname + '/';
	if (!stat(dir + 'operstate')) {
		return false;
	}
	if (stat(dir + 'bridge') || stat(dir + 'wireless') || stat(dir + 'phy80211')) {
		return false;
	}
	return true;
}

function port_sort_key(ifname) {
	let lower = lc(ifname);
	if (lower == 'wan') {
		return '00_00000_wan';
	}
	let wan_num = match(lower, /^wan([0-9]+)$/);
	if (wan_num) {
		return sprintf('01_%05d_%s', int(wan_num[1], 10), lower);
	}
	let lan_num = match(lower, /^lan([0-9]+)$/);
	if (lan_num) {
		return sprintf('10_%05d_%s', int(lan_num[1], 10), lower);
	}
	let eth_num = match(lower, /^eth([0-9]+)(\.[0-9]+)?$/);
	if (eth_num) {
		let sub = eth_num[2] ? int(substr(eth_num[2], 1), 10) : 0;
		return sprintf('20_%05d_%05d_%s', int(eth_num[1], 10), sub, lower);
	}
	return '50_' + lower;
}

function sort_port_names(names) {
	return sort([...names], (a, b) => {
		let ka = port_sort_key(a);
		let kb = port_sort_key(b);
		return ka < kb ? -1 : (ka > kb ? 1 : 0);
	});
}

function expand_interface_devices(if_device, device_status) {
	if (type(if_device) != 'string' || !length(if_device)) {
		return [];
	}
	let info = type(device_status) == 'object' ? device_status[if_device] : null;
	if (type(info?.['bridge-members']) == 'array') {
		return sort_port_names(info['bridge-members']);
	}
	return [if_device];
}

export function resolve_port_topology(wan_status, lan_status, device_status, net_entries, inspector) {
	let check = inspector ?? sysfs_wired_inspector;
	let devs = type(device_status) == 'object' ? device_status : {};
	let conduits = {};
	for (let name, info in devs) {
		if (type(info?.conduit) == 'string' && length(info.conduit)) {
			conduits[info.conduit] = true;
		}
	}

	let seen = {};
	let used_names = {};
	let vlan_parents = {};
	let result = [];

	function add_port(ifname, role) {
		if (!valid_port_ifname(ifname) || seen[ifname] || conduits[ifname]) {
			return;
		}
		let info = devs[ifname];
		if (type(info) == 'object') {
			if (info.present === false || info.type == 'bridge' || info.devtype == 'bridge' || info.devtype == 'wlan' || info.devtype == 'tunnel') {
				return;
			}
		}
		if (!check(ifname)) {
			return;
		}
		let display = uc(ifname);
		if (used_names[display]) {
			return;
		}
		seen[ifname] = true;
		used_names[display] = true;
		let dot = index(ifname, '.');
		if (dot > 0) {
			vlan_parents[substr(ifname, 0, dot)] = true;
		}
		push(result, { device: ifname, name: display, role });
	}

	for (let dev in expand_interface_devices(wan_status?.device, devs)) {
		add_port(dev, 'wan');
	}
	for (let dev in expand_interface_devices(lan_status?.device, devs)) {
		add_port(dev, 'lan');
	}

	let pool = {};
	for (let name in keys(devs)) {
		pool[name] = true;
	}
	for (let name in (type(net_entries) == 'array' ? net_entries : [])) {
		pool[name] = true;
	}

	for (let candidate in sort_port_names(keys(pool))) {
		if (seen[candidate] || conduits[candidate] || vlan_parents[candidate]) {
			continue;
		}
		let info = devs[candidate];
		if (type(info) == 'object') {
			if (info.present === false) {
				continue;
			}
			if (info.devtype && info.devtype != 'ethernet' && info.devtype != 'dsa') {
				continue;
			}
		}
		add_port(candidate, lc(candidate) == 'wan' ? 'wan' : 'lan');
	}

	if (!length(result)) {
		for (let item in FALLBACK_PORTS) {
			if (check(item.device)) {
				push(result, { ...item });
			}
		}
	}
	return result;
}

export function discover_ports(bus) {
	let wan = bus?.call('network.interface.wan', 'status');
	if (!wan?.device) {
		wan = bus?.call('network.interface.wan6', 'status');
	}
	let lan = bus?.call('network.interface.lan', 'status');
	let devs = bus?.call('network.device', 'status');
	let net_entries = lsdir(NET_ROOT) ?? [];
	return resolve_port_topology(wan, lan, devs, net_entries, sysfs_wired_inspector);
}
