"""Build, verify, package, and synchronize MyOpenWRT UI, console, and OpenWrt firmware."""
import argparse
import hashlib
import ipaddress
import json
import os
import platform
import secrets
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
PNPM = shutil.which("pnpm.cmd" if platform.system() == "Windows" else "pnpm")
LAN_RANGES = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
DIST = ROOT / "dist"
MANIFEST = DIST / "verified.json"
DEVICE = DIST / "device/index.html"
FIRMWARE = DIST / "firmware/index.html"
CONSOLE_PREVIEW = DIST / "site/console/index.html"
UI_DOCS = DIST / "site/ui-docs/index.html"


def pages():
    return {
        "/console": CONSOLE_PREVIEW.read_bytes(),
        "/ui-docs": UI_DOCS.read_bytes(),
    }


def signature(content, origin):
    return dict(
        origin=origin,
        hashes={path: hashlib.sha256(body).hexdigest() for path, body in content.items()},
        device=hashlib.sha256(DEVICE.read_bytes()).hexdigest(),
        firmware=hashlib.sha256(FIRMWARE.read_bytes()).hexdigest(),
    )


def device_lab(args):
    from builder.lab import deploy

    if not MANIFEST.exists() or not DEVICE.is_file() or json.loads(MANIFEST.read_text()) != signature(pages(), args.luci_origin):
        raise SystemExit("Build and verify the dashboard and device bundles for this R4A first.")
    target = urlsplit(args.luci_origin).hostname
    origin = deploy(target, args.snapshot_source, args.known_hosts, args.device_port,
                    DEVICE, ROOT / "openwrt/ucode", ROOT / "tests/openwrt/device-history-test.uc")
    os.environ["MYOPENWRT_DEVICE_TEST_ORIGIN"] = origin
    try:
        run("exec", "node", "--test", "tests/frontend/device-lab.test.js")
    finally:
        os.environ.pop("MYOPENWRT_DEVICE_TEST_ORIGIN", None)
    print(origin + "/")


def verified_firmware_dashboard():
    digest = hashlib.sha256(FIRMWARE.read_bytes()).hexdigest() if FIRMWARE.is_file() else None
    if not digest or not MANIFEST.exists() or json.loads(MANIFEST.read_text()).get("firmware") != digest:
        raise SystemExit("Build and verify the firmware dashboard first.")


def firmware_input():
    from builder.archive import stage_input_archive

    verified_firmware_dashboard()
    output, archive_sha, short_id = stage_input_archive(ROOT, FIRMWARE)
    print(output)
    print("ID", short_id, "SHA256", archive_sha)


RUNTIME_ACTIONS = ("firmware-audit", "firmware-sync-ui")


def firmware_runtime(args):
    from builder.sync import verify_runtime

    verified_firmware_dashboard()
    verify_runtime(ROOT, FIRMWARE, args.luci_origin, args.snapshot_source, args.known_hosts,
                   update=args.action == "firmware-sync-ui")


def firmware_lab(args):
    import runpy

    verified_firmware_dashboard()
    verify = runpy.run_path(str(ROOT / "tests/support/firmware_lab.py"))["verify"]

    def browser_test(origin, user, password):
        keys = dict(MYOPENWRT_FIRMWARE_TEST_ORIGIN=origin, MYOPENWRT_FIRMWARE_TEST_USER=user, MYOPENWRT_FIRMWARE_TEST_PASSWORD=password)
        os.environ.update(keys)
        try:
            run("exec", "node", "--test", "tests/frontend/firmware-lab.test.js")
        finally:
            for key in keys:
                os.environ.pop(key, None)

    verify(ROOT, FIRMWARE, urlsplit(args.luci_origin).hostname,
           args.snapshot_source, args.known_hosts, browser_test)


def firmware_candidate(store, core=None):
    from builder.archive import MANIFEST as STAGED

    if platform.system() != "Linux" or not os.environ.get("SSH_CONNECTION"):
        raise SystemExit("Run firmware-candidate in an SSH session on the remote Linux builder.")
    if not (ROOT / STAGED).is_file() or store is None or not store.is_absolute():
        raise SystemExit("Extract the firmware input archive and supply the remote --firmware-store.")
    if not all((store / folder).is_dir() for folder in ("downloads", "output")):
        raise SystemExit("The remote --firmware-store requires downloads/ and output/.")
    if core and core != "sing-box-slim":
        raise SystemExit("Only sing-box-slim is supported for proxy firmware candidates.")
    command = ["python3", "-B", "/builder/singbox_builder.py", "firmware-slim"] if core else [
        "bash", "/builder/imagebuilder.sh"]
    name = "myopenwrt-" + secrets.token_hex(6)
    image = name + ":builder"
    env = dict(os.environ, R4A_STORE=str(store), R4A_BUILDER_IMAGE=image,
               R4A_UID=str(os.getuid()), R4A_GID=str(os.getgid()))
    compose = ["docker", "compose", "--project-name", name]
    subprocess.run(["docker", "info", "--format", "{{.OSType}}"], cwd=ROOT, env=env, check=True)
    try:
        subprocess.run([*compose, "build", "builder"], cwd=ROOT, env=env, check=True)
        subprocess.run([*compose, "run", "--rm", "--no-deps", "--pull", "never", "-T",
                        "builder", *command], cwd=ROOT, env=env, check=True)
    finally:
        subprocess.run([*compose, "down"], cwd=ROOT, env=env, check=True)
        image_present = subprocess.run(["docker", "image", "inspect", image], cwd=ROOT, env=env,
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if image_present.returncode == 0:
            subprocess.run(["docker", "image", "rm", image], cwd=ROOT, env=env, check=True)


def router_origin(value):
    parts = urlsplit(value)
    address = ipaddress.IPv4Address(parts.hostname or "")
    if parts.scheme not in {"http", "https"} or not any(address in net for net in LAN_RANGES):
        raise argparse.ArgumentTypeError("Expected the private IPv4 origin of the lab router")
    expected = f"{parts.scheme}://{address}"
    if value not in {expected, expected + "/"}:
        raise argparse.ArgumentTypeError("Only a scheme and LAN address are allowed")
    return expected


def run(*args, capture=False):
    print("pnpm", *args, flush=True)
    return subprocess.run([PNPM, *args], check=True, cwd=ROOT, text=True,
                          stdout=subprocess.PIPE if capture else None).stdout


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["install", "update", "build", "device-lab",
                                          "firmware-input", "firmware-lab", "firmware-candidate", *RUNTIME_ACTIONS,
                                          "proxy-prepare", "proxy-size", "proxy-candidate", "proxy-lab"],
                        nargs="?", default="build")
    parser.add_argument("--luci-origin", type=router_origin, help="Optional R4A lab address for LuCI links")
    parser.add_argument("--snapshot-source", type=ipaddress.IPv4Address, help="Bind SSH to this lab interface address")
    parser.add_argument("--device-port", type=int, default=18642, help="Isolated device dashboard port")
    parser.add_argument("--known-hosts", type=Path, help="Existing trusted SSH host keys for the lab router")
    parser.add_argument("--firmware-store", type=Path, help="Absolute artifact store on the Linux builder")
    parser.add_argument("--core", choices=["sing-box-slim", "sing-box", "xray", "mihomo"],
                        help="Limit proxy checks to one core")
    parser.add_argument("--reality-loopback", action="store_true",
                        help="Include a temporary local REALITY server in the sing-box or Xray probe")
    args = parser.parse_args()
    if args.reality_loopback and (args.action != "proxy-lab" or args.core not in {"sing-box-slim", "sing-box", "xray"}):
        parser.error("--reality-loopback requires proxy-lab with --core sing-box-slim, sing-box or xray")
    if args.core and args.action != "firmware-candidate" and (not args.action.startswith("proxy-") or (args.action == "proxy-size" and args.core == "mihomo")):
        parser.error("--core requires a supported proxy action. Mihomo is RAM-only.")
    if args.action == "firmware-input":
        return firmware_input()
    if args.action == "firmware-candidate":
        return firmware_candidate(args.firmware_store, args.core)
    if args.snapshot_source or args.known_hosts or args.action in {"device-lab", "firmware-lab", "proxy-lab", *RUNTIME_ACTIONS}:
        if (args.action not in {"build", "device-lab", "firmware-lab", "proxy-lab", *RUNTIME_ACTIONS}
                or not (args.luci_origin and args.snapshot_source and args.known_hosts)):
            parser.error("Device access requires --luci-origin, --snapshot-source and --known-hosts")
    if args.action in RUNTIME_ACTIONS:
        return firmware_runtime(args)
    if args.action in {"proxy-prepare", "proxy-size", "proxy-candidate", "proxy-lab"}:
        from builder import singbox_builder
        if args.action in {"proxy-size", "proxy-candidate"}:
            verified_firmware_dashboard()
        return singbox_builder.run(ROOT, args, FIRMWARE)
    if args.action == "firmware-lab":
        return firmware_lab(args)
    if args.action == "device-lab":
        if not 1024 <= args.device_port <= 65535:
            parser.error("The isolated device dashboard requires a port between 1024 and 65535")
        return device_lab(args)
    if not PNPM:
        raise SystemExit("pnpm is required")
    config = json.loads((ROOT / "package.json").read_text(encoding="utf8"))
    if "pnpm@" + run("--version", capture=True).strip() != config["packageManager"]:
        raise SystemExit("Please use the pinned version of pnpm")
    if args.action in {"install", "update"}:
        run("install", "--frozen-lockfile" if args.action == "install" else "--no-frozen-lockfile")
        return
    if any((ROOT / name).exists() for name in ("package-lock.json", "yarn.lock", "bun.lock", "bun.lockb")):
        raise SystemExit("Unexpected package lockfile")
    run("install", "--offline", "--frozen-lockfile")
    for suite in ("tests/openwrt", "tests/build"):
        subprocess.run([sys.executable, "-B", "-m", "unittest", "discover", "-s", suite, "-t", str(ROOT)],
                       cwd=ROOT, check=True)
    js_files = [
        ROOT / "vite.config.js",
        *sorted((ROOT / "packages").rglob("*.js")),
        *sorted((ROOT / "apps").rglob("*.js")),
        *sorted((ROOT / "tests").rglob("*.js")),
    ]
    for script in js_files:
        subprocess.run(["node", "--check", script], check=True, cwd=ROOT)
    print("JavaScript syntax checks passed", flush=True)
    run("exec", "node", "--test",
        "tests/ui/ui.test.js", "tests/frontend/state.test.js", "tests/frontend/architecture.test.js")
    from builder.archive import git_short_hash

    os.environ["VITE_GIT_HASH"] = os.environ.get("VITE_GIT_HASH") or (git_short_hash(ROOT) or "")
    os.environ["VITE_LUCI_ORIGIN"] = args.luci_origin or ""
    os.environ["VITE_ROUTER_SNAPSHOT"] = ""
    if args.snapshot_source:
        from builder.snapshot import collect

        try:
            snapshot = collect(urlsplit(args.luci_origin).hostname, args.snapshot_source, args.known_hosts)
        except (OSError, subprocess.SubprocessError, ValueError) as exc:
            raise SystemExit(f"Snapshot unavailable ({type(exc).__name__}). Verify the lab link and pinned host key.") from None
        os.environ["VITE_ROUTER_SNAPSHOT"] = json.dumps(snapshot)
        print("Captured R4A lab status at", snapshot["captured"], flush=True)
    run("exec", "vite", "build", "--mode", "preview")
    os.environ["VITE_ROUTER_SNAPSHOT"] = ""
    run("exec", "vite", "build", "--mode", "device")
    run("exec", "vite", "build", "--mode", "firmware")
    run("exec", "vite", "build", "--mode", "ui-docs")
    e2e_suites = [
        "tests/frontend/console-preview.test.js",
        *(path.relative_to(ROOT).as_posix() for path in sorted((ROOT / "tests/frontend/e2e").glob("*.test.js"))),
    ]
    run("exec", "node", "--test", *e2e_suites)
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps(signature(pages(), args.luci_origin)))
    print(CONSOLE_PREVIEW.resolve())


if __name__ == "__main__":
    main()
