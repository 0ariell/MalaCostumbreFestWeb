"""Prueba de personaje 3D con Blender (paquete bpy de Python 3.13, instalado fuera del proyecto).
Uso: python personaje.py <ancho> <alto> <muestras> <salida.png>  ·  540 960 14 tarda unos 13 s por imagen."""
import bpy, math, random, sys, time
from mathutils import Vector as V
W,H,SPP,OUT=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
random.seed(16); bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; C=bpy.context
def hexa(h): 
    c=[int(h[i:i+2],16)/255 for i in(1,3,5)]; return tuple((x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
def mat(n,c,r=.5,sss=0,em=0,metal=0,coat=0,trans=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; I=b.inputs
    I['Base Color'].default_value=hexa(c); I['Roughness'].default_value=r; I['Metallic'].default_value=metal
    I['Subsurface Weight'].default_value=sss; I['Subsurface Radius'].default_value=(.35,.12,.06); I['Subsurface Scale'].default_value=.18
    I['Coat Weight'].default_value=coat; I['Transmission Weight'].default_value=trans
    if em: I['Emission Color'].default_value=hexa(c); I['Emission Strength'].default_value=em
    return m
skin=mat('piel','#c98465',.42,.35); hair=mat('pelo','#1d0f22',.55); beard=mat('barba','#24131f',.75); shirt=mat('camisa','#5b2fd0',.6); star=mat('estrella','#d6ccff',.5)
short=mat('short','#171028',.7); white=mat('blanco','#f7f4ff',.12,coat=1); black=mat('negro','#050308',.08,coat=1); brown=mat('iris','#5a2f17',.2,coat=1)
gold=mat('plata','#e8e2ff',.18,metal=1); lens=mat('lente','#7a45f5',.06,metal=.6,coat=1); cup=mat('vaso','#a57bff',.12,trans=.55,coat=1); teeth=mat('dientes','#ffffff',.25); mouth=mat('boca','#3a0a18',.6); tongue=mat('lengua','#c8475f',.4,.2)
def ob(o,m,smooth=True):
    o.data.materials.append(m)
    if smooth: 
        for p in o.data.polygons: p.use_smooth=True
    return o
def esf(l,s,m,rot=(0,0,0),seg=48):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=seg//2,location=l,rotation=rot); o=C.object; o.scale=s if hasattr(s,'__len__') else (s,)*3; return ob(o,m)
def tubo(pts,rs,m):
    cu=bpy.data.curves.new('t','CURVE'); cu.dimensions='3D'; cu.bevel_depth=1; cu.bevel_resolution=10; cu.resolution_u=16; cu.use_fill_caps=True
    sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
    for b,p,r in zip(sp.bezier_points,pts,rs): b.co=p; b.radius=r; b.handle_left_type=b.handle_right_type='AUTO'
    o=bpy.data.objects.new('t',cu); S.collection.objects.link(o); cu.materials.append(m); return o
def perfil(pts,m,loc,sc=(1,1,1),seg=64):
    vs=[];fs=[]
    for r,z in pts:
        for k in range(seg): a=2*math.pi*k/seg; vs.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(len(pts)-1):
        for k in range(seg): fs.append((i*seg+k,i*seg+(k+1)%seg,(i+1)*seg+(k+1)%seg,(i+1)*seg+k))
    me=bpy.data.meshes.new('p'); me.from_pydata(vs,[],fs); o=bpy.data.objects.new('p',me); S.collection.objects.link(o); o.location=loc; o.scale=sc; return ob(o,m)
def fundir(objs,m,vox):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    C.view_layer.objects.active=objs[0]; bpy.ops.object.convert(target='MESH'); bpy.ops.object.join(); o=C.object
    r=o.modifiers.new('r','REMESH'); r.mode='VOXEL'; r.voxel_size=vox; r.use_smooth_shade=True
    s=o.modifiers.new('s','SMOOTH'); s.factor=.6; s.iterations=14; o.data.materials.clear(); o.data.materials.append(m); return o
# frente = -Y. Cabeza centrada en z=3.55
Z=3.55
cab=[esf((0,0,Z+.12),(.98,.92,.96),skin),esf((0,-.1,Z-.42),(.8,.74,.62),skin),esf((-.52,-.42,Z-.24),.36,skin),esf((.52,-.42,Z-.24),.36,skin),esf((-.98,.05,Z-.05),(.14,.2,.27),skin),esf((.98,.05,Z-.05),(.14,.2,.27),skin),tubo([(0,.05,Z-1.35),(0,.05,Z-.7)],[.3,.3],skin)]
fundir(cab,skin,.045)
nar=[esf((0,-1.0,Z-.1),(.17,.17,.15),skin),esf((-.12,-.93,Z-.13),.09,skin),esf((.12,-.93,Z-.13),.09,skin),esf((0,-.9,Z+.05),(.1,.12,.22),skin)]; fundir(nar,skin,.022)
# ojos: miran a cámara
for x in(-.36,.36):
    esf((x,-.68,Z+.2),(.29,.25,.32),white); d=V((-x*.12,-1,.02)).normalized(); c=V((x,-.68,Z+.2))
    esf(c+d*.185,(.17,.085,.17),brown); esf(c+d*.232,(.095,.05,.095),black); esf(c+d*.275+V((.05,0,.07)),.028,mat('brillo','#ffffff',.1,em=3))
    o=esf((x,-.655,Z+.225),(.308,.27,.332),skin); bm=o.modifiers.new('b','BOOLEAN'); bm.operation='DIFFERENCE'
    bpy.ops.mesh.primitive_cube_add(size=2,location=(x,-.7,Z-.6),rotation=(.12,.1 if x<0 else -.1,0)); q=C.object; q.scale=(1,1,1.03); q.hide_render=True; bm.object=q
    s=1 if x>0 else -1
    tubo([(x-s*.22,-.93,Z+.69),(x+s*.04,-.93,Z+.8),(x+s*.31,-.76,Z+.66)],[.05,.075,.03],hair)
# barba con volumen y sonrisa abierta
bar=[]
for i in range(210):
    a=random.uniform(-1.25,1.25); b=random.uniform(-1.12,-.36)
    if abs(a)<.5 and b>-.68: continue
    if b>-.5 and abs(a)<.98: continue
    p=V((math.sin(a)*math.cos(b)*.9,-math.cos(a)*math.cos(b)*.9-.05,Z-.12+math.sin(b)*.95)); bar.append(esf(p,random.uniform(.1,.13),beard,seg=20))
for k in range(15):
    t=(k-7)/7; bar.append(esf((t*.37,-.905+.14*t*t,Z-.285-.07*abs(t)),(.07,.075,.055),beard,seg=12))
bo=fundir(bar,beard,.022); bo.modifiers['s'].iterations=9
esf((0,-.79,Z-.52),(.33,.16,.19),mouth); esf((0,-.885,Z-.43),(.27,.07,.065),teeth); esf((0,-.87,Z-.63),(.18,.08,.07),tongue)
# rulos
rul=[]
for i in range(330):
    a=random.uniform(0,2*math.pi); b=random.uniform(.0,1.5); p=V((math.cos(a)*math.cos(b),math.sin(a)*math.cos(b),math.sin(b)))
    if p.y<-.3 and p.z<.62: continue
    r=random.uniform(.12,.2); c=V((p.x*1.02,p.y*.98+.05,Z+.2+p.z*.98)); 
    bpy.ops.mesh.primitive_torus_add(location=c,rotation=(random.random()*6,random.random()*6,0),major_radius=r*.62,minor_radius=r*.46,major_segments=16,minor_segments=8); rul.append(ob(C.object,hair))
esf((0,.1,Z+.22),(1.0,.93,.95),hair)
# anteojos en la cabeza
for x in(-.37,.37):
    o=esf((x,-.86,Z+1.06),(.33,.07,.24),lens,(-.75,0,0)); 
    bpy.ops.mesh.primitive_torus_add(location=(x,-.85,Z+1.06),rotation=(math.pi/2-.75,0,0),major_radius=.31,minor_radius=.035,major_segments=48); t=ob(C.object,black); t.scale=(1.06,.76,1)
tubo([(-.08,-.9,Z+1.08),(.08,-.9,Z+1.08)],[.03,.03],black)
# torso y camisa
fundir([esf((0,.05,1.55),(.72,.46,.8),shirt),esf((0,.05,2.0),(.86,.44,.36),shirt),esf((0,.05,1.05),(.68,.47,.4),shirt)],shirt,.045)
pecho=esf((0,-.12,2.03),(.27,.36,.42),skin)
for s in(-1,1): tubo([(s*.13,-.42,2.4),(s*.3,-.5,2.16),(s*.08,-.5,1.74)],[.05,.075,.03],shirt)
def est(c,n,r,m):
    vs=[];
    for k in range(8): q=r if k%2==0 else r*.3; a=k*math.pi/4; vs.append((q*math.cos(a),q*math.sin(a),0))
    me=bpy.data.meshes.new('e'); me.from_pydata(vs,[],[tuple(range(8))]); o=bpy.data.objects.new('e',me); S.collection.objects.link(o); o.location=c; o.rotation_euler=V(n).to_track_quat('Z','Y').to_euler(); so=o.modifiers.new('s','SOLIDIFY'); so.thickness=.03; so.offset=0; me.materials.append(m)
for x,z,r in((-.42,1.9,.13),(.44,1.62,.14),(-.3,1.45,.11),(.27,1.22,.1),(-.52,1.18,.12),(.0,1.36,.08),(.5,2.02,.09)):
    y=-.46*math.sqrt(max(.02,1-(x/.76)**2)); est((x,y-.035,z),(x*.9,-1,0.05),r,star)
for k in range(25):
    t=(k-12)/12; esf((t*.24,-.43-.06*(1-t*t),2.32-.36*(1-t*t)),.021,gold,seg=12)
est((0,-.53,1.93),(0,-1,0),.09,gold)
# brazos: vaso arriba y saludo
def brazo(s,codo,mano):
    h=V((s*.78,.05,2.08)); m=(h+codo)/2; tubo([h,m,h.lerp(codo,.85)],[.25,.26,.29],shirt); fundir([tubo([h.lerp(codo,.6),codo,mano],[.17,.17,.13],skin),esf(mano,(.2,.17,.21),skin)],skin,.03)
mL=V((-1.22,-.7,2.3)); brazo(-1,V((-1.3,-.05,1.45)),mL)
mR=V((1.36,-.3,2.92)); brazo(1,V((1.38,.0,1.82)),mR)
for k,a in enumerate((-.42,-.14,.14,.42)): tubo([mR+V((a*.33,-.02,.1)),mR+V((a*.62,-.03,.3)),mR+V((a*.85,-.05,.46-.05*abs(a)))],[.068,.066,.055],skin)
tubo([mR+V((-.12,-.05,0)),mR+V((-.27,-.09,.1)),mR+V((-.33,-.1,.22))],[.075,.07,.055],skin)
cz=mL+V((.05,-.2,-.18)); perfil([(0,0),(.17,0),(.19,.02),(.255,.68),(.265,.7),(.24,.7),(.18,.05),(0,.05)],cup,cz); perfil([(0,.05),(.17,.05),(.225,.56),(0,.56)],mat('trago','#ff8a3c',.15,trans=.3),cz)
tubo([cz+V((0,0,.1)),cz+V((.16,.02,1.0)),cz+V((.28,.02,1.04))],[.03,.03,.03],white)
for k in range(4): tubo([mL+V((.17,-.12,.13-k*.1)),mL+V((.16,-.42,.12-k*.1)),mL+V((-.05,-.49,.1-k*.1))],[.062,.062,.055],skin)
fundir([esf((0,.05,.75),(.7,.48,.42),short),tubo([(-.34,.05,.6),(-.37,.03,-.3)],[.35,.36],short),tubo([(.34,.05,.6),(.37,.03,-.3)],[.35,.36],short)],short,.05)
# fondo: agua, público desenfocado, guirnalda
bpy.ops.mesh.primitive_plane_add(size=80,location=(0,20,-.6)); ob(C.object,mat('piso','#2a1358',.25),False)
bpy.ops.mesh.primitive_plane_add(size=1,location=(0,7,-.5)); w=C.object; w.scale=(26,7,1); ob(w,mat('agua','#2b6bff',.08,em=.7),False)
for k in range(34):
    x=random.uniform(-8,8); y=random.uniform(11,14); z=random.uniform(.6,1.4); c=random.choice(['#8b5cf6','#d6ccff','#5b2fd0','#ff9a5c','#38c6ff']); esf((x,y,z),(.6,.45,1.0),mat('r',c,.7),seg=16); esf((x,y,z+1.35),.44,skin,seg=16); esf((x,y+.06,z+1.5),.45,hair,seg=16)
amb=mat('foco','#ffb066',.5,em=26)
for f,(y,z0) in enumerate(((5,6.2),(9,6.9))):
    for k in range(17):
        x=-8+k; esf((x+f*.4,y,z0-.9*math.sin((k%8)/8*math.pi)),.085,amb,seg=12)
def luz(t,l,e,c,sz,to=(0,0,3)):
    d=bpy.data.lights.new('l',t); d.energy=e; d.color=hexa(c)[:3]; o=bpy.data.objects.new('l',d); S.collection.objects.link(o); o.location=l; o.rotation_euler=(V(to)-V(l)).to_track_quat('-Z','Y').to_euler()
    if t=='AREA': d.size=sz
luz('AREA',(-3.2,-5.2,6),560,'#ffd9b8',2.6); luz('AREA',(4.4,-3,3.2),170,'#a58bff',3); luz('AREA',(3,3.6,5.6),620,'#8b5cf6',1.6); luz('AREA',(-3.6,3.2,4),420,'#38b6ff',1.6); luz('AREA',(0,9,7),900,'#8b5cf6',6,(0,13,0))
wo=bpy.data.worlds.new('w'); S.world=wo; wo.use_nodes=True; wo.node_tree.nodes['Background'].inputs[0].default_value=hexa('#1a0b3a'); wo.node_tree.nodes['Background'].inputs[1].default_value=.7
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera=co; co.location=(.25,-10.6,3.1); co.rotation_euler=(V((.03,0,3.05))-co.location).to_track_quat('-Z','Y').to_euler(); cam.lens=62; cam.sensor_fit='VERTICAL'; cam.sensor_height=36; cam.dof.use_dof=True; cam.dof.focus_distance=9.75; cam.dof.aperture_fstop=.5
S.render.engine=sys.argv[5] if len(sys.argv)>5 else 'CYCLES'; S.eevee.taa_render_samples=SPP; S.cycles.samples=SPP; S.cycles.use_adaptive_sampling=True; S.cycles.use_denoising=True; S.cycles.denoiser='OPENIMAGEDENOISE'; S.cycles.max_bounces=4; S.cycles.adaptive_threshold=.05; S.cycles.denoising_prefilter='FAST'
S.render.resolution_x=W; S.render.resolution_y=H; S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=.35; S.render.filepath=OUT
t=time.time(); bpy.ops.render.render(write_still=True); print('RENDER',round(time.time()-t,1),'s')
