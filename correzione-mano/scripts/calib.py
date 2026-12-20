import re, math, numpy as np
MMU = 2.7/185
def parse_calib(html):
    s = open(html, encoding='utf-8').read()
    m = re.search(r'const NAIL_CALIB = \{(.*?)\n\};', s, re.S)
    out = {}
    for k, p, r, sc in re.findall(r'(\w+):\s*\{ pos: \[([^\]]+)\], rot: \[([^\]]+)\], scala: \[([^\]]+)\] \}', m.group(1)):
        out[k] = dict(pos=[float(x) for x in p.split(',')], rot=[float(x) for x in r.split(',')], scala=[float(x) for x in sc.split(',')])
    return out
def basis(rot):
    b, a, r = [math.radians(x) for x in rot]
    y = np.array([-math.sin(b)*math.cos(a), math.cos(b)*math.cos(a), math.sin(a)])
    X0 = np.array([math.cos(b), math.sin(b), 0]); Z0 = np.array([math.sin(b)*math.sin(a), -math.cos(b)*math.sin(a), math.cos(a)])
    z = Z0*math.cos(r) + X0*math.sin(r)
    return y, z
def rot_from(y, z):
    a = math.asin(np.clip(y[2],-1,1)); b = math.atan2(-y[0], y[1])
    X0 = np.array([math.cos(b), math.sin(b), 0]); Z0 = np.array([math.sin(b)*math.sin(a), -math.cos(b)*math.sin(a), math.cos(a)])
    r = math.atan2(z@X0, z@Z0)
    return [math.degrees(b), math.degrees(a), math.degrees(r)]
def transform_entry(e, R, t):
    p = np.array(e['pos'])*MMU; y, z = basis(e['rot'])
    p2 = R@p + t; y2 = R@y; z2 = R@z
    return dict(pos=list(p2/MMU), rot=rot_from(y2, z2), scala=e['scala'])
def fmt_line(k, e):
    f = lambda v: ','.join('%6.1f' % x for x in v)
    return '  %-8s { pos: [%s], rot: [%s], scala: [%s] }' % (k + ':', f(e['pos']), f(e['rot']), ','.join('%5.1f' % x for x in e['scala']))
def write_calib(html_in, html_out, calib):
    s = open(html_in, encoding='utf-8').read()
    m = re.search(r'const NAIL_CALIB = \{\n(.*?)\n\};', s, re.S)
    keys = ['pollice','indice','medio','anulare','mignolo']
    body = ',\n'.join(fmt_line(k, calib[k]) for k in keys)
    s = s[:m.start(1)] + body + s[m.end(1):]
    open(html_out, 'w', encoding='utf-8').write(s)
