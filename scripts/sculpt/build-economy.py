"""Derive a weighted economy LOD from the stabilized rest mesh and its original skin."""
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from registry import STAGE, select_entries
from stage_export import export_stage


def triangles(mesh):
    return sum(len(face.vertices) - 2 for face in mesh.data.polygons)


def components(obj):
    # Keep a separate quota for each continuous surface. Without this boundary
    # one large smooth dome can collapse to a tetrahedron while neighbouring
    # disconnected eye or sucker islands consume its entire triangle budget.
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="LOOSE")
    bpy.ops.object.mode_set(mode="OBJECT")
    return list(bpy.context.selected_objects)


def simplify(meshes, target):
    # Detail density controls the share of the budget allocated to each connected surface.
    # Within a mixed mesh (including a vertex-colour palette), inverse weights
    # favour collapsing unprotected vertices and preserve facial and gap contours.
    parts = {obj: components(obj) for obj in meshes}
    meshes = [part for group in parts.values() for part in group]
    weights = {}
    for obj in meshes:
        detail = obj.data.attributes["sculpt_detail"]
        weights[obj] = 1 - .43 * sum(v.value for v in detail.data) / len(detail.data)
        group = obj.vertex_groups.new(name="Economy detail protection")
        for index, value in enumerate(detail.data):
            group.add([index], min(.92, value.value), "REPLACE")
    total = sum(map(triangles, meshes))
    while total > target + 2:
        mass = sum(triangles(obj) * weights[obj] for obj in meshes)
        for obj in meshes:
            ratio = max(.30, 1 - (total - target) * weights[obj] / mass)
            if triangles(obj) < 8:
                continue
            bpy.context.view_layer.objects.active = obj
            mod = obj.modifiers.new("Economy silhouette reduction", "DECIMATE")
            mod.ratio = ratio
            mod.vertex_group = "Economy detail protection"
            mod.invert_vertex_group = True
            mod.vertex_group_factor = .92
            # Collapse the bind mesh before its armature can deform the vertices.
            bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
            bpy.ops.object.modifier_apply(modifier=mod.name)
        updated = sum(map(triangles, meshes))
        if updated >= total:
            break
        total = updated
    for obj in meshes:
        obj.vertex_groups.remove(obj.vertex_groups["Economy detail protection"])
    for original, group in parts.items():
        if len(group) > 1:
            bpy.ops.object.select_all(action="DESELECT")
            for part in group:
                part.select_set(True)
            bpy.context.view_layer.objects.active = original
            bpy.ops.object.join()


def build(entry):
    char_id = entry["id"]
    bpy.ops.wm.open_mainfile(filepath=str(STAGE / f"{char_id}.blend"))
    root = bpy.data.objects[f"toy_{char_id}"]
    meshes = [obj for obj in root.children_recursive if obj.type == "MESH"]
    full = sum(map(triangles, meshes))
    target = round(full * (1 - entry["economyTargetReduction"]))
    is_original = entry["edition"] == "original"
    target = min(2138 if is_original else 3988, target)
    bounds = [(min(v.co[k] for obj in meshes for v in obj.data.vertices),
               max(v.co[k] for obj in meshes for v in obj.data.vertices)) for k in range(3)]
    simplify(meshes, target)
    total = sum(map(triangles, meshes))
    if not .4 <= 1-total/full <= .6 or total > (2140 if is_original else 3990):
        raise ValueError(f"{char_id}: economy {total} from {full} exceeds budget")
    minimum = min(v.co.z for obj in meshes for v in obj.data.vertices)
    for obj in meshes:
        for vertex in obj.data.vertices:
            vertex.co.z -= minimum
            for k, (low, high) in enumerate(bounds):
                vertex.co[k] = min(high, max(0 if k == 2 else low, vertex.co[k]))
    export_stage(root, STAGE / f"{char_id}-economy.glb", export_attributes=True)


if __name__ == "__main__":
    for entry in select_entries(sys.argv):
        build(entry)
