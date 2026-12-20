import json, math, sys
def appdir(ph=1.42, th=-0.1): return [math.sin(ph)*math.sin(th), math.cos(ph), math.sin(ph)*math.cos(th)]
REG = {  # target, dist
 'index': ([-0.42, 1.85, 0.05], 2.6),
 'web':   ([-0.62, 1.05, 0.0], 2.6),
 'pinky': ([0.72, 1.45, 0.0], 2.6),
}
VIEWS = {  # direction from target to camera
 'dorso': appdir(),
 'tq_in': None, 'lat': None,
}
