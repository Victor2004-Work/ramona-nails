import sys, math; sys.path.insert(0,'/tmp/work/scripts')
from fix import *; from xsec import *
MM = 185/2.7
def rot_between(a, b):
    a = a/np.linalg.norm(a); b = b/np.linalg.norm(b); v = np.cross(a,b); c = a@b
    if np.linalg.norm(v) < 1e-9: return np.eye(3)
    K = np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]])
    return np.eye(3) + K + K@K*(1/(1+c))
def dir_from(angle_dir, angle_incl):
    b, a = math.radians(angle_dir), math.radians(angle_incl)
    return np.array([-math.sin(b)*math.cos(a), math.cos(b)*math.cos(a), math.sin(a)])
def angles(d): return math.degrees(math.atan2(-d[0], d[1])), math.degrees(math.atan2(d[2], d[1]))
def pinky_targets(Q, S, target_dir, target_incl, fA=3.0):
    Gw, F = S['Gw'], S['F']; fP = Gw[4]
    s, Cc, D, ext = finger_centerline(Q, F, fP, 6.3, step=0.04)
    ax = np.load('/tmp/work/pinky_axis.npz'); pivot = ax['pivot']
    dstar = dir_from(target_dir, target_incl)
    # distal+middle handle: points with fP < fA ; their centerline part
    A = fP < fA
    # centerline samples belonging to A: first samples up to arclength corresponding fA
    nA = max(4, int(len(Cc)*0.42))
    cA = Cc[:nA].mean(0); dA = np.linalg.svd(Cc[:nA]-cA)[2][0]; dA = dA if dA[1] > 0 else -dA
    # where is cA along the finger from the pivot? use arclength along centerline + distance from proximal end to pivot
    seg = np.linalg.norm(np.diff(Cc[::-1],axis=0),axis=1); arc_from_base = np.r_[0,np.cumsum(seg)][::-1]  # per sample, from base sample
    base = Cc[-1]; L0 = np.linalg.norm(base - pivot)
    tA = L0 + arc_from_base[:nA].mean()
    R = rot_between(dA, dstar)
    newcA = pivot + dstar*tA
    TA = (R, newcA - R@cA)   # x -> R x + t
    return dict(A=A, TA=TA, pivot=pivot, dstar=dstar, Cc=Cc)
def seg_transform(Cc, i0, i1, pivot, dstar, L0, arc_from_base):
    P = Cc[i0:i1]; c = P.mean(0); d = np.linalg.svd(P-c)[2][0]; d = d if d[1] > 0 else -d
    tc = L0 + arc_from_base[i0:i1].mean()
    R = rot_between(d, dstar); return R, pivot + dstar*tc - R@c
def pinky_setup(Q, S, target_dir, target_incl, cuts=(0.40, 0.52, 0.62, 0.85)):
    Gw, F = S['Gw'], S['F']; fP = Gw[4]
    s, Cc, D, ext = finger_centerline(Q, F, fP, 6.3, step=0.04)
    ax = np.load('/tmp/work/pinky_axis.npz'); pivot = ax['pivot']
    dstar = dir_from(target_dir, target_incl)
    seg = np.linalg.norm(np.diff(Cc[::-1],axis=0),axis=1); arc_from_base = np.r_[0,np.cumsum(seg)][::-1]
    L0 = np.linalg.norm(Cc[-1]-pivot); n = len(Cc)
    TA = seg_transform(Cc, 0, int(n*cuts[0]), pivot, dstar, L0, arc_from_base)
    TB = seg_transform(Cc, int(n*cuts[2]), int(n*cuts[3]), pivot, dstar, L0, arc_from_base)
    return dict(TA=TA, TB=TB, pivot=pivot, dstar=dstar)
