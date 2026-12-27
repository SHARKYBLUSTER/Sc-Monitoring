"""Generate original SC Monitoring PNG/ICO assets using only the Python stdlib."""

from pathlib import Path
import math
import struct
import zlib

ROOT = Path(__file__).resolve().parents[1] / "src-tauri" / "icons"
ROOT.mkdir(parents=True, exist_ok=True)

STATES = {
    "offline": ((140, 165, 181, 255), (7, 17, 29, 255)),
    "connected": ((94, 230, 168, 255), (7, 17, 29, 255)),
    "alert": ((255, 113, 133, 255), (7, 17, 29, 255)),
}


def inside_octagon(x, y, low, high, cut):
    if not (low <= x <= high and low <= y <= high):
        return False
    if x < low + cut and y < low + cut and (x - low) + (y - low) < cut:
        return False
    if x > high - cut and y < low + cut and (high - x) + (y - low) < cut:
        return False
    if x < low + cut and y > high - cut and (x - low) + (high - y) < cut:
        return False
    if x > high - cut and y > high - cut and (high - x) + (high - y) < cut:
        return False
    return True


def put(pixels, width, x, y, color):
    if 0 <= x < width and 0 <= y < len(pixels) // 4 // width:
        offset = (y * width + x) * 4
        pixels[offset:offset + 4] = bytes(color)


def segment(pixels, width, height, a, b, thickness, color):
    ax, ay = a[0] * width, a[1] * height
    bx, by = b[0] * width, b[1] * height
    radius = thickness * width / 2
    min_x = max(0, int(math.floor(min(ax, bx) - radius)))
    max_x = min(width - 1, int(math.ceil(max(ax, bx) + radius)))
    min_y = max(0, int(math.floor(min(ay, by) - radius)))
    max_y = min(height - 1, int(math.ceil(max(ay, by) + radius)))
    dx, dy = bx - ax, by - ay
    length_sq = dx * dx + dy * dy
    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            px, py = x + 0.5, y + 0.5
            if length_sq:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_sq))
            else:
                t = 0.0
            near_x, near_y = ax + t * dx, ay + t * dy
            if (px - near_x) ** 2 + (py - near_y) ** 2 <= radius ** 2:
                put(pixels, width, x, y, color)


def disk(pixels, width, height, center, radius, color):
    cx, cy = center[0] * width, center[1] * height
    radius *= width
    for y in range(max(0, int(cy - radius)), min(height, int(cy + radius + 1))):
        for x in range(max(0, int(cx - radius)), min(width, int(cx + radius + 1))):
            if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= radius ** 2:
                put(pixels, width, x, y, color)


def render(size, state, scale=3):
    width = height = size * scale
    foreground, background = STATES[state]
    pixels = bytearray(width * height * 4)
    for y in range(height):
        for x in range(width):
            nx, ny = (x + 0.5) / width, (y + 0.5) / height
            if inside_octagon(nx, ny, 0.03, 0.97, 0.17):
                color = foreground
                if inside_octagon(nx, ny, 0.085, 0.915, 0.135):
                    color = background
                put(pixels, width, x, y, color)

    pulse = [(0.17, 0.55), (0.35, 0.55), (0.43, 0.34), (0.53, 0.72), (0.62, 0.47), (0.83, 0.47)]
    for start, end in zip(pulse, pulse[1:]):
        segment(pixels, width, height, start, end, 0.045, foreground)
    disk(pixels, width, height, pulse[0], 0.025, foreground)
    disk(pixels, width, height, pulse[-1], 0.025, foreground)

    if state == "offline":
        segment(pixels, width, height, (0.27, 0.25), (0.73, 0.75), 0.035, foreground)
    elif state == "connected":
        disk(pixels, width, height, (0.76, 0.25), 0.055, foreground)
    else:
        triangle = [(0.76, 0.15), (0.66, 0.36), (0.86, 0.36), (0.76, 0.15)]
        for start, end in zip(triangle, triangle[1:]):
            segment(pixels, width, height, start, end, 0.025, foreground)
        segment(pixels, width, height, (0.76, 0.22), (0.76, 0.29), 0.025, foreground)
        disk(pixels, width, height, (0.76, 0.325), 0.012, foreground)

    output = bytearray(size * size * 4)
    samples = scale * scale
    for y in range(size):
        for x in range(size):
            totals = [0, 0, 0, 0]
            for sy in range(scale):
                for sx in range(scale):
                    offset = ((y * scale + sy) * width + x * scale + sx) * 4
                    for channel in range(4):
                        totals[channel] += pixels[offset + channel]
            target = (y * size + x) * 4
            output[target:target + 4] = bytes(value // samples for value in totals)
    return bytes(output)


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def png_bytes(size, rgba):
    rows = b"".join(b"\x00" + rgba[y * size * 4:(y + 1) * size * 4] for y in range(size))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def write_png(name, size, state):
    data = png_bytes(size, render(size, state))
    (ROOT / name).write_bytes(data)
    return data


def write_ico():
    sizes = [16, 32, 48, 64, 128, 256]
    images = [(size, png_bytes(size, render(size, "offline"))) for size in sizes]
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries = []
    payload = []
    for size, data in images:
        dimension = 0 if size == 256 else size
        entries.append(struct.pack("<BBBBHHII", dimension, dimension, 0, 0, 1, 32, len(data), offset))
        payload.append(data)
        offset += len(data)
    (ROOT / "icon.ico").write_bytes(header + b"".join(entries) + b"".join(payload))


write_png("icon.png", 512, "offline")
for state in STATES:
    write_png(f"tray-{state}.png", 128, state)
write_ico()
print("Generated:", ", ".join(path.name for path in sorted(ROOT.iterdir())))
