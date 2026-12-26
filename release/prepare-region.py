"""Regional Mercator elevations and distance to Haute-Savoie, in tenths of a km."""
from pathlib import Path
import runpy, json
from PIL import Image, ImageDraw
import numpy as np
from scipy.ndimage import distance_transform_edt
root=Path(__file__).parent
assets=root.parent/'app/src/main/assets/web/assets'
overview=runpy.run_path(str(root/'update-observation-terrain.py'))['overview']
w=h=300
west,east,south,north=5,7.73,45.10,47
merc=lambda a: np.arcsinh(np.tan(np.radians(a)))
lon,lat=np.meshgrid(west+(np.arange(w)+.5)*(east-west)/w,np.degrees(np.arctan(np.sinh(merc(north)+(np.arange(h)+.5)*(merc(south)-merc(north))/h))))
z=overview(lon,lat)[0]
assert np.isfinite(z).all() and z.min()>0 and z.max()<5000
outline=json.loads((assets/'haute-savoie.geojson').read_text())['geometry']['coordinates'][0]
mask=Image.new('L',(w,h))
ImageDraw.Draw(mask).polygon([((x-west)*w/(east-west),(merc(y)-merc(north))*h/(merc(south)-merc(north))) for x,y in outline],fill=1)
inside=np.array(mask,dtype=bool)
km=(111.2*(north-south)/h,77.25*(east-west)/w)
distance=distance_transform_edt(~inside,sampling=km)-distance_transform_edt(inside,sampling=km)
print([a.min() for a in (distance[0],distance[-1],distance[:,0],distance[:,-1])])
(assets/'forecast/altitudes.bin').write_bytes(np.rint(z).astype('<u2').tobytes()+np.rint(distance*10).astype('<i2').tobytes())
# Add forecast supports on the periphery, leaving the central grid unchanged.
sites=json.loads((assets/'forecast/towns.json').read_text())+json.loads((assets/'forecast/thermal-points.json').read_text())
extra=[]
for y in range(13,h,30):
 for x in range(13,w,30):
  if distance[y,x]>59:continue
  if min(np.hypot((s['lat']-lat[y,x])*111.2,(s['lon']-lon[y,x])*77.25) for s in sites)<16:continue
  extra.append(dict(lat=round(lat[y,x],4),lon=round(lon[y,x],4)))
print(len(extra))
(assets/'forecast/region.json').write_text(json.dumps(extra,separators=(',',':'))+'\n')
