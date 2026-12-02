"""Export the staged skin under its actual armature, preserving the editable hierarchy."""
import bpy


def export_stage(root, path, *, export_attributes):
    objects = [root, *root.children_recursive]
    bpy.ops.object.select_all(action="DESELECT")
    saved = []
    try:
        for obj in objects:
            obj.hide_set(False)
            obj.select_set(True)
            if obj.type != "MESH":
                continue
            arm = obj.find_armature()
            if arm and obj.parent != arm:
                # Blender 5.3 otherwise guesses the armature by object name.
                saved.append((obj, obj.parent, obj.matrix_basis.copy(), obj.matrix_parent_inverse.copy()))
                world = obj.matrix_world.copy()
                obj.parent = arm
                obj.matrix_world = world
        bpy.context.view_layer.objects.active = root
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                                  export_attributes=export_attributes, export_extras=True,
                                  export_yup=True, export_skins=True, export_apply=False,
                                  export_animations=True, export_animation_mode="NLA_TRACKS",
                                  export_frame_range=False, export_force_sampling=False, export_texcoords=False)
    finally:
        for obj, parent, basis, inverse in saved:
            obj.parent = parent
            obj.matrix_parent_inverse = inverse
            obj.matrix_basis = basis
        bpy.context.view_layer.update()
