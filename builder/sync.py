"""Audit the running initramfs overlay and update only the verified dashboard."""
import hashlib
from http.client import HTTPConnection, HTTPSConnection
from pathlib import Path
import shlex
import subprocess
import tarfile
from urllib.parse import urlsplit

from .snapshot import BOARD, ssh_command
from .archive import OVERLAY_ROOT, SHORT_HASH_LEN, SHORT_HASH_PATTERN, app_version, git_short_hash, overlay_files
from .lab import DEVICE_CHECK, TIMEOUT

DASHBOARD = "www/my-openwrt/index.html"
FIRST_BOOT = "etc/uci-defaults/99-myopenwrt"
PAGE = "/my-openwrt/"

# Keep the replacement on the same filesystem. An interrupted upload never replaces the page.
REPLACE = r"""
page=/www/my-openwrt/index.html
[ -f "$page" ] && [ ! -L "$page" ]
umask 077
tmp=$(mktemp /root/myopenwrt-page.XXXXXX)
trap 'rm -f "$tmp"' EXIT
cat > "$tmp"
[ "$(sha256sum "$tmp" | cut -d ' ' -f1)" = "$4" ]
chmod 644 "$tmp"
[ "$(sha256sum "$page" | cut -d ' ' -f1)" = "$3" ]
mv -f "$tmp" "$page"
"""


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verified_files(root, html, *, git_root=None):
    prefix = f"myopenwrt-{app_version(root)}-"
    suffix = ".tar.gz"
    matches = [
        candidate for candidate in sorted(Path(html).parent.glob(f"{prefix}*{suffix}"))
        if SHORT_HASH_PATTERN.fullmatch(candidate.name[len(prefix):-len(suffix)])
    ]
    if len(matches) != 1:
        raise ValueError("Missing or ambiguous firmware input archive. Run build.py firmware-input.")
    archive = matches[0]
    short_tag = archive.name[len(prefix):-len(suffix)]
    expected_tag = git_short_hash(git_root if git_root is not None else root) or digest(archive.read_bytes())[:SHORT_HASH_LEN]
    if short_tag != expected_tag:
        raise ValueError(f"Stale firmware input tag {short_tag} (expected {expected_tag}). Run build.py firmware-input.")
    expected = {}
    with tarfile.open(archive, "r:gz") as bundle:
        for name, (source, mode) in overlay_files(root, html).items():
            member = bundle.getmember(OVERLAY_ROOT + name)
            data = source.read_bytes()
            if not member.isfile() or member.mode != mode or bundle.extractfile(member).read() != data:
                raise ValueError(f"Stale firmware input: {name}. Run build.py firmware-input.")
            if name != FIRST_BOOT:
                expected[name] = digest(data)
    return expected


def read_page(origin):
    url = urlsplit(origin)
    connection = HTTPSConnection if url.scheme == "https" else HTTPConnection
    client = connection(url.hostname, timeout=TIMEOUT)
    try:
        client.request("GET", PAGE, headers={"Cache-Control": "no-cache"})
        response = client.getresponse()
        if response.status != 200:
            raise RuntimeError(f"Dashboard returned HTTP {response.status}")
        return response.read()
    finally:
        client.close()


def audit(expected, remote, page):
    paths = shlex.join(["/" + name for name in expected])
    result = remote(f'for f in {paths}; do if [ -f "$f" ] && [ ! -L "$f" ]; then sha256sum "$f"; fi; done')
    actual = {}
    for line in result.decode().splitlines():
        value, path = line.split()
        actual[path.lstrip("/")] = value
    differences = [name for name in expected if expected[name] != actual.get(name)]
    if actual.get(DASHBOARD) != digest(page):
        raise RuntimeError("HTTP dashboard differs from the SSH target. No verified deployment.")
    return differences


def sync(expected, dashboard, remote, fetch, update):
    if digest(dashboard) != expected[DASHBOARD]:
        raise ValueError("Dashboard changed after validation")
    previous = fetch()
    differences = audit(expected, remote, previous)
    if not differences:
        return
    if not update or differences != [DASHBOARD]:
        raise RuntimeError("Runtime differences: " + ", ".join(differences))
    old = digest(previous)
    new = expected[DASHBOARD]
    print(f"Updating {DASHBOARD}: {old} -> {new}", flush=True)
    remote(REPLACE, previous_hash=old, payload=dashboard)
    try:
        if audit(expected, remote, fetch()):
            raise RuntimeError("Runtime changed during dashboard update")
    except Exception:
        remote(REPLACE, previous_hash=new, payload=previous)
        if fetch() != previous:
            raise RuntimeError("Dashboard rollback could not be verified")
        print("Previous dashboard restored.")
        raise


def verify_runtime(root, html, origin, source, known_hosts, *, update):
    target = urlsplit(origin).hostname
    ssh = ssh_command(target, source, known_hosts)
    expected = verified_files(root, html)

    def remote(script, *, previous_hash=None, payload=b""):
        args = [BOARD, target]
        if previous_hash is not None:
            args.extend([previous_hash, digest(payload)])
        command = "sh -c " + shlex.quote(DEVICE_CHECK + "\n" + script) + " myopenwrt " + shlex.join(args)
        return subprocess.run([*ssh, command], input=payload, stdout=subprocess.PIPE,
                              timeout=TIMEOUT, check=True).stdout

    try:
        sync(expected, html.read_bytes(), remote, lambda: read_page(origin), update)
    except RuntimeError as error:
        raise SystemExit(str(error)) from error
    print(f"Verified {len(expected)} runtime files and {origin}{PAGE} SHA256 {expected[DASHBOARD]}")
