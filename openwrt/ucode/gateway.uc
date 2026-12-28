#!/usr/bin/ucode
import { open, popen, readfile, stat, stdin } from 'fs';
import { connect } from 'ubus';
import { lan_trial } from '../../usr/lib/myopenwrt/configuration.uc';
import { handle_admin, wired_macs } from '../../usr/lib/myopenwrt/admin.uc';
import { handle_wan } from '../../usr/lib/myopenwrt/wan.uc';
import { timestamp } from '../../usr/lib/myopenwrt/history.uc';
import {
	fetch_remote_subscription, handle_proxy_request, proxy_status, read_library, save_library,
	sync_active_proxy_dns
} from '../../usr/lib/myopenwrt/proxy.uc';

const ACCEPT = 'application/vnd.myopenwrt.telemetry+json';
const MAX_SAMPLE_AGE = 16;
const MAX_LOGIN_BYTES = 4096;
const MAX_PROXY_BODY_BYTES = 8 * 1024 * 1024;
const MAX_WAN_BYTES = 4096;
const MAX_SETTINGS_BYTES = 98304;
const ADMIN_GET = [ '/admin/settings', '/admin/network', '/admin/system', '/admin/routes' ];
const ADMIN_POST = [ '/admin/preview', '/admin/apply', '/admin/trial', '/admin/wireless', '/admin/service', '/admin/dhcp', '/admin/password', '/admin/diagnose', '/admin/dns' ];
const WAN_ACTIONS = [ '/wan/connect', '/wan/disconnect', '/wan/reconnect', '/wan/confirm', '/wan/rollback' ];
const SESSION_SECONDS = 900;
const MAX_LOG_LINES = 300;
const DEFAULT_LOG_LINES = 250;
const SECRET_PARAM_RE = /(token|password|passwd|secret|api_key|auth_token|key)=[^&"'\t\r\n ]+/ig;
const SESSION_PATTERN = /^[0-9a-f]{32}$/;
const COOKIE_NAME = 'myopenwrt_session';
const FIRMWARE_SCRIPT = '/cgi-bin/my-openwrt';
const FIRMWARE_STATE = '/tmp/myopenwrt';
const ACCESS = { scope: 'myopenwrt', object: 'telemetry', function: 'read' };
const WRITE_ACCESS = { scope: 'myopenwrt', object: 'proxy', function: 'write' };

function reply(status, body, cookie) {
	printf('Status: %s\r\nContent-Type: application/json; charset=utf-8\r\n', status);
	if (cookie != null) {
		const secure_attr = getenv('HTTPS') == 'on' ? ' Secure;' : '';
		printf('Set-Cookie: %s=%s; Path=%s;%s HttpOnly; SameSite=Strict%s\r\n',
			COOKIE_NAME, cookie, FIRMWARE_SCRIPT, secure_attr, cookie ? '' : '; Max-Age=0');
	}
	print('Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n');
	print('Cross-Origin-Resource-Policy: same-origin\r\nX-Frame-Options: DENY\r\n\r\n');
	print(body ?? '{}');
}

function redact_log(text) {
	if (type(text) != 'string' || !length(text)) { return ''; }
	return replace(text, SECRET_PARAM_RE, '$1=***');
}

function query_param(name, fallback) {
	for (let part in split(getenv('QUERY_STRING') ?? '', '&')) {
		let pair = split(part, '=', 2);
		if (pair[0] == name && length(pair[1] ?? '')) { return pair[1]; }
	}
	return fallback;
}

function read_logs(bus) {
	let source = query_param('source', 'syslog');
	if (source != 'syslog' && source != 'kernel') {
		reply('400 Bad Request', '{"error":"invalid_log_source"}');
		return;
	}
	let requested = int(query_param('lines', '' + DEFAULT_LOG_LINES), 10);
	let limit = requested > 0 ? (requested > MAX_LOG_LINES ? MAX_LOG_LINES : requested) : DEFAULT_LOG_LINES;
	let entries = [];
	if (source == 'syslog') {
		let res = bus?.call('log', 'read', { lines: limit, stream: false, oneshot: true });
		let rows = type(res?.log) == 'array' ? res.log : [];
		let start = length(rows) > limit ? length(rows) - limit : 0;
		for (let i = start; i < length(rows); i++) {
			let item = rows[i];
			if (type(item) != 'object') { continue; }
			push(entries, {
				id: int(item.id ?? (i + 1)),
				time: int(item.time ?? 0),
				priority: int(item.priority ?? 6),
				kernel: int(item.source ?? 1) == 0,
				msg: redact_log(trim('' + (item.msg ?? '')))
			});
		}
	} else {
		let fh = popen('/bin/dmesg', 'r');
		if (!fh) {
			reply('503 Service Unavailable', '{"error":"kernel_log_unavailable"}');
			return;
		}
		let raw = fh.read('all') ?? '';
		fh.close();
		let lines = [];
		for (let row in split(raw, '\n')) {
			let text = trim(row);
			if (length(text)) { push(lines, text); }
		}
		let start = length(lines) > limit ? length(lines) - limit : 0;
		for (let i = start; i < length(lines); i++) {
			let row = lines[i];
			let m = match(row, /^\[[[:space:]]*([0-9]+(\.[0-9]+)?)\][[:space:]]*(.*)$/);
			push(entries, {
				id: i + 1,
				elapsed: m ? json(m[1]) : null,
				msg: redact_log(m ? m[3] : row)
			});
		}
	}
	reply('200 OK', sprintf('%J', {
		source,
		captured: timestamp(time()),
		entries
	}));
}

function telemetry(directory, route, bus, admin) {
	if (route == '/logs') {
		read_logs(bus ?? connect());
		return;
	}
	if (route != '/status' && route != '/usage') {
		reply('404 Not Found');
		return;
	}
	const path = directory + route + '.json';
	const raw = readfile(path);
	if (!raw) {
		reply('503 Service Unavailable', '{"error":"waiting"}');
		return;
	}
	const status_path = directory + '/status.json';
	const age = time() - (stat(status_path)?.mtime ?? 0);
	if (age < 0 || age > MAX_SAMPLE_AGE || json(readfile(status_path) ?? '{}').error) {
		reply('503 Service Unavailable', '{"error":"device_sample_unavailable"}');
		return;
	}
	if (route == '/status' && directory == FIRMWARE_STATE) {
		let parsed = json(raw);
		parsed.proxy = proxy_status();
		if (admin) {
			parsed.lanTrial = lan_trial(directory,clock(true)[0]);
			parsed.macs = wired_macs(bus, parsed.ports);
			for (let port in parsed.ports ?? []) { port.mac = parsed.macs.ports[port.name]; }
		}
		if (parsed.system && !parsed.system.rootfs) { parsed.system.rootfs = bus.call('system', 'board')?.rootfs_type; }
		reply('200 OK', sprintf('%J', parsed));
		return;
	}
	reply('200 OK', raw);
}

function lab() {
	if (getenv('REQUEST_METHOD') != 'GET') {
		reply('405 Method Not Allowed', '{}');
		return;
	}
	const directory = getenv('DOCUMENT_ROOT') + '/../state';
	const expected = trim(readfile(directory + '/authority') ?? '');
	const origin = getenv('HTTP_ORIGIN');
	if (!expected || expected != getenv('HTTP_HOST') || getenv('HTTP_ACCEPT') != ACCEPT ||
	    (origin && origin != 'http://' + expected)) {
		reply('403 Forbidden', '{}');
		return;
	}
	telemetry(directory, getenv('PATH_INFO'));
}

function ipv4(value) {
	if (!match(value ?? '', /^[0-9]{1,3}(\.[0-9]{1,3}){3}$/)) { return null; }
	let result = 0;
	for (let part in split(value, '.')) {
		let octet = int(part, 10);
		if (octet > 255) { return null; }
		result = result * 256 + octet;
	}
	return result;
}

function lan_request(bus) {
	const address = getenv('SERVER_ADDR');
	const peer = ipv4(getenv('REMOTE_ADDR'));
	const local = ipv4(address);
	const host = getenv('HTTP_HOST');
	const origin = getenv('HTTP_ORIGIN');
	const port = getenv('SERVER_PORT');
	const scheme = getenv('HTTPS') == 'on' ? 'https://' : 'http://';
	if (local == null || peer == null ||
	    (host != address && host != address + ':' + port) ||
	    (origin && origin != scheme + host)) { return false; }
	let lan = bus.call('network.interface.lan', 'status');
	for (let entry in lan?.['ipv4-address'] ?? []) {
		let mask = entry.mask;
		if (lan.up && entry.address == address && mask >= 1 && mask <= 32 &&
		    (local >> (32 - mask)) == (peer >> (32 - mask))) { return true; }
	}
	return false;
}

function allowed(bus, token) {
	return bus.call('session', 'access', { ...ACCESS, ubus_rpc_session: token })?.access == true;
}

function write_allowed(bus, token) {
	return bus.call('session', 'access', { ...WRITE_ACCESS, ubus_rpc_session: token })?.access == true;
}

function read_json_body(max_bytes) {
	const count = int(getenv('CONTENT_LENGTH') ?? '0', 10);
	if (getenv('CONTENT_TYPE') != 'application/json' || count <= 0 || count > max_bytes) {
		return null;
	}
	try {
		let body = json(stdin.read(count));
		return type(body) == 'object' ? body : null;
	} catch (e) {
		return null;
	}
}

const PROXY_REQUESTS = 24;
function proxy_write(bus,session,route) {
	let lock = open(FIRMWARE_STATE+'/proxy.lock','a',0x180);
	if (!lock || !lock.lock('xn')) { return {status:'409 Conflict',body:'{"error":"busy"}'}; }
	let limit = route == '/subscriptions' ? MAX_PROXY_BODY_BYTES : 16384;
	let body = read_json_body(limit);
	let key = getenv('HTTP_IDEMPOTENCY_KEY') ?? body?.requestId;
	if (!body || (key && (type(key) != 'string' || !match(key,SESSION_PATTERN) || key !== body.requestId))) {
		return {status:'400 Bad Request',body:'{"error":"invalid_request"}'};
	}
	if (key) {
		let sid = {ubus_rpc_session:session.ubus_rpc_session};
		let prior = bus.call('session','get',{...sid,keys:['proxyRequests']})?.values?.proxyRequests ?? [];
		if (bus.error() != null) { die('session_error'); }
		if (index(prior,key) >= 0) { return {status:'409 Conflict',body:'{"error":"duplicate_request"}'}; }
		push(prior,key);
		bus.call('session','set',{...sid,values:{proxyRequests:slice(prior,-PROXY_REQUESTS)}});
		if (bus.error() != null) { die('session_error'); }
	}
	if (route == '/subscriptions') { return save_library(body); }
	if (route == '/subscriptions/fetch') { return fetch_remote_subscription(body); }
	return handle_proxy_request(body);
}

function session_cookie() {
	for (let item in split(getenv('HTTP_COOKIE') ?? '', ';')) {
		let pair = split(trim(item), '=', 2);
		if (pair[0] == COOKIE_NAME && match(pair[1] ?? '', SESSION_PATTERN) &&
		    pair[1] != '00000000000000000000000000000000') { return pair[1]; }
	}
	return null;
}

function password_revision() {
	let meta = stat('/etc/shadow');
	return meta ? sprintf('%d:%d:%d', meta.inode, meta.mtime, meta.size) : '';
}

function login(bus) {
	const count = int(getenv('CONTENT_LENGTH') ?? '0', 10);
	if (getenv('CONTENT_TYPE') != 'application/json' || count <= 0 || count > MAX_LOGIN_BYTES) {
		reply('400 Bad Request');
		return;
	}
	let credentials;
	try {
		credentials = json(stdin.read(count));
	} catch (error) {
		reply('400 Bad Request');
		return;
	}
	if (type(credentials?.username) != 'string' || !length(credentials.username) ||
	    type(credentials?.password) != 'string' ||
	    index(credentials.username, '\x00') >= 0 || index(credentials.password, '\x00') >= 0) {
		reply('400 Bad Request');
		return;
	}
	const login = bus.call('session', 'login', {
		username: credentials.username, password: credentials.password, timeout: SESSION_SECONDS
	});
	const token = login?.ubus_rpc_session;
	if (!match(token ?? '', SESSION_PATTERN)) {
		reply('401 Unauthorized');
		return;
	}
	if (!allowed(bus, token)) {
		bus.call('session', 'destroy', { ubus_rpc_session: token });
		reply('403 Forbidden');
		return;
	}
	bus.call('session', 'set', { ubus_rpc_session: token, values: { myopenwrt: true, passwordRevision: password_revision() } });
	const previous = session_cookie();
	if (previous && previous != token) {
		bus.call('session', 'destroy', { ubus_rpc_session: previous });
	}
	reply('200 OK', sprintf('%J', { admin:credentials.username == 'root' }), token);
}

function firmware() {
	if (getenv('HTTP_ACCEPT') != ACCEPT) {
		reply('403 Forbidden');
		return;
	}
	const bus = connect();
	if (!bus) {
		reply('503 Service Unavailable');
		return;
	}
	if (!lan_request(bus)) {
		reply('403 Forbidden');
		return;
	}
	const route = getenv('PATH_INFO');
	const method = getenv('REQUEST_METHOD');
	const wan_action = index(WAN_ACTIONS, route) >= 0;
	const admin_post = index(ADMIN_POST, route) >= 0;
	const post_only = admin_post || wan_action || route == '/login' || route == '/logout' || route == '/subscriptions/fetch';
	const get_or_post = route == '/wan/config' || route == '/subscriptions' || route == '/proxy';
	if (get_or_post ? (method != 'GET' && method != 'POST') : (method != (post_only ? 'POST' : 'GET'))) {
		reply('405 Method Not Allowed');
		return;
	}
	const expected_origin = (getenv('HTTPS') == 'on' ? 'https://' : 'http://') + getenv('HTTP_HOST');
	if (method == 'POST' && getenv('HTTP_ORIGIN') != expected_origin) {
		reply('403 Forbidden');
		return;
	}
	if (route == '/login') {
		login(bus);
		return;
	}
	const token = session_cookie();
	const session = token && bus.call('session', 'list', { ubus_rpc_session: token });
	if (!session?.ubus_rpc_session) {
		reply('401 Unauthorized', '{}', '');
		return;
	}
	if (session.data?.username == 'root' && session.data?.passwordRevision !== password_revision()) {
		bus.call('session', 'destroy', { ubus_rpc_session: token });
		reply('401 Unauthorized', '{}', '');
		return;
	}
	if (!allowed(bus, token) || session.data?.myopenwrt != true) {
		reply('403 Forbidden', '{}', '');
		return;
	}
	if (route == '/logout') {
		bus.call('session', 'destroy', { ubus_rpc_session: token });
		reply('200 OK', '{}', '');
	} else if (route == '/session') {
		reply('200 OK', sprintf('%J', { admin:session.data?.username == 'root' }));
	} else if (admin_post || index(ADMIN_GET, route) >= 0) {
		let limit = route == '/admin/apply' || route == '/admin/preview' ? MAX_SETTINGS_BYTES : MAX_LOGIN_BYTES;
		let body = admin_post ? read_json_body(limit) : null;
		if (admin_post && (!body || (getenv('HTTP_IDEMPOTENCY_KEY') && body.requestId !== getenv('HTTP_IDEMPOTENCY_KEY')))) {
			reply('400 Bad Request');
			return;
		}
		let result = handle_admin(bus, session, route, body);
		if (route == '/admin/dns' && result.status == '200 OK' &&
		    index(['domain_add', 'domain_edit', 'domain_remove'], body?.action) >= 0) {
			try {
				sync_active_proxy_dns();
			} catch (e) {
				system('logger -t myopenwrt -p daemon.warn "event=sync_proxy_dns_failed" >/dev/null 2>&1');
			}
		}
		if (route == '/admin/password' && result.status == '200 OK') {
			reply(result.status, result.body, '');
		} else {
			reply(result.status, result.body);
		}
	} else if (wan_action || route == '/wan/config' || route == '/wan/status') {
		let body = method == 'POST' ? read_json_body(MAX_WAN_BYTES) : null;
		if (method == 'POST' && !body) {
			reply('400 Bad Request');
			return;
		}
		let result = handle_wan(bus, token, route, body);
		reply(result.status, result.body);
	} else if (route == '/subscriptions' && method == 'GET') {
		let lib = read_library();
		if (!lib) {
			reply('503 Service Unavailable', '{"error":"library_unavailable"}');
		} else {
			reply('200 OK', sprintf('%J', { ...lib, addresses:write_allowed(bus,token) ? lib.addresses : {}, proxy:proxy_status(null,lib) }));
		}
	} else if (route == '/proxy' && method == 'GET') {
		reply('200 OK', sprintf('%J', proxy_status()));
	} else if (method == 'POST') {
		if (!write_allowed(bus, token)) {
			reply('403 Forbidden');
			return;
		}
		let result;
		try { result = proxy_write(bus,session,route); }
		catch (error) { result = {status:'503 Service Unavailable',body:'{"error":"proxy_unavailable"}'}; }
		reply(result.status, result.body);
	} else if (route == '/logs' && method == 'GET') {
		read_logs(bus);
	} else {
		telemetry(FIRMWARE_STATE, route, bus, session.data?.username == 'root');
	}
}

if (getenv('SCRIPT_NAME') == FIRMWARE_SCRIPT) {
	firmware();
} else if (getenv('SCRIPT_NAME') == '/cgi-bin/telemetry') {
	lab();
} else {
	reply('404 Not Found');
}
