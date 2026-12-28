"""Stage only reviewed sources and the verified device dashboard for ImageBuilder."""

import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile


VERSION_PATTERN = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$")
SHORT_HASH_LEN = 6
SHORT_HASH_PATTERN = re.compile(rf"^[0-9a-f]{{{SHORT_HASH_LEN}}}$")
FULL_GIT_SHA_PATTERN = re.compile(r"^[0-9a-f]{40}$")
GEOIP_CN = "usr/share/myopenwrt/geoip-cn.srs"
GEOIP_CN_SHA256 = "d6e50145ad38551756968453daa4477a4b8446870db93d4720fe1a2e5a390592"
OVERLAY_ROOT = "openwrt/overlay/"
MANIFEST = "openwrt/overlay-manifest.json"
STARTUP_LINKS = {
    "etc/rc.d/S95myopenwrt": "../init.d/myopenwrt",
    "etc/rc.d/K10myopenwrt": "../init.d/myopenwrt",
    "etc/rc.d/S96myopenwrt-proxy": "../init.d/myopenwrt-proxy",
    "etc/rc.d/K09myopenwrt-proxy": "../init.d/myopenwrt-proxy",
}
BUILDER = (
    "build.py", "compose.yaml", "docker/Dockerfile", "package.json",
    "builder/__init__.py", "builder/archive.py", "builder/image_check.py",
    "builder/singbox_builder.py", "builder/speedtest.go",
    "builder/imagebuilder.sh", "builder/layout.py", "builder/ramtest.py",
)


def app_version(root):
    version = json.loads((Path(root) / "package.json").read_text(encoding="utf-8")).get("version", "")
    if not VERSION_PATTERN.fullmatch(version):
        raise ValueError(f"Invalid semantic version in package.json: {version!r}")
    return version


def git_short_hash(root):
    try:
        proc = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--verify", "HEAD"],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=5,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    commit = proc.stdout.strip().lower() if proc.returncode == 0 else ""
    if FULL_GIT_SHA_PATTERN.fullmatch(commit):
        return commit[:SHORT_HASH_LEN]
    return None


def overlay_files(root, html):
    source = Path(root) / "openwrt"
    rootfs = source / "rootfs"
    ucode = source / "ucode"
    defaults = "etc/uci-defaults/99-myopenwrt"
    service = "etc/init.d/myopenwrt"
    proxy_service = "etc/init.d/myopenwrt-proxy"
    vm_sysctl = "etc/sysctl.d/20-myopenwrt-vm.conf"
    tproxy_script = "usr/lib/myopenwrt/tproxy.sh"
    acl = "usr/share/rpcd/acl.d/myopenwrt.json"
    return {
        defaults: (rootfs / defaults, 0o755),
        service: (rootfs / service, 0o755),
        proxy_service: (rootfs / proxy_service, 0o755),
        vm_sysctl: (rootfs / vm_sysctl, 0o644),
        tproxy_script: (rootfs / tproxy_script, 0o755),
        GEOIP_CN: (rootfs / GEOIP_CN, 0o644),
        acl: (rootfs / acl, 0o644),
        "usr/lib/myopenwrt/collector.uc": (ucode / "collector.uc", 0o644),
        "usr/lib/myopenwrt/history.uc": (ucode / "history.uc", 0o644),
        "usr/lib/myopenwrt/ports.uc": (ucode / "ports.uc", 0o644),
        "usr/lib/myopenwrt/operations.uc": (ucode / "operations.uc", 0o644),
        "usr/lib/myopenwrt/configuration.uc": (ucode / "configuration.uc", 0o644),
        "usr/lib/myopenwrt/admin.uc": (ucode / "admin.uc", 0o644),
        "usr/lib/myopenwrt/wan.uc": (ucode / "wan.uc", 0o644),
        "usr/lib/myopenwrt/proxy.uc": (ucode / "proxy.uc", 0o644),
        "usr/lib/myopenwrt/proxy/controller.uc": (ucode / "proxy/controller.uc", 0o644),
        "usr/lib/myopenwrt/proxy/config.uc": (ucode / "proxy/config.uc", 0o644),
        "usr/lib/myopenwrt/proxy/library.uc": (ucode / "proxy/library.uc", 0o644),
        "www/cgi-bin/my-openwrt": (ucode / "gateway.uc", 0o755),
        "www/my-openwrt/index.html": (Path(html), 0o644),
    }


def archive_entry(bundle, name, data, mode):
    record = tarfile.TarInfo(name)
    record.size = len(data)
    record.mode = mode
    record.mtime = 0
    record.uid = 0
    record.gid = 0
    record.uname = "root"
    record.gname = "root"
    bundle.addfile(record, io.BytesIO(data))


def stage(root, html, output, *, git_root=None):
    root = Path(root)
    version = app_version(root)
    git_rev = git_short_hash(git_root if git_root is not None else root)
    overlay = {}
    with Path(output).open("wb") as raw_out:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw_out, mtime=0) as gz_out:
            with tarfile.open(fileobj=gz_out, mode="w") as bundle:
                for path in BUILDER:
                    archive_entry(bundle, path, (root / path).read_bytes(), 0o644)
                for target, (source, mode) in overlay_files(root, html).items():
                    data = source.read_bytes()
                    if target == GEOIP_CN and hashlib.sha256(data).hexdigest() != GEOIP_CN_SHA256:
                        raise ValueError("Unexpected GeoIP CN rule set")
                    overlay[target] = dict(sha256=hashlib.sha256(data).hexdigest(), mode=mode)
                    archive_entry(bundle, OVERLAY_ROOT + target, data, mode)
                manifest = dict(version=version, files=overlay, symlinks=STARTUP_LINKS)
                if git_rev:
                    manifest["git"] = git_rev
                archive_entry(bundle, MANIFEST, json.dumps(manifest, indent=2, sort_keys=True).encode(), 0o644)
    with tarfile.open(output, "r:gz") as bundle:
        expected = set(BUILDER) | {OVERLAY_ROOT + target for target in overlay} | {MANIFEST}
        if set(bundle.getnames()) != expected:
            raise ValueError("Unexpected firmware input files")
        for target, entry in overlay.items():
            name = OVERLAY_ROOT + target
            if (hashlib.sha256(bundle.extractfile(name).read()).hexdigest() != entry["sha256"]
                    or bundle.getmember(name).mode != entry["mode"]):
                raise ValueError(f"Invalid firmware input {target}")


def stage_input_archive(root, html, *, directory=None, git_root=None):
    root = Path(root)
    html = Path(html)
    target_dir = Path(directory) if directory is not None else html.parent
    target_dir.mkdir(parents=True, exist_ok=True)
    version = app_version(root)
    effective_git_root = git_root if git_root is not None else root
    with tempfile.TemporaryDirectory(dir=target_dir) as temporary:
        staged = Path(temporary) / "staged.tar.gz"
        stage(root, html, staged, git_root=effective_git_root)
        archive_sha = hashlib.sha256(staged.read_bytes()).hexdigest()
        short_id = git_short_hash(effective_git_root) or archive_sha[:SHORT_HASH_LEN]
        output = target_dir / f"myopenwrt-{version}-{short_id}.tar.gz"
        for stale in target_dir.glob("myopenwrt-*.tar.gz"):
            if stale != output:
                stale.unlink()
        staged.replace(output)
    return output, archive_sha, short_id


def staged_manifest(root):
    return json.loads((Path(root) / MANIFEST).read_text(encoding="utf-8"))
