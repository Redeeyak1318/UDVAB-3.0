import bpy as b,os,math,json,struct
from mathutils import Vector
from math import sin,cos,pi
os.chdir(os.path.dirname(os.path.abspath(__file__)))
b.ops.wm.read_factory_settings(use_empty=True);s=b.context.scene;s.render.fps=24;s.frame_start=0;s.frame_end=48
def material(name,color,m=.4):
 a=b.data.materials.new(name);a.use_nodes=True;p=a.node_tree.nodes['Principled BSDF'];p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=m;p.inputs['Roughness'].default_value=.32;return a
B=material('Seals',(.009,.011,.013));G=material('Carbon',(.045,.052,.061));T=material('Titanium',(.19,.205,.215),.78);W=material('Ceramic',(.68,.64,.59));O=material('Orange',(1,.091,.002),.2);L=material('Illuminated',(1,.31,.01));P=L.node_tree.nodes['Principled BSDF'];P.inputs['Emission Color'].default_value=(1,.19,.012,1);P.inputs['Emission Strength'].default_value=3
# Unproject reference pixels onto the lab wall.
def world(u,v,y):
 a=.035;h=(470.5-v)*36/(1672*39.3);k=(y+16)/(cos(a)-h*sin(a))
 return ((u-836)*36/(1672*39.3)*k,y,2.08+k*(sin(a)+h*cos(a)))
def panel(mat,x,z,w,h,t,depth=.032,bevel=.012,angle=0):
 b.ops.mesh.primitive_cube_add(size=1);o=b.context.object;o.dimensions=(w,depth,h);b.ops.object.transform_apply(location=False,rotation=False,scale=True);o.location=(k*x,4-t,z);o.rotation_euler.y=angle*k;o.data.materials.append(mat)
 if bevel:
  md=o.modifiers.new('Bevel','BEVEL');md.width=bevel;md.segments=2
for k,name in [(-1,'LeftLeaf'),(1,'RightLeaf')]:
 b.ops.object.select_all(action='DESELECT')
 panel(B,1.24,2.46,2.48,3.18,0,.14,.018)
 panel(G,1.25,2.46,2.42,2.92,.08,.06,.025)
 for z in [1.35,3.53]:
  panel(W,1.29,z,2.38,.57,.132,.08,.032)
  panel(T,1.28,z,2.34,.023,.176,.008,.001)
 panel(T,.156,2.43,.15,1.42,.15,.08)
 panel(B,.16,2.43,.077,1.24,.2)
 panel(L,.16,2.43,.029,.87,.22,.012,.003)
 panel(B,1.22,2.43,1.85,1.35,.12,.04)
 panel(G,1.22,2.43,1.79,1.27,.15,.05)
 for j in range(3):panel(O,.61+j*.25,2.44,.143,.48,.182,.015,.005,.59)
 for z in [1.96,2.91]:
  for x in [.46,1.76]:panel(T,x,z,.06,.06,.19,.02,.008)
 for j in range(6):panel(B,1.59,2.2+j*.095,.55,.046,.185,.024,.009)
 for o in s.objects:o.select_set(o.name.startswith('Cube'))
 b.ops.object.convert(target='MESH');b.ops.object.join();o=b.context.object;o.name=name
 x=o.location.x
 for f,w in [(0,0),(48,1)]:
  o.location.x=x+2.44*w*k;o.keyframe_insert('location',frame=f)
s.frame_set(0)
inner=[(721,380),(951,380),(1030,452),(1030,549),(961,617),(711,617),(641,549),(641,452)]
outer=[(460,300),(1212,300),(1412,400),(1412,620),(1212,700),(460,700),(260,620),(260,400)]
me=b.data.meshes.new('Screen');me.from_pydata([world(x,y,3.69) for x,y in inner+outer],[],[(i,i+8,8+(i+1)%8,(i+1)%8) for i in range(8)])
o=b.data.objects.new('PortalMask',me);s.collection.objects.link(o);me.materials.append(material('DepthOnly',(.2,.2,.2)))
path='../public/models/mechanical-doors.glb'
b.ops.export_scene.gltf(filepath=os.path.abspath(path),export_animation_mode='SCENE',export_force_sampling=True)
with open(path,'rb') as f:
 f.seek(12);j=json.loads(f.read(struct.unpack('<I',f.read(4))[0]+4)[4:]);blob=f.read()
a=dict(name='OpenDoors',channels=[],samplers=[])
for part in j['animations']:
 for c in part['channels']:
  c['sampler']+=len(a['samplers']);a['channels'].append(c)
 a['samplers']+=part['samplers']
assert len(a['channels'])==2
j['animations']=[a]
data=json.dumps(j,separators=(',',':')).encode();data+=b' '*(-len(data)%4)
open(path,'wb').write(struct.pack('<4sIII4s',b'glTF',2,len(data)+20+len(blob),len(data),b'JSON')+data+blob)
