#!/usr/bin/env python3
"""Parte el logo (public/brand/logo-alfa.png) en fragmentos triangulares para la intro 3D.
Sale: public/brand/logo-fragmentos.json  (triángulos en px del PNG, solo donde hay logo, con su centro y tamaño).
El logo no se altera: los fragmentos, armados, reproducen la imagen exacta.
"""
import json, os
import numpy as np
from PIL import Image
from scipy.spatial import Delaunay

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
im = np.array(Image.open(os.path.join(RAIZ, 'public', 'brand', 'logo-alfa.png')))
A = im[:, :, 3].astype(float) / 255
H, W = A.shape
rng = np.random.default_rng(20261120)
# puntos: borde + grilla con jitter (más densos donde hay logo, así los fragmentos siguen la forma)
pts = [(0, 0), (W, 0), (0, H), (W, H)]
for x in np.linspace(0, W, 15): pts += [(x, 0), (x, H)]
for y in np.linspace(0, H, 9): pts += [(0, y), (W, y)]
for _ in range(int(os.environ.get("PUNTOS", 230))):
    x, y = rng.uniform(0, W), rng.uniform(0, H)
    a = A[min(H - 1, int(y)), min(W - 1, int(x))]
    if a > 0.2 or rng.uniform() < 0.08: pts.append((x, y))
pts = np.array(pts)
tri = Delaunay(pts)
frag = []
for s in tri.simplices:
    p = pts[s]
    # cobertura de alfa dentro del triángulo (muestreo)
    u = rng.uniform(size=(60, 2)); m = u.sum(1) > 1; u[m] = 1 - u[m]
    q = p[0] + u[:, :1] * (p[1] - p[0]) + u[:, 1:] * (p[2] - p[0])
    cov = A[np.clip(q[:, 1].astype(int), 0, H - 1), np.clip(q[:, 0].astype(int), 0, W - 1)].mean()
    if cov < 0.06: continue
    c = p.mean(0)
    frag.append({'v': [round(float(v), 1) for v in p.flatten()], 'c': [round(float(c[0]), 1), round(float(c[1]), 1)], 'cov': round(float(cov), 2)})
json.dump({'ancho': W, 'alto': H, 'fragmentos': frag}, open(os.path.join(RAIZ, 'public', 'brand', 'logo-fragmentos.json'), 'w'), separators=(',', ':'))
print(len(frag), 'fragmentos')
