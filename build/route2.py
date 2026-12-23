from route import *
from common import _T
def smooth(L,step,sig):
    from scipy.ndimage import gaussian_filter1d
    n=max(2,int(round(L.length/step))+1); s=np.linspace(0,L.length,n)
    p=shapely.get_coordinates(shapely.line_interpolate_point(L,s))
    if n>4:
        # krajni body zustanou na miste (napojeni ve vyhybkach)
        k=int(4*sig/step)+1; a=2*p[0]-p[1:k+1][::-1] if n>k else None
        if a is not None:
            q=np.vstack([a,p,2*p[-1]-p[-k-1:-1][::-1]]); p=gaussian_filter1d(q,sig/step,axis=0)[k:-k]
    return p
DBG=None
def main_route():
    """Nejkratsi prujezdna cesta (bez uvrati), koleje u nastupist maji slevu."""
    use,G,pos,near=build_route()
    pl=shapely.union_all([x['g'] for x in load('infrastructure') if x['class']=='platform' and x['tags'].get('railway')=='platform'])
    pz=pl.buffer(3.6)
    E={}
    for u in G:
        for v,l,i,p,q in G[u]:
            g=so.substring(use[i]['g'],min(p,q),max(p,q),normalized=True); c=np.array(g.coords)
            if p>q:c=c[::-1]
            if g.length<.05: continue
            L=shapely.LineString(c); a=L.interpolate(min(3,l)).coords[0]; b=L.interpolate(max(0,l-3)).coords[0]
            w=l-.8*L.intersection(pz).length
            E[(u,v,i)]=(w,c,np.subtract(a,c[0])/max(1e-6,np.hypot(*np.subtract(a,c[0]))),np.subtract(c[-1],b)/max(1e-6,np.hypot(*np.subtract(c[-1],b))))
    out={}
    for k in E: out.setdefault(k[0],[]).append(k)
    A=min(pos,key=lambda k:np.hypot(*(pos[k]-[-217,-1161]))); B=min(pos,key=lambda k:np.hypot(*(pos[k]-[7564,14638])))
    D={};P={};h=[]
    for k in out[A]: D[k]=E[k][0];heapq.heappush(h,(D[k],k))
    while h:
        d,k=heapq.heappop(h)
        if d>D[k]:continue
        if k[1]==B and not DBG:break
        for m in out.get(k[1],[]):
            if m[1]==k[0] or E[k][3]@E[m][2]<.9: continue
            if d+E[m][0]<D.get(m,1e18): D[m]=d+E[m][0];P[m]=k;heapq.heappush(h,(D[m],m))
    if DBG: DBG(E,D,P,out,use); return
    ks=[k]
    while k in P:k=P[k];ks.append(k)
    ks=ks[::-1]; c=[E[ks[0]][1]]+[E[k][1][1:] for k in ks[1:]]
    deg=[(k[1],len({(m[1],m[2]) for m in out.get(k[1],[])})) for k in ks]
    return use,shapely.LineString(np.vstack(c)),[pos[n] for n,d in deg if d>=3],pl
if __name__=='__main__':
    use,L,sw,pl=main_route(); print(L.length,L.coords[0],L.coords[-1])
    p=smooth(L,5,12); S=shapely.LineString(p); print('odchylka',S.hausdorff_distance(L))
    d=np.diff(p,axis=0);a=np.unwrap(np.arctan2(d[:,1],d[:,0]));k=np.abs(np.gradient(np.convolve(a,np.ones(5)/5,'same')))/5
    print('minR po km',[int(1/max(1e-5,k[i:i+200].max())) for i in range(4,len(k)-4,200)])
    print('vyhybky',[round(S.project(shapely.Point(q))) for q in sw])
    for n,lo,la in [('HK',15.81012,50.21454),('Predmerice',15.81776,50.25269),('Lochenice',15.82454,50.2729),('Smirice',15.85821,50.30047),('Cernozice',15.86958,50.31555),('Semonice',15.87741,50.3316),('Jaromer',15.9101,50.34176)]:
        q=shapely.Point(np.array(_T.transform(lo,la))-[E0,N0]); s=S.project(q)
        g=min(shapely.get_parts(pl),key=lambda g:(g.distance(so.substring(S,s-120,s+120)),))
        near=[x for x in shapely.get_parts(pl) if x.distance(so.substring(S,s-150,s+150))<4.8]
        print(n,round(s),[(round(x.distance(S),1),*np.round(sorted(S.project(shapely.Point(c)) for c in shapely.get_coordinates(x)))[[0,-1]]) for x in near])
