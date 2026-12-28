#!/bin/sh
# Manage MyOpenWRT isolated nftables TPROXY and policy routing on OpenWrt.
set -eu

TABLE_NAME="myopenwrt_tproxy"
TPROXY_PORT="${MYOPENWRT_TPROXY_PORT:-7893}"
FWMARK="0x000001eb"
ROUTING_MARK="0x000001ec"
ROUTE_TABLE="100"
LAN_IFACE="${MYOPENWRT_LAN_IFACE:-br-lan}"

OWNED="/tmp/myopenwrt/tproxy-owned"
ACTIVE="${OWNED}.ready"
POLL_SECONDS=2

has_rule() {
	/sbin/ip rule show | grep -Eq '^[[:space:]]*100:.*fwmark 0x1eb(/0xffffffff)? lookup 100([[:space:]]|$)'
}
has_route() {
	/sbin/ip route show table "$ROUTE_TABLE" 2>/dev/null | grep -Eq '^local (default|0\.0\.0\.0/0) dev lo([[:space:]]|$)'
}
listeners_ready() {
	local snapshot
	snapshot="$(netstat -lnt 2>/dev/null)" || return 1
	echo "$snapshot" | grep -Fq "127.0.0.1:$TPROXY_PORT " &&
		echo "$snapshot" | grep -Fq "127.0.0.1:19090 "
}
clear_rules() {
	rm -f "$ACTIVE"
	# The previous release had no marker. Only adopt its exact rule with our nft table.
	if [ ! -f "$OWNED" ]; then
		/usr/sbin/nft list table inet "$TABLE_NAME" >/dev/null 2>&1 || return 0
		has_rule && : > "$OWNED"
	fi
	/usr/sbin/nft delete table inet "$TABLE_NAME" 2>/dev/null || true
	[ -f "$OWNED" ] || return 0
	if has_rule; then
		/sbin/ip rule del fwmark 0x1eb/0xffffffff lookup "$ROUTE_TABLE" pref 100 || return 1
	fi
	if has_route; then
		/sbin/ip route del local 0.0.0.0/0 dev lo table "$ROUTE_TABLE" || return 1
	fi
	rm -f "$OWNED"
}

status_rules() {
	/usr/sbin/nft list table inet "$TABLE_NAME" >/dev/null 2>&1 &&
	has_rule && has_route
}

apply_rules() {
	if ! listeners_ready; then
		echo "sing-box TPROXY listener 127.0.0.1:$TPROXY_PORT is not ready" >&2
		clear_rules
		exit 1
	fi

	modprobe nft_tproxy 2>/dev/null || true
	modprobe nft_socket 2>/dev/null || true
	modprobe nft_fib_ipv4 2>/dev/null || true

	clear_rules

	# Leave a pre-existing policy table untouched.
	if has_rule || [ -n "$(/sbin/ip route show table "$ROUTE_TABLE" 2>/dev/null || true)" ]; then
		return 1
	fi
	: > "$OWNED" || return 1
	/sbin/ip route add local 0.0.0.0/0 dev lo table "$ROUTE_TABLE" || { rm -f "$OWNED"; return 1; }
	/sbin/ip rule add fwmark 0x1eb/0xffffffff lookup "$ROUTE_TABLE" pref 100 || { clear_rules; return 1; }

	if ! /usr/sbin/nft -f - <<-EOF
	table inet $TABLE_NAME {
		set bypass_v4 {
			type ipv4_addr
			flags interval
			elements = {
				0.0.0.0/8,
				10.0.0.0/8,
				100.64.0.0/10,
				127.0.0.0/8,
				169.254.0.0/16,
				172.16.0.0/12,
				192.168.0.0/16,
				224.0.0.0/4,
				240.0.0.0/4
			}
		}

		chain divert {
			type filter hook prerouting priority mangle - 150; policy accept;
			iifname != "$LAN_IFACE" return
			ct status dnat return
			meta nfproto ipv4 meta l4proto { tcp, udp } socket transparent 1 counter meta mark set $FWMARK accept
		}

		chain prerouting {
			type filter hook prerouting priority mangle; policy accept;
			meta mark $ROUTING_MARK return
			iifname != "$LAN_IFACE" return
			ct status dnat return
			ip daddr { 224.0.0.0/4, 255.255.255.255 } return
			ip protocol udp udp dport 53 counter tproxy ip to 127.0.0.1:$TPROXY_PORT meta mark set $FWMARK accept
			ip protocol tcp tcp dport 53 counter tproxy ip to 127.0.0.1:$TPROXY_PORT meta mark set $FWMARK accept
			ip daddr @bypass_v4 return
			fib daddr type local return
			ip protocol { tcp, udp } counter tproxy ip to 127.0.0.1:$TPROXY_PORT meta mark set $FWMARK accept
		}
	}
	EOF
	then
		clear_rules
		return 1
	fi
	: > "$ACTIVE" || true
}

watch_rules() {
	trap 'clear_rules; exit 0' TERM INT
	while :; do
		if listeners_ready; then
			if ! status_rules; then
				apply_rules || clear_rules
			fi
		elif [ -f "$OWNED" ]; then
			clear_rules
		fi
		sleep "$POLL_SECONDS"
	done
}

case "${1:-status}" in
	watch) watch_rules ;;
	apply) apply_rules ;;
	clear) clear_rules ;;
	status) status_rules ;;
	*)
		echo "usage: $0 [watch|apply|clear|status]" >&2
		exit 2
		;;
esac
