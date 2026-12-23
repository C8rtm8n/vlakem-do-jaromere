from common import *
import heapq
def build_route():
    seg=[s for s in load('segment') if s['subtype']=='rail']
    use=[s for s in seg if s['class']=='standard_gauge' and not any(flags(s,k) for k in('is_disused','is_abandoned'))]
    G={};
    for i,s in enumerate(use):
        L=s['g'].length; c=sorted(s['connectors'],key=lambda c:c['at'])
        for a,b in zip(c,c[1:]):
            l=(b['at']-a['at'])*L
            for u,v,p,q in((a,b,a['at'],b['at']),(b,a,b['at'],a['at'])):
                G.setdefault(u['connector_id'],[]).append((v['connector_id'],l,i,p,q))
    pos={}
    for s in use:
        for c in s['connectors']: pos[c['connector_id']]=np.array(s['g'].interpolate(c['at'],normalized=True).coords[0])
    def near(lon,lat):
        p=np.array(_T.transform(lon,lat))-[E0,N0]; return min(pos,key=lambda k:np.hypot(*(pos[k]-p)))
    return use,G,pos,near
from common import _T
def dijkstra(G,a,b):
    D={a:0};P={};h=[(0,a)]
    while h:
        d,u=heapq.heappop(h)
        if u==b:break
        if d>D[u]:continue
        for v,l,i,p,q in G[u]:
            if d+l<D.get(v,1e18): D[v]=d+l;P[v]=(u,i,p,q);heapq.heappush(h,(d+l,v))
    o=[];k=b
    while k!=a: u,i,p,q=P[k];o.append((i,p,q));k=u
    return o[::-1]
def line(use,path):
    pts=[]
    for i,p,q in path:
        g=so.substring(use[i]['g'],min(p,q),max(p,q),normalized=True); c=np.array(g.coords)
        if p>q:c=c[::-1]
        pts.append(c if not pts else c[1:])
    return shapely.LineString(np.vstack(pts))
