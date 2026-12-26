"""Lleva las imágenes de Blender a 1080×1920 con un poco de nitidez, brillo suave en las luces y grano fino.
Uso: python agrandar.py <carpeta de Blender> <public/vuelta> [tomas...]"""
import sys, os
from multiprocessing import Pool
import cv2, numpy as np
A, B, SOLO = sys.argv[1], sys.argv[2], sys.argv[3:]
def una(n):
    if os.path.exists(f'{B}/{n}') and os.path.getmtime(f'{B}/{n}') > os.path.getmtime(f'{A}/{n}'): return
    x = cv2.imread(f'{A}/{n}'); k = int(n[-8:-4]); so = x.astype(np.float32); pe = np.ones(x.shape[:2], np.float32)
    for d in (-1, 1):  # donde nada se mueve, promedia con los cuadros vecinos: saca el temblor de las sombras
        v = f'{A}/{n[:-8]}{k + d:04d}.jpg'
        if os.path.exists(v): y = cv2.imread(v); w = np.exp(-(cv2.GaussianBlur(cv2.absdiff(x, y).max(2).astype(np.float32), (0, 0), 1.6) / 5.5) ** 2); so += y * w[..., None]; pe += w
    x = np.clip(so / pe[..., None] + .5, 0, 255).astype(np.uint8); g = cv2.resize(x, (1080, 1920), interpolation=cv2.INTER_LANCZOS4); g = cv2.addWeighted(g, 1.55, cv2.GaussianBlur(g, (0, 0), 2.2), -.55, 0)
    q = cv2.resize(x, (270, 480), interpolation=cv2.INTER_AREA); luz = cv2.GaussianBlur(cv2.subtract(q, (165, 165, 165, 0)), (0, 0), 9); g = cv2.add(g, cv2.resize(luz, (1080, 1920), interpolation=cv2.INTER_LINEAR))
    r = np.random.default_rng(k); gr = cv2.resize(r.normal(0, 3.2, (960, 540)).astype(np.float32), (1080, 1920)).astype(np.int16); g = np.clip(g.astype(np.int16) + gr[..., None], 0, 255).astype(np.uint8); cv2.imwrite(f'{B}/{n}', g, [cv2.IMWRITE_JPEG_QUALITY, 93])
if __name__ == '__main__':
    cv2.setNumThreads(1); os.makedirs(B, exist_ok=True); ns = sorted(n for n in os.listdir(A) if n.endswith('.jpg') and 'tmp' not in n and (not SOLO or n.split('-')[0] in SOLO))
    with Pool(3) as p: p.map(una, ns, 8)
    print(len(ns), 'imágenes')
