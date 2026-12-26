"""Qué hace cada personaje en cada toma."""
SENTAR = -84
def usar(g): globals().update({k: v for k, v in g.items() if not k.startswith('__')})
def pareja(dia, atras=('monica',)):
    m = bus(dia); c, n = QUIEN['cami'](), QUIEN['nico'](); sentado(c, -.265, 0, .10); sentado(n, .265, 0, -.10, -.50); r = [m, c, n]
    if 'monica' in atras: mo = QUIEN['monica'](); sentado(mo, 0, .80, 0, -.34); r.append(mo)
    return r
def quieto(s, t, k, **rot):
    s.limpiar(); s.rotar('spine_02', x=vida(t, k, .8) + rot.get('sx', 0), z=rot.get('sz', 0), y=rot.get('sy', 0)); s.rotar('spine_03', x=.6 * sin(t * 1.9 + k)); s.rotar('neck_01', x=rot.get('x', 0) * .35, y=rot.get('y', 0) * .35, z=rot.get('z', 0) * .35); s.rotar('head', x=rot.get('x', 0) * .65 + vida(t, k + 1, .7), y=rot.get('y', 0) * .65 + vida(t, k + 2, .7), z=rot.get('z', 0) * .65 + vida(t, k + 3, .8))
def piernas(s):
    for l in 'lr': s.rotar(f'thigh_{l}', x=SENTAR); s.rotar(f'calf_{l}', x=-SENTAR)
def falda(s):
    piernas(s)
    z = s.j('joint-pelvis').z
    s.mano('l', (.12, -.34, z + .06), (.9, .5, -.3), dedos=(-.4, -1, -.2), palma=(0, 0, -1), cierre=.25); s.mano('r', (-.12, -.34, z + .06), (-.9, .5, -.3), dedos=(.4, -1, -.2), palma=(0, 0, -1), cierre=.25)
def traqueteo(t): return .0035 * sin(t * 9.3) + .002 * sin(t * 15.1)
def oreja(c, ce, X, zb):
    c.mano('l', X @ V((.165, -.055, zb - .02)), (.8, -.1, -1), dedos=(-.12, .05, 1), palma=(-1, -.2, 0), cierre=(.35, .42, .5, .6), pulgar=.1)
    ce.parent = c.rig; ce.matrix_local = X @ M4.Translation((.138, -.075, zb + .045)) @ Euler((.14, -.12, -pi / 2 - .3)).to_matrix().to_4x4()
def despierta(g):
    usar(g); m, c, n, mo = pareja(True)
    def f(t):
        m(t); ab = pasa(t, [(0, 1), (.35, .92), (.75, .35), (.95, .8), (1.25, .12), (3.6, 0)]); z = pasa(t, [(0, 0), (1.5, 0), (2.2, 18), (3.6, 20)])
        quieto(c, t, 1, x=pasa(t, [(0, 16), (1.1, 3), (3.6, 0)]), y=pasa(t, [(0, -14), (1.2, -5), (3.6, -2)]), z=z); falda(c); expresion(c, t, {**mezclar(dict(browInnerUp=.1), dict(eyeWideLeft=.35, eyeWideRight=.35, browInnerUp=.5), ease((t - 2.4) / .5)), 'eyeBlinkLeft': ab, 'eyeBlinkRight': ab}, mira=(pasa(t, [(1.4, 0), (1.8, 14), (3.6, 12)]), 0))
        quieto(n, t, 5, z=pasa(t, [(0, 2), (3, -3)]), x=2); falda(n); expresion(n, t, DURO, parpadeos=(1.2,), mira=(pasa(t, [(.9, 0), (1.15, -24), (2.9, -24), (3.1, 0)]), 0), fuerza=.75)
        quieto(mo, t, 9, x=-2); falda(mo); mo.gestos(mouthSmileLeft=.4, mouthSmileRight=.4)
        for q in (c, n, mo): q.rig.location.z += 0; listo(q, (.03 * sin(t * 2), 0))
        camara((-.04 + .01 * t, -1.78 + .06 * t, 1.17 + traqueteo(t)), (0, 0, 1.02), 36, 1.72 - .06 * t, 1.6)
    return f
def porque(g):
    usar(g); m, c, n, mo = pareja(True)
    def f(t):
        m(t); quieto(c, t, 1, z=pasa(t, [(0, 24), (1.2, 26), (2.9, 24), (3.7, 6)]), x=-1, y=pasa(t, [(0, 0), (1, 5)])); falda(c); expresion(c, t, mezclar(dict(browInnerUp=.6, eyeWideLeft=.3, eyeWideRight=.3), {**SUSTO, 'jawOpen': .16}, ease((t - 2.9) / .35)), parpadeos=(1.35, 2.75), mira=(pasa(t, [(0, 10), (2.9, 10), (3.1, 0)]), 0))
        quieto(n, t, 5, z=pasa(t, [(0, -6), (1.4, -12), (3.7, -10)])); falda(n); expresion(n, t, DURO, mira=(-16, 0), fuerza=.8)
        quieto(mo, t, 9, y=pasa(t, [(1.6, 0), (2.4, 9), (3.7, 6)])); falda(mo); mo.gestos(mouthSmileLeft=.7, mouthSmileRight=.7)
        for q in (c, n, mo): listo(q, (.03 * sin(t * 2), 0))
        camara((-.10, -1.20 + .045 * t, 1.13 + traqueteo(t)), (-.19, 0, 1.115), 50, 1.13 - .045 * t, 1.5)
    return f
def vereda(g):
    usar(g); c = QUIEN['cami'](); ce = celular(); pared = simple('pared', '#8a5f86', .9, bump=.6, esc=14); caja((-1.9, 1.35, 1.6), (3.4, .2, 3.6), pared, .01); caja((-1.15, 1.22, 1.05), (.95, .08, 2.1), simple('puerta', '#3b2350', .5, coat=.3), .02); esf((-.80, 1.14, 1.05), .03, simple('picaporte', '#e8c46a', .2, metal=1))
    plano((0, 5, 0), 30, 30, simple('vereda', '#54506a', .5, coat=.35, bump=.4, esc=5)); farol = brilla('farol', '#ffcf8a', 30); esf((-.38, 1.12, 2.02), .07, farol); caja((-.38, 1.2, 2.02), (.05, .12, .05), simple('hierro', '#14101c', .4)); plano((0, 19, 6), 60, 14, degrade('n', [(0, '#4a2a6a'), (.25, '#221a55'), (1, '#060820')], .8), (pi / 2, 0, 0)); r = np.random.default_rng(5); cs = simple('casas', '#1a1433', 1); vent = brilla('ventana', '#ffb45c', 6)
    for i in range(12):
        x = i * 2.1 - 10; h = r.uniform(2.4, 4.6); caja((x, 13, h / 2), (2, 1, h), cs, 0)
        for k in range(2): caja((x + r.uniform(-.6, .6), 12.45, r.uniform(1., h - .5)), (.3, .05, .4), vent, 0)
    for i in range(5): cil((i * 3.4 - 5, 10.6, 0), (i * 3.4 - 5, 10.6, 3.6), .04, cs); esf((i * 3.4 - 5, 10.5, 3.6), .13, farol)
    b = [caja((0, 7.6, 1.55), (8.6, 1.6, 2.5), simple('colectivo', '#6d3fe0', .3, coat=.8), .18), caja((0, 6.78, 1.95), (7.9, .04, .95), brilla('vidrios', '#ffe2b0', 4), .05), caja((0, 6.77, .95), (8.5, .03, .14), brilla('franja', '#e6dcff', 1.6), 0)] + [cil((x, 6.95, .42), (x, 6.72, .42), .42, simple('rueda', '#0b0910', .8)) for x in (-2.8, 2.7)] + [esf((-4.28, 7.0, .8), .13, brilla('faros', '#fff3d0', 60), 12)]; b0 = [o.location.x for o in b]
    mundo('#3a3478', .45); luz((-.38, .95, 2.0), (0, 0, 1.4), 30, '#ffb866', .25); luz((1.7, -1.7, 2.2), (0, 0, 1.45), 62, '#ffd9bd', .8); luz((1.7, 1.7, 2.1), (0, 0, 1.4), 60, '#8a63ff', .6); luz((-1.8, -1.2, 1.6), (0, 0, 1.4), 9, '#8fa8ff', 1.); pasa_l = luz((1.0, 4, 1.9), (0, 0, 1.4), 0, '#ffe2b0', 1.5); zb = c.j('joint-mouth').z
    def f(t):
        bx = 9.5 - 5.2 * t
        for o, x in zip(b, b0): o.location.x = x + bx
        pasa_l.data.energy = 240 * math.exp(-(bx / 3.2) ** 2); pasa_l.location.x = bx * .5; c.rig.rotation_euler.z = .28; quieto(c, t, 2, x=pasa(t, [(0, 0), (.6, -5), (1.6, 3), (2.6, 0), (4.6, -3)]), y=7, z=pasa(t, [(0, -30), (.5, -22), (1.8, -18), (2.2, -6), (4.6, -12)]), sy=-3); oj = c.fk('head') @ c.reposo['head'].inverted()
        oreja(c, ce, oj, zb); c.mano('r', (-.20, -.17, c.j('joint-pelvis').z + .12), (-1, .5, 0), dedos=(.8, -.2, .1), palma=(0, 1, 0), cierre=.4)
        pic = ease((t - 3.6) / .4); expresion(c, t, mezclar(dict(browInnerUp=.5, mouthFrownLeft=.15, mouthFrownRight=.15), {**SONRISA, 'browOuterUpLeft': .5, 'browOuterUpRight': .5}, pic), parpadeos=(.35, 2.1, 3.5), mira=(pasa(t, [(0, 10), (1.9, 6), (2.1, 18), (3.4, 14), (3.7, -10)]), 0)); listo(c, (.02 * sin(t * 2.2), 0))
        camara((.62 - .05 * t, -1.62, 1.50), (.0, 0, 1.44), 52, 1.68, 1.8)
    return f
def ida(g):
    usar(g); m, c, n, mo = pareja(False); ab, abrir = abanico(); mo.lentes.hide_render = False
    def f(t):
        m(t); k = ease((t - 6.7) / .22); abrir(max(.02, k)); hz = mo.j('joint-mouth').z
        quieto(c, t, 1, z=pasa(t, [(0, 4), (.9, 20), (1.7, 12), (3.4, 6), (4.6, 18), (5.2, 8), (6.8, 14), (8, 10)]), x=pasa(t, [(1.4, 0), (1.9, 6), (3.2, -2), (5.0, -3), (5.8, 4), (6.6, -4)]), y=pasa(t, [(0, 0), (1.8, 7), (3.4, 0), (5.2, -7), (7, 2)])); falda(c)
        if 1.0 < t < 2.8: q = ease((t - 1.05) / .3) * (1 - ease((t - 2.1) / .4)); z = c.j('joint-mouth').z; c.mano('l', V((.12, -.34, c.j('joint-pelvis').z + .06)).lerp(V((.035, -.215, z - .185)), q), (.9, .3, -.7), dedos=(-.2, -.35, 1), palma=(-.7, .6, 0), cierre=(.25 + .0 * q, .3 + .6 * q, .3 + .6 * q, .3 + .6 * q))
        expresion(c, t, mezclar(mezclar({}, SONRISA, ease((t - .8) / .5)), {**SONRISA, 'mouthSmileLeft': .9, 'mouthSmileRight': .9, 'eyeSquintLeft': .5, 'eyeSquintRight': .5}, ease((t - 6.4) / .4)), parpadeos=(.9, 3.3, 4.7, 6.5), mira=(pasa(t, [(0, 0), (.8, 16), (3.4, 14), (3.7, 4), (4.5, 16)]), 0))
        quieto(n, t, 5, z=pasa(t, [(0, -20), (1.5, -18), (3.7, -22), (6.6, -16), (8, -14)]), x=pasa(t, [(0, 0), (.6, -3), (1.4, 2), (3.9, -3), (6.4, 1), (6.9, -6), (8, 2)]), y=pasa(t, [(0, 4), (3.8, -6), (6.5, 3)])); falda(n); expresion(n, t, mezclar(SONRISA, {**SONRISA, 'mouthSmileLeft': .85, 'mouthSmileRight': .85, 'jawOpen': .25, 'eyeSquintLeft': .6, 'eyeSquintRight': .6}, ease((t - 6.5) / .3)), parpadeos=(1.6, 3.7, 6.2), mira=(-14, 0))
        quieto(mo, t, 9, x=pasa(t, [(4.8, 8), (5.3, -3), (6.8, 4)]), y=pasa(t, [(4.9, 0), (5.4, 8), (6.5, 4)])); mo.gestos(**mezclar({}, dict(browOuterUpLeft=.9, browOuterUpRight=.9, jawOpen=.35, mouthFrownLeft=.4, mouthFrownRight=.4), ease((t - 5.4) / .3))); alza = ease((t - 6.3) / .4)
        mo.mano('r', V((-.12, -.30, mo.j('joint-pelvis').z + .1)).lerp(V((-.02, -.24, hz - .13)), alza), (-.9, .2, -.8), dedos=(.1, -.2, 1), palma=(.2, 1, 0), cierre=.8, pulgar=.6); mo.mano('l', (.12, -.3, mo.j('joint-pelvis').z + .06), (.9, .5, -.3)); ab.parent = mo.rig; ab.location = V((-.02, -.27, hz - .14)) + V((-.08, 0, -.22)) * (1 - alza); ab.scale = (1.0,) * 3; ab.rotation_euler = (.06, .5 * (1 - alza), 0)
        for h in ab.children_recursive: h.hide_render = alza < .1
        for q in (c, n, mo): listo(q, (.03 * sin(t * 2), 0))
        camara((.03 - .008 * t, -1.80 + .035 * t, 1.17 + traqueteo(t)), (0, 0, 1.03), 36, pasa(t, [(0, 1.76), (6.6, 1.55), (7.0, 2.2), (8, 2.2)]), 2.0)
    return f
def gente(n, lugares): return [(extra(i), *p) for i, p in zip(range(n), lugares)]
def llegada(g):
    usar(g); q = quinta(); G = gente(7, [(-.62, .75, .5, 'arriba'), (.72, .55, -.5, 'arriba'), (-1.15, 1.7, .2, 'medio'), (1.25, 1.6, -.3, 'arriba'), (.10, 1.9, 3.1, 'arriba'), (-.55, 2.8, 2.8, 'arriba'), (.75, 2.75, 3.4, 'arriba')])
    def f(t):
        q(t)
        for i, (s, x, y, gi, br) in enumerate(G): baila(s, t, i, x, y, gi, 1.2, br); s.gestos(**{**SONRISA, 'jawOpen': .3 * (i % 2)})
        camara((pasa(t, [(0, -.9), (3.2, .5)]), -2.9 + .32 * t, pasa(t, [(0, 3.3), (2.2, 1.95), (3.2, 1.85)])), (0, 5, pasa(t, [(0, 2.4), (2.2, 1.7), (3.2, 1.75)])), 27, 4.6, 4.0)
    return f
def baile(g):
    usar(g); q = quinta(); c, n = QUIEN['cami'](), QUIEN['nico'](); mo = QUIEN['monica'](); G = gente(4, [(-1.35, 1.7, .3, 'arriba'), (1.45, 1.8, -.3, 'medio'), (-.35, 2.6, .1, 'arriba'), (.9, 2.9, 3, 'arriba')]); ab, abrir = abanico(); abrir(1)
    def f(t):
        q(t); baila(c, t, 0, -.27, 0, .30, 1.35, 'arriba'); baila(n, t, 3, .33, .10, -.35, 1.2, 'medio'); b = t * GOLPES
        ri = {**SONRISA, 'mouthSmileLeft': .85, 'mouthSmileRight': .85, 'jawOpen': .22 + .12 * sin(pi * b)}; expresion(c, t, {**ri, 'eyeBlinkLeft': pasa(t, [(1.2, 0), (1.5, .95), (2.3, .95), (2.6, 0)]), 'eyeBlinkRight': pasa(t, [(1.2, 0), (1.5, .95), (2.3, .95), (2.6, 0)])}, mira=(12, 0)); expresion(n, t, {**ri, 'browOuterUpLeft': .5}, parpadeos=(.8, 3.), mira=(-14, 0))
        x = pasa(t, [(.4, 1.5), (4.0, -1.45)]); baila(mo, t, 6, x, .98, .5, 1.1, None); ho = mo.j('joint-l-shoulder').z; mo.mano('l', (.3, -.1, ho + .3), (1, 0, -.4), dedos=(0, -.1, 1), palma=(0, -1, 0)); mo.mano('r', (-.10, -.12, ho + .46), (-1, .2, -.4), dedos=(0, -.1, 1), palma=(.2, 1, 0), cierre=.8, pulgar=.6); mo.gestos(mouthSmileLeft=.8, mouthSmileRight=.8); mo.cerrar_pelo((.05 * sin(pi * b), 0)); ab.parent = mo.rig; ab.location = (-.10, -.14, ho + .47); ab.scale = (1.25,) * 3; ab.rotation_euler = (0, .25 * sin(pi * b * 2), 0)
        for i, (s, xx, y, gi, br) in enumerate(G): baila(s, t, i, xx, y, gi, 1.2, br); s.gestos(**SONRISA)
        camara((.32 * sin(t * .5) - .05, -1.95 + .10 * t, 1.36 + .02 * sin(pi * b)), (.03, 0, 1.42), 36, 1.95 - .1 * t, 2.2, .03 * sin(pi * b / 2))
    return f
def audio(g):
    usar(g); q = quinta(); c = QUIEN['cami'](); ce = celular('#bfe3ff', 3); G = gente(4, [(-1.2, 1.9, .3, 'arriba'), (1.05, 1.8, -.3, 'medio'), (-.25, 2.8, .1, 'arriba'), (1.9, 2.8, 3, 'arriba')]); zb = c.j('joint-mouth').z; ho = c.j('joint-l-shoulder').z
    def f(t):
        q(t); c.rig.rotation_euler.z = .22; quieto(c, t, 2, x=pasa(t, [(0, 10), (.6, 3), (2.2, 1), (2.6, -4), (3.8, 2), (4.6, 8)]), y=pasa(t, [(0, 0), (.6, 8), (2.3, 8), (2.7, 14), (4.4, 10)]), z=pasa(t, [(0, 0), (.7, 6), (2.3, 4), (2.6, -8), (3.7, 6), (5.6, 2)]), sx=3); X = c.fk('head') @ c.reposo['head'].inverted()
        oreja(c, ce, X, zb); c.mano('r', X @ V((-.165, -.045, zb + .0)), (-1, -.1, -.9), dedos=(.45, .1, 1), palma=(1, 0, 0), cierre=(.12, .55, .8, .85), pulgar=.5)
        e = mezclar(dict(eyeSquintLeft=.45, eyeSquintRight=.45, browDownLeft=.4, browDownRight=.4, jawOpen=.05), dict(browInnerUp=.3, browOuterUpLeft=.9, browDownRight=.55, eyeSquintRight=.4, mouthLeft=.2), ease((t - 1.9) / .3)); e = mezclar(e, dict(browOuterUpLeft=.9, browOuterUpRight=.2, browDownRight=.6, mouthRight=.5, mouthPressLeft=.5, mouthPressRight=.5, eyeSquintLeft=.35, eyeSquintRight=.5), ease((t - 4.6) / .3))
        expresion(c, t, e, parpadeos=(.4, 2.2, 4.5, 4.85), mira=(pasa(t, [(0, 0), (1, -12), (2.2, -6), (2.5, 8), (3.7, -14), (4.6, -14), (4.9, 14)]), 0)); listo(c, (.02 * sin(t * 2.2), 0))
        for i, (s, xx, y, gi, br) in enumerate(G): baila(s, t, i, xx, y, gi, 1.2, br); s.gestos(**SONRISA)
        camara((.42 - .04 * t, -1.50 + .06 * t, 1.47), (.0, 0, 1.455), 44, 1.52 - .06 * t, 1.7)
    return f
def redormida(g):
    usar(g); q = quinta(); c = QUIEN['cami'](); mo = QUIEN['monica'](); ce = celular('#bfe3ff', 3); c2 = celular('#bfe3ff', 9); G = gente(3, [(-1.6, 2.4, .3, 'arriba'), (.3, 2.9, -.3, 'medio'), (2.0, 2.8, 3, 'arriba')]); zb = c.j('joint-mouth').z
    lona = [simple('lona1', '#7b45e8', .8, sheen=.3), simple('lona2', '#efe9ff', .8, sheen=.3)]; cil((.24, .52, 0), (.24, .52, 2.6), .022, simple('palo', '#e8dcff', .4))
    for i in range(8):
        me = bpy.data.meshes.new('gajo'); a, b = i / 8 * 2 * pi, (i + 1) / 8 * 2 * pi; R0 = .95; me.from_pydata([(0, 0, .62), (R0 * cos(a), R0 * sin(a), 0), (R0 * cos((a + b) / 2) * .97, R0 * sin((a + b) / 2) * .97, .03), (R0 * cos(b), R0 * sin(b), 0)], [], [(0, 1, 2), (0, 2, 3)]); o = bpy.data.objects.new('gajo', me); COL.objects.link(o); me.materials.append(lona[i % 2]); o.location = (.24, .52, 1.98)
    br = luz((.72, .52, 1.32), (.66, .8, 1.5), 0, '#bfe3ff', .1); luz((-.9, -1.6, 1.7), (-.2, 0, 1.4), 16, '#ffd2ae', .6)
    def f(t):
        q(t); c.rig.location = (-.17, .05, -.04); c.rig.rotation_euler.z = -.15; quieto(c, t, 2, x=pasa(t, [(0, 8), (.5, 12), (2.0, 9), (2.3, 2)]), z=pasa(t, [(0, 24), (.4, 6), (2.0, 4), (2.35, 34), (3.4, 30)]), y=-6, sx=9); X = c.fk('head') @ c.reposo['head'].inverted()
        c.mano('r', X @ V((-.05, -.185, zb - .085)), (-.9, .2, -.9), dedos=(.55, .1, .9), palma=(.3, .9, .0), cierre=(.45, .5, .55, .6), pulgar=.3); c.mano('l', X @ V((.075, -.175, zb - .075)), (1, .1, -.8), dedos=(-.45, .15, .95), palma=(-.6, .8, 0), cierre=.2, pulgar=.2); ce.parent = c.rig; ce.matrix_local = X @ M4.Translation((-.012, -.185, zb - .062)) @ Euler((1.25, .1, 0)).to_matrix().to_4x4()
        son = ease((t - 2.0) / .08); expresion(c, t, mezclar(dict(eyeBlinkLeft=.42, eyeBlinkRight=.42, browInnerUp=.6, mouthFrownLeft=.2, mouthFrownRight=.2), {**SUSTO, 'jawOpen': .1}, ease((t - 2.15) / .2)), parpadeos=(.2,), mira=(pasa(t, [(0, 12), (.4, 0), (2.05, 0), (2.25, 20)]), 0), fuerza=.8); listo(c, (0, .01))
        mo.limpiar(); mo.rig.location = (.66, 1.05, .02); mo.rig.rotation_euler.z = 1.9; mo.rotar('spine_01', y=4 * sin(pi * t * GOLPES)); mo.rotar('head', x=pasa(t, [(2.0, -4), (2.5, 16)])); hz = mo.j('joint-mouth').z; mo.mano('r', (-.06, -.33, hz - .22), (-1, .2, -.8), dedos=(.2, -.5, .9), palma=(.1, .9, 0), cierre=.5); mo.mano('l', (.2, -.2, hz - .3), (1, .3, -.5)); mo.gestos(mouthSmileLeft=.5, mouthSmileRight=.5); mo.cerrar_pelo(); c2.parent = mo.rig; c2.location = (-.02, -.34, hz - .15); c2.rotation_euler = (.35, 0, pi)
        pu = son * (.6 + .4 * (sin(t * 22) > 0)); br.data.energy = 9 * pu; bpy.data.materials['pantalla.001'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .1 + 14 * pu
        for i, (s, xx, y, gi, b_) in enumerate(G): baila(s, t, i, xx, y, gi, 1.2, b_); s.gestos(**SONRISA)
        camara((.10, -1.95 + .05 * t, 1.44), (.10, 0, 1.45), 39, pasa(t, [(0, 1.9), (2.1, 1.85), (2.4, 2.0)]), 2.4)
    return f
def ronda(g):
    usar(g); q = quinta(); c = QUIEN['cami'](); ce = celular('#d8b8ff', 3); G = gente(6, [(.72, .80, -.6 + pi, 'arriba'), (-.98, 1.0, 2.6, 'arriba'), (1.35, 1.7, 1.2, 'arriba'), (-1.55, 2.0, -1.2, 'arriba'), (.75, 2.75, -.2, 'arriba'), (-.75, 2.9, .25, 'arriba')]); ab, abrir = abanico(); abrir(1); ab.scale = (1.35,) * 3; manga = QUIEN['monica']()
    def f(t):
        q(t); b = t * GOLPES * 1.0; c.limpiar(); baila(c, t, 0, -.31, 0, 2.55 - .15 * ease(t / 3), .8, None); ho = c.j('joint-l-shoulder').z; c.mano('r', (-.12, -.36, ho + .20), (-1, .1, -.8), dedos=(.2, -.1, 1), palma=(.2, -1, 0), cierre=.5); c.mano('l', (.33, -.12, ho + .32), (1, 0, -.4), dedos=(0, -.1, 1), palma=(0, -1, 0), cierre=.7); ce.parent = c.rig; ce.location = (-.10, -.385, ho + .28); ce.rotation_euler = (-.05, 0, 0); c.rotar('head', z=pasa(t, [(0, 20), (1.2, 62), (2.6, 60), (3.4, 30)])); c.cerrar_pelo((-.08 * cos(pi * b), 0))
        expresion(c, t, {**SONRISA, 'mouthSmileLeft': 1, 'mouthSmileRight': 1, 'jawOpen': .35 + .12 * sin(pi * b * 2), 'eyeSquintLeft': .5, 'eyeSquintRight': .5}, parpadeos=(1.1,), mira=(8, 0))
        manga.limpiar(); sal = abs(sin(pi * b)); manga.rig.location = (.13, 1.30, -.34 + .24 * sal); manga.rig.rotation_euler.z = pi + .5 * sin(pi * b / 2); hm = manga.j('joint-l-shoulder').z; manga.mano('r', (-.16, -.05, hm + .47), (-1, .1, -.2), dedos=(0, 0, 1), palma=(0, 1, 0), cierre=.8, pulgar=.6); manga.mano('l', (.24, -.05, hm + .42), (1, .1, -.2), dedos=(0, 0, 1), palma=(0, -1, 0)); manga.cerrar_pelo((0, .05 * sal)); ab.parent = manga.rig; ab.location = (-.16, -.08, hm + .48); ab.rotation_euler = (0, .35 * sin(pi * b * 2), 0)
        for i, (s, xx, y, gi, br) in enumerate(G): baila(s, t, i, xx, y, gi, 1.4, br); s.gestos(**{**SONRISA, 'jawOpen': .5 * abs(sin(pi * b))})
        camara((-.02 + .06 * t, -1.55, 1.50 + .02 * sin(pi * b)), (.05, 1.2, 1.55), 30, 1.65, 2.8, .04 * sin(pi * b / 2))
    return f
def palido(g):
    usar(g); q = quinta(); n = QUIEN['nico'](); mo = QUIEN['monica'](); c2 = celular('#ffe3f2', 5); ab, abrir = abanico(); G = gente(4, [(-1.2, 1.9, .3, 'arriba'), (1.15, 1.8, -.3, 'medio'), (-.25, 2.8, .1, 'arriba'), (1.9, 2.8, 3, 'arriba')]); hz = n.j('joint-mouth').z; lc = luz((-.22, -.38, 1.42), (.06, 0, 1.55), 0, '#cfe0ff', .12)
    hm = mo.j('joint-l-shoulder').z
    def f(t):
        q(t * (1 if t < 2.6 else 1)); n.rig.location = (.10, 0, 0); n.rig.rotation_euler.z = .1; en = ease((t - .5) / .4)
        quieto(n, t, 5, x=pasa(t, [(.7, 0), (1.2, 10), (2.0, 11), (2.4, 0), (4.6, -2)]), z=pasa(t, [(0, 14), (.9, -14), (2.3, -16), (3.0, 28), (4.0, 28), (4.4, 4)]), y=pasa(t, [(1.8, 0), (2.2, -6), (3, 0)])); z = n.j('joint-pelvis').z; n.mano('l', (.26, -.1, z + .05), (.8, 1, 0)); n.mano('r', (-.28, -.05, z + .05), (-.8, 1, 0))
        e = mezclar(SONRISA, dict(browDownLeft=.3, browDownRight=.3, eyeSquintLeft=.3, eyeSquintRight=.3), ease((t - 1.0) / .3)); e = mezclar(e, {**SUSTO, 'jawOpen': .3, 'mouthStretchLeft': .3, 'mouthStretchRight': .3}, ease((t - 2.0) / .25)); expresion(n, t, e, parpadeos=(.8, 1.9, 2.75), mira=(pasa(t, [(0, 0), (.7, -14), (2.3, -14), (2.7, 16), (4.0, 16), (4.2, 0)]), pasa(t, [(.7, 0), (1.0, -10), (2.2, -10), (2.4, 0)])))
        n.cerrar_pelo(); x = -.62 + .02 * sin(t * 3); mo.limpiar(); mo.rig.location = (-.64, -.62, 0); mo.rig.rotation_euler.z = 2.2; s_ = 1 - en * (1 - ease((t - 3.6) / .4)); mo.mano('r', V((-.05, -.50, hm - .02)) + V((0, .22, -.42)) * s_, (-1, .2, -.8), dedos=(.1, -.6, .8), palma=(.1, .9, 0), cierre=.45, pulgar=.3); mo.mano('l', (.2, -.2, hm - .3), (1, .3, -.5)); mo.cerrar_pelo(); c2.parent = mo.rig; c2.location = V((-.02, -.53, hm + .06)) + V((0, .22, -.42)) * s_; c2.rotation_euler = (.15, 0, 0); c2.rotation_euler.z = pi; lc.data.energy = 5 * (1 - s_)
        ab.location = (0, 0, -20)
        for i, (s, xx, y, gi, br) in enumerate(G): baila(s, t, i, xx, y, gi, 1.2, br); s.gestos(**SONRISA)
        camara((.0, -1.62 + .11 * max(0, t - 1.9), 1.55), (.02, 0, 1.53), 42, 1.60 - .11 * max(0, t - 1.9), 1.8)
    return f
def quienes(g):
    usar(g); m, c, n, mo = pareja(True)
    def f(t):
        m(t); quieto(c, t, 1, z=pasa(t, [(0, 22), (3.4, 24)]), x=-2, y=4); falda(c); expresion(c, t, {**SUSTO, 'jawOpen': .06}, parpadeos=(.3, 2.0), mira=(12, 0))
        no = 9 * sin((t - 1.9) * 9.5) * ease((t - 1.8) / .15) * (1 - ease((t - 2.9) / .3)); quieto(n, t, 5, z=-14 + no, x=1); falda(n); expresion(n, t, {**DURO, 'browInnerUp': .7}, parpadeos=(1.7,), mira=(-16, 0))
        quieto(mo, t, 9, y=pasa(t, [(.3, 0), (1.2, -10), (3, -8)]), x=pasa(t, [(.4, 0), (1.3, 6)]), sx=pasa(t, [(.3, 0), (1.4, 5)])); falda(mo); mo.gestos(mouthSmileLeft=.9, mouthSmileRight=.9)
        for q in (c, n, mo): listo(q, (.03 * sin(t * 2), 0))
        camara((0, -1.62 + .05 * t, 1.17 + traqueteo(t)), (0, 0, 1.03), 34, 1.58 - .05 * t, 1.6)
    return f
def gira(g):
    usar(g); m, c, n, mo = pareja(True)
    def f(t):
        m(t); z = pasa(t, [(0, 10), (.7, 6), (3.5, 50)]); quieto(c, t, 1, z=z, sz=z * .22, x=1); falda(c); expresion(c, t, {**SUSTO, 'jawOpen': pasa(t, [(1.5, .05), (3.4, .2)]), 'mouthStretchLeft': .3, 'mouthStretchRight': .3}, parpadeos=(.55,), mira=(pasa(t, [(0, -4), (.8, 0), (1.4, 22), (3.5, 24)]), 0))
        quieto(n, t, 5, z=pasa(t, [(0, 0), (3.5, 10)]), x=3); falda(n); expresion(n, t, {**DURO, 'eyeBlinkLeft': pasa(t, [(1.6, 0), (2.0, 1)]), 'eyeBlinkRight': pasa(t, [(1.6, 0), (2.0, 1)]), 'browDownLeft': .5, 'browDownRight': .5}, mira=(0, 0)); quieto(mo, t, 9); falda(mo); mo.gestos(mouthSmileLeft=.6, mouthSmileRight=.6)
        for q in (c, n, mo): listo(q, (.02 * sin(t * 2), 0))
        camara((-.22, -1.15 + .07 * t, 1.14 + traqueteo(t)), (-.13, 0, 1.09), 42, pasa(t, [(2.3, 1.05), (3.0, 1.85)]), 1.5)
    return f
def contra(atras=True):
    m = bus(True); mo = QUIEN['monica'](); sentado(mo, 0, .80, 0, -.40); return m, mo
def lentes_a(s, k): s.lentes.location = s.lentes0 + V((0, -.012, -.036)) * k; s.lentes.rotation_euler.x = -.10 * k
def monica(g):
    usar(g); m, mo = contra(); ab, abrir = abanico(); hz = mo.j('joint-mouth').z; luz((.3, -.7, 1.55), (0, .8, 1.2), 7, '#ffdcc4', .4); base = mo.lentes.location.copy(); c = QUIEN['cami'](); sentado(c, -.52, .02, 0)
    def f(t):
        m(t); k = ease((t - .75) / .4); baja = 1 - ease((t - .15) / .35); abrir(1 - .0 * t); quieto(mo, t, 9, x=pasa(t, [(0, -4), (.75, -2), (1.2, 9), (3.8, 7)]), y=pasa(t, [(1.4, 0), (1.9, 7), (3.0, -4), (3.8, 3)])); X = mo.fk('head') @ mo.reposo['head'].inverted()
        mo.lentes.location = base + V((0, -.012, -.031)) * k; expresion(mo, t, mezclar(SONRISA, dict(browOuterUpLeft=.9, browOuterUpRight=.9, browInnerUp=.2, mouthPressLeft=.3, mouthPressRight=.3, eyeSquintLeft=.2, eyeSquintRight=.2), ease((t - .8) / .3)), parpadeos=(1.25, 3.2), mira=(-4, 3))
        mo.mano('l', X @ V((.115, -.125, hz + .055)) + V((.05, -.05, -.4)) * (1 - ease((t - .3) / .35)) + V((.02, -.05, -.35)) * ease((t - 1.35) / .4), (1, .2, -.9), dedos=(-.5, .25, .8), palma=(-.8, .3, 0), cierre=(.35, .6, .7, .8), pulgar=.5)
        pf = V((-.22, -.25, hz - .24)) + V((.10, -.03, .13)) * baja; mo.mano('r', pf + V((0, .02, .0)), (-.9, .2, -.8), dedos=(-.15, -.2, 1), palma=(.2, 1, 0), cierre=.8, pulgar=.6); ab.parent = mo.rig; ab.location = pf + V((0, -.02, .0)); ab.rotation_euler = (.05, -.42 + .20 * sin(t * 9) * (t < 3.9), 0); mo.cerrar_pelo((.02 * sin(t * 2), 0))
        c.limpiar(); c.rotar('head', z=70); c.rig.rotation_euler.z = .5; c.gestos(**SUSTO); c.cerrar_pelo()
        camara((.02, -.70 + .07 * t, 1.26 + traqueteo(t)), (0, .8, 1.17), 58, 1.42 - .07 * t, 1.6)
    return f
def yvos(g):
    usar(g); m = bus(True); c = QUIEN['cami'](); sentado(c, -.31, .02, 2.95, -.13); [setattr(o, 'hide_render', True) for o in S.objects if o.name.startswith('cabezal-0.310.3')]; luz((-.1, 1.5, 1.6), (-.3, 0, 1.15), 22, '#ffdcc4', .6); luz((1.3, .9, 1.5), (-.3, 0, 1.1), 24, '#ffb066', .4)
    def f(t):
        m(-t); quieto(c, t, 1, x=pasa(t, [(0, 0), (.45, -8), (.8, 5), (1.9, 0)]), z=6, y=pasa(t, [(.3, 0), (.8, -5)]), sx=pasa(t, [(.3, 0), (.6, 6)])); z = c.j('joint-mouth').z; k = ease((t - .35) / .25); c.mano('l', V((.2, -.2, z - .55)).lerp(V((.17, -.30, z - .25)), k), (1, .2, -.8), dedos=(-.05, -1, .1), palma=(0, 0, -1), cierre=.3); c.mano('r', V((-.2, -.2, z - .55)).lerp(V((-.17, -.30, z - .25)), k), (-1, .2, -.8), dedos=(.05, -1, .1), palma=(0, 0, -1), cierre=.3)
        expresion(c, t, {**SUSTO, 'eyeWideLeft': 1, 'eyeWideRight': 1, 'browInnerUp': 1., 'jawOpen': pasa(t, [(0, .42), (.4, .2), (1.2, .5)])}, parpadeos=(.2,), fuerza=1.3); listo(c, (.02 * sin(t * 2), 0)); camara((-.16, 1.36 - .08 * t, 1.50 + traqueteo(t)), (-.29, 0, 1.37), 40, 1.24 - .08 * t, 1.8)
    return f
def palabra(g):
    usar(g); m, mo = contra(); ab, abrir = abanico(); hz = mo.j('joint-mouth').z; luz((.3, -.7, 1.55), (0, .8, 1.2), 7, '#ffdcc4', .4); mo.lentes.location = mo.lentes.location + V((0, -.012, -.031))
    def f(t):
        m(t); k = 1 - ease((t - .28) / .12); abrir(max(.03, k)); quieto(mo, t, 9, x=pasa(t, [(0, 4), (.4, 0), (.8, 8), (3, 6)]), y=pasa(t, [(.6, 0), (1.2, -8), (3.0, -5)]), z=pasa(t, [(.4, 0), (1., 7), (3, 5)]), sx=pasa(t, [(.5, 0), (1.2, 4)])); X = mo.fk('head') @ mo.reposo['head'].inverted()
        expresion(mo, t, mezclar(dict(browDownLeft=.3, browDownRight=.3, eyeSquintLeft=.4, eyeSquintRight=.4), {**SONRISA, 'browOuterUpLeft': .8, 'mouthPressLeft': .4, 'mouthPressRight': .4}, ease((t - 2.5) / .3)), parpadeos=(.35, 2.4), mira=(-3, 4)); pf = V((-.17, -.27, hz - .15)).lerp(V((-.085, -.25, hz - .27)), ease((t - .5) / .35)); mo.mano('r', pf, (-.9, .2, -.8), dedos=(.05, -.2, 1), palma=(.2, 1, 0), cierre=.8, pulgar=.6); mo.mano('l', (.15, -.3, mo.j('joint-pelvis').z + .1), (.9, .5, -.3)); ab.parent = mo.rig; ab.location = pf + V((0, -.02, -.02)); ab.rotation_euler = (.05, pasa(t, [(0, -.4), (.8, 0)]), 0); mo.cerrar_pelo((.02 * sin(t * 2), 0)); camara((.02, -.50 + .04 * t, 1.26 + traqueteo(t)), (0, .74, 1.16), 56, 1.18 - .05 * t, 1.6)
    return f
def roberto(g):
    usar(g); m, c, n, mo = pareja(True); ro = QUIEN['roberto'](); fl = flamenco(); ho = ro.j('joint-neck').z; mo.lentes.location = mo.lentes.location + V((0, -.012, -.031)); luz((-.2, -.2, 1.95), (0, 1.5, 1.4), 16, '#ffe0c8', .4)
    def f(t):
        m(t); su = ease((t - .35) / .4); gr = ease((t - 2.55) / .12); sentado(ro, .0, 1.62, 0, -.72 + .60 * su); quieto(ro, t, 12, x=pasa(t, [(0, 0), (1, 5), (2.5, 3), (2.7, -8)]), y=pasa(t, [(.9, 0), (1.5, 12), (2.4, 9), (2.7, 0)])); expresion(ro, t, mezclar({**SONRISA, 'browOuterUpLeft': .7, 'browInnerUp': .5}, {**SUSTO, 'jawOpen': 1.}, gr), parpadeos=(.9, 2.3), mira=(0, -3)); ro.mano('l', (.33, -.30, ho - .1), (1, .3, -.5), dedos=(-.4, -.6, .3), palma=(0, 0, -1), cierre=.4); ro.mano('r', (-.33, -.30, ho - .1), (-1, .3, -.5), dedos=(.4, -.6, .3), palma=(0, 0, -1), cierre=.4); ro.cerrar_pelo(); fl.parent = ro.rig; fl.location = (0, .0, ho - .055); fl.scale = (.95,) * 3; fl.rotation_euler = (.10, 0, .35 + .1 * sin(t * 2))
        g_ = {**SUSTO, 'eyeWideLeft': 1, 'eyeWideRight': 1, 'jawOpen': 1., 'mouthStretchLeft': .3, 'mouthStretchRight': .3}; tem = .8 * sin(t * 60) * gr
        quieto(mo, t, 9, z=pasa(t, [(1.6, 0), (2.3, 40), (2.55, 40), (2.75, 8)]) + tem, x=pasa(t, [(.6, 6), (1.2, -2), (2.6, -8)])); falda(mo); expresion(mo, t, mezclar(mezclar(SONRISA, DURO, ease((t - 1.2) / .15)), g_, gr), parpadeos=(1.5,), mira=(pasa(t, [(1.2, 0), (1.5, 18), (2.6, 0)]), 0))
        quieto(c, t, 1, z=pasa(t, [(0, 58), (1.4, 58), (2.5, 50), (2.75, 6)]) + tem, x=-6 * gr); expresion(c, t, mezclar(DURO, g_, gr), parpadeos=(1.7,), mira=(pasa(t, [(2.4, 14), (2.7, 0)]), 0)); quieto(n, t, 5, z=pasa(t, [(0, 0), (1.2, 0), (2.2, -30), (2.55, -30), (2.75, -5)]) + tem, x=-6 * gr); expresion(n, t, mezclar(DURO, g_, gr), mira=(pasa(t, [(1.1, 0), (1.4, -18), (2.7, 0)]), 0))
        for p, h in ((c, 1), (n, 1)):
            z = p.j('joint-mouth').z; falda(p)
            if gr > 0:
                for l, sg in (('l', 1), ('r', -1)): X = p.fk('head') @ p.reposo['head'].inverted(); p.mano(l, V((sg * .12, -.34, p.j('joint-pelvis').z + .06)).lerp(X @ V((sg * .125, -.05, z - .005)), gr), (sg, .1, -.8), dedos=(sg * -.12, -.05, 1), palma=(-sg, .3, 0), cierre=.12)
        for q in (c, n, mo): listo(q, (.02 * sin(t * 2), 0))
        camara((0 + .006 * sin(t * 70) * gr, -1.86 + .10 * ease((t - 2.5) / .2), 1.27 + traqueteo(t)), (0, 0, 1.17), 38, pasa(t, [(0, 1.9), (.4, 1.9), (.9, 3.2), (2.4, 3.1), (2.6, 2.1)]), pasa(t, [(0, 2.), (2.4, 2.), (2.6, 4.)]))
    return f
ESCENAS = {k: v for k, v in list(globals().items()) if callable(v)}
