"""Offline kernel adaptation for one known 16 MiB R4A flash layout."""
import ctypes
import hashlib
import lzma
import struct
import subprocess
import sys
import zlib
from pathlib import Path

from ramtest import DT, ETH, SW, PART, STREAM_OFFSET, check_uimage, decode, fdt, get, require

KERNEL_HASH = "ea994c6ddc0348534e48728fefcf93d8a8c5452f5bf4415c49f28b63b0b783bc"
OFFSET = 0xa919a0
PARTITIONS = [
    ("u-boot", 0, 0x30000),
    ("u-boot-env", 0x30000, 0x10000),
    ("factory", 0x40000, 0x10000),
    ("firmware", 0x50000, 0xfb0000),
]


def verify_tree():
    require(fdt(DT, "/", "model") == "Xiaomi Mi Router 4A Gigabit Edition", "model")
    require(fdt(DT, ETH + "/mac@1", "label") == "wan", "wan")
    require(get(ETH + "/mac@1", "phy-handle") == get(SW + "/mdio/ethernet-phy@4", "phandle"), "WAN PHY")
    for index, name in [(2, "lan2"), (3, "lan1")]:
        node = SW + f"/ports/port@{index}"
        require(fdt(DT, node, "label") == name and fdt(DT, node, "status") == "okay", name)
    names = [f"partition@{start:x}" for _, start, _ in PARTITIONS]
    require(fdt("-l", DT, PART).splitlines() == names, "partition list")
    end = 0
    for node, (name, start, size) in zip(names, PARTITIONS):
        path = PART + "/" + node
        require(end == start and fdt(DT, path, "label") == name, name)
        require(get(path, "reg") == f"{start:x} {size:x}", "offset or size")
        require(("read-only" in fdt("-p", DT, path).splitlines()) == (name != "firmware"), "permissions")
        end = start + size
    require(end == 0x1000000 and fdt(DT, path, "compatible") == "denx,uimage", "image partition")
    for consumer, cell in [
        (ETH + "/mac@0", "macaddr@e000"),
        (ETH + "/mac@1", "macaddr@e006"),
        ("/pcie@1e140000/pcie@0,0/wifi@0,0", "eeprom@8000"),
        ("/pcie@1e140000/pcie@1,0/wifi@0,0", "eeprom@0"),
    ]:
        ref = get(PART + "/partition@40000/nvmem-layout/" + cell, "phandle")
        require(ref and get(consumer, "nvmem-cells") == ref, cell)


def adapt_tree(tree):
    require(struct.unpack_from(">II", tree) == (0xd00dfeed, len(tree)), "DTB boundary")
    DT.write_bytes(tree)
    for addr in ("40000", "60000", "70000", "80000"):
        subprocess.run(["fdtput", "-r", DT, PART + "/partition@" + addr], check=True)
    for addr, new, size in [("50000", "40000", "10000"), ("180000", "50000", "fb0000")]:
        path = PART + "/partition@" + addr
        subprocess.run(["fdtput", "-t", "x", DT, path, "reg", new, size], check=True)
        # Let libfdt realign the structure and update offsets for shorter names.
        lib = ctypes.CDLL("libfdt.so.1")
        data = ctypes.create_string_buffer(DT.read_bytes())
        node = lib.fdt_path_offset(data, path.encode())
        require(node >= 0 and lib.fdt_set_name(data, node, ("partition@" + new).encode()) == 0, "rename")
        require(lib.fdt_pack(data) == 0, "pack")
        DT.write_bytes(data.raw[:struct.unpack_from(">I", data.raw, 4)[0]])
    verify_tree()
    require(DT.stat().st_size <= len(tree), "DTB grew")
    return DT.read_bytes().ljust(len(tree), b"\0")


def adapt(kernel):
    image = kernel.read_bytes()
    require(hashlib.sha256(image).hexdigest() == KERNEL_HASH, "unrecognized kernel")
    check_uimage(image)
    old = image[STREAM_OFFSET:]
    raw = decode(old)
    payload = raw[:OFFSET] + adapt_tree(raw[OFFSET:])
    for nice in (128, 224, 273, 96):
        filters = [dict(id=lzma.FILTER_LZMA1, dict_size=8388608, lc=1, lp=2, pb=2,
                        mode=lzma.MODE_NORMAL, nice_len=nice, mf=lzma.MF_BT4)]
        packed = lzma.compress(payload, format=lzma.FORMAT_ALONE, filters=filters)
        print("LZMA length / capacity", len(packed), len(old), flush=True)
        if len(packed) <= len(old):
            break
    require(packed[:5] == old[:5] and len(packed) <= len(old), "loader capacity")
    stream = (old[:13] + packed[13:]).ljust(len(old), b"\0")
    result = bytearray(image[:STREAM_OFFSET] + stream)
    struct.pack_into(">I", result, 24, zlib.crc32(result[64:]))
    struct.pack_into(">I", result, 4, 0)
    struct.pack_into(">I", result, 4, zlib.crc32(result[:64]))
    check_uimage(result)
    require(len(result) == len(image) and result[64:STREAM_OFFSET] == image[64:STREAM_OFFSET], "loader changed")
    require(decode(result[STREAM_OFFSET:]) == payload, "round trip")
    kernel.write_bytes(result)
    Path("/work/verified-kernel").write_bytes(result)


if __name__ == "__main__":
    adapt(Path(sys.argv[1]))
