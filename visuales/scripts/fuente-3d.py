#!/usr/bin/env python3
"""Convierte Archivo (variable) a typeface.json para el texto extruido 3D de Three.js.

Uso: python3 scripts/fuente-3d.py   (necesita: pip install fonttools brotli)
Genera public/fonts/archivo-3d-flyer.json (ancho 62 %, peso 800: la "voz de flyer")
y public/fonts/archivo-3d-ancha.json (ancho 125 %, peso 900: para golpes panorámicos).
"""
import json, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.basePen import BasePen
from fontTools.pens.recordingPen import DecomposingRecordingPen, RecordingPen
from fontTools.pens.reverseContourPen import ReverseContourPen

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(RAIZ, 'public', 'fonts', 'archivo-es.woff2')
CHARS = "ABCDEFGHIJKLMNÑOPQRSTUVWXYZÁÉÍÓÚÜabcdefghijklmnñopqrstuvwxyzáéíóúü0123456789¿?¡!.,'’-:&/ "

class TypefacePen(BasePen):
    def __init__(self, gs):
        super().__init__(gs); self.o = []
    def f(self, *v): return ' '.join(str(round(x)) for x in v)
    def _moveTo(self, p): self.o.append('m ' + self.f(*p))
    def _lineTo(self, p): self.o.append('l ' + self.f(*p))
    def _qCurveToOne(self, c, p): self.o.append('q ' + self.f(p[0], p[1], c[0], c[1]))
    def _curveToOne(self, c1, c2, p): self.o.append('b ' + self.f(p[0], p[1], c1[0], c1[1], c2[0], c2[1]))
    def _closePath(self): pass

def _contornos(gs, glyph):
    rec = DecomposingRecordingPen(gs); glyph.draw(rec)
    cs, cur = [], []
    for op, args in rec.value:
        cur.append((op, args))
        if op in ('closePath', 'endPath'): cs.append(cur); cur = []
    return cs

def _poli(c):
    pts = []
    for op, args in c:
        pts += [a for a in args]
    return pts

def _area(pts):
    return 0.5 * sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))

def _dentro(p, poly):
    x, y = p; r = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % len(poly)]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1: r = not r
    return r

def dibujar(gs, glyph, pen):
    """Dibuja normalizando el sentido de los contornos: los de afuera en un sentido, los agujeros en el otro
    (los glifos compuestos —Á, É, Ú, Ñ— traen el acento al revés y Three.js lo tomaba como agujero)."""
    cs = _contornos(gs, glyph)
    polis = [_poli(c) for c in cs]
    for i, c in enumerate(cs):
        prof = sum(1 for j in range(len(cs)) if j != i and polis[j] and _dentro(polis[i][0], polis[j]))
        afuera = prof % 2 == 0
        horario = _area(polis[i]) < 0
        rp = RecordingPen(); rp.value = c
        if afuera == horario: rp.replay(pen)       # TrueType: afuera = horario
        else: rp.replay(ReverseContourPen(pen))

def generar(wdth, wght, nombre):
    font = TTFont(SRC)
    inst = instantiateVariableFont(font, {'wdth': wdth, 'wght': wght}, inplace=False)
    gs = inst.getGlyphSet(); cmap = inst.getBestCmap(); hmtx = inst['hmtx']
    glyphs = {}
    for ch in CHARS:
        gn = cmap.get(ord(ch))
        if not gn: continue
        pen = TypefacePen(gs); dibujar(gs, gs[gn], pen)
        bb = None
        ha = max(hmtx[gn][0], 280) if ch == ' ' else hmtx[gn][0]
        glyphs[ch] = {'ha': ha, 'x_min': 0, 'x_max': ha, 'o': ' '.join(pen.o)}
    head = inst['head']; hhea = inst['hhea']
    data = {'glyphs': glyphs, 'familyName': f'Archivo {wdth}/{wght}', 'ascender': hhea.ascent, 'descender': hhea.descent,
            'underlinePosition': -100, 'underlineThickness': 50,
            'boundingBox': {'xMin': head.xMin, 'yMin': head.yMin, 'xMax': head.xMax, 'yMax': head.yMax},
            'resolution': head.unitsPerEm, 'original_font_information': {'format': 0, 'fontFamily': 'Archivo (SIL OFL)'},
            'cssFontWeight': 'bold', 'cssFontStyle': 'normal'}
    out = os.path.join(RAIZ, 'public', 'fonts', nombre)
    json.dump(data, open(out, 'w'), separators=(',', ':'))
    print(out, len(glyphs), 'glifos', os.path.getsize(out) // 1024, 'KB')

generar(62, 800, 'archivo-3d-flyer.json')
generar(125, 900, 'archivo-3d-ancha.json')
