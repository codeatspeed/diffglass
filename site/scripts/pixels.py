"""python3 site/scripts/pixels.py : public/media/linux.png, where every pixel is one line of the patch from Linux 6.0 to 6.1.
Needs the patch from bench/setup.sh. The lines go from left to right and from top to bottom."""
import os, struct, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WIDE = 1600
# Unchanged, added, removed, and where a file or a part of it starts. The last one fills the end.
COLORS = [(35, 38, 35), (72, 184, 116), (214, 84, 80), (238, 238, 232), (18, 19, 18)]


def kind(line):
    if line[:4] in (b"--- ", b"+++ ") and line[4:6] in (b"a/", b"b/", b"/d"): return 3
    return {b"+": 1, b"-": 2, b" ": 0, b"": 0}.get(line[:1], 3)


kinds = bytes(kind(l.rstrip(b"\n")) for l in open(ROOT + "/bench/.data/linux-6.1.patch", "rb"))
high = -(-len(kinds) // WIDE)
kinds = kinds.ljust(WIDE * high, b"\4")


def chunk(name, data):
    return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))


def packed(row):
    """Two pixels in a byte."""
    return bytes(row[i] << 4 | row[i + 1] for i in range(0, WIDE, 2))


rows = b"".join(b"\0" + packed(kinds[y * WIDE:(y + 1) * WIDE]) for y in range(high))
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", WIDE, high, 4, 3, 0, 0, 0)) \
    + chunk(b"PLTE", b"".join(bytes(c) for c in COLORS)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")
with open(ROOT + "/site/public/media/linux.png", "wb") as o: o.write(png)
print(f"{len(kinds.rstrip(bytes([4]))):,} lines, {WIDE} by {high}, {len(png) / 1000:.0f} KB")
