"""Blender -b -P render-comparison.py -- --id=banana [--id=blimp] [--both | --economy] [--sheet=name].
Uses Node on PATH (or SCULPT_NODE) and the same SCULPT_NODE_MODULES as the packer.
"""
import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from registry import ROOT, STAGE, select_entries

VIEWS = {"front": (0,-1,.13), "quarter": (.78,-1,.48), "side": (1,0,.13),
         "back": (0,1,.13), "top": (0,0,1)}


def studio_material(mesh):
    tier = mesh.data.attributes["_MAT_TIER"]
    assert tier.domain == "POINT"
    material = mesh.data.materials[0]
    tree = material.node_tree
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    attribute = tree.nodes.new("ShaderNodeAttribute")
    attribute.attribute_name = tier.name
    for socket, values in (("Roughness", (.42,.82,.16)), ("Coat Weight", (.18,0,.60)),
                           ("Coat Roughness", (.34,.90,.12))):
        ramp = tree.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        ramp.color_ramp.elements.remove(ramp.color_ramp.elements[1])
        for index, (threshold, value) in enumerate(zip((0,.35,.70), values)):
            stop = ramp.color_ramp.elements.new(threshold) if index else ramp.color_ramp.elements[0]
            stop.color = (value,value,value,1)
        tree.links.new(attribute.outputs["Fac"], ramp.inputs["Fac"])
        tree.links.new(ramp.outputs["Color"], bsdf.inputs[socket])


def render(work, char_id):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(work / f"{char_id}.glb"))
    mesh = next(obj for obj in bpy.context.scene.objects if obj.type == "MESH")
    for arm in (obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"):
        arm.data.pose_position = "REST"
    studio_material(mesh)
    corners = [mesh.matrix_world @ Vector(v) for v in mesh.bound_box]
    low = Vector([min(p[k] for p in corners) for k in range(3)])
    high = Vector([max(p[k] for p in corners) for k in range(3)])
    center = (high + low) / 2
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Warm studio")
    scene.world.color = (.48,.48,.48)
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = int(os.environ.get('SCULPT_RENDER_THREADS', '2'))
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = 240
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "AgX"
    for location, power, size in [((-2,-3,4),260,2.5),((2,-1,2),120,1.8),((1,3,3),310,1.7)]:
        bpy.ops.object.light_add(type="AREA", location=location)
        lamp = bpy.context.object
        lamp.data.energy, lamp.data.size = power, size
        lamp.rotation_euler = (center-lamp.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.type = "ORTHO"
    for view, direction in VIEWS.items():
        camera.location = center + Vector(direction).normalized()*3
        rotation = (-Vector(direction)).to_track_quat('-Z','Y')
        camera.rotation_euler = rotation.to_euler()
        projected = [rotation.inverted() @ (p-center) for p in corners]
        span = 2*max(max(abs(p.x),abs(p.y)) for p in projected)
        camera.data.ortho_scale = span * (1.75 if view == "top" else 1.13)
        scene.render.filepath = str(work / f"{char_id}-{view}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    entries = select_entries(sys.argv)
    ids = list(dict.fromkeys(arg[5:] for arg in sys.argv if arg.startswith("--id="))) or [r["id"] for r in entries]
    installed = ['--installed'] if '--installed' in sys.argv else []
    qualities = ("full", "economy") if "--both" in sys.argv else ("economy",) if "--economy" in sys.argv else ("full",)
    filename = next((arg[8:] for arg in sys.argv if arg.startswith("--sheet=")), "samples-sheet")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", filename):
        raise ValueError("Use a plain filename stem for --sheet")
    node = os.environ.get("SCULPT_NODE") or shutil.which("node")
    if not node:
        raise RuntimeError("Set SCULPT_NODE or add Node to PATH")
    script = Path(__file__).with_name("comparison-assets.mjs")
    (STAGE / "comparison").mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(prefix="sculpt-comparison-") as directory:
        work = Path(directory)
        verification = [node, str(script.with_name("verify-samples.mjs")), f"--report={work / 'metrics.json'}"]
        if "--visible-motion" in sys.argv:
            verification.append("--visible-motion")
        subprocess.run([*verification, *ids], cwd=ROOT, check=True)

        def assets(mode, quality):
            subprocess.run([node, "--import", "tsx", str(script), mode, str(work), quality, filename, *ids, *installed],
                           cwd=ROOT, check=True)
        for quality in qualities:
            assets("prepare", quality)
            for char_id in ids:
                render(work, char_id)
            assets("compose", quality)
        assets("sheet", qualities[-1])
