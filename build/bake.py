"""Prevod otevrenych dat (OSM/Overture, Copernicus DEM, ESA WorldCover, Sentinel-2) na data simulatoru."""
from route2 import *
from common import _T
import rasterio, json, base64, zlib, time, collections
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling
from scipy.ndimage import gaussian_filter as gf, gaussian_filter1d, binary_dilation, distance_transform_edt, map_coordinates, zoom
from scipy.spatial import cKDTree
from PIL import Image
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True); t0=time.time()
def log(*a): print(round(time.time()-t0,1),*a,flush=True)
T=512; X0,X1,Y0,Y1=-4608,11776,-3584,18944
C=4; W,H=(X1-X0)//C,(Y1-Y0)//C
TR=lambda c:from_origin(E0+X0,N0+Y1,c,c)
def warp(name,c,band=1,rs=Resampling.bilinear,dt='float32'):
    with rasterio.open(f'{R}/{name}.tif') as d:
        o=np.zeros(((Y1-Y0)//c,(X1-X0)//c),dt); reproject(rasterio.band(d,band),o,dst_transform=TR(c),dst_crs='EPSG:32633',resampling=rs); return o
def shift(g): return shapely.transform(g,lambda c:c+[E0,N0])
def rast(gs,c,vals=None,at=False,fill=0,dt='uint8'):
    it=[(shift(g),1 if vals is None else v) for g,v in zip(gs,vals if vals is not None else gs) if not g.is_empty]
    return rasterize(it,((Y1-Y0)//c,(X1-X0)//c),fill=fill,transform=TR(c),all_touched=at,dtype=dt) if it else np.full(((Y1-Y0)//c,(X1-X0)//c),fill,dt)
def samp(A,p,c=C): 
    p=np.asarray(p,float); return map_coordinates(A,[(Y1-p[:,1])/c-.5,(p[:,0]-X0)/c-.5],order=1,mode='nearest')
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)

use,L0,switches,plats=main_route(); P=smooth(L0,5,12); RL=shapely.LineString(P); shapely.prepare(RL)
s=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]
B=load('building'); LU=load('land_use'); LA=load('land'); WA=load('water'); INF=load('infrastructure'); SEG=load('segment')
log('nacteno')
# --- holy teren: z povrchoveho modelu odstranime lesy a zastavbu
dsm=warp('dem',10); wc=warp('wc',10,rs=Resampling.nearest,dt='uint8')
forest=rast([x['g'] for x in LA if x['subtype']=='forest' and x['g'].area>0],10)
bl=rast([x['g'] for x in B],10,at=True)
bad=binary_dilation((wc==10)|(forest>0)|(bl>0),iterations=1)|(wc==50)
g=(~bad).astype('float32'); acc=np.zeros_like(dsm); left=np.ones_like(dsm)
for sg in(2.2,6,16,45):
    w=gf(g,sg); v=gf(dsm*g,sg)/np.maximum(w,1e-6); a=np.clip(w/.15,0,1)*left; acc+=v*a; left-=a
G10=gf(acc+left*gf(dsm,40),1.2)
f=10/C; yy,xx=np.mgrid[0:H,0:W].astype('float32'); up=lambda A:map_coordinates(A,[(yy+.5)/f-.5,(xx+.5)/f-.5],order=1,mode='nearest').astype('float32'); Z=up(G10)
Z0=Z.copy(); log('teren',Z.min(),Z.max(),'odebrano prumerne v lese',float((dsm-G10)[forest>0].mean()))
# --- voda
wp=[(x['g'],x['class']) for x in WA if x['g'].area>150]
wm=rast([a for a,_ in wp],10); 
WL=gf(dsm*wm,5)/np.maximum(gf(wm.astype('float32'),5),1e-6); 
wm4=rast([a for a,_ in wp],C)>0
wl4=up(WL); idx=distance_transform_edt(~wm4,return_distances=True,return_indices=True)
dw,ii=idx; wlx=wl4[ii[0],ii[1]].astype('float32'); wlx=np.where(wlx>150,np.minimum(wlx,Z0[ii[0],ii[1]]-1.6),Z0[ii[0],ii[1]]-.8)-.5
dw=dw*C
# --- niveleta trati
pz=samp(Z0,P)+.9
sg=520/5; e=int(3*sg); prof=gaussian_filter1d(np.r_[np.full(e,pz[:60].mean()),pz,np.full(e,pz[-60:].mean())],sg)[e:-e]
bri=[]
for i,u in enumerate(use):
    for a,b in flags(u,'is_bridge'): bri.append(so.substring(u['g'],a,b,normalized=True))
bu=shapely.union_all([b.buffer(.6,cap_style='flat') for b in bri])
for b in bri: # nad rekou musi zbyt misto
    if b.distance(RL)<2 and b.length>25:
        m=RL.project(b.centroid); k=int(m/5); need=wlx[tuple(((Y1-P[k,1])/C,(P[k,0]-X0)/C))[0].astype(int) if 0 else int((Y1-P[k,1])/C),int((P[k,0]-X0)/C)]+3.4; print('most',round(m),round(b.length),'niveleta',round(prof[k],1),'min',round(float(need),1))
        if prof[k]<need: prof+= (need-prof[k])*np.exp(-((s-m)/600)**2)
gr=np.gradient(prof,s)*1000; log('niveleta',prof.min(),prof.max(),'max sklon promile',abs(gr).max(),'odch. od terenu',np.percentile(prof-pz,[1,50,99]))
RT=cKDTree(P); Zs=gf(Z0,30)
def railz(p):
    d,i=RT.query(p); return prof[i]*(1-ss(100,600,d))+(samp(Zs,p)+.7)*ss(100,600,d)
tracks=[]
for u in use:
    if u['g'].distance(RL)>2600 or u['g'].length<4: continue
    p=smooth(u['g'],4,8); tracks.append((p,railz(p)))
bt=np.vstack([P]+[p for p,_ in tracks]); bz=np.r_[prof,np.concatenate([z for _,z in tracks])]
onb=shapely.contains_xy(bu,bt[:,0],bt[:,1]); log('koleje',len(tracks),sum(map(len,[p for p,_ in tracks])),'na mostech',onb.sum())
cells=lambda m:np.c_[X0+(np.where(m)[1]+.5)*C,Y1-(np.where(m)[0]+.5)*C]
def near(pts,r):
    m=np.zeros((H,W),bool); m[np.clip(((Y1-pts[:,1])/C).astype(int),0,H-1),np.clip(((pts[:,0]-X0)/C).astype(int),0,W-1)]=1; return distance_transform_edt(~m)*C<r
# --- krizeni silnic: prejezdy, nadjezdy, podjezdy
WD={'motorway':10.5,'trunk':9,'primary':8.5,'secondary':7.5,'tertiary':6.5,'residential':5.5,'unclassified':5,'service':3.6,'living_street':5,'pedestrian':4,'track':2.8,'footway':1.9,'path':1.3,'cycleway':2.4,'steps':1.6,'bridleway':1.5}
roads=[x for x in SEG if x['subtype']=='road' and x['g'].distance(RL)<1700]
def width(r): return WD.get(r['class'],4 if r['class']!='unknown' else 3)
ends=collections.defaultdict(list)
for r in roads:
    c=r['g'].coords; ends[(round(c[0][0],1),round(c[0][1],1))].append((r,0)); ends[(round(c[-1][0],1),round(c[-1][1],1))].append((r,1))
def walk(r,d0,sgn,n):
    """body po silnici od staniceni d0 ve smeru sgn v delce n, vcetne navazujicich useku"""
    o=[];g=r['g'];d=d0
    while n>0:
        dd=np.arange(0,min(n,(g.length-d) if sgn>0 else d)+1e-6,2.); q=shapely.get_coordinates(shapely.line_interpolate_point(g,d+sgn*dd)); o.append(q); n-=dd[-1]+2
        if n<=0: break
        c=np.array(g.coords); e=c[-1] if sgn>0 else c[0]; dr=(c[-1]-c[-2]) if sgn>0 else (c[0]-c[1]); dr/=np.hypot(*dr); best=None
        for r2,w in ends[(round(e[0],1),round(e[1],1))]:
            if r2['g'] is g: continue
            c2=np.array(r2['g'].coords); v=(c2[1]-c2[0]) if w==0 else (c2[-2]-c2[-1]); k=v@dr/np.hypot(*v)
            if k>.6 and(best is None or k>best[0]): best=(k,r2,w)
        if not best: break
        g=best[1]['g']; sgn=1 if best[2]==0 else -1; d=0 if sgn>0 else g.length
    return np.vstack(o)
ramps=[];decks=[];cross=[]
def ramp(r,d,sgn,z,sl=.055,kind='r'):
    q=walk(r,d,sgn,170); k=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; g0=samp(Z0,q); D=np.abs(z-g0[0]); 
    up=z>g0[0]; zz=np.maximum(z-sl*k,g0) if up else np.minimum(z+sl*k,g0)
    n=np.argmax(np.abs(zz-g0)<.03) or len(q); ramps.append((q[:n+1],zz[:n+1],width(r)/2+1.2,kind))
TRK=shapely.STRtree([shapely.LineString(p) for p,_ in tracks])
for r in roads:
    g=r['g']; bridges=[(a*g.length,b*g.length) for a,b in flags(r,'is_bridge')]; tun=[(a*g.length,b*g.length) for a,b in flags(r,'is_tunnel')]
    r['br']=bridges;r['tu']=tun; w=width(r)
    hits=[(g.project(q),q) for i in TRK.query(g,'intersects') for q in shapely.get_parts(g.intersection(TRK.geometries[i])) if q.geom_type=='Point']
    for a,b in bridges:
        if b-a<3: continue
        q=shapely.get_coordinates(shapely.line_interpolate_point(g,np.linspace(a,b,max(2,int((b-a)/6)+1)))); zg=samp(Z0,q[[0,-1]])
        hz=[railz(np.array(h.coords))[0]+7.6 for d,h in hits if a-1<=d<=b+1]
        t=np.linspace(0,1,len(q)); z=zg[0]*(1-t)+zg[1]*t+.25
        if hz:
            top=max(hz); e1,e2=max(zg[0]+.2,top-1.2),max(zg[1]+.2,top-1.2); z=np.maximum(e1*(1-t)+e2*t,0)+(top-(e1+e2)/2)*4*t*(1-t)
            if w>=2: ramp(r,a,-1,z[0]); ramp(r,b,1,z[-1])
        decks.append((q,z,w,r['class'],bool(hz)))
    seen=[]
    for d,h in hits:
        if any(a-1<=d<=b+1 for a,b in bridges+tun): continue
        z=railz(np.array(h.coords))[0]
        if bu.distance(h)<.5:
            if h.distance(RL)<30 or 1:
                if not any(abs(d-x)<25 for x in seen): seen.append(d); cl=4.6 if w>2.6 else 3; ramp(r,d,-1,z-cl-.6,.06,'u'); ramp(r,d,1,z-cl-.6,.06,'u')
        elif w>1.2: cross.append((r,d,h,z))
# prejezdy sloucene po silnicich
XG=[];cc=collections.defaultdict(list)
for r,d,h,z in cross: cc[r['id']].append((d,h,z,r))
for k,v in cc.items():
    v.sort(key=lambda a:a[0]); grp=[[v[0]]]
    for a in v[1:]:
        (grp[-1].append(a) if a[0]-grp[-1][-1][0]<14 else grp.append([a]))
    for q in grp:
        r=q[0][3]; a,b=max(0,q[0][0]-2.6),min(r['g'].length,q[-1][0]+2.6); z=np.mean([x[2] for x in q]); XG.append((r,a,b,z,min(RL.distance(x[1]) for x in q)))
        if q[0][0]-2.6>0: ramp(r,a,-1,z-.05,.06,'x')
        if q[-1][0]+2.6<r['g'].length: ramp(r,b,1,z-.05,.06,'x')
log('mosty silnic',len(decks),'prejezdy',len(XG),'rampy',len(ramps))
def conform(kinds,Z,prot=None):
    rs=[a for a in ramps if a[3] in kinds]; 
    if not rs: return Z
    q=np.vstack([a[0] for a in rs]); z=np.concatenate([a[1] for a in rs]); hw=np.concatenate([np.full(len(a[0]),a[2]) for a in rs]); m=near(q,40); c=cells(m); d,i=cKDTree(q).query(c)
    zz=Z[m]; dz=np.abs(z[i]-zz); w=1-ss(hw[i]+1,hw[i]+3+1.7*dz,d); 
    if prot is not None: w=w*prot[m]
    Z[m]=zz*(1-w)+z[i]*w; return Z
Z=conform('r',Z)
q=bt[~onb]; m=near(q,60); c=cells(m); d,i=cKDTree(q).query(c); zz=Z[m]; tz=bz[~onb][i]-.8
nb=np.ones(len(c)); 
if onb.any(): db,_=cKDTree(bt[onb]).query(c); nb=np.where(db<d+1.5,0,1)
w=(1-ss(3.4,5.5+1.8*np.abs(tz-zz),d))*nb; Z[m]=zz*(1-w)+tz*w
prot=np.ones((H,W),'float32'); prot[m]=ss(2.8,5.5,d)
Z=conform('x',Z,prot); Z=conform('u',Z)
# pod mosty bez silnice vyhloubit koryto
if onb.any():
    m=near(bt[onb],12); c=cells(m); d,i=cKDTree(bt[onb]).query(c); w=1-ss(2.5,7,d); Z[m]=np.minimum(Z[m],Z[m]*(1-w)+(bz[onb][i]-3.2)*w)
# breh a dno
Z=np.where(wm4,np.minimum(Z,wlx-1.6),Z); bank=np.clip(1-dw/14,0,1); Z=np.where(~wm4&(dw<14),np.maximum(np.minimum(Z,np.maximum(wlx+.5+dw*.45,0)+(1-bank)*(np.maximum(Z-wlx-.5-dw*.45,0))),np.minimum(Z,wlx-.2+.3*dw/4)),Z).astype('float32')
log('teren upraven')
# --- Sentinel-2
rgb=np.stack([warp('s2',10,b) for b in(1,2,3)],-1)/255; nir=warp('s2nir',10)
rgb=np.clip(rgb,0,1)**.62*1.1; lum=rgb.mean(-1,keepdims=True); rgb=np.clip(lum+(rgb-lum)*.92,0,1)
rgb[...,0]=np.clip(rgb[...,0]*1.05,0,1); Image.fromarray((rgb*255).astype('uint8')).save(OUT+'/sentinel.webp',quality=88,method=6)
# --- plochy pro kresleni povrchu
dx=lambda p:[int(round(v)) for q in p for v in((q[0])*10,-(q[1])*10)]
land=[]; KEEP={'farmland':1,'meadow':2,'grass':2,'grassland':2,'orchard':2,'residential':3,'park':2,'cemetery':3,'pitch':4,'allotments':3,'industrial':5,'retail':5,'commercial':5,'garages':5,'railway':6,'pedestrian':5,'farmyard':3,'garden':2,'recreation_ground':2,'scrub':7,'forest':7,'wood':7,'track':8,'sand':8,'beach':8,'quarry':8}
Kx=[];
for x in LU+LA:
    k=KEEP.get(x['class'])
    if k and x['g'].area>120 and x['g'].distance(RL)<1500: Kx.append((x['g'].area,k,x['g']))
Kx.sort(key=lambda a:-a[0]); lab=rast([a[2] for a in Kx],10,range(1,len(Kx)+1),dt='int32'); n=len(Kx)+1
cnt=np.bincount(lab.ravel(),minlength=n); mean=np.stack([np.bincount(lab.ravel(),rgb[...,b].ravel(),n)/np.maximum(cnt,1) for b in range(3)],-1); var=np.bincount(lab.ravel(),(rgb.mean(-1)**2).ravel(),n)/np.maximum(cnt,1)-mean.mean(-1)**2
for i,(a,k,g) in enumerate(Kx,1):
    g=g.simplify(1).intersection(shapely.box(X0,Y0,X1,Y1))
    for p in shapely.get_parts(g):
        if p.geom_type!='Polygon' or p.area<100: continue
        std=float(np.sqrt(max(var[i],0))); col=[int(v*255) for v in mean[i]] if cnt[i]>3 else None
        land.append([k,round(max(.15,.75-std*7),2) if col else 0,col or 0,dx(p.exterior.coords[:-1]),[dx(h.coords[:-1]) for h in p.interiors if shapely.Polygon(h).area>200]])
log('plochy',len(land))
# --- silnice
RO=[]
for r in roads:
    g=r['g'].simplify(.4); c=r['class']
    if c in('unknown','steps','construction'): continue
    k={'motorway':0,'trunk':0,'primary':1,'secondary':1,'tertiary':2,'residential':3,'unclassified':3,'living_street':3,'service':4,'track':5,'path':6,'footway':7,'cycleway':7,'pedestrian':7}.get(c,3)
    cuts=sorted(r['br']+r['tu']); 
    parts=[(0,g.length)] if not cuts else [(a,b) for a,b in zip([0]+[c[1] for c in cuts],[c[0] for c in cuts]+[r['g'].length]) if b-a>1]
    for a,b in parts:
        q=so.substring(r['g'],a,b).simplify(.4) if cuts else g
        if q.geom_type=='LineString': RO.append([k,int(width(r)*10),dx(q.coords)])
ST=[[int(10*(5 if x['class']=='river' else 2.6 if x['class'] in('stream','canal') else 1.4)),dx(x['g'].simplify(.6).coords)] for x in WA if x['g'].geom_type=='LineString' and x['g'].distance(RL)<1500 and not flags({'road_flags':None},'x')]
# --- budovy
def rects(p):
    """rozklad pudorysu na az 3 obdelniky pro sedlove strechy"""
    o=p.minimum_rotated_rectangle
    if o.geom_type!='Polygon': return None
    c=np.array(o.exterior.coords); e=c[1]-c[0]; e2=c[2]-c[1]
    if np.hypot(*e2)>np.hypot(*e): e=e2
    a=np.arctan2(e[1],e[0]); ca,sa=np.cos(-a),np.sin(-a); Rm=np.array([[ca,-sa],[sa,ca]]); q=shapely.transform(p,lambda c:c@Rm.T); res=[]
    if p.area/o.area>.86: bs=[q.bounds]
    else:
        bs=[];rem=q
        for _ in range(3):
            if rem.area<max(14,.1*q.area): break
            v=shapely.get_coordinates(rem); xs=np.unique(np.round(v[:,0],0)); ys=np.unique(np.round(v[:,1],0))
            if len(xs)>9 or len(ys)>9 or len(xs)<2 or len(ys)<2: break
            I=[(xs[i],ys[k],xs[j],ys[l]) for i in range(len(xs)) for j in range(i+1,len(xs)) for k in range(len(ys)) for l in range(k+1,len(ys)) if (xs[j]-xs[i])>2.5 and ys[l]-ys[k]>2.5]
            if not I: break
            I=np.array(I); A=(I[:,2]-I[:,0])*(I[:,3]-I[:,1]); bx=shapely.box(*I.T); ok=shapely.contains(q.buffer(.9),bx)&(shapely.area(shapely.intersection(rem,bx))>.55*A)
            if not ok.any(): break
            j=np.argmax(A*ok); bs.append(tuple(I[j])); rem=rem.difference(bx[j].buffer(.5))
        if sum((b[2]-b[0])*(b[3]-b[1]) for b in bs)<.72*q.area: return None
    for x0,y0,x1,y1 in bs:
        w,h=x1-x0,y1-y0; ax=a
        cxy=np.array([(x0+x1)/2,(y0+y1)/2])@Rm
        if h>w: w,h=h,w; ax=a+np.pi/2
        res.append([round(cxy[0]*10),round(-cxy[1]*10),round(w*10),round(h*10),round(ax*1000)])
    return res
DEFH={'garage':2.8,'garages':2.8,'shed':2.8,'roof':4,'hut':3,'cabin':4,'allotment_house':3.6,'industrial':8,'warehouse':8,'barn':8,'apartments':16,'church':16,'greenhouse':3.5}
BO=[];nr=0; tall=0
for x in B:
    g=x['g']; d=g.distance(RL); h=x['height'] or (x['num_floors'] and x['num_floors']*3.05+.6)
    cl=x['class'] or ''; ar=g.area
    if ar<9 or d>2600 or (d>1050 and not((h or 0)>17 or ar>4500)) or x.get('is_underground'): continue
    if g.geom_type!='Polygon': g=max(shapely.get_parts(g),key=lambda q:q.area)
    # budova v koleji = chyba dat
    if d<1.6 and cl!='roof': continue
    g=g.simplify(.45); g=shapely.geometry.polygon.orient(g,1)
    if not g.is_valid or g.is_empty: continue
    rs=x['roof_shape']; sm=ar<620
    small=cl in('garage','garages','shed','hut','service','kiosk')or ar<34
    gab=rs in('gabled','hipped','half_hipped','gambrel','pyramidal','saltbox') or (rs is None and sm and not small and cl not in('industrial','roof','apartments','commercial','warehouse') and ((h or 6)<13))
    if not h: h=DEFH.get(cl,2.8 if small else 7.2 if ar<350 else 7)
    h=min(max(h,2.3),80); rr=rects(g) if gab and ar<2500 else None; rh=0
    if rr:
        nr+=1; mw=max(a[3] for a in rr)/10; rh=min(mw*.42,h*.55,7); 
    kind=3 if cl in('industrial','warehouse','barn','farm_auxiliary','roof','greenhouse','hangar','service')or(ar>1300 and h<15 and cl not in('train_station','school','retail','office','civic','public','hospital','university','commercial')) else 2 if cl in('apartments','dormitory')or h>14 else 4 if cl in('office','commercial','retail','school','hospital','university','civic','public','supermarket') else 1 if not small else 0
    if cl in('train_station','transportation'): kind=4
    if cl=='roof': kind=6; rr=None; rh=0; h=min(h,9)
    if cl in('church','chapel','cathedral'): kind=5
    c=g.exterior.coords[:-1]; BO.append([kind,round(h*10),round(rh*10),dx(c),rr or 0,int(d)]); tall+=d>1050
log('budovy',len(BO),'se strechou',nr,'vzdalene dominanty',tall)
# --- nastupiste
PL=[]; 
tb=shapely.union_all([shapely.LineString(p).buffer(1.68) for p,_ in tracks]+[RL.buffer(1.68)])
for x in INF:
    if x['class']=='platform' and x['tags'].get('railway')=='platform' and x['g'].distance(RL)<200:
        g=x['g']; g=g if g.area>1 else g.buffer(1.7,cap_style='flat')
        if g.distance(RL)<4.6: # prisun az k hrane koleje
            g=g.union(RL.buffer(4).intersection(g.buffer(3.2)).intersection(g.buffer(3.2)))
        g=g.difference(tb)
        for p in shapely.get_parts(g):
            if p.area>25:
                p=p.simplify(.15); q=np.array(p.exterior.coords[:-1]); PL.append([dx(q),round(float(np.median(railz(q)))*100)])
# --- zastavky
ST_=[('Hradec Králové hl. n.',(884+1343)/2,1),('Předměřice nad Labem',0,1),('Lochenice',0,0),('Smiřice',0,1),('Černožice',0,0),('Semonice',0,0),('Jaroměř',0,1)]
LL=[(15.81012,50.21454),(15.81776,50.25269),(15.82454,50.2729),(15.85821,50.30047),(15.86958,50.31555),(15.87741,50.3316),(15.9101,50.34176)]
sws=sorted(RL.project(shapely.Point(q)) for q in switches); stn=[]
allp=[shapely.Polygon(np.array(p[0]).reshape(-1,2)*[.1,-.1]) for p in PL]
for (n,_,big),(lo,la) in zip(ST_,LL):
    q=shapely.Point(np.array(_T.transform(lo,la))-[E0,N0]); s0=RL.project(q); sub=so.substring(RL,s0-260,s0+260)
    cand=[p for p in allp if p.distance(sub)<3]; 
    if not cand: print('BEZ NASTUPISTE',n,[round(p.distance(sub),1) for p in allp if p.distance(sub)<40]); cand=[p for p in allp if p.distance(sub)<12]
    best=max(cand,key=lambda p:p.intersection(sub.buffer(5)).area); pr=[RL.project(shapely.Point(c)) for c in best.exterior.coords if RL.distance(shapely.Point(c))<6]
    a,b=min(pr),max(pr); m=(a+b)/2; i=int(m/5); t=P[i+1]-P[i]; v=np.array(best.centroid.coords[0])-P[np.argmin(np.hypot(*(P-best.centroid.coords[0]).T))]; side=1 if t[0]*v[1]-t[1]*v[0]>0 else -1
    lo_=[x for x in sws if s0-1300<x<a+60]; hi=[x for x in sws if b-60<x<s0+1300]
    stn.append(dict(name=n,a=round(a),b=round(b),s=round(m),side=side,big=big,sw=[round(min(lo_)) if lo_ and big else None,round(max(hi)) if hi and big else None]))
for x in stn: print(x)
# --- trakcni vedeni
TL=[shapely.LineString(p) for p,_ in tracks]; TS=shapely.STRtree(TL); FR=[]; sr=40.
obst=[shapely.LineString(q).buffer(w/2+1.5) for q,z,w,_,h in decks if h]+[r['g'].buffer(width(r)/2+1.6) for r in roads if r['g'].distance(RL)<20 and not r['br'] and not r['tu'] and width(r)>2.5]
ob=shapely.union_all(obst); shapely.prepare(ob)
while sr<s[-1]-30:
    i=min(int(np.searchsorted(s,sr)),len(P)-3); t=P[i+2]-P[i-2]; t/=np.hypot(*t); nrm=np.array([-t[1],t[0]]); c=P[i]
    if ob.distance(shapely.Point(c))<.1 or bu.contains(shapely.Point(c)): sr+=7; continue
    off=[0.]
    ln=shapely.LineString([c-nrm*42,c+nrm*42])
    for j in TS.query(ln,'intersects'):
        for q in shapely.get_parts(TL[j].intersection(ln)):
            if q.geom_type!='Point': continue
            pp=np.array(q.coords[0]); k=np.argmin(np.hypot(*(tracks[j][0]-pp).T)); k=min(max(k,1),len(tracks[j][0])-2); u=tracks[j][0][k+1]-tracks[j][0][k-1]; u/=np.hypot(*u)
            if abs(u@t)>.985: off.append(float((pp-c)@nrm))
    off=sorted(off); of=[]
    for o in off:
        if not of or o-of[-1]>1: of.append(o)
    # souvisle skupiny kolem hlavni koleje
    k=int(np.argmin(np.abs(of))); a=b=k
    while a>0 and of[a]-of[a-1]<14 and b-a<7: a-=1
    while b<len(of)-1 and of[b+1]-of[b]<14 and b-a<7: b+=1
    gsel=of[a:b+1]; R_=1/max(1e-6,abs(np.interp(sr,s,np.gradient(np.unwrap(np.arctan2(*np.gradient(P,axis=0).T[::-1])),s))))
    lo_=gsel[0]-3; hi=gsel[-1]+3
    if a>0: lo_=max(lo_,(gsel[0]+of[a-1])/2)
    if b<len(of)-1: hi=min(hi,(gsel[-1]+of[b+1])/2)
    FR.append([round(sr,1),[round(o*10) for o in gsel],round(lo_*10),round(hi*10)]); sr+=min(62,max(42,R_*.09))
log('stozary',len(FR))
# --- stromy: 8m mrizka  1 strom 2 ker 3 jehlicnan
c8=8; wt=warp('wc',c8,rs=Resampling.nearest,dt='uint8'); n8=warp('s2nir',c8)
fo=rast([x['g'] for x in LA if x['subtype']=='forest' and x['g'].area>0],c8)>0; res=rast([x['g'] for x in LU if x['class'] in('residential','allotments','cemetery','garden')],c8)>0
scr=rast([x['g'] for x in LA if x['class']=='scrub'],c8)>0
rng=np.random.default_rng(7); rnd=rng.random(wt.shape); tm=np.where((wt==10)|fo,1,0); tm=np.where((tm==1)&(gf(n8,1.5)<2600)&fo,3,tm); tm=np.where((tm==0)&(scr&(rnd<.6)|res&(rnd<.1)),2,tm)
pt=[x['g'].centroid for x in LA if x['class']=='tree']+[shapely.Point(q) for x in LA if x['class']=='tree_row' for q in shapely.get_coordinates(shapely.segmentize(x['g'],9))]
for q in pt:
    a,b=int((Y1-q.y)/c8),int((q.x-X0)/c8)
    if 0<=a<tm.shape[0] and 0<=b<tm.shape[1]: tm[a,b]=1
blk=rast([x['g'].buffer(3.2) for x in B if x['g'].distance(RL)<2000]+[r['g'].buffer(width(r)/2+(2.6 if width(r)>3 else 1)) for r in roads]+[a for a,_ in wp],c8)>0
blk|=rast([shapely.LineString(p).buffer(9) for p,_ in tracks]+[RL.buffer(10)]+[a.buffer(3) for a in allp]+[x['g'].buffer(-1) for x in LU if x['class']=='pitch'],c8,at=True)>0
farm=rast([x['g'].buffer(-10) for x in LU if x['class']=='farmland'],c8)>0
tm=np.where(blk|farm&~fo,0,tm); log('stromy',[(k,int((tm==k).sum())) for k in(1,2,3)])
# --- vystup
b64=lambda a:base64.b64encode(zlib.compress(a.tobytes(),9)).decode()
def hq(A): # vysky v cm, rozdilove kodovani
    q=np.round(A*50).astype('int32'); d=np.diff(q,axis=1,prepend=0); d[:,0]=np.diff(q[:,0],prepend=0); return b64(d.astype('<i2'))
def node(A,x,y): # hodnota v uzlu (hrana bunek)
    return map_coordinates(A,[(Y1-y)/C-.5,(x-X0)/C-.5],order=1,mode='nearest')
nx,ny=(X1-X0)//T,(Y1-Y0)//T; tiles={}; tc=0; RP=shapely.MultiPoint(bt[RT.query(bt)[0]<160])
for j in range(ny):
    for i in range(nx):
        x0,y1=X0+i*T,Y1-j*T; bx=shapely.box(x0,y1-T,x0+T,y1)
        if bx.distance(RL)>1150: continue
        fine=bx.distance(RP)<45; n=128 if fine else 32
        gx,gy=np.meshgrid(x0+np.arange(n+1)*T/n,y1-np.arange(n+1)*T/n); A=node(Z,gx,gy)
        m=wm4[(j*T)//C:((j+1)*T)//C,(i*T)//C:((i+1)*T)//C]; t=dict(n=n,h=hq(A))
        tt=tm[j*64:(j+1)*64,i*64:(i+1)*64].astype('uint8'); 
        if tt.any(): t['t']=b64((tt[:,::4]|tt[:,1::4]<<2|tt[:,2::4]<<4|tt[:,3::4]<<6))
        tiles[f'{i}_{j}']=t; tc+=fine
gx,gy=np.meshgrid(np.arange(X0,X1+1,64.),Y1-np.arange(0,Y1-Y0+1,64.)); far=hq(node(gf(Z,4),gx,gy)); log('dlazdice',len(tiles),'jemnych',tc)
# vodni hladiny
WP=[]
for g,cl in wp:
    if g.distance(RL)>2300: continue
    for p in shapely.get_parts(g.intersection(shapely.box(X0,Y0,X1,Y1))):
        if p.geom_type!='Polygon' or p.area<120: continue
        p=p.simplify(1.2)
        # dlouhe reky rozrezat po 60 m, aby hladina sledovala spad
        bb=p.bounds; cells_=[p] if max(bb[2]-bb[0],bb[3]-bb[1])<150 or cl not in('river','canal') else [shapely.intersection(p,shapely.box(a,b,a+64,b+64)) for a in np.arange(bb[0]//64*64,bb[2],64) for b in np.arange(bb[1]//64*64,bb[3],64)]
        const=None if len(cells_)>1 else float(np.median(samp(wlx,np.array(p.exterior.coords))))
        for k in cells_:
            for q in shapely.get_parts(k):
                if q.geom_type!='Polygon' or q.area<1: continue
                q=q.buffer(1.5,join_style='mitre') if const is not None else q; c=np.array(q.exterior.coords[:-1]); zc=[const]*len(c) if const is not None else samp(wlx,c)
                WP.append([dx(c),[round(float(v)*100) for v in zc],[dx(h.coords[:-1]) for h in q.interiors if shapely.Polygon(h).area>30]])
FT=[]
tf=tm.reshape(tm.shape[0]//4,4,tm.shape[1]//4,4).swapaxes(1,2).reshape(tm.shape[0]//4,tm.shape[1]//4,16); fr=np.where(((tf==1)|(tf==3)).sum(-1)>=6,np.where((tf==3).sum(-1)>4,2,1),0).astype('uint8')
def simp(p,z,extra=.03):
    # rídší body v primych usecich
    k=[0]
    for i in range(1,len(p)-1):
        a=p[k[-1]]; 
        if i-k[-1]>=6 or np.hypot(*(p[i]-a))>24: k.append(i)
        else:
            t1=p[i]-a; t2=p[i+1]-p[i]
            if abs(t1[0]*t2[1]-t1[1]*t2[0])/(np.hypot(*t1)*np.hypot(*t2)+1e-9)>.012 and i-k[-1]>=2: k.append(i)
    k.append(len(p)-1); return [int(round(v)) for i in dict.fromkeys(k) for v in(p[i][0]*100,-p[i][1]*100,z[i]*100)]
def split(p,z):
    # hlavni kolej se kresli zvlast, soubezne body v ni vynechame (vyhybky)
    k=shapely.distance(shapely.points(p),RL)>.3; o=[]; a=None
    for i,v in enumerate(list(k)+[False]):
        if v and a is None: a=i
        if not v and a is not None:
            i0,i1=max(0,a-1),min(len(p),i+1)
            if i1-i0>2: o.append(simp(p[i0:i1],z[i0:i1]))
            a=None
    return o
sp=[]
for x in INF:
    if x['tags'].get('maxspeed') and x['tags'].get('railway')=='rail' and x['g'].distance(RL)<5: sp.append((round(RL.project(x['g'].centroid)),int(x['tags']['maxspeed'])))
print('rychlosti',sorted(sp))
BR=[]
for b in bri:
    if b.distance(RL)<200 and b.length>1:
        q=np.array(shapely.segmentize(b,8).coords); BR.append([[int(round(v)) for c,z in zip(q,railz(q)) for v in(c[0]*100,-c[1]*100,z*100)],round(b.length,1)])
XO=[]
for r,a,b,z,dd in XG:
    if dd>400: continue
    q=np.array(so.substring(r['g'],a,b).coords); m=(q[0]+q[-1])/2; XO.append([[int(v) for v in np.round(np.c_[q[:,0],-q[:,1]].ravel()*10)],round(float(z)*100),round(width(r)*10),{'tertiary':2,'secondary':2,'residential':2,'primary':2,'unclassified':2,'service':1}.get(r['class'],0) if dd<1 else 0,round(RL.project(shapely.Point(m))),r['name'] or ''])
pw=[]
PT=[[int(x['g'].centroid.x*10),int(-x['g'].centroid.y*10),0 if x['class']=='power_pole' else 1] for x in INF if x['class'] in('power_pole','power_tower') and x['g'].distance(RL)<1500]
LN=[[1 if x['class']=='power_line' else 0,dx(x['g'].coords)] for x in INF if x['class'] in('power_line','minor_line') and x['g'].geom_type=='LineString' and x['g'].distance(RL)<1500]
LM=[[int(x['g'].centroid.x*10),int(-x['g'].centroid.y*10)] for x in INF if x['class'] in('street_lamp','lighting') and x['g'].distance(RL)<900]
VL=[]
for x in load('division'):
    if x['name'] and x['g'].distance(RL)<3500 and x['subtype'] in('locality','neighborhood','macrohood','localadmin','county'): VL.append([x['name'],int(x['g'].x),int(-x['g'].y)])
D=dict(origin=[E0,N0],box=[X0,-Y1,X1,-Y0],T=T,route=[[int(round(v)) for v in(a[0]*100,-a[1]*100,z*100)] for a,z in zip(P,prof)],step=float(s[-1]/(len(s)-1)),stations=stn,speeds=sorted(sp),tracks=[q for p,z in tracks for q in split(p,z)],railBridges=BR,decks=[[[int(round(v)) for c,z in zip(q,zz) for v in(c[0]*100,-c[1]*100,z*100)],round(w*10),int(h)] for q,zz,w,_,h in decks if shapely.LineString(q).distance(RL)<1500],crossings=XO,platforms=PL,frames=FR,water=WP,streams=ST,poles=PT,lines=LN,lamps=LM,far=far,farTrees=b64(fr),farTreeSize=[fr.shape[1],fr.shape[0]],places=VL)
D['tiles']=tiles
for k,v in dict(meta=D,land=land,roads=RO,buildings=BO).items():
    s_=json.dumps(v,separators=(',',':'),ensure_ascii=False); open(f'{OUT}/{k}.json','w').write(s_); print(k,len(s_)//1024,'KB', '' if k!='meta' else {a:len(json.dumps(b))//1024 for a,b in v.items()})
np.save(R+'/Z.npy',Z); log('hotovo')
