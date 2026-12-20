import json, re, base64, numpy as np, sys

def load(path):
    s = open(path, encoding='utf-8').read()
    m = re.search(r'^var HAND_MODEL = (\{.*?\});\s*$', s, re.M)
    meta = json.loads(m.group(1))
    b64 = re.search(r'^HAND_MODEL\.b64 = "([^"]+)"', s, re.M).group(1)
    tex = re.search(r'^HAND_MODEL\.texMap = "data:image/jpeg;base64,([^"]+)"', s, re.M).group(1)
    nrm = re.search(r'^HAND_MODEL\.texNormal = "data:image/jpeg;base64,([^"]+)"', s, re.M).group(1)
    b = base64.b64decode(b64)
    nv, nt = meta['nv'], meta['nt']
    qp = np.frombuffer(b[0:nv*6], dtype='<u2').reshape(nv,3).astype(np.float64)
    qn = np.frombuffer(b[nv*6:nv*9], dtype='i1').reshape(nv,3).astype(np.float64)
    qu = np.frombuffer(b[nv*9:nv*13], dtype='<u2').reshape(nv,2)
    qi = np.frombuffer(b[nv*13:nv*13+nt*6], dtype='<u2').reshape(nt,3).astype(np.int64)
    lo, hi = np.array(meta['lo']), np.array(meta['hi'])
    pos = lo + qp/65535*(hi-lo)
    nor = qn/127; nor /= np.linalg.norm(nor,axis=1,keepdims=True)+1e-12
    return dict(meta=meta, pos=pos, nor=nor, uvq=qu, uv=qu/65535, idx=qi, tex=base64.b64decode(tex), nrm=base64.b64decode(nrm))
