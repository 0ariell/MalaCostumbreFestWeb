"""El elenco: Cami, Nico, Mónica y Roberto."""
from persona import *
def cuerpo(sexo, edad=0., peso='average', extra=None):
    f = {}
    for e, w in (('young', 1 - edad), ('old', edad)):
        if w: f[f'macrodetails/caucasian-{sexo}-{e}'] = w; f[f'macrodetails/universal-{sexo}-{e}-averagemuscle-{peso}weight'] = w
    f[f'macrodetails/proportions/{sexo}-young-averagemuscle-averageweight-idealproportions'] = .6; f.update(extra or {}); return f
def cami():
    f = cuerpo('female', extra={'eyes/*eye-scale-incr': 1.5, 'eyes/*eye-height2-incr': .5, 'nose/nose-scale-horiz-decr': .7, 'nose/nose-scale-vert-decr': .5, 'nose/nose-scale-depth-decr': .4, 'nose/nose-point-up': .5, 'chin/chin-width-decr': .5, 'chin/chin-height-decr': .3,
        'head/head-oval': .5, 'cheek/*cheek-volume-incr': .5, 'mouth/mouth-lowerlip-volume-incr': .5, 'mouth/mouth-upperlip-volume-incr': .5, 'mouth/mouth-scale-horiz-incr': .2})
    s = Persona('cami', f, mat_piel('#d9a07c', '#d0614f', '#b8434f', 1.), '#5a2f14', cabeza=1.24, cuello=.84, lupa=.62); s.cejas('#4a2a17', grosor=.8, largo=.86)
    ch = s.j('joint-spine-2').z; ho = s.j('joint-l-shoulder').z; cx = s.j('joint-l-shoulder').x; cu = s.j('joint-spine-3').z
    def top(p):  # musculosa de raso con breteles
        x = np.abs(p[:, 0]); z = p[:, 2]; esc = ho - .055 + .9 * np.maximum(0, x - .035) ** 1.0 * .55; esp = np.where(p[:, 1] > s.j('joint-spine-2').y, ho - .06, esc); brete = np.minimum(.011 - np.abs(x - .085), ho + .08 - z); borde = np.maximum(esp - z, brete); return np.minimum(np.minimum(borde, cx * .80 - x + .0), z - (s.j('joint-pelvis').z + .05))
    s.top = s.ropa('top', top, mat_tela('#a98be8', .42, .6, trama=.12, metal=.0), aire=.007, suavizar=14)
    s.pantalon(mat_tela('#e9e4f5', .8, .3), .09, .20, .013)
    ze = s.ojo['l'][2]; hc = s.j('joint-head-2'); fr = s.nariz[1]
    def zona(p):
        x = np.abs(p[:, 0]); linea = ze + s.r_ojo * (3.0 - .7 * (x / .06) ** 2); atras = p[:, 1] > fr + .105; return np.where(p[:, 1] < fr + .06, p[:, 2] > linea, np.where(atras, p[:, 2] > ze - .055, p[:, 2] > ze + s.r_ojo * 1.6))
    def flujo(p, n):  # raya al costado; el pelo sale hacia los lados y atrás
        lado = np.sign(p[:, 0] - .018); d = n * .35; d[:, 0] += lado * .8; d[:, 1] += .75; d[:, 2] += .05; return d
    s.pelo('largo', zona, lambda p: .40 + .06 * np.cos(p[:, 0] * 40) + .03 * (p[:, 1] > hc.y), flujo, mat_pelo('#6e4428', .25), guias=420, hebras=20000, pasos=22, capa=.017, onda=.016, largo_onda=.15, mechon=.0030, radio=.00026, gravedad=.75, rigidez=.55, cara=s.despeja(.055, .135))
    return s
QUIEN = dict(cami=cami)
def nico():
    f = cuerpo('male', extra={'torso/measure-shoulder-dist-decr': .5, 'eyes/*eye-scale-incr': 1.1, 'eyes/*eye-height2-incr': .8, 'nose/nose-scale-horiz-decr': .3, 'nose/nose-scale-depth-decr': .2, 'chin/chin-width-incr': .2, 'chin/chin-prominent-incr': .3, 'head/head-rectangular': .3, 'cheek/*cheek-bones-incr': .4, 'mouth/mouth-scale-horiz-incr': .3})
    s = Persona('nico', f, mat_piel('#c98f69', '#c56a4c', '#b06a58'), '#3a2010', cabeza=1.34, cuello=.86, lupa=.5, pest=.6); s.cejas('#1a0f0a', grosor=1.35, largo=.95, arco=.55, n=240)
    ho = s.j('joint-l-shoulder').z; hx = s.j('joint-l-shoulder').x; ny = s.j('joint-neck'); pel = s.j('joint-pelvis').z; eb = V(s.j('joint-l-elbow'))
    def largo_brazo(p, k): return np.where(np.abs(p[:, 0]) < hx + .35 * np.maximum(0, ho - p[:, 2]), 1., largo_(p, k))
    def largo_(p, k):  # distancia a lo largo del brazo hasta la fracción k
        a = np.array([hx, s.j('joint-l-shoulder').y, ho]); b = np.array(eb); d = b - a; q = p.copy(); q[:, 0] = np.abs(q[:, 0]); return (k - ((q - a) @ d) / (d @ d)) * np.linalg.norm(d)
    cuello = lambda p, r: np.linalg.norm((p - np.array([0, ny.y - .015, ny.z - .035])) * [1, .9, .8], axis=1) - r
    s.remera = s.ropa('remera', lambda p: np.minimum(np.minimum(largo_brazo(p, .35), cuello(p, .092)), p[:, 2] - pel - .02), mat_tela('#efece6', .85, .3), aire=.005, suavizar=6)
    def abierta(p):
        fr = np.where(p[:, 1] < ny.y + .0, np.abs(p[:, 0]) - (.045 + .10 * np.clip(ho - p[:, 2], 0, .5) * .5), 1); return np.minimum(np.minimum(largo_brazo(p, .72), cuello(p, .098)), np.minimum(fr, p[:, 2] - pel + .06))
    s.camisa = s.ropa('camisa', abierta, mat_tela('#5b35c4', .7, .4, estampa=('#d9ccff', 11, 'flores')), aire=lambda p: .016 + .010 * np.clip((hx + .02 - np.abs(p[:, 0])) * -14, 0, 1), suavizar=5, solido=.003)
    s.pantalon(mat_tela('#2c3f77', .85, .3), .05, .42, .011)
    ze = s.ojo['l'][2]; fr = s.nariz[1]; R = s.r_ojo
    def zona(p):
        x = np.abs(p[:, 0]); return np.where(p[:, 1] < fr + .06, p[:, 2] > ze + R * (3.3 - .6 * (x / .06) ** 2), np.where(p[:, 1] > fr + .115, p[:, 2] > ze - .062, p[:, 2] > ze + R * (.6 + 0)))
    s.pelo('rulos', zona, lambda p: np.where(p[:, 2] > ze + R * 2.6, .095, .035), lambda p, n: n + np.array([0, -.10, .1]) + AZAR.normal(0, .25, n.shape), mat_pelo('#2a1710', .25), guias=420, hebras=15000, pasos=20, capa=.012, rizo=(.0085, .034), mechon=.0022, radio=.00026, gravedad=.28, rigidez=.8, azar=5)
    return s
QUIEN['nico'] = nico
def monica():
    f = cuerpo('female', .45, extra={'eyes/*eye-scale-incr': 1.2, 'nose/nose-scale-horiz-decr': .4, 'cheek/*cheek-volume-incr': 1., 'head/head-round': .6, 'chin/chin-width-incr': .3, 'mouth/mouth-scale-horiz-incr': .7, 'mouth/mouth-lowerlip-volume-incr': .6, 'neck/neck-double-incr': .3, 'stomach/stomach-tone-decr': .5})
    s = Persona('monica', f, mat_piel('#d8a180', '#d4524a', '#b3182c'), '#3f5a2a', cabeza=1.28, cuello=.92, lupa=.5); s.cejas('#5a2415', grosor=.7, largo=.95, arco=1.4)
    ho = s.j('joint-l-shoulder').z; hx = s.j('joint-l-shoulder').x; ny = s.j('joint-neck'); pel = s.j('joint-pelvis').z; a = np.array(s.j('joint-l-shoulder')); b = np.array(s.j('joint-l-hand')); d = b - a
    def brazo(p, k): q = p.copy(); q[:, 0] = np.abs(q[:, 0]); return np.where(q[:, 0] < a[0] + .35 * np.maximum(0, ho - q[:, 2]), 1., (k - ((q - a) @ d) / (d @ d)) * np.linalg.norm(d))
    esc = lambda p, r, y=.0: np.linalg.norm((p - np.array([0, ny.y - .02 - y, ny.z - .03])) * [1, .9, .62], axis=1) - r
    s.top = s.ropa('top', lambda p: np.minimum(np.minimum(hx * .93 - np.abs(p[:, 0]), ho + .005 - p[:, 2] - .5 * np.maximum(0, .07 - np.abs(p[:, 0]))), p[:, 2] - pel), mat_tela('#2a1838', .5, .5), aire=.006, suavizar=10)
    def campera(p): fr = np.where(p[:, 1] < ny.y, np.abs(p[:, 0]) - (.055 + .06 * np.clip(ho - p[:, 2], 0, .5)), 1); return np.minimum(np.minimum(brazo(p, .93), esc(p, .108)), np.minimum(fr, p[:, 2] - pel + .02))
    s.pantalon(mat_tela('#1b1026', .35, .5), .07, .80, .011)
    s.campera = s.ropa('campera', campera, mat_tela('#c9c4d8', .24, .0, metal=.9, trama=.2), aire=.017, suavizar=5, solido=.004)
    ze = s.ojo['l'][2]; fr = s.nariz[1]; R = s.r_ojo; zb = s.j('joint-mouth').z
    def zona(p): x = np.abs(p[:, 0]); return np.where(p[:, 1] < fr + .06, p[:, 2] > ze + R * (3.1 - .7 * (x / .06) ** 2), np.where(p[:, 1] > fr + .115, p[:, 2] > ze - .062, p[:, 2] > ze + R * 1.2))
    def flujo(p, n): d = n * .5; d[:, 0] += np.sign(p[:, 0] + .03) * .8; d[:, 1] += .35; d[:, 2] += .3; return d
    s.pelo('carre', zona, lambda p: .185 + .02 * (p[:, 2] > ze + R * 3), flujo, mat_pelo('#a8391c', .3), guias=420, hebras=17000, pasos=18, capa=.026, onda=.010, largo_onda=.10, mechon=.0030, radio=.00026, gravedad=.62, rigidez=.66, azar=7, cara=s.despeja(.10, .16, raya=-.03))
    s.lentes = lentes(s, '#0b0610', .98); return s
def roberto():
    f = cuerpo('male', .5, 'max', extra={'eyes/*eye-scale-incr': .9, 'nose/nose-scale-horiz-incr': .5, 'nose/nose-volume-incr': .7, 'cheek/*cheek-volume-incr': 1., 'head/head-round': .7, 'neck/neck-double-incr': .5, 'mouth/mouth-scale-horiz-incr': .4})
    s = Persona('roberto', f, mat_piel('#cf9470', '#c9503f', '#a85a4c'), '#2f4a5a', cabeza=1.3, cuello=1., lupa=.45, pest=.5); s.cejas('#8d8a88', grosor=1.7, largo=1., arco=.7, n=300)
    ho = s.j('joint-l-shoulder').z; ny = s.j('joint-neck'); pel = s.j('joint-pelvis').z; a = np.array(s.j('joint-l-shoulder')); b = np.array(s.j('joint-l-elbow')); d = b - a
    def brazo(p, k): q = p.copy(); q[:, 0] = np.abs(q[:, 0]); return np.where(q[:, 0] < a[0] + .35 * np.maximum(0, ho - q[:, 2]), 1., (k - ((q - a) @ d) / (d @ d)) * np.linalg.norm(d))
    esc = lambda p, r: np.linalg.norm((p - np.array([0, ny.y - .035, ny.z - .035])) * [1, .8, .62], axis=1) - r
    s.camisa = s.ropa('camisa', lambda p: np.minimum(np.minimum(brazo(p, .8), esc(p, .112)), p[:, 2] - pel + .05), mat_tela('#0f8f8c', .75, .4, estampa=('#ffd35c', 9, 'flores')), aire=.022, suavizar=5, solido=.003)
    s.pantalon(mat_tela('#d8452f', .8, .3), .03, .40, .012)
    ze = s.ojo['l'][2]; fr = s.nariz[1]; R = s.r_ojo; zb = s.j('joint-mouth').z
    s.pelo('canas', lambda p: (p[:, 1] > fr + .075) & (p[:, 2] < ze + R * 3.4) & (p[:, 2] > np.where(p[:, 1] > fr + .12, ze - .07, ze + R * .2)), lambda p: np.full(len(p), .022), lambda p, n: n * .5 + [0, .5, -.6], mat_pelo('#a9a5a3', .35), guias=200, hebras=9000, pasos=6, capa=.004, mechon=.0012, radio=.00022, azar=11)
    nz = s.nariz[2]
    s.pelo('bigote', lambda p: (p[:, 1] < fr + .06) & (np.abs(p[:, 0]) < .038) & (p[:, 2] < zb + .28 * (nz - zb)) & (p[:, 2] > zb - .12 * (nz - zb)), lambda p: np.full(len(p), .021), lambda p, n: n * .7 + np.stack([np.sign(p[:, 0]) * .7, 0 * p[:, 0], -.6 + 0 * p[:, 0]], 1), mat_pelo('#8f8b89', .35), guias=120, hebras=3500, pasos=7, capa=.004, mechon=.0014, radio=.00026, gravedad=.4, azar=12)
    return s
def lentes(s, color, k=1.):
    """Anteojos de sol grandes, colgados de la cabeza."""
    R = s.r_ojo * 1.30 * k; ps = []; neg = simple('marco', color, .12, coat=1); vid = simple('vidrio', '#140a22', .04, coat=1, metal=.35)
    y = min(s.ojo['l'][1] - s.r_ojo * 1.35, s.nariz[1] + .012); z = s.ojo['l'][2] - .1 * s.r_ojo; x0 = max(abs(s.ojo['l'][0]) * 1.12, R * 1.16)
    for sg in (1, -1):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=R * .13, major_segments=48, minor_segments=14, location=(sg * x0, y, z), rotation=(math.pi / 2, 0, sg * .10)); a = bpy.context.object; a.data.materials.append(neg); ps.append(a)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=20, location=(sg * x0, y, z), rotation=(0, 0, sg * .10)); b = bpy.context.object; b.scale = (R, R * .18, R); b.data.materials.append(vid); ps.append(b)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(sg * (x0 + R * 1.02), y + .06, z + R * .25)); c = bpy.context.object; c.scale = (.004, .125, .009); c.data.materials.append(neg); ps.append(c)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, y, z + R * .2)); c = bpy.context.object; c.scale = (.02, .006, .007); c.data.materials.append(neg); ps.append(c)
    eje = bpy.data.objects.new(f'{s.n}-lentes', None); bpy.context.scene.collection.objects.link(eje); eje.location = (0, y, z); bpy.context.view_layer.update()
    for o in ps:
        o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); o.parent = eje; o.matrix_parent_inverse = eje.matrix_world.inverted()
    s.pegar(eje); s.lentes0 = eje.location.copy(); return eje
QUIEN.update(monica=monica, roberto=roberto)
