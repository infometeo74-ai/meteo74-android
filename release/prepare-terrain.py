"""Pack the 16 unmodified Mapterhorn WebP DEM tiles around Haute-Savoie.
See https://mapterhorn.com/attribution/ for the data producers and licences.
Run manually when refreshing the offline overview, never at app startup.
"""
from pathlib import Path
from struct import pack
from urllib.request import urlopen
import argparse

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--cache', type=Path, help='Directory with original 9-X-Y.webp tiles')
cache = parser.parse_args().cache
dest = Path(__file__).resolve().parents[1] / 'app/src/main/assets/web/assets/alps.bin'
parts = []
for y in range(180, 184):
    for x in range(263, 267):
        if cache:
            raw = (cache / f'9-{x}-{y}.webp').read_bytes()
        else:
            with urlopen(f'https://tiles.mapterhorn.com/9/{x}/{y}.webp', timeout=60) as response:
                raw = response.read()
        if raw[:4] != b'RIFF' or raw[8:16] != b'WEBPVP8L' or int.from_bytes(raw[4:8], 'little') != len(raw)-8:
            raise ValueError(f'Invalid DEM tile {x}, {y}')
        parts.append(raw)
dest.write_bytes(b'ALP1'+pack('<16I', *map(len, parts))+b''.join(parts))
print(dest, dest.stat().st_size)
