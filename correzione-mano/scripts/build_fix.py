import sys, json; sys.path.insert(0,'/tmp/work/scripts')
from pinky import *
import scipy.sparse as sp
def smooth_mask(S, core, radius_mm):
    adj, E = adjacency(S['Ow'], S['F']); d = dijkstra(adj, np.where(core)[0])*MM
    t = np.clip(1 - d/radius_mm, 0, 1); return t*t*(3-2*t)
def taubin(Q, F, mask, iters=3, lam=0.5, mu=-0.53):
    n = len(Q); E = edges_of(F)
    A = sp.coo_matrix((np.ones(len(E)*2), (np.r_[E[:,0],E[:,1]], np.r_[E[:,1],E[:,0]])), shape=(n,n)).tocsr()
    deg = np.asarray(A.sum(1)).ravel()
    for _ in range(iters):
        for k in (lam, mu):
            L = (A@Q)/deg[:,None] - Q
            Q = Q + (k*mask)[:,None]*L
    return Q
def build_fix(params):
    S = build(); Ow, Cw, F, Gw = S['Ow'], S['Cw'], S['F'], S['Gw']
    Wm = cot_weights(Ow, F)
    fT, fI, fR, fP = Gw[0], Gw[1], Gw[3], Gw[4]
    Dti = (fT+fI).min(); Drp = (fR+fP).min()
    # regions
    band_I = (fI > params['I0']) & (fI < params['I1'])
    web_TI = (fT+fI < Dti+params['webTI']) & (fT > params['T0']) & (fI > 7.0)
    T = pinky_setup(Cw, S, params['p_dir'], params['p_incl'])
    A = fP < params['PA']; B = (fP >= params['PB0']) & (fP < params['PB1'])
    web_RP = (fR+fP < Drp+params['webRP']) & (fP > params['PA']) & (fR > 6.5)
    free_P = ((fP >= params['PA']) & (fP < 8.5) & ~B) | web_RP
    free = band_I | web_TI | free_P
    (RA,tA),(RB,tB) = T['TA'], T['TB']
    Qi = Cw.copy(); Qi[A] = Cw[A]@RA.T + tA; Qi[B] = Cw[B]@RB.T + tB
    w = np.clip((8.5-fP)/(8.5-params['PB1']),0,1); w = w*w*(3-2*w); fr = free_P & (fP >= params['PB1'])
    Qi[fr] = (1-w[fr,None])*Cw[fr] + w[fr,None]*(Cw[fr]@RB.T + tB)
    fr2 = free_P & (fP < params['PB0']); Qi[fr2] = 0.5*(Cw[fr2]@RA.T+tA) + 0.5*(Cw[fr2]@RB.T+tB)
    Q = arap(Ow, Qi, Wm, ~free, iters=params.get('iters', 80))
    # light Laplacian (Taubin) smoothing only in the corrected zones; nail beds untouched
    if params.get('smooth', 0):
        m = smooth_mask(S, free, params.get('smooth_r', 4.0))
        m[(fI < params['I0'] - 0.3) | (fP < params['PA'] - 0.3) | (fT < params['T0'] - 0.3)] = 0
        Q = taubin(Q, F, m, iters=params['smooth'])
    return S, Q, dict(RA=RA, tA=tA, free=free, A=A, B=B)
P_DEFAULT = dict(I0=3.8, I1=7.8, webTI=5.0, T0=4.0, p_dir=-14.0, p_incl=-2.0, PA=2.9, PB0=3.9, PB1=5.0, webRP=3.5, smooth=2, smooth_r=4.0)
def write_html(S, Q, info, out_html, src='/home/user/ramona-nails/index.html'):
    from encode import encode_into
    from calib import parse_calib, transform_entry, write_calib
    Qe = Q[S['g']]; nor = vertex_normals(Qe, S['cur']['idx'], S['g'])
    encode_into(src, out_html, Qe, nor)
    c = parse_calib(src); c['mignolo'] = transform_entry(c['mignolo'], info['RA'], info['tA'])
    write_calib(out_html, out_html, c)
    return c
if __name__ == '__main__':
    name = sys.argv[1]; params = dict(P_DEFAULT); params.update(json.loads(sys.argv[2]) if len(sys.argv) > 2 else {})
    S, Q, info = build_fix(params)
    save_variant(S, name, Q)
    c = write_html(S, Q, info, f'/tmp/work/{name}.html')
    print(name, 'free', info['free'].sum(), 'pinky calib', {k: [round(x,1) for x in v] for k, v in c['mignolo'].items()})
