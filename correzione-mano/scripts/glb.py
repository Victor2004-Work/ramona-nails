import json, struct, numpy as np
CT = {5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
NC = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def read(path):
    b = open(path,'rb').read()
    magic, ver, ln = struct.unpack('<4sII', b[:12]); assert magic == b'glTF'
    off = 12; js = None; bin_ = None
    while off < ln:
        cl, ctype = struct.unpack('<II', b[off:off+8]); data = b[off+8:off+8+cl]
        if ctype == 0x4E4F534A: js = json.loads(data)
        elif ctype == 0x004E4942: bin_ = data
        off += 8 + cl
    return js, bin_
def accessor(js, bin_, i):
    a = js['accessors'][i]; bv = js['bufferViews'][a['bufferView']]
    n = NC[a['type']]; dt = np.dtype(CT[a['componentType']])
    start = bv.get('byteOffset',0) + a.get('byteOffset',0)
    stride = bv.get('byteStride', 0) or dt.itemsize*n
    raw = np.frombuffer(bin_, dtype=np.uint8, count=stride*(a['count']-1)+dt.itemsize*n, offset=start)
    arr = np.lib.stride_tricks.as_strided(raw, shape=(a['count'], dt.itemsize*n), strides=(stride,1)).copy()
    out = arr.view(dt).reshape(a['count'], n).astype(np.float64)
    if a.get('normalized'):
        out = out / {5120:127,5121:255,5122:32767,5123:65535}[a['componentType']]
    return out if n > 1 else out[:,0]
def image(js, bin_, i):
    im = js['images'][i]; bv = js['bufferViews'][im['bufferView']]
    s = bv.get('byteOffset',0); return bin_[s:s+bv['byteLength']], im.get('mimeType')
