"""Deploy the read-only MyOpenWRT lab bundle to verified initramfs OpenWrt."""
from io import BytesIO
import json
import shlex
import subprocess
import tarfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, Request, build_opener

from .snapshot import BOARD, ssh_command

ROOT = "/tmp/myopenwrt-ram-lab"
MARKER = "myopenwrt-ram-lab-v1"
HEADERS = {"Accept": "application/vnd.myopenwrt.telemetry+json"}
TIMEOUT = 25

DEVICE_CHECK = r"""
set -eu
board="$(ubus call system board)"
model="$(printf '%s' "$board" | jsonfilter -e '@.board_name')"
rootfs="$(printf '%s' "$board" | jsonfilter -e '@.rootfs_type')"
[ "$model" = "$1" ] && [ "$rootfs" = initramfs ] || {
    echo 'Expected verified R4A initramfs' >&2
    exit 10
}
[ "$(cat /sys/class/net/wan/carrier 2>/dev/null || true)" = 0 ] &&
[ "$(cat /sys/class/net/lan2/carrier 2>/dev/null || true)" = 0 ] &&
[ "$(cat /sys/class/net/lan1/carrier 2>/dev/null || true)" = 1 ] &&
[ -z "$(ip -4 route show default)" ] &&
[ -z "$(ip -6 route show default)" ] || {
    echo 'Expected an isolated LAN1 connection with WAN and LAN2 unplugged' >&2
    exit 11
}
ip -4 -o addr show br-lan | awk '{sub(/\/.*/, "", $4); print $4}' | grep -Fqx -- "$2" || {
    echo 'Target address is not assigned to the lab LAN' >&2
    exit 12
}
""".strip()

START = r"""
base="$3"
marker="$4"
authority="$2:$5"
umask 077
if [ ! -e "$base" ] && [ ! -L "$base" ]; then
    mkdir -m 700 "$base"
    printf '%s\n' "$marker" > "$base/owner"
fi
[ -d "$base" ] && [ ! -L "$base" ] && [ -f "$base/owner" ] &&
[ "$(cat "$base/owner")" = "$marker" ] || exit 13
for part in www www/cgi-bin usr/lib/myopenwrt state; do
    [ ! -L "$base/$part" ] || exit 14
    mkdir -p "$base/$part"
done
stop_owned() {
    file="$1"
    expected="$2"
    [ -f "$file" ] || return 0
    value="$(cat "$file")"
    case "$value" in ''|*[!0-9]*) return 0;; esac
    [ "$value" -gt 1 ] || return 0
    if [ -r "/proc/$value/cmdline" ] &&
       tr '\000' '\n' < "/proc/$value/cmdline" | grep -Fqx -- "$expected"; then
        kill "$value"
        for attempt in 1 2 3 4 5; do
            kill -0 "$value" 2>/dev/null || break
            sleep 1
        done
    fi
}
stop_owned "$base/http.pid" "$base/www"
stop_owned "$base/collector.pid" "$base/collector.uc"
rm -f "$base/http.pid" "$base/collector.pid" "$base/state/status.json" "$base/state/usage.json"
tar -xf - -C "$base"
printf '%s\n' "$authority" > "$base/state/authority"
chmod 755 "$base/www/cgi-bin/telemetry"
chmod 644 "$base/www/index.html"
/usr/bin/ucode -S -c -o "$base/collector.check" "$base/collector.uc"
/usr/bin/ucode -S -c -o "$base/api.check" "$base/www/cgi-bin/telemetry"
/usr/bin/ucode -S "$base/device-history-test.uc"
rm -f "$base/collector.check" "$base/api.check" "$base/device-history-test.uc"
: > "$base/collector.log"
: > "$base/http.log"
start-stop-daemon -S -b -m -p "$base/collector.pid" -O "$base/collector.log" \
    -x /usr/bin/ucode -- -S "$base/collector.uc" "$base/state"
start-stop-daemon -S -b -m -p "$base/http.pid" -O "$base/http.log" \
    -x /usr/sbin/uhttpd -- -f -p "$authority" -h "$base/www" -c /dev/null \
    -I index.html -S -D -R -x /cgi-bin -N 20 -n 4 -W 2 -t 5 -T 10
""".strip()


def archive(source, html, history_test):
    members = {
        "collector.uc": (source / "collector.uc", 0o600),
        "history.uc": (source / "history.uc", 0o600),
        "ports.uc": (source / "ports.uc", 0o600),
        "usr/lib/myopenwrt/history.uc": (source / "history.uc", 0o600),
        "usr/lib/myopenwrt/ports.uc": (source / "ports.uc", 0o600),
        "usr/lib/myopenwrt/operations.uc": (source / "operations.uc", 0o600),
        "usr/lib/myopenwrt/configuration.uc": (source / "configuration.uc", 0o600),
        "usr/lib/myopenwrt/admin.uc": (source / "admin.uc", 0o600),
        "usr/lib/myopenwrt/wan.uc": (source / "wan.uc", 0o600),
        "usr/lib/myopenwrt/proxy.uc": (source / "proxy.uc", 0o600),
        "usr/lib/myopenwrt/proxy/controller.uc": (source / "proxy/controller.uc", 0o600),
        "usr/lib/myopenwrt/proxy/config.uc": (source / "proxy/config.uc", 0o600),
        "usr/lib/myopenwrt/proxy/library.uc": (source / "proxy/library.uc", 0o600),
        "device-history-test.uc": (history_test, 0o600),
        "www/cgi-bin/telemetry": (source / "gateway.uc", 0o755),
        "www/index.html": (html, 0o644),
    }
    result = BytesIO()
    with tarfile.open(fileobj=result, mode="w") as bundle:
        for name, (path, mode) in members.items():
            content = path.read_bytes()
            record = tarfile.TarInfo(name)
            record.size = len(content)
            record.mode = mode
            record.mtime = int(path.stat().st_mtime)
            bundle.addfile(record, BytesIO(content))
    return result.getvalue()


def remote(board, target, port):
    parameters = shlex.join([board, target, ROOT, MARKER, str(port)])
    return "sh -c " + shlex.quote(DEVICE_CHECK + "\n" + START) + " myopenwrt " + parameters


def request(client, origin, path, headers=None):
    with client.open(Request(origin + path, headers=headers or {}), timeout=4) as response:
        return response.read()


def wait_status(client, origin, after=None):
    deadline = time.monotonic() + TIMEOUT
    details = "no response"
    while time.monotonic() < deadline:
        try:
            snapshot = json.loads(request(client, origin, "/cgi-bin/telemetry/status", HEADERS))
            if (snapshot["captured"] != after and snapshot["history"]
                    and len(snapshot["ports"]) >= 1 and snapshot["system"]["kernel"]):
                return snapshot
        except HTTPError as error:
            details = f"HTTP {error.code}"
        except (OSError, ValueError, URLError):
            details = "invalid or unavailable response"
        time.sleep(1)
    raise RuntimeError(f"Timed out waiting for the R4A monitoring process ({details})")


def verify(origin, html):
    client = build_opener(ProxyHandler({}))
    first = wait_status(client, origin)
    if request(client, origin, "/") != html.read_bytes():
        raise RuntimeError("Unexpected device dashboard")
    latest = wait_status(client, origin, first["captured"])
    usage = json.loads(request(client, origin, "/cgi-bin/telemetry/usage", HEADERS))
    if not any(row["port"] == "LAN1" and row["seconds"] > 0 for row in usage["days"]):
        raise RuntimeError("No measured LAN1 usage in the device's day buckets")
    for path, headers in (
        ("/cgi-bin/telemetry/status", {}),
        ("/cgi-bin/telemetry/status", {**HEADERS, "Origin": "https://external.invalid"}),
        ("/cgi-bin/telemetry/unknown", HEADERS),
    ):
        try:
            request(client, origin, path, headers)
        except HTTPError as error:
            expected = 404 if path.endswith("/unknown") else 403
            if error.code == expected:
                continue
        raise RuntimeError("Unexpected API access policy")
    print("Device collected", len(latest["history"]), "samples and", len(usage["days"]), "daily buckets.")


def deploy(target, source, known_hosts, port, html, package, history_test):
    command = ssh_command(target, source, known_hosts)
    command.append(remote(BOARD, target, port))
    try:
        subprocess.run(command, input=archive(package, html, history_test), check=True, timeout=35)
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"R4A lab deployment failed with exit code {error.returncode}.") from None
    origin = f"http://{target}:{port}"
    verify(origin, html)
    return origin
