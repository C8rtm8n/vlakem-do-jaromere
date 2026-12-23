import pyarrow.parquet as pq, numpy as np, shapely, shapely.ops as so, sys, os
from pyproj import Transformer
R=os.environ.get('RAW','/tmp/claude-0/s/237219400344/scratchpad/raw')
_T=Transformer.from_crs('EPSG:4326','EPSG:32633',always_xy=True)
E0,N0=_T.transform(15.81012,50.21454); E0=round(E0); N0=round(N0)
def proj(g):
    """WGS84 -> lokalni metry: x = vychod, y = sever od hl. n. Hradec Kralove"""
    def f(c):
        x,y=_T.transform(c[:,0],c[:,1]); return np.c_[x-E0,y-N0]
    return shapely.transform(g,f)
def load(n):
    rows=pq.read_table(f'{R}/{n}.parquet').to_pylist()
    for r in rows:
        r['g']=proj(shapely.from_wkb(r.pop('geometry'))); r['name']=(r.get('names') or {}).get('primary')
        r['tags']=dict(r.get('source_tags') or [])
    return rows
def flags(s,key):
    """[(od,do)] v pomerne delce, kde plati priznak"""
    o=[]
    for k in('rail_flags','road_flags'):
        for f in s.get(k) or []:
            if key in (f['values'] or []): o.append(tuple(f['between'] or (0,1)))
    return o
