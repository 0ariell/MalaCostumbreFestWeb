"""Personajes de "No te des vuelta": cuerpo de MakeHuman/MPFB (CC0, viene en el paquete `anny` de PyPI) estilizado,
gestos de cara (52 unidades), ojos, pestañas, cejas, ropa derivada del cuerpo y pelo de hebras peinado por simulación.
Todo queda atado al mismo cuerpo: cualquier malla nueva es una combinación de vértices del cuerpo base."""
import bpy, os, json, gzip, math, functools
import numpy as np
from mathutils import Vector as V, Matrix as M4, Euler, Quaternion
from mathutils.bvhtree import BVHTree
ANNY = os.environ.get('ANNY', '/tmp/a/an/anny/data'); D = f'{ANNY}/mpfb2'
AZAR = np.random.default_rng(16)

def aBl(a):  # MakeHuman (dm, Y arriba, mira a +Z) -> Blender (m, Z arriba, mira a -Y)
    a = np.asarray(a, float); return np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1) * .1
@functools.lru_cache(None)
def base():
    v, vt, caras, uvs = [], [], [], []
    for l in open(f'{D}/3dobjs/base.obj'):
        if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('f '):
            p = [q.split('/') for q in l.split()[1:]]; caras.append([int(q[0]) - 1 for q in p]); uvs.append([int(q[1]) - 1 for q in p])
    return np.array(v), np.array(vt), caras, uvs
@functools.lru_cache(None)
def grupos():
    g = json.load(open(f'{D}/mesh_metadata/basemesh_vertex_groups.json'))
    return {k: np.concatenate([np.arange(a, b + 1) for a, b in r]) for k, r in g.items()}
@functools.lru_cache(None)
def delta(ruta):
    d = np.zeros((len(base()[0]), 3)); f = f'{ruta}.gz' if os.path.exists(f'{ruta}.gz') else ruta
    for l in (gzip.open(f, 'rt') if f.endswith('gz') else open(f)):
        if l.strip() and l[0] != '#': a = l.split(); d[int(a[0])] = [float(x) for x in a[1:4]]
    return d
GESTOS = sorted(f[:-7] for f in os.listdir(f'{ANNY}/faceunits01/targets/faceunits'))
def suave(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def hexa(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return tuple(x / 12.92 if x < .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)

# ── materiales
def reposo(t):
    a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'rep'; return a.outputs['Vector']
def nodos(nombre):
    m = bpy.data.materials.new(nombre); m.use_nodes = True; return m, m.node_tree, m.node_tree.nodes['Principled BSDF']
def simple(nombre, color, r=.5, metal=0, coat=0, trans=0, em=0, sheen=0, bump=0, esc=300):
    m, t, b = nodos(nombre); I = b.inputs
    I['Base Color'].default_value = hexa(color); I['Roughness'].default_value = r; I['Metallic'].default_value = metal
    I['Coat Weight'].default_value = coat; I['Transmission Weight'].default_value = trans; I['Sheen Weight'].default_value = sheen
    if em: I['Emission Color'].default_value = hexa(color); I['Emission Strength'].default_value = em
    if bump: relieve(t, b, bump, esc)
    return m
def relieve(t, b, fuerza, esc, tipo='ShaderNodeTexNoise', prof=.004, rep=False):
    n = t.nodes.new(tipo); n.inputs['Scale'].default_value = esc; t.links.new(reposo(t) if rep else t.nodes.new('ShaderNodeTexCoord').outputs['Object'], n.inputs['Vector'])
    u = t.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = fuerza; u.inputs['Distance'].default_value = prof
    t.links.new(n.outputs[0], u.inputs['Height']); t.links.new(u.outputs[0], b.inputs['Normal']); return n
def imagen(t, ruta):
    n = t.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(ruta, check_existing=True); n.image.colorspace_settings.name = 'Non-Color'; return n
def mezcla(t, a, b, fac):  # a, b: color o salida; fac: salida o número
    n = t.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'
    for x, i in ((a, 6), (b, 7)):
        if isinstance(x, tuple): n.inputs[i].default_value = x
        else: t.links.new(x, n.inputs[i])
    if isinstance(fac, (int, float)): n.inputs[0].default_value = fac
    else: t.links.new(fac, n.inputs[0])
    return n.outputs[2]
def cuenta(t, op, a, b=0., c=None):
    n = t.nodes.new('ShaderNodeMath'); n.operation = op
    for i, x in enumerate((a, b) + (() if c is None else (c,))):
        if isinstance(x, (int, float)): n.inputs[i].default_value = x
        else: t.links.new(x, n.inputs[i])
    return n.outputs[0]
def atributo(t, n): a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = n; return a.outputs['Fac']
def mat_piel(tono, rubor, labio, brillo=0.):
    m, t, b = nodos('piel'); I = b.inputs
    r = t.nodes.new('ShaderNodeTexNoise'); r.inputs['Scale'].default_value = 26; t.links.new(reposo(t), r.inputs['Vector'])
    c = hexa(tono); osc = tuple(x * .86 for x in c[:3]) + (1,)
    col = mezcla(t, c, osc, r.outputs[0]); col = mezcla(t, col, hexa(rubor), atributo(t, 'rubor'))
    lab = imagen(t, f'{D}/textures/mpfb_lips.jpg'); col = mezcla(t, col, hexa(labio), cuenta(t, 'MULTIPLY', lab.outputs[0], .85))
    col = mezcla(t, col, hexa('#4a1218'), atributo(t, 'boca')); t.links.new(col, I['Base Color'])
    I['Roughness'].default_value = .46; I['Subsurface Weight'].default_value = .22; I['Subsurface Radius'].default_value = (1, .35, .2); I['Subsurface Scale'].default_value = .012
    I['Specular IOR Level'].default_value = .45; I['Coat Weight'].default_value = .06; I['Coat Roughness'].default_value = .35
    relieve(t, b, .10, 900, prof=.0008, rep=True)
    if brillo:  # brillos de fiesta: escamas chiquitas en pómulos y párpados
        vo = t.nodes.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 420; t.links.new(reposo(t), vo.inputs['Vector'])
        se = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(vo.outputs['Color'], se.inputs[0])
        k = cuenta(t, 'MULTIPLY', cuenta(t, 'GREATER_THAN', se.outputs[0], cuenta(t, 'SUBTRACT', 1, cuenta(t, 'MULTIPLY', atributo(t, 'brillos'), .20 * brillo))), cuenta(t, 'LESS_THAN', vo.outputs['Distance'], .42))
        t.links.new(k, I['Metallic']); t.links.new(cuenta(t, 'SUBTRACT', .46, cuenta(t, 'MULTIPLY', k, .3)), I['Roughness'])
        t.links.new(mezcla(t, col, hexa('#e9dcff'), k), I['Base Color']); I['Emission Color'].default_value = hexa('#cbb4ff'); t.links.new(cuenta(t, 'MULTIPLY', k, .5), I['Emission Strength'])
    return m
def mat_ojo(iris):
    m, t, b = nodos('ojo'); I = b.inputs; co = t.nodes.new('ShaderNodeTexCoord'); s = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(co.outputs['Object'], s.inputs[0])
    x, y, z = s.outputs; r = cuenta(t, 'SQRT', cuenta(t, 'ADD', cuenta(t, 'MULTIPLY', x, x), cuenta(t, 'MULTIPLY', z, z)))  # esfera de radio 1 que mira a -Y
    ang = cuenta(t, 'ARCTAN2', x, z); no = t.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 1.; no.noise_dimensions = '2D'
    cv = t.nodes.new('ShaderNodeCombineXYZ'); t.links.new(cuenta(t, 'MULTIPLY', ang, 9), cv.inputs[0]); t.links.new(cuenta(t, 'MULTIPLY', r, 5), cv.inputs[1]); t.links.new(cv.outputs[0], no.inputs['Vector'])
    c = hexa(iris); claro = tuple(min(1, k * 2.6 + .02) for k in c[:3]) + (1,)
    def paso(a, bb): return cuenta(t, 'SMOOTH_MIN', 1, cuenta(t, 'MAXIMUM', 0, cuenta(t, 'DIVIDE', cuenta(t, 'SUBTRACT', r, a), bb - a)), .0)
    luz = cuenta(t, 'MULTIPLY', cuenta(t, 'MAXIMUM', 0, cuenta(t, 'SUBTRACT', .75, cuenta(t, 'MULTIPLY', z, 1.6))), no.outputs[0])
    ir = mezcla(t, c, claro, luz); ir = mezcla(t, ir, tuple(k * .12 for k in c[:3]) + (1,), paso(.40, .50)); ir = mezcla(t, hexa('#030203'), ir, paso(.20, .225))
    esc = mezcla(t, hexa('#f3eeee'), hexa('#d9a9a2'), paso(.72, 1.05)); t.links.new(mezcla(t, ir, esc, cuenta(t, 'GREATER_THAN', r, .5) if 0 else paso(.485, .52)), I['Base Color'])
    I['Roughness'].default_value = .25; I['Coat Weight'].default_value = 1; I['Coat Roughness'].default_value = .02; I['Specular IOR Level'].default_value = .3; return m
def mat_pelo(color, r=.32, var=.25):
    """Pelo barato de calcular: difuso, brillo a lo largo de la hebra y algo de luz que pasa a contraluz."""
    m = bpy.data.materials.new('pelo'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); info = t.nodes.new('ShaderNodeHairInfo'); c = hexa(color)
    col = mezcla(t, tuple(k * (1 - var) for k in c[:3]) + (1,), tuple(min(1, k * (1 + 1.4 * var)) for k in c[:3]) + (1,), info.outputs['Random'])
    raiz = cuenta(t, 'MINIMUM', 1, cuenta(t, 'ADD', .45, cuenta(t, 'MULTIPLY', info.outputs['Intercept'], 1.6))); col = mezcla(t, tuple(k * .35 for k in c[:3]) + (1,), col, raiz)
    d = t.nodes.new('ShaderNodeBsdfDiffuse'); t.links.new(col, d.inputs[0]); capas = [d.outputs[0]]
    for comp, k, ru, ganancia in (('Reflection', .10, r, 5.), ('Transmission', .22, .5, 2.2)):
        h = t.nodes.new('ShaderNodeBsdfHair'); h.component = comp; h.inputs['RoughnessU'].default_value = ru; h.inputs['RoughnessV'].default_value = .6; h.inputs['Offset'].default_value = math.radians(-4 if comp == 'Reflection' else 3)
        g = t.nodes.new('ShaderNodeVectorMath'); g.operation = 'SCALE'; g.inputs['Scale'].default_value = ganancia; t.links.new(col, g.inputs[0])
        t.links.new(mezcla(t, g.outputs[0], (.9, .85, .8, 1), .25) if comp == 'Reflection' else g.outputs[0], h.inputs['Color'])
        x = t.nodes.new('ShaderNodeMixShader'); x.inputs[0].default_value = k; t.links.new(capas[-1], x.inputs[1]); t.links.new(h.outputs[0], x.inputs[2]); capas.append(x.outputs[0])
    o = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(capas[-1], o.inputs[0]); return m
def mat_tela(color, r=.75, sheen=.4, estampa=None, trama=.25, esc=1400, metal=0):
    """Tela con el borde recortado por el atributo `corte` (positivo = hay tela) y costura cerca del borde."""
    m, t, b = nodos('tela'); I = b.inputs; I['Roughness'].default_value = r; I['Sheen Weight'].default_value = sheen; I['Metallic'].default_value = metal
    col = hexa(color)
    if estampa:
        x = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(reposo(t), x.inputs[0])
        if estampa[2] == 'rayas': w = cuenta(t, 'FRACT', cuenta(t, 'MULTIPLY', x.outputs[0], estampa[1])); f = cuenta(t, 'LESS_THAN', w, .3)
        else:  # flores: círculos con pétalos en una grilla corrida
            fila = cuenta(t, 'FLOOR', cuenta(t, 'MULTIPLY', x.outputs[2], estampa[1])); u = cuenta(t, 'SUBTRACT', cuenta(t, 'FRACT', cuenta(t, 'ADD', cuenta(t, 'MULTIPLY', x.outputs[0], estampa[1]), cuenta(t, 'MULTIPLY', fila, .5))), .5); w = cuenta(t, 'SUBTRACT', cuenta(t, 'FRACT', cuenta(t, 'MULTIPLY', x.outputs[2], estampa[1])), .5)
            r_ = cuenta(t, 'SQRT', cuenta(t, 'ADD', cuenta(t, 'MULTIPLY', u, u), cuenta(t, 'MULTIPLY', w, w))); an = cuenta(t, 'COSINE', cuenta(t, 'MULTIPLY', cuenta(t, 'ADD', cuenta(t, 'ARCTAN2', w, u), fila), 5)); f = cuenta(t, 'LESS_THAN', r_, cuenta(t, 'ADD', .24, cuenta(t, 'MULTIPLY', an, .10))); f = cuenta(t, 'MULTIPLY', f, cuenta(t, 'GREATER_THAN', r_, .06))
        col = mezcla(t, col, hexa(estampa[0]), f)
    k = atributo(t, 'corte'); borde = cuenta(t, 'LESS_THAN', cuenta(t, 'ABSOLUTE', cuenta(t, 'SUBTRACT', k, .011)), .0009)
    osc = t.nodes.new('ShaderNodeHueSaturation'); osc.inputs['Value'].default_value = .6
    if isinstance(col, tuple): osc.inputs['Color'].default_value = col
    else: t.links.new(col, osc.inputs['Color'])
    t.links.new(mezcla(t, col, osc.outputs[0], borde), I['Base Color']); relieve(t, b, trama, esc, prof=.001, rep=True)
    arr = t.nodes.new('ShaderNodeTexNoise'); arr.inputs['Scale'].default_value = 11; arr.inputs['Distortion'].default_value = 1.4; t.links.new(reposo(t), arr.inputs['Vector'])
    bu = t.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = .55; bu.inputs['Distance'].default_value = .02; t.links.new(arr.outputs[0], bu.inputs['Height'])
    otro = b.inputs['Normal'].links[0].from_node; t.links.new(bu.outputs[0], otro.inputs['Normal'])
    tr = t.nodes.new('ShaderNodeBsdfTransparent'); mx = t.nodes.new('ShaderNodeMixShader'); t.links.new(cuenta(t, 'GREATER_THAN', k, 0), mx.inputs[0]); t.links.new(tr.outputs[0], mx.inputs[1]); t.links.new(b.outputs[0], mx.inputs[2])
    t.links.new(mx.outputs[0], next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0]); return m

class Persona:
    def __init__(s, nombre, forma, piel, iris, cabeza=1.2, ojos=1.0, cuello=.9, lupa=.3, subdiv=2, pest=1.):
        s.n = nombre; s.hijos = []; s.subdiv = subdiv; G = grupos(); v0, vt, caras, uvs = base(); v = v0.copy()
        for k, w in forma.items():
            for lado in (('l-', 'r-') if '/*' in k else ('',)): v += w * delta(f"{D}/targets/{k.replace('*', lado)}.target")
        # cabeza más grande y cuello más fino, como en el cine animado
        cen = lambda g: v[G[g]].mean(0); nuca = cen('joint-neck').copy(); alt = cen('joint-head-2')[1] - nuca[1]
        def warp(p, dif=False):
            y = p if not dif else p
            return y
        k = suave(v[:, 1], nuca[1] - .02 * alt, nuca[1] + .42 * alt)[:, None]
        cab = np.zeros(len(v), bool); cab[:] = np.abs(v[:, 0]) < 1.3
        kk = k * cab[:, None]; pivote = nuca + [0, .1 * alt, .1]
        fina = (suave(v[:, 1], nuca[1] - .35 * alt, nuca[1]) * (1 - suave(v[:, 1], nuca[1] + .1 * alt, nuca[1] + .4 * alt)) * (np.abs(v[:, 0]) < .8))[:, None]
        v = v + (v - pivote) * kk * (cabeza - 1); v[:, [0, 2]] += (v[:, [0, 2]] - nuca[[0, 2]]) * fina * (cuello - 1)
        s.esc = 1 + kk * (cabeza - 1)
        s.lupa = np.zeros((len(v), 1))  # ojos grandes: una lupa suave alrededor de cada ojo, que también agranda sus gestos
        for l in 'lr':
            c = cen(f'helper-{l}-eye'); R = np.ptp(v[G[f'helper-{l}-eye'], 1]) / 2; d = np.linalg.norm((v - c) * [1, 1, .6], axis=1); f = (lupa * np.exp(-(d / (R * 2.3)) ** 2.2))[:, None]; f[G[f'helper-{l}-eye']] = lupa
            v = v + (v - c) * f; s.lupa = np.maximum(s.lupa, f)
        s.esc = s.esc * (1 + s.lupa)
        # suelo en z = 0
        v[:, 1] -= v[G['body'], 1].min(); s.v = aBl(v); s.G = G; s.vt = vt
        s.gesto = {g: aBl(delta(f'{ANNY}/faceunits01/targets/faceunits/{g}.target') * s.esc) for g in GESTOS}
        s.normales(); s.esqueleto(); W = json.load(open(f'{D}/rigs/standard/weights.game_engine.json'))['weights']
        s.huesos = list(W); s.P = np.zeros((len(v), len(W)))
        for j, h in enumerate(s.huesos):
            if W[h]: a = np.array(W[h]); s.P[a[:, 0].astype(int), j] = a[:, 1]
        s.mat = piel; nb = 13380; ide = [i for i, c in enumerate(caras) if max(c) < nb]; s.caras_cuerpo = [caras[i] for i in ide]
        s.cuerpo = s.malla('cuerpo', None, s.caras_cuerpo, piel, uv=[uvs[i] for i in ide], idx=np.arange(nb), subdiv=subdiv)
        s.pintar(); s.ojos_(iris, ojos); s.pestanas(largo=pest); s.dientes(); s.arbol()
    def normales(s):
        _, _, caras, _ = base(); n = np.zeros_like(s.v); q = np.array([c if len(c) == 4 else c + [c[-1]] for c in caras])
        f = np.cross(s.v[q[:, 2]] - s.v[q[:, 0]], s.v[q[:, 3]] - s.v[q[:, 1]])
        for i in range(4): np.add.at(n, q[:, i], f)
        s.nv = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    def j(s, g): return V(s.v[s.G[g]].mean(0))
    def esqueleto(s):
        rig = json.load(open(f'{D}/rigs/standard/rig.game_engine.json')); rig = rig.get('bones', rig)
        ar = bpy.data.armatures.new(s.n); s.rig = bpy.data.objects.new(s.n, ar); bpy.context.scene.collection.objects.link(s.rig)
        bpy.context.view_layer.objects.active = s.rig; s.rig.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
        def punto(e):
            k = e.get('strategy')
            if k == 'CUBE' or 'cube_name' in e: return s.j(e['cube_name'])
            if 'vertex_index' in e: return V(s.v[e['vertex_index']])
            if 'vertex_indices' in e: return V(s.v[e['vertex_indices']].mean(0))
            return V(e['default_position'])
        for h, b in rig.items():
            e = ar.edit_bones.new(h); e.head = punto(b['head']); e.tail = punto(b['tail'])
            if (e.tail - e.head).length < 1e-4: e.tail = e.head + V((0, 0, .05))
            e.roll = b['roll']
        for h, b in rig.items():
            if b.get('parent'): ar.edit_bones[h].parent = ar.edit_bones[b['parent']]
        bpy.ops.object.mode_set(mode='OBJECT'); s.rig.select_set(False)
        for p in s.rig.pose.bones: p.rotation_mode = 'QUATERNION'
        s.reposo = {b.name: b.matrix_local.copy() for b in ar.bones}
    def malla(s, nombre, W, caras, mat, uv=None, idx=None, desplaza=None, subdiv=0, attrs=None, solido=0):
        """W: lista [(indices, pesos)] por vértice, o idx: copia directa de vértices del cuerpo."""
        if W is None: ids = np.asarray(idx)[:, None]; ws = np.ones((len(ids), 1))
        else: ids, ws = W
        comb = lambda X: (X[ids] * ws[..., None]).sum(1)
        p = comb(s.v); p = p if desplaza is None else p + desplaza
        if idx is not None and W is None:
            inv = {int(a): i for i, a in enumerate(idx)}; caras = [[inv[a] for a in c] for c in caras]
        me = bpy.data.meshes.new(nombre); me.from_pydata(p.tolist(), [], caras); o = bpy.data.objects.new(f'{s.n}-{nombre}', me); bpy.context.scene.collection.objects.link(o)
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.materials.append(mat)
        if uv: l = me.uv_layers.new(name='uv'); l.data.foreach_set('uv', s.vt[np.concatenate(uv)].ravel())
        for k, x in (attrs or {}).items(): me.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(x, np.float32))
        me.attributes.new('rep', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', p.astype(np.float32).ravel()); pes = comb(s.P)
        for j, h in enumerate(s.huesos):
            q = np.where(pes[:, j] > 1e-3)[0]
            if len(q):
                g = o.vertex_groups.new(name=h)
                for i in q: g.add([int(i)], float(pes[i, j]), 'REPLACE')
        o.shape_key_add(name='Basis'); hay = False
        for g in GESTOS:
            d = comb(s.gesto[g])
            if np.abs(d).max() > 2e-5: k = o.shape_key_add(name=g); k.slider_min = -1; k.slider_max = 2; k.data.foreach_set('co', (p + d).ravel()); hay = True
        if not hay: o.shape_key_clear()
        a = o.modifiers.new('a', 'ARMATURE'); a.object = s.rig; a.use_deform_preserve_volume = True; o.parent = s.rig
        if subdiv: b = o.modifiers.new('s', 'SUBSURF'); b.levels = b.render_levels = subdiv
        if solido: b = o.modifiers.new('g', 'SOLIDIFY'); b.thickness = solido; b.offset = 0
        s.hijos.append(o); return o
    def pintar(s):
        p = s.v[:13380]; ojo = {l: s.v[s.G[f'helper-{l}-eye']].mean(0) for l in 'lr'}; s.r_ojo = np.ptp(s.v[s.G['helper-l-eye'], 2]) / 2; s.ojo = ojo
        d = lambda c, r: np.exp(-(((p - c) / r) ** 2).sum(1)); R = s.r_ojo
        rub = sum(d(ojo[l] + [(.55 if l == 'l' else -.55) * R, -.4 * R, -2.1 * R], np.array([1.5, 2.2, 1.0]) * R) for l in 'lr') * .38
        na = s.v[s.G['joint-mouth']].mean(0); nariz = p[(np.abs(p[:, 0]) < .004) & (p[:, 2] > na[2]) & (p[:, 2] < ojo['l'][2])]; nariz = nariz[nariz[:, 1].argmin()]; s.nariz = nariz
        rub += d(nariz, np.array([1.1, 1.2, .8]) * R) * .3
        for i in (0,): rub += .08 * np.where(np.abs(p[:, 0]) > np.abs(ojo['l'][0]) * 2.05, 1, 0) * (p[:, 2] > na[2]) * (p[:, 2] < ojo['l'][2] + R)
        bri = sum(d(ojo[l] + [(1.0 if l == 'l' else -1.0) * R, -.3 * R, -1.1 * R], np.array([1.3, 2, .75]) * R) + .6 * d(ojo[l] + [0, -.6 * R, 1.0 * R], np.array([1.4, 1.5, .5]) * R) for l in 'lr')
        dentro = np.zeros(13380); q = (np.abs(p[:, 0]) < .035) & (np.abs(p[:, 2] - na[2]) < .03) & (p[:, 1] > na[1] + .012); dentro[q] = 1
        for k, x in (('rubor', rub), ('brillos', bri), ('boca', dentro)): s.cuerpo.data.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(x, np.float32))
    def pegar(s, o, hueso='head'):  # objeto rígido colgado de un hueso, sin moverlo de su lugar
        o.parent = s.rig; o.parent_type = 'BONE'; o.parent_bone = hueso; b = s.rig.data.bones[hueso]
        o.matrix_parent_inverse = (s.rig.matrix_world @ b.matrix_local @ M4.Translation((0, b.length, 0))).inverted(); s.hijos.append(o); return o
    def ojos_(s, iris, k):
        s.globo = {}; m = mat_ojo(iris)
        for l in 'lr':
            c = s.ojo[l]; bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1); o = bpy.context.object; o.name = f'{s.n}-ojo-{l}'; o.data.materials.append(m)
            o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); o.scale = (s.r_ojo * k,) * 3; o.location = c; s.pegar(o); s.globo[l] = o
        # pestañas: cada una es una lámina fina sobre la grilla de pestañas del cuerpo base
    def pestanas(s, n=7, largo=1.):
        """Las láminas de pestañas del cuerpo base marcan el borde del párpado: cada cuadro da unas cuantas pestañas curvas."""
        ids, ws, caras, des = [], [], [], []; m = simple('pestaña', '#0a0506', .45); _, _, cb, _ = base(); R = s.r_ojo
        for l, sg in (('l', 1), ('r', -1)):
            c = s.ojo[l]
            for parte in ('1', '2'):
                g = set(s.G[f'helper-{l}-eyelashes-{parte}'].tolist())
                for f in [f for f in cb if set(f) <= g and len(f) == 4]:
                    o = min(range(4), key=lambda i: sum(np.linalg.norm(s.v[f[(i + e) % 4]] - c) for e in (0, 1))); a, b = f[o], f[(o + 1) % 4]; pa, pb = s.v[a], s.v[b]; arriba = (pa[2] + pb[2]) / 2 > c[2] - .1 * R
                    if np.linalg.norm(pa - pb) < 1e-5: continue
                    cant = max(1, int(np.linalg.norm(pa - pb) / R * (22 if arriba else 9) + AZAR.random()))
                    for u in (np.arange(cant) + AZAR.random(cant) * .6 + .2) / cant:
                        q = pa * (1 - u) + pb * u; af = np.clip((q[0] - c[0]) * sg / R, -1, 1); L = R * largo * (.40 + .24 * af if arriba else .14) * AZAR.uniform(.85, 1.1); b0 = len(des)
                        fuera = np.array([sg * af * .7, -1., .1 if arriba else -.35]); fuera /= np.linalg.norm(fuera); g0 = .021 * R
                        for t in (0, .35, .7, 1):
                            pt = fuera * L * t * (1 - .2 * t) + np.array([0, 0, 1.]) * L * (.62 * t * t if arriba else -.3 * t)
                            for e in (-1, 1): ids.append([a, b]); ws.append([1 - u, u]); des.append(pt + np.array([1., 0, 0]) * e * g0 * (1 - t * .85))
                        for t in range(3): k = b0 + 2 * t; caras.append([k, k + 1, k + 3, k + 2])
        s.lash = s.malla('pestañas', (np.array(ids), np.array(ws)), caras, m, desplaza=np.array(des))
    def cejas(s, color, alto=.0, grosor=1., largo=1., n=170, arco=1.):
        cu = s.v[:13380]; R = s.r_ojo; tr = BVHTree.FromPolygons([V(x) for x in s.v[:13380]], [c for c in s.caras_cuerpo]); ids, ws, caras, des = [], [], [], []; quad = s.caras_cuerpo
        for l, sg in (('l', 1), ('r', -1)):
            c = s.ojo[l]
            for i in range(n):
                t = AZAR.random() ** .9; u = AZAR.uniform(-1, 1); an = (.21 * (1 - t) ** .6 + .05) * grosor
                x = c[0] + sg * R * (-.95 + 2.25 * t * largo); z = c[2] + R * (1.55 + alto + arco * .42 * math.sin(min(1, t * 1.25) * math.pi * .72) - .12 * t + u * an)
                h = tr.ray_cast(V((x, c[1] - .3, z)), V((0, 1, 0)))
                if h[0] is None: continue
                f = np.array(quad[h[2]]); w = 1 / (np.linalg.norm(cu[f] - np.array(h[0]), axis=1) + 1e-4); w /= w.sum(); o0 = np.array(h[0]) - (cu[f] * w[:, None]).sum(0)
                di = np.array([sg * (.5 + .8 * t), -.10, .75 * (1 - t) - .35 * t - u * .35]); di /= np.linalg.norm(di); L = R * .34 * AZAR.uniform(.7, 1.1); b0 = len(des); nn = np.array(h[1]) * (1 if h[1][1] < 0 else -1)
                pp = np.cross(di, nn); pp /= np.linalg.norm(pp); g = .022 * R * (1.2 if grosor > 1 else 1)
                for q in (0, .5, 1):
                    for e in (-1, 1): ids.append(f if len(f) == 4 else np.r_[f, f[-1]]); ws.append(w if len(f) == 4 else np.r_[w, 0]); des.append(o0 + nn * .0006 * (1 + 2 * q) + di * L * q + pp * e * g * (1 - q * .8))
                for q in range(2): f0 = b0 + 2 * q; caras.append([f0, f0 + 1, f0 + 3, f0 + 2])
        return s.malla('cejas', (np.array(ids), np.array(ws)), caras, simple('ceja', color, .55), desplaza=np.array(des))
    def dientes(s):
        _, _, caras, _ = base()
        for g, m in (('helper-upper-teeth', simple('dientes', '#f6f1ea', .22, coat=.6)), ('helper-lower-teeth', None), ('helper-tongue', simple('lengua', '#b8434f', .4, coat=.3))):
            m = m or bpy.data.materials['dientes']; ix = s.G[g]; st = set(ix.tolist()); ab = g == 'helper-lower-teeth'; des = np.stack([-(.16 if ab else .04) * s.v[ix, 0], np.full(len(ix), .011 if ab else .002), 0 * s.v[ix, 0]], 1); s.malla(g[7:], None, [c for c in caras if c[0] in st], m, idx=ix, desplaza=des, subdiv=1)  # más adentro: que no asomen por el mentón
    def arbol(s): s.bvh = BVHTree.FromPolygons([V(x) for x in s.v[:13380]], s.caras_cuerpo)
    # ── ropa: la malla "calza" del cuerpo base, separada de la piel y recortada con una función
    def ropa(s, nombre, corte, mat, aire=.006, solido=.002, suavizar=0, attrs=None):
        _, _, caras, _ = base(); ix = s.G['helper-tights']; st = set(ix.tolist()); cs = [c for c in caras if c[0] in st]; p = s.v[ix].copy(); k = corte(p); inv = {a: i for i, a in enumerate(ix.tolist())}
        usa = [c for c in cs if max(k[inv[a]] for a in c) > -.005]; us = sorted({a for c in usa for a in c}); ii = np.array([inv[a] for a in us])
        air = aire(p) if callable(aire) else np.full(len(p), aire); des = s.nv[ix] * air[:, None]
        if suavizar:  # la tela no copia cada hueco del cuerpo
            ve = [set() for _ in ix]
            for c in cs:
                for a, b in zip(c, c[1:] + c[:1]): ve[inv[a]].add(inv[b]); ve[inv[b]].add(inv[a])
            q = p + des
            for _ in range(suavizar): q = np.array([.5 * q[i] + .5 * np.mean([q[j] for j in w], 0) if w else q[i] for i, w in enumerate(ve)])
            des = np.maximum(((q - p) * s.nv[ix]).sum(1, keepdims=True), air[:, None] * .6) * s.nv[ix]
        return s.malla(nombre, None, usa, mat, idx=np.array(us), desplaza=des[ii], subdiv=2, attrs={'corte': k[ii]}, solido=solido)
    def pantalon(s, mat, cintura=.09, largo=.24, aire=.012, suavizar=4):
        z = s.j('joint-pelvis').z; hx = s.j('joint-l-hand').x; return s.ropa('pantalon', lambda p: np.minimum(z + cintura - p[:, 2], p[:, 2] - z + largo), mat, aire=aire, suavizar=suavizar)
    # ── pelo
    def raices(s, n, zona, azar=1):
        r = np.random.default_rng(azar); tri = []; hd = s.v[s.G['joint-head-2']].mean(0)
        for c in s.caras_cuerpo:
            if s.v[c, 2].min() > s.j('joint-neck').z + .02: tri += [[c[0], c[1], c[2]], [c[0], c[2], c[3]]] if len(c) == 4 else [c]
        t = np.array(tri); a, b, c = (s.v[t[:, i]] for i in range(3)); cen = (a + b + c) / 3; ok = zona(cen); t, a, b, c = t[ok], a[ok], b[ok], c[ok]
        ar = np.linalg.norm(np.cross(b - a, c - a), axis=1); q = r.choice(len(t), n, p=ar / ar.sum()); u, w = r.random((2, n)); m = u + w > 1; u[m], w[m] = 1 - u[m], 1 - w[m]
        p = a[q] + (b[q] - a[q]) * u[:, None] + (c[q] - a[q]) * w[:, None]; nn = s.nv[t[q, 0]]; return p, nn
    def despeja(s, pecho, ancho, raya=.018):
        """Deja la cara y el centro del cuello libres de pelo, y junta el largo sobre el pecho."""
        zo, zb = s.ojo['l'][2] + s.r_ojo * 2.2, s.j('joint-mouth').z - .03; med = np.abs(s.ojo['l'][0]) + s.r_ojo * 1.55; yc = s.j('joint-neck').y; yf = s.ojo['l'][1] + .035
        def f(x, p0):
            x = x.copy(); lado = np.where(p0[:, 0] > raya, 1., -1.); a = x[:, 0] * lado; z = x[:, 2]; k = suave(-z, -zo, -(zo - .05)); b = suave(-z, -zb - .04, -(zb - .13)); mn = med * (1 - b) + pecho * b; de = (x[:, 1] < yf) | ((b > .3) & (x[:, 1] < yc))
            a = np.where(de, np.maximum(a, a + (np.maximum(a, mn + .25 * np.maximum(0, a - mn)) - a) * k), a); mx = ancho + .03 * (1 - b); a = np.where(a > mx, mx + (a - mx) * (1 - .75 * b), a); x[:, 0] = a * lado; return x
        return f
    def pelo(s, nombre, raiz, largo, flujo, mat, guias=500, hebras=9000, pasos=16, capa=.012, onda=0., largo_onda=.09, rizo=0., mechon=.004, radio=.00011, gravedad=.35, rigidez=.75, cara=None, azar=3):
        """raiz(p)->bool, largo(p)->m, flujo(p,n)->dirección inicial. Las guías caen, rozan el cuerpo y no lo atraviesan."""
        r = np.random.default_rng(azar); P, N = s.raices(guias, raiz, azar); L = largo(P); G = np.zeros((guias, pasos, 3)); d = flujo(P, N); d /= np.linalg.norm(d, axis=1, keepdims=True)
        x = P.copy(); G[:, 0] = x - N * .002; alto = r.random(guias); fase = r.random(guias) * 6.28
        for k in range(1, pasos):
            pas = L / (pasos - 1); d = d * rigidez + np.array([0, 0, -1]) * gravedad * (k / pasos + .25); d /= np.linalg.norm(d, axis=1, keepdims=True); x = x + d * pas[:, None]; piso = capa * (.25 + .75 * alto) * min(1, k / 3)
            for i in range(guias):
                h = s.bvh.find_nearest(V(x[i]))
                if h[0] is None: continue
                q = np.array(h[0]); n = np.array(h[1]); dd = (x[i] - q) @ n
                if dd < piso[i] and np.linalg.norm(x[i] - q) < .12: x[i] += n * (piso[i] - dd); d[i] -= n * min(0, d[i] @ n) * .9
            if cara: x = cara(x, P)
            G[:, k] = x
        # hebras: cada una sigue a su guía (mechón) y se mezcla con las vecinas
        p, n = s.raices(hebras, raiz, azar + 1); from scipy.spatial import cKDTree
        dist, ve = cKDTree(P).query(p, k=3); w = 1 / (dist + .002) ** 2; w /= w.sum(1, keepdims=True); C = (G[ve] * w[..., None, None]).sum(1); dom = G[ve[:, 0]]; t = np.linspace(0, 1, pasos)[None, :, None]
        C = C * (1 - .55 * t) + dom * .55 * t; C = C + (p[:, None] - C[:, :1]) * (1 - .55 * t); lar = L[ve[:, 0]]
        tg = np.gradient(C, axis=1); tg /= np.linalg.norm(tg, axis=2, keepdims=True) + 1e-9; eje = np.cross(tg, np.array([0, 0, 1.]) + .01); eje /= np.linalg.norm(eje, axis=2, keepdims=True) + 1e-9; eje2 = np.cross(tg, eje)
        f = fase[ve[:, 0]] + r.normal(0, .25, hebras); s_ = np.linspace(0, 1, pasos)[None] * lar[:, None]; an = 2 * math.pi * s_ / largo_onda + f[:, None]; am = np.minimum(1, s_ / (largo_onda * .6))
        C += eje * (onda * np.sin(an) * am)[..., None] + eje2 * (onda * .35 * np.cos(an) * am)[..., None]
        if rizo: a2 = 2 * math.pi * s_ / rizo[1] + f[:, None]; C += (eje * np.cos(a2)[..., None] + eje2 * np.sin(a2)[..., None]) * (rizo[0] * np.minimum(1, s_ / (rizo[1] * .5)))[..., None]
        C += (r.normal(0, 1, (hebras, 1, 3)) * mechon) * (.35 + .65 * np.abs(2 * t - .9)) * np.minimum(1, t * 5) + np.cumsum(r.normal(0, .00035, C.shape), 1) * np.minimum(1, t * 3)
        if cara: C = cara(C.reshape(-1, 3), np.repeat(p, pasos, 0)).reshape(C.shape)
        pts = np.concatenate([C], 0); cu = bpy.data.hair_curves.new(f'{s.n}-{nombre}'); cu.add_curves([pasos] * hebras); cu.points.foreach_set('position', pts.astype(np.float32).ravel())
        ra = (radio * (1 - .75 * np.linspace(0, 1, pasos) ** 2))[None].repeat(hebras, 0); cu.points.foreach_set('radius', ra.astype(np.float32).ravel()); cu.materials.append(mat)
        o = bpy.data.objects.new(cu.name, cu); bpy.context.scene.collection.objects.link(o); s.cab = getattr(s, 'cab', []); s.cab.append((o, pts.reshape(-1, 3))); s.hijos.append(o); return o
    # ── pose y gestos
    def gestos(s, **k):
        for o in s.hijos:
            if o.type == 'MESH' and o.data.shape_keys:
                for b in o.data.shape_keys.key_blocks[1:]: b.value = k.get(b.name, 0.)
    def mirar(s, x, y):  # grados: x a la izquierda del personaje positiva, y hacia arriba
        for o in s.globo.values(): o.rotation_euler = (math.radians(-y), 0, math.radians(x))
    def rotar(s, hueso, x=0, y=0, z=0):
        """Giro en grados alrededor de los ejes del mundo en reposo (X: cabecear, Y: ladear, Z: girar)."""
        r = s.reposo[hueso].to_3x3(); e = Euler((math.radians(x), math.radians(y), math.radians(z)), 'XYZ').to_matrix(); s.rig.pose.bones[hueso].rotation_quaternion = (r.inverted() @ e @ r).to_quaternion()
    # cinemática propia: no hace falta evaluar la escena para saber dónde queda cada hueso
    def limpiar(s):
        for p in s.rig.pose.bones: p.rotation_quaternion = (1, 0, 0, 0); p.location = (0, 0, 0)
    def fk(s, h):
        b = s.rig.data.bones[h]; p = s.rig.pose.bones[h]; ba = s.reposo[h] if b.parent is None else s.fk(b.parent.name) @ s.reposo[b.parent.name].inverted() @ s.reposo[h]
        return ba @ M4.Translation(p.location) @ p.rotation_quaternion.to_matrix().to_4x4()
    def previo(s, h): b = s.rig.data.bones[h]; return s.reposo[h] if b.parent is None else s.fk(b.parent.name) @ s.reposo[b.parent.name].inverted() @ s.reposo[h]
    def apuntar(s, h, d):
        M = s.previo(h).to_3x3(); q = (M @ V((0, 1, 0))).rotation_difference(V(d).normalized()); s.rig.pose.bones[h].rotation_quaternion = (M.inverted() @ q.to_matrix() @ M).to_quaternion()
    def mano(s, l, T, codo=(0, .3, -1), dedos=None, palma=None, cierre=.25, pulgar=.2):
        """Lleva la mano al punto T (en el espacio del personaje). codo: hacia dónde apunta el codo."""
        T = V(T); S_ = s.previo(f'upperarm_{l}').translation; b = s.rig.data.bones; L1 = b[f'upperarm_{l}'].length; L2 = (s.reposo[f'hand_{l}'].translation - s.reposo[f'lowerarm_{l}'].translation).length; d = T - S_; D_ = min(d.length, (L1 + L2) * .995); u = d.normalized()
        c = V(codo); c = (c - u * c.dot(u)).normalized(); a = (L1 * L1 + D_ * D_ - L2 * L2) / (2 * D_); E_ = S_ + u * a + c * math.sqrt(max(0, L1 * L1 - a * a)); s.apuntar(f'upperarm_{l}', E_ - S_); s.apuntar(f'lowerarm_{l}', S_ + u * D_ - E_)
        r = lambda h: s.reposo[f'{h}_{l}'].translation; f0 = (r('middle_01') - r('hand')).normalized(); lat = (r('index_01') - r('pinky_01')).normalized(); n0 = f0.cross(lat).normalized() * (1 if l == 'l' else -1); n0 = -n0 if n0.z > 0 else n0
        if dedos is not None:
            f1 = V(dedos).normalized(); n1 = V(palma); n1 = (n1 - f1 * n1.dot(f1)).normalized(); marco = lambda f, n: M4((f, n, f.cross(n))).transposed().to_3x3() if 0 else __import__('mathutils').Matrix((f, n, f.cross(n))).transposed()
            Q = marco(f1, n1) @ marco(f0, (n0 - f0 * n0.dot(f0)).normalized()).inverted(); P = s.previo(f'hand_{l}').to_3x3(); R0 = s.reposo[f'hand_{l}'].to_3x3(); s.rig.pose.bones[f'hand_{l}'].rotation_quaternion = (P.inverted() @ Q @ R0).to_quaternion()
        eje = f0.cross(n0).normalized(); ci = cierre if hasattr(cierre, '__len__') else (cierre,) * 4
        for k, de in enumerate(('index', 'middle', 'ring', 'pinky')):
            for j, am in ((1, 62), (2, 88), (3, 60)):
                h = f'{de}_0{j}_{l}'; R0 = s.reposo[h].to_3x3(); s.rig.pose.bones[h].rotation_quaternion = (R0.inverted() @ Quaternion(eje, math.radians(am * ci[k])).to_matrix() @ R0).to_quaternion()
        for j, am in ((1, 18), (2, 40), (3, 45)): h = f'thumb_0{j}_{l}'; R0 = s.reposo[h].to_3x3(); s.rig.pose.bones[h].rotation_quaternion = (R0.inverted() @ Quaternion((eje + n0 * .4).normalized(), math.radians(am * pulgar)).to_matrix() @ R0).to_quaternion()
    def cerrar_pelo(s, balanceo=(0, 0)):
        """Las hebras siguen a la cabeza y, más abajo del cuello, al pecho."""
        X = {h: np.array(s.fk(h) @ s.reposo[h].inverted()) for h in ('head', 'spine_03')}; zc = s.j('joint-neck').z; za = s.j('joint-mouth').z
        for o, p in getattr(s, 'cab', []):
            if o.parent is None: o.parent = s.rig
            k = (suave(-p[:, 2], -za, -(zc - .10)))[:, None]; a, b = (p @ X[h][:3, :3].T + X[h][:3, 3] for h in ('head', 'spine_03')); q = a * (1 - k) + b * k; caida = np.clip(za + .02 - p[:, 2], 0, 1)[:, None]
            q = q + caida * np.array([balanceo[0], balanceo[1], 0]); o.data.points.foreach_set('position', q.astype(np.float32).ravel()); o.data.update_tag()
