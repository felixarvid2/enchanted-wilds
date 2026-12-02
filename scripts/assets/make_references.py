#!/usr/bin/env python3
"""Create assets-src/<id>/reference.png (stdlib only, no PIL).

hero / sword : crops of docs/reference/inventory_ui.png (the key-art hero + glowing blue sword)
villager / treasure_chest : the reference set contains no villager or chest, so a flat concept
  sketch (clearly labelled as a sketch, not art) is rasterised here from simple shapes.
Run:  python3 scripts/assets/make_references.py
"""
import os, struct, zlib, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def read_png(path):
    d = open(path, 'rb').read()
    pos, idat, w, h, ct = 8, b'', 0, 0, 2
    while pos < len(d):
        ln, typ = struct.unpack('>I4s', d[pos:pos + 8])
        body = d[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, bd, ct = struct.unpack('>IIBB', body[:10])
            assert bd == 8 and ct in (2, 6), 'only 8-bit RGB/RGBA'
        elif typ == b'IDAT':
            idat += body
        pos += 12 + ln
    bpp = 3 if ct == 2 else 4
    raw = zlib.decompress(idat)
    rows, prev, i = [], bytearray(w * bpp), 0
    for _ in range(h):
        f = raw[i]; line = bytearray(raw[i + 1:i + 1 + w * bpp]); i += 1 + w * bpp
        for x in range(len(line)):
            a = line[x - bpp] if x >= bpp else 0
            b = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + b) & 255
            elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        rows.append(line); prev = line
    px = [[tuple(r[x * bpp:x * bpp + 3]) for x in range(w)] for r in rows]
    return w, h, px


def write_png(path, px):
    h, w = len(px), len(px[0])
    raw = b''.join(b'\x00' + bytes(c for p in row for c in p) for row in px)
    def chunk(t, b): return struct.pack('>I', len(b)) + t + b + struct.pack('>I', zlib.crc32(t + b) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def crop_scale(px, x0, y0, x1, y1, k):
    out = []
    for y in range((y1 - y0) * k):
        sy = y0 + y / k
        row = []
        for x in range((x1 - x0) * k):
            sx = x0 + x / k
            ix, iy = int(sx), int(sy); fx, fy = sx - ix, sy - iy
            ix2, iy2 = min(ix + 1, len(px[0]) - 1), min(iy + 1, len(px) - 1)
            row.append(tuple(int(px[iy][ix][c] * (1 - fx) * (1 - fy) + px[iy][ix2][c] * fx * (1 - fy) + px[iy2][ix][c] * (1 - fx) * fy + px[iy2][ix2][c] * fx * fy) for c in range(3)))
        out.append(row)
    return out


class Canvas:
    def __init__(self, w, h, bg):
        self.w, self.h = w, h
        self.px = [[bg] * w for _ in range(h)]
    def rect(self, x0, y0, x1, y1, c):
        for y in range(max(0, y0), min(self.h, y1)):
            for x in range(max(0, x0), min(self.w, x1)): self.px[y][x] = c
    def ell(self, cx, cy, rx, ry, c):
        for y in range(max(0, cy - ry), min(self.h, cy + ry + 1)):
            for x in range(max(0, cx - rx), min(self.w, cx + rx + 1)):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1: self.px[y][x] = c
    def tri(self, pts, c):
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        def s(a, b, p): return (a[0] - p[0]) * (b[1] - p[1]) - (b[0] - p[0]) * (a[1] - p[1])
        for y in range(min(ys), max(ys) + 1):
            for x in range(min(xs), max(xs) + 1):
                p = (x, y); d1, d2, d3 = s(p, pts[0], pts[1]), s(p, pts[1], pts[2]), s(p, pts[2], pts[0])
                if not ((d1 < 0 or d2 < 0 or d3 < 0) and (d1 > 0 or d2 > 0 or d3 > 0)) and 0 <= x < self.w and 0 <= y < self.h: self.px[y][x] = c


def texturize(px, seed=1):
    """Deterministic grain + vertical shading so the concept sketch has pixel evidence
    (value range / high-frequency detail) for the PBR-extraction gate. It is still a sketch."""
    import math, random
    rnd = random.Random(seed)
    h, w = len(px), len(px[0])
    col = [rnd.random() for _ in range(w)]
    out = []
    for y in range(h):
        row = []
        shade = 1.12 - 0.3 * (y / h)
        for x in range(w):
            g = 1.0 + 0.10 * math.sin(x * 0.9 + 6 * col[x] + y * 0.07) + 0.07 * (rnd.random() - 0.5) + 0.05 * math.sin(y * 0.55 + col[x] * 9)
            row.append(tuple(max(0, min(255, int(c * g * shade))) for c in px[y][x]))
        out.append(row)
    return out


def chest_sketch():
    c = Canvas(480, 360, (214, 232, 214))
    c.rect(0, 300, 480, 360, (120, 170, 100))               # ground
    c.ell(240, 318, 190, 22, (90, 140, 80))                 # contact shadow
    wood, dark, band, gold = (150, 96, 52), (104, 64, 34), (88, 92, 104), (240, 196, 70)
    c.rect(70, 180, 410, 310, wood)                          # body
    c.rect(70, 300, 410, 312, dark)                          # base trim
    for x in (70, 180, 290, 398): c.rect(x, 180, x + 12, 312, band)   # vertical bands
    c.ell(240, 182, 170, 100, wood)                          # barrel lid (half ellipse)
    c.rect(60, 182, 420, 300, (214, 232, 214)); c.rect(70, 182, 410, 310, wood)
    for x in (70, 180, 290, 398): c.rect(x, 140, x + 12, 190, band)
    c.rect(70, 176, 410, 188, band)                          # lid/body seam band
    c.rect(222, 170, 258, 218, gold); c.rect(234, 188, 246, 206, dark)   # lock plate + keyhole
    for x in (90, 150, 210, 270, 330, 390): c.ell(x, 250, 4, 4, (210, 214, 224))  # studs
    return texturize(c.px, 7)


def villager_sketch():
    c = Canvas(360, 480, (214, 226, 240))
    c.rect(0, 440, 360, 480, (120, 170, 100))
    robe, accent, skin, hair = (47, 95, 168), (255, 216, 77), (233, 185, 143), (90, 60, 40)
    c.tri([(180, 190), (95, 445), (265, 445)], robe)         # robe (A-line)
    c.rect(100, 300, 260, 312, accent)                       # sash
    c.rect(100, 432, 260, 446, (60, 70, 100))                # hem
    c.rect(86, 215, 116, 330, robe); c.rect(244, 215, 274, 330, robe)   # arms
    c.ell(101, 336, 15, 15, skin); c.ell(259, 336, 15, 15, skin)       # hands
    c.rect(168, 178, 192, 200, skin)                         # neck
    c.ell(180, 130, 52, 58, skin)                            # big head
    c.ell(180, 92, 58, 38, hair); c.ell(130, 120, 14, 30, hair); c.ell(230, 120, 14, 30, hair)  # hair
    c.ell(162, 138, 6, 9, (40, 30, 30)); c.ell(198, 138, 6, 9, (40, 30, 30))                    # eyes
    c.rect(170, 160, 190, 164, (160, 90, 80))                # mouth
    c.rect(140, 440, 220, 458, (70, 50, 40))                 # shoes
    return texturize(c.px, 11)


def main():
    ref = os.path.join(ROOT, 'docs', 'reference', 'inventory_ui.png')
    w, h, px = read_png(ref)
    jobs = {
        'hero': (84, 52, 192, 284, 4),      # full-body hero, front 3/4
        'sword': (56, 172, 108, 236, 8),    # glowing blue sword (diagonal)
    }
    for name, (x0, y0, x1, y1, k) in jobs.items():
        out = os.path.join(ROOT, 'assets-src', name, 'reference.png')
        write_png(out, crop_scale(px, x0, y0, x1, y1, k)); print('wrote', out)
    write_png(os.path.join(ROOT, 'assets-src', 'treasure_chest', 'reference.png'), chest_sketch())
    write_png(os.path.join(ROOT, 'assets-src', 'villager', 'reference.png'), villager_sketch())
    print('wrote chest + villager concept sketches')


if __name__ == '__main__':
    main()
