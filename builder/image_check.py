"""Reject unexpected ImageBuilder output before exporting the lab candidate."""
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys
import stat

from archive import SHORT_HASH_PATTERN, VERSION_PATTERN, staged_manifest
from layout import OFFSET, PARTITIONS, verify_tree
from ramtest import DT, STREAM_OFFSET, check_uimage, decode, require

image, manifest = map(Path, sys.argv[1:3])
variant = sys.argv[3] if len(sys.argv) == 4 else None
data = image.read_bytes()
kernel = Path("/work/verified-kernel").read_bytes()
size = len(kernel)
require(len(data) <= 14848 * 1024 < PARTITIONS[-1][2], "image too large")
require(data[:size] == kernel and data[size:size+4] == b"hsqs", "kernel or squashfs offset")
used = struct.unpack_from("<Q", data, size + 40)[0]
boundary = (size + used + 0xffff) & ~0xffff
require(used > 96 and data[boundary:boundary+4] == bytes.fromhex("deadc0de"), "overlay boundary")
require(boundary < PARTITIONS[-1][2], "no room for overlay")
check_uimage(data[:size])
tree = decode(kernel[STREAM_OFFSET:])[OFFSET:]
tree_size = struct.unpack_from(">I", tree, 4)[0]
require(tree_size <= len(tree) and not any(tree[tree_size:]), "DTB padding")
DT.write_bytes(tree[:tree_size])
verify_tree()

meta = json.loads(Path("/work/metadata.json").read_text())
ver = meta["version"]
require(ver["board"] == "xiaomi_mi-router-4a-gigabit" and ver["version"] == "25.12.7"
        and ver["target"] == "ramips/mt7621", "metadata")
packages = {line.split()[0] for line in manifest.read_text().splitlines() if line}
for package in ("ppp", "ppp-mod-pppoe", "kmod-pppoe", "luci-proto-ppp", "luci-light",
                "luci-app-firewall", "luci-i18n-base-zh-cn", "luci-i18n-firewall-zh-cn",
                "firewall4", "dnsmasq", "uhttpd", "rpcd",
                "ucode", "ucode-mod-fs", "ucode-mod-ubus", "ucode-mod-uloop", "ucode-mod-uclient"):
    require(package in packages, package)


def squash(*args):
    return subprocess.check_output(["unsquashfs", "-o", str(size), args[0], image, *args[1:]])


defaults = "etc/uci-defaults/99-myopenwrt"
startup = squash("-cat", defaults)
require(startup == (Path("/work/files") / defaults).read_bytes(), "defaults differ")
require(b"uci set system.@system[0].hostname='MyOpenWRT' || exit 1" in startup.splitlines(),
        "unexpected first boot hostname")
require(b"uci set firewall.@defaults[0].flow_offloading='1' || exit 1" in startup.splitlines(),
        "missing software flow offloading default")
require(b"uci set firewall.@defaults[0].flow_offloading_hw='0' || exit 1" in startup.splitlines(),
        "unexpected hardware flow offloading default")
files = set(squash("-ls").decode().splitlines())
manifest = staged_manifest("/work/bundle" if variant else "/")
app_ver = manifest.get("version", "")
git_rev = manifest.get("git")
require(bool(VERSION_PATTERN.fullmatch(app_ver)), "app version")
require(git_rev is None or bool(SHORT_HASH_PATTERN.fullmatch(git_rev)), "git revision")
listing = squash("-lln").decode().splitlines()
for path, expected in manifest["files"].items():
    entry = f"squashfs-root/{path}"
    require(entry in files, path)
    require(hashlib.sha256(squash("-cat", path)).hexdigest() == expected["sha256"], path + " content")
    details = [line.split() for line in listing if line.endswith(" " + entry)]
    require(len(details) == 1 and details[0][0] == stat.filemode(stat.S_IFREG | expected["mode"])
            and details[0][1] in {"root/root", "0/0"}, path + " permissions")
for path, target in manifest["symlinks"].items():
    entry = f"squashfs-root/{path} -> {target}"
    require(any(line.startswith("l") and line.endswith(" " + entry) for line in listing), path)
for path in ("squashfs-root/etc/myopenwrt/daily.json", "squashfs-root/tmp/myopenwrt/status.json"):
    require(path not in files, "unexpected preloaded telemetry")
drivers = {"kmod-mt7603", "kmod-mt76x2"}
if variant == "sing-box-slim":
    require(struct.unpack_from("<I", data, size + 12)[0] == 256 * 1024, "wifi proxy block size")
    require(drivers <= packages and "wpad-basic-mbedtls" in packages, "missing Wi-Fi packages")
    for module in ("mt7603e", "mt76x2e"):
        require("squashfs-root/lib/modules/6.12.122/" + module + ".ko" in files, module)
    require({"kmod-nft-tproxy", "kmod-nft-socket", "kmod-inet-diag", "kmod-tun"} <= packages,
            "wifi proxy package selection")
    require("squashfs-root/usr/share/myopenwrt/node-speed-v1" in files, "node speed capability")
    expected = "usr/bin/sing-box"
    require("squashfs-root/" + expected in files, expected)
    require(squash("-cat", expected) == Path("/work/verified-custom/sing-box-slim").read_bytes(),
            "custom sing-box executable differs from build output")
elif variant:
    variants = {"sing-box": "sing-box-tiny", "xray": "xray-core", "loop": "kmod-loop"}
    require(struct.unpack_from("<I", data, size + 12)[0] == 256 * 1024, "wired block size")
    require(not drivers.intersection(packages), "unexpected Wi-Fi driver")
    require(set(variants.values()) & packages == {variants[variant]}, "wired variant selection")
    require({"kmod-nft-tproxy", "kmod-nft-socket"} <= packages, "wired package selection")
    expected = "lib/modules/6.12.122/loop.ko" if variant == "loop" else "usr/bin/" + variant
    require("squashfs-root/" + expected in files, expected)
    require(squash("-cat", expected) == (Path("/work/verified") / expected).read_bytes(),
            "wired executable differs from signed feed")
else:
    require(drivers <= packages, "missing Wi-Fi drivers")
    for module in ("mt7603e", "mt76x2e"):
        require("squashfs-root/lib/modules/6.12.122/" + module + ".ko" in files, module)
if variant:
    for mod_ko in ("nft_tproxy.ko", "nft_socket.ko"):
        require("squashfs-root/lib/modules/6.12.122/" + mod_ko in files, mod_ko)
for path in ("www/cgi-bin/luci", "usr/lib/lua/luci/i18n/base.zh-cn.lmo",
             "usr/lib/lua/luci/i18n/firewall.zh-cn.lmo", "usr/lib/pppd/2.5.2/pppoe.so",
             "lib/modules/6.12.122/pppoe.ko", "usr/lib/ucode/uclient.so",
             "etc/config/firewall"):
    require("squashfs-root/" + path in files, path)
require(not any(f.endswith(("/authorized_keys", "_host_key", "/etc/config/network",
                            "/full.bin", "/eeprom.bin")) for f in files), "unexpected personal file")
require(squash("-cat", "etc/shadow").startswith(b"root::"), "unexpected credentials")
firewall = squash("-cat", "etc/config/firewall").decode().split("config ")
wan = [block.split() for block in firewall if block.startswith("zone") and "'wan'" in block]
require(len(wan) == 1 and "option input REJECT" in " ".join(wan[0]), "WAN default input policy")

lines = [
    f"MyOpenWRT {app_ver} | Breed firmware@0x050000 (xiaomi_mi-router-4a-gigabit)",
    "Verified fresh-install hostname setting in SquashFS: MyOpenWRT",
    f"OpenWrt {ver['version']} {ver['revision']} | {ver['board']}",
    f"Image {len(data)} bytes | SquashFS offset {size} | {len(packages)} packages",
    f"SquashFS used {used} bytes | padding {boundary - size - used} bytes | image headroom {14848 * 1024 - len(data)} bytes",
    f"64 KiB aligned end marker at +0x{boundary:x} relative to firmware. WAN default input REJECT.",
    "Verified kernel CRC, loader, decompression, DTB and final kernel bytes.",
    "Verified WAN PHY4, LAN1 port3, LAN2 port2, EEPROM and MAC references.",
    "Verified initial settings script, PPPoE, firewall and Chinese LuCI.",
    ("Wi-Fi + custom proxy sizing trial: sing-box-slim" if variant == "sing-box-slim"
     else f"Wired sizing trial: {variant}" if variant else "Verified Wi-Fi drivers."),
    f"SquashFS block size {struct.unpack_from('<I', data, size + 12)[0]} bytes",
    "Verified dashboard, CGI, rpcd ACL, collector, procd executable mode and startup links.",
]
for name, address, length in PARTITIONS:
    lines.append(f"{name:12} start 0x{address:06x} length 0x{length:06x} " +
                 ("writable" if name == "firmware" else "read-only"))
lines.extend([
    "No preset root password. Keep isolated until secured.",
    "Board metadata does not distinguish custom offsets. Do not install stock updates.",
    "Boot, flash write offsets, recovery, overlay, throughput and PPPoE not tested.",
])
report = "\n".join(lines) + "\n"
Path("/work/checks.txt").write_text(report)
print(report)
