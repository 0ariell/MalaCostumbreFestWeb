"""Orden, duración (en cuadros a 24 por segundo) y voces de cada toma. Lo usan las imágenes, el sonido y la edición.
`salta`: cuadros del principio de la toma que se descartan en la edición (los tiempos de las voces ya cuentan desde ahí)."""
FPS = 24
s = lambda x: int(round(x * FPS))
TOMAS = {
 'A1': dict(escena='despierta', salta=16, dura=70, voces=[('n1', 1.08)]),
 'A2': dict(escena='porque', dura=s(3.7), voces=[('c1', .35), ('n2', 1.65)]),
 'B1': dict(escena='vereda', dura=s(4.6), voces=[('c2', .5), ('m1', 2.5)]),
 'C1': dict(escena='ida', dura=s(8.0), voces=[('n3', .4), ('c3', 1.6), ('n4', 3.9), ('c4', 5.0)]),
 'D1': dict(escena='llegada', dura=75, voces=[]),
 'D2': dict(escena='baile', dura=105, voces=[]),
 'D3': dict(escena='audio', dura=135, voces=[('m2', .8), ('c5', 2.45), ('m3', 3.95)]),
 'D4': dict(escena='redormida', dura=90, voces=[('c6', .55)]),
 'D5': dict(escena='ronda', dura=75, voces=[]),
 'D6': dict(escena='palido', dura=120, voces=[]),
 'A3': dict(escena='quienes', dura=s(3.4), voces=[('c7', .5)]),
 'A4': dict(escena='gira', dura=s(3.6), voces=[]),
 'A5': dict(escena='monica', dura=s(3.8), voces=[('m4', 1.45)]),
 'A6': dict(escena='yvos', dura=s(1.9), voces=[('c8', .45)]),
 'A7': dict(escena='palabra', dura=s(3.0), voces=[('m5', .7)]),
 'A8': dict(escena='roberto', dura=s(4.0), voces=[('r1', .95)]),
}
CIERRE = s(5.6)
GOLPE = 15  # cuadros por golpe: 96 por minuto; las tomas de la fiesta miden golpes enteros
def voces_de(t): return TOMAS[t]['voces']
def inicio():
    x, d = 0, {}
    for k, v in TOMAS.items(): d[k] = x; x += v['dura']
    d['FIN'] = x; return d
if __name__ == '__main__':  # python guion.py <voces.json> <tiempos.json>: lo que necesita la edición
    import json, sys
    v = json.load(open(sys.argv[1])); i = inicio()
    json.dump(dict(fps=FPS, cierre=CIERRE, tomas=[dict(id=k, desde=i[k], salta=t.get('salta', 0), dura=t['dura'], voces=[dict(id=n, quien=v[n]['quien'], texto=v[n]['texto'], en=round(x * FPS), dura=round(v[n]['dura'] * FPS)) for n, x in t['voces']]) for k, t in TOMAS.items()], susurro=dict(texto=v['n5']['texto'], en=round(5.45 * GOLPE), dura=round(v['n5']['dura'] * FPS))), open(sys.argv[2], 'w'), ensure_ascii=False, indent='\t')
