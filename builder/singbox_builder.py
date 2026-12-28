"""Measure one proxy at a time on an isolated R4A, using the existing offline builder."""

import gzip
import hashlib
import json
import os
from pathlib import Path
import platform
import runpy
import shutil
import subprocess
import sys
import tempfile
from urllib.request import urlopen


CORES = {
    "sing-box-slim": "sing-box-1.13.21.tar.gz",
    "sing-box": "sing-box-tiny-1.13.21-r2.apk",
    "xray": "xray-core-26.11.9-r2.apk",
    "mihomo": "mihomo-linux-mipsle-softfloat-v1.19.36.gz",
}
GO_ARCHIVE = "go1.26.12.linux-amd64.tar.gz"
SB_MODCACHE = "sing-box-1.13.21-modcache.tar.zst"
SLIM_TAGS = "with_utls,with_clash_api,badlinkname,tfogo_checklinkname0"
RELEASE = "https://downloads.openwrt.org/releases/25.12.7/"
KERNEL_ABI = "6.12.122-1-056a353a2942e6b1168b526f60e3c1e1"
MODULES = "targets/ramips/mt7621/kmods/" + KERNEL_ABI + "/"
LOOP = "kmod-loop-6.12.122-r1.apk"
HASHES = {
    LOOP: "3d0f8032d5517d3a1f6b493e01ef417cf6736ff101ad739516b01cc4efd58a14",
    GO_ARCHIVE: "625e6b3f7170876645a980a9c5813c1bba8b3182ba2d06f002b8dcbb599b9f1f",
    CORES["sing-box-slim"]: "c994018d7c2a8fc9fcf6080e4b9cc4f2f915e755342238b77e46fc0806fe96db",
    SB_MODCACHE: "ff0051172f57ec30d69d35055fca3a64d85ebde4e0b447949deab0eb4b78e65d",
    CORES["sing-box"]: "fe2cd4fd7a5ba4ca42c643ab1c796aff9e4da1dd065d6dd3789a1fdb22dc20b8",
    CORES["xray"]: "f0916e16ef6e8b92e4a6c63a341446556cb4a104c23e46ef8b855f248074c38f",
    CORES["mihomo"]: "9f3675475ad3db8241ba05d505e47bbcf2ef7bc2548c9eb791bdcb9a8c5520af",
    "kmod-nf-tproxy-6.12.122-r1.apk": "454daf6f0badb0344d16b164a8c12e2fda9e87bdc41a4144f414adc5fb6978c4",
    "kmod-nft-tproxy-6.12.122-r1.apk": "9ce2ea6d6c4542d1d8a727f99b5662b4a4c92d8aa14614f130858945f9d35646",
    "kmod-nf-socket-6.12.122-r1.apk": "67fe9c62b4d07a1f7d45a0c86ad9e87914954eb0fd1f6547fcf6d33cca65d837",
    "kmod-nft-socket-6.12.122-r1.apk": "3f9c8348d0e613903173541ae1788cc1e8059a9340ffa28607fbb685b9bf560f",
    "kmod-inet-diag-6.12.122-r1.apk": "f932bab56dc69651ae08952a339accbde79454b9426dbb7ff036db5b119f4b5e",
    "kmod-tun-6.12.122-r1.apk": "e29cf0ed6235d3f6211cb76e309324d4fdac1b21a6b829cdac945ccebdcdc32b",
    "ucode-mod-uclient-2026.06.07~daad21fa-r2.apk": "e8a297a4ea8c83fee42780c07ffe54bd608b1e38c6e441b1a5694c606efbc0bf",
}
IB_ARCHIVE = "openwrt-imagebuilder-25.12.7-ramips-mt7621.Linux-x86_64.tar.zst"
IB_HASH = "942550b7cbc6bb891701e2c1bac2861515b0b3364df49c5af2466659b496bd3a"
WORK = Path("/work")
IB = WORK / "ib"
OUTPUT = Path("/results")


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def apk_feed_dir(name):
    if name.startswith("kmod-"):
        return MODULES
    if name.startswith("ucode-mod-"):
        return "packages/mipsel_24kc/base/"
    return "packages/mipsel_24kc/packages/"


def fetch(cache):
    cache.mkdir(parents=True, exist_ok=True)
    for name, expected in HASHES.items():
        path = cache / name
        if path.is_file() and digest(path) == expected:
            continue
        if name == SB_MODCACHE:
            raise ValueError(f"Missing pinned offline Go module cache: {path}")
        if name == GO_ARCHIVE:
            url = "https://dl.google.com/go/" + name
        elif name == CORES["sing-box-slim"]:
            url = "https://github.com/SagerNet/sing-box/archive/refs/tags/v1.13.21.tar.gz"
        elif name == CORES["mihomo"]:
            url = "https://github.com/MetaCubeX/mihomo/releases/download/v1.19.36/" + name
        else:
            url = RELEASE + apk_feed_dir(name) + name
        with urlopen(url, timeout=120) as response:
            body = response.read(100 << 20)
        if hashlib.sha256(body).hexdigest() != expected:
            raise ValueError(f"Unexpected download: {name}")
        with tempfile.TemporaryDirectory(dir=cache) as directory:
            temporary = Path(directory) / name
            temporary.write_bytes(body)
            temporary.replace(path)


def prepare_builder(cache=Path("/cache"), *, slim_only=False):
    archive = Path("/downloads") / IB_ARCHIVE
    if digest(archive) != IB_HASH:
        raise ValueError("Unknown ImageBuilder")
    IB.mkdir()
    subprocess.run(["tar", "--zstd", "--strip-components=1", "-xf", archive], cwd=IB, check=True)
    apk = IB / "staging_dir/host/bin/apk"
    feeds = WORK / "feeds"
    shutil.copytree("/downloads/feeds-25.12.7", feeds)
    repositories = WORK / "repositories"
    original = (IB / "repositories").read_text().splitlines()[:5]
    entries = [feeds / index.removeprefix(RELEASE) for index in original]
    if len(entries) != 5 or not all(p.is_relative_to(feeds) and p.is_file() for p in entries):
        raise ValueError("Unexpected package indexes")
    repositories.write_text("".join(str(path) + "\n" for path in entries))
    (IB / "repositories").write_bytes(repositories.read_bytes())
    for name, expected in HASHES.items():
        if slim_only and (not name.startswith(("kmod-", "ucode-mod-uclient-")) or name == LOOP):
            continue
        source = cache / name
        if digest(source) != expected:
            raise ValueError(f"Invalid cached file: {name}")
        if source.suffix == ".apk":
            shutil.copyfile(source, feeds / apk_feed_dir(name) / name)
    if slim_only:
        return
    # OpenWrt signs the feed indexes. Resolve packages through those indexes, including dependencies.
    dest = WORK / "verified"
    dest.mkdir()
    subprocess.run([apk, "--root", dest, "--keys-dir", IB / "keys", "--repositories-file", repositories,
                    "--arch", "mipsel_24kc", "--no-network", "add", "--initdb", "--no-scripts",
                    "--usermode", "kmod-loop", "kmod-nft-tproxy", "kmod-nft-socket", "sing-box-tiny",
                    "xray-core"], check=True)


def patch_sing_box_unified_delay(src_root: Path):
    proxies_go = src_root / "experimental/clashapi/proxies.go"
    proxies_txt = proxies_go.read_text(encoding="utf-8")
    strip_http = '\t\turl := query.Get("url")\n\t\tif strings.HasPrefix(url, "http://") {\n\t\t\turl = ""\n\t\t}\n'
    if strip_http not in proxies_txt:
        raise ValueError("Unexpected Clash API proxies.go structure")
    proxies_go.write_text(proxies_txt.replace(strip_http, '\t\turl := strings.TrimSpace(query.Get("url"))\n', 1), encoding="utf-8")

    urltest_go = src_root / "common/urltest/urltest.go"
    urltest_txt = urltest_go.read_text(encoding="utf-8")
    old_default = 'link = "https://www.gstatic.com/generate_204"'
    new_default = 'link = "http://www.gstatic.com/generate_204"'
    old_tail = (
        "\tresp, err := client.Do(req.WithContext(ctx))\n"
        "\tif err != nil {\n"
        "\t\treturn\n"
        "\t}\n"
        "\tresp.Body.Close()\n"
        "\tt = uint16(time.Since(start) / time.Millisecond)\n"
        "\treturn"
    )
    new_tail = (
        "\tresp, err := client.Do(req.WithContext(ctx))\n"
        "\tif err != nil {\n"
        "\t\treturn\n"
        "\t}\n"
        "\tresp.Body.Close()\n"
        "\tt = uint16(time.Since(start) / time.Millisecond)\n"
        "\tif t == 0 {\n"
        "\t\tt = 1\n"
        "\t}\n"
        "\tif !resp.Close {\n"
        "\t\treq2, err2 := http.NewRequest(http.MethodHead, link, nil)\n"
        "\t\tif err2 == nil {\n"
        "\t\t\tstart2 := time.Now()\n"
        "\t\t\tresp2, err2 := client.Do(req2.WithContext(ctx))\n"
        "\t\t\tif err2 == nil {\n"
        "\t\t\t\tresp2.Body.Close()\n"
        "\t\t\t\tt = uint16(time.Since(start2) / time.Millisecond)\n"
        "\t\t\t\tif t == 0 {\n"
        "\t\t\t\t\tt = 1\n"
        "\t\t\t\t}\n"
        "\t\t\t}\n"
        "\t\t}\n"
        "\t}\n"
        "\treturn"
    )
    if old_default not in urltest_txt or old_tail not in urltest_txt:
        raise ValueError("Unexpected urltest.go structure")
    urltest_go.write_text(
        urltest_txt.replace(old_default, new_default, 1).replace(old_tail, new_tail, 1),
        encoding="utf-8",
    )


def add_speed_test(src_root: Path):
    folder = src_root / "experimental/clashapi"
    routes = folder / "proxies.go"
    code = routes.read_text(encoding="utf-8")
    anchor = 'r.Get("/", getProxies(server))'
    if code.count(anchor) != 1:
        raise ValueError("Unexpected Clash API proxy routes")
    routes.write_text(code.replace(anchor, anchor + '\n\tr.Post("/myopenwrt-speed", speedHandler(server))'), encoding="utf-8")
    source = Path(__file__).resolve().parent / "speedtest.go"
    if not source.exists() and Path(__file__).resolve() == Path("/lab.py"):
        source = Path("/builder/speedtest.go")
    shutil.copyfile(source, folder / "myopenwrt_speed.go")


def build_custom_sing_box(cache=Path("/cache")):
    for name in (GO_ARCHIVE, CORES["sing-box-slim"], SB_MODCACHE):
        source = cache / name
        if digest(source) != HASHES[name]:
            raise ValueError(f"Invalid cached file: {name}")
    scratch = WORK / "go-build"
    (scratch / "tmp").mkdir(parents=True)
    try:
        subprocess.run(["tar", "-xzf", cache / GO_ARCHIVE, "-C", scratch], check=True)
        subprocess.run(["tar", "-xzf", cache / CORES["sing-box-slim"], "-C", scratch], check=True)
        subprocess.run(["tar", "--zstd", "-xf", cache / SB_MODCACHE, "-C", scratch], check=True)
        patch_sing_box_unified_delay(scratch / "sing-box-1.13.21")
        add_speed_test(scratch / "sing-box-1.13.21")
        dest = WORK / "verified-custom"
        dest.mkdir(exist_ok=True)
        out = dest / "sing-box-slim"
        env = dict(os.environ,
                   PATH=f"{scratch}/go/bin:" + os.environ.get("PATH", ""),
                   HOME=str(scratch / "home"),
                   TMPDIR=str(scratch / "tmp"),
                   GOTMPDIR=str(scratch / "tmp"),
                   GOPATH=str(scratch / "gopath"),
                   GOCACHE=str(scratch / "gocache"),
                   GOTOOLCHAIN="local",
                   GOPROXY=f"file://{scratch}/moddownload",
                   CGO_ENABLED="0",
                   GOOS="linux",
                   GOARCH="mipsle",
                   GOMIPS="softfloat")
        subprocess.run(["go", "build", "-trimpath", "-tags", SLIM_TAGS,
                        "-ldflags", "-X github.com/sagernet/sing-box/constant.Version=1.13.21 -s -w -buildid= -checklinkname=0",
                        "-o", str(out), "./cmd/sing-box"],
                       cwd=scratch / "sing-box-1.13.21", env=env, check=True)
        out.chmod(0o755)
    finally:
        shutil.rmtree(scratch, ignore_errors=True)


def executable(core):
    filename = CORES[core]
    if core == "sing-box-slim":
        return (WORK / "verified-custom/sing-box-slim").read_bytes()
    if core == "mihomo":
        with gzip.open(Path("/cache") / filename) as stream:
            return stream.read(80 << 20)
    return (WORK / "verified/usr/bin" / core).read_bytes()


TPROXY_KMODS = (
    "nf_tproxy_ipv4.ko",
    "nf_tproxy_ipv6.ko",
    "nft_tproxy.ko",
    "nf_socket_ipv4.ko",
    "nf_socket_ipv6.ko",
    "nft_socket.ko",
)


def prepare_images(cores):
    kmods_dir = WORK / "verified/lib/modules/6.12.122"
    for mod_name in ("loop.ko", *TPROXY_KMODS):
        module = kmods_dir / mod_name
        shutil.copyfile(module, OUTPUT / mod_name)
        print(mod_name, digest(module))
    for core in cores:
        data = executable(core)
        if data[:6] != b"\x7fELF\x01\x01" or data[18:20] != b"\x08\x00":
            raise ValueError("Expected a little-endian MIPS executable")
        source = WORK / core
        source.write_bytes(data)
        source.chmod(0o755)
        image = WORK / (core + ".sqfs")
        subprocess.run(["mksquashfs", source, image, "-all-root", "-comp", "xz", "-b", "256K",
                        "-noappend", "-no-progress", "-processors", "2"], stdout=subprocess.DEVNULL, check=True)
        if subprocess.check_output(["unsquashfs", "-cat", image, core]) != data:
            raise ValueError("SquashFS round trip failed")
        metadata = {"package": CORES[core], "programBytes": len(data), "imageBytes": image.stat().st_size,
                    "sha256": digest(image)}
        shutil.copyfile(image, OUTPUT / image.name)
        (OUTPUT / (core + ".json")).write_text(json.dumps(metadata))
        print(core, metadata, flush=True)


def run_builder(root, args, firmware):
    from builder.archive import stage

    if platform.system() != "Linux":
        raise SystemExit("Use the WSL2 Ubuntu build.py entry for the container operations")
    store = args.firmware_store
    if not store or not store.is_absolute() or not (store / "downloads" / IB_ARCHIVE).is_file():
        raise SystemExit("Pass the Linux --firmware-store pointing at the R4A ImageBuilder cache.")
    lab = root / "dist/proxy-lab"
    cache = store / "downloads/proxy-cache"
    images = lab / "images"
    images.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=lab) as directory:
        stage_dir = Path(directory)
        if args.action in {"proxy-size", "proxy-candidate"}:
            stage(root, firmware, stage_dir / "input.tar.gz")
        env = dict(os.environ, R4A_STORE=str(store), R4A_UID=str(os.getuid()), R4A_GID=str(os.getgid()))
        command = ["docker", "compose", "run", "--rm", "--no-deps", "--pull", "never", "-T",
                   "-v", f"{root}/builder/singbox_builder.py:/lab.py:ro", "-v", f"{cache}:/cache:ro",
                   "-v", f"{stage_dir}:/inputs:ro", "-v", f"{images}:/results",
                   "builder", "python3", "-B", "-u", "/lab.py", args.action]
        if args.core:
            command.append(args.core)
        subprocess.run(command, env=env, cwd=root, check=True)


def size_images(cores):
    (WORK / "bundle").mkdir()
    subprocess.run(["tar", "-xzf", "/inputs/input.tar.gz", "-C", WORK / "bundle"], check=True)
    # Mihomo's compressed executable alone exceeds the ImageBuilder ceiling.
    variants = [name for name in cores if name != "mihomo"]
    if len(cores) > 1:
        variants = ["loop", *variants]
    for variant in variants:
        profile_kind = "Wi-Fi" if variant == "sing-box-slim" else "wired"
        print(f"Sizing {profile_kind} profile:", variant, flush=True)
        subprocess.run(["bash", "/builder/imagebuilder.sh", "--measure", variant], check=True)
        shutil.rmtree(WORK / "files")


def run(root, args, firmware):
    if args.action == "proxy-lab":
        measure = runpy.run_path(str(root / "tests/support/proxy_device.py"))["measure"]
        return measure(root / "dist/proxy-lab", args, CORES)
    default_store = Path("/mnt/h/R4A-OpenWrt") if platform.system() != "Windows" else Path("H:/R4A-OpenWrt")
    store_path = args.firmware_store or default_store
    cache_dir = store_path / "downloads/proxy-cache"
    if platform.system() == "Windows":
        fetch(cache_dir)
        command = ["wsl.exe", "-d", "Ubuntu", "--exec", "python3", "-B", "build.py", args.action,
                   "--firmware-store", str(args.firmware_store or "/mnt/h/R4A-OpenWrt").replace("\\", "/")]
        if args.core:
            command.extend(["--core", args.core])
        subprocess.run(command, cwd=root, check=True)
    else:
        fetch(cache_dir)
        run_builder(root, args, firmware)


def export_candidate():
    (WORK / "bundle").mkdir()
    subprocess.run(["tar", "-xzf", "/inputs/input.tar.gz", "-C", WORK / "bundle"], check=True)
    manifest = json.loads((WORK / "bundle/openwrt/overlay-manifest.json").read_text())
    app_ver = manifest["version"]
    rev_hint = manifest.get("git") or "<sha256[:6]>"
    print(f"Exporting offline Wi-Fi + sing-box-slim firmware: myopenwrt-{app_ver}-{rev_hint}.bin", flush=True)
    subprocess.run(["bash", "/builder/imagebuilder.sh", "--candidate", "sing-box-slim"], check=True)


def build_staged_slim():
    cache = Path("/downloads/proxy-cache")
    build_custom_sing_box(cache)
    prepare_builder(cache, slim_only=True)
    bundle = WORK / "bundle"
    bundle.mkdir()
    (bundle / "openwrt").symlink_to("/openwrt", target_is_directory=True)
    subprocess.run(["bash", "/builder/imagebuilder.sh", "--candidate", "sing-box-slim"], check=True)


if __name__ == "__main__":
    if sys.argv[1] == "firmware-slim":
        build_staged_slim()
        sys.exit(0)
    chosen = (["sing-box-slim"] if sys.argv[1] == "proxy-candidate" else (sys.argv[2:] or list(CORES)))
    if "sing-box-slim" in chosen:
        build_custom_sing_box()
    prepare_builder()
    if sys.argv[1] == "proxy-prepare":
        prepare_images(chosen)
    elif sys.argv[1] == "proxy-size":
        size_images(chosen)
    elif sys.argv[1] == "proxy-candidate":
        export_candidate()
