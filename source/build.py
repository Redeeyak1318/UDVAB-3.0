import bpy as b, math, os,sys
from math import radians as R,pi,sin,cos
from mathutils import Vector
os.chdir(os.path.dirname(os.path.abspath(__file__)))
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
def mat(name,c,m=.2,r=.29):
 a=b.data.materials.new(name);a.use_nodes=True
 p=a.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Metallic'].default_value=m;p.inputs['Roughness'].default_value=r;return a
O=mat('Signal orange',(.98,.124,.004));B=mat('Graphite',(.021,.024,.029),.52);S=mat('Machined steel',(.41,.43,.46),.86);W=mat('Ivory',(.82,.78,.72));D=mat('Rubber',(.007,.008,.01),0,.49)
def joint(n,par,pos,angle=0):
 global parent
 a=b.data.objects.new(side+'_'+n,None);s.collection.objects.link(a);a.parent=par;a.location=pos;a.rotation_euler.y=R(angle);parent=a;return a
def part(m,pos,rot,bevel):
 a=b.context.object;a.data.materials.append(m);a.parent=parent;a.location=pos;a.rotation_euler=rot
 if bevel:
  v=a.modifiers.new('edge','BEVEL');v.width=bevel;v.segments=3;v.harden_normals=True
 return a
def box(m,pos,size,v=.025,rot=(0,0,0)):
 b.ops.mesh.primitive_cube_add(size=1);a=b.context.object;a.dimensions=size;b.ops.object.transform_apply(location=False,rotation=False,scale=True);return part(m,pos,rot,v)
def cy(m,pos,rad,h,axis=False,v=.01,N=32,top=None):
 b.ops.mesh.primitive_cone_add(vertices=N,radius1=rad,radius2=rad if top is None else top,depth=h)
 a=part(m,pos,(pi/2 if axis else 0,0,0),v)
 for f in a.data.polygons:f.use_smooth=len(f.vertices)==4
 return a
def hose(pts,r=.065):
 c=b.data.curves.new('hose','CURVE');c.dimensions='3D';c.resolution_u=8;c.bevel_depth=r;c.bevel_resolution=2
 q=c.splines.new('BEZIER');q.bezier_points.add(len(pts)-1)
 for k,p in zip(q.bezier_points,pts):k.co=p;k.handle_left_type=k.handle_right_type='AUTO'
 a=b.data.objects.new('loom',c);s.collection.objects.link(a);a.parent=parent;c.materials.append(D)
def ring(z,r,h,m):cy(m,(0,0,z),r,h,v=min(.018,h/5))
def hub(r,l):
 cy(O,(0,0,0),r,l,True,.045,48)
 for k in [-1,1]:
  for m,d,t in [(B,.82,.016),(S,.74,.049),(O,.68,.08),(B,.42,.112)]:
   cy(m,(0,k*(l/2+t),0),r*d,.04,True,.006)
  for j in range(8):
   a=j*pi/4;cy(S,(r*.56*cos(a),k*(l/2+.11),r*.56*sin(a)),r*.045,.025,True,0,6)
def swing(a,delta,axis=1):
 x=a.rotation_euler[axis]
 for f,w in [(1,0),(8,.02),(22,.42),(38,.94),(49,1)]:
  a.rotation_euler[axis]=x+R(delta*w);a.keyframe_insert('rotation_euler',frame=f)
 a.rotation_euler[axis]=x
s.render.fps=24;s.frame_start=1;s.frame_end=49
for side in ['L','R']:
 root=joint('Mount',None,(-5.6 if side=='L' else 5.6,0,0));root.rotation_euler.z=0 if side=='L' else pi
 box(B,(0,0,.07),(1.94,1.6,.14),.055)
 box(W,(0,0,.45),(1.68,1.34,.75),.105)
 for k in [-1,1]:
  for i in [-1,0,1]:box(O,(i*.32,k*.673,.46),(.18,.012,.28),.002,(0,R(34),0))
  for x in [-.85,.85]:
   cy(S,(x,k*.675,.17),.065,.09,N=6)
   box(B,(x,k*.39,.38),(.055,.16,.45))
 ring(.86,.69,.12,S);ring(.96,.65,.1,B)
 base=joint('Base',root,(0,0,1));swing(base,3,2)
 ring(.07,.65,.14,O);ring(.17,.52,.08,B);ring(.3,.5,.21,O)
 arm=joint('Shoulder',base,(0,0,.56),-10);swing(arm,-3)
 hub(.52,.88)
 box(O,(0,0,1.41),(.77,.67,2.88),.16)
 for k in [-1,1]:
  box(O,(0,k*.335,1.49),(.47,.045,1.92),.022)
  box(B,(0,k*.366,1.08),(.27,.018,.18),.005)
  for i in range(3):box(S,(0,k*.377,1.04+i*.04),(.19,.01,.012),0)
 hose([(-.2,0,-.04),(-.62,0,.45),(-.47,0,1.9),(-.55,0,2.97),(-.25,0,3.14)],.087)
 for z in [.85,1.85]:box(B,(-.45,0,z),(.18,.24,.105))
 elbow=joint('Elbow',arm,(0,0,2.87),135);swing(elbow,22)
 hub(.465,.79)
 ring(.57,.32,.42,O);ring(.805,.296,.08,B)
 cy(O,(0,0,1.63),.31,1.62,False,.045,40,.236)
 ring(2.42,.245,.075,S);ring(2.51,.27,.13,O)
 hose([(-.15,0,-.26),(-.63,0,-.12),(-.48,0,.66),(-.34,0,1.84),(-.22,0,2.44)])
 for z in [1.1,2.1]:box(B,(-.34,0,z),(.22,.17,.08))
 wrist=joint('Wrist',elbow,(0,0,2.64),29);swing(wrist,-14)
 hub(.276,.48)
 for z,r,h,m in [(.27,.195,.14,O),(.366,.204,.065,B),(.46,.16,.14,S),(.55,.195,.07,B),(.62,.16,.08,S)]:ring(z,r,h,m)
 tool=joint('Tool',wrist,(0,0,.675));box(B,(0,0,.08),(.51,.28,.185))
 for k in [-1,1]:
  jaw=joint('Jaw'+('A' if k<0 else 'B'),tool,(k*.18,0,.14),k*10);swing(jaw,-k*12)
  cy(S,(0,0,0),.085,.285,True);box(S,(0,0,.14),(.105,.13,.29),.02)
  box(B,(-k*.042,0,.355),(.097,.114,.225),.014,(0,R(-k*24),0))
  box(D,(-k*.109,0,.465),(.065,.123,.112),.01)
s.frame_set(1)
b.ops.object.select_all(action='DESELECT')
for o in list(b.data.objects):
 if o.type!='EMPTY':o.select_set(True);b.context.view_layer.objects.active=o
b.ops.object.convert(target='MESH')
for e in [o for o in s.objects if o.type=='EMPTY']:
 group=[x for x in e.children if x.type=='MESH']
 if group:
  b.ops.object.select_all(action='DESELECT')
  for o in group:o.select_set(True)
  b.context.view_layer.objects.active=group[0]
  if len(group)>1:b.ops.object.join()
  group[0].name=e.name+'_housing'
b.ops.export_scene.gltf(filepath=os.path.abspath('UDVAB-Arms.glb'),export_animation_mode='SCENE',export_force_sampling=True)
s.render.engine='CYCLES';s.cycles.samples=12;s.cycles.use_denoising=False;s.render.film_transparent=True
s.world=b.data.worlds.new('lab');s.world.color=(.63,.63,.63)
for pos,power,size in [((-5,-4,7),520,5),((5,-4,7),520,5),((0,2,6),900,4)]:
 b.ops.object.light_add(type='AREA',location=pos);a=b.context.object;a.data.energy=power;a.data.size=size;a.rotation_euler=(Vector((pos[0]*.8,0,2))-a.location).to_track_quat('-Z','Y').to_euler()
b.ops.mesh.primitive_plane_add(size=50);b.context.object.is_shadow_catcher=True
b.ops.object.camera_add(location=(0,-16,2.08),rotation=(pi/2+.035,0,0));s.camera=b.context.object;s.camera.data.lens=39.3
s.use_nodes=True;t=s.node_tree;t.nodes.clear()
def node(n):return t.nodes.new('CompositorNode'+n)
im=node('Image');im.image=b.data.images.load(os.path.abspath('Lab.png'));rl=node('RLayers');alpha=node('AlphaOver');out=node('Composite')
for a,c,i in [(im,alpha,1),(rl,alpha,2),(alpha,out,0)]:t.links.new(a.outputs[0],c.inputs[i])
s.view_settings.view_transform='Standard';s.render.resolution_x,s.render.resolution_y=im.image.size;s.render.resolution_percentage=100
for f in [1,49]:
 s.frame_set(f);s.render.filepath=os.path.abspath('Pose-%02d.png'%f);b.ops.render.render(write_still=True)
