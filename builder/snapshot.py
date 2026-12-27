"""Collect a single, allowlisted R4A lab sample through a pinned SSH host key."""
from datetime import datetime
from ipaddress import IPv4Address, IPv4Interface
from pathlib import Path
import re
import subprocess

BOARD = "xiaomi,mi-router-4a-gigabit"
PORTS = ("wan", "lan1", "lan2")
TIMEOUT = 12
# These commands run on OpenWrt. Do not fetch the full network config or logs.
READ_STATUS = """
set -eu
ubus call system board | jsonfilter -e '@.board_name' -e '@.release.version' -e '@.rootfs_type'
ubus call system info | jsonfilter -e '@.uptime' -e '@.memory.total' -e '@.memory.available'
uci -q get network.lan.ipaddr
uci -q get network.wan.proto
for port in wan lan1 lan2; do
  dir=/sys/class/net/$port
  link=$(head -1 "$dir/operstate")
  speed=0
  duplex=none
  if [ "$link" = up ]; then
    speed=$(head -1 "$dir/speed")
    duplex=$(head -1 "$dir/duplex")
  fi
  echo "$port" "$link" "$speed" "$duplex" "$(head -1 "$dir/carrier_up_count")" "$(head -1 "$dir/carrier_down_count")" "$(head -1 "$dir/statistics/rx_errors")" "$(head -1 "$dir/statistics/tx_errors")"
done
"""


def parse_sample(raw, target):
    board, version, rootfs, uptime, total, available, address, protocol, *rows = raw.splitlines()
    if board != BOARD or rootfs != "initramfs" or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a temporary R4A OpenWrt system")
    if IPv4Interface(address).ip != IPv4Address(target) or protocol not in {"dhcp", "pppoe", "static"}:
        raise ValueError("Unexpected LAN address or WAN protocol")
    if not (0 <= int(available) <= int(total) and int(total) > 0 and int(uptime) >= 0):
        raise ValueError("Invalid system reading")
    ports = []
    for expected, row in zip(PORTS, rows, strict=True):
        name, state, speed, duplex, up, down, receive, transmit = row.split()
        linked = state == "up" and speed in {"10", "100", "1000"} and duplex in {"half", "full"}
        unplugged = state in {"down", "lowerlayerdown"} and speed == "0" and duplex == "none"
        counters = tuple(map(int, (up, down, receive, transmit)))
        if name != expected or not (linked or unplugged) or min(counters) < 0:
            raise ValueError("Invalid interface reading")
        ports.append(dict(name=name.upper(), speed=int(speed), duplex=duplex, up=counters[0],
                          down=counters[1], rxErrors=counters[2], txErrors=counters[3]))
    return dict(version=version, uptime=int(uptime), memoryTotal=int(total),
                memoryAvailable=int(available), protocol=protocol.upper(),
                ports=ports, captured=datetime.now().astimezone().isoformat(timespec="seconds"))


def ssh_command(target, source, known_hosts):
    trusted = Path(known_hosts).resolve(strict=True)
    if not trusted.is_file() or any(char in trusted.as_posix() for char in ('"', '%', '\n', '\r')):
        raise ValueError("Invalid SSH known_hosts path")
    return [
        "ssh", "-T", "-F", "none", "-b", str(IPv4Address(source)),
        "-o", f'UserKnownHostsFile="{trusted.as_posix()}"',
        "-o", "GlobalKnownHostsFile=none", "-o", "StrictHostKeyChecking=yes",
        "-o", "IdentityAgent=none", "-o", "PubkeyAuthentication=no",
        "-o", "BatchMode=yes", "-o", "ConnectTimeout=4",
        "-o", "UpdateHostKeys=no", "-o", "ClearAllForwardings=yes",
        "root@" + str(IPv4Address(target))
    ]


def collect(target, source, known_hosts):
    command = [*ssh_command(target, source, known_hosts), READ_STATUS]
    response = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True,
                              text=True, timeout=TIMEOUT, check=True)
    return parse_sample(response.stdout, target)
