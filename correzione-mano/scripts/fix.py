import sys, json; sys.path.insert(0,'/tmp/work/scripts')
from setup import *; from arap import *; from export2 import export_mesh
def expand(S, Qw):
    return Qw[S['g']]
def save_variant(S, name, Qw, tex='/tmp/work/view/17cc7db_tex.jpg', nrm='/tmp/work/view/17cc7db_nrm.jpg'):
    Q = expand(S, Qw)
    nor = vertex_normals(Q, S['cur']['idx'], S['g'])
    export_mesh(name, Q, nor, S['cur']['uv'], S['cur']['idx'], tex, nrm)
    np.save(f'/tmp/work/{name}_Qw.npy', Qw)
def geodesic_from(S, verts):
    adj, E = adjacency(S['Ow'], S['F'])
    return dijkstra(adj, verts)
