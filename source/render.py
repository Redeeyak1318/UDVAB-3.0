import bpy as b,os
from mathutils import Vector
from math import pi
os.chdir(os.path.dirname(os.path.abspath(__file__)))
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene;s.render.fps=24
for model in ['robotic-arms','mechanical-doors']:b.ops.import_scene.gltf(filepath=os.path.abspath('../public/models/'+model+'.glb'))
for o in s.objects:
 if o.animation_data and o.animation_data.action:
  for c in o.animation_data.action.fcurves:
   for pt in c.keyframe_points:
    x=pt.co.x;pt.co.x=32+x*.5 if o.name in ['LeftLeaf','RightLeaf'] else 6+(x-1)*.875
   c.update()
mask=b.data.objects['PortalMask'];m=mask.active_material;t=m.node_tree;t.links.new(t.nodes.new('ShaderNodeHoldout').outputs[0],t.nodes['Material Output'].inputs[0]);mask.visible_shadow=False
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
s.render.resolution_x=960;s.render.resolution_y=540;s.cycles.samples=8
scale=node('Scale');scale.space='RENDER_SIZE';t.links.new(im.outputs[0],scale.inputs[0]);t.links.new(scale.outputs[0],alpha.inputs[1])
os.makedirs('sequence',exist_ok=True)
for f in range(0,65,2):
 s.frame_set(f);print('POSITIONS',f,b.data.objects['LeftLeaf'].location.x,b.data.objects['L_Tool'].matrix_world.translation.x)
 s.render.filepath=os.path.abspath('sequence/%03d.png'%(f//2));b.ops.render.render(write_still=True)
