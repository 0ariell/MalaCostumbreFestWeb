"""Recorta el fondo negro del logo: alfa = luminosidad máxima (con piso de ruido JPEG), color des-premultiplicado.
Uso: python3 scripts/recortar-logo.py  (lee public/brand/logo-mala-costumbre.jpg, escribe public/brand/logo-alfa.png)"""
import numpy as np
from PIL import Image, ImageFilter
src = Image.open('public/brand/logo-mala-costumbre.jpg').convert('RGB')
src = src.resize((src.width * 2, src.height * 2), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
a = np.asarray(src).astype(np.float32) / 255.0
m = a.max(axis=2)
floor, knee = 0.045, 0.55
alpha = np.clip((m - floor) / (knee - floor), 0, 1) ** 1.15
rgb = np.clip(a / np.maximum(alpha[..., None], 1e-3), 0, 1)  # observado = color x alfa sobre negro
out = np.dstack([rgb, alpha])
Image.fromarray((out * 255).astype(np.uint8), 'RGBA').save('public/brand/logo-alfa.png', optimize=True)
print(src.size)
