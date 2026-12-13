"""Blender 5.3 background render. Optional arguments after -- are output folder and resolution %."""
import sys
from math import radians, sin, cos
from pathlib import Path

import bpy
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parents[2]
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
OUT = Path(args[0]) if args else ROOT/'docs/qa/carnival-v1'
OUT.mkdir(parents=True, exist_ok=True)
PERCENT = int(args[1]) if len(args)>1 else 100

# Rows are independent strips of the orthographic image. Widths reserve extra
# space for the long rail and cord. Angles are relative to the viewer.
PROPS = [
    [('start_light',2.35,23),('trophy_stand',2.95,18),('speaker_post',2.5,-19),('parasol',4.2,19)],
    [('confetti_cannon',2.8,43),('toy_shrub',2.55,24),('corner_bumper',3.05,23),('bunting_strand',3.6,12)],
    [('tile_star',2.4,23),('tile_hazard',2.4,28),('tile_boost',2.4,22),('tile_warp',2.4,-22),
     ('leader_crown',2.4,19)]]
ACCENTS = [[('gear_cluster',6,20),('hazard_collar',6,26)],
           [('spring_collar',6,25),('status_beacon',6,21)]]


def area(name, location, power, width, height):
    data = bpy.data.lights.new(name,'AREA')
    data.energy, data.shape, data.size, data.size_y = power,'RECTANGLE',width,height
    light = bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(light)
    light.location = location
    light.rotation_euler = (-Vector(location)).to_track_quat('-Z','Y').to_euler()


def render(kit, rows, degrees, height):
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'assets/blender/carnival-v1'/(kit+'-kit.blend')))
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24 if PERCENT >= 75 else 5
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.render.resolution_percentage = PERCENT
    scene.render.resolution_x = 2880 if rows == PROPS else 2208
    scene.render.resolution_y = int(scene.render.resolution_x*height/12)
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = -.68
    scene.world = bpy.data.worlds.new('Softbox')
    scene.world.color = (.38,.395,.43)
    # Leave the saved assets untouched. Transform only the review scene.
    angle = radians(degrees)
    screen_up = Vector((0,sin(angle),cos(angle)))
    eye = Vector((0,-cos(angle),sin(angle)))
    cam = bpy.data.objects.new('Studio',bpy.data.cameras.new('Studio'))
    scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 12
    cam.location = eye*34
    cam.rotation_euler = (-eye).to_track_quat('-Z','Y').to_euler()
    scene.camera = cam

    for group in scene.collection.children:
        group.hide_render = group.hide_viewport = False
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for row,items in enumerate(rows):
        x = -6
        for key,width,yaw in items:
            name = ('prop_' if rows == PROPS else 'mech_')+key
            root = bpy.data.objects[name]
            spin = Matrix.Rotation(radians(yaw),3,'Z')
            pts = [spin @ (obj.matrix_world @ v.co) for obj in root.children
                   for v in obj.evaluated_get(dg).data.vertices]
            xs,ys = [p.x for p in pts],[p.dot(screen_up) for p in pts]
            h = height/len(rows)
            scale = min(.81*width/(max(xs)-min(xs)),.79*h/(max(ys)-min(ys)))
            root.scale = (scale,)*3
            root.rotation_euler.z = radians(yaw)
            root.location.x = x+width*.5-scale*(min(xs)+max(xs))/2
            root.location.y = (height/2-h*(row+.48)-scale*(min(ys)+max(ys))/2)/sin(angle)
            x += width

    bpy.ops.mesh.primitive_plane_add(size=120)
    floor = bpy.data.materials.new('Ivory sweep')
    shader = floor.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = (.63,.605,.53,1)
    shader.inputs['Roughness'].default_value = 1
    shader.inputs['Emission Color'].default_value = (.306,.294,.257,1)
    shader.inputs['Emission Strength'].default_value = 1
    bpy.context.object.data.materials.append(floor)
    area('Key',(-12,-14,21),4900,14,10)
    area('Fill',(18,-9,12),2400,7,14)
    area('Rim',(1,15,18),4100,14,7)
    bpy.ops.object.light_add(type='SUN',rotation=(radians(27),radians(-31),0))
    bpy.context.object.data.energy = 2.45
    bpy.context.object.data.angle = .32
    scene.render.filepath = str(OUT/('phase2-'+kit+'-sheet.png'))
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    bpy.ops.render.render(write_still=True)


render('carnival-props',PROPS,22,8)
render('mechanism-accents',ACCENTS,23,10)
