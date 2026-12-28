export const TPROXY_PORT = 7893;
export const MIXED_PORT = 17890;
export const ROUTING_MARK = 492;
export const SELECTOR_TAG = 'myopenwrt-selected';
export const DIRECT_TAG = 'direct';
export const CN_TAG = 'geoip-cn';

const DEFAULT_IDLE_TIMEOUT = 1800;
const UCI_DOMAIN_LABEL_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

function valid_uci_domain(raw) {
	if (type(raw) != 'string' || !length(raw) || length(raw) > 253) { return false; }
	if (match(raw, /^[0-9.]+$/)) { return false; }
	for (let part in split(raw, '.')) {
		if (match(part, UCI_DOMAIN_LABEL_RE)?.[0] !== part) { return false; }
	}
	return true;
}

export function parse_dhcp_domains(uci_text) {
	if (type(uci_text) != 'string' || !length(uci_text)) { return []; }
	let in_domain = false;
	let seen = {};
	for (let line in split(uci_text, '\n')) {
		let clean = trim(line);
		if (!length(clean) || substr(clean, 0, 1) == '#') { continue; }
		let sec = match(clean, /^config[[:space:]]+([A-Za-z0-9_-]+)([[:space:]]|$)/);
		if (sec) {
			in_domain = (sec[1] == 'domain');
			continue;
		}
		if (!in_domain) { continue; }
		let opt = match(clean, /^option[[:space:]]+name[[:space:]]+('([^']+)'|"([^"]+)"|([^[:space:]#]+))/);
		if (!opt) { continue; }
		let val = lc(trim(opt[2] ?? opt[3] ?? opt[4] ?? ''));
		if (valid_uci_domain(val)) {
			seen[val] = true;
		}
	}
	return sort(keys(seen));
}

export function shell_quote(value) {
	return "'" + replace(value ?? '', "'", "'\\''") + "'";
}

export function validate_bundle(bundle) {
	return type(bundle) == 'object' &&
		type(bundle.nodeMap) == 'object' && length(keys(bundle.nodeMap)) > 0 &&
		type(bundle.outbounds) == 'array' && length(bundle.outbounds) > 0 &&
		type(bundle.groupOutbounds) == 'array' &&
		type(bundle.routeRules) == 'array' &&
		type(bundle.finalOutbound) == 'string';
}

// A temporary core needs only this batch. Do not duplicate the full routing policy or node list.
export function probe_bundle(bundle, targets) {
	let node_map = {};
	let tags = {};
	for (let id in targets) {
		let node = bundle.nodeMap[id];
		node_map[id] = node;
		tags[node.tag] = true;
	}
	return { nodeMap: node_map, outbounds: filter(bundle.outbounds, row => tags[row.tag]) };
}

function normalize_group_outbounds(groups) {
	let out = [];
	for (let g in groups ?? []) {
		if (type(g) == 'object' && g.type == 'urltest' && g.idle_timeout == null && type(g.interval) == 'string') {
			let m = match(g.interval, /^([0-9]+)s$/);
			if (m && int(m[1], 10) > DEFAULT_IDLE_TIMEOUT) {
				push(out, { ...g, idle_timeout: g.interval });
				continue;
			}
		}
		push(out, g);
	}
	return out;
}

function prune_group_outbounds(groups, route_rules, final_outbound) {
	let normalized = normalize_group_outbounds(groups);
	let direct_refs = {};
	if (type(final_outbound) == 'string') {
		direct_refs[final_outbound] = true;
	}
	for (let r in route_rules ?? []) {
		if (type(r?.outbound) == 'string') {
			direct_refs[r.outbound] = true;
		}
	}
	let by_tag = {};
	for (let g in normalized) {
		if (type(g?.tag) == 'string') {
			by_tag[g.tag] = g;
		}
	}
	let keep_urltest = {};
	let queue = [];
	for (let tag in keys(direct_refs)) {
		if (by_tag[tag]?.type == 'urltest') {
			keep_urltest[tag] = true;
			push(queue, tag);
		}
	}
	let idx = 0;
	while (idx < length(queue)) {
		let cur = by_tag[queue[idx++]];
		for (let member in cur?.outbounds ?? []) {
			if (by_tag[member]?.type == 'urltest' && !keep_urltest[member]) {
				keep_urltest[member] = true;
				push(queue, member);
			}
		}
	}
	let dropped = {};
	for (let g in normalized) {
		if (g?.type == 'urltest' && !keep_urltest[g.tag]) {
			dropped[g.tag] = true;
		}
	}
	if (!length(keys(dropped))) {
		return normalized;
	}
	let pruned = [];
	for (let g in normalized) {
		if (dropped[g.tag]) { continue; }
		if (type(g.outbounds) == 'array') {
			let members = filter(g.outbounds, m => !dropped[m]);
			if (!length(members)) { members = [SELECTOR_TAG, DIRECT_TAG]; }
			let next = { ...g, outbounds: members };
			if (next.default && dropped[next.default]) {
				next.default = members[0];
			}
			push(pruned, next);
		} else {
			push(pruned, g);
		}
	}
	return pruned;
}

export function render_singbox_config(bundle, selected_node_id, ctrl_port, secret, probe_only, cn_path, local_domains) {
	let node_ids = sort(keys(bundle.nodeMap));
	if (selected_node_id && !bundle.nodeMap[selected_node_id]) { die('unsupported_node'); }
	let chosen_id = selected_node_id ?? node_ids[0];
	let chosen = bundle.nodeMap[chosen_id];
	let all_tags = map(node_ids, (id) => bundle.nodeMap[id].tag);
	let selector = {
		type: 'selector',
		tag: SELECTOR_TAG,
		outbounds: [...all_tags, DIRECT_TAG],
		default: chosen.tag,
		interrupt_exist_connections: true
	};
	let route_rules = probe_only ? [] : [
		{ action: 'sniff' },
		{ protocol: 'dns', action: 'hijack-dns' },
		{ ip_is_private: true, action: 'route', outbound: DIRECT_TAG },
		...(bundle.routeRules ?? [])
	];
	let final_target = probe_only ? SELECTOR_TAG : (bundle.finalOutbound ?? SELECTOR_TAG);
	let dns_rules = [];
	if (!probe_only) {
		dns_rules = (
			type(bundle.dnsDirectRules) == 'array' && length(bundle.dnsDirectRules)
				? [...bundle.dnsDirectRules]
				: [{ domain_suffix: ['.cn', '.lan'], action: 'route', server: 'local-dns' }]
		);
		if (type(local_domains) == 'array' && length(local_domains) > 0) {
			unshift(dns_rules, { domain: local_domains, action: 'route', server: 'local-dns' });
		}
	}
	let cfg = {
		log: { level: 'warn' },
		inbounds: probe_only ? [] : [
			{ type: 'tproxy', tag: 'tproxy-in', listen: '127.0.0.1', listen_port: TPROXY_PORT },
			{ type: 'mixed', tag: 'mixed-in', listen: '127.0.0.1', listen_port: MIXED_PORT }
		],
		outbounds: [
			selector,
			...(probe_only ? [] : prune_group_outbounds(bundle.groupOutbounds, route_rules, final_target)),
			...(bundle.outbounds ?? []),
			{ type: 'direct', tag: DIRECT_TAG }
		],
		dns: {
			servers: [
				{ type: 'udp', tag: 'local-dns', server: '127.0.0.1', server_port: 53 },
				...(probe_only ? [] : [{ type: 'tcp', tag: 'remote-dns', server: '8.8.8.8', server_port: 53, detour: SELECTOR_TAG }])
			],
			rules: dns_rules,
			final: probe_only ? 'local-dns' : 'remote-dns'
		},
		route: {
			rules: route_rules,
			final: final_target,
			default_mark: ROUTING_MARK,
			default_domain_resolver: { server: 'local-dns', strategy: 'prefer_ipv4' }
		},
		experimental: {
			clash_api: {
				external_controller: '127.0.0.1:' + ctrl_port,
				secret
			}
		}
	};
	// Load the local binary set only for profiles with a matching destination rule.
	if (cn_path) {
		for (let rule in route_rules) {
			if (type(rule.rule_set) == 'array' && index(rule.rule_set, CN_TAG) >= 0) {
				cfg.route.rule_set = [{ type: 'local', tag: CN_TAG, format: 'binary', path: cn_path }];
				break;
			}
		}
	}
	return { config: cfg, selectedNodeId: chosen_id, selectedNodeName: chosen.name, selectedTag: chosen.tag };
}
