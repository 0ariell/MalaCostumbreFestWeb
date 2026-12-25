"""Historia 3D "Juré que no volvía con mi ex" (Blender, paquete bpy). 30 imágenes reales por segundo.
Uso: python ex.py <escena> <ancho> <alto> <muestras> <carpeta> [desde:hasta:paso | lista]
La boca sigue la voz real: public/audio/labios.json (lo hace voz_ex.py)."""
import bpy, math, random, sys, os, time
from mathutils import Vector as V, Euler
from mathutils.bvhtree import BVHTree
import json
ESC,W,H,SPP,OUT=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]
RAIZ=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'); DURA=dict(json.load(open(RAIZ+'/src/historia3d/ex.json'))['escenas']); LAB=json.load(open(RAIZ+'/public/audio/labios.json')); pi=math.pi; sin,cos=math.sin,math.cos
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
M=dict(skin=mat('piel','#d59a78',.42,.35),skin2=mat('piel2','#dc9f80',.42,.35),hair=mat('pelo','#1d0f22',.5),hair2=mat('pelo2','#3a1a2c',.38),beard=mat('barba','#24131f',.75),
 shirt=mat('camisa','#5b2fd0',.6),star=mat('estrella','#e4dcff',.5),short=mat('short','#171028',.7),white=mat('blanco','#f7f4ff',.12,coat=1),black=mat('negro','#050308',.08,coat=1),
 iris=mat('iris','#5a2f17',.2,coat=1),iris2=mat('iris2','#2f5a35',.2,coat=1),brillo=mat('brillo','#ffffff',.1,em=3),gold=mat('plata','#e8e2ff',.18,metal=1),lens=mat('lente','#7a45f5',.06,metal=.6,coat=1),
 cup=mat('vaso','#a57bff',.12,trans=.5,coat=1),drink=mat('trago','#ff8a3c',.15,trans=.3),teeth=mat('dientes','#ffffff',.25),mouth=mat('boca','#3a0a18',.6),tongue=mat('lengua','#c8475f',.4,.2),
 panta=mat('panta','#cfe0ff',.4,em=3),lino=mat('lino','#f3eee6',.75),jean=mat('jean','#2b3a63',.8),labio2=mat('labio2','#b5645a',.4,.25),beso=mat('beso','#e0245e',.5),lips=mat('labios','#b8425c',.35,.2),top=mat('top','#b79bff',.55),short2=mat('short2','#efeaff',.65),shoe=mat('zapa','#f4f0ff',.45),sole=mat('suela','#8b5cf6',.5),violet=mat('violeta','#8b5cf6',.45),cyan=mat('celeste','#38c6ff',.45),orange=mat('naranja','#ff8a4c',.45))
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
def BVH(o):
    C.view_layer.update(); return BVHTree.FromObject(o,C.evaluated_depsgraph_get()),o.matrix_world.copy()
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
        j=.84 if chica else .92
        cab=[esf((0,.02,Z+.16),(.93,.92,.94),sk),esf((0,-.12,Z-.36),(.76*j,.74,.6),sk),esf((0,-.36,Z-.74),(.46*j,.42,.27),sk)]+([] if chica else [esf((q*.42,-.2,Z-.56),(.3,.42,.28),sk) for q in(-1,1)])+[esf((0,-.62,Z-.82),(.2,.14,.12),sk),esf((-.46,-.42,Z-.2),.35,sk),esf((.46,-.42,Z-.2),.35,sk),esf((-.93,.06,Z-.02),(.12,.19,.26),sk),esf((.93,.06,Z-.02),(.12,.19,.26),sk)]
        partes=[fundir(cab,sk,.04)]; s.bvh=BVH(partes[0])
        n=.7 if chica else .84
        partes.append(fundir([esf((0,-.99,Z-.1),(.17*n,.17*n,.15*n),sk),esf((-.12*n,-.93,Z-.13),.09*n,sk),esf((.12*n,-.93,Z-.13),.09*n,sk),esf((0,-.9,Z+.05),(.1*n,.12,.22),sk)],sk,.022))
        s.ojos=[];s.parp=[];s.ceja=[]
        for x in(-.36,.36):
            sg=1 if x>0 else -1; ee=1 if chica else .86; c=V((x,-.68 if chica else -.7,Z+.2)); e=vacio(c,s.Hd); partes.append(esf(c,(.29*ee,.27*ee,.31*ee),'white'))
            grupo([esf(c+V((0,-.205*ee,0)),(.17*ee,.08*ee,.175*ee),'iris2' if chica else 'iris'),esf(c+V((0,-.25*ee,0)),(.095*ee,.045*ee,.098*ee),'black'),esf(c+V((.05,-.287*ee,.065)),.03,'brillo')],e); s.ojos.append(e)
            p=vacio(c,s.Hd); hemi=perfil([(.325*ee*cos(a),.325*ee*sin(a)) for a in [k*pi/2/14 for k in range(15)]],sk,c); so=hemi.modifiers.new('s','SOLIDIFY'); so.thickness=.02; lst=[hemi]
            if chica:
                for k in range(6): a=(-pi/2)+sg*(.1+k*.17); d=V((cos(a),sin(a),0)); lst.append(tubo([c+d*.32,c+d*.41+V((0,0,.03)),c+d*.47+V((0,0,.09))],[.022,.017,.006],'black',4))
            grupo(lst,p); s.parp.append(p)
            q=vacio((x,-.9,Z+.7),s.Hd); g=.6 if chica else 1
            grupo([tubo([(x-sg*.2,-.985,Z+.52),(x+sg*.06,-.97,Z+.575),(x+sg*.31,-.81,Z+.5)],[.075*g,.092*g,.03*g] if not chica else [.03,.042,.018],pe)],q); s.ceja.append(q)
        if not chica:
            # mullet ondulado: mechones gruesos, costados cortos, flequillo desordenado y largo atrás
            def mechon(p,d,l,g,on=.13):
                p=V(p); d=V(d).normalized(); lat=d.cross(V((0,0,1))); lat=lat.normalized() if lat.length>.1 else V((1,0,0)); fa=random.random()*6; q=[p+d*l*t+V((0,0,-.55*l*t*t))+lat*on*sin(fa+t*4.2)*t**.5 for t in(0,.33,.66,1)]
                partes.append(tubo(q,[g*.75,g,g*.85,g*.22],pe,6))
            for i in range(250):
                an=random.uniform(0,2*pi); el_=random.uniform(.55,1.5); p=V((cos(an)*cos(el_)*.93,sin(an)*cos(el_)*.94+.05,sin(el_)*1.02+Z+.2)); n_=V((cos(an)*cos(el_),sin(an)*cos(el_),sin(el_)))
                if p.y<-.55 and p.z<Z+.86: continue
                mechon(p-n_*.06,n_*.35+V((random.uniform(-.5,.5),-.55 if p.y<.1 else .4,.45)),random.uniform(.34,.52),random.uniform(.1,.15),.2)
            for i in range(44):
                t=random.uniform(-1,1); mechon((t*.62,-.52-.2*(1-t*t),Z+1.06-.16*t*t),(t*.35+random.uniform(-.55,.55),-.72,.12),random.uniform(.4,.72),random.uniform(.09,.135),.2)
            for i in range(60):
                an=random.uniform(.3,pi-.3); h=random.uniform(-.5,.45); mechon((cos(an)*.9,.1+sin(an)*.84,Z+h+.15),(cos(an)*.12,sin(an)*.4,-.8),random.uniform(.3,.5),random.uniform(.1,.14),.18)
            partes.append(tubo([(1.0,-.02,Z+.2),(1.08,-.06,Z+.04),(1.02,.1,Z-.12)],[.018]*3,'gold',5)); partes+=[esf((1.0,-.02,Z+.2),.035,'gold',seg=12),esf((1.02,.1,Z-.12),.035,'gold',seg=12)]
            for q in(-1,1): partes.append(esf((q*.77,.16,Z+.4),(.16,.44,.4),pe)); [mechon((q*(.9-.05*random.random()),random.uniform(-.28,.5),Z+random.uniform(.38,.72)),(q*.12,.35,-.7),random.uniform(.22,.34),random.uniform(.07,.1),.06) for _ in range(26)]
            partes.append(esf((0,.17,Z+.26),(.96,.84,.9),pe))
        else:
            partes.append(esf((0,.16,Z+.2),(1.06,.93,1.0),pe))
            for k in range(26):  # pelo largo, en mechones
                a=-.18+k/25*(pi+.36); x,y=cos(a),sin(a); w=random.uniform(-.06,.06)
                partes.append(tubo([(x*.25,.1+y*.2,Z+1.12),(x*.98,.1+y*.86,Z+.55),(x*1.12,.14+y*.92,Z-.45),(x*(1.0+w),.2+y*.8,Z-1.35),(x*.93+w,.16+y*.72,Z-1.95+random.random()*.25)],[.12,.19,.2,.18,.05],pe,6))
            for k in range(9):   # flequillo al costado
                t=k/8; partes.append(tubo([(.12,-.25,Z+1.13),(.2-1.0*t,-.86+.42*t*t,Z+.94-.06*t),(.12-1.12*t,-.9+.72*t*t,Z+.72-.5*t*t)],[.1,.15,.07],pe,6))
                if k<6: partes.append(tubo([(.1,-.25,Z+1.13),(.35+.5*t,-.72+.4*t,Z+.95-.1*t),(.62+.42*t,-.66+.5*t,Z+.55-.3*t)],[.1,.15,.08],pe,6))
        grupo(partes,s.Hd)
        # boca: contorno que se recalcula en cada cuadro, apoyado sobre la piel
        s.NB=28; cu=bpy.data.curves.new('labio','CURVE'); cu.dimensions='3D'; cu.bevel_depth=1; cu.bevel_resolution=6; sp=cu.splines.new('POLY'); sp.points.add(s.NB-1); sp.use_cyclic_u=True; cu.materials.append(M['lips' if chica else 'labio2'])
        s.labio=bpy.data.objects.new('labio',cu); S.collection.objects.link(s.labio); s.bocas=[]
        for m_ in('mouth','teeth','tongue'): s.bocas.append(malla([(0,0,k*.001) for k in range(s.NB if m_=='mouth' else 26)],[(0,1,s.NB-1)]+[(i,i+1,s.NB-i-1,s.NB-i) for i in range(1,s.NB//2-1)]+[(s.NB//2-1,s.NB//2,s.NB//2+1)] if m_=='mouth' else [(k,k+1,k+14,k+13) for k in range(12)],m_))
        colgar([s.labio]+s.bocas,s.Hd)
        if not chica:  # marcas de beso, apoyadas en la piel
            s.bes=vacio((0,0,Z),s.Hd); bb=[]; bv,mw=s.bvh; inv=mw.inverted()
            def sk_(x,z): h=bv.ray_cast(inv@V((x,-3,z)),(inv.to_3x3()@V((0,1,0))).normalized())[0]; return V((x,(mw@h).y-.004,z))
            for x,z,an_g in((.5,Z-.3,.35),(-.56,Z-.16,-.5),(-.3,Z-.72,.2)):
                for sup in(1,-1):
                    q=[]
                    for u in(-1,-.5,0,.5,1): a_,b_=u*.15,sup*(.05*(1-u*u)+(.0 if u else (-.018 if sup>0 else .01))+.012); q.append(sk_(x+a_*cos(an_g)-b_*sin(an_g),z+a_*sin(an_g)+b_*cos(an_g)))
                    bb.append(tubo(q,[.008,.03,.034,.03,.008],'beso',4))
            grupo(bb,s.bes)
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
            cu.append(fundir([esf((0,.05,1.55),(.72,.46,.8),'lino'),esf((0,.05,2.0),(.86,.44,.36),'lino'),esf((0,.05,1.05),(.68,.47,.4),'lino')],'lino',.045)); cu.append(esf((0,-.12,2.03),(.27,.375,.5),sk))
            for q in(-1,1): cu.append(tubo([(q*.2,-.4,2.42),(q*.36,-.47,2.2),(q*.1,-.52,1.6)],[.055,.1,.035],'lino'))
            cu+=[esf((0,-.5,zz),.035,'star',seg=12) for zz in(1.45,1.2,.98)]
            for k in range(21): t=(k-10)/10; cu.append(esf((t*.31,-.33-.14*(1-t*t),2.42-.2*(1-t*t)),.042,'black' if k%4==2 else 'white',seg=12))
            cu.append(fundir([esf((0,.05,.78),(.7,.48,.42),'jean')],'jean',.05))
        grupo(cu,s.T)
        # brazos y piernas: curvas que se recalculan en cada cuadro
        s.br=[];s.mano=[];s.pi=[];s.pie=[]
        for q in(-1,1):
            ma=tubo([(0,0,0),(0,0,.4),(0,0,.8)],[.2,.235,.25] if not chica else [.17,.16,.15],'lino' if not chica else sk); an_=tubo([(0,0,0),(0,0,.3),(0,0,.6),(0,0,.9)],[.17,.17,.16,.13] if not chica else [.15,.14,.13,.105],sk); colgar([ma,an_],s.T); s.br.append((ma,an_))
            e=vacio((0,0,0),s.T); r=1 if not chica else .86; tipos={}
            for t in('abierta','puno','vaso','abanico','dedo','celular'):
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
                    if t=='celular': f+=[caja((0,-.13,.12),(.44,.07,.86),'black',.05),caja((0,-.09,.12),(.38,.02,.78),'panta',.01),esf((-.12,-.17,.43),(.05,.02,.05),'lens',seg=12),esf((-.0,-.17,.43),(.05,.02,.05),'lens',seg=12)]
                    if t=='abanico':
                        for i in range(9):
                            a=(i-4)*.27; vs=[(.05*cos(a+w)+x*sin(a+w),-.12+.012*(i%2),x*cos(a+w)) for x,w in((.1,-.05),(1.05,-.14),(1.1,0),(1.05,.14),(.1,.05))]; bl=malla(vs,[(0,1,2,3,4)],'violet' if i%2 else 'white'); so=bl.modifiers.new('s','SOLIDIFY'); so.thickness=.025; f.append(bl)
                colgar([juntar(f)],g); g.parent=e; tipos[t]=g
            s.mano.append((e,tipos))
            mu=tubo([(0,0,0),(0,0,.4),(0,0,.8)],[.33,.33,.34] if not chica else [.29,.28,.28],'jean' if not chica else 'short2'); ca=tubo([(0,0,0),(0,0,.4),(0,0,.8)],[.19,.19,.13] if not chica else [.18,.17,.11],sk); colgar([mu,ca],s.root); s.pi.append((mu,ca))
            p=vacio((0,0,0),s.root); z=juntar([fundir([esf((0,-.14,-.08),(.2,.38,.17),'shoe'),esf((0,.08,.03),(.19,.2,.2),'shoe')],'shoe',.03),esf((0,-.12,-.2),(.215,.4,.075),'sole')]); z.parent=p; s.pie.append(p)
        ver(s.root,True)
    def hablar(s,o,so,an,tor):
        k=(.27 if s.chica else .29)*an; zc=Z-.5; ar=.012+.13*o; ab=.012+.35*o; bv,mw=s.bvh; inv=mw.inverted()
        def y(x,z):
            h=bv.ray_cast(inv@V((x,-3,z)),(inv.to_3x3()@V((0,1,0))).normalized())[0]; return (mw@h).y if h else -.8
        def pt(t,f=1):
            x=k*cos(t); u=x/k; z=zc+(ar if sin(t)>0 else ab)*sin(t)*f*(1-.12*(1-u*u) if sin(t)<0 else 1)+so*.13*u*u+tor*.07*u-(.02*math.exp(-(u*5)**2) if sin(t)>0 else 0); return x,z
        n=s.NB; P=[pt(2*pi*i/n) for i in range(n)]; Y=[y(*p) for p in P]; g=.048 if s.chica else .038
        for i,(p,(x,z)) in enumerate(zip(s.labio.data.splines[0].points,P)): u=abs(x)/k; p.co=(x,Y[i]-.012,z,1); p.radius=g*(1-.62*u**3)*(1.15 if z<zc else .92)
        col=lambda x,a_,b_: min(y(x,a_+(b_-a_)*j/6) for j in range(7))
        for i,(v,(x,z)) in enumerate(zip(s.bocas[0].data.vertices,P)): v.co=(x,col(x,z,P[-i][1])-.012,z)
        for q,(m_,h) in enumerate((('t',.1),('l',.12))):
            me=s.bocas[1+q].data
            for i in range(13):
                t=pi*(.1+.8*i/12); x,zu=pt(t); _,zd=pt(-t); e=zu-zd; h_=min(h,max(0,e*.42)) if q==0 else max(0,min(.15,e*.45-.05))*sin(pi*i/12)
                a_,b_=(zu-.02,zu-.02-h_) if q==0 else (zd+.02+h_,zd+.02)
                yy=col(x,zu,zd)-(.034 if q==0 else .026); me.vertices[i].co=(x,yy,a_); me.vertices[13+i].co=(x,yy,b_)
        for b in s.bocas: b.data.update()
    def pose(s,pos=(0,0,0),giro=0,sube=0,torso=(0,0,0),cab=(0,0,0),manos=((-1.05,-.35,1.0),(1.05,-.35,1.0)),tipo=('puno','puno'),pies=((-.36,0),(.36,0)),alza=(0,0),boca=0,sonrie=.5,ancho=1,torcida=0,parp=.75,mira=(0,0),cejas=(0,0),lentes='no',polo=(.5,.75,-.6),sienta=0,aban=None,besos=False,guino=None):
        if not s.chica: s.bes.scale=(1,1,1) if besos else (1e-4,)*3
        s.root.location=(pos[0],pos[1],pos[2]-sienta); s.root.rotation_euler=(0,0,giro); s.T.location=(0,.05,.75+sube); s.T.rotation_euler=torso; s.Hd.rotation_euler=cab
        s.hablar(boca,sonrie if not isinstance(sonrie,bool) else (.5 if sonrie else -.5),ancho,torcida)
        for i,e in enumerate(s.ojos): e.rotation_euler=(mira[1],0,mira[0])
        for i,p in enumerate(s.parp): p.rotation_euler=(-(guino if guino is not None and i==0 else parp),0,0)
        for i,c in enumerate(s.ceja): q=-1 if i==0 else 1; c.location=(q*.36,-.9,Z+.7+cejas[0]); c.rotation_euler=(0,q*cejas[1],0)
        s.G.scale=(1e-4,)*3 if lentes=='no' else (1,1,1)
        if lentes=='ojos': s.G.location=(0,-1.02,Z+.2); s.G.rotation_euler=(0,0,0)
        elif isinstance(lentes,float): s.G.location=(0,-1.02-.1*lentes,Z+.2-.36*lentes); s.G.rotation_euler=(.25*lentes,0,0)
        else: s.G.location=(0,-.8,Z+1.02+(.06 if s.chica else 0)); s.G.rotation_euler=(-.72,0,0)
        for i,q in enumerate((-1,1)):
            h=V((q*s.an,.05,2.06)); obj=V(manos[i]); c,m=ik(h,obj,.86,.84,(q*polo[0],polo[1],polo[2])); ma,an_=s.br[i]
            mover(ma,[h,h.lerp(c,.45),h.lerp(c,.86 if not s.chica else .98)]); mover(an_,[h.lerp(c,.7),c.lerp(h,.12)*.5+c.lerp(m,.12)*.5,c.lerp(m,.5),m])
            e,t=s.mano[i]; e.location=m
            for k,g in t.items(): g.scale=(1,1,1) if k==tipo[i] else (1e-4,)*3
            t[tipo[i]].rotation_euler=(0,0,0) if tipo[i]=='vaso' else aban if aban is not None and tipo[i]=='abanico' else (m-c).to_track_quat('Z','Y').to_euler()
            R=Euler(torso).to_matrix(); hp=V((0,.05,.75+sube))+R@(V((q*.33,.05,.62))-V((0,.05,.75))); pie=V((pies[i][0],pies[i][1],PISO+.27+alza[i]+sienta)); k,pf=ik(hp,pie,.78,.8,(q*.35,-1,0)); mu,ca=s.pi[i]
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
def boca(quien,f):
    """Apertura y ancho de la boca según la voz real de esa escena."""
    for l in LAB.values():
        if l['quien']==quien and l['escena']==ESC and 0<=f-l['desde']<len(l['abre']): i=int(f-l['desde']); return l['abre'][i],l['ancho'][i]
    return 0,1
def suave(f,a,b,x,y): t=min(max((f-a)/(b-a),0),1); return x+(y-x)*t*t*(3-2*t)
def rebota(f,a,x,y,k=.16,w=.42): t=f-a; return x if t<0 else y+(x-y)*math.exp(-k*t)*cos(w*t)
def pest(f,ts,ab=.75):
    for t in ts:
        if t<=f<t+7: return ab+(-.75-ab)*(1-abs((f-t-3)/3.5))
    return ab
def interp(x,X,Y):
    for a,b,c,d in zip(X,X[1:],Y,Y[1:]):
        if x<=b or b==X[-1]: return c+(d-c)*(x-a)/(b-a)
# ajuste fino: cuadro real → cuadro de la coreografía, para que los gestos caigan con la voz
RIT=dict(A=([0,50,96],[0,58,108]),C=([0,80],[0,84]),D=([0,54],[0,60]),E=([0,72],[0,78]),F=([0,28],[0,30]),H=([0,51,62,141,150],[0,60,74,143,156]))
BEAT=30*60/108  # el tema va a 108
noche=ESC not in 'AH'; el=Persona(); ella=Persona(True) if ESC in 'ADEFGH' else None; L={}
if noche:
    cielo([(.0,'#4a1f96'),(.1,'#2b1160'),(.24,'#150833'),(.6,'#070314')],.9)
    L['k']=luz('AREA',(-3.2,-5.6,6),600,'#ffd9b8',2.6); L['f']=luz('AREA',(4.6,-3.4,3.2),190,'#a58bff',3); L['r1']=luz('AREA',(3,3.4,5.6),700,'#8b5cf6',1.6); L['r2']=luz('AREA',(-3.6,3,4.2),520,'#38b6ff',1.6); L['g']=luz('AREA',(0,5,9),1500,'#a274ff',6,(0,11,0)); L['g2']=luz('AREA',(-7,2,6),700,'#ff8a5c',3,(-2,10,1))
    bombitas(); arboles(); ESTRELLA=escenario()
else:
    cielo([(.0,'#ffc58a'),(.05,'#ffa98c'),(.13,'#e793bd'),(.24,'#9a86e0'),(.6,'#5f7fd6')],1.0)
    L['sol']=luz('AREA',(6.5,-3.5,4.2),820,'#ffb27a',2.5); L['f']=luz('AREA',(-5,-5.5,5),420,'#c9b6ff',4); L['r']=luz('AREA',(2.5,5,4.5),650,'#ff9a6b',2); bombitas(); arboles(False); M['amb'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=1.5
gente=None; conf=[]; fl=None; CEL=None; gotas=[]
def confeti(n):
    for i in range(n):
        o=malla([(-.06,-.1,0),(.06,-.1,0),(.06,.1,0),(-.06,.1,0)],[(0,1,2,3)],random.choice(['white','violet','cyan','orange','star'])); conf.append((o,random.uniform(-4,4),random.uniform(-3.5,5),random.uniform(0,9),random.uniform(.05,.09),random.random()*6))
def lluvia(f,vel=1):
    for o,x,y,z,v,g in conf: o.location=(x+.25*sin(f*.1*vel+g),y,7-((z+f*v*vel)%8.5)); o.rotation_euler=(f*.17*vel+g,f*.11*vel+g,g)
if ESC in 'AH':
    pileta(-1,9.2,7,2.6,False); caja((.4,.42,-.62),(7.5,1.25,1.0),'violet',.12); caja((.4,1.0,.25),(7.5,.35,1.5),'violet',.12)
    for i in range(12): x,y=random.uniform(-4.5,4.5),random.uniform(1.8,5.2); r_=perfil([(0,0),(.17,0),(.255,.7),(.24,.7),(.16,.04),(0,.04)],'cup',(x,y,PISO+.24)); r_.rotation_euler=(pi/2,0,random.random()*6)
    for i in range(80): malla([(-.06,-.1,0),(.06,-.1,0),(.06,.1,0),(-.06,.1,0)],[(0,1,2,3)],random.choice(['white','violet','cyan','orange']),(random.uniform(-5,5),random.uniform(-4,6),PISO+.02)).rotation_euler=(0,0,random.random()*6)
if ESC=='B':
    pileta(0,6.6,8,4); gente=Gente([(-4.6,1.6,0,1),(4.7,1.8,0,1),(-6,3,0,1),(-3.4,12.2,0,1),(-1.3,12.5,0,1),(1.0,12.2,0,1),(3.1,12.6,0,1),(-5.6,11.5,0,1),(5.4,11.6,0,1)])
    CEL=juntar([caja((0,0,0),(.44,.07,.86),'black',.05),caja((0,.045,0),(.38,.02,.78),'panta',.01)]); gotas=[esf((0,0,-9),random.uniform(.06,.17),'agua',seg=10) for _ in range(26)]
if ESC=='C': pileta(0,4,11,9.5); fl=aro(); confeti(60)
if ESC in 'CG':
    zz=-1.95 if ESC=='C' else 0
    gente=Gente([(-2.9,2.6,zz,1),(3.0,2.9,zz,1),(-4.5,4.6,zz,1),(4.5,4.8,zz,1),(-1.5,5.6,zz,1),(1.5,5.8,zz,1),(-3.2,7.6,zz,1),(3.3,7.8,zz,1),(0,8.6,zz,1),(-6,8,zz,1),(6,8,zz,1)])
if ESC=='G': pileta(0,13,7.5,1.6); confeti(90)
if ESC=='D': pileta(0,10,7.5,3); confeti(50); gente=Gente([(-3.1,1.6,0,1),(3.2,1.8,0,1),(-4.4,3.4,0,1),(4.4,3.6,0,1),(-2.6,5.2,0,1),(2.7,5.4,0,1),(-5.6,5.8,0,1),(5.6,6,0,1)])
if ESC in 'EF': pileta(0,11.5,7.5,2.4); confeti(16); gente=Gente([(-3.6,5.2,0,1),(4.6,6.4,0,1),(-5.2,7,0,1),(-1.6,7.6,0,1),(.6,8.6,0,1),(5.8,8,0,1)])
def cuadro(f):
    b=f/BEAT; v=sin(pi*b); w=sin(2*pi*b); g=math.exp(-(b%1)*4); o,an=boca('el',f); oe,ane=boca('ella',f); mic=sin(f*.31)*.5+sin(f*.17+1)*.5
    if ESC in RIT: f=interp(f,*RIT[ESC])
    if AGUA: AGUA.inputs['W'].default_value=f*.015
    if noche: e=1+.22*g; ESTRELLA.scale=(e,e,1); entrada(M['led'],'Emission Strength').default_value=.45+.7*g
    if gente: gente.baila(b*(.45 if ESC=='D' else 1),dict(B=.8,C=1.1,D=.7,E=.9,F=.15,G=1.35)[ESC])
    if conf: lluvia(f,dict(D=.4,F=.1).get(ESC,1))
    if ESC=='A':  # empieza por el final: besos por toda la cara y ella dormida en el hombro
        t=ease((f-20)/30); duda=suave(f,58,66,0,1)
        el.pose(pos=(-.85,0,0),sienta=.5,sube=.012*sin(f*.1),torso=(.03*mic*(o>0),-.03,.05),cab=(.03+.05*o-.03*duda,.04+.03*mic,.1*mic*(1-duda)+rebota(f,60,0,-.12)),manos=((-1.15,-.62,rebota(f,60,1.02,1.55)),(.62,-.75,1.0)),tipo=('abierta','puno'),pies=((-.42,-1.0),(.38,-1.05)),
            boca=o,ancho=an,sonrie=suave(f,96,104,-.2,.9),torcida=suave(f,96,104,0,.5),parp=pest(f,(2,50,92),.55),mira=(0,0) if f<98 else (suave(f,98,102,0,.55),0),cejas=(suave(f,56,64,.0,.1)+.05*o,-.12),besos=True)
        ella.pose(pos=(1.72,.02,0),sienta=.5,sube=.02*sin(f*.07),torso=(.02,-.23,0),cab=(.1+.012*sin(f*.07),-.12,.12),manos=((-.75,-.75,1.0),(.6,-.78,1.0)),pies=((-.34,-1.0),(.36,-1.05)),boca=.16+.07*sin(f*.07),ancho=.7,sonrie=0,parp=-.75,cejas=(-.03,-.05),lentes='arriba')
        camara((suave(f,0,108,-.62,-.1),-4.6-4.9*t-f*.004,3.1-.3*t),(-.78+.95*t,0,3.32-.8*t),44,3.75+4.9*t,.9)
    if ESC=='B':  # bloquea, y revolea el celular a la pileta
        tira=f>=58; pre=suave(f,46,56,0,1); sol=ease((f-56)/6)
        el.pose(pos=(0,-.2,0),giro=.0,sube=.015*w,torso=(.02,.04*v*.4,-.25*pre+.45*sol*(1-suave(f,64,78,0,.8))),cab=(suave(f,0,6,.34,.34)*(1-suave(f,30,36,0,1))+.04*o,.05*mic,suave(f,0,6,.2,.2)*(1-suave(f,30,36,0,1))),manos=((-1.02,-.55,1.2),(.55+.5*pre-.05*sol,-.95+.3*pre+.75*sol,1.95+.15*pre+.95*sol-1.2*suave(f,66,80,0,1))),tipo=('puno','celular' if not tira else 'abierta'),
            boca=o,ancho=an,sonrie=suave(f,60,70,.1,1),torcida=.4,parp=pest(f,(31,70),.6),mira=(.15,-.35) if f<31 else (0,0),cejas=(.02+.07*o,.0),alza=(0,max(0,w)*.1))
        t=f-58; CEL.location=(1.0+.02*t,.1+.3*t,3.2+.2*t-.03*t*t) if tira else (0,0,-9); CEL.rotation_euler=(t*.5,t*.2,t*.13)
        for i,q in enumerate(gotas):
            k=f-(58+15); a_=i*2.4; q.location=(1.5+cos(a_)*.05*k*(1+i%3),5.0+sin(a_)*.03*k,PISO+(.24+.02*(i%5))*k-.022*k*k) if k>0 else (0,0,-9)
        camara((-1.0+f*.008,-13.2+f*.01,2.75),(0,0,2.55),50,13,.9)
    if ESC=='C':  # fiesta total... hasta que se congela
        hel=suave(f,70,76,0,1); q=1-hel; s_=abs(sin(pi*b))*q; z=-1.45+.45*s_
        el.pose(pos=(0,-1.2,z),giro=.25*v*q,torso=(.05,.13*v*q,.12*v*q),cab=(-.08*q+.1*w*q,-.15*v*q,rebota(f,72,0,.22) if f>=72 else 0),manos=((-1.5+.15*v*q,-.3,2.75+.3*w*q-.5*hel),(1.5+.15*v*q,-.3,2.8-.3*w*q-.6*hel)),tipo=('vaso','abierta'),boca=o if o>.05 or f>70 else .75,ancho=an,sonrie=.9*q-.3*hel,lentes='ojos' if f<72 else float(rebota(f,72,0,1,.2,.35)),parp=1.0 if f>70 else .7,cejas=(.05+.16*hel,-.12),mira=(.3*hel,0))
        fl.location=(0,-1.15,-.93+.27*s_); fl.rotation_euler=(.09*w*q,.1*v*q,f*.015); fl.scale=(.92,.8,.9)
        cs=['#8b5cf6','#38b6ff','#ff5fa8','#ff9a4c']; i=int(b); L['r1'].color=hexa(cs[i%4])[:3]; L['r2'].color=hexa(cs[(i+1)%4])[:3]; L['g'].color=hexa(cs[(i+2)%4])[:3]
        camara((sin(b*.6)*1.3*q,-11.9+f*.012+3.4*suave(f,71,84,0,1),1.55+.5*hel),(0,-1,1.8+.35*hel),43,10.6-3.2*hel,.9,.05*v*q)
    if ESC=='D':  # llega ella, en cámara lenta: baja el abanico y guiña
        ba=suave(f,16,38,0,1); paso=sin(f*.11)
        el.pose(pos=(0,0,-40))
        ella.pose(pos=(0,-.6+suave(f,0,60,1.2,0),0),giro=.1*paso,sube=.03*abs(paso),torso=(0,.05*paso,.08*paso),cab=(.05-.08*ba,.1*ba-.03,-.15+.15*ba),manos=((-1.0,.02,1.05),(.34+.72*ba,-1.24+.54*ba,2.1-.25*ba)),tipo=('puno','abanico'),aban=(.12,-.28+.75*ba,0),pies=((-.26,-.12*paso),(.26,.12*paso)),alza=(max(0,paso)*.12,max(0,-paso)*.12),polo=(1,.4,-.2),boca=suave(f,36,46,0,.3),ancho=1.1,sonrie=suave(f,30,44,.2,1.1),torcida=.3,parp=.42,guino=.42-1.2*(1-abs(min(max((f-51)/5,-1),1))),cejas=(.05,.05),lentes='arriba')
        L['k'].energy=520; L['r1'].energy=1500; L['r2'].energy=1300; camara((.5-f*.008,-9.6+f*.03,2.75),(0,0,2.72),52,8.8-f*.03,.7)
    if ESC=='E':  # se tapa con el abanico; los ojos se le van solos
        d=(sin(f*.16)>.55); mi=.6*suave(f,18,22,0,1)*(1-suave(f,30,33,0,1))+.62*suave(f,60,63,0,1)*(1-suave(f,70,73,0,1)); te=.012*sin(f*2.3)*suave(f,30,78,0,1)
        el.pose(pos=(-.35,-.4,0),sube=te,torso=(.05,te,0),cab=(.05,-.05+te,-.12*suave(f,34,44,0,1)),manos=((-1.05,-.6,1.4),(.36,-1.32,2.12+suave(f,0,8,-.5,0))),tipo=('vaso','abanico'),aban=(.15,-.3+te,0),polo=(1,.2,-.5),boca=o*.5,ancho=an,sonrie=-.6,parp=pest(f,(4,34,55),1.0),mira=(mi,.05),cejas=(.08+.04*sin(f*.4),-.3))
        ella.pose(pos=(2.35,4.2,0),giro=-.2+.15*v,sube=.06*abs(w)-.06,torso=(0,.12*v,.12*v),cab=(0,-.12*v,0),manos=((-1.3,-.4,2.75+.3*v),(1.3,-.4,2.75-.3*v)),pies=((-.34,0),(.34,0)),boca=.4,sonrie=1,parp=.7,lentes='arriba')
        camara((-.1,-8.4+suave(f,0,78,0,2.3),3.3),(-.1,0,3.12),46,7.0-suave(f,0,78,0,2.3),.8)
    if ESC=='F':  # la miró
        gi=ease((f-1)/6)
        el.pose(pos=(-.35,-.4,0),cab=(0,.0,.62*gi),torso=(0,0,.2*gi),manos=((-1.05,-.6,1.4),(suave(f,0,8,.38,1.0),suave(f,0,8,-1.3,-.75),suave(f,0,8,2.12,1.3))),tipo=('vaso','abanico'),aban=(.15,suave(f,0,8,-.3,.9),0),boca=max(o,suave(f,20,24,0,.75)),ancho=an if f<22 else .8,sonrie=-.1,parp=1.05,mira=(.35*gi,0),cejas=(.17,-.32))
        ella.pose(pos=(2.35,4.2,0),giro=-.45,cab=(0,.1,0),torso=(0,.06,0),manos=((-1.0,.02,1.05),(1.3,-.5,2.3)),tipo=('puno','abierta'),pies=((-.34,0),(.34,0)),boca=.25,sonrie=1.1,parp=.5,lentes='arriba')
        camara((-.1,-6.1+f*.012,3.3),(-.05,0,3.15),46,4.7,.8)
    if ESC=='G':  # entra el tema
        n=int(b/4); s_=abs(sin(pi*b))
        el.pose(pos=(-1.35+.12*v,0,.16*s_),giro=.55+.15*v,torso=(.12*w,.2*v,.14*v),cab=(.16*w,-.18*v,.1*v),manos=((-1.35+.2*v,-.5,2.3+.6*w),(1.2+.2*v,-.75,2.35-.6*w)),tipo=('vaso','abierta'),pies=((-.46,.05*v),(.46,-.05*v)),alza=(max(0,v)*.35+.1*s_,max(0,-v)*.35+.1*s_),boca=.8-.25*g,sonrie=1,parp=pest(f,(30,62),.62),cejas=(.1+.05*g,-.12),mira=(.2,0))
        ella.pose(pos=(1.4-.12*v,.1,.12*s_),giro=-.55-.15*v,torso=(-.08*w,-.22*v,-.15*v),cab=(.12*w,.2*v,-.12*v),manos=((-1.3-.15*v,-.5,2.75+.35*v),(1.3-.15*v,-.5,2.8-.35*v)),tipo=('abierta','abanico'),pies=((-.36,0),(.36,0)),alza=(max(0,-v)*.32+.08*s_,max(0,v)*.32+.08*s_),boca=.5+.1*w,sonrie=1.1,parp=pest(f,(20,52),.55),cejas=(.08,-.05),lentes='arriba')
        cs=['#8b5cf6','#ff4f9a','#38b6ff','#ff8a3c']; i=int(b); L['r1'].color=hexa(cs[i%4])[:3]; L['r2'].color=hexa(cs[(i+1)%4])[:3]; L['g'].color=hexa(cs[(i+2)%4])[:3]; L['f'].color=hexa(cs[(i+3)%4])[:3]; L['r1'].energy=1100+500*g; L['r2'].energy=900+400*g
        an_=suave(f,0,67,-.42,.42); d=12.2-.7*g; camara((sin(an_)*d,-cos(an_)*d,1.0+.014*f),(0,0,2.55),44,d,.9,.06*v)
    if ESC=='H':  # "fue la última vez"... y ella abre un ojo
        abre=suave(f,64,69,0,1); cae=suave(f,142,150,0,1)
        el.pose(pos=(-.85,0,0),sienta=.5,sube=.012*sin(f*.1),torso=(.03*mic*(o>0),-.03,.05),cab=(.03+.05*o,.04+.03*mic*(o>0),.08*mic*(o>0)+suave(f,78,86,0,.22)*(1-suave(f,136,143,0,1))),manos=((-1.12,-.75,1.05+.55*suave(f,10,18,0,1)*(1-suave(f,54,62,0,1))),(.62,-.75,1.0)),tipo=('dedo' if f<58 else 'puno','puno'),pies=((-.42,-1.0),(.38,-1.05)),
            boca=o,ancho=an,sonrie=suave(f,50,58,.1,1.0)*(1-suave(f,76,84,0,1))-.75*suave(f,76,84,0,1),parp=pest(f,(6,46,104,146),.6)+.4*suave(f,74,80,0,1),mira=(.62*suave(f,72,76,0,1)*(1-suave(f,132,137,0,1)),0),cejas=(.04+.05*o+.12*suave(f,74,80,0,1),-.1-.15*suave(f,74,80,0,1)),besos=True)
        ella.pose(pos=(1.72,.02,0),sienta=.5,sube=.02*sin(f*.07),torso=(.02,-.23,0),cab=(.1+.012*sin(f*.07)+.03*oe,-.12,.12),manos=((-.75,-.75,1.0),(.6,-.78,1.0)),pies=((-.34,-1.0),(.36,-1.05)),boca=oe*.8,ancho=ane,sonrie=suave(f,144,152,-.1,1.0),torcida=.3*suave(f,144,152,0,1),parp=-.75,guino=-.75+1.25*abre-1.25*cae,mira=(-.45,0),cejas=(-.03+.05*abre*(1-cae),.0),lentes='arriba')
        camara((-.1+f*.003,-9.9+suave(f,62,150,0,1.9),2.8),(.2,0,2.55+.12*suave(f,62,150,0,1)),44,8.9-suave(f,62,150,0,1.9),.9)
S.render.engine='CYCLES'; c=S.cycles; c.samples=SPP; c.use_adaptive_sampling=False; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.denoising_prefilter='FAST'; c.max_bounces=3; c.diffuse_bounces=2; c.glossy_bounces=2; c.caustics_reflective=False; c.caustics_refractive=False; c.sample_clamp_indirect=4; S.render.use_persistent_data=True
S.render.resolution_x=W; S.render.resolution_y=H; S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=.4 if noche else .1
S.render.image_settings.file_format='JPEG'; S.render.image_settings.quality=95
BLUR=os.environ.get('BLUR')
if BLUR:
    S.render.use_motion_blur=True; S.render.motion_blur_shutter=float(BLUR)
    bpy.app.handlers.frame_change_pre.append(lambda sc,*a: cuadro(sc.frame_current+sc.frame_subframe))
q=sys.argv[6] if len(sys.argv)>6 else f'0:{DURA[ESC]}:2'
fs=list(range(*map(int,q.split(':')))) if ':' in q else [int(x) for x in q.split(',')]
os.makedirs(OUT,exist_ok=True); print('LISTA',ESC,round(time.process_time()),flush=True)
for f in fs:
    p=f'{OUT}/{ESC}{f:03d}.jpg'
    if os.path.exists(p): continue
    t=time.time(); S.frame_set(f); cuadro(f); S.render.filepath=p+'.tmp.jpg'; bpy.ops.render.render(write_still=True); os.replace(p+'.tmp.jpg',p); print('CUADRO',ESC,f,round(time.time()-t,1),flush=True)
