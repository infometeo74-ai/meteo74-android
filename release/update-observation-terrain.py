"""Refresh active weather cells from IGN's LiDAR HD ground model.

Run after prepare-terrain.py with Python 3.10+, NumPy, Pillow (WebP) and Node.
  python3 release/update-observation-terrain.py --cache /tmp/ign-74
  python3 release/update-observation-terrain.py --cache /tmp/ign-74 --offline --write

Archive the cache with the source grid to replay the same measurements.
Use a new cache directory to query a new IGN edition. The IGN endpoint can
return neighbourhood averages for large batches. Check steep terrain, gaps
and disagreements individually against its Fixed value product. Mapterhorn
is used only as a coarser cross-check, never as the new observation height.
"""
import argparse
import io
import json
import struct
import subprocess
import time
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

WEB = Path(__file__).resolve().parents[1] / 'app/src/main/assets/web'
GRID = WEB / 'assets/observations-terrain.bin'
IGN = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json'
RESOURCE = 'ign_lidar_hd_mnt_multi_wld'
FLAG = 0x8000


def overview(lon, lat):
    """Sample across tile seams in the bundled 4×4 Terrarium mosaic."""
    data = (WEB / 'assets/alps.bin').read_bytes()
    tag, *lengths = struct.unpack_from('<4s16I', data)
    if tag != b'ALP1' or sum(lengths) != len(data) - 68:
        raise ValueError('Invalid regional terrain archive')
    heights = np.empty((2048, 2048))
    start = 68
    for i, size in enumerate(lengths):
        tile = data[start:start + size]
        start += size
        if tile[8:16] != b'WEBPVP8L':
            raise ValueError('Expected lossless WebP terrain')
        with Image.open(io.BytesIO(tile)) as image:
            if image.size != (512, 512):
                raise ValueError('Unexpected tile size')
            r, g, b, a = np.asarray(image.convert('RGBA'), dtype=float).transpose(2, 0, 1)
        row, col = (i // 4) * 512, (i % 4) * 512
        heights[row:row+512, col:col+512] = np.where(a == 255, r*256 + g + b/256 - 32768, np.nan)

    x = ((lon + 180) / 360 * 512 - 263) * 512 - .5
    y = ((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) * 256 - 180) * 512 - .5
    if min(x.min(), y.min()) < 0 or max(x.max(), y.max()) >= 2047:
        raise ValueError('Weather grid outside terrain coverage')
    ix, iy = x.astype(int), y.astype(int)
    fx, fy = x - ix, y - iy
    corners = np.array([heights[iy, ix], heights[iy, ix+1], heights[iy+1, ix], heights[iy+1, ix+1]])
    a, b, c, d = corners
    value = (1-fy)*((1-fx)*a + fx*b) + fy*((1-fx)*c + fx*d)
    return value, corners.min(axis=0), corners.max(axis=0)


def query(args, lon, lat, name, size):
    """Reject misplaced responses or stale batches, including in offline mode."""
    out = np.empty(len(lon))
    for start in range(0, len(lon), size):
        part = slice(start, start+size)
        path = args.cache / f'{name}-{start // size:03}.json'
        if not path.exists():
            if args.offline:
                raise FileNotFoundError(path)
            body = {'resource': RESOURCE, 'measures': 'true'}
            for key, values in [('lon', lon[part]), ('lat', lat[part])]:
                body[key] = '|'.join(f'{v:.8f}' for v in values)
            request = Request(IGN, data=json.dumps(body).encode(),
                              headers={'Content-Type': 'application/json', 'User-Agent': 'Meteo74 terrain'})
            with urlopen(request, timeout=60) as response:
                raw = response.read()
            time.sleep(1.05)
        else:
            raw = path.read_bytes()
        rows = json.loads(raw)['elevations']
        for i, (x, y, item) in enumerate(zip(lon[part], lat[part], rows, strict=True), start):
            if not (abs(x - item['lon']) < 1e-8 and abs(y - item['lat']) < 1e-8):
                raise ValueError(f'Coordinates differ in {path}')
            measures = [m for m in item['measures'] if 'LIDAR HD - MNT - France' in m['title']]
            if len(measures) != 1 or item['z'] != measures[0]['z']:
                raise ValueError(f'Unexpected elevation source in {path}')
            mode = measures[0]['source_measure']
            if mode != 'Fixed value' and not (size == 500 and mode == 'Average value'):
                raise ValueError(f'Expected a point measurement in {path}')
            out[i] = item['z']
        if not path.exists():
            path.write_bytes(raw)
    return out


def valid(z):
    # Broad bounds for Haute-Savoie exclude both IGN sentinels and zero.
    return np.isfinite(z) & (z > 200) & (z < 4850)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--write', action='store_true', help='Replace the bundled grid after verification')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    # Reuse the app's exact Web Mercator cell centres, including the half-cell offset.
    js = "const {cols,rows}=require('./observations-field.js');console.log(JSON.stringify([cols,rows]))"
    cols, rows = json.loads(subprocess.check_output(['node', '-e', js], cwd=WEB))
    original = GRID.read_bytes()
    terrain = np.frombuffer(original, dtype='<u2').reshape(len(rows), len(cols))
    active = (terrain & FLAG) != 0
    old = (terrain[active] & (FLAG-1)).astype(float)
    lon, lat = [a[active] for a in np.meshgrid(cols, rows)]
    reference, low, high = overview(lon, lat)
    candidate = query(args, lon, lat, 'ign', 500)

    # Verify steep slopes and ridges at point resolution. Do not mix heights
    # across a border or treat IGN's nodata as an elevation.
    check = (~valid(candidate) | (abs(candidate-reference) > 30) |
             (abs(candidate-np.clip(candidate, low, high)) > 15) | (high-low > 150))
    point = candidate.copy()
    point[check] = query(args, lon[check], lat[check], 'check', 25)
    doubtful = (abs(point-reference) > 80) & (abs(point-candidate) > 80)
    use = valid(point) & valid(low) & valid(high) & ~doubtful
    result = np.where(use, np.rint(point), old)
    print(f'{len(old)} active cells, {check.sum()} point checks, {(~use).sum()} retained, '
          f'{(result != old).sum()} changed')

    # Systematic control sample. Exclude cells already queried as individual
    # points from the score to avoid evaluating a measurement against itself.
    sample = np.arange(0, len(old), 41)
    truth = query(args, lon[sample], lat[sample], 'audit', 25)
    ok = valid(truth) & ~check[sample]
    if ok.sum() < .8 * len(sample) or use.mean() < .95:
        raise ValueError('Insufficient coverage to validate new terrain')
    before, after = [abs(values[sample][ok] - truth[ok]) for values in (old, result)]
    print(f'{ok.sum()} separate IGN point checks, MAE {before.mean():.2f} → {after.mean():.2f} m, '
          f'P95 {np.percentile(before,95):.2f} → {np.percentile(after,95):.2f} m')
    if np.array_equal(old, result):
        return
    if after.mean() >= .9 * before.mean() or np.percentile(after,95) > np.percentile(before,95):
        raise ValueError('No clear accuracy gain, original grid preserved')

    updated = terrain.copy()
    updated[active] = FLAG | result.astype('<u2')
    if not np.array_equal(terrain & FLAG, updated & FLAG) or not np.array_equal(terrain[~active], updated[~active]):
        raise ValueError('Mask or inactive cells changed')
    if args.write:
        if GRID.read_bytes() != original:
            raise ValueError('Grid changed while checking elevations')
        temporary = GRID.with_suffix('.tmp')
        temporary.write_bytes(updated.tobytes())
        temporary.replace(GRID)


if __name__ == '__main__':
    main()
