"""Review the published GLBs in Blender 5.3. All staging is transient."""
from math import cos, radians, sin
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / 'public/models/carnival-v1'
OUT = ROOT / '.local/previews/blender'
RACERS = ROOT / 'assets/blender/toy-racers.blend'
# Each row has its own allocation of frame width. Small fittings get a closer view.
ROWS = [
    [('prop_start_light', 2, 23), ('prop_speaker_post', 2, -24), ('prop_parasol', 3, 18),
     ('prop_trophy_stand', 2.6, 20), ('prop_toy_shrub', 2.6, -22)],
    [('prop_bunting_strand', 3.6, 16), ('prop_corner_bumper', 3.2, -24),
     ('prop_confetti_cannon', 2.7, 37), ('prop_leader_crown', 2.3, 25), ('mech_gear_cluster', 2.5, -21)],
    [('prop_tile_star', 2, 20), ('prop_tile_hazard', 1.6, 24), ('prop_tile_boost', 2, -22),
     ('prop_tile_warp', 1.7, 22), ('mech_hazard_collar', 2.2, 27),
     ('mech_spring_collar', 1.9, -26), ('mech_status_beacon', 1.7, 23)],
]


def show_occlusion(mat):
    # The importer parks ORM.R on a metadata node. Make that channel visible
    # in the Cycles review, with a partial mix to allow for real bounce shadows.
    tree = mat.node_tree
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    base = shader.inputs['Base Color']
    occlusion = next(n.inputs['Occlusion'] for n in tree.nodes
                     if n.type == 'GROUP' and n.inputs.get('Occlusion') is not None)
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = .42
    tree.links.new(base.links[0].from_socket, mix.inputs[6])
    tree.links.new(occlusion.links[0].from_socket, mix.inputs[7])
    tree.links.new(mix.outputs[2], base)


def studio(hero):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 96 if hero else 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.view_settings.view_transform = 'AgX'
    scene.world = bpy.data.worlds.new('Studio ambient')
    scene.world.color = (.075, .093, .13) if hero else (.42, .45, .5)

    for kit, atlas in [('carnival-props-kit', 'carnival_pbr_atlas'),
                       ('mechanism-accents-kit', 'mechanism_pbr_atlas')]:
        result = bpy.ops.import_scene.gltf(filepath=str(MODELS / (kit + '.glb')))
        if 'FINISHED' not in result:
            raise RuntimeError('Unable to import ' + kit)
        show_occlusion(bpy.data.materials[atlas])
    bpy.context.view_layer.update()
    parts = {obj.name: obj for obj in scene.objects if obj.name.startswith(('prop_', 'mech_'))
             and obj.parent is None}
    if set(parts) != {name for row in ROWS for name, _, _ in row}:
        raise ValueError('Unexpected GLB roots: ' + repr(sorted(parts)))
    camera = bpy.data.objects.new('Studio camera', bpy.data.cameras.new('Studio camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.clip_start = .01
    return scene, parts, camera


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def softbox(name, position, power, width, height, kelvin, target=(0, 0, 0)):
    data = bpy.data.lights.new(name, 'AREA')
    data.shape = 'RECTANGLE'
    data.size, data.size_y = width, height
    data.energy = power
    data.use_temperature = True
    data.temperature = kelvin
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = position
    aim(obj, target)


def surface(name, color, size, position=(0, 0, 0), vertical=False):
    bpy.ops.mesh.primitive_plane_add(size=size, location=position,
                                     rotation=(radians(90) if vertical else 0, 0, 0))
    plane = bpy.context.object
    plane.name = name
    mat = bpy.data.materials.new(name)
    inputs = mat.node_tree.nodes['Principled BSDF'].inputs
    inputs['Base Color'].default_value = (*color, 1)
    inputs['Roughness'].default_value = .72
    plane.data.materials.append(mat)
    return mat


def vertices(root):
    dg = bpy.context.evaluated_depsgraph_get()
    for obj in root.children_recursive:
        if obj.type == 'MESH' and not obj.hide_render:
            evaluated = obj.evaluated_get(dg)
            for v in evaluated.data.vertices:
                yield evaluated.matrix_world @ v.co


def add_coach(scene):
    if not RACERS.exists():
        return
    with bpy.data.libraries.load(str(RACERS), link=False) as (source, dest):
        dest.collections = [name for name in source.collections if name == 'coach']
    if not dest.collections:
        print('Optional coach collection unavailable')
        return
    collection = dest.collections[0]
    scene.collection.children.link(collection)
    collection.hide_viewport = collection.hide_render = False
    root = collection.objects['toy_coach']
    visible = {root, *root.children_recursive}
    for obj in collection.all_objects:
        obj.hide_render = obj not in visible
    scene.frame_set(1)
    bpy.context.view_layer.update()
    pts = list(vertices(root))
    lo = Vector(tuple(min(p[i] for p in pts) for i in range(3)))
    hi = Vector(tuple(max(p[i] for p in pts) for i in range(3)))
    scale = min(.085 / (hi.x - lo.x), .115 / (hi.z - lo.z), .085 / (hi.y - lo.y))
    center = (lo + hi) / 2
    center.z = lo.z
    root.matrix_world = (Matrix.Translation((.073, .052, 0)) @ Matrix.Rotation(radians(-21), 4, 'Z')
                         @ Matrix.Scale(scale, 4) @ Matrix.Translation(-center) @ root.matrix_world)


def render(scene, filename):
    scene.render.filepath = str(OUT / filename)
    if 'FINISHED' not in bpy.ops.render.render(write_still=True):
        raise RuntimeError('Render cancelled: ' + filename)


def hero_plate():
    scene, parts, camera = studio(True)
    # Metres on the review table. A physically small set gives a real f/2.8 focus falloff.
    # (x, y, yaw, scale) — hold the three front pieces clear of the taller silhouettes.
    blocking = {
        'prop_start_light': (-.195, .050, 24, .163),
        'prop_trophy_stand': (-.030, .005, 9, .206),
        'prop_confetti_cannon': (.167, .000, -33, .193),
        'prop_leader_crown': (-.128, -.077, 16, .235),
        'mech_gear_cluster': (.050, -.083, -14, .228),
        'mech_status_beacon': (.215, -.076, -24, .263),
    }
    for name, root in parts.items():
        if name not in blocking:
            for obj in root.children_recursive:
                obj.hide_render = True
            continue
        x, y, yaw, scale = blocking[name]
        root.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(radians(yaw), 4, 'Z') @ Matrix.Scale(scale, 4)
    add_coach(scene)
    camera.location = (0, -.860, .300)
    aim(camera, (0, 0, .115))
    camera.data.lens = 50
    camera.data.sensor_width = 36
    camera.data.dof.use_dof = True
    camera.data.dof.aperture_fstop = 2.8
    camera.data.dof.aperture_blades = 9
    # Focus through the raised rosette, not the rear wall of the cup.
    focus = bpy.data.objects.new('Trophy rosette', None)
    scene.collection.objects.link(focus)
    focus.location = (-.022, -.044, .171)
    camera.data.dof.focus_object = focus

    floor = surface('Honey maple', (.38, .218, .114), 3)
    tree = floor.node_tree
    coords = tree.nodes.new('ShaderNodeTexCoord')
    grain = tree.nodes.new('ShaderNodeTexNoise')
    stretch = tree.nodes.new('ShaderNodeVectorMath')
    stretch.operation = 'MULTIPLY'
    stretch.inputs[1].default_value = (.7, 16, 1)
    tree.links.new(coords.outputs['Object'], stretch.inputs[0])
    tree.links.new(stretch.outputs[0], grain.inputs['Vector'])
    grain.inputs['Scale'].default_value = 11
    grain.inputs['Detail'].default_value = 3
    tint = tree.nodes.new('ShaderNodeMix')
    tint.data_type = 'RGBA'
    tint.inputs[6].default_value = (.275, .145, .070, 1)
    tint.inputs[7].default_value = (.455, .276, .148, 1)
    tree.links.new(grain.outputs['Fac'], tint.inputs[0])
    tree.links.new(tint.outputs[2], tree.nodes['Principled BSDF'].inputs['Base Color'])
    surface('Peacock velvet backdrop', (.016, .070, .086), 3, (0, .35, .1), vertical=True)
    target = (0, 0, .1)
    softbox('Warm key', (-.45, -.42, .65), 13, .46, .33, 4800, target)
    softbox('Cool edge strip', (.32, .25, .46), 11, .135, .46, 9000, target)
    softbox('Silk fill', (.46, -.38, .25), 4, .25, .38, 6000, target)
    for name, strength in [('go', .75), ('beacon_lens', .48)]:
        inputs = bpy.data.materials[name].node_tree.nodes['Principled BSDF'].inputs
        inputs['Emission Color'].default_value = inputs['Base Color'].default_value
        inputs['Emission Strength'].default_value = strength
    render(scene, 'hero-beauty-50mm.png')


def contact_sheet():
    scene, parts, camera = studio(False)
    angle = radians(26)
    up = Vector((0, sin(angle), cos(angle)))
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 16
    camera.location = Vector((0, -cos(angle), sin(angle))) * 35
    aim(camera, (0, 0, 0))
    for row, items in enumerate(ROWS):
        x = -7.8
        for name, weight, yaw in items:
            width = 15.6 * weight / sum(item[1] for item in items)
            root = parts[name]
            spin = Matrix.Rotation(radians(yaw), 4, 'Z')
            pts = [spin @ p for p in vertices(root)]
            xs, ys = [p.x for p in pts], [p.dot(up) for p in pts]
            scale = min(.84 * width / (max(xs) - min(xs)), 2.46 / (max(ys) - min(ys)))
            dx = x + width/2 - scale * (min(xs) + max(xs))/2
            dy = (3.04 * (1-row) - scale * (min(ys) + max(ys))/2) / sin(angle)
            root.matrix_world = Matrix.Translation((dx, dy, 0)) @ spin @ Matrix.Scale(scale, 4)
            x += width
    surface('Warm grey sweep', (.61, .59, .55), 120)
    softbox('Key', (-10, -12, 18), 4800, 12, 9, 5200)
    softbox('Fill', (13, -7, 14), 2600, 10, 14, 6200)
    softbox('Rim', (3, 13, 15), 3800, 15, 6, 7000)
    render(scene, 'carnival-contact-sheet.png')


if __name__ == '__main__':
    assert bpy.app.version == (5, 3, 0), bpy.app.version
    OUT.mkdir(parents=True, exist_ok=True)
    hero_plate()
    contact_sheet()
