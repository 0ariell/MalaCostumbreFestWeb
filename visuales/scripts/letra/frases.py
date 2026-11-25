#!/usr/bin/env python3
"""Saca de timeline/letra.json (local) SOLO las frases cortas que van en pantalla → timeline/frases.json (va al repo).

Así el video nunca muestra la letra entera (tema con derechos): solo ganchos cortos, como cualquier visual de show.
Para sumar/quitar frases, editá FRASES y volvé a correr.
"""
import json, os, re, unicodedata
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
d = json.load(open(os.path.join(RAIZ, 'timeline', 'letra.json'), encoding='utf-8'))
W = d['palabras']

# id → (texto a buscar en la letra alineada, texto en pantalla)
FRASES = {
    'malas_costumbres': ('malas costumbres', 'MALAS COSTUMBRES'),
    'no_se_pierden': ('no se pierden', 'NO SE PIERDEN'),
    'se_respetan': ('se respetan', 'SE RESPETAN'),
    'super_oscuro': ('súper oscuro', 'SÚPER OSCURO'),
    'no_se_ve': ('no se ve', 'NO SE VE'),
    'pegaito': ('pegaito a la pared', 'PEGADITO A LA PARED'),
    'la_pared': ('les guste la pared', 'LA PARED'),
    'en_lo_oscuro': ('en lo oscuro', 'EN LO OSCURO'),
    'te_subo': ('si te caes yo te subo', 'SI TE CAÉS YO TE SUBO'),
    'bellaqueo': ('el bellaqueo', 'BELLAQUEO'),
    'escondido': ('me gusta escondido', 'ESCONDIDO'),
    'asi_se_hace': ('así es que se hace', 'ASÍ ES QUE SE HACE'),
}
def n(s):
    s = unicodedata.normalize('NFKD', s.lower()); s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z' ]", '', s).strip()
toks = [n(w['palabra']) for w in W]
out = {}
for fid, (buscar, pantalla) in FRASES.items():
    q = [n(x) for x in buscar.split()]
    occ = []
    for i in range(len(toks) - len(q) + 1):
        if toks[i:i + len(q)] == q and W[i]['linea'] == W[i + len(q) - 1]['linea']:
            ws = W[i:i + len(q)]
            confs = [w['confianza'] for w in ws]
            conf = 'baja' if 'baja' in confs else ('media' if 'media' in confs else 'alta')
            occ.append({'inicio': ws[0]['inicio'], 'fin': ws[-1]['fin'], 'confianza': conf,
                        'palabras': [{'inicio': w['inicio'], 'fin': w['fin']} for w in ws]})
    out[fid] = {'pantalla': pantalla, 'veces': occ}
json.dump({'nota': 'Frases cortas para pantalla, con tiempos de la letra alineada (scripts/letra/alinear.py). '
                   'Confianza: alta = alineador y Whisper coinciden. Corregibles a mano.', 'frases': out},
          open(os.path.join(RAIZ, 'timeline', 'frases.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for k, v in out.items(): print(k, len(v['veces']), [(round(o['inicio'], 2), o['confianza'][0]) for o in v['veces']])
