"""Historia 3D "Voy un rato y me vuelvo", hecha con Blender (paquete bpy, instalado fuera del proyecto).
Uso: python rato.py <escena A-E> <ancho> <alto> <muestras> <carpeta> [cuadros: desde:hasta:paso | lista con comas]
30 fps y 100 BPM: un golpe = 18 cuadros. Las duraciones son las de src/historia3d/Rato.tsx."""
import bpy, math, random, sys, os, time
from mathutils import Vector as V, Euler
ESC,W,H,SPP,OUT=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]
DURA=dict(A=90,B=72,C=72,D=90,E=108); pi=math.pi; sin,cos=math.sin,math.cos
random.seed(16); bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; C=bpy.context
PISO=-1.12; Z=3.55
def hexa(h):
    c=[int(h[i:i+2],16)/255 for i in(1,3,5)]; return tuple((x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
def mat(n,c,r=.5,sss=0,em=0,metal=0,coat=0,trans=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; I=m.node_tree.nodes['Principled BSDF'].inputs
    I['Base Color'].default_value=hexa(c); I['Roughness'].default_value=r; I['Metallic'].default_value=metal
    I['Subsurface Weight'].default_value=sss; I['Subsurface Radius'].default_value=(.35,.12,.06); I['Subsurface Scale'].default_value=.18
    I['Coat Weight'].default_value=coat; I['Transmission Weight'].default_value=trans
    if em: I['Emission Color'].default_value=hexa(c); I['Emission Strength'].default_value=em
    return m
def entrada(m,k): return m.node_tree.nodes['Principled BSDF'].inputs[k]
M=dict(skin=mat('piel','#c98465',.42,.35),skin2=mat('piel2','#dc9f80',.42,.35),hair=mat('pelo','#1d0f22',.5),hair2=mat('pelo2','#3a1a2c',.38),beard=mat('barba','#24131f',.75),
 shirt=mat('camisa','#5b2fd0',.6),star=mat('estrella','#e4dcff',.5),short=mat('short','#171028',.7),white=mat('blanco','#f7f4ff',.12,coat=1),black=mat('negro','#050308',.08,coat=1),
 iris=mat('iris','#5a2f17',.2,coat=1),iris2=mat('iris2','#2f5a35',.2,coat=1),brillo=mat('brillo','#ffffff',.1,em=3),gold=mat('plata','#e8e2ff',.18,metal=1),lens=mat('lente','#7a45f5',.06,metal=.6,coat=1),
 cup=mat('vaso','#a57bff',.12,trans=.5,coat=1),drink=mat('trago','#ff8a3c',.15,trans=.3),teeth=mat('dientes','#ffffff',.25),mouth=mat('boca','#3a0a18',.6),tongue=mat('lengua','#c8475f',.4,.2),
 lips=mat('labios','#b8425c',.35,.2),top=mat('top','#b79bff',.55),short2=mat('short2','#efeaff',.65),shoe=mat('zapa','#f4f0ff',.45),sole=mat('suela','#8b5cf6',.5),violet=mat('violeta','#8b5cf6',.45),cyan=mat('celeste','#38c6ff',.45),orange=mat('naranja','#ff8a4c',.45))
# ── formas
def ob(o,m,smooth=True):
    o.data.materials.append(M[m] if isinstance(m,str) else m)
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    return o
def esf(l,s,m,rot=(0,0,0),seg=40):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=seg//2,location=l,rotation=rot); o=C.object; o.scale=s if hasattr(s,'__len__') else (s,)*3; return ob(o,m)
def caja(l,s,m,bis=.05,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=l,rotation=rot); o=C.object; o.scale=s
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bis: b=o.modifiers.new('b','BEVEL'); b.width=bis; b.segments=4
    return ob(o,m,False)
def tubo(pts,rs,m,res=10):
    cu=bpy.data.curves.new('t','CURVE'); cu.dimensions='3D'; cu.bevel_depth=1; cu.bevel_resolution=res; cu.resolution_u=14; cu.use_fill_caps=True
    sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
    for b,p,r in zip(sp.bezier_points,pts,rs): b.co=p; b.radius=r; b.handle_left_type=b.handle_right_type='AUTO'
    o=bpy.data.objects.new('t',cu); S.collection.objects.link(o); cu.materials.append(M[m]); return o
def malla(vs,fs,m,loc=(0,0,0)):
    me=bpy.data.meshes.new('m'); me.from_pydata(vs,[],fs); o=bpy.data.objects.new('m',me); S.collection.objects.link(o); o.location=loc; return ob(o,m)
def perfil(pts,m,loc,seg=48):
    vs=[(r*cos(2*pi*k/seg),r*sin(2*pi*k/seg),z) for r,z in pts for k in range(seg)]
    return malla(vs,[(i*seg+k,i*seg+(k+1)%seg,(i+1)*seg+(k+1)%seg,(i+1)*seg+k) for i in range(len(pts)-1) for k in range(seg)],m,loc)
def toro(l,R,r,m,rot=(0,0,0),a=48,b=14):
    bpy.ops.mesh.primitive_torus_add(location=l,rotation=rot,major_radius=R,minor_radius=r,major_segments=a,minor_segments=b); return ob(C.object,m)
def est(c,n,r,m,g=.03):
    o=malla([((r if k%2==0 else r*.3)*cos(k*pi/4),(r if k%2==0 else r*.3)*sin(k*pi/4),0) for k in range(8)],[tuple(range(8))],m,c)
    for p in o.data.polygons: p.use_smooth=False
    o.rotation_euler=V(n).to_track_quat('Z','Y').to_euler(); s=o.modifiers.new('s','SOLIDIFY'); s.thickness=g; s.offset=0; return o
def elegir(os):
    bpy.ops.object.select_all(action='DESELECT')
    for o in os: o.select_set(True)
    C.view_layer.objects.active=os[0]
def juntar(os):
    elegir(os); bpy.ops.object.convert(target='MESH'); os=list(C.selected_objects); elegir(os)
    if len(os)>1: bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    return C.object
def fundir(os,m,vox,it=14):
    o=juntar(os); r=o.modifiers.new('r','REMESH'); r.mode='VOXEL'; r.voxel_size=vox; r.use_smooth_shade=True
    s=o.modifiers.new('s','SMOOTH'); s.factor=.6; s.iterations=it; o.data.materials.clear(); o.data.materials.append(M[m]); return o
def vacio(l,padre=None):
    e=bpy.data.objects.new('e',None); S.collection.objects.link(e); e.location=l; C.view_layer.update()
    if padre: colgar([e],padre)
    return e
def colgar(os,padre):
    C.view_layer.update()
    for o in os: o.parent=padre; o.matrix_parent_inverse=padre.matrix_world.inverted()
    C.view_layer.update()
def grupo(os,padre):
    """Junta las piezas en una sola malla y la cuelga del vacío."""
    o=juntar(os); colgar([o],padre); return o
def ik(a,b,l1,l2,polo):
    d=b-a; L=min(max(d.length,.05),(l1+l2)*.999); u=d.normalized(); x=(l1*l1-l2*l2+L*L)/(2*L); h=math.sqrt(max(0,l1*l1-x*x))
    p=(V(polo)-u*V(polo).dot(u)); p=p.normalized() if p.length>1e-4 else V((0,0,-1)); return a+u*x+p*h, a+u*L
def mover(cu,pts):
    for b,p in zip(cu.data.splines[0].bezier_points,pts): b.co=p
def ver(o,si):
    o.hide_render=not si
    for h in o.children: ver(h,si)

# ── persona articulada. Frente = -Y, mirando a cámara
class Persona:
    def __init__(s,chica=False):
        s.chica=chica; sk='skin2' if chica else 'skin'; pe='hair2' if chica else 'hair'; s.sk=sk; an=.62 if chica else .78; s.an=an
        s.root=vacio((0,0,0)); s.T=vacio((0,.05,.75),s.root); s.Hd=vacio((0,.05,2.45),s.T); s.glas=None
        # cabeza
        j=.86 if chica else 1
        cab=[esf((0,0,Z+.12),(.98,.92,.96),sk),esf((0,-.1,Z-.42),(.8*j,.74,.62*(.93 if chica else 1)),sk),esf((-.5,-.42,Z-.24),.35,sk),esf((.5,-.42,Z-.24),.35,sk),esf((-.98,.05,Z-.05),(.14,.2,.27),sk),esf((.98,.05,Z-.05),(.14,.2,.27),sk)]
        partes=[fundir(cab,sk,.045)]
        n=.72 if chica else 1
        partes.append(fundir([esf((0,-.99,Z-.1),(.17*n,.17*n,.15*n),sk),esf((-.12*n,-.93,Z-.13),.09*n,sk),esf((.12*n,-.93,Z-.13),.09*n,sk),esf((0,-.9,Z+.05),(.1*n,.12,.22),sk)],sk,.022))
        s.ojos=[];s.parp=[];s.ceja=[]
        for x in(-.36,.36):
            sg=1 if x>0 else -1; c=V((x,-.68,Z+.2)); e=vacio(c,s.Hd); partes.append(esf(c,(.29,.27,.31),'white'))
            grupo([esf(c+V((0,-.205,0)),(.17,.08,.175),'iris2' if chica else 'iris'),esf(c+V((0,-.25,0)),(.095,.045,.098),'black'),esf(c+V((.055,-.287,.075)),.03,'brillo')],e); s.ojos.append(e)
            p=vacio(c,s.Hd); hemi=perfil([(.325*cos(a),.325*sin(a)) for a in [k*pi/2/14 for k in range(15)]],sk,c); so=hemi.modifiers.new('s','SOLIDIFY'); so.thickness=.02; lst=[hemi]
            if chica:
                for k in range(6): a=(-pi/2)+sg*(.1+k*.17); d=V((cos(a),sin(a),0)); lst.append(tubo([c+d*.32,c+d*.41+V((0,0,.03)),c+d*.47+V((0,0,.09))],[.022,.017,.006],'black',4))
            grupo(lst,p); s.parp.append(p)
            q=vacio((x,-.9,Z+.7),s.Hd); g=.6 if chica else 1
            grupo([tubo([(x-sg*.22,-.93,Z+.67),(x+sg*.04,-.93,Z+.76),(x+sg*.3,-.77,Z+.66)],[.05*g,.072*g,.03*g],pe)],q); s.ceja.append(q)
        if not chica:
            bar=[]
            for i in range(230):
                a=random.uniform(-1.25,1.25); b=random.uniform(-1.12,-.36)
                if (abs(a)<.5 and b>-.7) or (b>-.5 and abs(a)<.98): continue
                bar.append(esf((sin(a)*cos(b)*.9,-cos(a)*cos(b)*.9-.05,Z-.12+sin(b)*.95),random.uniform(.1,.13),'beard',seg=16))
            for k in range(15): t=(k-7)/7; bar.append(esf((t*.37,-.905+.14*t*t,Z-.285-.07*abs(t)),(.07,.075,.055),'beard',seg=16))
            partes.append(fundir(bar,'beard',.024,9))
            for i in range(330):
                a=random.uniform(0,2*pi); b=random.uniform(0,1.5); p=V((cos(a)*cos(b),sin(a)*cos(b),sin(b)))
                if p.y<-.3 and p.z<.66: continue
                r=random.uniform(.12,.2); partes.append(toro((p.x*1.02,p.y*.98+.05,Z+.2+p.z*.98),r*.62,r*.46,pe,(random.random()*6,random.random()*6,0),14,8))
            partes.append(esf((0,.13,Z+.22),(1.0,.9,.94),pe))
        else:
            partes.append(esf((0,.16,Z+.2),(1.06,.93,1.0),pe))
            for k in range(26):  # pelo largo, en mechones
                a=-.18+k/25*(pi+.36); x,y=cos(a),sin(a); w=random.uniform(-.06,.06)
                partes.append(tubo([(x*.25,.1+y*.2,Z+1.12),(x*.98,.1+y*.86,Z+.55),(x*1.12,.14+y*.92,Z-.45),(x*(1.0+w),.2+y*.8,Z-1.35),(x*.93+w,.16+y*.72,Z-1.95+random.random()*.25)],[.12,.19,.2,.18,.05],pe,6))
            for k in range(9):   # flequillo al costado
                t=k/8; partes.append(tubo([(.12,-.25,Z+1.13),(.2-1.0*t,-.86+.42*t*t,Z+.94-.06*t),(.12-1.12*t,-.9+.72*t*t,Z+.72-.5*t*t)],[.1,.15,.07],pe,6))
                if k<6: partes.append(tubo([(.1,-.25,Z+1.13),(.35+.5*t,-.72+.4*t,Z+.95-.1*t),(.62+.42*t,-.66+.5*t,Z+.55-.3*t)],[.1,.15,.08],pe,6))
        grupo(partes,s.Hd)
        # boca: se abre y se cierra escalando
        s.B=vacio((0,-.82,Z-.5),s.Hd); k=.8 if chica else 1; bz=.03 if chica else 0
        grupo([esf((0,-.79,Z-.52),(.33*k,.17,.19),'mouth'),esf((0,-.89,Z-.425),(.27*k,.07,.065),'teeth'),esf((0,-.87,Z-.63),(.18*k,.08,.07),'tongue')]+([toro((0,-.86,Z-.52),.29,.03,'lips',(pi/2,0,0),40,10)] if chica else []),s.B)
        s.Bc=vacio((0,-.9,Z-.48),s.Hd); y=-.9
        grupo([tubo([(-.24*k,y+.05,Z-.45),(0,y-.03,Z-.51),(.26*k,y+.05,Z-.42)],[.022,.04 if chica else .032,.022],'lips' if chica else 'mouth')],s.Bc)
        # anteojos
        s.G=vacio((0,-1.0,Z+.2),s.Hd); g=[]
        for x in(-.38,.38):
            g.append(esf((x,-1.0,Z+.2),(.35,.06,.29),'lens')); t=toro((x,-1.0,Z+.2),.335,.036,'black',(pi/2,0,0)); t.scale=(1.05,.86,1); g.append(t)
        g+=[tubo([(-.08,-1.03,Z+.24),(.08,-1.03,Z+.24)],[.03,.03],'black'),tubo([(-.72,-.98,Z+.25),(-1.02,-.5,Z+.25),(-1.04,0,Z+.2)],[.03]*3,'black'),tubo([(.72,-.98,Z+.25),(1.02,-.5,Z+.25),(1.04,0,Z+.2)],[.03]*3,'black')]
        grupo(g,s.G)
        # torso
        cu=[tubo([(0,.05,2.15),(0,.05,2.75)],[.27 if chica else .31,.27 if chica else .31],sk)]
        if chica:
            cu.append(fundir([esf((0,.05,2.02),(.68,.38,.3),sk),esf((0,.03,1.8),(.55,.38,.4),sk)],sk,.045))
            cu.append(fundir([esf((0,.03,1.72),(.6,.45,.42),'top'),esf((0,.05,1.25),(.52,.42,.55),'top')],'top',.045))
            for q in(-1,1): cu.append(tubo([(q*.32,-.33,1.95),(q*.36,-.2,2.26),(q*.36,.2,2.24)],[.06]*3,'top'))
            cu.append(est((0,-.45,1.62),(0,-1,.05),.2,'white',.05)); cu.append(fundir([esf((0,.05,.8),(.62,.46,.42),'short2')],'short2',.05))
        else:
            cu.append(fundir([esf((0,.05,1.55),(.72,.46,.8),'shirt'),esf((0,.05,2.0),(.86,.44,.36),'shirt'),esf((0,.05,1.05),(.68,.47,.4),'shirt')],'shirt',.045)); cu.append(esf((0,-.12,2.03),(.27,.36,.42),sk))
            for q in(-1,1): cu.append(tubo([(q*.13,-.42,2.4),(q*.3,-.5,2.16),(q*.08,-.5,1.74)],[.05,.075,.03],'shirt'))
            for x,z,r in((-.42,1.9,.13),(.44,1.62,.14),(-.3,1.45,.11),(.27,1.22,.1),(-.52,1.18,.12),(0,1.36,.08),(.5,2.02,.09)): cu.append(est((x,-.46*math.sqrt(max(.02,1-(x/.76)**2))-.035,z),(x*.9,-1,.05),r,'star'))
            for k in range(25): t=(k-12)/12; cu.append(esf((t*.24,-.43-.06*(1-t*t),2.32-.36*(1-t*t)),.021,'gold',seg=10))
            cu.append(est((0,-.53,1.93),(0,-1,0),.09,'gold')); cu.append(fundir([esf((0,.05,.78),(.7,.48,.42),'short')],'short',.05))
        grupo(cu,s.T)
        # brazos y piernas: curvas que se recalculan en cada cuadro
        s.br=[];s.mano=[];s.pi=[];s.pie=[]
        for q in(-1,1):
            ma=tubo([(0,0,0),(0,0,.4),(0,0,.8)],[.2,.24,.27] if not chica else [.17,.16,.15],'shirt' if not chica else sk); an_=tubo([(0,0,0),(0,0,.3),(0,0,.6),(0,0,.9)],[.17,.17,.16,.13] if not chica else [.15,.14,.13,.105],sk); colgar([ma,an_],s.T); s.br.append((ma,an_))
            e=vacio((0,0,0),s.T); r=1 if not chica else .86; tipos={}
            for t in('abierta','puno','vaso','abanico','dedo'):
                g=vacio((0,0,0)); f=[esf((0,0,.06),(.2*r,.16*r,.2*r),sk)]
                if t=='abierta':
                    for a in(-.42,-.14,.14,.42): f.append(tubo([(a*.33,0,.14),(a*.62,-.01,.34),(a*.85,-.03,.5-.05*abs(a))],[.068*r,.066*r,.052*r],sk,6))
                    f.append(tubo([(-q*.12,-.03,.02),(-q*.27,-.06,.12),(-q*.34,-.07,.25)],[.075*r,.07*r,.052*r],sk,6))
                elif t=='dedo':
                    f.append(tubo([(0,-.04,.14),(0,-.05,.36),(0,-.05,.56)],[.075*r,.072*r,.055*r],sk,6))
                    for a in(-.09,.04,.13): f.append(tubo([(a,-.02,.2),(a,-.17,.22),(a,-.18,.06)],[.062*r]*3,sk,6))
                else:
                    for i in range(4): f.append(tubo([(q*-.13,-.04,.2-i*.1),(q*-.1,-.24,.2-i*.1),(q*.12,-.24,.19-i*.1),(q*.15,-.08,.18-i*.1)],[.062*r]*4,sk,6))
                    if t=='vaso':
                        cz=V((0,-.12,-.26)); f+=[perfil([(0,0),(.17,0),(.19,.02),(.255,.68),(.265,.7),(.24,.7),(.18,.05),(0,.05)],'cup',cz),perfil([(0,.06),(.17,.06),(.225,.56),(0,.56)],'drink',cz),tubo([cz+V((0,0,.1)),cz+V((.16,.02,1.0)),cz+V((.28,.02,1.04))],[.03]*3,'white',5)]
                    if t=='abanico':
                        for i in range(9):
                            a=(i-4)*.27; vs=[(.05*cos(a+w)+x*sin(a+w),-.12+.012*(i%2),x*cos(a+w)) for x,w in((.1,-.05),(1.05,-.14),(1.1,0),(1.05,.14),(.1,.05))]; bl=malla(vs,[(0,1,2,3,4)],'violet' if i%2 else 'white'); so=bl.modifiers.new('s','SOLIDIFY'); so.thickness=.025; f.append(bl)
                colgar([juntar(f)],g); g.parent=e; tipos[t]=g
            s.mano.append((e,tipos))
            mu=tubo([(0,0,0),(0,0,.4),(0,0,.8)],[.33,.33,.34] if not chica else [.29,.28,.28],'short' if not chica else 'short2'); ca=tubo([(0,0,0),(0,0,.4),(0,0,.8)],[.19,.19,.13] if not chica else [.18,.17,.11],sk); colgar([mu,ca],s.root); s.pi.append((mu,ca))
            p=vacio((0,0,0),s.root); z=juntar([fundir([esf((0,-.14,-.08),(.2,.38,.17),'shoe'),esf((0,.08,.03),(.19,.2,.2),'shoe')],'shoe',.03),esf((0,-.12,-.2),(.215,.4,.075),'sole')]); z.parent=p; s.pie.append(p)
        ver(s.root,True)
    def pose(s,pos=(0,0,0),giro=0,sube=0,torso=(0,0,0),cab=(0,0,0),manos=((-1.05,-.35,1.0),(1.05,-.35,1.0)),tipo=('puno','puno'),pies=((-.36,0),(.36,0)),alza=(0,0),boca=0,sonrie=True,parp=.75,mira=(0,0),cejas=(0,0),lentes='arriba',polo=(.5,.75,-.6)):
        s.root.location=pos; s.root.rotation_euler=(0,0,giro); s.T.location=(0,.05,.75+sube); s.T.rotation_euler=torso; s.Hd.rotation_euler=cab
        a=max(boca,.02); # lo que no se usa se achica a nada: si se oculta, Cycles lo dibuja un cuadro en el lugar equivocado
        ab=boca>.12; s.B.scale=(1-.22*max(0,a-.9),1,a) if ab else (1e-4,)*3; s.Bc.scale=(1e-4,)*3 if ab else (1,1,1 if sonrie else -.35)
        for i,e in enumerate(s.ojos): e.rotation_euler=(mira[1],0,mira[0])
        for i,p in enumerate(s.parp): p.rotation_euler=(-parp,0,0)
        for i,c in enumerate(s.ceja): q=-1 if i==0 else 1; c.location=(q*.36,-.9,Z+.7+cejas[0]); c.rotation_euler=(0,q*cejas[1],0)
        if lentes=='ojos': s.G.location=(0,-1.0,Z+.2); s.G.rotation_euler=(0,0,0)
        else: s.G.location=(0,-.8,Z+1.02+(.06 if s.chica else 0)); s.G.rotation_euler=(-.72,0,0)
        for i,q in enumerate((-1,1)):
            h=V((q*s.an,.05,2.06)); obj=V(manos[i]); c,m=ik(h,obj,.86,.84,(q*polo[0],polo[1],polo[2])); ma,an_=s.br[i]
            mover(ma,[h,h.lerp(c,.45),h.lerp(c,.86 if not s.chica else .98)]); mover(an_,[h.lerp(c,.7),c.lerp(h,.12)*.5+c.lerp(m,.12)*.5,c.lerp(m,.5),m])
            e,t=s.mano[i]; e.location=m
            for k,g in t.items(): g.scale=(1,1,1) if k==tipo[i] else (1e-4,)*3
            t[tipo[i]].rotation_euler=(0,0,0) if tipo[i]=='vaso' else (m-c).to_track_quat('Z','Y').to_euler()
            R=Euler(torso).to_matrix(); hp=V((0,.05,.75+sube))+R@(V((q*.33,.05,.62))-V((0,.05,.75))); pie=V((pies[i][0],pies[i][1],PISO+.27+alza[i])); k,pf=ik(hp,pie,.78,.8,(q*.35,-1,0)); mu,ca=s.pi[i]
            mover(mu,[hp,hp.lerp(k,.5),k.lerp(hp,.0 if not s.chica else .45)]); mover(ca,[hp.lerp(k,.6),k,pf]); s.pie[i].location=pf+V((0,0,.0)); s.pie[i].rotation_euler=(alza[i]*.9,0,q*.22)

# ── gente del fondo: una malla por modelo, repetida
def modelo(i):
    col=['violet','star','cyan','orange','top'][i%5]; sk='skin' if i%2 else 'skin2'; pe='hair' if i%3 else 'hair2'
    f=[esf((0,0,1.35),(.6,.42,.95),col,seg=20),esf((0,-.02,Z-.45),.78,sk,seg=24),esf((0,.1,Z-.28),(.84,.8,.82),pe,seg=20)]
    if i%3==0: f+=[tubo([(q*.62,.2,Z-.1),(q*.78,.22,2.4),(q*.7,.2,1.6)],[.25,.24,.08],pe,5) for q in(-1,1)]
    if i%3==1: f+=[esf((0,-.24,Z-.82),(.56,.52,.36),'beard',seg=16)]
    for q in(-1,1): f+=[esf((q*.27,-.71,Z-.33),(.13,.07,.16),'white',seg=14),esf((q*.27,-.77,Z-.33),(.07,.04,.09),'black',seg=12),tubo([(q*.5,0,1.95),(q*.95,-.1,2.3),(q*(.8+.12*(i%3)),-.2,3.35)],[.17,.15,.13],sk,5),esf((q*(.8+.12*(i%3)),-.2,3.5),.19,sk,seg=14),tubo([(q*.25,0,.7),(q*.28,0,-.2),(q*.28,0,PISO+.2)],[.26,.2,.14],'short',5)]
    f.append(esf((0,-.72,Z-.76),(.2,.09,.1),'teeth',seg=14)); o=juntar(f); o.hide_render=True; return o.data
class Gente:
    def __init__(s,ls):
        ms=[modelo(i) for i in range(6)]; s.g=[]
        for i,(x,y,z,e) in enumerate(ls): o=bpy.data.objects.new('g',ms[i%6]); S.collection.objects.link(o); s.g.append((o,x,y,z,e,random.random()*.35,random.uniform(-.3,.3)))
    def baila(s,b,fuerza=1):
        for o,x,y,z,e,fa,g in s.g:
            v=sin(pi*(b+fa)); o.location=(x+v*.08,y,z+PISO*(e-1)*-1+abs(sin(pi*(b+fa)))*.28*fuerza); o.rotation_euler=(0,v*.11*fuerza,g+x*-.04); o.scale=(e,)*3

# ── lugar
def bombitas():
    amb=mat('foco','#ffb066',.5,em=24); ca=mat('cable','#0a0514',.8); M['amb']=amb; M['cable']=ca; os=[]
    for x0,y0,z0,x1,y1,z1 in((-9,3,6.6,0,9,7.6),(0,9,7.6,9,3,6.6),(-9,10,7.4,9,10,7.4),(-9,6,6.4,9,8,7.2)):
        n=15; pts=[V((x0+(x1-x0)*t,y0+(y1-y0)*t,z0+(z1-z0)*t-1.1*sin(pi*t))) for t in [k/(n-1) for k in range(n)]]; os.append(tubo(pts,[.022]*n,'cable',3))
        for p in pts[1:-1]: os.append(esf(p+V((0,0,-.13)),.1,'amb',seg=12))
    return juntar(os)
def arboles(oscuro=True):
    M['copa']=mat('copa','#1f3b4a' if oscuro else '#3f7d4c',.8); M['tronco']=mat('tronco','#2a1a2c',.8); os=[]
    for x,y,e in((-9.5,14,1.25),(-6.4,17,1),(9.2,14,1.3),(6.6,17.5,1.05),(-13,11,1.5),(13,11,1.4)):
        os.append(tubo([(x,y,PISO),(x,y,3*e)],[.3*e,.22*e],'tronco'))
        for i in range(7): os.append(esf((x+random.uniform(-1.3,1.3)*e,y+random.uniform(-.8,.8),4.2*e+random.uniform(-.9,1.4)*e),random.uniform(1.1,1.6)*e,'copa',seg=20))
    return juntar(os)
AGUA=None
def pileta(cx,cy,rx,ry,noche=True):
    global AGUA
    M['deck']=d=mat('deck','#4a2f86' if noche else '#c9a58f',.45); nt=d.node_tree; br=nt.nodes.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value=.55; br.offset=0; br.inputs['Color1'].default_value=hexa('#43297d' if noche else '#d8b49c'); br.inputs['Color2'].default_value=hexa('#50358f' if noche else '#cfa88f'); br.inputs['Mortar'].default_value=hexa('#241048' if noche else '#9c7666'); br.inputs['Mortar Size'].default_value=.012; br.inputs['Row Height'].default_value=.5
    tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'],br.inputs['Vector']); nt.links.new(br.outputs['Color'],d.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    M['agua']=a=mat('agua','#1c6dff' if noche else '#35a9d8',.05,em=.75 if noche else .12); nt=a.node_tree; no=nt.nodes.new('ShaderNodeTexNoise'); no.noise_dimensions='4D'; no.inputs['Scale'].default_value=1.5; bu=nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.35; bu.inputs['Distance'].default_value=.4
    tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'],no.inputs['Vector']); nt.links.new(no.outputs['Fac'] if 'Fac' in no.outputs else no.outputs[0],bu.inputs['Height']); nt.links.new(bu.outputs['Normal'],nt.nodes['Principled BSDF'].inputs['Normal']); AGUA=no
    malla([(-40,-14,PISO),(40,-14,PISO),(40,60,PISO),(-40,60,PISO)],[(0,1,2,3)],'deck')
    n=72; bo=[(cx+rx*abs(cos(t))**.6*(1 if cos(t)>0 else -1),cy+ry*abs(sin(t))**.6*(1 if sin(t)>0 else -1)) for t in [2*pi*k/n for k in range(n)]]
    malla([(x,y,PISO+.03) for x,y in bo],[tuple(range(n))],'agua'); cu=tubo([(x,y,PISO+.05) for x,y in bo],[.2]*n,'white',5); cu.data.splines[0].use_cyclic_u=True
def escenario():
    M['led']=mat('led','#3a12b0',.5,em=.6); M['ledstar']=mat('ledstar','#f1edfa',.5,em=5); os=[caja((0,15.5,3.6),(10,.3,5.6),'led',.05),caja((0,15.7,3.6),(10.5,.4,6.1),'black',.05),caja((0,12.6,.2),(4.4,1.1,2.4),'short',.08),est((0,12.0,.25),(0,-1,0),.75,'ledstar',.06)]
    for x in(-3.9,3.9): os+=[caja((x,12.8,1.1),(1.9,1.4,4.4),'short',.1),perfil([(0,0),(.3,0),(.62,-.16),(.7,-.16)],'violet',(0,0,0))]; k=os[-1]; k.rotation_euler=(-pi/2,0,0); k.location=(x,12.0,.4); t=toro((x,12.05,2.1),.45,.1,'violet',(pi/2,0,0)); os.append(t)
    g=juntar(os); e=est((0,15.25,4.2),(0,-1,0),2.1,'ledstar',.05); return e
def aro():
    o=toro((0,0,0),1.12,.42,'white',a=72,b=24); o.data.materials.append(M['violet'])
    for p in o.data.polygons: c=p.center; p.material_index=int((math.atan2(c.y,c.x)+pi)/(2*pi)*12)%2
    return o
def luz(t,l,e,c,sz,to=(0,0,2.6)):
    d=bpy.data.lights.new('l',t); d.energy=e; d.color=hexa(c)[:3]; o=bpy.data.objects.new('l',d); S.collection.objects.link(o); o.location=l; o.rotation_euler=(V(to)-V(l)).to_track_quat('-Z','Y').to_euler()
    if t=='AREA': d.size=sz
    elif t=='SUN': d.angle=.05
    return d
wo=bpy.data.worlds.new('w'); S.world=wo; wo.use_nodes=True
def cielo(cols,fu):
    nt=wo.node_tree; bg=nt.nodes['Background']; tc=nt.nodes.new('ShaderNodeTexCoord'); sx=nt.nodes.new('ShaderNodeSeparateXYZ'); r=nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'],sx.inputs[0]); nt.links.new(sx.outputs['Z'],r.inputs[0]); nt.links.new(r.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=fu
    el=r.color_ramp.elements; el[0].position=cols[0][0]; el[0].color=hexa(cols[0][1]); el[1].position=cols[-1][0]; el[1].color=hexa(cols[-1][1])
    for p,c in cols[1:-1]: e=el.new(p); e.color=hexa(c)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera=co; cam.sensor_fit='VERTICAL'; cam.sensor_height=36; cam.dof.use_dof=True
def camara(p,a,lente,foco=None,ap=1.0,rol=0):
    co.location=p; q=(V(a)-V(p)).to_track_quat('-Z','Y'); co.rotation_euler=(q.to_matrix()@Euler((0,0,rol)).to_matrix()).to_euler(); cam.lens=lente; cam.dof.focus_distance=foco or (V(a)-V(p)).length; cam.dof.aperture_fstop=ap
# ── tiempo
ease=lambda t:1-(1-min(max(t,0),1))**3
def va(f,a,b,x,y): return x+(y-x)*ease((f-a)/(b-a))
def habla(f,a,b): return 0 if not a<=f<b else .25+.75*abs(sin(f*.52)*cos(f*.19+.6))
def pestaneo(f,ts,ab=.75): return next((-.7 for t in ts if t<=f<t+4),ab)
el=Persona(); ella=Persona(True) if ESC in 'CE' else None
noche=ESC!='E'; L={}
if noche:
    cielo([(.0,'#4a1f96'),(.1,'#2b1160'),(.24,'#150833'),(.6,'#070314')],.9)
    L['k']=luz('AREA',(-3.2,-5.6,6),600,'#ffd9b8',2.6); L['f']=luz('AREA',(4.6,-3.4,3.2),190,'#a58bff',3); L['r1']=luz('AREA',(3,3.4,5.6),700,'#8b5cf6',1.6); L['r2']=luz('AREA',(-3.6,3,4.2),520,'#38b6ff',1.6); L['g']=luz('AREA',(0,5,9),1500,'#a274ff',6,(0,11,0)); L['g2']=luz('AREA',(-7,2,6),700,'#ff8a5c',3,(-2,10,1))
    bombitas(); arboles(); ESTRELLA=escenario()
else:
    cielo([(.0,'#ffc58a'),(.05,'#ffa98c'),(.13,'#e793bd'),(.24,'#9a86e0'),(.6,'#5f7fd6')],1.0)
    L['sol']=luz('AREA',(6.5,-3,4.2),900,'#ffb27a',2.5); L['f']=luz('AREA',(-5,-5,5),330,'#b9a6ff',4); L['r']=luz('AREA',(2.5,5,4.5),650,'#ff9a6b',2); bombitas(); arboles(False); M['amb'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=1.5
gente=None; conf=[]; fl=None
def confeti(n):
    for i in range(n):
        o=malla([(-.06,-.1,0),(.06,-.1,0),(.06,.1,0),(-.06,.1,0)],[(0,1,2,3)],random.choice(['white','violet','cyan','orange','star'])); conf.append((o,random.uniform(-4,4),random.uniform(-3.5,5),random.uniform(0,9),random.uniform(.05,.09),random.random()*6))
def lluvia(f):
    for o,x,y,z,v,g in conf: o.location=(x+.25*sin(f*.1+g),y,7-((z+f*v)%8.5)); o.rotation_euler=(f*.17+g,f*.11+g,g)
if ESC in 'AB': pileta(0,8.2,7.5,3.2)
if ESC=='A': gente=Gente([(-3.4,5.4,0,1),(3.3,5.6,0,1),(-5.6,7,0,1),(5.5,7,0,1),(-1.6,12.2,0,.9),(1.6,12.4,0,.9),(-4.4,12.5,0,1),(4.4,12.3,0,1)])
if ESC=='B': gente=Gente([(-2.9,2.2,0,1),(2.9,2.6,0,1),(-4.6,3.4,0,1),(4.9,3.2,0,1),(-3.4,12.2,0,1),(-1.3,12.5,0,1),(1.0,12.2,0,1),(3.1,12.6,0,1),(-5.6,11.5,0,1),(5.4,11.6,0,1)])
if ESC=='C': pileta(0,11,7.5,2.6); gente=Gente([(-3.3,3.4,0,1),(3.4,3.2,0,1),(-1.6,5.2,0,1),(1.5,5.4,0,1),(-4.8,5.6,0,1),(4.7,5.6,0,1),(0,7.2,0,1),(-3.1,7.2,0,1),(3.1,7.4,0,1)]); confeti(26)
if ESC=='D':
    pileta(0,4,11,9.5); fl=aro(); gente=Gente([(-2.7,2.6,-1.95,1),(2.8,2.9,-1.95,1),(-4.5,4.6,-1.95,1),(4.5,4.8,-1.95,1),(-1.5,5.6,-1.95,1),(1.5,5.8,-1.95,1),(-3.2,7.6,-1.95,1),(3.3,7.8,-1.95,1),(0,8.6,-1.95,1),(-6,8,-1.95,1),(6,8,-1.95,1)]); confeti(80)
if ESC=='E':
    pileta(-1,9.2,7,2.6,False); fl=aro()
    for i in range(12): x,y=random.uniform(-4.5,4.5),random.uniform(1.4,5.2); r=perfil([(0,0),(.17,0),(.255,.7),(.24,.7),(.16,.04),(0,.04)],'cup',(x,y,PISO+.24)); r.rotation_euler=(pi/2,0,random.random()*6)
    for i in range(70): malla([(-.06,-.1,0),(.06,-.1,0),(.06,.1,0),(-.06,.1,0)],[(0,1,2,3)],random.choice(['white','violet','cyan','orange']),(random.uniform(-5,5),random.uniform(-3,6),PISO+.02)).rotation_euler=(0,0,random.random()*6)
    # el bus, esperando
    M['faro']=mat('faro','#fff1c9',.3,em=9); by=13.6; b=[caja((3.4,by,1.75),(11,2.6,4.2),'violet',.45),caja((3.4,by-1.29,2.55),(10.2,.1,1.5),'lens',.1),caja((3.4,by-1.31,.95),(11.02,.08,.5),'star',.02),est((1.2,by-1.4,.95),(0,-1,0),.5,'shirt',.05),est((5.2,by-1.4,.95),(0,-1,0),.5,'shirt',.05),esf((-2.1,by-.9,.35),(.1,.28,.28),'faro')]
    for x in(.2,6.4): b+=[toro((x,by-1.25,-.35),.55,.24,'black',(pi/2,0,0)),esf((x,by-1.3,-.35),(.42,.12,.42),'star')]
    for k in range(5): b.append(caja((-.9+k*2.15,by-1.36,2.55),(.16,.08,1.6),'violet',.02))
    BUS=juntar(b)
def cuadro(f):
    b=f/18; v=sin(pi*b); w=sin(2*pi*b); g=math.exp(-(b%1)*4)
    if AGUA: AGUA.inputs['W'].default_value=f*.03
    if noche: e=1+.22*g; ESTRELLA.scale=(e,e,1); entrada(M['led'],'Emission Strength').default_value=.45+.7*g
    if gente: gente.baila(b,{'A':.8,'B':.9,'C':1,'D':1.25}[ESC])
    if conf: lluvia(f)
    if ESC=='A':  # la cara pegada a la cámara, se aleja y promete
        t=ease(f/14); hb=f>=44
        el.pose(sube=.03*w,torso=(.12*(1-t)+(.05*sin(f*.3) if hb else 0),.02*v,.05*v),cab=(.1*(1-t)+(.05*sin(f*.35) if hb else -.02),.06*v,.12*sin(f*.07)),
            manos=((-.98,-.72,1.55+.04*w),(.28+.05*sin(f*.3),-.62,1.78) if hb else (.98,-.75,1.6+(.2*(1-t)))),tipo=('vaso','abierta' if hb else 'puno'),boca=habla(f,46,88) if hb else (.75 if f<14 else 0),parp=pestaneo(f,(24,68),.95 if f<14 else .72),cejas=(.12 if f<16 else (.06+.06*abs(sin(f*.2)) if hb else .02),-.1 if hb else .05),mira=(0,0) if f<70 else (.35,0))
        z=va(f,0,16,-3.05,-7.9)-f*.004; camara((.12,z,3.52-.12*t),(.02,0,3.5-.4*t),52-6*t,abs(z)-.9,.7,.0)
    if ESC=='B':  # duro, mirando la hora, y el piecito que ya marca el ritmo
        m=f>26; tap=max(0,w)*.16
        el.pose(pos=(0,-.2,0),sube=.02*w*(f/72),torso=(0,.015*v,.06),cab=(.32 if 8<f<30 else .02,.05*v*(f/72)*2,.38 if 8<f<30 else (-.25 if 30<=f<48 else 0)),manos=((-.98,-.72,1.42),(.42,-.74,1.72) if f<34 else (.95,-.6,1.45+.35*abs(sin(f*.25)))),tipo=('vaso','puno' if f<34 else 'abierta'),
            boca=habla(f,34,62),parp=pestaneo(f,(31,66),.55 if f<30 else .72),mira=(.25,-.3) if 8<f<30 else (0,0),cejas=(-.02 if f<30 else .1,.1),alza=(0,tap),pies=((-.36,0),(.4,-.1)))
        camara((-1.0+f*.006,-14.4+f*.012,2.6),(0,0,2.42),50,14.2,.9)
    if ESC=='C':  # bailando con ella
        el.pose(pos=(-1.32,0,0),giro=.32+.12*v,sube=.1*abs(w)-.1,torso=(.05*w,.15*v,.1*v),cab=(.06*w,-.15*v,.1*v),manos=((-1.25+.15*v,-.6,1.95+.45*w),(1.12+.2*v,-.62,2.1-.4*w)),tipo=('vaso','abierta'),pies=((-.42,.05*v),(.42,-.05*v)),alza=(max(0,v)*.3,max(0,-v)*.3),boca=habla(f,8,46) if f<46 else .8,parp=pestaneo(f,(4,52),.7),mira=(0,0) if f<46 else (.4,0),cejas=(.08+.05*g,-.05))
        ella.pose(pos=(1.38,.15,0),giro=-.32-.12*v,sube=.1*abs(w)-.1,torso=(0,-.17*v,-.12*v),cab=(0,.17*v,-.1*v),manos=((-1.32-.1*v,-.4,2.7+.25*v),(1.36-.1*v,-.4,2.75-.25*v)),tipo=('puno','abanico'),pies=((-.34,0),(.34,0)),alza=(max(0,-v)*.26,max(0,v)*.26),boca=.62,parp=pestaneo(f,(24,),.6),cejas=(.08,-.08))
        camara((1.9-f*.045,-13.6,.9),(0,0,2.62),44,13.5,.9,.035*v)
    if ESC=='D':  # en la pileta, con el flotador puesto
        salto=abs(sin(pi*b)); z=-1.45+.45*salto
        el.pose(pos=(0,-1.2,z),giro=.28*v,sube=0,torso=(.05,.14*v,.12*v),cab=(-.12+.12*w,-.16*v,0),manos=((-1.5+.15*v,-.3,2.75+.3*w),(1.72+.12*v,-.3,2.7-.3*w)),tipo=('vaso','abanico'),boca=1.05-.2*g,lentes='ojos',cejas=(.1,-.1))
        fl.location=(0,-1.15,-.93+.27*salto); fl.rotation_euler=(.09*w,.1*v,f*.02); fl.scale=(.92,.8,.9)
        cs=['#8b5cf6','#38b6ff','#ff5fa8','#ff9a4c']; i=int(b)
        L['r1'].color=hexa(cs[i%4])[:3]; L['r2'].color=hexa(cs[(i+1)%4])[:3]; L['g'].color=hexa(cs[(i+2)%4])[:3]
        camara((sin(b*.7)*1.5,-11.6+f*.022,1.5),(0,-1,1.75),43,10.3,.9,.07*v)
    if ESC=='E':  # 05:59, no queda nadie
        para=f>=58; k=0 if para else 1; vv=v*k; ww=w*k
        el.pose(pos=(-1.35,0,0),giro=(.25*vv) if not para else va(f,58,66,0,.18),sube=(.12*abs(ww)-.12),torso=(.04*ww,.16*vv,.14*vv),cab=(-.05,-.17*vv,0) if not para else (.05,.1,va(f,58,64,.0,.32)),manos=((-1.4+.15*vv,-.3,2.65+.35*ww),(1.62+.12*vv,-.3,2.6-.35*ww)) if not para else ((-1.1,-.6,1.5),(1.25,-.62,va(f,58,66,2.7,1.75))),tipo=('vaso','abierta'),pies=((-.42,0),(.42,0)),alza=(max(0,vv)*.35,max(0,-vv)*.35),boca=.9 if not para else habla(f,66,92),lentes='ojos' if f<60 else 'arriba',parp=pestaneo(f,(76,98),.95),cejas=(.14,-.18),mira=(0,0) if f<64 else ((.45,0) if f<84 else (0,0)))
        cr=.0
        ella.pose(pos=(1.4,.1,0),giro=-.1,sube=.012*sin(f*.12),torso=(0,.03,0),cab=(.0,.07,va(f,20,28,0,-.55) if f<40 else va(f,40,48,-.55,0) if f<72 else va(f,92,100,0,.0)),manos=((-1.02,.0,1.02),(1.02,.0,1.02)),tipo=('puno','puno'),boca=0,sonrie=False,parp=pestaneo(f,(50,55,88),.22),cejas=(-.07,.16),mira=(-.35,0) if 22<f<40 else (0,0),pies=((-.34,0),(.42,-.12)),alza=(0,max(0,sin(f*.55))*.14 if f>44 else 0),polo=(1,.35,0))
        fl.location=(-1.35,.05,1.0+(.1*abs(ww))); fl.rotation_euler=(.1*ww,.16*vv+.05,f*.01 if not para else .58); fl.scale=(.8,.72,.72)
        BUS.location=(0,0,.02*sin(f*2.1)); entrada(M['faro'],'Emission Strength').default_value=30 if (70<=f<76 or 80<=f<92) else 2
        camara((0,-15.2+f*.018,2.3),(0,0,2.35),46,14.6,1.6)
S.render.engine='CYCLES'; c=S.cycles; c.samples=SPP; c.use_adaptive_sampling=True; c.adaptive_threshold=.05; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.denoising_prefilter='FAST'; c.max_bounces=4; c.sample_clamp_indirect=4; S.render.use_persistent_data=True
S.render.resolution_x=W; S.render.resolution_y=H; S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=.4 if noche else .1
S.render.image_settings.file_format='JPEG'; S.render.image_settings.quality=95
q=sys.argv[6] if len(sys.argv)>6 else f'0:{DURA[ESC]}:2'
fs=list(range(*map(int,q.split(':')))) if ':' in q else [int(x) for x in q.split(',')]
os.makedirs(OUT,exist_ok=True); print('LISTA',ESC,round(time.process_time()),flush=True)
for f in fs:
    p=f'{OUT}/{ESC}{f:03d}.jpg'
    if os.path.exists(p): continue
    t=time.time(); cuadro(f); S.render.filepath=p+'.tmp.jpg'; bpy.ops.render.render(write_still=True); os.replace(p+'.tmp.jpg',p); print('CUADRO',ESC,f,round(time.time()-t,1),flush=True)
