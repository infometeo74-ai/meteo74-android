"""Rebuild the regional 200 m drainage graph from the offline Mapterhorn DEM.
Requires Python 3, numpy, scipy and Pillow with WebP. No weather or place data.
"""
import base64
import heapq
import io
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

web = Path(__file__).resolve().parents[1] / 'app/src/main/assets/web'
n = 1080
terrain = np.zeros((2048, 2048))
with (web / 'assets/alps.bin').open('rb') as f:
    assert f.read(4) == b'ALP1'
    for i, size in enumerate(struct.unpack('<16I', f.read(64))):
        x, y = i % 4 * 512, i // 4 * 512
        r, g, b, a = np.asarray(Image.open(io.BytesIO(f.read(size))).convert('RGBA'), float).transpose(2, 0, 1)
        h = (r - 128) * 256 + g + b / 256
        terrain[y:y+512, x:x+512] = np.where((a == 255) & (h > 0) & (h < 5000), np.floor(h * 10 + .5) / 10, np.nan)

lon = 5 + np.arange(n) * .2 / 77.25
lat = 45.1 + np.arange(n) * .2 / 111.2
x = ((lon + 180) / 360 * 512 - 263) * 512 - .5
y = ((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) * 256 - 180) * 512 - .5
z = ndimage.map_coordinates(terrain, np.meshgrid(y, x, indexing='ij'), order=1, cval=np.nan).astype('f')
valid = np.isfinite(z)
z[~valid] = 0
edge = valid & ~ndimage.binary_erosion(valid)
seen = (~valid | edge).ravel()
h = z.ravel().copy()
parent = np.arange(n*n)
dirs = [-1, 1, -n, n, -n-1, -n+1, n-1, n+1]

# Priority flood. Retain the spill direction on flats and shallow pits.
queue = [(float(h[i]), int(i)) for i in np.flatnonzero(edge)]
heapq.heapify(queue)
order = []
while queue:
    level, k = heapq.heappop(queue)
    order.append(k)
    for d in dirs:
        j = k + d
        if 0 <= j < n*n and not seen[j] and abs(k % n - j % n) <= 1:
            seen[j] = True
            h[j] = max(h[j], level)
            parent[j] = k
            heapq.heappush(queue, (float(h[j]), j))

# Steepest descent to one of eight neighbours, then contributing area.
best = np.zeros_like(h)
for i, d in enumerate(dirs):
    slope = (h - np.roll(h, -d)) * (1 if i < 4 else 2**-.5)
    mask = (slope > best) & ~edge.ravel() & valid.ravel()
    best[mask] = slope[mask]
    parent[mask] = np.flatnonzero(mask) + d
area = np.ones_like(parent)
for k in reversed(order):
    if parent[k] != k:
        area[parent[k]] += area[k]

# At least 5 km² of contributing terrain, relief within 1 km, no deep pits.
# Encode each outlet once, then one byte per cell indicating its upstream neighbours.
relief = ndimage.maximum_filter(z, 11) - z
keep = (area >= 125) & (relief.ravel() > 65) & (h - z.ravel() < 15) & (parent != np.arange(n*n))
children = {}
roots = []
for k in np.flatnonzero(keep):
    d = dirs.index(parent[k] - k)
    if keep[parent[k]]:
        children[parent[k]] = children.get(parent[k], 0) | (1 << d)
    else:
        roots.append(int(k * 8 + d))
data = bytearray()
for root in roots:
    data.extend(root.to_bytes(3, 'little'))
    stack = [root >> 3]
    while stack:
        k = stack.pop()
        mask = children.get(k, 0)
        data.append(mask)
        for i in range(8):
            if mask & (1 << i):
                stack.append(k - dirs[i])
encoded = base64.b64encode(data).decode('ascii')
(web / 'valley-grid.js').write_text(
    '// Mapterhorn · https://mapterhorn.com/attribution/ · release/prepare-valleys.py\n'
    'globalThis.MeteoValleyBranches="' + encoded + '";\n')
print(keep.sum(), 'cells')
