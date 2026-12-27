import { open, readfile, rename, stat, unlink } from 'fs';

const FORMAT = 'myopenwrt-network-v1';
const TRIAL = '/lan-trial.json';
const WAIT = 120;
const GRACE = 3;
const MAX_HOSTS = 253;
const MAX_RULES = 64;
const MAX_PORT = 65535;
const ID = /^[a-f0-9]{32}$/;
const HOST = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const MAC = /^[0-9a-f][02468ace](:[0-9a-f]{2}){5}$/;
const PROTOCOLS = ['tcp','udp','tcp udp'];
const POOL = ['start','limit','leasetime'];
const RULE = ['name','proto','external','address','internal','enabled'];
const REDIRECT = ['name','src','dest','proto','src_dport','dest_ip','dest_port','target','family','enabled'];
const PACKAGES = ['network','dhcp','firewall'];
const OK = '200 OK';
const BAD = '400 Bad Request';
const CONFLICT = '409 Conflict';

function result(status, data) {
	return {status,body:sprintf('%J',data)};
}
function fail(error, status) {
	return result(status ?? BAD, {error});
}
function rpc(bus, object, method, args) {
	let response = bus.call(object,method,args);
	if (bus.error() != null) { die('settings_rpc'); }
	return response;
}
function exact(value, pattern) {
	return type(value) == 'string' && index(value,'\x00') < 0 && match(value,pattern)?.[0] === value;
}
const MIN_LEASE_MINUTES = 2;
const MAX_LEASE_HOURS = 168;
const MINUTES_PER_HOUR = 60;
export function valid_lease(value) {
	if (!exact(value,/^[1-9][0-9]{0,4}[mh]$/)) { return false; }
	let minutes = int(substr(value,0,-1));
	if (substr(value,-1) == 'h') { minutes *= MINUTES_PER_HOUR; }
	return minutes >= MIN_LEASE_MINUTES && minutes <= MAX_LEASE_HOURS * MINUTES_PER_HOUR;
}
function same(a,b) {
	return sprintf('%J',a) == sprintf('%J',b);
}
function fields(row, names) {
	return type(row) == 'object' && length(keys(row)) == length(names) &&
		!length(filter(names,k => row[k] == null));
}
function options(row, names) {
	return !length(filter(keys(row), k => substr(k,0,1) != '.' && index(names,k) < 0));
}
function ip(value) {
	if (!exact(value,/^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$/)) { return null; }
	let parts = iptoarr(value);
	if (length(parts) != 4) { return null; }
	return parts;
}
function network(address) {
	return join('.',slice(split(address,'.'),0,3)) + '.';
}
function local(address, lan) {
	let parts = ip(address);
	return parts && parts[3] > 0 && parts[3] < 255 && network(address) == network(lan) && address != lan;
}
export function private_lan(address) {
	let parts = ip(address);
	return !!(parts && parts[3] > 0 && parts[3] < 255 && (parts[0] == 10 ||
		(parts[0] == 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] == 192 && parts[1] == 168)));
}
function number(parts) {
	let value = 0;
	for (let part in parts) { value = value * 256 + part; }
	return value;
}
export function overlaps(address, routes) {
	for (let row in routes) {
		let other = ip(row.address);
		if (!other || row.mask < 1 || row.mask > 32) { continue; }
		let shift = 32 - min(24,row.mask);
		if ((number(ip(address)) >> shift) == (number(other) >> shift)) { return true; }
	}
	return false;
}
function port(value) {
	return exact(value,/^[1-9][0-9]{0,4}$/) && int(value) <= MAX_PORT;
}
function clean_name(name) {
	return type(name) == 'string' && length(name) <= 64 && !!trim(name) &&
		index(name,'\x00') < 0 && !match(name,/[[:cntrl:]]/);
}
function redirect(rule) {
	return {name:rule.name,src:'wan',dest:'lan',target:'DNAT',family:'ipv4',proto:rule.proto,
		src_dport:rule.external,dest_ip:rule.address,dest_port:rule.internal,enabled:rule.enabled ? '1':'0'};
}
function rule_value(row) {
	return {name:row.name,proto:row.proto,external:row.src_dport,address:row.dest_ip,
		internal:row.dest_port,enabled:row.enabled == '1'};
}
function managed(row,key) {
	return exact(key,/^myowrt_[a-f0-9]{32}_[0-9]{1,2}$/) && options(row,REDIRECT) &&
		row.src == 'wan' && row.dest == 'lan' && row.target == 'DNAT' && row.family == 'ipv4' &&
		(row.enabled == '0' || row.enabled == '1') && index(PROTOCOLS,row.proto) >= 0;
}
function intersects(a,b) {
	return a == b || a == 'tcp udp' || b == 'tcp udp';
}
function occupied(rule, row) {
	if (row.enabled == '0' || (row.src && row.src != 'wan' && row.src != '*') || row.family == 'ipv6') { return false; }
	if (row['.type'] == 'rule' && (row.dest || row.target != 'ACCEPT')) { return false; }
	let protocols = row.proto ?? 'tcp udp';
	if (type(protocols) == 'array') { protocols = join(' ',protocols); }
	if (!match(protocols,/(^| )(tcp|udp|all|any|6|17)( |$)/)) { return false; }
	if ((protocols == 'tcp' || protocols == 'udp') && !intersects(rule.proto,protocols)) { return false; }
	let ports = row['.type'] == 'redirect' ? row.src_dport : row.dest_port;
	if (!ports) { return true; }
	if (type(ports) == 'array') { ports = join(' ',ports); }
	for (let token in split(ports,/[ ,]+/)) {
		let range = split(token,/[-:]/);
		if (!port(range[0]) || !port(range[-1])) { return true; }
		if (int(rule.external) >= int(range[0]) && int(rule.external) <= int(range[-1])) { return true; }
	}
	return false;
}
function valid_rule(rule, lan) {
	return fields(rule,RULE) && clean_name(rule.name) && index(PROTOCOLS,rule.proto) >= 0 &&
		port(rule.external) && port(rule.internal) && local(rule.address,lan) && type(rule.enabled) == 'bool';
}

export function validate_snapshot(snapshot, context) {
	if (!fields(snapshot,['format','lan','pool','hosts','forwards']) || snapshot.format !== FORMAT ||
	    type(snapshot.hosts) != 'array' || type(snapshot.forwards) != 'array' ||
	    length(snapshot.hosts) > MAX_HOSTS || length(snapshot.forwards) > MAX_RULES) { return 'invalid_backup'; }
	let lan = snapshot.lan;
	if (!private_lan(lan)) { return 'invalid_lan'; }
	if (overlaps(lan,context.routes)) { return 'lan_overlap'; }
	let pool = snapshot.pool;
	if (!fields(pool,POOL) || !exact(pool.start,/^[1-9][0-9]{0,2}$/) || !exact(pool.limit,/^[1-9][0-9]{0,2}$/) ||
	    !valid_lease(pool.leasetime)) { return 'invalid_dhcp'; }
	let start = int(pool.start);
	let end = start + int(pool.limit) - 1;
	let host = ip(lan)[3];
	if (end > 254 || (start <= host && host <= end)) { return 'pool_overlap'; }
	let used = {};
	for (let row in snapshot.hosts) {
		if (!fields(row,['name','ip','mac']) || !local(row.ip,lan) || !exact(row.mac,MAC) ||
		    row.mac == '00:00:00:00:00:00' || (row.name !== '' && !exact(row.name,HOST)) ||
		    used[row.mac] || used[row.ip] || (row.name && used['n:' + lc(row.name)]) ||
		    index(context.localMacs,uc(row.mac)) >= 0) { return 'invalid_dhcp'; }
		used[row.mac] = true;
		used[row.ip] = true;
		used['n:' + lc(row.name)] = true;
		for (let lease in context.active) {
			if (lease.ip == row.ip && lc(lease.mac) != row.mac) { return 'invalid_dhcp'; }
		}
	}
	for (let peer in context.active) {
		if (peer.ip == lan) { return 'lan_in_use'; }
	}
	let seen = [];
	for (let rule in snapshot.forwards) {
		if (!valid_rule(rule,lan)) { return 'invalid_forward'; }
		for (let other in seen) {
			if (rule.external == other.external && intersects(rule.proto,other.proto)) { return 'port_conflict'; }
		}
		for (let other in context.foreign) {
			if (rule.enabled && occupied(rule,other)) { return 'port_conflict'; }
		}
		push(seen,rule);
	}
	return null;
}

function revision() {
	let parts = [];
	for (let name in PACKAGES) {
		let meta = stat('/etc/config/' + name);
		push(parts,sprintf('%d:%d:%d',meta.inode,meta.mtime,meta.size));
	}
	return join('/',parts);
}
function get_config(bus,config) {
	let entries = rpc(bus,'uci','get',{config})?.values;
	if (type(entries) != 'object') { die('settings_unavailable'); }
	return entries;
}
function can_write(bus, token) {
	for (let name in PACKAGES) {
		for (let method in ['read','write']) {
			if (!bus.call('session','access',{ubus_rpc_session:token,scope:'uci',object:name,function:method})?.access) { return false; }
		}
	}
	for (let method in ['apply','confirm']) {
		if (!bus.call('session','access',{ubus_rpc_session:token,scope:'ubus',object:'uci',function:method})?.access) { return false; }
	}
	return true;
}
function extract(bus, lan, context) {
	let net = get_config(bus,'network');
	let dhcp = get_config(bus,'dhcp');
	let firewall = get_config(bus,'firewall');
	let pool = dhcp.lan;
	let address = net.lan?.ipaddr;
	if (type(address) == 'array' && length(address) == 1) { address = address[0]; }
	if (net.lan?.proto != 'static' || net.lan.netmask != null || address !== lan+'/24' ||
	    pool?.interface != 'lan' || pool.ignore == '1' || pool.dhcpv4 == 'disabled') { return null; }
	let snapshot = {format:FORMAT,lan,pool:{start:pool.start,limit:pool.limit,leasetime:pool.leasetime},hosts:[],forwards:[]};
	let hostIds = [];
	let ruleIds = [];
	let complex = 0;
	let foreign = [];
	let foreignCount = 0;
	let zones = [];
	for (let key in dhcp) {
		let row = dhcp[key];
		if (row['.type'] != 'host') { continue; }
		let mac = type(row.mac) == 'array' && length(row.mac) == 1 ? row.mac[0] : row.mac;
		if (!options(row,['name','mac','ip']) || type(mac) != 'string' || !exact(lc(mac),MAC) ||
		    !local(row.ip,lan)) { complex++; continue; }
		push(snapshot.hosts,{name:row.name ?? '',ip:row.ip,mac:lc(mac)});
		push(hostIds,key);
	}
	for (let key in firewall) {
		let row = firewall[key];
		if (row['.type'] == 'zone') { push(zones,row.name); }
		if (row['.type'] == 'rule') { push(foreign,row); }
		if (row['.type'] != 'redirect') { continue; }
		if (!managed(row,key)) { push(foreign,row); foreignCount++; continue; }
		push(snapshot.forwards,rule_value(row));
		push(ruleIds,key);
	}
	return {snapshot,hostIds,ruleIds,complex,foreignCount,foreign,
		zones:index(zones,'lan') >= 0 && index(zones,'wan') >= 0, ...context};
}

function current(bus,session,context) {
	let version = revision();
	let lan = context.lan;
	if (!lan.single || lan.prefix != 24 || !private_lan(lan.address) ||
	    !can_write(bus,session.ubus_rpc_session)) { return null; }
	let cfg = extract(bus,lan.address,context);
	if (!cfg || version !== revision()) { return null; }
	cfg.version = version;
	return cfg;
}
function trial_file(directory) {
	let raw = readfile(directory + TRIAL);
	return raw ? json(raw) : null;
}
export function lan_trial(directory,now) {
	let saved = trial_file(directory);
	if (!saved || saved.deadline + GRACE <= now) { return null; }
	return {id:saved.id,previous:saved.previous,address:saved.address,timeout:WAIT,remaining:max(0,saved.deadline-now)};
}
function clean_expired(bus,directory,now) {
	let trial = trial_file(directory);
	if (!trial || now < trial.deadline + GRACE) { return; }
	// rpcd restores staged deltas to the original session on timeout.
	let owner = {ubus_rpc_session:trial.owner};
	if (bus.call('session','list',owner)?.ubus_rpc_session) {
		for (let config in trial.packages) { rpc(bus,'uci','revert',{...owner,config}); }
	}
	unlink(directory + TRIAL);
}
export function settings_view(bus,session,context,directory) {
	let cfg = current(bus,session,context);
	if (!cfg) { return {supported:false}; }
	let issue = validate_snapshot(cfg.snapshot,cfg);
	return {supported:true,revision:cfg.version,snapshot:cfg.snapshot,ruleIds:cfg.ruleIds,
		timeout:WAIT,limit:MAX_RULES,complex:cfg.complex,foreign:cfg.foreignCount,zones:cfg.zones,issue,
		pending:!!lan_trial(directory,clock(true)[0])};
}

export function plan_settings(cfg, data) {
	let original = cfg.snapshot;
	let draft = json(sprintf('%J',original));
	if (data.kind === 'lan') {
		if (!private_lan(data.address)) { return {error:'invalid_lan'}; }
		draft.lan = data.address;
		for (let row in draft.hosts) { row.ip = network(draft.lan) + split(row.ip,'.')[-1]; }
		for (let row in draft.forwards) { row.address = network(draft.lan) + split(row.address,'.')[-1]; }
	} else if (data.kind === 'restore') {
		draft = data.snapshot;
	} else if (data.kind === 'forwards') {
		if (type(data.forwards) != 'array') { return {error:'invalid_forward'}; }
		draft.forwards = data.forwards;
	} else if (data.kind === 'forward') {
		if (data.action === 'add') { push(draft.forwards,data.rule); }
		else {
			let idx = index(cfg.ruleIds,data.id);
			if (idx < 0) { return {error:'stale_config'}; }
			if (data.action === 'edit') { draft.forwards[idx] = data.rule; }
			else if (data.action === 'remove') { splice(draft.forwards,idx,1); }
			else { return {error:'invalid_forward'}; }
		}
	} else { return {error:'bad_request'}; }
	let error = validate_snapshot(draft,cfg);
	if (error) { return {error}; }
	let target = { format:FORMAT,lan:draft.lan,
		pool:{start:draft.pool.start,limit:draft.pool.limit,leasetime:draft.pool.leasetime},
		hosts:map(draft.hosts,row => ({name:row.name,ip:row.ip,mac:row.mac})),
		forwards:map(draft.forwards,row => rule_value(redirect(row))) };
	let moving = original.lan != target.lan;
	if (cfg.complex && (moving || !same(original.hosts,target.hosts))) { return {error:'complex_lan'}; }
	if (moving && cfg.foreignCount) { return {error:'complex_lan'}; }
	if (!cfg.zones && !same(original.forwards,target.forwards)) { return {error:'invalid_forward'}; }
	if (same(original,target)) { return {error:'unchanged'}; }
	let removeId = null;
	if (data.kind === 'forward' && data.action === 'remove') { removeId = data.id; }
	return {target,moving,removeId};
}

function put(changes,config,section,values) {
	push(changes,{config,method:'set',args:{section,values}});
}
function remove(changes,config,section) {
	push(changes,{config,method:'delete',args:{section}});
}
export function changes_for(cfg,target,id) {
	let old = cfg.snapshot;
	let changes = [];
	if (old.lan !== target.lan) { put(changes,'network','lan',{ipaddr:[target.lan+'/24']}); }
	if (!same(old.pool,target.pool)) { put(changes,'dhcp','lan',target.pool); }
	if (!same(old.hosts,target.hosts)) {
		for (let i = 0; i < length(old.hosts); i++) {
			if (i >= length(target.hosts)) { remove(changes,'dhcp',cfg.hostIds[i]); }
		}
		for (let i = 0; i < length(target.hosts); i++) {
			let row = target.hosts[i];
			if (same(old.hosts[i],row)) { continue; }
			let values = {ip:row.ip,mac:[row.mac]};
			if (row.name) { values.name = row.name; }
			if (i >= length(old.hosts)) {
				push(changes,{config:'dhcp',method:'add',args:{type:'host',values}});
			} else {
				let section = cfg.hostIds[i];
				put(changes,'dhcp',section,values);
				if (old.hosts[i].name && !row.name) {
					push(changes,{config:'dhcp',method:'delete',args:{section,option:'name'}});
				}
			}
		}
	}
	if (!same(old.forwards,target.forwards)) {
		for (let i = 0; i < length(old.forwards); i++) {
			if (i >= length(target.forwards)) { remove(changes,'firewall',cfg.ruleIds[i]); }
		}
		for (let i = 0; i < length(target.forwards); i++) {
			let row = target.forwards[i];
			if (same(old.forwards[i],row)) { continue; }
			let values = redirect(row);
			if (i < length(old.forwards)) { put(changes,'firewall',cfg.ruleIds[i],values); }
			else { push(changes,{config:'firewall',method:'add',args:{type:'redirect',name:'myowrt_'+id+'_'+i,values}}); }
		}
	}
	return changes;
}

function save_trial(directory,trial) {
	let path = directory + TRIAL;
	let file = open(path + '.next','w',0x180);
	if (!file) { return false; }
	let text = sprintf('%J',trial);
	let count = file.write(text);
	file.close();
	return count == length(text) && rename(path + '.next',path);
}
function revert(bus,sid,packages) {
	for (let config in packages) { rpc(bus,'uci','revert',{...sid,config}); }
}
export function execute_plan(bus,token,cfg,plan,id,directory,now) {
	let sid = {ubus_rpc_session:token};
	let changes = [];
	if (plan.removeId) { remove(changes,'firewall',plan.removeId); }
	else { changes = changes_for(cfg,plan.target,id); }
	let packages = filter(PACKAGES,name => length(filter(changes,row => row.config == name)) > 0);
	let deltas = rpc(bus,'uci','changes',sid)?.changes;
	if (type(deltas) != 'object' || length(keys(deltas))) { return fail('uci_busy',CONFLICT); }
	if (stat(directory + '/wan-trial.json') || lan_trial(directory,now)) { return fail('uci_busy',CONFLICT); }
	let applied = false;
	try {
		for (let change in changes) {
			rpc(bus,'uci',change.method,{...sid,config:change.config,...change.args});
		}
		let staged = rpc(bus,'uci','changes',sid)?.changes;
		if (type(staged) != 'object' || length(keys(staged)) != length(packages)) { die('unexpected_changes'); }
		for (let key in packages) {
			if (!staged[key]) { die('missing_changes'); }
		}
		if (plan.moving && !save_trial(directory,{id,previous:cfg.snapshot.lan,address:plan.target.lan,
		    packages,owner:token,deadline:now+WAIT})) { die('trial_unavailable'); }
		rpc(bus,'uci','apply',{...sid,rollback:true,timeout:WAIT});
		applied = true;
		let actual = extract(bus,plan.target.lan,{});
		if (!actual || !same(actual.snapshot,plan.target)) { die('readback'); }
		if (!plan.moving) { rpc(bus,'uci','confirm',sid); }
	} catch (error) {
		if (applied) { rpc(bus,'uci','rollback',sid); }
		if (plan.moving) { unlink(directory + TRIAL); }
		revert(bus,sid,packages);
		return fail('apply_failed','503 Service Unavailable');
	}
	return result(OK,{ok:true,trial:lan_trial(directory,now)});
}
export function finish_trial(bus,session,data,directory,now,address) {
	let trial = trial_file(directory);
	if (!trial || now >= trial.deadline || data.trial !== trial.id) { return fail('trial_expired',CONFLICT); }
	if (!can_write(bus,session.ubus_rpc_session)) { return fail('forbidden','403 Forbidden'); }
	let sid = {ubus_rpc_session:trial.owner};
	if (data.action === 'confirm') {
		let lan = rpc(bus,'network.interface.lan','status',{});
		let config = get_config(bus,'network').lan?.ipaddr;
		if (address !== trial.address || !lan.up || !length(filter(lan['ipv4-address'] ?? [],r => r.address == address && r.mask == 24)) ||
		    !same(config,[address+'/24'])) { return fail('wrong_address',CONFLICT); }
		rpc(bus,'uci','confirm',sid);
	} else if (data.action === 'rollback') {
		rpc(bus,'uci','rollback',sid);
		revert(bus,sid,trial.packages);
	} else { return fail('bad_request'); }
	unlink(directory + TRIAL);
	return result(OK,{ok:true});
}
export function configure(bus,session,context,data,directory,preview) {
	let now = clock(true)[0];
	clean_expired(bus,directory,now);
	let cfg = current(bus,session,context);
	if (!cfg) { return fail('unsupported_lan',CONFLICT); }
	if (data.revision !== cfg.version) { return fail('stale_config',CONFLICT); }
	if (!exact(data.requestId,ID)) { return fail('bad_request'); }
	let plan = plan_settings(cfg,data);
	if (plan.error) { return fail(plan.error); }
	if (preview) { return result(OK,{ok:true,snapshot:plan.target,moving:plan.moving}); }
	return execute_plan(bus,session.ubus_rpc_session,cfg,plan,data.requestId,directory,now);
}
