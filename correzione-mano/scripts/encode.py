import sys, re, json, base64, numpy as np
sys.path.insert(0,'/tmp/work/scripts')
def encode_into(html_in, html_out, pos, nor):
    s = open(html_in, encoding='utf-8').read()
    m = re.search(r'^var HAND_MODEL = (\{.*?\});\s*$', s, re.M); meta = json.loads(m.group(1))
    b64m = re.search(r'^HAND_MODEL\.b64 = "([^"]+)"', s, re.M); b = base64.b64decode(b64m.group(1))
    nv, nt = meta['nv'], meta['nt']; assert len(pos) == nv
    qu = b[nv*9:nv*13]; qi = b[nv*13:nv*13+nt*6]; rest = b[nv*13+nt*6:]
    assert len(rest) == 0, len(rest)
    lo = np.floor(pos.min(0)*1e5)/1e5; hi = np.ceil(pos.max(0)*1e5)/1e5
    qp = np.round((pos-lo)/(hi-lo)*65535).clip(0,65535).astype('<u2')
    n = nor/np.linalg.norm(nor,axis=1,keepdims=True); qn = np.round(n*127).clip(-127,127).astype('i1')
    nb = qp.tobytes() + qn.tobytes() + qu + qi
    meta['lo'] = [round(float(x),5) for x in lo]; meta['hi'] = [round(float(x),5) for x in hi]
    newmeta = json.dumps(meta, separators=(',',':'))
    s = s[:m.start(1)] + newmeta + s[m.end(1):]
    b64m = re.search(r'^HAND_MODEL\.b64 = "([^"]+)"', s, re.M)
    s = s[:b64m.start(1)] + base64.b64encode(nb).decode() + s[b64m.end(1):]
    open(html_out, 'w', encoding='utf-8').write(s)
    return meta
