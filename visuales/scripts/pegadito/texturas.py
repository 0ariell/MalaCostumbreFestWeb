#!/usr/bin/env python3
"""Texturas generadas para "Pegadito a la pared" (sin fotos externas): revoque/hormigón para las paredes 2.5D.
Uso: python3 scripts/pegadito/texturas.py → public/texturas/revoque.png (gris, se tiñe con la paleta por CSS)."""
import os
import numpy as np
from PIL import Image
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
rng = np.random.default_rng(20)
W, H = 2048, 1024
def ruido(esc):
    g = rng.random((H // esc + 2, W // esc + 2))
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((W + 2 * esc, H + 2 * esc), Image.BICUBIC)
    return np.asarray(im, float)[:H, :W] / 255
v = sum(a * ruido(e) for a, e in [(0.35, 256), (0.25, 64), (0.18, 16), (0.12, 4), (0.10, 1)])
v = (v - v.min()) / (v.max() - v.min())
# juntas de bloques (hormigón premoldeado) y manchas
# bloques trabados (como una pared de bloques revocada a medias): juntas finas, hiladas corridas medio bloque
for fila, y in enumerate(range(0, H, 256)):
    v[max(0, y - 1):y + 2, :] *= 0.55
    for x in range((fila % 2) * 256, W + 512, 512):
        v[y:y + 256, max(0, x - 1):min(W, x + 2)] *= 0.55
manchas = ruido(128) ** 3
grano = rng.random((H, W))
v = np.clip(v * (0.7 + 0.6 * manchas) + 0.10 * (grano - 0.5), 0, 1)
# rayones y grietas finas
for _ in range(60):
    x0, y0 = rng.integers(0, W), rng.integers(0, H)
    a = rng.uniform(0, np.pi); largo = rng.integers(20, 160)
    for k in range(largo):
        x = int(x0 + k * np.cos(a)) % W; y = int(y0 + k * np.sin(a) + 3 * np.sin(k / 7)) % H
        v[y, x] *= 0.5
v = 0.12 + 0.75 * v
Image.fromarray((v * 255).astype(np.uint8), 'L').save(os.path.join(RAIZ, 'public', 'texturas', 'revoque.png'), optimize=True)
print('ok revoque.png')
