import { readfile } from 'fs';
import { connect } from 'ubus';
import * as loop from 'uloop';
import {
	SAMPLE_SECONDS, attach_history, differences, history_windows, load_usage,
	record, record_usage, save_json, timestamp, usage_response
} from './history.uc';

const PORTS = ['wan', 'lan1', 'lan2'];
const MAX_EVENTS = 16;
const CHECKPOINT_SECONDS = 15 * 60;
const SECOND_MS = 1000;
const SIGTERM = 15;
const DOWNSTREAM_BE3600_PRO = 'be3600-pro';
const DHCP_LEASES_PATH = '/tmp/dhcp.leases';
const root = ARGV[0];
if (!root) { die('Missing monitoring state directory\n'); }
const checkpoint_path = ARGV[1] ?? root + '/daily.json';
const bus = connect();
if (!bus) { die('Cannot connect to ubus\n'); }
const points = history_windows();
const events = [];
let previous = null;
let days = load_usage(checkpoint_path);
let last_checkpoint = null;
let dirty = false;
let failed = false;

function number_file(path) {
	let text = readfile(path);
	if (text == null || !match(trim(text), /^[0-9]+$/)) {
		die('Missing or invalid interface counter\n');
	}
	return int(text);
}

function port_state(name) {
	let path = '/sys/class/net/' + name + '/';
	let state = readfile(path + 'operstate');
	if (state == null) { die('Interface is unavailable\n'); }
	let connected = trim(state) == 'up';
	return {
		name: uc(name),
		speed: connected ? number_file(path + 'speed') : 0,
		duplex: connected ? trim(readfile(path + 'duplex') ?? 'none') : 'none',
		up: number_file(path + 'carrier_up_count'),
		down: number_file(path + 'carrier_down_count'),
		rxErrors: number_file(path + 'statistics/rx_errors'),
		txErrors: number_file(path + 'statistics/tx_errors'),
		rx: number_file(path + 'statistics/rx_bytes'),
		tx: number_file(path + 'statistics/tx_bytes'),
		receive: null, transmit: null,
	};
}

function cpu_ticks() {
	let row = split(readfile('/proc/stat') ?? '', '\n')[0];
	let columns = split(trim(row), / +/);
	if (length(columns) < 9 || columns[0] != 'cpu') { die('CPU counters are unavailable\n'); }
	let counters = map(slice(columns, 1, 9), (value) => int(value));
	let total = 0;
	for (let value in counters) { total += value; }
	return [total, counters[3] + counters[4]];
}

function detect_downstream(wall) {
	let leases = readfile(DHCP_LEASES_PATH);
	if (!leases) { return null; }
	for (let line in split(leases, '\n')) {
		let cols = split(trim(line), /[[:space:]]+/);
		if (length(cols) < 4) { continue; }
		let expiry = int(cols[0]);
		if (expiry > 0 && expiry < wall) { continue; }
		let host = lc(cols[3]);
		if (match(host, /^miwifi-(rn04|rd15|rn06)$/) || match(host, /be[-_]?3600/)) {
			return DOWNSTREAM_BE3600_PRO;
		}
	}
	return null;
}

function observe() {
	let board = bus.call('system', 'board');
	let info = bus.call('system', 'info');
	let wan = bus.call('network.interface.wan', 'status');
	let elapsed = json(split(readfile('/proc/uptime') ?? '0', ' ')[0]);
	let wall = time();
	let memory = info?.memory;
	if (!board?.release?.version || !memory?.total || memory.available == null || elapsed <= 0) {
		die('System status is unavailable\n');
	}
	let sample = {
		captured: timestamp(wall), uptime: int(elapsed), version: board.release.version,
		system: {
			hostname: board.hostname, kernel: board.kernel, model: board.model, processor: board.system,
			target: board.release.target, revision: board.release.revision, rootfs: board.rootfs_type,
		},
		memoryTotal: memory.total, memoryAvailable: memory.available, cpu: null,
		load: json(split(readfile('/proc/loadavg') ?? '0', ' ')[0]),
		protocol: uc(wan?.proto || '未知'), wanUp: wan?.up == true,
		ports: map(PORTS, port_state), events,
	};
	let downstream = detect_downstream(wall);
	if (downstream) {
		sample.downstream = downstream;
	}
	return { wall, elapsed, cpu: cpu_ticks(), sample };
}

function update_events(before, current) {
	if (!before) { return; }
	for (let index, port in current.sample.ports) {
		let earlier = before.sample.ports[index];
		if (earlier.up != port.up || earlier.down != port.down || earlier.speed != port.speed) {
			unshift(events, { elapsed: current.elapsed, port: port.name, connected: port.speed > 0 });
		}
	}
	while (length(events) > MAX_EVENTS) { pop(events); }
}

function checkpoint(elapsed) {
	if (!dirty) { return; }
	last_checkpoint = elapsed;
	if (save_json(checkpoint_path, days)) {
		dirty = false;
	} else {
		warn('Cannot save daily usage checkpoint\n');
	}
}

function collect() {
	try {
		let now = observe();
		let deltas = differences(previous, now);
		update_events(previous, now);
		if (deltas && record_usage(days, previous.wall, now.wall, deltas)) { dirty = true; }
		record(points, now.sample, now.wall, !deltas);
		attach_history(now.sample, points);
		previous = now;
		last_checkpoint ??= now.elapsed;
		if (now.elapsed - last_checkpoint >= CHECKPOINT_SECONDS) {
			checkpoint(now.elapsed);
		}
		if (!save_json(root + '/usage.json', usage_response(days, now.wall)) ||
		    !save_json(root + '/status.json', now.sample)) {
			die('Cannot publish monitoring status\n');
		}
		failed = false;
	} catch (error) {
		previous = null;
		if (!failed) {
			warn('Device telemetry temporarily unavailable: ' + error.message + '\n');
			save_json(root + '/status.json', { error: 'device_sample_unavailable' });
		}
		failed = true;
	}
}

loop.init();
let termination = loop.signal(SIGTERM, () => loop.end());
let ticker;
function tick() {
	collect();
	ticker.set(SAMPLE_SECONDS * SECOND_MS);
}
ticker = loop.timer(0, tick);
loop.run();
checkpoint(previous?.elapsed ?? 0);
