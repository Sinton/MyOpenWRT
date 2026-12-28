#!/usr/bin/ucode
import { chmod, readfile, stat, unlink, writefile } from 'fs';
import { save_json } from './history.uc';
import { clash_api_call, controller_batch, url_encode, wait_until } from './proxy/controller.uc';
import {
	MIXED_PORT, parse_dhcp_domains, probe_bundle as build_probe_bundle, render_singbox_config,
	SELECTOR_TAG, shell_quote, TPROXY_PORT, validate_bundle
} from './proxy/config.uc';
import {
	bundle_for_at, DEFAULT_TEST_URL, ensure_proxy_dirs, fetch_remote_subscription_at,
	INVALID_NODE, LEGACY, LIBRARY_ERROR, MAX_PARALLEL, MODE_FILE_PRIVATE, PROBE_BATCH,
	profile_for, PROFILE_ID_RE, random_hex, read_json_object, read_library_at,
	REVISION_ERROR, save_library_at, valid_url
} from './proxy/library.uc';

export function probe_bundle(bundle, targets) {
	return build_probe_bundle(bundle, targets);
}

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
const PROBE_META_PATH = RUNTIME_DIR + '/probe-daemon.meta';
const SPEED_PATH = '/proxies/myopenwrt-speed';
const SPEED_MARKER = '/usr/share/myopenwrt/node-speed-v1';
const SPEED_BUSY = { status: '409 Conflict', body: '{"error":"busy"}' };
const SPEED_UNAVAILABLE = { status: '503 Service Unavailable', body: '{"error":"speed_unavailable"}' };
const TPROXY_OWNED_PATH = RUNTIME_DIR + '/tproxy-owned';
const TPROXY_READY_PATH = TPROXY_OWNED_PATH + '.ready';
const SINGBOX_BIN = '/usr/bin/sing-box';
const TPROXY_SCRIPT = '/usr/lib/myopenwrt/tproxy.sh';
const INIT_SCRIPT = '/etc/init.d/myopenwrt-proxy';
const CN_PATH = '/usr/share/myopenwrt/geoip-cn.srs';
const DHCP_CONFIG_PATH = '/etc/config/dhcp';

function local_domains() {
	return parse_dhcp_domains(readfile(DHCP_CONFIG_PATH) ?? '');
}

const CTRL_PORT = 19090;
const PROBE_CTRL_PORT = 19091;
const POLL_STEP_MS = 150;
const STOP_TIMEOUT_MS = 8000;
const PROBE_START_TIMEOUT_MS = 8000;
const CORE_START_TIMEOUT_MS = 16000;

const PATHS = {
	persistDir: PERSIST_DIR,
	profilesDir: PROFILES_DIR,
	libraryPath: LIBRARY_PATH,
	proxyStatePath: PROXY_STATE_PATH,
	runtimeDir: RUNTIME_DIR,
	delaysPath: DELAYS_PATH
};

function ensure_dirs() {
	ensure_proxy_dirs(PATHS);
}

export function read_library() {
	return read_library_at(PATHS);
}

export function fetch_remote_subscription(body) {
	return fetch_remote_subscription_at(PATHS, body);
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

function bundle_for(lib, id) {
	return bundle_for_at(PROFILES_DIR, lib, id);
}

function probe_pid() {
	let pid = trim(readfile(PROBE_PID_PATH) ?? '');
	if (!match(pid, /^[1-9][0-9]*$/)) { return null; }
	let argv = split(readfile('/proc/' + pid + '/cmdline') ?? '', '\x00');
	return index(argv, PROBE_CFG_PATH) >= 0 && index(argv, 'run') >= 0 ? pid : null;
}

function probe_memory(pid) {
	if (!pid) { return null; }
	let rss = match(readfile('/proc/' + pid + '/status') ?? '', /VmRSS:[[:space:]]+([0-9]+)/);
	return rss ? int(rss[1]) : null;
}

export function proxy_status(preferred_pid, library) {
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
		probing: !!probe,
		probeMemoryKiB: probe_memory(probe),
		probeBatch: PROBE_BATCH,
		delayProfileId: delay_pid,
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

// All controller calls use the authenticated, loopback-only controller.
// The CGI write lock serializes starts. The job lease spans polling requests.
function speed_session() {
	let session = read_json_object(PROBE_META_PATH, null);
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
	return save_library_at(PATHS, incoming, proxy_status);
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
	let bundle = bundle_for(boot_lib, state.profileId);
	state.bundleRevision = profile_for(boot_lib, state.profileId)?.bundleRevision ?? LEGACY;
	if (!validate_bundle(bundle)) { return false; }
	let secret = trim(readfile(SECRET_PATH) ?? '') || random_hex(16);
	writefile(SECRET_PATH, secret + '\n');
	chmod(SECRET_PATH, MODE_FILE_PRIVATE);
	let built = render_singbox_config(bundle, state.selectedNodeId, CTRL_PORT, secret, false, CN_PATH, local_domains());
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
	wait_until(() => (
		!singbox_listening(TPROXY_PORT) &&
		!singbox_listening(CTRL_PORT) &&
		system('pidof sing-box >/dev/null 2>&1') != 0
	), STOP_TIMEOUT_MS, POLL_STEP_MS);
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
	let profile = profile_for(lib, pid);
	if (!profile) { return { status: '404 Not Found', body: '{"error":"unknown_profile"}' }; }
	let bundle = bundle_for(lib, pid);
	if (!validate_bundle(bundle)) {
		return { status: '400 Bad Request', body: '{"error":"missing_raw_profile"}' };
	}
	if (!bundle.nodeMap[node_id ?? profile.selected]) { return INVALID_NODE; }
	// Stop any running sing-box instance before running `sing-box check` so two Go heaps never overlap on 128 MiB RAM.
	stop_probe_daemon();
	wait_singbox_stopped();
	let secret = random_hex(16);
	let built = render_singbox_config(bundle, node_id ?? profile.selected, CTRL_PORT, secret, false, CN_PATH, local_domains());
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
	let started = wait_until(() => (
		singbox_listening(TPROXY_PORT) &&
		singbox_listening(CTRL_PORT) &&
		tproxy_active()
	), CORE_START_TIMEOUT_MS, POLL_STEP_MS);
	if (started) {
		return { status: '200 OK', body: sprintf('%J', proxy_status()) };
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
	if (!st.running) { return { status: '409 Conflict', body: '{"error":"core_down"}' }; }
	if (profile_id && profile_id != st.profileId) {
		return start_proxy(profile_id, node_id);
	}
	let bundle = bundle_for(read_library(), st.profileId);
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
		if (prior) { clash_api_call(CTRL_PORT, secret, 'PUT', '/proxies/' + url_encode(SELECTOR_TAG), { name: prior.tag }); }
		return LIBRARY_ERROR;
	}
	chmod(PROXY_STATE_PATH, MODE_FILE_PRIVATE);
	return { status: '200 OK', body: sprintf('%J', proxy_status()) };
}

function launch_probe(bundle, node_id, secret, speed) {
	stop_probe_daemon();
	let built = render_singbox_config(bundle, node_id, PROBE_CTRL_PORT, secret, true, CN_PATH);
	if (!save_json(PROBE_CFG_PATH, built.config) || !chmod(PROBE_CFG_PATH, MODE_FILE_PRIVATE)) { return LIBRARY_ERROR; }
	system(sprintf(
		'MYOPENWRT_SPEED_PROBE=%d HOME=%s GOMEMLIMIT=11MiB GOGC=30 GOMAXPROCS=2 start-stop-daemon -S -b -m -p %s -x %s -- run -c %s >/dev/null 2>&1',
		speed ? 1 : 0, shell_quote(RUNTIME_DIR), shell_quote(PROBE_PID_PATH), SINGBOX_BIN, shell_quote(PROBE_CFG_PATH)
	));
	let ready = wait_until(() => (probe_pid() && singbox_listening(PROBE_CTRL_PORT)), PROBE_START_TIMEOUT_MS, POLL_STEP_MS);
	if (!ready) {
		stop_probe_daemon();
		return { status: '504 Gateway Timeout', body: '{"error":"core_start_timeout"}' };
	}
	return null;
}

function probe_delays(profile_id, node_id, test_url, node_ids) {
	if (!stat(SINGBOX_BIN)) {
		return { status: '503 Service Unavailable', body: '{"error":"core_unavailable"}' };
	}
	let lib = read_library();
	if (!lib) { return LIBRARY_ERROR; }
	let st = proxy_status(null, lib);
	let pid = profile_id ?? st.profileId ?? lib?.currentId;
	if (!pid || !match(pid, PROFILE_ID_RE)) {
		return { status: '400 Bad Request', body: '{"error":"no_profile"}' };
	}
	let bundle = bundle_for(lib, pid);
	if (!validate_bundle(bundle)) {
		return { status: '400 Bad Request', body: '{"error":"missing_raw_profile"}' };
	}
	let use_live = st.running && st.profileId == pid;
	let port = use_live ? CTRL_PORT : PROBE_CTRL_PORT;
	let secret = '';

	if (st.running && !use_live) { return { status: '409 Conflict', body: '{"error":"different_profile"}' }; }
	let targets = node_ids ?? (node_id ? [node_id] : sort(keys(bundle.nodeMap)));
	if (!length(targets) || (node_id && node_ids) ||
	    length(filter(targets, id => !bundle.nodeMap[id]))) { return INVALID_NODE; }
	bundle = probe_bundle(bundle, targets);
	lib = null;
	if (use_live) {
		secret = trim(readfile(SECRET_PATH) ?? '');
	} else {
		secret = random_hex(16);
		let failure = launch_probe(bundle, node_id, secret, false);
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
			let path = sprintf('/proxies/%s/delay?url=%s&timeout=2200', url_encode(info.tag), url_encode(url_param));
			push(jobs, { method: 'GET', nid, path });
		}
		controller_batch(port, secret, jobs);
		for (let job in jobs) {
			let d = job.data?.delay;
			measured[job.nid] = job.code == 200 && type(d) == 'int' && d >= 0 ? max(1, d) : null;
		}
	}

	if (!use_live) {
		stop_probe_daemon();
	}

	let all_delays = read_json_object(DELAYS_PATH, {});
	all_delays[pid] = { ...(type(all_delays[pid]) == 'object' ? all_delays[pid] : {}), ...measured };
	save_json(DELAYS_PATH, all_delays);
	return { status: '200 OK', body: sprintf('%J', { ...proxy_status(pid, { currentId: pid }), measured }) };
}

function node_speed(body, session) {
	let id = body.jobId;
	if (!stat(SPEED_MARKER) || !stat(SINGBOX_BIN)) { return SPEED_UNAVAILABLE; }
	if (type(id) != 'string' || !match(id, /^[a-f0-9]{32}$/) || type(body.requestId) != 'string' || !match(body.requestId, /^[a-f0-9]{32}$/)) { return INVALID_NODE; }
	let cmd = { id, action: body.operation };
	if (cmd.action == 'start') {
		if (session) { return SPEED_BUSY; }
		if (type(body.nodeId) != 'string' || !match(body.nodeId, /^local-[0-9]{1,5}$/) ||
		    type(body.profileId) != 'string' || !match(body.profileId, PROFILE_ID_RE) ||
		    index([50, 100, 250, 500], body.limit) < 0 || type(body.upload) != 'bool') { return INVALID_NODE; }
		let lib = read_library();
		if (!lib || body.revision !== lib.revision) { return REVISION_ERROR; }
		let profile = profile_for(lib, body.profileId);
		let bundle = bundle_for(lib, body.profileId);
		if (!profile || !validate_bundle(bundle) || !bundle.nodeMap[body.nodeId]) { return INVALID_NODE; }
		let active = read_json_object(PROXY_STATE_PATH, {});
		let live = singbox_listening(CTRL_PORT);
		if (!live && (active.enabled || singbox_listening(TPROXY_PORT))) { return SPEED_BUSY; }
		if (live && active.profileId !== body.profileId) {
			return { status: '409 Conflict', body: '{"error":"different_profile"}' };
		}
		if (live && (active.bundleRevision ?? LEGACY) !== (profile.bundleRevision ?? LEGACY)) { return REVISION_ERROR; }
		cmd.tag = bundle.nodeMap[body.nodeId].tag;
		cmd.limit = body.limit;
		cmd.upload = body.upload;
		session = { id, temporary: !live, expires: clock(true)[0] + 35 };
		if (!live) {
			let failure = launch_probe(probe_bundle(bundle, [body.nodeId]), body.nodeId, random_hex(16), true);
			if (failure) { return failure; }
		}
		if (!save_json(PROBE_META_PATH, session)) { end_speed(session); return LIBRARY_ERROR; }
	} else if (!session || id !== session.id || index(['poll', 'cancel'], cmd.action) < 0) {
		return { status: '404 Not Found', body: '{"error":"speed_expired"}' };
	}
	let secret = session.temporary ? read_json_object(PROBE_CFG_PATH, {})?.experimental?.clash_api?.secret : trim(readfile(SECRET_PATH) ?? '');
	if (!secret) { end_speed(session); return SPEED_UNAVAILABLE; }
	let job;
	try {
		job = clash_api_call(session.temporary ? PROBE_CTRL_PORT : CTRL_PORT, secret, 'POST', SPEED_PATH, cmd);
	} catch (error) {
		end_speed(session);
		return SPEED_UNAVAILABLE;
	}
	if (job.code != 200 || job.data?.id !== id) {
		end_speed(session);
		return job.code == 409 ? SPEED_BUSY : SPEED_UNAVAILABLE;
	}
	if (job.data.status != 'running' || cmd.action == 'cancel') { end_speed(session); }
	return { status: '200 OK', body: sprintf('%J', job.data) };
}

export function sync_active_proxy_dns() {
	let st = proxy_status();
	if (!st.running || !st.profileId) { return true; }
	return start_proxy(st.profileId, st.selectedNodeId)?.status == '200 OK';
}

export function handle_proxy_request(body) {
	ensure_dirs();
	let action = body?.action;
	if (type(action) != 'string') {
		return { status: '400 Bad Request', body: '{"error":"invalid_action"}' };
	}
	let session = speed_session();
	if (action == 'speed') { return node_speed(body, session); }
	if (session && action != 'stop') { return SPEED_BUSY; }
	if (session) { end_speed(session); }
	if (action == 'release') {
		stop_probe_daemon();
		return { status: '200 OK', body: sprintf('%J', proxy_status()) };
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
		if (ids != null && (type(ids) != 'array' || !length(ids) || length(ids) > PROBE_BATCH ||
		    length(filter(ids, id => type(id) != 'string' || !match(id, /^local-[0-9]{1,5}$/))))) {
			return { status: '400 Bad Request', body: '{"error":"invalid_action"}' };
		}
		try {
			return probe_delays(body.profileId, body.nodeId, body.testUrl, ids);
		} catch (error) {
			stop_probe_daemon();
			return { status: '503 Service Unavailable', body: '{"error":"proxy_unavailable"}' };
		}
	}
	return { status: '400 Bad Request', body: '{"error":"invalid_action"}' };
}
