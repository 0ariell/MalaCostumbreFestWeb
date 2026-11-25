#!/usr/bin/env python3
"""Hoja de contactos: junta los cuadros de una carpeta en una grilla con su tiempo. Uso: hoja.py CARPETA SALIDA.jpg [fps] [columnas]"""
import sys, os, re
from PIL import Image, ImageDraw
d, sal = sys.argv[1], sys.argv[2]
fps = float(sys.argv[3]) if len(sys.argv) > 3 else 30
cols = int(sys.argv[4]) if len(sys.argv) > 4 else 4
fs = sorted(f for f in os.listdir(d) if re.search(r'\d+\.(jpe?g|png)$', f))
W = 480; H = 270
hoja = Image.new('RGB', (cols * W, ((len(fs) + cols - 1) // cols) * H), 'black')
g = ImageDraw.Draw(hoja)
for i, f in enumerate(fs):
    im = Image.open(os.path.join(d, f)).convert('RGB').resize((W, H))
    x, y = (i % cols) * W, (i // cols) * H
    hoja.paste(im, (x, y))
    n = int(re.findall(r'(\d+)\.', f)[-1])
    g.rectangle([x, y, x + 90, y + 16], fill='black')
    g.text((x + 3, y + 2), f'{n / fps:6.2f}s', fill='white')
hoja.save(sal, quality=88)
print(sal)
