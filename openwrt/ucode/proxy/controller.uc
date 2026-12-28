import * as uclient from 'uclient';
import * as uloop from 'uloop';

const CONTROLLER_TIMEOUT = 4000;
const CONTROLLER_LIMIT = 8192;
const DEFAULT_POLL_STEP_MS = 150;

export function url_encode(text) {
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

function controller_request(port, secret, job, complete) {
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
	client = uclient.new('http://127.0.0.1:' + port + job.path, null, {
		get_post_data: () => {
			if (sent || !job.payload) { return null; }
			sent = true;
			return sprintf('%J', job.payload);
		},
		data_read: () => {
			let part;
			while (length(part = client.read())) {
				if (length(buffer) + length(part) > CONTROLLER_LIMIT) {
					finish(false);
					return;
				}
				buffer += part;
			}
		},
		data_eof: () => { finish(true); },
		error: () => { finish(false); }
	});
	if (!client) { finish(false); return null; }
	client.set_timeout(CONTROLLER_TIMEOUT);
	let headers = { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' };
	if (!client.connect() || !client.request(job.method, { headers })) { finish(false); }
	return client;
}

export function controller_batch(port, secret, jobs) {
	uloop.init();
	let pending = length(jobs);
	let clients = [];
	function complete() {
		pending--;
		if (!pending) { uloop.end(); }
	}
	for (let job in jobs) { push(clients, controller_request(port, secret, job, complete)); }
	if (pending) { uloop.run(); }
	for (let client in clients) {
		if (client) { client.disconnect(); client.free(); }
	}
}

export function clash_api_call(port, secret, method, path, payload) {
	let job = { method, path, payload };
	controller_batch(port, secret, [job]);
	return job;
}

export function wait_until(predicate, timeout_ms, step_ms) {
	if (predicate()) {
		return true;
	}
	let interval = (type(step_ms) == 'int' && step_ms > 0) ? step_ms : DEFAULT_POLL_STEP_MS;
	uloop.init();
	let elapsed = 0;
	let satisfied = false;
	let timer;
	timer = uloop.timer(interval, () => {
		elapsed += interval;
		if (predicate()) {
			satisfied = true;
			uloop.end();
			return;
		}
		if (elapsed >= timeout_ms) {
			uloop.end();
			return;
		}
		timer.set(interval);
	});
	uloop.run();
	timer.cancel();
	return satisfied || predicate();
}
