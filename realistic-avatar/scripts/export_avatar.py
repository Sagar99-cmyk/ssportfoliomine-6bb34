"""
Optimized glTF / GLB Exporter for Three.js Integration
Exports `/realistic-avatar/blender/avatar.blend` into `/realistic-avatar/exports/avatar.glb`
with embedded PBR textures, complete skeleton, NLA animation clips, and facial shape keys,
and syncs the runtime model to `/public/models/sagar-executive-avatar.glb`.
"""

import os
import shutil
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
REPO_ROOT = os.path.abspath(os.path.join(PROJECT_ROOT, ".."))

BLEND_IN = os.path.join(PROJECT_ROOT, "blender", "avatar.blend")
GLB_OUT = os.path.join(PROJECT_ROOT, "exports", "avatar.glb")
PUBLIC_GLB = os.path.join(REPO_ROOT, "public", "models", "sagar-executive-avatar.glb")
FRONTEND_GLB = os.path.join(REPO_ROOT, "frontend", "public", "models", "sagar-executive-avatar.glb")


def export_for_threejs():
    bpy.ops.wm.open_mainfile(filepath=BLEND_IN)

    # Select only Armature_Sagar & character meshes (exclude cameras & studio lights)
    bpy.ops.object.select_all(action='DESELECT')
    arm = bpy.data.objects.get("Armature_Sagar")
    if arm:
        arm.select_set(True)
    for obj in bpy.data.objects:
        if obj.type == 'MESH' and (obj.parent == arm or obj.name.startswith(("Mesh_", "Glass"))):
            obj.select_set(True)

    # Optimize texture dimensions so web runtime loads fast (< 1.5 MB) cleanly without sacrificing crisp face details
    for img in bpy.data.images:
        if img.size[0] > 0:
            if "skin_albedo" in img.name:
                if img.size[0] > 1024:
                    img.scale(1024, 1024)
            elif img.size[0] > 512:
                img.scale(512, 512)

    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_morph=True,
        export_morph_normal=True,
        export_animations=True,
        export_nla_strips=True,
        export_nla_strips_merged_animation_name='Combined',
        export_optimize_animation_size=True,
        export_image_format='WEBP',
        export_image_quality=92,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
    )

    size_kb = os.path.getsize(GLB_OUT) / 1024.0
    print(f"Exported optimized Three.js GLB -> {GLB_OUT} ({size_kb:.1f} KB)")

    os.makedirs(os.path.dirname(PUBLIC_GLB), exist_ok=True)
    shutil.copy2(GLB_OUT, PUBLIC_GLB)
    if os.path.exists(os.path.dirname(FRONTEND_GLB)):
        shutil.copy2(GLB_OUT, FRONTEND_GLB)
    print(f"Synced GLB -> {PUBLIC_GLB} & {FRONTEND_GLB}")


if __name__ == "__main__":
    export_for_threejs()
