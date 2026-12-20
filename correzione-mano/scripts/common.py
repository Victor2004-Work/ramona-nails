import sys, numpy as np
sys.path.insert(0,'/tmp/work/scripts')
import glb, hm
V = ['5ff886d','612f525','d880421','683fc03','868b982','17cc7db']
def load_orig():
    js, b = glb.read('/tmp/work/orig/hand.glb')
    P = glb.accessor(js,b,0); N = glb.accessor(js,b,1); UV = glb.accessor(js,b,3); I = glb.accessor(js,b,4).astype(np.int64).reshape(-1,3)
    M = np.array(js['nodes'][0]['matrix']).reshape(4,4).T  # column-major
    P = P @ M[:3,:3].T + M[:3,3]; N = N @ M[:3,:3].T
    return dict(pos=P, nor=N, uv=UV, idx=I, js=js, bin=b)
def uvmap(orig, ver):
    q = np.round(orig['uv']*65535).astype(np.int64); key = q[:,0]*70000+q[:,1]
    m = {k:i for i,k in enumerate(key)}
    k2 = ver['uvq'][:,0].astype(np.int64)*70000 + ver['uvq'][:,1]
    return np.array([m[k] for k in k2])  # ver vertex i -> orig vertex
def similarity(A, B, w=None):
    # find s,R,t minimizing |s R A + t - B|^2
    if w is None: w = np.ones(len(A))
    w = w/w.sum(); ma = (A*w[:,None]).sum(0); mb = (B*w[:,None]).sum(0)
    A0 = A-ma; B0 = B-mb
    H = (A0*w[:,None]).T @ B0
    U,S,Vt = np.linalg.svd(H); d = np.sign(np.linalg.det(Vt.T@U.T))
    D = np.diag([1,1,d]); R = Vt.T@D@U.T
    s = (S*np.diag(D)).sum() / (w*(A0**2).sum(1)).sum()
    t = mb - s*R@ma
    return s, R, t
def robust_align(A, B, iters=8):
    w = np.ones(len(A))
    for _ in range(iters):
        s,R,t = similarity(A,B,w)
        r = np.linalg.norm(s*A@R.T+t-B,axis=1)
        c = np.median(r)*1.5+1e-9
        w = 1/(1+(r/c)**4)
    return s,R,t,r
