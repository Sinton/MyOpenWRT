import { chmod, lsdir, mkdir, open, readfile, stat, unlink } from 'fs';
import * as uclient from 'uclient';
import * as uloop from 'uloop';
import { save_json } from '../history.uc';
import { validate_bundle } from './config.uc';

export const MAX_LIBRARY_BYTES = 8 * 1024 * 1024;
export const PROBE_BATCH = 8;
export const MAX_PARALLEL = 4;
export const LEGACY = 0;
export const DEFAULT_TEST_URL = 'https://www.gstatic.com/generate_204';
export const LIBRARY_ERROR = { status: '503 Service Unavailable', body: '{"error":"library_unavailable"}' };
export const INVALID_NODE = { status: '400 Bad Request', body: '{"error":"unsupported_node"}' };
export const REVISION_ERROR = { status: '409 Conflict', body: '{"error":"revision_conflict"}' };
export const PROFILE_ID_RE = /^[0-9a-f-]{36}$/;

export const MODE_DIR_PRIVATE = 0x1c0;
export const MODE_FILE_PRIVATE = 0x180;

// Providers may negotiate YAML by User-Agent yet label it as HTML.
const SUBSCRIPTION_HEADERS = {
	'User-Agent': 'Clash.Meta/1.19.0',
	'Accept': 'text/yaml, application/yaml, application/json, text/plain, */*',
	'Accept-Encoding': 'identity'
};
const CLASH_FIELD = /(^|\n|\{|,)[ \t]*["']?(proxies|proxy-providers)["']?[ \t]*:/;
const HTML_MARKUP = /<(html|head|body|script|!doctype[[:space:]]+html)([[:space:]]|>)/i;
const MAX_FETCH_BYTES = 2 * 1024 * 1024;
const MAX_PROFILES = 100;
const SAFE_URL_RE = /^https?:\/\/[][A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$/;
const USAGE_KEYS = { upload: 9007199254740991, download: 9007199254740991, total: 9007199254740991, expire: 253402300799 };

export function ensure_proxy_dirs(paths) {
	mkdir(paths.persistDir, MODE_DIR_PRIVATE);
	mkdir(paths.profilesDir, MODE_DIR_PRIVATE);
	mkdir(paths.runtimeDir, MODE_DIR_PRIVATE);
}

export function random_hex(bytes) {
	let file = open('/dev/urandom', 'r');
	if (!file) { die('random_unavailable'); }
	let data = file.read(bytes);
	file.close();
	if (length(data) != bytes) { die('random_unavailable'); }
	let result = '';
	for (let i = 0; i < bytes; i++) { result += sprintf('%02x', ord(data, i)); }
	return result;
}

export function read_json_object(path, fallback) {
	try {
		let raw = readfile(path);
		if (!raw) { return fallback; }
		let parsed = json(raw);
		return type(parsed) == 'object' ? parsed : fallback;
	} catch (e) {
		return fallback;
	}
}

export function valid_url(value) {
	if (type(value) != 'string' || length(value) < 10 || length(value) > 4096) { return false; }
	if (index(value, '\x00') >= 0 || match(value, SAFE_URL_RE)?.[0] !== value || index(value, "'") >= 0) { return false; }
	let rest = replace(value, /^https?:\/\//, '');
	let authority = split(rest, '/')[0];
	if (!length(authority) || index(authority, '@') >= 0) { return false; }
	return true;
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

export function profile_for(lib, id) {
	for (let profile in lib?.profiles ?? []) {
		if (profile.id === id) { return profile; }
	}
	return null;
}

export function bundle_file_at(profiles_dir, id, version) {
	if (type(id) != 'string' || length(id) != 36 || match(id, PROFILE_ID_RE)?.[0] !== id) { return null; }
	let suffix = type(version) == 'int' && version > LEGACY ? '.' + version : '';
	return profiles_dir + '/' + id + suffix + '.json';
}

export function bundle_for_at(profiles_dir, lib, id) {
	let profile = profile_for(lib, id);
	let path = profile ? bundle_file_at(profiles_dir, id, profile.bundleRevision) : null;
	return path ? read_json_object(path, null) : null;
}

export function read_library_at(paths) {
	ensure_proxy_dirs(paths);
	let st = stat(paths.libraryPath);
	if (!st) {
		return { revision: 0, profiles: [], currentId: null, addresses: {} };
	}
	if (st.size > MAX_LIBRARY_BYTES) { return null; }
	let lib = read_json_object(paths.libraryPath, null);
	return validate_library(lib) ? lib : null;
}

// Publish the new index only after every referenced private bundle is complete.
export function save_library_at(paths, incoming, status_fn) {
	ensure_proxy_dirs(paths);
	if (!validate_library(incoming)) { return { status: '400 Bad Request', body: '{"error":"invalid_library"}' }; }
	let current = read_library_at(paths);
	if (!current) { return LIBRARY_ERROR; }
	if (incoming.revision !== current.revision) { return REVISION_ERROR; }
	let clean = { revision: current.revision + 1, profiles: incoming.profiles, currentId: incoming.currentId, addresses: incoming.addresses };
	let retained = {};
	let staged = [];
	let delays = read_json_object(paths.delaysPath, {});
	let state = read_json_object(paths.proxyStatePath, {});
	let active = state.enabled ? profile_for(clean, state.profileId) : null;
	if (state.enabled && !active) { return { status: '409 Conflict', body: '{"error":"active_profile"}' }; }
	for (let profile in clean.profiles) {
		let id = profile.id;
		let old = profile_for(current, id);
		let bundle = incoming.compiledProfiles?.[id];
		profile.bundleRevision = old?.bundleRevision ?? LEGACY;
		if (bundle) {
			if (!bundle.nodeMap[profile.selected]) { return INVALID_NODE; }
			profile.bundleRevision = clean.revision;
			delete delays[id];
		} else if (old && (profile.updated !== old.updated || old.source !== profile.source || current.addresses[id] !== clean.addresses[id])) {
			return { status: '400 Bad Request', body: '{"error":"no_supported_nodes"}' };
		}
		let file = bundle_file_at(paths.profilesDir, id, profile.bundleRevision);
		retained[file] = true;
		if (bundle) { push(staged, { file, bundle }); }
	}
	if (length(sprintf('%J', clean)) >= MAX_LIBRARY_BYTES) {
		return { status: '413 Payload Too Large', body: '{"error":"too_large"}' };
	}
	let published = true;
	for (let entry in staged) {
		if (!save_json(entry.file, entry.bundle) || !chmod(entry.file, MODE_FILE_PRIVATE)) {
			published = false;
			break;
		}
	}
	if (!published || !save_json(paths.libraryPath, clean)) {
		for (let entry in staged) { unlink(entry.file); unlink(entry.file + '.next'); }
		unlink(paths.libraryPath + '.next');
		return LIBRARY_ERROR;
	}
	chmod(paths.libraryPath, MODE_FILE_PRIVATE);
	for (let entry in lsdir(paths.profilesDir) ?? []) {
		let path = paths.profilesDir + '/' + entry;
		if (match(entry, /^[0-9a-f-]{36}(\.[0-9]+)?\.json$/) && !retained[path]) { unlink(path); }
	}
	for (let id in delays) {
		if (!profile_for(clean, id)) { delete delays[id]; }
	}
	if (stat(paths.delaysPath)) { save_json(paths.delaysPath, delays); }
	return { status: '200 OK', body: sprintf('%J', { revision: clean.revision, proxy: status_fn(null, clean) }) };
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

export function fetch_remote_subscription_at(paths, body) {
	ensure_proxy_dirs(paths);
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
	if (!cl.connect() || !cl.request('GET', { headers: SUBSCRIPTION_HEADERS })) {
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
	if (substr(content, 0, 3) == '\xef\xbb\xbf') { content = substr(content, 3); }
	let ctype = lc(trim(split(resp_headers?.['content-type'] ?? '', ';')[0]));
	let html = ctype == 'text/html' || ctype == 'application/xhtml+xml';
	if (!length(trim(content)) || lc(resp_headers?.['content-encoding'] ?? 'identity') != 'identity') {
		return { status: '400 Bad Request', body: '{"error":"unsupported_content"}' };
	}
	if (match(content, HTML_MARKUP)) {
		return { status: '400 Bad Request', body: '{"error":"subscription_webpage"}' };
	}
	if (html && !match(content, CLASH_FIELD)) {
		return { status: '400 Bad Request', body: '{"error":"unsupported_content"}' };
	}
	return {
		status: '200 OK',
		body: sprintf('%J', { content, usage: parse_userinfo(resp_headers?.['subscription-userinfo']) })
	};
}
