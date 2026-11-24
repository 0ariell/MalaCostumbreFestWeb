"""Genera las texturas de fondo (una sola vez; quedan en public/texturas):
- humo-a.png / humo-b.png: humo violeta que se repite sin costura (ruido fractal periódico por FFT).
- logo-glow.png: el halo del logo (alfa del logo desenfocado), para pulsarlo sin filtros caros en cada cuadro.
Uso: python3 scripts/texturas.py"""
import numpy as np
from PIL import Image, ImageFilter

rng = np.random.default_rng(20261127)

def ruido_periodico(n, beta, lo, hi):
    w = rng.standard_normal((n, n))
    f = np.fft.fft2(w)
    ky = np.fft.fftfreq(n)[:, None]; kx = np.fft.fftfreq(n)[None, :]
    k = np.sqrt(kx**2 + ky**2) * n
    filt = np.where((k >= lo) & (k <= hi), 1.0 / np.maximum(k, 1) ** beta, 0)
    r = np.real(np.fft.ifft2(f * filt))
    return (r - r.mean()) / r.std()

def humo(nombre, n, beta, lo, hi, color, gamma, warp, suave=2):
    """Humo suave: ruido fractal deformado por otro ruido (domain warp) para que haga volutas."""
    base = ruido_periodico(n, beta, lo, hi)
    wx = ruido_periodico(n, 2.0, 1, 4); wy = ruido_periodico(n, 2.0, 1, 4)
    yy, xx = np.mgrid[0:n, 0:n]
    sx = ((xx + wx * warp) % n).astype(int); sy = ((yy + wy * warp) % n).astype(int)
    v = base[sy, sx]
    v = 0.5 + 0.5 * np.tanh(v * 0.8)
    v = np.clip((v - 0.35) / 0.65, 0, 1) ** gamma
    rgb = np.array(color, np.float32)[None, None, :] / 255.0
    img = np.clip(v[..., None] * rgb, 0, 1)
    Image.fromarray((img * 255).astype(np.uint8), 'RGB').filter(ImageFilter.GaussianBlur(suave)).save(f'public/texturas/{nombre}', optimize=True)

import os
os.makedirs('public/texturas', exist_ok=True)
humo('humo-a.png', 1024, 1.9, 1, 24, (120, 60, 240), 1.6, 70)   # nubes grandes, violeta
humo('humo-b.png', 1024, 1.5, 2, 40, (190, 170, 255), 2.6, 80, 5)  # volutas finas, lavanda

# Halo del logo
logo = Image.open('public/brand/logo-alfa.png')
pad = 160
canvas = Image.new('RGBA', (logo.width + pad * 2, logo.height + pad * 2), (0, 0, 0, 0))
alpha = Image.new('L', canvas.size, 0); alpha.paste(logo.split()[3], (pad, pad))
g1 = alpha.filter(ImageFilter.GaussianBlur(18)); g2 = alpha.filter(ImageFilter.GaussianBlur(60))
a = np.clip(np.asarray(g1, np.float32) * 0.9 + np.asarray(g2, np.float32) * 1.4, 0, 255)
col = np.zeros((*a.shape, 4), np.uint8); col[..., 0] = 150; col[..., 1] = 100; col[..., 2] = 255; col[..., 3] = a.astype(np.uint8)
Image.fromarray(col, 'RGBA').save('public/texturas/logo-glow.png', optimize=True)
print('ok', canvas.size)
