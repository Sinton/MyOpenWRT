#!/usr/bin/env bash
# Run in the disposable offline builder only.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/builder
archive=/downloads/openwrt-imagebuilder-25.12.7-ramips-mt7621.Linux-x86_64.tar.zst
if [[ ${1:-} != --measure && ${1:-} != --candidate ]]; then
    test -s /openwrt/overlay-manifest.json
    echo "942550b7cbc6bb891701e2c1bac2861515b0b3364df49c5af2466659b496bd3a  $archive" | sha256sum --check
    mkdir /work/ib /work/files
    cd /work/ib
    tar --zstd --strip-components=1 -xf "$archive"
    grep -qx 'CONFIG_SIGNATURE_CHECK=y' .config
    head -5 repositories | sed 's|^https://downloads.openwrt.org/releases/25\.12\.7/|/downloads/feeds-25.12.7/|' > repos.local
    [[ $(wc -l < repos.local) == 5 ]]
    while read -r index; do
        [[ "$index" == /downloads/feeds-25.12.7/*/packages.adb && -s "$index" ]]
    done < repos.local
    cp repos.local repositories
else
    cd /work/ib
    grep -qx 'CONFIG_SIGNATURE_CHECK=y' .config
    mkdir /work/files
fi
profile=xiaomi_mi-router-4a-gigabit
kernel=build_dir/target-mipsel_24kc_musl/linux-ramips_mt7621/$profile-kernel.bin
if [[ ! -f /work/verified-kernel ]]; then
    python3 /builder/layout.py "$kernel"
fi
overlay=/openwrt/overlay
if [[ ${1:-} == --measure || ${1:-} == --candidate ]]; then
    overlay=/work/bundle/openwrt/overlay
fi
cp -a "$overlay/." /work/files/
mkdir -p /work/files/etc/rc.d
ln -s ../init.d/myopenwrt /work/files/etc/rc.d/S95myopenwrt
ln -s ../init.d/myopenwrt /work/files/etc/rc.d/K10myopenwrt
ln -s ../init.d/myopenwrt-proxy /work/files/etc/rc.d/S96myopenwrt-proxy
ln -s ../init.d/myopenwrt-proxy /work/files/etc/rc.d/K09myopenwrt-proxy
sh -n /work/files/etc/uci-defaults/99-myopenwrt
sh -n /work/files/etc/init.d/myopenwrt
sh -n /work/files/etc/init.d/myopenwrt-proxy
sh -n /work/files/usr/lib/myopenwrt/tproxy.sh
packages="luci-light luci-app-firewall luci-i18n-base-zh-cn luci-i18n-firewall-zh-cn luci-proto-ppp"
packages+=" uhttpd rpcd ucode ucode-mod-fs ucode-mod-ubus ucode-mod-uloop ucode-mod-uclient"
options=()
if [[ ${1:-} == --measure || ${1:-} == --candidate ]]; then
    packages+=" kmod-nft-tproxy kmod-nft-socket"
    report_suffix=wired
    variant_arg="${2:-sing-box-slim}"
    case "$variant_arg" in
        sing-box-slim)
            packages+=" kmod-inet-diag kmod-tun"
            mkdir -p /work/files/usr/bin
            install -m 0755 /work/verified-custom/sing-box-slim /work/files/usr/bin/sing-box
            touch /work/files/usr/share/myopenwrt/node-speed-v1
            report_suffix=wifi
            ;;
        sing-box)
            packages+=" -kmod-mt7603 -kmod-mt76x2 -wpad-basic-mbedtls -wifi-scripts -iw sing-box-tiny"
            ;;
        xray)
            packages+=" -kmod-mt7603 -kmod-mt76x2 -wpad-basic-mbedtls -wifi-scripts -iw xray-core"
            ;;
        loop)
            packages+=" -kmod-mt7603 -kmod-mt76x2 -wpad-basic-mbedtls -wifi-scripts -iw kmod-loop"
            ;;
        *) exit 2;;
    esac
    options+=(CONFIG_TARGET_SQUASHFS_BLOCK_SIZE=256)
fi
make image PROFILE="$profile" PACKAGES="$packages" FILES=/work/files "${options[@]}" > /work/build.log 2>&1 || {
    tail -50 /work/build.log >&2
    exit 1
}
base=bin/targets/ramips/mt7621/openwrt-25.12.7-ramips-mt7621-$profile
image=$base-squashfs-sysupgrade.bin
if [[ ${1:-} == --measure ]]; then
    if [[ ! -s "$image" ]]; then
        tail -20 /work/build.log >&2
        exit 1
    fi
    staging_dir/host/bin/fwtool -i /work/metadata.json "$image"
    python3 /builder/image_check.py "$image" "$base.manifest" "$2"
    cp /work/checks.txt "/results/$2-$report_suffix.txt"
    cp "$base.manifest" "/results/$2-$report_suffix.manifest"
    exit 0
fi
staging_dir/host/bin/fwtool -i /work/metadata.json "$image"
if [[ ${1:-} == --candidate ]]; then
    python3 /builder/image_check.py "$image" "$base.manifest" sing-box-slim
else
    python3 /builder/image_check.py "$image" "$base.manifest"
fi
manifest_root=/
if [[ ${1:-} == --candidate ]]; then
    manifest_root=/work/bundle
fi
app_ver=$(python3 -c "from archive import staged_manifest; print(staged_manifest('$manifest_root')['version'])")
git_rev=$(python3 -c "from archive import staged_manifest; print(staged_manifest('$manifest_root').get('git') or '')")
img_sha6=$(sha256sum "$image" | cut -c1-6)
short_id="${git_rev:-$img_sha6}"
pkg_stem="myopenwrt-${app_ver}-${short_id}"
stage=/work/result
mkdir "$stage"
image_name="${pkg_stem}.bin"
cp "$image" "$stage/$image_name"
cp "$base.manifest" "$stage/packages.manifest"
cp /work/metadata.json /work/checks.txt "$stage/"
cd "$stage"
sha256sum "$image_name" packages.manifest metadata.json checks.txt > SHA256SUMS.txt
sha256sum -c SHA256SUMS.txt
output="/out/${pkg_stem}"
staged=$(mktemp -d "/out/.${pkg_stem}.XXXXXXXX")
trap 'find "$staged" -maxdepth 1 -type f -delete; rmdir "$staged"' EXIT
cp -- * "$staged/"
rm -rf "$output"
mv -T -- "$staged" "$output"
trap - EXIT
