#!/usr/bin/ucode
import { chmod, open, lsdir, mkdir, popen, readfile, stat, unlink, writefile } from 'fs';
import * as uclient from 'uclient';
import * as uloop from 'uloop';
import { save_json } from './history.uc';

const PERSIST_DIR = '/etc/myopenwrt';
const PROFILES_DIR = PERSIST_DIR + '/profiles';
const LIBRARY_PATH = PERSIST_DIR + '/subscriptions.json';
const PROXY_STATE_PATH = PERSIST_DIR + '/proxy-state.json';
const RUNTIME_DIR = '/tmp/myopenwrt';
const ACTIVE_CONFIG = RUNTIME_DIR + '/singbox.json';
const SECRET_PATH = RUNTIME_DIR + '/proxy-secret';
const DELAYS_PATH = RUNTIME_DIR + '/proxy-delays.json';
const PROBE_CFG_PATH = RUNTIME_DIR + '/probe-daemon.json';
const PROBE_PID_PATH = RUNTIME_DIR + '/probe-daemon.pid';
const SPEED_PATH = '/proxies/myopenwrt-speed';
const SPEED_MARKER = '/usr/share/myopenwrt/node-speed-v1';
const SPEED_BUSY = {status:'409 Conflict',body:'{"error":"busy"}'};
const SPEED_UNAVAILABLE = {status:'503 Service Unavailable',body:'{"error":"speed_unavailable"}'};
const PROBE_META_PATH = RUNTIME_DIR + '/probe-daemon.meta';
const TPROXY_OWNED_PATH = RUNTIME_DIR + '/tproxy-owned';
const TPROXY_READY_PATH = TPROXY_OWNED_PATH + '.ready';
const SINGBOX_BIN = '/usr/bin/sing-box';
const TPROXY_SCRIPT = '/usr/lib/myopenwrt/tproxy.sh';
const INIT_SCRIPT = '/etc/init.d/myopenwrt-proxy';

const TPROXY_PORT = 7893;
const MIXED_PORT = 17890;
const CTRL_PORT = 19090;
const PROBE_CTRL_PORT = 19091;
const ROUTING_MARK = 492;
const SELECTOR_TAG = 'myopenwrt-selected';
const DIRECT_TAG = 'direct';
const CN_TAG = 'geoip-cn';
const CN_PATH = '/usr/share/myopenwrt/geoip-cn.srs';
const DEFAULT_TEST_URL = 'https://www.gstatic.com/generate_204';
const DEFAULT_IDLE_TIMEOUT = 1800;

const MAX_LIBRARY_BYTES = 8 * 1024 * 1024;
// Providers may negotiate YAML by User-Agent yet label it as HTML.
const SUBSCRIPTION_HEADERS = {
	'User-Agent':'Clash.Meta/1.19.0',
	'Accept':'text/yaml, application/yaml, application/json, text/plain, */*',
	'Accept-Encoding':'identity'
};
const CLASH_FIELD = /(^|\n|\{|,)[ \t]*["']?(proxies|proxy-providers)["']?[ \t]*:/;
const HTML_MARKUP = /<(html|head|body|script|!doctype[[:space:]]+html)([[:space:]]|>)/i;
const MAX_FETCH_BYTES = 2 * 1024 * 1024;
const MAX_PROFILES = 100;
const PROBE_BATCH = 8;
const MAX_PARALLEL = 4;
const LEGACY = 0;
const LIBRARY_ERROR = {status:'503 Service Unavailable',body:'{"error":"library_unavailable"}'};
const INVALID_NODE = {status:'400 Bad Request',body:'{"error":"unsupported_node"}'};
const REVISION_ERROR = {status:'409 Conflict',body:'{"error":"revision_conflict"}'};
const PROFILE_ID_RE = /^[0-9a-f-]{36}$/;
const SAFE_URL_RE = /^https?:\/\/[][A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$/;
const USAGE_KEYS = { upload: 9007199254740991, download: 9007199254740991, total: 9007199254740991, expire: 253402300799 };

const MODE_DIR_PRIVATE = 0x1c0;
const MODE_FILE_PRIVATE = 0x180;

function ensure_dirs() {
	mkdir(PERSIST_DIR, MODE_DIR_PRIVATE);
	mkdir(PROFILES_DIR, MODE_DIR_PRIVATE);
	mkdir(RUNTIME_DIR, MODE_DIR_PRIVATE);
}

function random_hex(bytes) {
	let file = open('/dev/urandom','r');
	if (!file) { die('random_unavailable'); }
	let data = file.read(bytes);
	file.close();
	if (length(data) != bytes) { die('random_unavailable'); }
	let result = '';
	for (let i=0; i<bytes; i++) { result += sprintf('%02x',ord(data,i)); }
	return result;
}

function read_json_object(path, fallback) {
	try {
		let raw = readfile(path);
		if (!raw) { return fallback; }
		let parsed = json(raw);
		return type(parsed) == 'object' ? parsed : fallback;
	} catch (e) {
		return fallback;
	}
}

function valid_url(value) {
	if (type(value) != 'string' || length(value) < 10 || length(value) > 4096) { return false; }
	if (index(value,'\x00') >= 0 || match(value, SAFE_URL_RE)?.[0] !== value || index(value, "'") >= 0) { return false; }
	let rest = replace(value, /^https?:\/\//, '');
	let authority = split(rest, '/')[0];
	if (!length(authority) || index(authority, '@') >= 0) { return false; }
	return true;
}

function validate_bundle(bundle) {
	return type(bundle) == 'object' &&
		type(bundle.nodeMap) == 'object' && length(keys(bundle.nodeMap)) > 0 &&
		type(bundle.outbounds) == 'array' && length(bundle.outbounds) > 0 &&
		type(bundle.groupOutbounds) == 'array' &&
		type(bundle.routeRules) == 'array' &&
		type(bundle.finalOutbound) == 'string';
}

function validate_library(lib) {
	if (type(lib) != 'object' || type(lib.revision) != 'int' || lib.revision < 0 ||
	    type(lib.profiles) != 'array' || length(lib.profiles) > MAX_PROFILES ||
	    type(lib.addresses) != 'object') {
		return false;
	}
	let seen = {};
	for (let p in lib.profiles) {
		if (type(p) != 'object' || type(p.id) != 'string' || length(p.id) != 36 || match(p.id, PROFILE_ID_RE)?.[0] !== p.id || seen[p.id] ||
		    type(p.name) != 'string' || (p.source != '订阅 URL' && p.source != '本地配置') ||
		    type(p.nodes) != 'array' || type(p.groups) != 'array' || type(p.rules) != 'array' ||
		    type(p.nodeProviders) != 'array' || type(p.providers) != 'array') {
			return false;
		}
		seen[p.id] = true;
		if (p.source == '订阅 URL') {
			if (!valid_url(lib.addresses[p.id])) { return false; }
		} else if (p.id in lib.addresses) {
			return false;
		}
	}
	for (let k in keys(lib.addresses)) {
		if (!seen[k]) { return false; }
	}
	if (lib.currentId != null && !seen[lib.currentId]) { return false; }
	if (lib.compiledProfiles != null) {
		if (type(lib.compiledProfiles) != 'object') { return false; }
		for (let pid, bundle in lib.compiledProfiles) {
			if (!seen[pid] || !validate_bundle(bundle)) { return false; }
		}
	}
	return true;
}

export function read_library() {
	ensure_dirs();
	let st = stat(LIBRARY_PATH);
	if (!st) {
		return { revision: 0, profiles: [], currentId: null, addresses: {} };
	}
	if (st.size > MAX_LIBRARY_BYTES) { return null; }
	let lib = read_json_object(LIBRARY_PATH, null);
	return validate_library(lib) ? lib : null;
}

function shell_quote(value) {
	return "'" + replace(value ?? '', "'", "'\\''") + "'";
}

function url_encode(text) {
	let out = '';
	for (let i = 0; i < length(text); i++) {
		let ch = substr(text, i, 1);
		if (match(ch, /^[A-Za-z0-9._~-]$/)) {
			out += ch;
		} else {
			out += sprintf('%%%02X', ord(ch));
		}
	}
	return out;
}

const CONTROLLER_TIMEOUT = 4000;
const CONTROLLER_LIMIT = 8192;

function controller_request(port,secret,job,complete) {
	let client;
	let sent = false;
	let buffer = '';
	let done = false;
	function finish(ok) {
		if (done) { return; }
		done = true;
		if (ok) {
			job.code = client.status()?.status;
			if (length(buffer)) {
				try { job.data = json(buffer); }
				catch (error) { job.code = null; }
			}
		}
		complete();
	}
	client = uclient.new('http://127.0.0.1:'+port+job.path,null,{
		get_post_data:() => {
			if (sent || !job.payload) { return null; }
			sent = true;
			return sprintf('%J',job.payload);
		},
		data_read:() => {
			let part;
			while (length(part = client.read())) {
				if (length(buffer)+length(part)>CONTROLLER_LIMIT) { finish(false); return; }
				buffer += part;
			}
		},
		data_eof:() => { finish(true); },
		error:() => { finish(false); }
	});
	if (!client) { finish(false); return null; }
	client.set_timeout(CONTROLLER_TIMEOUT);
	let headers = {Authorization:'Bearer '+secret,'Content-Type':'application/json'};
	if (!client.connect() || !client.request(job.method,{headers})) { finish(false); }
	return client;
}
function controller_batch(port,secret,jobs) {
	uloop.init();
	let pending = length(jobs);
	let clients = [];
	function complete() {
		pending--;
		if (!pending) { uloop.end(); }
	}
	for (let job in jobs) { push(clients,controller_request(port,secret,job,complete)); }
	if (pending) { uloop.run(); }
	for (let client in clients) {
		if (client) { client.disconnect(); client.free(); }
	}
}
function clash_api_call(port,secret,method,path,payload) {
	let job = {method,path,payload};
	controller_batch(port,secret,[job]);
	return job;
}

function singbox_listening(port) {
	let suffix = ':' + sprintf('%04X', port);
	for (let line in split(readfile('/proc/net/tcp') ?? '', '\n')) {
		let cols = split(trim(line), /[[:space:]]+/);
		if (cols[3] == '0A' && (cols[1] == '0100007F' + suffix || cols[1] == '7F000001' + suffix)) {
			return true;
		}
	}
	return false;
}

function tproxy_active() {
	return system(TPROXY_SCRIPT + ' status >/dev/null 2>&1') == 0;
}

function bundle_file(id,version) {
	if (type(id) != 'string' || length(id) != 36 || match(id,PROFILE_ID_RE)?.[0] !== id) { return null; }
	let suffix = type(version) == 'int' && version > LEGACY ? '.'+version : '';
	return PROFILES_DIR + '/' + id + suffix + '.json';
}
function profile_for(lib,id) {
	for (let profile in lib?.profiles ?? []) {
		if (profile.id === id) { return profile; }
	}
	return null;
}
function bundle_for(lib,id) {
	let profile = profile_for(lib,id);
	let path = profile ? bundle_file(id,profile.bundleRevision) : null;
	return path ? read_json_object(path,null) : null;
}
function probe_pid() {
	let pid = trim(readfile(PROBE_PID_PATH) ?? '');
	if (!match(pid,/^[1-9][0-9]*$/)) { return null; }
	let argv = split(readfile('/proc/'+pid+'/cmdline') ?? '', '\x00');
	return index(argv,PROBE_CFG_PATH) >= 0 && index(argv,'run') >= 0 ? pid : null;
}
function probe_memory(pid) {
	if (!pid) { return null; }
	let rss = match(readfile('/proc/'+pid+'/status') ?? '',/VmRSS:[[:space:]]+([0-9]+)/);
	return rss ? int(rss[1]) : null;
}

export function proxy_status(preferred_pid,library) {
	ensure_dirs();
	let available = stat(SINGBOX_BIN) != null;
	let state = read_json_object(PROXY_STATE_PATH, {});
	let lib = library ?? read_library() ?? { currentId: null };
	let probe = probe_pid();
	let running = available && singbox_listening(TPROXY_PORT) && singbox_listening(CTRL_PORT);
	let tproxy = running && (stat(TPROXY_READY_PATH) != null || (stat(TPROXY_OWNED_PATH) != null && tproxy_active()));
	let all_delays = read_json_object(DELAYS_PATH, {});
	let delay_pid = preferred_pid ?? lib.currentId ?? (running ? state.profileId : null);
	return {
		available,
		nodeSpeed: available && !!stat(SPEED_MARKER),
		geoipCN: !!stat(CN_PATH),
		probing:!!probe,
		probeMemoryKiB:probe_memory(probe),
		probeBatch:PROBE_BATCH,
		delayProfileId:delay_pid,
		running,
		tproxy,
		profileId: running ? (state.profileId ?? null) : null,
		selectedNodeId: running ? (state.selectedNodeId ?? null) : null,
		selectedNodeName: running ? (state.selectedNodeName ?? null) : null,
		mixedPort: running ? MIXED_PORT : null,
		tproxyPort: running ? TPROXY_PORT : null,
		skippedNodes: running ? (state.skippedNodes ?? 0) : 0,
		delays: (delay_pid && type(all_delays[delay_pid]) == 'object') ? all_delays[delay_pid] : {},
		error: state.enabled && !running ? 'core_down' : (state.error ?? null)
	};
}

function stop_probe_daemon() {
	if (probe_pid()) {
		system(sprintf('start-stop-daemon -K -p %s >/dev/null 2>&1 || true', shell_quote(PROBE_PID_PATH)));
	}
	unlink(PROBE_PID_PATH);
	unlink(PROBE_CFG_PATH);
	unlink(PROBE_META_PATH);
}

// Publish the new index only after every referenced private bundle is complete.
// All controller calls use the authenticated, loopback-only controller.
// The CGI write lock serializes starts. The job lease spans polling requests.
function speed_session() {
	let session = read_json_object(PROBE_META_PATH,null);
	if (!session) { return null; }
	if (clock(true)[0] >= session.expires || (session.temporary && !probe_pid())) {
		if (session.temporary) { stop_probe_daemon(); }
		else { unlink(PROBE_META_PATH); }
		return null;
	}
	return session;
}

function end_speed(session) {
	if (session.temporary) { stop_probe_daemon(); }
	else { unlink(PROBE_META_PATH); }
}

export function save_library(incoming) {
	if (speed_session()) { return SPEED_BUSY; }
	ensure_dirs();
	if (!validate_library(incoming)) { return {status:'400 Bad Request',body:'{"error":"invalid_library"}'}; }
	let current = read_library();
	if (!current) { return LIBRARY_ERROR; }
	if (incoming.revision !== current.revision) { return REVISION_ERROR; }
	let clean = {revision:current.revision+1,profiles:incoming.profiles,currentId:incoming.currentId,addresses:incoming.addresses};
	let retained = {};
	let staged = [];
	let delays = read_json_object(DELAYS_PATH,{});
	let state = read_json_object(PROXY_STATE_PATH,{});
	let active = state.enabled ? profile_for(clean,state.profileId) : null;
	if (state.enabled && !active) { return {status:'409 Conflict',body:'{"error":"active_profile"}'}; }
	for (let profile in clean.profiles) {
		let id = profile.id;
		let old = profile_for(current,id);
		let bundle = incoming.compiledProfiles?.[id];
		profile.bundleRevision = old?.bundleRevision ?? LEGACY;
		if (bundle) {
			if (!bundle.nodeMap[profile.selected]) { return INVALID_NODE; }
			profile.bundleRevision = clean.revision;
			delete delays[id];
		} else if (old && (profile.updated !== old.updated || old.source !== profile.source || current.addresses[id] !== clean.addresses[id])) {
			return {status:'400 Bad Request',body:'{"error":"no_supported_nodes"}'};
		}
		let file = bundle_file(id,profile.bundleRevision);
		retained[file] = true;
		if (bundle) { push(staged,{file,bundle}); }
	}
	if (length(sprintf('%J',clean)) >= MAX_LIBRARY_BYTES) {
		return {status:'413 Payload Too Large',body:'{"error":"too_large"}'};
	}
	let published = true;
	for (let entry in staged) {
		if (!save_json(entry.file,entry.bundle) || !chmod(entry.file,MODE_FILE_PRIVATE)) {
			published = false;
			break;
		}
	}
	if (!published || !save_json(LIBRARY_PATH,clean)) {
		for (let entry in staged) { unlink(entry.file); unlink(entry.file+'.next'); }
		unlink(LIBRARY_PATH+'.next');
		return LIBRARY_ERROR;
	}
	chmod(LIBRARY_PATH,MODE_FILE_PRIVATE);
	for (let entry in lsdir(PROFILES_DIR) ?? []) {
		let path = PROFILES_DIR+'/'+entry;
		if (match(entry,/^[0-9a-f-]{36}(\.[0-9]+)?\.json$/) && !retained[path]) { unlink(path); }
	}
	for (let id in delays) {
		if (!profile_for(clean,id)) { delete delays[id]; }
	}
	if (stat(DELAYS_PATH)) { save_json(DELAYS_PATH,delays); }
	return {status:'200 OK',body:sprintf('%J',{revision:clean.revision,proxy:proxy_status(null,clean)})};
}

function parse_userinfo(raw_value) {
	if (type(raw_value) != 'string' || !length(raw_value)) { return null; }
	let usage = {};
	for (let field in split(raw_value, ';')) {
		let pair = split(trim(field), '=', 2);
		let k = lc(trim(pair[0] ?? ''));
		let v = trim(pair[1] ?? '');
		if ((k in USAGE_KEYS) && !(k in usage) && match(v, /^[0-9]{1,16}$/)) {
			let num = int(v, 10);
			if (num >= 0 && num <= USAGE_KEYS[k]) { usage[k] = num; }
		}
	}
	return length(keys(usage)) ? usage : null;
}

export function fetch_remote_subscription(body) {
	ensure_dirs();
	let url = body?.url;
	if (!valid_url(url)) {
		return { status: '400 Bad Request', body: '{"error":"invalid_url"}' };
	}
	uloop.init();
	let cl = null;
	let http_status = 0;
	let net_error = 0;
	let redirects = 0;
	let too_large = false;
	let resp_headers = null;
	let total = 0;
	let chunks = [];
	cl = uclient.new(url, null, {
		header_done: () => {
			let st = cl.status();
			http_status = st?.status ?? 0;
			if (st?.redirect && redirects < 5) {
				redirects++;
				if (cl.redirect()) { return; }
			}
			resp_headers = cl.get_headers();
		},
		data_read: () => {
			let chunk;
			while (length(chunk = cl.read())) {
				total += length(chunk);
				if (total > MAX_FETCH_BYTES) {
					too_large = true;
					uloop.end();
					return;
				}
				push(chunks, chunk);
			}
		},
		data_eof: () => {
			uloop.end();
		},
		error: (cb, code) => {
			net_error = code || 1;
			uloop.end();
		}
	});
	if (!cl) {
		return { status: '502 Bad Gateway', body: '{"error":"upstream_unavailable"}' };
	}
	cl.ssl_init({ verify: true, ca_files: ['/etc/ssl/certs/ca-certificates.crt'] });
	cl.set_timeout(12000);
	if (!cl.connect() || !cl.request('GET', { headers:SUBSCRIPTION_HEADERS })) {
		net_error = 1;
	} else { uloop.run(); }
	cl.disconnect();

	if (too_large) {
		return { status: '413 Payload Too Large', body: '{"error":"too_large"}' };
	}
	if (net_error != 0 || http_status < 200 || http_status >= 300) {
		let code_err = http_status > 0 ? 'upstream_http_error' : 'upstream_unavailable';
		return { status: '502 Bad Gateway', body: sprintf('{"error":"%s"}', code_err) };
	}
	let content = join('', chunks);
	if (substr(content,0,3) == '\xef\xbb\xbf') { content = substr(content,3); }
	let ctype = lc(trim(split(resp_headers?.['content-type'] ?? '', ';')[0]));
	let html = ctype == 'text/html' || ctype == 'application/xhtml+xml';
	if (!length(trim(content)) || lc(resp_headers?.['content-encoding'] ?? 'identity') != 'identity') {
		return { status:'400 Bad Request',body:'{"error":"unsupported_content"}' };
	}
	if (match(content,HTML_MARKUP)) {
		return { status:'400 Bad Request',body:'{"error":"subscription_webpage"}' };
	}
	if (html && !match(content,CLASH_FIELD)) {
		return { status: '400 Bad Request', body: '{"error":"unsupported_content"}' };
	}
	return {
		status: '200 OK',
		body: sprintf('%J', { content, usage: parse_userinfo(resp_headers?.['subscription-userinfo']) })
	};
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

function render_singbox_config(bundle, selected_node_id, ctrl_port, secret, probe_only) {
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
			rules: probe_only ? [] : (
				type(bundle.dnsDirectRules) == 'array' && length(bundle.dnsDirectRules)
					? bundle.dnsDirectRules
					: [{ domain_suffix: ['.cn', '.lan'], action: 'route', server: 'local-dns' }]
			),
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
	for (let rule in route_rules) {
		if (type(rule.rule_set) == 'array' && index(rule.rule_set,CN_TAG) >= 0) {
			cfg.route.rule_set = [{type:'local',tag:CN_TAG,format:'binary',path:CN_PATH}];
			break;
		}
	}
	return { config: cfg, selectedNodeId: chosen_id, selectedNodeName: chosen.name, selectedTag: chosen.tag };
}

function write_validated_config(target_path, cfg_obj) {
	if (!save_json(target_path, cfg_obj)) { return false; }
	chmod(target_path, MODE_FILE_PRIVATE);
	let rc = system(sprintf('GOMEMLIMIT=11MiB GOGC=30 GOMAXPROCS=2 %s check -c %s >/dev/null 2>&1', SINGBOX_BIN, shell_quote(target_path)));
	if (rc != 0) {
		unlink(target_path);
		return false;
	}
	return true;
}

export function prepare_boot_config() {
	ensure_dirs();
	let state = read_json_object(PROXY_STATE_PATH, {});
	if (state.enabled != true || !match(state.profileId ?? '', PROFILE_ID_RE)) { return false; }
	let boot_lib = read_library();
	let bundle = bundle_for(boot_lib,state.profileId);
	state.bundleRevision = profile_for(boot_lib,state.profileId)?.bundleRevision ?? LEGACY;
	if (!validate_bundle(bundle)) { return false; }
	let secret = trim(readfile(SECRET_PATH) ?? '') || random_hex(16);
	writefile(SECRET_PATH, secret + '\n');
	chmod(SECRET_PATH, MODE_FILE_PRIVATE);
	let built = render_singbox_config(bundle, state.selectedNodeId, CTRL_PORT, secret, false);
	if (!write_validated_config(ACTIVE_CONFIG, built.config)) { return false; }
	state.selectedNodeId = built.selectedNodeId;
	state.selectedNodeName = built.selectedNodeName;
	state.skippedNodes = bundle.skippedNodes ?? 0;
	state.error = null;
	save_json(PROXY_STATE_PATH, state);
	chmod(PROXY_STATE_PATH, MODE_FILE_PRIVATE);
	return true;
}

function wait_singbox_stopped() {
	system(INIT_SCRIPT + ' stop >/dev/null 2>&1');
	for (let i = 0; i < 8; i++) {
		if (!singbox_listening(TPROXY_PORT) && !singbox_listening(CTRL_PORT) &&
		    system('pidof sing-box >/dev/null 2>&1') != 0) {
			return;
		}
		system('sleep 1');
	}
}

function start_proxy(profile_id, node_id) {
	if (!stat(SINGBOX_BIN)) {
		return { status: '503 Service Unavailable', body: '{"error":"core_unavailable"}' };
	}
	let lib = read_library();
	let pid = profile_id ?? lib?.currentId;
	if (!pid || !match(pid, PROFILE_ID_RE)) {
		return { status: '400 Bad Request', body: '{"error":"no_profile"}' };
	}
	let profile = null;
	for (let item in lib?.profiles ?? []) {
		if (item.id == pid) { profile = item; break; }
	}
	if (!profile) { return { status: '404 Not Found', body: '{"error":"unknown_profile"}' }; }
	let bundle = bundle_for(lib,pid);
	if (!validate_bundle(bundle)) {
		return { status: '400 Bad Request', body: '{"error":"missing_raw_profile"}' };
	}
	if (!bundle.nodeMap[node_id ?? profile.selected]) { return INVALID_NODE; }
	// Stop any running sing-box instance before running `sing-box check` so two Go heaps never overlap on 128 MiB RAM.
	stop_probe_daemon();
	wait_singbox_stopped();
	let secret = random_hex(16);
	let built = render_singbox_config(bundle, node_id ?? profile.selected, CTRL_PORT, secret, false);
	if (!write_validated_config(ACTIVE_CONFIG, built.config)) {
		save_json(PROXY_STATE_PATH, { enabled: false, profileId: pid, error: 'core_start_failed' });
		chmod(PROXY_STATE_PATH, MODE_FILE_PRIVATE);
		return { status: '400 Bad Request', body: '{"error":"core_start_failed"}' };
	}
	writefile(SECRET_PATH, secret + '\n');
	chmod(SECRET_PATH, MODE_FILE_PRIVATE);
	if (!save_json(PROXY_STATE_PATH, {
		enabled: true,
		profileId: pid,
		bundleRevision: profile.bundleRevision ?? LEGACY,
		selectedNodeId: built.selectedNodeId,
		selectedNodeName: built.selectedNodeName,
		skippedNodes: bundle.skippedNodes ?? 0,
		error: null
	})) {
		unlink(ACTIVE_CONFIG);
		unlink(SECRET_PATH);
		return LIBRARY_ERROR;
	}
	chmod(PROXY_STATE_PATH, MODE_FILE_PRIVATE);
	system(INIT_SCRIPT + ' start >/dev/null 2>&1');
	for (let i = 0; i < 16; i++) {
		if (singbox_listening(TPROXY_PORT) && singbox_listening(CTRL_PORT)) {
			if (tproxy_active()) {
				return { status: '200 OK', body: sprintf('%J', proxy_status()) };
			}
		}
		system('sleep 1');
	}
	system(INIT_SCRIPT + ' stop >/dev/null 2>&1');
	save_json(PROXY_STATE_PATH, { enabled: false, profileId: pid, error: 'core_start_timeout' });
	return { status: '504 Gateway Timeout', body: '{"error":"core_start_timeout"}' };
}

function stop_proxy() {
	let prev = read_json_object(PROXY_STATE_PATH, {});
	save_json(PROXY_STATE_PATH, { enabled: false, profileId: prev.profileId ?? null, error: null });
	chmod(PROXY_STATE_PATH, MODE_FILE_PRIVATE);
	stop_probe_daemon();
	system(INIT_SCRIPT + ' stop >/dev/null 2>&1');
	system(TPROXY_SCRIPT + ' clear >/dev/null 2>&1');
	unlink(ACTIVE_CONFIG);
	unlink(SECRET_PATH);
	return { status: '200 OK', body: sprintf('%J', proxy_status()) };
}

function select_proxy_node(profile_id, node_id) {
	let st = proxy_status();
	if (!st.running) { return {status:'409 Conflict',body:'{"error":"core_down"}'}; }
	if (profile_id && profile_id != st.profileId) {
		return start_proxy(profile_id, node_id);
	}
	let bundle = bundle_for(read_library(),st.profileId);
	let info = bundle?.nodeMap?.[node_id];
	if (!info) { return { status: '400 Bad Request', body: '{"error":"unsupported_node"}' }; }
	let secret = trim(readfile(SECRET_PATH) ?? '');
	let resp = clash_api_call(CTRL_PORT, secret, 'PUT', '/proxies/' + url_encode(SELECTOR_TAG), { name: info.tag });
	if (resp.code != 200 && resp.code != 204) {
		return { status: '502 Bad Gateway', body: '{"error":"switch_failed"}' };
	}
	// The live selector is authoritative. Boot regenerates its default from the saved state.
	let saved = read_json_object(PROXY_STATE_PATH, {});
	saved.selectedNodeId = node_id;
	saved.selectedNodeName = info.name;
	saved.error = null;
	if (!save_json(PROXY_STATE_PATH, saved)) {
		let prior = bundle.nodeMap[st.selectedNodeId];
		if (prior) { clash_api_call(CTRL_PORT,secret,'PUT','/proxies/'+url_encode(SELECTOR_TAG),{name:prior.tag}); }
		return LIBRARY_ERROR;
	}
	chmod(PROXY_STATE_PATH,MODE_FILE_PRIVATE);
	return { status: '200 OK', body: sprintf('%J', proxy_status()) };
}

// A temporary core needs only this batch. Do not duplicate the full routing policy or node list.
function probe_bundle(bundle, targets) {
	let node_map = {};
	let tags = {};
	for (let id in targets) {
		let node = bundle.nodeMap[id];
		node_map[id] = node;
		tags[node.tag] = true;
	}
	return {nodeMap:node_map, outbounds:filter(bundle.outbounds, row => tags[row.tag])};
}

function launch_probe(bundle,node_id,secret,speed) {
	stop_probe_daemon();
	let built = render_singbox_config(bundle,node_id,PROBE_CTRL_PORT,secret,true);
	if (!save_json(PROBE_CFG_PATH,built.config) || !chmod(PROBE_CFG_PATH,MODE_FILE_PRIVATE)) { return LIBRARY_ERROR; }
	system(sprintf(
		'MYOPENWRT_SPEED_PROBE=%d HOME=%s GOMEMLIMIT=11MiB GOGC=30 GOMAXPROCS=2 start-stop-daemon -S -b -m -p %s -x %s -- run -c %s >/dev/null 2>&1',
		speed ? 1 : 0, shell_quote(RUNTIME_DIR),shell_quote(PROBE_PID_PATH),SINGBOX_BIN,shell_quote(PROBE_CFG_PATH)
	));
	let ready = false;
	for (let i=0;i<8;i++) {
		if (probe_pid() && singbox_listening(PROBE_CTRL_PORT)) { ready = true; break; }
		system('sleep 1');
	}
	if (!ready) {
		stop_probe_daemon();
		return {status:'504 Gateway Timeout',body:'{"error":"core_start_timeout"}'};
	}
	return null;
}

function probe_delays(profile_id, node_id, test_url, node_ids) {
	if (!stat(SINGBOX_BIN)) {
		return { status: '503 Service Unavailable', body: '{"error":"core_unavailable"}' };
	}
	let lib = read_library();
	if (!lib) { return LIBRARY_ERROR; }
	let st = proxy_status(null,lib);
	let pid = profile_id ?? st.profileId ?? lib?.currentId;
	if (!pid || !match(pid, PROFILE_ID_RE)) {
		return { status: '400 Bad Request', body: '{"error":"no_profile"}' };
	}
	let bundle = bundle_for(lib,pid);
	if (!validate_bundle(bundle)) {
		return { status: '400 Bad Request', body: '{"error":"missing_raw_profile"}' };
	}
	let use_live = st.running && st.profileId == pid;
	let port = use_live ? CTRL_PORT : PROBE_CTRL_PORT;
	let secret = '';

	if (st.running && !use_live) { return {status:'409 Conflict',body:'{"error":"different_profile"}'}; }
	let targets = node_ids ?? (node_id ? [node_id] : sort(keys(bundle.nodeMap)));
	if (!length(targets) || (node_id && node_ids) ||
	    length(filter(targets, id => !bundle.nodeMap[id]))) { return INVALID_NODE; }
	bundle = probe_bundle(bundle,targets);
	lib = null;
	if (use_live) {
		secret = trim(readfile(SECRET_PATH) ?? '');
	} else {
		secret = random_hex(16);
		let failure = launch_probe(bundle,node_id,secret,false);
		if (failure) { return failure; }
	}

	let url_param = valid_url(test_url) ? test_url : DEFAULT_TEST_URL;
	let measured = {};
	let batch_size = MAX_PARALLEL;
	for (let offset = 0; offset < length(targets); offset += batch_size) {
		let batch = slice(targets, offset, offset + batch_size);
		let jobs = [];
		for (let nid in batch) {
			let info = bundle.nodeMap[nid];
			let path = sprintf('/proxies/%s/delay?url=%s&timeout=2200',url_encode(info.tag),url_encode(url_param));
			push(jobs,{method:'GET',nid,path});
		}
		controller_batch(port,secret,jobs);
		for (let job in jobs) {
			let d = job.data?.delay;
			measured[job.nid] = job.code == 200 && type(d) == 'int' && d >= 0 ? max(1,d) : null;
		}
	}

	if (!use_live) {
		stop_probe_daemon();
	}

	let all_delays = read_json_object(DELAYS_PATH, {});
	all_delays[pid] = { ...(type(all_delays[pid]) == 'object' ? all_delays[pid] : {}), ...measured };
	save_json(DELAYS_PATH, all_delays);
	return { status:'200 OK', body:sprintf('%J',{...proxy_status(pid,{currentId:pid}),measured}) };
}

function node_speed(body,session) {
	let id = body.jobId;
	if (!stat(SPEED_MARKER) || !stat(SINGBOX_BIN)) { return SPEED_UNAVAILABLE; }
	if (type(id)!='string' || !match(id,/^[a-f0-9]{32}$/) || type(body.requestId)!='string' || !match(body.requestId,/^[a-f0-9]{32}$/)) { return INVALID_NODE; }
	let cmd = { id, action:body.operation };
	if (cmd.action == 'start') {
		if (session) { return SPEED_BUSY; }
		if (type(body.nodeId)!='string' || !match(body.nodeId,/^local-[0-9]{1,5}$/) ||
		    type(body.profileId)!='string' || !match(body.profileId,PROFILE_ID_RE) ||
		    index([50,100,250,500],body.limit)<0 || type(body.upload)!='bool') { return INVALID_NODE; }
		let lib = read_library();
		if (!lib || body.revision !== lib.revision) { return REVISION_ERROR; }
		let profile = profile_for(lib,body.profileId);
		let bundle = bundle_for(lib,body.profileId);
		if (!profile || !validate_bundle(bundle) || !bundle.nodeMap[body.nodeId]) { return INVALID_NODE; }
		let active = read_json_object(PROXY_STATE_PATH,{});
		let live = singbox_listening(CTRL_PORT);
		if (!live && (active.enabled || singbox_listening(TPROXY_PORT))) { return SPEED_BUSY; }
		if (live && active.profileId !== body.profileId) {
			return {status:'409 Conflict',body:'{"error":"different_profile"}'};
		}
		if (live && (active.bundleRevision ?? LEGACY) !== (profile.bundleRevision ?? LEGACY)) { return REVISION_ERROR; }
		cmd.tag = bundle.nodeMap[body.nodeId].tag;
		cmd.limit = body.limit;
		cmd.upload = body.upload;
		session = { id, temporary:!live, expires:clock(true)[0]+35 };
		if (!live) {
			let failure = launch_probe(probe_bundle(bundle,[body.nodeId]),body.nodeId,random_hex(16),true);
			if (failure) { return failure; }
		}
		if (!save_json(PROBE_META_PATH,session)) { end_speed(session); return LIBRARY_ERROR; }
	} else if (!session || id !== session.id || index(['poll','cancel'],cmd.action)<0) {
		return {status:'404 Not Found',body:'{"error":"speed_expired"}'};
	}
	let secret = session.temporary ? read_json_object(PROBE_CFG_PATH,{})?.experimental?.clash_api?.secret : trim(readfile(SECRET_PATH) ?? '');
	if (!secret) { end_speed(session); return SPEED_UNAVAILABLE; }
	let job;
	try {
		job = clash_api_call(session.temporary ? PROBE_CTRL_PORT : CTRL_PORT,secret,'POST',SPEED_PATH,cmd);
	} catch (error) {
		end_speed(session);
		return SPEED_UNAVAILABLE;
	}
	if (job.code != 200 || job.data?.id !== id) {
		end_speed(session);
		return job.code == 409 ? SPEED_BUSY : SPEED_UNAVAILABLE;
	}
	if (job.data.status != 'running' || cmd.action == 'cancel') { end_speed(session); }
	return {status:'200 OK',body:sprintf('%J',job.data)};
}

export function handle_proxy_request(body) {
	ensure_dirs();
	let action = body?.action;
	if (type(action) != 'string') {
		return { status: '400 Bad Request', body: '{"error":"invalid_action"}' };
	}
	let session = speed_session();
	if (action == 'speed') { return node_speed(body,session); }
	if (session && action != 'stop') { return SPEED_BUSY; }
	if (session) { end_speed(session); }
	if (action == 'release') {
		stop_probe_daemon();
		return {status:'200 OK',body:sprintf('%J',proxy_status())};
	}
	if (action == 'start') { return start_proxy(body.profileId, body.nodeId); }
	if (action == 'stop') { return stop_proxy(); }
	if (action == 'select') {
		if (type(body.nodeId) != 'string' || !length(body.nodeId)) {
			return { status: '400 Bad Request', body: '{"error":"invalid_action"}' };
		}
		return select_proxy_node(body.profileId, body.nodeId);
	}
	if (action == 'delay') {
		let ids = body.nodeIds;
		if (ids != null && (type(ids) != 'array' || !length(ids) || length(ids)>PROBE_BATCH ||
		    length(filter(ids,id => type(id) != 'string' || !match(id,/^local-[0-9]{1,5}$/))))) {
			return { status:'400 Bad Request',body:'{"error":"invalid_action"}' };
		}
		try {
			return probe_delays(body.profileId,body.nodeId,body.testUrl,ids);
		} catch (error) {
			stop_probe_daemon();
			return {status:'503 Service Unavailable',body:'{"error":"proxy_unavailable"}'};
		}
	}
	return { status: '400 Bad Request', body: '{"error":"invalid_action"}' };
}
