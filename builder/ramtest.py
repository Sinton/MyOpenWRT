"""Package one specific official OpenWrt initramfs for offline R4A testing.

This program has no network or router access. The artifact is RAM-only.
"""
from pathlib import Path
import hashlib
import lzma
import struct
import subprocess
import zlib

REFERENCE = Path("/downloads/reference-only/openwrt-25.12.7-ramips-mt7621-xiaomi_mi-router-4a-gigabit-initramfs-kernel.bin")
EXPECTED = "3390c59e59b84b6f2e50ea1c151e82bd1c2818d9c46d521af53c36dc3c99505f"
OUTPUT = Path("/out/ram-only")
PART = "/palmbus@1e000000/spi@b00/flash@0/partitions"
ETH = "/ethernet@1e100000"
SW = ETH + "/mdio-bus/switch@1f"
DT = Path("/work/board.dtb")
STREAM_OFFSET = 0x168C
TREE_OFFSET = 0xE789A0


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_uimage(image):
    magic, hcrc, _, size, load, entry, crc = struct.unpack_from(">7I", image)
    require(magic == 0x27051956 and len(image) == size + 64, "invalid uImage")
    require(load == entry == 0x80001000, "unexpected load address")
    require(hcrc == zlib.crc32(image[:4] + bytes(4) + image[8:64]), "header CRC")
    require(crc == zlib.crc32(image[64:]), "payload CRC")


def fdt(*args):
    return subprocess.check_output(["fdtget", *args], text=True).strip()


def get(path, prop):
    return fdt("-t", "x", DT, path, prop)


def check_tree():
    require(fdt(DT, "/", "model") == "Xiaomi Mi Router 4A Gigabit Edition", "wrong model")
    require(get(ETH + "/mac@1", "phy-handle") == get(SW + "/mdio/ethernet-phy@4", "phandle"), "WAN PHY")
    for port, label in [(2, "lan2"), (3, "lan1")]:
        node = SW + f"/ports/port@{port}"
        require(fdt(DT, node, "status") == "okay" and fdt(DT, node, "label") == label, "LAN layout")
    factory = PART + "/partition@40000"
    require(fdt("-l", DT, PART) == "partition@40000", "unexpected extra partitions")
    require(fdt(DT, factory, "label") == "factory" and get(factory, "reg") == "40000 10000", "factory offset")
    require("read-only" in fdt("-p", DT, factory).splitlines(), "factory must be read-only")
    for cell in ("eeprom@0", "eeprom@8000", "macaddr@e000", "macaddr@e006"):
        require(get(factory + "/nvmem-layout/" + cell, "phandle"), "missing factory cell")


def decode(stream):
    dec = lzma.LZMADecompressor(format=lzma.FORMAT_ALONE, memlimit=128 << 20)
    data = dec.decompress(stream, max_length=32 << 20)
    require(dec.eof and not any(dec.unused_data), "invalid LZMA stream")
    return data


def build():
    image = REFERENCE.read_bytes()
    require(hashlib.sha256(image).hexdigest() == EXPECTED, "unknown input, refusing to adapt")
    check_uimage(image)
    old = image[STREAM_OFFSET:]
    raw = decode(old)
    dtb = raw[TREE_OFFSET:]
    require(struct.unpack_from(">II", dtb) == (0xD00DFEED, len(dtb)), "unexpected DTB boundary")
    DT.write_bytes(dtb)
    # Keep only the read-only calibration partition and all of its nvmem references.
    factory = PART + "/partition@50000"
    require(fdt(DT, factory, "label") == "factory", "unexpected official layout")
    for node in fdt("-l", DT, PART).splitlines():
        if PART + "/" + node != factory:
            subprocess.run(["fdtput", "-r", DT, PART + "/" + node], check=True)
    subprocess.run(["fdtput", "-t", "x", DT, factory, "reg", "40000", "10000"], check=True)
    data = DT.read_bytes()
    require(data.count(b"partition@50000\0") == 1, "unexpected node name")
    DT.write_bytes(data.replace(b"partition@50000\0", b"partition@40000\0"))
    check_tree()
    # Keep the exact loader, offsets and unpacked length of the official image.
    new_dtb = DT.read_bytes()
    require(len(new_dtb) <= len(dtb), "DTB too large")
    payload = raw[:TREE_OFFSET] + new_dtb.ljust(len(dtb), b"\0")
    filters = [dict(id=lzma.FILTER_LZMA1, dict_size=8388608, lc=1, lp=2, pb=2,
                    mode=lzma.MODE_NORMAL, nice_len=224, mf=lzma.MF_BT4)]
    packed = lzma.compress(payload, format=lzma.FORMAT_ALONE, filters=filters)
    print("LZMA original / test", len(old), len(packed), flush=True)
    require(packed[:5] == old[:5] and len(packed) <= len(old), "loader capacity exceeded")
    stream = (old[:13] + packed[13:]).ljust(len(old), b"\0")
    result = bytearray(image[:STREAM_OFFSET] + stream)
    result[32:64] = b"R4A RAM ONLY - DO NOT FLASH".ljust(32, b"\0")
    struct.pack_into(">I", result, 24, zlib.crc32(result[64:]))
    struct.pack_into(">I", result, 4, 0)
    struct.pack_into(">I", result, 4, zlib.crc32(result[:64]))
    check_uimage(result)
    require(len(result) == len(image) and result[64:STREAM_OFFSET] == image[64:STREAM_OFFSET], "loader changed")
    unpacked = decode(result[STREAM_OFFSET:])
    require(unpacked == payload, "round-trip failed")
    DT.write_bytes(unpacked[TREE_OFFSET:TREE_OFFSET + len(new_dtb)])
    check_tree()
    test = Path("/work/r4a-ram-only.uImage")
    test.write_bytes(result)
    subprocess.run(["dumpimage", "-l", test], check=True)
    OUTPUT.mkdir(exist_ok=True)
    (OUTPUT / test.name).write_bytes(result)
    (OUTPUT / "SHA256SUMS.txt").write_text(hashlib.sha256(result).hexdigest() + "  " + test.name + "\n")
    print("Verified offline: WAN PHY4, LAN2/3, factory @ 0x40000 read-only. No flash installation.")


if __name__ == "__main__":
    build()
