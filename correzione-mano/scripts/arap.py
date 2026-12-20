import numpy as np, scipy.sparse as sp, scipy.sparse.linalg as spl
def cot_weights(P, F):
    n = len(P); I=[]; J=[]; W=[]
    for k in range(3):
        i, j, o = F[:,k], F[:,(k+1)%3], F[:,(k+2)%3]
        u = P[i]-P[o]; v = P[j]-P[o]
        cot = (u*v).sum(1)/ (np.linalg.norm(np.cross(u,v),axis=1)+1e-12)
        I += [i, j]; J += [j, i]; W += [cot*0.5, cot*0.5]
    I = np.concatenate(I); J = np.concatenate(J); W = np.concatenate(W)
    Wm = sp.coo_matrix((W,(I,J)),shape=(n,n)).tocsr()
    Wm.data = np.clip(Wm.data, 1e-3, None)   # clamp negative / tiny cotangents
    return Wm
def local_rotations(P, Q, Wm):
    n = len(P); A = Wm.tocoo(); i, j, w = A.row, A.col, A.data
    e0 = P[i]-P[j]; e1 = Q[i]-Q[j]
    S = np.zeros((n,3,3)); np.add.at(S, i, w[:,None,None]*e0[:,:,None]*e1[:,None,:])
    U, s, Vt = np.linalg.svd(S)
    R = np.einsum('nji,nkj->nik', Vt, U)  # V U^T
    d = np.linalg.det(R); bad = d < 0
    if bad.any():
        Vt[bad,2,:] *= -1; R[bad] = np.einsum('nji,nkj->nik', Vt[bad], U[bad])
    return R
def energy_per_vertex(P, Q, Wm, R=None):
    if R is None: R = local_rotations(P, Q, Wm)
    A = Wm.tocoo(); i, j, w = A.row, A.col, A.data
    r = (Q[i]-Q[j]) - np.einsum('nab,nb->na', R[i], P[i]-P[j])
    e = np.zeros(len(P)); np.add.at(e, i, w*(r**2).sum(1))
    norm = np.zeros(len(P)); np.add.at(norm, i, w*((P[i]-P[j])**2).sum(1))
    return e/(norm+1e-12)
def arap(P, Q0, Wm, fixed, iters=30, soft=None, soft_w=0.0):
    """P rest, Q0 init (fixed rows used as constraints). fixed: bool mask. soft: target positions for soft constraint (weights soft_w per vertex)"""
    n = len(P); free = ~fixed; Q = Q0.copy()
    L = sp.diags(np.asarray(Wm.sum(1)).ravel()) - Wm
    if soft is not None:
        L = L + sp.diags(soft_w)
    Lff = L[free][:, free].tocsc(); Lfc = L[free][:, fixed]
    solve = spl.factorized(Lff)
    A = Wm.tocoo(); i, j, w = A.row, A.col, A.data
    for it in range(iters):
        R = local_rotations(P, Q, Wm)
        Rij = 0.5*(R[i]+R[j])
        b = np.zeros((n,3)); np.add.at(b, i, w[:,None]*np.einsum('nab,nb->na', Rij, P[i]-P[j]))
        if soft is not None: b += soft_w[:,None]*soft
        rhs = b[free] - Lfc @ Q[fixed]
        for c in range(3): Q[free, c] = solve(rhs[:, c])
    return Q
