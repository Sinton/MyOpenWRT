import { readfile, rename, writefile } from 'fs';

export const SAMPLE_SECONDS = 4;
const RECENT = 300;
const WINDOWS = { '300': 1, '3600': 15, '86400': 300 };
const MAX_INTERVAL = 15;
const DAYS = 32;
const MIN_CALENDAR_YEAR = 2024;

export function date_at(epoch, utc) {
	let fields = utc ? gmtime(epoch) : localtime(epoch);
	return sprintf('%04d-%02d-%02d', fields.year, fields.mon, fields.mday);
}

export function timestamp(epoch) {
	let fields = gmtime(epoch);
	return sprintf('%sT%02d:%02d:%02dZ', date_at(epoch, true), fields.hour, fields.min, fields.sec);
}

export function save_json(path, value) {
	let temporary = path + '.next';
	let serialized = sprintf('%J\n', value);
	let changed = writefile(temporary, serialized);
	return changed == length(serialized) && rename(temporary, path);
}

export function load_usage(path) {
	try {
		let raw = readfile(path);
		let value = raw ? json(raw) : null;
		return type(value) == 'object' ? value : {};
	} catch (error) {
		warn('Ignoring a damaged usage checkpoint\n');
		return {};
	}
}

export function history_windows() {
	let points = {};
	for (let seconds in WINDOWS) {
		points[seconds] = [];
	}
	return points;
}

export function record(points, sample, wall, restarted) {
	let port_rates = {};
	for (let port in sample.ports) {
		port_rates[port.name] = [port.receive, port.transmit];
	}
	for (let seconds, step in WINDOWS) {
		let window = points[seconds];
		if (length(window) && window[-1].at >= wall) {
			window = points[seconds] = [];
		}
		while (length(window) && window[0].at < wall - int(seconds)) {
			shift(window);
		}
		let gaps = restarted ? keys(port_rates) : [];
		if (length(window) && int(window[-1].at / step) == int(wall / step)) {
			let previous = pop(window).point;
			for (let name, values in previous.ports) {
				if (values[0] == null || name in previous.gaps) {
					if (!(name in gaps)) { push(gaps, name); }
				}
			}
		}
		push(window, { at: wall, point: { time: sample.captured, ports: port_rates, gaps } });
	}
}

export function attach_history(sample, points) {
	let recent = points[RECENT + ''];
	let older = {};
	for (let seconds in WINDOWS) {
		if (int(seconds) == RECENT) { continue; }
		older[seconds] = map(filter(points[seconds], (item) => item.at < recent[0].at), (item) => item.point);
	}
	sample.history = map(recent, (item) => item.point);
	sample.older = older;
}

export function differences(previous, current) {
	if (!previous) { return null; }
	let interval = current.elapsed - previous.elapsed;
	let wall_seconds = current.wall - previous.wall;
	let ticks = current.cpu[0] - previous.cpu[0];
	let idle = current.cpu[1] - previous.cpu[1];
	if (interval <= 0 || interval > MAX_INTERVAL || wall_seconds <= 0 || wall_seconds > MAX_INTERVAL ||
	    ticks <= 0 || idle < 0 || idle > ticks) {
		return null;
	}
	current.sample.cpu = int(1000 * (ticks - idle) / ticks + 0.5) / 10.0;
	let earlier_by_name = {};
	for (let p in previous.sample.ports) {
		earlier_by_name[p.name] = p;
	}
	let deltas = {};
	for (let port in current.sample.ports) {
		let earlier = earlier_by_name[port.name];
		if (!earlier || !port.speed || earlier.speed != port.speed || earlier.up != port.up || earlier.down != port.down) {
			continue;
		}
		let receive = port.rx - earlier.rx;
		let transmit = port.tx - earlier.tx;
		if (receive < 0 || transmit < 0) { continue; }
		port.receive = int(receive * 8 / interval + 0.5);
		port.transmit = int(transmit * 8 / interval + 0.5);
		deltas[port.name] = [receive, transmit];
	}
	return deltas;
}

function add_usage(days, day, name, receive, transmit, seconds) {
	if (!seconds) { return; }
	days[day] ??= {};
	let row = days[day][name] ??= { day, port: name, receive: 0, transmit: 0, seconds: 0 };
	row.receive += receive;
	row.transmit += transmit;
	row.seconds += seconds;
}

function cutoff_date(wall) {
	let today = localtime(wall);
	today.mday -= DAYS - 1;
	today.hour = 12;
	return date_at(timelocal(today));
}

export function record_usage(days, since, wall, deltas) {
	if (!deltas || !length(keys(deltas)) || localtime(wall).year < MIN_CALENDAR_YEAR) { return false; }
	let first = date_at(since);
	let last = date_at(wall);
	let split = wall;
	if (first != last) {
		split = since + 1;
		while (split < wall && date_at(split) == first) { split++; }
	}
	let seconds = wall - since;
	let first_seconds = split - since;
	for (let name, pair in deltas) {
		let first_rx = int(pair[0] * first_seconds / seconds);
		let first_tx = int(pair[1] * first_seconds / seconds);
		add_usage(days, first, name, first_rx, first_tx, first_seconds);
		add_usage(days, last, name, pair[0] - first_rx, pair[1] - first_tx, seconds - first_seconds);
	}
	// Calculate the calendar cutoff at local noon to avoid DST edges at midnight.
	let cutoff = cutoff_date(wall);
	for (let date in keys(days)) {
		if (date < cutoff || date > last) { delete days[date]; }
	}
	return true;
}

export function usage_response(days, wall) {
	let today = date_at(wall);
	let cutoff = cutoff_date(wall);
	let items = [];
	for (let day in reverse(sort(keys(days)))) {
		if (day >= cutoff && day <= today) {
			push(items, ...values(days[day]));
		}
	}
	return { today, days: items };
}
