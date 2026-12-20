import numpy as np, heapq
def edges_of(idx):
    e = np.vstack([idx[:,[0,1]], idx[:,[1,2]], idx[:,[2,0]]]); e.sort(1)
    return np.unique(e, axis=0)
def adjacency(pos, idx):
    E = edges_of(idx); n = len(pos)
    L = np.linalg.norm(pos[E[:,0]]-pos[E[:,1]],axis=1)
    adj = [[] for _ in range(n)]
    for (a,b),l in zip(E,L): adj[a].append((b,l)); adj[b].append((a,l))
    return adj, E
def dijkstra(adj, src):
    n = len(adj); d = np.full(n, np.inf); h = []
    for s in np.atleast_1d(src): d[s] = 0; h.append((0.0, int(s)))
    heapq.heapify(h)
    while h:
        dd, u = heapq.heappop(h)
        if dd > d[u]: continue
        for v,l in adj[u]:
            nd = dd + l
            if nd < d[v]: d[v] = nd; heapq.heappush(h,(nd,v))
    return d
def iso_ring(pos, E, f, level):
    a, b = E[:,0], E[:,1]; fa, fb = f[a], f[b]
    m = (fa-level)*(fb-level) < 0
    t = (level - fa[m])/(fb[m]-fa[m])
    pts = pos[a[m]] + t[:,None]*(pos[b[m]]-pos[a[m]])
    return pts
def weld_groups(pos, tol=1e-5):
    q = np.round(pos/tol).astype(np.int64)
    _, inv = np.unique(q, axis=0, return_inverse=True)
    return inv.ravel()
def vertex_normals(pos, idx, groups=None):
    fn = np.cross(pos[idx[:,1]]-pos[idx[:,0]], pos[idx[:,2]]-pos[idx[:,0]])
    n = np.zeros_like(pos)
    for k in range(3): np.add.at(n, idx[:,k], fn)
    if groups is not None:
        g = np.zeros((groups.max()+1,3)); np.add.at(g, groups, n); n = g[groups]
    return n/ (np.linalg.norm(n,axis=1,keepdims=True)+1e-12)
def welded_adjacency(pos, idx, tol=1e-4):
    g = weld_groups(pos, tol); n = g.max()+1
    rep = np.zeros((n,3)); cnt = np.zeros(n); np.add.at(rep, g, pos); np.add.at(cnt, g, 1); rep /= cnt[:,None]
    adj, E = adjacency(rep, g[idx])
    return g, rep, adj, E
