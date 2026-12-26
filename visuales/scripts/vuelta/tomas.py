"""Las tomas de "No te des vuelta". Uso: python tomas.py <toma> <ancho> <alto> <muestras> <carpeta> [desde:hasta:paso | lista]
24 cuadros por segundo. Los tiempos de boca salen de voces.json (voces.py)."""
import sys, os, time, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)
from elenco import *
from guion import TOMAS, FPS, voces_de
TOMA, W, H, SPP, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
S = bpy.context.scene; COL = S.collection; sin, cos, pi = math.sin, math.cos, math.pi; T = TOMAS[TOMA]; DURA = T['dura']
VOZ = json.load(open(os.environ.get('VOCES', '/tmp/w/au/voces.json'))); AQUI = os.path.dirname(os.path.abspath(__file__)); LOGO = f'{AQUI}/../../public/brand/logo-alfa.png'
# ── cosas
def pon(o, m=None, suav=True):
    if m: o.data.materials.append(m)
    if suav: o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool))
    return o
def caja(l, s, m, bis=.02, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=l, rotation=rot); o = bpy.context.object; o.scale = s; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bis: b = o.modifiers.new('b', 'BEVEL'); b.width = bis; b.segments = 3
    return pon(o, m)
def esf(l, r, m, seg=24): bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, location=l); o = bpy.context.object; o.scale = r if hasattr(r, '__len__') else (r,) * 3; return pon(o, m)
def cil(a, b, r, m, r2=None):
    a, b = V(a), V(b); bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=r, radius2=r if r2 is None else r2, depth=(b - a).length, location=(a + b) / 2); o = bpy.context.object; o.rotation_euler = (b - a).to_track_quat('Z', 'Y').to_euler(); return pon(o, m)
def plano(l, sx, sy, m, rot=(0, 0, 0)): bpy.ops.mesh.primitive_plane_add(size=1, location=l, rotation=rot); o = bpy.context.object; o.scale = (sx, sy, 1); return pon(o, m, False)
def luz(l, m, e, c, t=.5, tipo='AREA'):
    d = bpy.data.lights.new('l', tipo); d.energy = e; d.color = hexa(c)[:3]
    if tipo == 'AREA': d.size = t
    else: d.shadow_soft_size = t
    o = bpy.data.objects.new('l', d); COL.objects.link(o); o.location = l; o.rotation_euler = (V(m) - V(l)).to_track_quat('-Z', 'Y').to_euler(); return o
def mundo(c, f): w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = hexa(c); b.inputs[1].default_value = f
def brilla(n, c, e):
    m = simple(n, c, .4, em=e)
    if n in ('bombita', 'farol', 'faroles', 'ventana', 'franja', 'faros'): m.cycles.emission_sampling = 'NONE'  # se ven, pero no hace falta calcular su luz
    return m
def degrade(nombre, paradas, e, eje=1):
    m = bpy.data.materials.new(nombre); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); g = t.nodes.new('ShaderNodeTexCoord'); x = t.nodes.new('ShaderNodeSeparateXYZ'); r = t.nodes.new('ShaderNodeValToRGB'); em = t.nodes.new('ShaderNodeEmission'); o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(g.outputs['Generated'], x.inputs[0]); t.links.new(x.outputs[eje], r.inputs[0]); t.links.new(r.outputs[0], em.inputs[0]); em.inputs[1].default_value = e; t.links.new(em.outputs[0], o.inputs[0]); cr = r.color_ramp
    while len(cr.elements) < len(paradas): cr.elements.new(.5)
    for q, (p, c) in zip(cr.elements, paradas): q.position = p; q.color = hexa(c)
    return m
CAM = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); COL.objects.link(CAM); S.camera = CAM
def camara(l, m, lente=50, foco=None, f=2.0, rol=0):
    CAM.location = l; q = (V(m) - V(l)).to_track_quat('-Z', 'Y'); CAM.rotation_euler = (q @ Quaternion((0, 0, 1), rol)).to_euler(); d = CAM.data; d.lens = lente; d.sensor_width = 24; d.sensor_fit = 'VERTICAL'; d.sensor_height = 36; d.dof.use_dof = True; d.dof.focus_distance = foco or (V(m) - V(l)).length; d.dof.aperture_fstop = f; d.clip_start = .02
# ── actuación
def ease(x): x = min(1, max(0, x)); return x * x * (3 - 2 * x)
def va(t, a, b, x, y): return x + (y - x) * ease((t - a) / (b - a))
def pasa(t, ps):  # curva por puntos (tiempo, valor)
    if t <= ps[0][0]: return ps[0][1]
    for (a, x), (b, y) in zip(ps, ps[1:]):
        if t <= b: return va(t, a, b, x, y)
    return ps[-1][1]
def vida(t, k, amp=1.): return amp * (sin(t * 1.1 + k * 2.3) * .5 + sin(t * 2.3 + k * 4.1) * .3 + sin(t * .47 + k) * .6)
BOCA = dict(A=dict(jawOpen=.62, mouthLowerDownLeft=.25, mouthLowerDownRight=.25), E=dict(jawOpen=.38, mouthStretchLeft=.35, mouthStretchRight=.35, mouthSmileLeft=.15, mouthSmileRight=.15), I=dict(jawOpen=.2, mouthSmileLeft=.35, mouthSmileRight=.35, mouthStretchLeft=.3, mouthStretchRight=.3),
    O=dict(jawOpen=.42, mouthFunnel=.55), U=dict(jawOpen=.2, mouthPucker=.65, mouthFunnel=.25), M=dict(jawOpen=.0, mouthRollLower=.35, mouthRollUpper=.3, mouthPressLeft=.2, mouthPressRight=.2), F=dict(jawOpen=.1, mouthRollLower=.5, mouthUpperUpLeft=.2, mouthUpperUpRight=.2), C=dict(jawOpen=.17, mouthStretchLeft=.12, mouthStretchRight=.12))
def hablar(quien, t, fuerza=1.):
    g = {}
    for n, en in voces_de(TOMA):
        v = VOZ[n]; x = t - en - T.get('salta', 0) / FPS
        if v['quien'] != quien or not -.12 < x < v['dura'] + .12: continue
        k = sum(v['env'][min(max(int(x * 24) + d, 0), len(v['env']) - 1)] for d in (0, 1, 2)) / 3; tot = 0
        for a, vi in v['boca']:
            w = math.exp(-((x - a - .035) / .055) ** 2); tot += w
            for q, y in BOCA[vi].items(): g[q] = g.get(q, 0) + w * y
        g = {q: y / max(tot, .35) * (.55 + .65 * k) * fuerza for q, y in g.items()}
    return g
def expresion(s, t, base, quien=None, parpadeos=(), mira=(0, 0), fuerza=1.):
    g = dict(base); h = hablar(quien or s.n, t, fuerza)
    for k, x in h.items(): g[k] = max(g.get(k, 0) * .5, 0) + x if k != 'jawOpen' else max(g.get(k, 0) * .6, x)
    for p in parpadeos:
        c = max(0, 1 - abs(t - p) / .11)
        for l in ('Left', 'Right'): g[f'eyeBlink{l}'] = max(g.get(f'eyeBlink{l}', 0), min(1, c * 1.5)); g[f'eyeWide{l}'] = g.get(f'eyeWide{l}', 0) * (1 - c)
    if mira[1] < 0:
        for l in ('Left', 'Right'): g[f'eyeBlink{l}'] = max(g.get(f'eyeBlink{l}', 0), min(.45, -mira[1] / 45))
    s.gestos(**g); s.mirar(*mira)
SONRISA = dict(mouthSmileLeft=.55, mouthSmileRight=.55, cheekSquintLeft=.35, cheekSquintRight=.35)
SUSTO = dict(eyeWideLeft=.75, eyeWideRight=.75, browInnerUp=.75, browOuterUpLeft=.5, browOuterUpRight=.5)
DURO = dict(eyeWideLeft=.25, eyeWideRight=.25, browInnerUp=.35, mouthStretchLeft=.3, mouthStretchRight=.3, mouthPressLeft=.35, mouthPressRight=.35)
def mezclar(a, b, k): return {q: a.get(q, 0) * (1 - k) + b.get(q, 0) * k for q in {*a, *b}}
def brazos_abajo(s): s.mano('l', (.27, .02, s.j('joint-pelvis').z + .02), (.4, 1, 0)); s.mano('r', (-.27, .02, s.j('joint-pelvis').z + .02), (-.4, 1, 0))
# ── utilería
def celular(pantalla='#cfe0ff', e=2.5):
    eje = bpy.data.objects.new('celu', None); COL.objects.link(eje); a = caja((0, 0, 0), (.074, .009, .152), simple('celu', '#17131f', .25, coat=.8), .004); b = plano((0, -.0052, 0), .067, .143, brilla('pantalla', pantalla, e), (pi / 2, 0, 0))
    c = caja((.018, .0055, .055), (.026, .004, .03), simple('camara', '#08060c', .1, coat=1), .003)
    for o in (a, b, c): o.parent = eje
    return eje
def abanico(color='#7b45e8', n=18):
    """Abanico plegable: el origen es el remache; se abre con abrir(k)."""
    eje = bpy.data.objects.new('abanico', None); COL.objects.link(eje); m1 = simple('aba1', color, .45, sheen=.3); m2 = simple('aba2', '#a77bff', .45, sheen=.3); m3 = simple('varilla', '#f0e8ff', .3, coat=.5); hojas = []
    for i in range(n):
        me = bpy.data.meshes.new('hoja'); R0, R1 = .10, .27; w = .5 * 2.75 / n; pl = .006 * (1 if i % 2 else -1)
        me.from_pydata([(-R0 * sin(w), -pl, R0 * cos(w)), (R0 * sin(w), pl, R0 * cos(w)), (R1 * sin(w), pl, R1 * cos(w)), (0, 0, R1 * 1.012), (-R1 * sin(w), -pl, R1 * cos(w))], [], [(0, 1, 2, 3, 4)]); o = bpy.data.objects.new('hoja', me); COL.objects.link(o); me.materials.append(m1 if i % 2 else m2)
        v = caja((0, .002, .10), (.007, .003, .22), m3, 0); v.parent = o; o.parent = eje; hojas.append(o)
    def abrir(k):
        for i, o in enumerate(hojas): o.rotation_euler = (0, (i / (n - 1) - .5) * 2.65 * k, 0); o.location.y = i * .0012
    abrir(1); return eje, abrir
def flamenco():
    r = simple('goma', '#ff6fae', .22, coat=.8); eje = bpy.data.objects.new('flamenco', None); COL.objects.link(eje); bpy.ops.mesh.primitive_torus_add(major_radius=.20, minor_radius=.075, major_segments=48, minor_segments=20); ps = [pon(bpy.context.object, r)]; pts = [(0, -.22, .02), (0, -.30, .10), (0, -.31, .20), (0, -.27, .28), (0, -.30, .33)]
    for a, b in zip(pts, pts[1:]):
        for k in range(5): p = V(a).lerp(V(b), k / 5); ps.append(esf(p, .042, r, 16))
    ps += [esf((0, -.315, .335), (.05, .055, .05), r), cil((0, -.36, .33), (0, -.41, .29), .022, simple('pico', '#1c1420', .3, coat=1), .006)]
    for x in (-.043, .043): ps.append(esf((x, -.335, .35), .010, simple('ojito', '#0a0508', .1, coat=1), 12))
    for o in ps: o.parent = eje
    return eje
# ── bus
def bus(dia):
    tela = simple('asiento', '#4a2f8f', .8, sheen=.6, bump=.4, esc=220); vivo = simple('vivo', '#c9b6ff', .5); plast = simple('plastico', '#4d4a5c', .5); techo = simple('techo', '#8d88a0', .7); metal = simple('cano', '#e9c65a', .25, metal=.9)
    for y in (.30, 1.22, 2.14, 3.06):
        for x in (-.31, .31, -1.35):
            b = caja((x, y + .02, .70), (.50, .13, .78), tela, .055); b.rotation_euler.x = -.06; a = caja((x, y + .0, 1.17), (.29, .11, .20), tela, .05); a.name = f'cabezal{x}{y}'; caja((x, y - .27, .29), (.50, .46, .14), tela, .05); caja((x, y - .055, 1.02), (.40, .012, .012), vivo, .004)
        if y > 1: cil((.0, y, .5), (.0, y, 1.0), .014, metal)
    for sx, x in ((1, .78), (-1, -1.85)):
        caja((x, 2, .42), (.06, 7, .84), plast, 0); caja((x, 2, 1.94), (.06, 7, .42), techo, 0)
        for y in (-1.1, .72, 2.5, 4.3): caja((x, y, 1.3), (.07, .09, 1.), plast, .02)
        cil((x - sx * .1, -1.5, 1.70), (x - sx * .1, 5, 1.70), .013, metal)
    caja((-.5, 2, 2.13), (2.8, 7, .05), techo, 0); caja((-.5, 5.2, 1), (2.8, .06, 2.4), plast, 0); led = brilla('led', '#9a6bff', 3.2 if dia else 9)
    for x in (.66, -1.72): caja((x, 2, 2.06), (.03, 7, .03), led, 0)
    caja((-.5, 1, -.03), (2.8, 12, .05), simple('goma', '#26213a', .5), 0); caja((-.5, -4.6, .55), (2.8, .5, 1.1), plast, .1); caja((-.5, -4.7, 2.0), (2.8, .1, .35), techo, 0)
    for x in (.80, -.5, -1.80): caja((x, -4.7, 1.4), (.08, .1, 1.3), plast, .02)
    caja((-.5, -1.6, 2.13), (2.8, 6.4, .05), techo, 0)
    if dia: ps = [(.0, '#ff8a4a'), (.30, '#ffb27a'), (.42, '#ffa7a0'), (.60, '#9d8fd8'), (1., '#3a5cc0')]
    else: ps = [(.0, '#0a0c1e'), (.35, '#1d1a45'), (.6, '#12143a'), (1., '#070a20')]
    m = degrade('cielo', ps, 1.9 if dia else .7); 
    for sx in (1, -1): plano((sx * 9 - .5, 3, 2.2), 26, 7, m, (pi / 2, 0, sx * -pi / 2))
    plano((-.5, 15, 2.2), 24, 7, m, (pi / 2, 0, 0)); plano((-.5, -14, 2.2), 24, 7, m, (pi / 2, 0, pi)); casa = simple('casas', '#1a1530' if dia else '#07060f', 1); r = np.random.default_rng(4); pasan = []; foco = brilla('faroles', '#ffc27a', 5 if dia else 26); verde = simple('arboles', '#1d1b34' if dia else '#080a14', 1)
    for sx in (1, -1):
        for i in range(26):
            y = i * 1.35 - 14; h = r.uniform(.7, 1.9); o = caja((sx * r.uniform(6, 7.4) - .5, y, h / 2), (1.4, 1.2, h), casa, 0); pasan.append((o, y, 35.1, 2.2))
            if i % 2: o = esf((sx * r.uniform(5, 6) - .5, y, r.uniform(1., 1.7)), (r.uniform(.4, .8),) * 3, verde, 10); pasan.append((o, y, 35.1, 2.6))
            if i % 3 == 0: o = esf((sx * 4.2 - .5, y, 2.15), .07, foco, 10); pasan.append((o, y, 35.1, 4.5))
    if dia:
        mundo('#8f8ccc', .55); luz((3.2, 1.6, 1.9), (0, .1, 1.1), 260, '#ffb066', .7); luz((-3.4, -.6, 1.9), (0, 0, 1.1), 42, '#8fb0ff', 1.4); luz((.5, -2.6, 1.7), (0, 0, 1.15), 40, '#ffdcc4', .9); luz((-1.0, 3.2, 1.9), (0, .9, 1.2), 34, '#ffa0b8', .5); luz((.0, -.3, 1.95), (0, .8, 1.2), 9, '#ffd8c0', 1.)
        q = None
    else:
        mundo('#4a48a0', .4); luz((-1.2, .5, 2.02), (0, 0, 1.0), 26, '#a07bff', .8); luz((.4, 1.6, 2.02), (0, .4, 1.0), 26, '#b48cff', .6); luz((-.6, -2.4, 1.6), (0, 0, 1.15), 42, '#ffd2b0', .8); luz((.0, -.3, 1.95), (0, .8, 1.2), 9, '#d8c0ff', 1.); q = luz((2.6, -.6, 1.9), (0, 0, 1.1), 60, '#ffb060', .5)
    def mover(t):
        for o, y, largo, v in pasan: o.location.y = (y + 14 + t * v) % largo - 14
        if q: q.data.energy = 12 + 95 * max(0, sin(t * 3.4)) ** 6; q.location.y = -1.6 + 2.5 * ((t * 3.4 / (2 * pi)) % 1)
    return mover
def sentado(s, x, y, giro=0, alto=-.46): s.rig.location = (x, y, alto); s.rig.rotation_euler.z = giro
# ── fiesta
def agua():
    m, t, b = nodos('agua'); I = b.inputs; I['Base Color'].default_value = hexa('#0fa6c9'); I['Roughness'].default_value = .06; I['Specular IOR Level'].default_value = .8; I['Emission Color'].default_value = hexa('#12c4e8'); c = t.nodes.new('ShaderNodeTexCoord'); v = t.nodes.new('ShaderNodeTexVoronoi'); v.voronoi_dimensions = '4D'; v.feature = 'SMOOTH_F1'; v.inputs['Scale'].default_value = 2.6; t.links.new(c.outputs['Object'], v.inputs['Vector'])
    t.links.new(cuenta(t, 'ADD', .25, cuenta(t, 'MULTIPLY', cuenta(t, 'POWER', v.outputs['Distance'], 3), 5.)), I['Emission Strength']); u = t.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = .5; u.inputs['Distance'].default_value = .1; t.links.new(v.outputs['Distance'], u.inputs['Height']); t.links.new(u.outputs[0], I['Normal']); return m, v
def haz(c, e):
    m = bpy.data.materials.new('haz'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); g = t.nodes.new('ShaderNodeTexCoord'); x = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(g.outputs['Generated'], x.inputs[0]); em = t.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = hexa(c); tr = t.nodes.new('ShaderNodeBsdfTransparent'); ad = t.nodes.new('ShaderNodeAddShader'); o = t.nodes.new('ShaderNodeOutputMaterial'); lw = t.nodes.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .35
    t.links.new(cuenta(t, 'MULTIPLY', cuenta(t, 'MULTIPLY', cuenta(t, 'POWER', cuenta(t, 'SUBTRACT', 1, x.outputs[2]), 1.6), cuenta(t, 'POWER', cuenta(t, 'SUBTRACT', 1, lw.outputs['Facing']), 2.)), e), em.inputs[1]); t.links.new(tr.outputs[0], ad.inputs[0]); t.links.new(em.outputs[0], ad.inputs[1]); t.links.new(ad.outputs[0], o.inputs[0]); return m
def pantalla(l, w, h):
    m = bpy.data.materials.new('led'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); im = t.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(LOGO); im.extension = 'CLIP'; g = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); ar = im.image.size[0] / im.image.size[1]; ky = 1.35; kx = ky * (w / h) / ar
    mp.inputs['Scale'].default_value = (kx, ky, 1); mp.inputs['Location'].default_value = (.5 - kx / 2, .5 - ky / 2, 0); t.links.new(g.outputs['UV'], mp.inputs[0]); t.links.new(mp.outputs[0], im.inputs[0]); em = t.nodes.new('ShaderNodeEmission'); t.links.new(mezcla(t, hexa('#3a12a0'), (1, .95, 1, 1), cuenta(t, 'MINIMUM', 1, cuenta(t, 'MAXIMUM', 0, cuenta(t, 'SUBTRACT', cuenta(t, 'MULTIPLY', im.outputs['Alpha'], 2.2), .9)))), em.inputs[0]); em.inputs[1].default_value = 2.2; o = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(em.outputs[0], o.inputs[0]); plano(l, w, h, m, (pi / 2, 0, 0)); return em
def quinta():
    deck = simple('piso', '#6b5a86', .35, coat=.3, bump=.3, esc=6); plano((0, 6, 0), 40, 40, deck); w, dist = agua(); plano((0, 5.2, .02), 7.5, 3.6, w); bor = simple('borde', '#d9d0ea', .4)
    for y in (3.35, 7.05): caja((0, y, .04), (7.9, .25, .1), bor, .03)
    for x in (-3.85, 3.85): caja((x, 5.2, .04), (.25, 3.9, .1), bor, .03)
    cerco = simple('ligustro', '#122b22', .9, bump=1, esc=9); caja((0, 13.4, 1.1), (30, .8, 2.4), cerco, .2); plano((0, 20, 7), 60, 16, degrade('noche', [(0, '#2a1650'), (.3, '#170f3a'), (1, '#05061a')], .8), (pi / 2, 0, 0))
    r = np.random.default_rng(8); hoja = simple('palma', '#1d5a44', .6)
    for x, y, h in ((-5.2, 10.5, 4.2), (5.0, 11, 4.8), (-3.4, 12.4, 3.6)):
        cil((x, y, 0), (x + .2, y, h), .11, simple('tronco', '#4a3a3a', .9), .07)
        for i in range(11):
            a = i / 11 * 2 * pi; o = esf((x + .2 + cos(a) * .8, y + sin(a) * .8, h + .05), (.95, .13, .03), hoja, 12); o.rotation_euler = (0, .45, a)
    esc = simple('cabina', '#120c1e', .4, coat=.4); caja((0, 9.4, .7), (3.0, .9, 1.4), esc, .04); led = pantalla((0, 10.1, 3.0), 5.4, 3.0); caja((0, 10.2, 3.0), (5.7, .12, 3.3), esc, .03)
    for x in (-3.2, 3.2):
        caja((x, 9.8, 1.3), (.9, .8, 2.6), esc, .04)
        for z in (.6, 1.35, 2.1): cil((x, 9.39, z), (x, 9.36, z), .30, simple('cono', '#2b2340', .5), .30)
    bul = brilla('bombita', '#ffc98a', 22); cab = simple('cable', '#0b0810', .8); y0 = 2.0
    for k, (ya, xa, xb) in enumerate(((1.6, -4.5, 4.5), (4.4, -5, 5), (7.6, -5, 5))):
        n = 17; pts = [(xa + (xb - xa) * i / (n - 1), ya + .25 * sin(i), 3.5 - .55 * (1 - (2 * ((i * 2 / (n - 1)) % 1.0001) - 1) ** 2)) for i in range(n)]
        for a, b in zip(pts, pts[1:]): cil(a, b, .006, cab)
        for p in pts: esf((p[0], p[1], p[2] - .05), .042, bul, 10)
    hs = []
    for x, c in ((-2.6, '#b06bff'), (-.9, '#ff4fa3'), (.9, '#46c8ff'), (2.6, '#b06bff')):
        o = cil((0, 0, 0), (0, 0, 9), .05, haz(c, 1.1), 1.0); o.data.transform(M4.Translation((0, 0, 4.5))); o.location = (x, 9.6, 4.6); hs.append(o)
    mundo('#2c2560', .35); L = [luz((-3.2, 3.6, 3.3), (0, .4, 1.2), 190, '#9a5bff', .8), luz((3.2, 3.8, 3.1), (0, .4, 1.2), 190, '#ff4f9a', .8), luz((0, 8.6, 4.4), (0, 3, .8), 420, '#5fb4ff', 1.2), luz((1.3, -3.0, 2.5), (0, .2, 1.35), 78, '#ffd2ae', .9), luz((-1.6, -2.4, 1.9), (0, .2, 1.3), 17, '#a9b4ff', 1.)]; base = [l.data.energy for l in L]
    r = np.random.default_rng(3); papel = [simple(f'papel{i}', c, .4) for i, c in enumerate(('#ff5fa8', '#8b5cf6', '#ffd35c', '#4fd0ff', '#ffffff'))]; conf = []
    for i in range(70): o = plano((0, 0, 0), .028, .018, papel[i % 5]); conf.append((o, r.uniform(-2.5, 2.5), r.uniform(.6, 7), r.random() * 3.6, r.uniform(.4, .8), r.random() * 6))
    def mover(t):
        b = t * GOLPES; g = math.exp(-(b % 1) * 4); w_ = dist.inputs.get('W'); w_.default_value = t * .8; led.inputs[1].default_value = 1.5 + 1.8 * g
        for l, e, k in zip(L, base, (.7, .7, .5, .1, 0)): l.data.energy = e * (1 - k * .5 + k * g)
        for i, o in enumerate(hs): o.rotation_euler = (-.35 + .3 * sin(b * .4 + i), .6 * sin(b * pi / 4 + i * 1.3), 0)
        for o, x, y, z, v, f in conf: o.location = (x + .2 * sin(t * 1.5 + f), y, 3.6 - (z + t * v) % 3.6); o.rotation_euler = (t * 4 + f, t * 3 + f, f)
    return mover
GOLPES = 1.6  # golpes por segundo de la música (96 por minuto)
def extra(i):
    """Gente de fondo: mismo cuerpo, menos detalle."""
    r = np.random.default_rng(100 + i); mujer = i % 2 == 0; f = cuerpo('female' if mujer else 'male', extra={'eyes/*eye-scale-incr': 1., 'nose/nose-scale-horiz-decr': .5, 'head/head-round': float(r.random()), 'mouth/mouth-scale-horiz-incr': .5}); tono = ('#d9a07c', '#b97a55', '#e0ad8c', '#8d5a3e', '#c98f69')[i % 5]
    s = Persona(f'extra{i}', f, mat_piel(tono, '#c8604a', '#b04a50'), ('#3a2010', '#2f4a5a', '#3f5a2a')[i % 3], cabeza=1.26, cuello=.88, lupa=.5, subdiv=1, pest=.8 if mujer else .4); s.cejas('#1f130d', n=60, grosor=1.2); ho = s.j('joint-l-shoulder').z; hx = s.j('joint-l-shoulder').x; pel = s.j('joint-pelvis').z; ny = s.j('joint-neck')
    c = ('#ff5fa8', '#28b7c9', '#ffd35c', '#f4efff', '#ff7a3c', '#8b5cf6', '#39c98a')[i % 7]
    if mujer: s.ropa('top', lambda p: np.minimum(np.minimum(ho - .06 + .5 * np.maximum(0, np.abs(p[:, 0]) - .06) - p[:, 2], hx * .85 - np.abs(p[:, 0])), p[:, 2] - pel - .12), mat_tela(c, .5), aire=.006, suavizar=6)
    else: s.ropa('remera', lambda p: np.minimum(np.minimum(hx + .13 - np.abs(p[:, 0]), np.linalg.norm((p - np.array([0, ny.y - .02, ny.z - .03])) * [1, .9, .7], axis=1) - .098), p[:, 2] - pel + .03), mat_tela(c, .8), aire=.012, suavizar=5)
    s.pantalon(mat_tela('#33285e', .8), .07, .30, .013)
    ze = s.ojo['l'][2]; fr = s.nariz[1]; R = s.r_ojo; pc = ('#1a100c', '#5a3218', '#c89a55', '#2a1710', '#120c0c')[int(r.integers(5))]
    zona = lambda p: np.where(p[:, 1] < fr + .06, p[:, 2] > ze + R * 3.0, np.where(p[:, 1] > fr + .115, p[:, 2] > ze - .06, p[:, 2] > ze + R * 1.2))
    if mujer: s.pelo('p', zona, lambda p: np.full(len(p), .34), lambda p, n: n * .4 + np.stack([np.sign(p[:, 0]) * .8, .7 + 0 * p[:, 0], 0 * p[:, 0]], 1), mat_pelo(pc), guias=160, hebras=5000, pasos=14, capa=.018, onda=.012, largo_onda=.15, radio=.0005, gravedad=.75, rigidez=.55, cara=s.despeja(.055, .135, 0.), azar=20 + i)
    else: s.pelo('p', zona, lambda p: np.full(len(p), .035), lambda p, n: n + [0, -.2, .2], mat_pelo(pc), guias=160, hebras=5000, pasos=6, capa=.004, radio=.0005, gravedad=.1, azar=20 + i)
    return s
def baila(s, t, k, x, y, giro=0., energia=1., brazos='arriba'):
    b = t * GOLPES + k * .13; v = sin(pi * b); w = abs(sin(pi * b)); s.limpiar(); s.rig.location = (x + .035 * v * energia, y, -.035 * w * energia); s.rig.rotation_euler.z = giro + .12 * v * energia; s.rotar('pelvis', y=5 * v * energia, z=4 * v); s.rotar('spine_01', y=-7 * v * energia); s.rotar('spine_03', x=5 * w, z=-6 * v * energia); s.rotar('head', x=4 * w - 3, y=5 * v, z=5 * v)
    ho = s.j('joint-l-shoulder').z
    if brazos == 'arriba':
        for l, sg in (('l', 1), ('r', -1)): u = sin(pi * b + (0 if l == 'l' else .8) + k); s.mano(l, (sg * (.30 + .06 * u), -.16, ho + .36 + .09 * u), (sg * 1, .1, -.4), dedos=(sg * .1, -.15, 1), palma=(0, -1, 0), cierre=.15 + .2 * (k % 3))
    elif brazos == 'medio':
        for l, sg in (('l', 1), ('r', -1)): u = sin(pi * b + (0 if l == 'l' else pi)); s.mano(l, (sg * .24, -.30 - .05 * u, ho - .16 + .09 * u), (sg * 1, .3, -.8), dedos=(-sg * .5, -.7, .5), palma=(0, -.2, -1), cierre=.45)
    s.cerrar_pelo((-.10 * cos(pi * b) * energia, .02 * w))
def listo(persona, bal=(0, 0)): persona.cerrar_pelo(bal)
from escenas import ESCENAS
cuadro = ESCENAS[T['escena']](globals())
R = S.render; R.engine = 'CYCLES'; c = S.cycles; c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = .05; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_prefilter = 'FAST'; c.max_bounces = 2; c.diffuse_bounces = 1; c.glossy_bounces = 1; c.transmission_bounces = 1; c.transparent_max_bounces = 10; c.sample_clamp_indirect = 3; c.caustics_reflective = c.caustics_refractive = False; c.use_light_tree = False
S.cycles_curves.shape = 'RIBBONS'; R.use_persistent_data = True; R.resolution_x = W; R.resolution_y = H; R.fps = FPS; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = T.get('expo', 0); R.image_settings.file_format = 'JPEG'; R.image_settings.quality = 96; R.use_motion_blur = False; c.seed = 0
q = sys.argv[6] if len(sys.argv) > 6 else f"{T.get('salta', 0)}:{T.get('salta', 0) + DURA}:1"; fs = list(range(*map(int, q.split(':')))) if ':' in q else [int(x) for x in q.split(',') if x]; os.makedirs(OUT, exist_ok=True); print('LISTA', TOMA, round(time.process_time()), flush=True)
for f in fs:
    p = f'{OUT}/{TOMA}-{f:04d}.jpg'
    if os.path.exists(p): continue
    t0 = time.time(); cuadro(f / FPS); R.filepath = p + '.tmp.jpg'; bpy.ops.render.render(write_still=True); os.replace(p + '.tmp.jpg', p); print('CUADRO', TOMA, f, round(time.time() - t0, 1), flush=True)
