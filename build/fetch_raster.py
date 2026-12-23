import rasterio,sys,numpy as np,time
from rasterio.windows import from_bounds
from rasterio.warp import transform_bounds
R=sys.argv[1]
from concurrent.futures import ThreadPoolExecutor
def get(a):
    n,u,bb=a
    with rasterio.open('/vsicurl/'+u) as d:
        b=transform_bounds('EPSG:4326',d.crs,*bb); w=from_bounds(*b,d.transform).round_offsets().round_lengths()
        x=d.read(window=w); p=d.profile; p.update(width=x.shape[2],height=x.shape[1],transform=d.window_transform(w),driver='GTiff')
        with rasterio.open(f'{R}/{n}.tif','w',**p) as o:o.write(x)
        return n,x.shape,str(d.crs),x.min(),x.max()
bb=(15.74,50.18,15.98,50.39)
s='S2B_33UWR_20250613_1_L2A'
J=[('s2','https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/33/U/WR/2025/6/%s/TCI.tif'%s,bb),
('s2nir','https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/33/U/WR/2025/6/%s/B08.tif'%s,bb),
('dem','https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N50_00_E015_00_DEM/Copernicus_DSM_COG_10_N50_00_E015_00_DEM.tif',bb),
('wc','https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N48E015_Map.tif',bb)]
with ThreadPoolExecutor(4) as e:
    for r in e.map(get,J):print(r,flush=True)
