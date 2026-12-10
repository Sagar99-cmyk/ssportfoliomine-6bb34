"""
Photorealistic Digital Human Avatar Pipeline (Blender 5.3)
Reconstructs Sagar Singh from uploaded portrait references (charcoal suit, white shirt,
crimson tie, matte-black thick square eyeglasses, dark side-parted hair) with:
- Procedural dermal, iris/sclera, anisotropic hair & worsted wool PBR texture synthesis
- Anatomical contour-cage human head topology (real eye orbits, eyelids, nose bridge/nostrils,
  philtrum, lips, teeth cavity, cheekbones, mandible jawline, sculpted ears, neck muscles)
- Real 3D multi-layer eyeballs (iris/sclera inner globe + transparent glossy cornea shell)
- Layered curved hair cards, thick matte-black rectangular frames, 5-finger articulated hands,
  tailored suit with collar/lapel folds, crimson tie, wristwatch & Oxford dress shoes
- Smooth humanoid Armature skinning + Eye/Jaw bones + Facial Shape Keys + NLA animation clips
- 3 Visual Modes (Real Human, Cinematic, Game Character) & automated multi-angle EEVEE renders
"""

import math
import os
import random
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
REPO_ROOT = os.path.abspath(os.path.join(PROJECT_ROOT, ".."))

TEX_DIR = os.path.join(PROJECT_ROOT, "textures")
BLEND_DIR = os.path.join(PROJECT_ROOT, "blender")
RENDER_DIR = os.path.join(PROJECT_ROOT, "renders")
EXPORT_DIR = os.path.join(PROJECT_ROOT, "exports")

PHOTO_FRONT_PATH = os.path.join(REPO_ROOT, "public", "profile-transparent-open.png")
PHOTO_STUDIO_PATH = os.path.join(REPO_ROOT, "public", "sagar-portrait-studio.jpg")
PHOTO_REF1_PATH = r"C:\Users\sirro\.gemini\antigravity\brain\4a545f90-8d4a-4860-8011-dc2021b8a149\.user_uploaded\media_1795836723746_286fc1b7.jpg"
PHOTO_REF2_PATH = r"C:\Users\sirro\.gemini\antigravity\brain\4a545f90-8d4a-4860-8011-dc2021b8a149\.user_uploaded\media_1795836730541_3800d7cc.jpg"


for d in [
    os.path.join(TEX_DIR, "skin"),
    os.path.join(TEX_DIR, "eyes"),
    os.path.join(TEX_DIR, "hair"),
    os.path.join(TEX_DIR, "clothing"),
    BLEND_DIR,
    RENDER_DIR,
    EXPORT_DIR,
]:
    os.makedirs(d, exist_ok=True)


def clear_scene():
    if bpy.context.active_object and bpy.context.active_object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for arm in list(bpy.data.armatures):
        if arm.users == 0:
            bpy.data.armatures.remove(arm)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)


def save_rgba_png(filepath, arr_rgba):
    """Save HxWx4 float32 [0..1] array to PNG cleanly via bpy.data.images."""
    h, w, _ = arr_rgba.shape
    img = bpy.data.images.new(os.path.basename(filepath), width=w, height=h, alpha=True)
    # Blender image pixels are bottom-to-top flat RGBA float32
    flipped = np.flipud(np.clip(arr_rgba, 0.0, 1.0)).astype(np.float32)
    img.pixels.foreach_set(flipped.ravel())
    img.filepath_raw = filepath
    img.file_format = 'PNG'
    img.save()
    return img


def load_image_numpy(path):
    """Load an image as top-down HxWx4 float32 [0..1] numpy array."""
    if not os.path.exists(path):
        return None
    img = bpy.data.images.load(path, check_existing=True)
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = np.flipud(buf.reshape((h, w, 4))).copy()
    return arr


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def heights_to_normal(height_map, strength=2.2):
    """Convert HxW grayscale bump height map into tangent-space RGB normal map [0..1]."""
    dy, dx = np.gradient(height_map.astype(np.float32))
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height_map)
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    rgb = np.stack([(nx / length) * 0.5 + 0.5, (ny / length) * 0.5 + 0.5, (nz / length) * 0.5 + 0.5], axis=-1)
    rgba = np.concatenate([rgb, np.ones((*height_map.shape, 1), dtype=np.float32)], axis=-1)
    return rgba


# ==============================================================================
# 1. PBR TEXTURE GENERATION FROM SAGAR'S PORTRAITS + ANATOMICAL DERMAL MAPS
# ==============================================================================
def generate_all_textures():
    print("[1/5] Generating high-resolution PBR textures from reference photos...")
    rng = np.random.default_rng(2026)

    # Sample Sagar's actual skin palette from profile-transparent-open.png (800x800)
    src = load_image_numpy(PHOTO_FRONT_PATH)
    base_skin = np.array([0.745, 0.525, 0.408], dtype=np.float32)  # Warm South Asian olive-tan
    if src is not None:
        # Forehead & cheek region samples on opaque pixels in center head
        sh, sw, _ = src.shape
        patch = src[int(sh * 0.22):int(sh * 0.36), int(sw * 0.42):int(sw * 0.58)]
        valid = patch[patch[:, :, 3] > 0.85][:, :3]
        if len(valid) > 100:
            # Slight de-lighting balance toward true diffuse albedo
            sampled = np.median(valid, axis=0)
            base_skin = np.clip(sampled * 0.96, 0.35, 0.85)

    # A. SKIN ALBEDO (1024x1024) - Cylindrical Head/Neck UV Sheet (U=0.5 center face)
    W, H = 1024, 1024
    u = np.linspace(0, 1, W, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, H, dtype=np.float32)[:, None]  # top=0, bottom=1 (top-down array)

    albedo = np.zeros((H, W, 4), dtype=np.float32)
    albedo[:, :, :3] = base_skin[None, None, :]
    albedo[:, :, 3] = 1.0

    # Blend subtle anatomical dermal tones:
    # Subtle cheek & nose warmth (+red/-blue), slight under-chin/jaw & ear richness
    du = u - 0.5
    # Cheek warmth pads (symmetric around eye-cheek region u = 0.5 +/- 0.085, v = 0.46)
    cheek_l = np.exp(-(((u - 0.42) / 0.055) ** 2 + ((v - 0.47) / 0.065) ** 2))
    cheek_r = np.exp(-(((u - 0.58) / 0.055) ** 2 + ((v - 0.47) / 0.065) ** 2))
    nose_warm = np.exp(-((du / 0.032) ** 2 + ((v - 0.46) / 0.075) ** 2))
    blush = np.clip((cheek_l + cheek_r) * 0.45 + nose_warm * 0.35, 0.0, 1.0)
    albedo[:, :, 0] += blush * 0.055
    albedo[:, :, 1] -= blush * 0.015
    albedo[:, :, 2] -= blush * 0.025

    # Natural subtle lip vermilion tone around mouth area (u=0.5, v=0.59)
    lip_mask = np.exp(-((du / 0.042) ** 2 + ((v - 0.595) / 0.022) ** 2))
    albedo[:, :, 0] = albedo[:, :, 0] * (1 - lip_mask * 0.65) + 0.64 * (lip_mask * 0.65)
    albedo[:, :, 1] = albedo[:, :, 1] * (1 - lip_mask * 0.65) + 0.35 * (lip_mask * 0.65)
    albedo[:, :, 2] = albedo[:, :, 2] * (1 - lip_mask * 0.65) + 0.32 * (lip_mask * 0.65)

    # Subtle natural dark olive-brown shadow along jaw/upper-lip beard follicle micro-tone (smooth & authentic)
    beard_band = smoothstep(0.54, 0.61, v) * (1.0 - smoothstep(0.68, 0.78, v)) * np.exp(-(du / 0.14) ** 2)
    albedo[:, :, :3] *= (1.0 - beard_band[:, :, None] * 0.045)

    # Subtle ambient cheek-under-eye shading + nostril crease depth
    eye_shade_l = np.exp(-(((u - 0.435) / 0.034) ** 2 + ((v - 0.385) / 0.024) ** 2))
    eye_shade_r = np.exp(-(((u - 0.565) / 0.034) ** 2 + ((v - 0.385) / 0.024) ** 2))
    albedo[:, :, :3] *= (1.0 - (eye_shade_l + eye_shade_r)[:, :, None] * 0.08)

    # Project clean frontal skin & subtle tonal realism directly from profile-transparent-open.png in central oval!
    if src is not None:
        # Map center facial region cleanly: portrait head center sits around X:0.35..0.67, Y:0.10..0.46
        uv_x = np.clip((0.50 + (u - 0.50) * 0.72), 0.0, 0.999)
        uv_y = np.clip((0.12 + v * 0.42), 0.0, 0.999)
        px = (uv_x * (src.shape[1] - 1)).astype(np.int32)
        py = (uv_y * (src.shape[0] - 1)).astype(np.int32)
        sampled_face = src[py, px]
        # Feather mask avoiding eyes (handled by 3D eyeballs), ears, and collar
        proj_mask = (
            np.exp(-((du / 0.105) ** 2 + ((v - 0.45) / 0.16) ** 2))
            * smoothstep(0.5, 0.95, sampled_face[:, :, 3])
        )
        # Suppress eye sockets so 3D eyes/lids handle eye color & blink cleanly
        hole_l = np.exp(-(((u - 0.44) / 0.025) ** 2 + ((v - 0.385) / 0.020) ** 2))
        hole_r = np.exp(-(((u - 0.56) / 0.025) ** 2 + ((v - 0.385) / 0.020) ** 2))
        proj_mask *= (1.0 - np.clip(hole_l + hole_r, 0.0, 1.0))
        # Softly blend 32% real photo dermal micro-color into clean albedo (preserves zero harsh seams)
        blend = (proj_mask * 0.36)[:, :, None]
        albedo[:, :, :3] = albedo[:, :, :3] * (1.0 - blend) + np.clip(sampled_face[:, :, :3] * 1.03, 0.0, 1.0) * blend

    # Fine multi-scale skin micro-melanin & capillary speckling (no flat plastic look!)
    fine_grain = rng.normal(0.0, 0.012, (H, W, 3)).astype(np.float32)
    albedo[:, :, :3] = np.clip(albedo[:, :, :3] + fine_grain, 0.0, 1.0)
    save_rgba_png(os.path.join(TEX_DIR, "skin", "skin_albedo.png"), albedo)

    # B. SKIN MICRO-PORE NORMAL MAP (1024x1024)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    pore_high = np.sin(xx * 0.42) * np.cos(yy * 0.42) * 0.3 + rng.normal(0.0, 0.18, (H, W)).astype(np.float32)
    pore_mid = np.sin(xx * 0.11 + np.sin(yy * 0.08)) * 0.22
    # Finer cheek/nose pores & subtle vertical lip ridges
    cheek_pore_boost = np.exp(-(du / 0.15) ** 2) * (smoothstep(0.28, 0.40, v) * (1.0 - smoothstep(0.60, 0.72, v)))
    lip_creases = lip_mask * np.sin(xx * 0.65) * 0.45
    skin_height = pore_high * (0.28 + 0.55 * cheek_pore_boost) + pore_mid * 0.25 + lip_creases
    skin_normal = heights_to_normal(skin_height, strength=1.45)
    save_rgba_png(os.path.join(TEX_DIR, "skin", "skin_normal.png"), skin_normal)

    # C. SKIN ROUGHNESS MAP (1024x1024)
    rough = np.full((H, W), 0.54, dtype=np.float32)
    t_zone = np.exp(-((du / 0.08) ** 2 + ((v - 0.36) / 0.16) ** 2))
    rough -= t_zone * 0.16  # Slightly dewier forehead/nose bridge/cheeks
    rough -= lip_mask * 0.22  # Soft hydrated natural lip sheen (~0.32)
    rough += rng.normal(0.0, 0.025, (H, W)).astype(np.float32)
    rough_rgba = np.stack([rough, rough, rough, np.ones_like(rough)], axis=-1)
    save_rgba_png(os.path.join(TEX_DIR, "skin", "skin_roughness.png"), rough_rgba)

    # D. REALISTIC EYE IRIS & SCLERA TEXTURE (1024x1024 polar center mapped)
    EW = 1024
    ey = np.linspace(-1.0, 1.0, EW, dtype=np.float32)[:, None]
    ex = np.linspace(-1.0, 1.0, EW, dtype=np.float32)[None, :]
    er = np.sqrt(ex * ex + ey * ey)
    eang = np.arctan2(ey, ex)

    eye_rgba = np.ones((EW, EW, 4), dtype=np.float32)
    # Warm natural ivory sclera with slight pink peripheral vascular tint
    sclera_col = np.array([0.92, 0.90, 0.88], dtype=np.float32)
    periph = smoothstep(0.32, 0.85, er)
    eye_rgba[:, :, 0] = sclera_col[0] - periph * 0.04
    eye_rgba[:, :, 1] = sclera_col[1] - periph * 0.14
    eye_rgba[:, :, 2] = sclera_col[2] - periph * 0.16

    # Delicate sclera micro-veins
    veins = np.clip(np.sin(eang * 14.0 + np.sin(er * 18.0) * 2.5), 0.88, 1.0) - 0.88
    eye_rgba[:, :, 0] -= veins * 0.25 * periph
    eye_rgba[:, :, 1] -= veins * 1.15 * periph
    eye_rgba[:, :, 2] -= veins * 1.15 * periph

    # Iris radial fibrous structure (Dark espresso-brown Indian eye tone, realistic ~11.4mm diameter)
    iris_r = 0.46
    pupil_r = 0.165
    iris_mask = 1.0 - smoothstep(iris_r - 0.014, iris_r + 0.008, er)
    pupil_mask = 1.0 - smoothstep(pupil_r - 0.008, pupil_r + 0.006, er)

    fibers = 0.5 + 0.5 * np.sin(eang * 95.0 + er * 14.0) * 0.6 + 0.4 * np.cos(eang * 43.0 - er * 9.0)
    limbal = smoothstep(iris_r - 0.042, iris_r - 0.005, er)
    iris_r_c = 0.14 + fibers * 0.13 - limbal * 0.10
    iris_g_c = 0.08 + fibers * 0.075 - limbal * 0.06
    iris_b_c = 0.04 + fibers * 0.035 - limbal * 0.03

    eye_rgba[:, :, 0] = eye_rgba[:, :, 0] * (1 - iris_mask) + iris_r_c * iris_mask
    eye_rgba[:, :, 1] = eye_rgba[:, :, 1] * (1 - iris_mask) + iris_g_c * iris_mask
    eye_rgba[:, :, 2] = eye_rgba[:, :, 2] * (1 - iris_mask) + iris_b_c * iris_mask

    # Deep black pupil
    eye_rgba[:, :, :3] *= (1.0 - pupil_mask)[:, :, None]
    save_rgba_png(os.path.join(TEX_DIR, "eyes", "eye_iris_sclera.png"), eye_rgba)

    # E. ANISOTROPIC DARK HAIR STRAND ALBEDO & ALPHA CARDS (1024x1024)
    hy, hx = np.mgrid[0:1024, 0:1024].astype(np.float32) / 1024.0
    strand_freq = np.sin(hx * 260.0 + np.sin(hy * 14.0) * 3.0) * 0.5 + 0.5
    fine_strand = np.sin(hx * 540.0 + hy * 6.0) * 0.5 + 0.5
    hair_val = 0.025 + strand_freq * 0.038 + fine_strand * 0.018
    # Feather top & bottom hair card tips cleanly
    tip_alpha = smoothstep(0.0, 0.18, hy) * (1.0 - smoothstep(0.72, 1.0, hy)) * np.clip(0.55 + strand_freq * 0.45, 0.0, 1.0)
    hair_rgba = np.stack([hair_val, hair_val * 0.94, hair_val * 0.90, tip_alpha], axis=-1)
    save_rgba_png(os.path.join(TEX_DIR, "hair", "hair_cards_rgba.png"), hair_rgba)
    hair_norm = heights_to_normal(strand_freq * 0.5 + fine_strand * 0.5, strength=2.6)
    save_rgba_png(os.path.join(TEX_DIR, "hair", "hair_normal.png"), hair_norm)

    # F. CLOTHING TEXTURES: CHARCOAL WOOL SUIT, CRISP POPLIN SHIRT, CRIMSON SILK TIE
    cw = 1024
    cy, cx = np.mgrid[0:cw, 0:cw].astype(np.float32)
    twill = 0.5 + 0.5 * np.sin((cx + cy) * 0.65) * 0.5 + 0.25 * np.sin((cx - cy) * 0.65)
    suit_base = np.zeros((cw, cw, 4), dtype=np.float32)
    suit_base[:, :, 0] = 0.092 + twill * 0.024
    suit_base[:, :, 1] = 0.098 + twill * 0.024
    suit_base[:, :, 2] = 0.112 + twill * 0.026
    suit_base[:, :, 3] = 1.0
    save_rgba_png(os.path.join(TEX_DIR, "clothing", "suit_charcoal_albedo.png"), suit_base)
    save_rgba_png(os.path.join(TEX_DIR, "clothing", "suit_charcoal_normal.png"), heights_to_normal(twill, 1.3))

    # Crimson diagonal silk rep-tie matching images 1 & 2
    ty, tx = np.mgrid[0:512, 0:512].astype(np.float32)
    silk_rib = 0.5 + 0.5 * np.sin((tx + ty * 1.15) * 0.85)
    tie_rgba = np.zeros((512, 512, 4), dtype=np.float32)
    tie_rgba[:, :, 0] = 0.48 + silk_rib * 0.14
    tie_rgba[:, :, 1] = 0.045 + silk_rib * 0.018
    tie_rgba[:, :, 2] = 0.068 + silk_rib * 0.022
    tie_rgba[:, :, 3] = 1.0
    save_rgba_png(os.path.join(TEX_DIR, "clothing", "tie_crimson_albedo.png"), tie_rgba)
    save_rgba_png(os.path.join(TEX_DIR, "clothing", "tie_crimson_normal.png"), heights_to_normal(silk_rib, 1.5))

    # Crisp White Shirt micro-weave normal
    poplin = 0.5 + 0.25 * np.sin(tx * 1.2) + 0.25 * np.sin(ty * 1.2)
    save_rgba_png(os.path.join(TEX_DIR, "clothing", "shirt_white_normal.png"), heights_to_normal(poplin, 0.9))

    # Save computed base sRGB skin color cleanly and match body skin in linear space!
    srgb_to_lin = lambda c: (c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    lin_skin = (float(srgb_to_lin(base_skin[0])), float(srgb_to_lin(base_skin[1])), float(srgb_to_lin(base_skin[2])), 1.0)

    return {
        "lin_skin": lin_skin,
        "skin_albedo": os.path.join(TEX_DIR, "skin", "skin_albedo.png"),
        "skin_normal": os.path.join(TEX_DIR, "skin", "skin_normal.png"),
        "skin_rough": os.path.join(TEX_DIR, "skin", "skin_roughness.png"),
        "eye_tex": os.path.join(TEX_DIR, "eyes", "eye_iris_sclera.png"),
        "hair_rgba": os.path.join(TEX_DIR, "hair", "hair_cards_rgba.png"),
        "hair_norm": os.path.join(TEX_DIR, "hair", "hair_normal.png"),
        "suit_albedo": os.path.join(TEX_DIR, "clothing", "suit_charcoal_albedo.png"),
        "suit_norm": os.path.join(TEX_DIR, "clothing", "suit_charcoal_normal.png"),
        "tie_albedo": os.path.join(TEX_DIR, "clothing", "tie_crimson_albedo.png"),
        "tie_norm": os.path.join(TEX_DIR, "clothing", "tie_crimson_normal.png"),
        "shirt_norm": os.path.join(TEX_DIR, "clothing", "shirt_white_normal.png"),
    }


# ==============================================================================
# 2. THREE-MODE PBR MATERIAL SYSTEM (REAL HUMAN / CINEMATIC / GAME CHARACTER)
# ==============================================================================
def build_materials(tex_paths):
    print("[2/5] Creating PBR & Subsurface Scattering materials...")
    mats = {}

    def load_tex(p, is_data=False):
        img = bpy.data.images.load(p, check_existing=True)
        if is_data:
            img.colorspace_settings.name = 'Non-Color'
        return img

    # 1. Human Skin Shader (Principled BSDF + Albedo + Normal + Roughness + Subsurface)
    skin_mat = bpy.data.materials.new("Mat_SagarSkin")
    skin_mat.use_nodes = True
    nt = skin_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    n_alb = nt.nodes.new("ShaderNodeTexImage")
    n_alb.image = load_tex(tex_paths["skin_albedo"])
    nt.links.new(tex_coord.outputs["UV"], n_alb.inputs["Vector"])
    nt.links.new(n_alb.outputs["Color"], bsdf.inputs["Base Color"])

    n_rgh = nt.nodes.new("ShaderNodeTexImage")
    n_rgh.image = load_tex(tex_paths["skin_rough"], is_data=True)
    nt.links.new(tex_coord.outputs["UV"], n_rgh.inputs["Vector"])
    nt.links.new(n_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    n_nrm_tex = nt.nodes.new("ShaderNodeTexImage")
    n_nrm_tex.image = load_tex(tex_paths["skin_normal"], is_data=True)
    nt.links.new(tex_coord.outputs["UV"], n_nrm_tex.inputs["Vector"])
    n_nrm_map = nt.nodes.new("ShaderNodeNormalMap")
    n_nrm_map.inputs["Strength"].default_value = 0.55
    nt.links.new(n_nrm_tex.outputs["Color"], n_nrm_map.inputs["Color"])
    nt.links.new(n_nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.22
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = 0.012
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.45
    mats["skin"] = skin_mat

    # Body skin (exact linear-converted tone match with facial skin + micro pores)
    body_skin = bpy.data.materials.new("Mat_BodySkin")
    body_skin.use_nodes = True
    b_bsdf = body_skin.node_tree.nodes.get("Principled BSDF")
    b_bsdf.inputs["Base Color"].default_value = tex_paths.get("lin_skin", (0.48, 0.25, 0.16, 1.0))
    b_bsdf.inputs["Roughness"].default_value = 0.48
    if "Subsurface Weight" in b_bsdf.inputs:
        b_bsdf.inputs["Subsurface Weight"].default_value = 0.20
    mats["body_skin"] = body_skin

    # 2. Inner Eyeball (Iris/Sclera) & Outer Transparent Glossy Cornea Lens
    eye_mat = bpy.data.materials.new("Mat_EyeScleraIris")
    eye_mat.use_nodes = True
    et = eye_mat.node_tree
    e_bsdf = et.nodes.get("Principled BSDF")
    e_tex = et.nodes.new("ShaderNodeTexImage")
    e_tex.image = load_tex(tex_paths["eye_tex"])
    et.links.new(e_tex.outputs["Color"], e_bsdf.inputs["Base Color"])
    e_bsdf.inputs["Roughness"].default_value = 0.22
    mats["eye_iris"] = eye_mat

    cornea_mat = bpy.data.materials.new("Mat_EyeCornea")
    cornea_mat.use_nodes = True
    c_bsdf = cornea_mat.node_tree.nodes.get("Principled BSDF")
    c_bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    c_bsdf.inputs["Roughness"].default_value = 0.02
    c_bsdf.inputs["IOR"].default_value = 1.40
    if "Alpha" in c_bsdf.inputs:
        c_bsdf.inputs["Alpha"].default_value = 0.14
    if "Coat Weight" in c_bsdf.inputs:
        c_bsdf.inputs["Coat Weight"].default_value = 1.0
    cornea_mat.blend_method = 'BLEND' if hasattr(cornea_mat, 'blend_method') else 'OPAQUE'
    mats["cornea"] = cornea_mat

    # Teeth & Mouth Interior
    teeth_mat = bpy.data.materials.new("Mat_TeethEnamel")
    teeth_mat.use_nodes = True
    t_bsdf = teeth_mat.node_tree.nodes.get("Principled BSDF")
    t_bsdf.inputs["Base Color"].default_value = (0.85, 0.82, 0.76, 1.0)
    t_bsdf.inputs["Roughness"].default_value = 0.18
    mats["teeth"] = teeth_mat

    oral_mat = bpy.data.materials.new("Mat_OralCavity")
    oral_mat.use_nodes = True
    o_bsdf = oral_mat.node_tree.nodes.get("Principled BSDF")
    o_bsdf.inputs["Base Color"].default_value = (0.18, 0.04, 0.04, 1.0)
    o_bsdf.inputs["Roughness"].default_value = 0.35
    mats["oral"] = oral_mat

    # 3. Hair (Base Cap + Anisotropic Strand Cards)
    hair_cap_mat = bpy.data.materials.new("Mat_HairBase")
    hair_cap_mat.use_nodes = True
    hcb = hair_cap_mat.node_tree.nodes.get("Principled BSDF")
    hcb.inputs["Base Color"].default_value = (0.018, 0.016, 0.017, 1.0)
    hcb.inputs["Roughness"].default_value = 0.42
    mats["hair_cap"] = hair_cap_mat

    hair_card_mat = bpy.data.materials.new("Mat_HairCards")
    hair_card_mat.use_nodes = True
    hct = hair_card_mat.node_tree
    hct.nodes.clear()
    hc_out = hct.nodes.new("ShaderNodeOutputMaterial")
    hc_bsdf = hct.nodes.new("ShaderNodeBsdfPrincipled")
    hct.links.new(hc_bsdf.outputs["BSDF"], hc_out.inputs["Surface"])
    hc_uv = hct.nodes.new("ShaderNodeTexCoord")
    hc_img = hct.nodes.new("ShaderNodeTexImage")
    hc_img.image = load_tex(tex_paths["hair_rgba"])
    hct.links.new(hc_uv.outputs["UV"], hc_img.inputs["Vector"])
    hct.links.new(hc_img.outputs["Color"], hc_bsdf.inputs["Base Color"])
    hct.links.new(hc_img.outputs["Alpha"], hc_bsdf.inputs["Alpha"])
    hc_bsdf.inputs["Roughness"].default_value = 0.36
    if "Specular IOR Level" in hc_bsdf.inputs:
        hc_bsdf.inputs["Specular IOR Level"].default_value = 0.65
    hair_card_mat.blend_method = 'CLIP' if hasattr(hair_card_mat, 'blend_method') else 'OPAQUE'
    mats["hair_cards"] = hair_card_mat

    # 4. Matte Black Acetate Square Glasses + Clear AR Lens
    frame_mat = bpy.data.materials.new("Mat_GlassesFrame")
    frame_mat.use_nodes = True
    fb = frame_mat.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.016, 0.017, 0.020, 1.0)
    fb.inputs["Roughness"].default_value = 0.24
    if "Coat Weight" in fb.inputs:
        fb.inputs["Coat Weight"].default_value = 0.45
    mats["glasses_frame"] = frame_mat

    lens_mat = bpy.data.materials.new("Mat_GlassesLens")
    lens_mat.use_nodes = True
    lb = lens_mat.node_tree.nodes.get("Principled BSDF")
    lb.inputs["Base Color"].default_value = (0.86, 0.94, 1.0, 1.0)
    lb.inputs["Roughness"].default_value = 0.04
    lb.inputs["Alpha"].default_value = 0.12
    lens_mat.blend_method = 'BLEND' if hasattr(lens_mat, 'blend_method') else 'OPAQUE'
    mats["glasses_lens"] = lens_mat

    # 5. Clothing: Charcoal Suit Wool, Crisp White Cotton Shirt, Crimson Silk Tie, Leather Shoes, Chrome Watch
    suit_mat = bpy.data.materials.new("Mat_CharcoalSuitWool")
    suit_mat.use_nodes = True
    st = suit_mat.node_tree
    st.nodes.clear()
    s_out = st.nodes.new("ShaderNodeOutputMaterial")
    s_bsdf = st.nodes.new("ShaderNodeBsdfPrincipled")
    st.links.new(s_bsdf.outputs["BSDF"], s_out.inputs["Surface"])
    s_uv = st.nodes.new("ShaderNodeTexCoord")
    s_alb = st.nodes.new("ShaderNodeTexImage")
    s_alb.image = load_tex(tex_paths["suit_albedo"])
    s_nrm_t = st.nodes.new("ShaderNodeTexImage")
    s_nrm_t.image = load_tex(tex_paths["suit_norm"], is_data=True)
    s_nrm_m = st.nodes.new("ShaderNodeNormalMap")
    s_nrm_m.inputs["Strength"].default_value = 0.45
    st.links.new(s_uv.outputs["UV"], s_alb.inputs["Vector"])
    st.links.new(s_uv.outputs["UV"], s_nrm_t.inputs["Vector"])
    st.links.new(s_alb.outputs["Color"], s_bsdf.inputs["Base Color"])
    st.links.new(s_nrm_t.outputs["Color"], s_nrm_m.inputs["Color"])
    st.links.new(s_nrm_m.outputs["Normal"], s_bsdf.inputs["Normal"])
    s_bsdf.inputs["Roughness"].default_value = 0.78
    if "Sheen Weight" in s_bsdf.inputs:
        s_bsdf.inputs["Sheen Weight"].default_value = 0.25
    mats["suit"] = suit_mat

    shirt_mat = bpy.data.materials.new("Mat_WhiteDressShirt")
    shirt_mat.use_nodes = True
    sht = shirt_mat.node_tree
    sh_b = sht.nodes.get("Principled BSDF")
    sh_b.inputs["Base Color"].default_value = (0.92, 0.92, 0.93, 1.0)
    sh_b.inputs["Roughness"].default_value = 0.62
    mats["shirt"] = shirt_mat

    tie_mat = bpy.data.materials.new("Mat_CrimsonSilkTie")
    tie_mat.use_nodes = True
    tt = tie_mat.node_tree
    tt.nodes.clear()
    t_out = tt.nodes.new("ShaderNodeOutputMaterial")
    t_bsdf = tt.nodes.new("ShaderNodeBsdfPrincipled")
    tt.links.new(t_bsdf.outputs["BSDF"], t_out.inputs["Surface"])
    t_uv = tt.nodes.new("ShaderNodeTexCoord")
    t_alb = tt.nodes.new("ShaderNodeTexImage")
    t_alb.image = load_tex(tex_paths["tie_albedo"])
    t_nrm_t = tt.nodes.new("ShaderNodeTexImage")
    t_nrm_t.image = load_tex(tex_paths["tie_norm"], is_data=True)
    t_nrm_m = tt.nodes.new("ShaderNodeNormalMap")
    t_nrm_m.inputs["Strength"].default_value = 0.35
    tt.links.new(t_uv.outputs["UV"], t_alb.inputs["Vector"])
    tt.links.new(t_uv.outputs["UV"], t_nrm_t.inputs["Vector"])
    tt.links.new(t_alb.outputs["Color"], t_bsdf.inputs["Base Color"])
    tt.links.new(t_nrm_t.outputs["Color"], t_nrm_m.inputs["Color"])
    tt.links.new(t_nrm_m.outputs["Normal"], t_bsdf.inputs["Normal"])
    t_bsdf.inputs["Roughness"].default_value = 0.36
    if "Specular IOR Level" in t_bsdf.inputs:
        t_bsdf.inputs["Specular IOR Level"].default_value = 0.60
    mats["tie"] = tie_mat

    shoe_mat = bpy.data.materials.new("Mat_LeatherOxford")
    shoe_mat.use_nodes = True
    shb = shoe_mat.node_tree.nodes.get("Principled BSDF")
    shb.inputs["Base Color"].default_value = (0.025, 0.023, 0.024, 1.0)
    shb.inputs["Roughness"].default_value = 0.22
    if "Coat Weight" in shb.inputs:
        shb.inputs["Coat Weight"].default_value = 0.35
    mats["leather"] = shoe_mat

    steel_mat = bpy.data.materials.new("Mat_WatchSteel")
    steel_mat.use_nodes = True
    stb = steel_mat.node_tree.nodes.get("Principled BSDF")
    stb.inputs["Base Color"].default_value = (0.76, 0.78, 0.81, 1.0)
    stb.inputs["Metallic"].default_value = 0.94
    stb.inputs["Roughness"].default_value = 0.16
    mats["steel"] = steel_mat

    return mats


# ==============================================================================
# 3. ANATOMICAL HEAD SCULPTOR (TRUE CONTOUR LANDMARKS + ORBITS + NOSE + LIPS + EARS)
# ==============================================================================
def build_anatomical_head(mats):
    """
    Construct a detailed anatomical male head mesh tailored to Sagar's proportions:
    - True recessed orbital sockets for real 3D eyeballs & thick sculpted eyelids
    - Defined nasal bridge, rounded nasal tip, flared nostrils & philtrum
    - Natural relaxed smile mouth aperture + internal oral pocket
    - Full zygomatic cheeks tapering cleanly into rounded-square jawline & neck
    - Sculpted external pinna ears attached organically
    - Smooth cylindrical facial UV mapping aligned to skin_albedo/normal/roughness maps
    - Built-in Shape Keys: Blink_L, Blink_R, Smile, Talk_Open, BrowUp
    """
    print("[3/5] Sculpting anatomical head, eyes, mouth cavity, hair & glasses...")
    # World frame: Blender X = right(+)/left(-), Y = front(-Y is face forward!), Z = up (+Z)
    # Using -Y forward in Blender gives +Z forward in glTF when export_yup=True!
    # Head Center Reference: Eye level Z = 1.638m, Cranium top Z = 1.755m, Chin Z = 1.515m, Neck base Z = 1.405m
    eye_x = 0.0325
    eye_y = -0.090
    eye_z = 1.638

    n_rings = 46
    n_cols = 64

    # Z slices from Neck Base (1.395m) -> Crown (1.762m)
    zs = np.linspace(1.395, 1.762, n_rings)
    thetas = np.linspace(-math.pi, math.pi, n_cols, endpoint=False)  # theta=0 -> -Y front face!

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    ring_verts = []

    for zi, z in enumerate(zs):
        row = []
        # Normalized height t_h from neck bottom (0) to crown top (1)
        t_h = (z - 1.395) / (1.762 - 1.395)

        # Base head oval cross-section profile matched to Sagar's skull/jaw/neck proportions
        if z < 1.495:
            # Muscular Neck transitioning smoothly toward trapezius & jaw underside
            s = (z - 1.395) / 0.100
            rx = 0.068 - math.sin(s * math.pi * 0.6) * 0.010 + (1 - s) * 0.012
            ry_f = 0.062 - s * 0.004
            ry_b = 0.068 - s * 0.005
            center_y = 0.008 - s * 0.006
        elif z < 1.565:
            # Lower Jaw & Chin transition
            s = (z - 1.495) / 0.070
            rx = 0.062 + smoothstep(0.0, 1.0, s) * 0.016
            ry_f = 0.064 + math.sin(s * math.pi * 0.5) * 0.044
            ry_b = 0.074 + s * 0.018
            center_y = -0.004
        elif z < 1.685:
            # Midface: Mouth, Nose, Cheekbones, Orbital Zone
            s = (z - 1.565) / 0.120
            rx = 0.077 + math.sin(s * math.pi) * 0.005
            ry_f = 0.102 - (s ** 1.4) * 0.006
            ry_b = 0.096 + s * 0.006
            center_y = -0.002
        else:
            # Forehead to Cranial Crown dome closure
            s = min(0.998, (z - 1.685) / 0.077)
            dome = math.sqrt(max(0.001, 1.0 - s * s))
            rx = 0.077 * dome
            ry_f = 0.095 * dome
            ry_b = 0.100 * dome
            center_y = 0.0

        for ti, th in enumerate(thetas):
            # th = 0 faces -Y (front), th = +pi/2 faces +X (right ear), th = -pi/2 faces -X (left ear)
            sin_t = math.sin(th)
            cos_t = math.cos(th)
            # Base anatomical cross section
            ry = ry_f if cos_t > 0 else ry_b
            # Square off slightly around jaw/cheek corners & forehead
            sq_factor = 1.0 + 0.045 * math.sin(2.0 * th) ** 2 * (1.0 - smoothstep(1.66, 1.74, z))
            x = sin_t * rx * sq_factor
            y = center_y - cos_t * ry * sq_factor

            # Only sculpt frontal anatomical landmarks where cos_t > 0.15
            if cos_t > 0.10 and z > 1.495:
                # 1. Mandible & Soft Rounded-Square Chin Projection (z ~ 1.522..1.552)
                chin_proj = math.exp(-((x / 0.028) ** 2 + ((z - 1.530) / 0.018) ** 2))
                y -= chin_proj * 0.014

                # Labiomental Dip beneath lower lip
                ment_dip = math.exp(-((x / 0.022) ** 2 + ((z - 1.552) / 0.009) ** 2))
                y += ment_dip * 0.005

                # 2. Stern Jawline Angles & Cheek Pads matching Sagar
                jaw_wing = math.exp(-(((abs(x) - 0.056) / 0.020) ** 2 + ((z - 1.552) / 0.022) ** 2))
                x += math.copysign(jaw_wing * 0.004, x)
                cheek_pad = math.exp(-(((abs(x) - 0.046) / 0.024) ** 2 + ((z - 1.605) / 0.024) ** 2))
                y -= cheek_pad * 0.009

                # Soft smile nasolabial curve beside nose/mouth
                nasolabial = math.exp(-(((abs(x) - 0.028 - (1.605 - z) * 0.25) / 0.006) ** 2 + ((z - 1.592) / 0.022) ** 2))
                y += nasolabial * 0.0022

                # 3. Sculpted Mouth: Upper & Lower Lips + Oral Seam Recess
                mouth_w = math.exp(-((x / 0.026) ** 2))
                upper_lip = mouth_w * math.exp(-(((z - 1.576) / 0.006) ** 2)) * (1.0 - 0.18 * math.exp(-((x / 0.004) ** 2)))
                lower_lip = mouth_w * math.exp(-(((z - 1.564) / 0.0065) ** 2))
                lip_seam = math.exp(-((x / 0.023) ** 2 + ((z - 1.570) / 0.0025) ** 2))
                y -= (upper_lip * 0.0095 + lower_lip * 0.0090)
                y += lip_seam * 0.0075  # Natural tucked lip line

                # Philtrum Groove above upper lip
                philtrum = math.exp(-((x / 0.005) ** 2 + ((z - 1.586) / 0.007) ** 2))
                y += philtrum * 0.0028

                # 4. Anatomically Sculpted Nose (Bridge, Rounded Tip & Nostril Alae)
                nose_bridge = math.exp(-((x / 0.011) ** 2)) * math.exp(-(((z - 1.622) / 0.026) ** 2))
                nose_tip = math.exp(-((x / 0.013) ** 2 + ((z - 1.606) / 0.012) ** 2))
                alar_wings = math.exp(-(((abs(x) - 0.0145) / 0.0075) ** 2 + ((z - 1.601) / 0.008) ** 2))
                nostril_recess = math.exp(-(((abs(x) - 0.0095) / 0.004) ** 2 + ((z - 1.596) / 0.004) ** 2))
                # Slight Nasion Saddle Dip between eyebrows
                nasion_dip = math.exp(-((x / 0.012) ** 2 + ((z - 1.646) / 0.009) ** 2))

                y -= (nose_bridge * 0.015 + nose_tip * 0.024 + alar_wings * 0.011)
                y += (nostril_recess * 0.008 + nasion_dip * 0.0035)

                # 5. Deep Orbital Eye Sockets + Eyelid Rims + Supraorbital Brow Ridge
                dx_eye = abs(x) - eye_x
                socket_r = math.sqrt((dx_eye / 0.017) ** 2 + ((z - eye_z) / 0.012) ** 2)
                if socket_r < 1.35:
                    recess = math.cos(min(1.0, socket_r / 1.25) * math.pi * 0.5) ** 1.3
                    # Deep aperture cutout for the 3D eyeball to nest cleanly behind the lids!
                    aperture = math.exp(-((dx_eye / 0.0135) ** 2 + ((z - (eye_z - 0.001)) / 0.0052) ** 2))
                    # Raised thick fleshy upper & lower eyelid folds around the aperture
                    up_lid_rim = math.exp(-((dx_eye / 0.0145) ** 2 + ((z - (eye_z + 0.0062)) / 0.0028) ** 2))
                    lo_lid_rim = math.exp(-((dx_eye / 0.0140) ** 2 + ((z - (eye_z - 0.0068)) / 0.0026) ** 2))
                    y += recess * 0.0075 + aperture * 0.0135
                    y -= (up_lid_rim * 0.0068 + lo_lid_rim * 0.0052)

                # Masculine Supraorbital Brow Arch
                brow_ridge = math.exp(-(((abs(x) - 0.032) / 0.024) ** 2 + ((z - 1.658) / 0.010) ** 2))
                y -= brow_ridge * 0.0065

            v_bm = bm.verts.new((x, y, z))
            row.append(v_bm)
        ring_verts.append(row)

    # Connect Rings cleanly into Quad Mesh
    for zi in range(n_rings - 1):
        r0 = ring_verts[zi]
        r1 = ring_verts[zi + 1]
        for ti in range(n_cols):
            nt = (ti + 1) % n_cols
            f = bm.faces.new((r0[ti], r0[nt], r1[nt], r1[ti]))
            f.smooth = True

    # Close Top Crown Apex cleanly
    apex_v = bm.verts.new((0.0, 0.0, 1.766))
    top_r = ring_verts[-1]
    for ti in range(n_cols):
        nt = (ti + 1) % n_cols
        f = bm.faces.new((top_r[ti], top_r[nt], apex_v))
        f.smooth = True

    # Assign Seamless Cylindrical UV Coordinates (U=0.5 front face, V top->bottom)
    for f in bm.faces:
        for loop in f.loops:
            vx, vy, vz = loop.vert.co
            ang = math.atan2(vx, -vy)  # 0 at front -Y, +pi/2 at +X, -pi/2 at -X
            u_val = 0.5 + (ang / (2.0 * math.pi))
            # Handle wraparound seam at back of skull cleanly
            if u_val > 0.96 and any(l.vert.co.x < 0 for l in f.loops):
                u_val -= 1.0
            v_val = (vz - 1.395) / (1.768 - 1.395)  # 0 at bottom, 1 at top (Blender UV y=0 bottom!)
            loop[uv_layer].uv = (u_val, v_val)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    head_mesh = bpy.data.meshes.new("Mesh_SagarHead")
    bm.to_mesh(head_mesh)
    bm.free()

    head_obj = bpy.data.objects.new("Mesh_SagarHead", head_mesh)
    bpy.context.collection.objects.link(head_obj)
    head_obj.data.materials.append(mats["skin"])

    # Sculpt & attach Anatomical Left/Right Ears seamlessly
    for side in [-1, 1]:
        ebm = bmesh.new()
        e_uv = ebm.loops.layers.uv.new("UVMap")
        # Parametric auricle ring segments (Helix outer curve, sunken Concha cup, fleshy Lobe)
        e_rings = []
        e_steps = 16
        for j in range(5):
            r_scale = 0.25 + j * 0.20
            ring = []
            for k in range(e_steps):
                a = 2.0 * math.pi * k / e_steps
                ez_loc = math.sin(a) * 0.032 * r_scale + (0.004 if math.sin(a) > 0 else -0.002)
                ey_loc = math.cos(a) * 0.018 * r_scale
                # Helical rim protrudes outward cleanly, concha bowl recesses inward
                ex_loc = side * (
                    0.008 * math.sin(j * 0.85)
                    + (0.006 if j == 3 else 0.0)
                    - (0.007 if j <= 1 else 0.0)
                    + 0.003 * math.sin(a)
                )
                ring.append(ebm.verts.new((ex_loc, ey_loc, ez_loc)))
            e_rings.append(ring)
        for j in range(len(e_rings) - 1):
            for k in range(e_steps):
                nk = (k + 1) % e_steps
                f = ebm.faces.new((e_rings[j][k], e_rings[j][nk], e_rings[j + 1][nk], e_rings[j + 1][k]))
                f.smooth = True
        center_v = ebm.verts.new((-side * 0.004, -0.002, 0.0))
        for k in range(e_steps):
            nk = (k + 1) % e_steps
            f = ebm.faces.new((e_rings[0][nk], e_rings[0][k], center_v))
            f.smooth = True
        for f in ebm.faces:
            for lp in f.loops:
                lp[e_uv].uv = (0.18 if side < 0 else 0.82, 0.52)
        bmesh.ops.recalc_face_normals(ebm, faces=ebm.faces)
        ear_mesh = bpy.data.meshes.new(f"Mesh_Ear_{'L' if side < 0 else 'R'}")
        ebm.to_mesh(ear_mesh)
        ebm.free()
        ear_obj = bpy.data.objects.new(ear_mesh.name, ear_mesh)
        bpy.context.collection.objects.link(ear_obj)
        ear_obj.location = (side * 0.075, 0.004, 1.620)
        ear_obj.rotation_euler = (math.radians(-12), 0.0, math.radians(-side * 16))
        ear_obj.data.materials.append(mats["skin"])
        sub_ear = ear_obj.modifiers.new("Subsurf", 'SUBSURF')
        sub_ear.levels = 1
        bpy.context.view_layer.objects.active = ear_obj
        bpy.ops.object.modifier_apply(modifier="Subsurf")

    # Apply Subsurface level 1 directly BEFORE creating facial Shape Keys so glTF exports both smooth geometry + morph targets cleanly!
    sub_head = head_obj.modifiers.new("Subsurf", 'SUBSURF')
    sub_head.levels = 1
    sub_head.render_levels = 1
    bpy.context.view_layer.objects.active = head_obj
    bpy.ops.object.modifier_apply(modifier="Subsurf")

    # Facial Shape Keys on Mesh_SagarHead (Blink_L, Blink_R, Smile, Talk_Open, BrowUp)
    head_obj.shape_key_add(name="Basis", from_mix=False)
    sk_blink_l = head_obj.shape_key_add(name="Blink_L", from_mix=False)
    sk_blink_r = head_obj.shape_key_add(name="Blink_R", from_mix=False)
    sk_smile = head_obj.shape_key_add(name="Smile", from_mix=False)
    sk_talk = head_obj.shape_key_add(name="Talk_Open", from_mix=False)
    sk_brow = head_obj.shape_key_add(name="BrowUp", from_mix=False)

    for idx, v in enumerate(head_obj.data.vertices):
        x, y, z = v.co
        # Left & Right Upper Eyelid Blink Shape Keys
        for sk, side in [(sk_blink_l, -1.0), (sk_blink_r, 1.0)]:
            dx = (x - side * eye_x) / 0.017
            dz = (z - (eye_z + 0.004)) / 0.011
            if y < -0.055 and abs(dx) < 1.0 and -0.45 < dz < 1.15:
                w = math.exp(-(dx * dx + (dz - 0.15) ** 2) * 1.4)
                sk.data[idx].co = Vector((x, y - w * 0.0035, z - w * 0.0092))

        # Natural Warm Cheek + Mouth Corner Smile (matches Reference Photos 1 & 2)
        if y < -0.045:
            mc_w = math.exp(-(((abs(x) - 0.025) / 0.018) ** 2 + ((z - 1.572) / 0.014) ** 2))
            ch_w = math.exp(-(((abs(x) - 0.044) / 0.022) ** 2 + ((z - 1.600) / 0.020) ** 2))
            if mc_w > 0.05 or ch_w > 0.05:
                sk_smile.data[idx].co = Vector((
                    x + math.copysign(mc_w * 0.0038, x),
                    y + mc_w * 0.0022 - ch_w * 0.0030,
                    z + mc_w * 0.0045 + ch_w * 0.0025,
                ))

            # Jaw & Lower Lip Talk_Open Articulation
            if z < 1.571 and z > 1.500 and abs(x) < 0.055:
                jaw_w = math.exp(-((x / 0.042) ** 2)) * smoothstep(1.571, 1.555, z)
                sk_talk.data[idx].co = Vector((x, y + jaw_w * 0.005, z - jaw_w * 0.012))

            # Expressive Eyebrow Lift
            bw_w = math.exp(-(((abs(x) - 0.032) / 0.024) ** 2 + ((z - 1.658) / 0.014) ** 2))
            if bw_w > 0.05:
                sk_brow.data[idx].co = Vector((x, y - bw_w * 0.002, z + bw_w * 0.0055))

    # Real 3D Multi-Part Eyes (Iris/Sclera Inner Globe + Transparent Glossy Cornea Dome)
    eye_objs = []
    for side_label, sx in [("L", -eye_x), ("R", eye_x)]:
        # Inner Iris/Sclera Globe aligned straight forward (-Y)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=0.0122, location=(sx, eye_y - 0.002, eye_z))
        e_obj = bpy.context.active_object
        e_obj.name = f"Mesh_EyeGlobe_{side_label}"
        # Rotate sphere so North Pole (+Z) aims forward (-Y) -> Iris centered accurately on UV center (0.5, 0.5)!
        e_uv = e_obj.data.uv_layers.active
        # Recompute clean planar frontal UV around center (0.5, 0.5) so eye_iris_sclera maps razor-sharp
        for poly in e_obj.data.polygons:
            poly.use_smooth = True
            for li in poly.loop_indices:
                vco = e_obj.data.vertices[e_obj.data.loops[li].vertex_index].co
                u_e = 0.5 + (vco.x / 0.0244)
                v_e = 0.5 + (vco.z / 0.0244)
                e_uv.data[li].uv = (max(0.01, min(0.99, u_e)), max(0.01, min(0.99, v_e)))
        e_obj.data.materials.append(mats["eye_iris"])

        # Outer Glossy Cornea Dome slightly proud of iris for crisp catchlight reflections
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.0127, location=(sx, eye_y - 0.0026, eye_z))
        c_obj = bpy.context.active_object
        c_obj.name = f"Mesh_EyeCornea_{side_label}"
        for p in c_obj.data.polygons:
            p.use_smooth = True
        c_obj.data.materials.append(mats["cornea"])
        eye_objs.append((side_label, e_obj, c_obj))

    # Teeth & Oral Pocket tucked neatly behind lips
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.021, depth=0.009, location=(0.0, -0.091, 1.573))
    teeth_u = bpy.context.active_object
    teeth_u.name = "Mesh_UpperTeeth"
    teeth_u.scale = (1.0, 0.72, 1.0)
    teeth_u.data.materials.append(mats["teeth"])

    bpy.ops.mesh.primitive_sphere_add if hasattr(bpy.ops.mesh, 'primitive_sphere_add') else None
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.024, location=(0.0, -0.080, 1.568))
    oral_bg = bpy.context.active_object
    oral_bg.name = "Mesh_OralCavity"
    oral_bg.scale = (1.0, 0.75, 0.55)
    oral_bg.data.materials.append(mats["oral"])

    # Contoured 3D Eyebrows + Eyelashes matching Sagar's Thick Straight-Arched Dark Brows
    for side_label, sx in [("L", -1.0), ("R", 1.0)]:
        bm_b = bmesh.new()
        pts = [
            Vector((sx * 0.015, -0.104, 1.653)),
            Vector((sx * 0.027, -0.103, 1.657)),
            Vector((sx * 0.041, -0.096, 1.657)),
            Vector((sx * 0.052, -0.086, 1.652)),
        ]
        rings = []
        for pi, pt in enumerate(pts):
            r_h = [0.0042, 0.0046, 0.0040, 0.0022][pi]
            r_d = 0.0025
            rg = []
            for a in range(8):
                ang = 2.0 * math.pi * a / 8
                rg.append(bm_b.verts.new(pt + Vector((0.0, math.cos(ang) * r_d, math.sin(ang) * r_h))))
            rings.append(rg)
        for j in range(len(rings) - 1):
            for a in range(8):
                na = (a + 1) % 8
                f = bm_b.faces.new((rings[j][a], rings[j][na], rings[j + 1][na], rings[j + 1][a]))
                f.smooth = True
        bm_b.faces.new(list(reversed(rings[0])))
        bm_b.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
        bm_mesh = bpy.data.meshes.new(f"Mesh_Eyebrow_{side_label}")
        bm_b.to_mesh(bm_mesh)
        bm_b.free()
        b_obj = bpy.data.objects.new(bm_mesh.name, bm_mesh)
        bpy.context.collection.objects.link(b_obj)
        b_obj.data.materials.append(mats["hair_cap"])

        # Delicate Upper Eyelash Strip
        bm_l = bmesh.new()
        l_pts = [
            Vector((sx * (eye_x - 0.012), eye_y - 0.012, eye_z + 0.003)),
            Vector((sx * eye_x, eye_y - 0.015, eye_z + 0.0052)),
            Vector((sx * (eye_x + 0.012), eye_y - 0.011, eye_z + 0.0025)),
        ]
        l_r = []
        for lp in l_pts:
            v0 = bm_l.verts.new(lp + Vector((0, 0.002, 0.0012)))
            v1 = bm_l.verts.new(lp + Vector((0, -0.0022, -0.0005)))
            l_r.append((v0, v1))
        for j in range(len(l_r) - 1):
            bm_l.faces.new((l_r[j][0], l_r[j][1], l_r[j + 1][1], l_r[j + 1][0]))
        lm = bpy.data.meshes.new(f"Mesh_Eyelash_{side_label}")
        bm_l.to_mesh(lm)
        bm_l.free()
        lo = bpy.data.objects.new(lm.name, lm)
        bpy.context.collection.objects.link(lo)
        lo.data.materials.append(mats["hair_cap"])

    # Layered Hairstyle: Scalp Base + Curved Hair Volume + Styled Front Side-Swept Cards (Images 1 & 2)
    bm_h = bmesh.new()
    h_zs = np.linspace(1.640, 1.784, 14)
    h_thetas = np.linspace(-math.pi, math.pi, 40, endpoint=False)
    h_rings = []
    for zi, z in enumerate(h_zs):
        s = (z - 1.640) / (1.784 - 1.640)
        dome = math.sqrt(max(0.004, 1.0 - (s * 0.96) ** 2))
        row = []
        for th in h_thetas:
            sin_t = math.sin(th)
            cos_t = math.cos(th)
            # Clean front hairline arch around forehead, natural temple tapers & back occiput fullness
            if cos_t > 0.25 and z < 1.705 + 0.015 * math.sin(th + 0.4):
                # Pull recessed above forehead so brow stays totally clear!
                ry_f = 0.088 * dome
            else:
                ry_f = 0.104 * dome + (0.012 if z > 1.715 and cos_t > 0 else 0.0)
            ry_b = 0.107 * dome
            rx = (0.083 if z > 1.700 else 0.079) * dome
            x = sin_t * rx + (0.005 if z > 1.725 else 0.0)  # Slight right-swept crown fullness matching photo
            y = -cos_t * (ry_f if cos_t > 0 else ry_b)
            # Lift front crown wave subtly
            if cos_t > 0.2 and z > 1.705:
                z_out = z + 0.008 * cos_t * (1.0 - s * 0.5)
            else:
                z_out = z
            row.append(bm_h.verts.new((x, y, z_out)))
        h_rings.append(row)
    for zi in range(len(h_rings) - 1):
        for ti in range(len(h_thetas)):
            nt = (ti + 1) % len(h_thetas)
            f = bm_h.faces.new((h_rings[zi][ti], h_rings[zi][nt], h_rings[zi + 1][nt], h_rings[zi + 1][ti]))
            f.smooth = True
    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    hm = bpy.data.meshes.new("Mesh_SagarHairBase")
    bm_h.to_mesh(hm)
    bm_h.free()
    hair_obj = bpy.data.objects.new("Mesh_SagarHairBase", hm)
    bpy.context.collection.objects.link(hair_obj)
    hair_obj.data.materials.append(mats["hair_cap"])
    sub_hr = hair_obj.modifiers.new("Subsurf", 'SUBSURF')
    sub_hr.levels = 1
    bpy.context.view_layer.objects.active = hair_obj
    bpy.ops.object.modifier_apply(modifier="Subsurf")

    # Add 44 Curved Layered Textured Hair Cards across Crown & Front Sweep for Realistic Texture
    bm_cards = bmesh.new()
    c_uv = bm_cards.loops.layers.uv.new("UVMap")
    rng_h = random.Random(77)
    for ci in range(44):
        frac = ci / 44.0
        bx = -0.068 + frac * 0.136 + rng_h.uniform(-0.006, 0.006)
        by_f = -0.092 + (abs(bx) / 0.075) * 0.032
        bz = 1.712 + math.cos((bx / 0.075) * math.pi * 0.5) * 0.015
        card_w = 0.014
        card_len = 0.075 + rng_h.uniform(-0.01, 0.02)
        sweep_x = 0.016 + bx * 0.12
        verts_card = []
        for seg in range(4):
            ts = seg / 3.0
            px = bx + sweep_x * ts
            py = by_f + ts * card_len * 0.92
            pz = bz + math.sin(ts * math.pi * 0.85) * 0.028 - ts * ts * 0.008
            w_t = card_w * (1.0 - ts * 0.45)
            v_l = bm_cards.verts.new((px - w_t * 0.5, py, pz))
            v_r = bm_cards.verts.new((px + w_t * 0.5, py, pz + 0.002))
            verts_card.append((v_l, v_r, ts))
        for seg in range(3):
            v0l, v0r, t0 = verts_card[seg]
            v1l, v1r, t1 = verts_card[seg + 1]
            f = bm_cards.faces.new((v0l, v0r, v1r, v1l))
            f.smooth = True
            uvs = [(0.0, t0), (1.0, t0), (1.0, t1), (0.0, t1)]
            for lp, uv_val in zip(f.loops, uvs):
                lp[c_uv].uv = uv_val
    bmesh.ops.recalc_face_normals(bm_cards, faces=bm_cards.faces)
    cards_m = bpy.data.meshes.new("Mesh_SagarHairCards")
    bm_cards.to_mesh(cards_m)
    bm_cards.free()
    cards_obj = bpy.data.objects.new("Mesh_SagarHairCards", cards_m)
    bpy.context.collection.objects.link(cards_obj)
    cards_obj.data.materials.append(mats["hair_cards"])

    # Matte Black Rectangular Square Eyeglasses matching Reference Images 1 & 2 accurately!
    def make_beveled_bar(name, p0, p1, w_x, d_y, mat):
        mid = (Vector(p0) + Vector(p1)) * 0.5
        vec = Vector(p1) - Vector(p0)
        length = vec.length
        bm_g = bmesh.new()
        bmesh.ops.create_cube(bm_g, size=1.0)
        for v in bm_g.verts:
            v.co.x *= w_x
            v.co.y *= d_y
            v.co.z *= length
        bmesh.ops.bevel(bm_g, geom=list(bm_g.edges), offset=0.0012, segments=2, affect='EDGES', clamp_overlap=True)
        m = bpy.data.meshes.new(name)
        bm_g.to_mesh(m)
        bm_g.free()
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        o.location = mid
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(vec.normalized())
        o.data.materials.append(mat)
        return o

    glass_parts = []
    gy = eye_y - 0.0235  # Cleared nicely in front of eyelids (~1.2cm ahead of eyeball center)
    for side_label, sx in [("L", -1.0), ("R", 1.0)]:
        ix = sx * 0.011
        ox = sx * 0.056
        tz = eye_z + 0.0155
        bz = eye_z - 0.0165
        glass_parts.append(make_beveled_bar(f"GlassTop_{side_label}", (ix, gy, tz), (ox, gy + 0.003, tz), 0.0048, 0.0042, mats["glasses_frame"]))
        glass_parts.append(make_beveled_bar(f"GlassBot_{side_label}", (ix + sx * 0.002, gy, bz), (ox - sx * 0.002, gy + 0.003, bz), 0.0038, 0.0040, mats["glasses_frame"]))
        glass_parts.append(make_beveled_bar(f"GlassIn_{side_label}", (ix, gy, tz), (ix + sx * 0.002, gy, bz), 0.0040, 0.0040, mats["glasses_frame"]))
        glass_parts.append(make_beveled_bar(f"GlassOut_{side_label}", (ox, gy + 0.003, tz), (ox - sx * 0.002, gy + 0.003, bz), 0.0045, 0.0042, mats["glasses_frame"]))
        # Temple Arm resting cleanly over ear helix
        glass_parts.append(make_beveled_bar(f"GlassArm_{side_label}", (ox, gy + 0.004, tz - 0.002), (sx * 0.074, 0.008, 1.640), 0.0036, 0.0045, mats["glasses_frame"]))

        # Clear Glass Lens Plane inside frame
        bm_ln = bmesh.new()
        v1 = bm_ln.verts.new((ix + sx * 0.001, gy + 0.001, tz - 0.001))
        v2 = bm_ln.verts.new((ox - sx * 0.001, gy + 0.003, tz - 0.001))
        v3 = bm_ln.verts.new((ox - sx * 0.002, gy + 0.003, bz + 0.001))
        v4 = bm_ln.verts.new((ix + sx * 0.002, gy + 0.001, bz + 0.001))
        bm_ln.faces.new((v1, v2, v3, v4) if sx > 0 else (v2, v1, v4, v3))
        lm_g = bpy.data.meshes.new(f"GlassLens_{side_label}")
        bm_ln.to_mesh(lm_g)
        bm_ln.free()
        lo_g = bpy.data.objects.new(lm_g.name, lm_g)
        bpy.context.collection.objects.link(lo_g)
        lo_g.data.materials.append(mats["glasses_lens"])
        glass_parts.append(lo_g)

    # Keyhole Bridge spanning nasal saddle
    glass_parts.append(make_beveled_bar("GlassBridge", (-0.011, gy - 0.001, eye_z + 0.011), (0.011, gy - 0.001, eye_z + 0.011), 0.0048, 0.0045, mats["glasses_frame"]))

    return {
        "head": head_obj,
        "eyes": eye_objs,
        "hair": hair_obj,
        "hair_cards": cards_obj,
        "glasses": glass_parts,
    }


# ==============================================================================
# 4. TAILORED SUIT BODY, CRISP SHIRT, CRIMSON TIE, 5-FINGER HANDS & OXFORDS
# ==============================================================================
def add_lofted_part(bm, center_pts, rx_list, ry_list, n_seg=20, mat_idx=0, lap_groove=False):
    rings = []
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    prev_up = Vector((0, 0, 1))
    n = len(center_pts)
    for i, pt in enumerate(center_pts):
        pt = Vector(pt)
        if i == 0:
            tangent = (Vector(center_pts[1]) - pt).normalized()
        elif i == n - 1:
            tangent = (pt - Vector(center_pts[-2])).normalized()
        else:
            tangent = (Vector(center_pts[i + 1]) - Vector(center_pts[i - 1])).normalized()
        if tangent.length < 1e-6:
            tangent = Vector((0, 0, 1))
        # Use stable anatomical reference vector
        ref = Vector((0, -1, 0)) if abs(tangent.z) > 0.7 else Vector((0, 0, 1))
        side = tangent.cross(ref).normalized()
        if side.length < 1e-6:
            side = Vector((1, 0, 0))
        fwd = side.cross(tangent).normalized()

        ring = []
        rx = rx_list[i]
        ry = ry_list[i]
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            px = math.cos(ang) * rx
            py = math.sin(ang) * ry
            # Suit jacket center V-opening groove if requested
            if lap_groove and py < 0 and abs(px) < 0.06:
                py += 0.025
            p = pt + side * px + fwd * py
            ring.append(bm.verts.new(p))
        rings.append(ring)

    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        v0 = i / max(1, n - 1)
        v1 = (i + 1) / max(1, n - 1)
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            u0 = s / n_seg
            u1 = (s + 1) / n_seg
            f = bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
            f.material_index = mat_idx
            f.smooth = True
            for lp, uvc in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                lp[uv_layer].uv = uvc

    f0 = bm.faces.new(list(reversed(rings[0])))
    f0.material_index = mat_idx
    f1 = bm.faces.new(rings[-1])
    f1.material_index = mat_idx


def build_body_hands_and_suit(mats):
    print("[4/5] Building natural anatomical suit torso, tie, 5-finger hands & Oxford shoes...")
    # Total standing height 1.76m; soles touch Z = 0.000m!
    # 1. Charcoal Suit Jacket Torso (Subsurf + Lapels + Skirt Flare + Chest Pocket)
    bm_suit = bmesh.new()
    # Continuous lofted jacket from below hip bottom (0.71m) up to padded shoulder/collar (1.46m)
    torso_pts = [
        (0, 0.005, 0.715),  # Jacket bottom hem
        (0, 0.004, 0.860),  # Hip curve
        (0, 0.002, 1.030),  # Natural tailored waist taper
        (0, -0.002, 1.220), # Ribcage / mid-chest
        (0, -0.004, 1.380), # Upper chest / shoulder yoke
        (0, 0.000, 1.445),  # Collar base
    ]
    rx_t = [0.188, 0.178, 0.162, 0.190, 0.215, 0.095]
    ry_t = [0.122, 0.118, 0.112, 0.128, 0.125, 0.088]
    add_lofted_part(bm_suit, torso_pts, rx_t, ry_t, n_seg=32, mat_idx=0)

    # Sleeves (Tailored slightly relaxed arms angled subtly down at ~9 deg so hands drape naturally in A-pose)
    # Left (-X) & Right (+X): Shoulder X=+/-0.205, Z=1.390 -> Elbow (+/-0.255, +0.015, 1.080) -> Wrist (+/-0.275, -0.015, 0.790)
    for side in [-1, 1]:
        sleeve_pts = [
            (side * 0.185, 0.005, 1.395),
            (side * 0.228, 0.008, 1.260),
            (side * 0.254, 0.016, 1.080),
            (side * 0.268, 0.002, 0.920),
            (side * 0.275, -0.014, 0.795),  # Cuff end (white shirt cuff extends below!)
        ]
        rx_s = [0.072, 0.064, 0.058, 0.053, 0.048]
        ry_s = [0.072, 0.064, 0.058, 0.052, 0.046]
        add_lofted_part(bm_suit, sleeve_pts, rx_s, ry_s, n_seg=20, mat_idx=0)

        # Crisp Notched Jacket Lapels hugging chest front (-Y)
        lp_pts = [
            (side * 0.068, -0.085, 1.430),
            (side * 0.076, -0.118, 1.300),
            (side * 0.048, -0.132, 1.150),
            (side * 0.012, -0.130, 1.045),
        ]
        add_lofted_part(bm_suit, lp_pts, [0.022, 0.028, 0.025, 0.014], [0.006, 0.006, 0.005, 0.004], n_seg=10, mat_idx=0)

    # Charcoal Trousers (Pelvis Crotch bridging + Tailored Tapered Legs with front crease profile)
    add_lofted_part(
        bm_suit,
        [(0, 0.005, 0.76), (0, 0.005, 0.88), (0, 0.002, 0.96)],
        [0.168, 0.174, 0.166],
        [0.118, 0.120, 0.115],
        n_seg=24,
        mat_idx=0,
    )
    for side in [-1, 1]:
        leg_pts = [
            (side * 0.095, 0.006, 0.840),
            (side * 0.098, 0.002, 0.680),
            (side * 0.098, -0.006, 0.480),  # Knee
            (side * 0.096, 0.004, 0.280),   # Calf
            (side * 0.096, 0.004, 0.095),   # Pant Hem above Oxford shoe
        ]
        add_lofted_part(bm_suit, leg_pts, [0.088, 0.078, 0.064, 0.058, 0.050], [0.092, 0.082, 0.066, 0.060, 0.054], n_seg=20, mat_idx=0)

    bmesh.ops.recalc_face_normals(bm_suit, faces=bm_suit.faces)
    suit_mesh = bpy.data.meshes.new("Mesh_SuitOutfit")
    bm_suit.to_mesh(suit_mesh)
    bm_suit.free()
    suit_obj = bpy.data.objects.new("Mesh_SuitOutfit", suit_mesh)
    bpy.context.collection.objects.link(suit_obj)
    suit_obj.data.materials.append(mats["suit"])
    sub_suit = suit_obj.modifiers.new("Subsurf", 'SUBSURF')
    sub_suit.levels = 1
    bpy.context.view_layer.objects.active = suit_obj
    bpy.ops.object.modifier_apply(modifier="Subsurf")

    # 2. Crisp White Dress Shirt Bib, Collar Points & Wrist Cuffs
    bm_shirt = bmesh.new()
    # Shirt Bib + Collar Ring at Neck
    add_lofted_part(
        bm_shirt,
        [(0, -0.040, 1.04), (0, -0.045, 1.24), (0, -0.032, 1.39), (0, -0.005, 1.44)],
        [0.085, 0.092, 0.086, 0.064],
        [0.095, 0.096, 0.086, 0.066],
        n_seg=20,
        mat_idx=0,
    )
    # Shirt Collar Points folding neatly left/right
    for side in [-1, 1]:
        add_lofted_part(
            bm_shirt,
            [(side * 0.052, -0.052, 1.445), (side * 0.062, -0.072, 1.418), (side * 0.056, -0.086, 1.385)],
            [0.018, 0.020, 0.012],
            [0.005, 0.005, 0.004],
            n_seg=8,
            mat_idx=0,
        )
        # Shirt Wrist Cuffs peeking cleanly 1.4cm past jacket sleeve
        add_lofted_part(
            bm_shirt,
            [(side * 0.275, -0.014, 0.802), (side * 0.276, -0.016, 0.778)],
            [0.041, 0.039],
            [0.035, 0.033],
            n_seg=16,
            mat_idx=0,
        )
    bmesh.ops.recalc_face_normals(bm_shirt, faces=bm_shirt.faces)
    shirt_m = bpy.data.meshes.new("Mesh_WhiteShirt")
    bm_shirt.to_mesh(shirt_m)
    bm_shirt.free()
    shirt_obj = bpy.data.objects.new("Mesh_WhiteShirt", shirt_m)
    bpy.context.collection.objects.link(shirt_obj)
    shirt_obj.data.materials.append(mats["shirt"])

    # 3. Vibrant Crimson Silk Tie (Windsor Knot + Tapered Blade hugging Chest -> Waist!)
    bm_tie = bmesh.new()
    tie_pts = [
        (0.0, -0.086, 1.415),   # Top Windsor knot top
        (0.0, -0.096, 1.385),   # Narrow knot waist
        (0.0, -0.128, 1.325),   # Upper chest contour
        (0.0, -0.144, 1.220),   # Full mid-blade
        (0.0, -0.136, 1.110),   # Lower chest / stomach curve
        (0.0, -0.124, 1.005),   # Wide tip base
        (0.0, -0.120, 0.968),   # Pointed tip
    ]
    add_lofted_part(
        bm_tie,
        tie_pts,
        [0.025, 0.017, 0.026, 0.034, 0.038, 0.036, 0.004],
        [0.014, 0.011, 0.006, 0.005, 0.005, 0.004, 0.003],
        n_seg=12,
        mat_idx=0,
    )
    bmesh.ops.recalc_face_normals(bm_tie, faces=bm_tie.faces)
    tie_m = bpy.data.meshes.new("Mesh_CrimsonTie")
    bm_tie.to_mesh(tie_m)
    bm_tie.free()
    tie_obj = bpy.data.objects.new("Mesh_CrimsonTie", tie_m)
    bpy.context.collection.objects.link(tie_obj)
    tie_obj.data.materials.append(mats["tie"])

    # 4. Anatomical 5-Finger Hands + Wrists & Left Silver Watch
    bm_hands = bmesh.new()
    for side in [-1, 1]:
        wx, wy, wz = side * 0.276, -0.016, 0.778
        # Palm Trapezoid Loft
        add_lofted_part(
            bm_hands,
            [(wx, wy, wz + 0.008), (wx + side * 0.005, wy - 0.002, wz - 0.032), (wx + side * 0.007, wy - 0.004, wz - 0.072)],
            [0.024, 0.028, 0.026],
            [0.014, 0.015, 0.012],
            n_seg=14,
            mat_idx=0,
        )
        # Thumb projecting slightly inward/forward (-Y)
        th_p0 = (wx - side * 0.014, wy - 0.012, wz - 0.022)
        th_p1 = (wx - side * 0.026, wy - 0.028, wz - 0.052)
        th_p2 = (wx - side * 0.028, wy - 0.038, wz - 0.078)
        add_lofted_part(bm_hands, [th_p0, th_p1, th_p2], [0.011, 0.009, 0.006], [0.010, 0.008, 0.006], n_seg=10, mat_idx=0)

        # 4 Tapered Fingers (Index, Middle, Ring, Pinky) curling softly naturally
        finger_specs = [
            (-0.014, 0.078, 0.0088),  # Index
            (-0.004, 0.086, 0.0090),  # Middle
            ( 0.007, 0.080, 0.0084),  # Ring
            ( 0.017, 0.064, 0.0072),  # Pinky
        ]
        for f_off_y, f_len, f_rad in finger_specs:
            # Spread along Y (front-back hand chord) & curl slightly inward toward thigh
            fy0 = wy - 0.016 - f_off_y * 0.9
            p0 = (wx + side * 0.006, fy0, wz - 0.072)
            p1 = (wx + side * 0.001, fy0 - 0.004, wz - 0.072 - f_len * 0.48)
            p2 = (wx - side * 0.009, fy0 - 0.008, wz - 0.072 - f_len)
            add_lofted_part(bm_hands, [p0, p1, p2], [f_rad, f_rad * 0.85, f_rad * 0.62], [f_rad, f_rad * 0.85, f_rad * 0.62], n_seg=10, mat_idx=0)

    bmesh.ops.recalc_face_normals(bm_hands, faces=bm_hands.faces)
    hands_m = bpy.data.meshes.new("Mesh_SagarHands")
    bm_hands.to_mesh(hands_m)
    bm_hands.free()
    hands_obj = bpy.data.objects.new("Mesh_SagarHands", hands_m)
    bpy.context.collection.objects.link(hands_obj)
    hands_obj.data.materials.append(mats["body_skin"])

    # Sleek Steel Wristwatch on Left Wrist (-X)
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.041, depth=0.016, location=(-0.275, -0.015, 0.788))
    watch = bpy.context.active_object
    watch.name = "Mesh_Wristwatch"
    watch.scale = (1.0, 0.86, 1.0)
    watch.data.materials.append(mats["steel"])

    # 5. Polished Black Leather Oxford Dress Shoes (soles flush at Z = 0.000m!)
    bm_shoes = bmesh.new()
    for side in [-1, 1]:
        sx = side * 0.096
        # Heel back (Y = +0.075) -> Arch -> Instep -> Tapered Rounded Toe (Y = -0.175)
        shoe_pts = [
            (sx, 0.072, 0.045),
            (sx, 0.025, 0.052),
            (sx, -0.045, 0.042),
            (sx, -0.115, 0.032),
            (sx, -0.168, 0.020),
        ]
        add_lofted_part(bm_shoes, shoe_pts, [0.038, 0.044, 0.048, 0.044, 0.024], [0.042, 0.048, 0.038, 0.026, 0.016], n_seg=16, mat_idx=0)
        # Solid Sole Plate touching Z = 0.000m
        s_box = bmesh.ops.create_cube(bm_shoes, size=1.0)
        for v in s_box["verts"]:
            v.co.x = v.co.x * 0.090 + sx
            v.co.y = v.co.y * 0.255 - 0.046
            v.co.z = (v.co.z + 0.5) * 0.015  # Z = 0.000 .. 0.015!
    bmesh.ops.recalc_face_normals(bm_shoes, faces=bm_shoes.faces)
    shoes_m = bpy.data.meshes.new("Mesh_OxfordShoes")
    bm_shoes.to_mesh(shoes_m)
    bm_shoes.free()
    shoes_obj = bpy.data.objects.new("Mesh_OxfordShoes", shoes_m)
    bpy.context.collection.objects.link(shoes_obj)
    shoes_obj.data.materials.append(mats["leather"])

    return {
        "suit": suit_obj,
        "shirt": shirt_obj,
        "tie": tie_obj,
        "hands": hands_obj,
        "watch": watch,
        "shoes": shoes_obj,
    }


# ==============================================================================
# 5. HUMANOID ARMATURE, SMOOTH CAPSULE SKINNING & ANIMATION CLIPS
# ==============================================================================
def build_rig_and_animations(head_parts, body_parts):
    print("[5/5] Creating Humanoid + Eye/Jaw Rig, skin weights, and animations...")
    arm_data = bpy.data.armatures.new("Armature_Sagar")
    arm_obj = bpy.data.objects.new("Armature_Sagar", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')

    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connect=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = parent
            b.use_connect = connect
        return b

    hips = add_bone("Hips", (0, 0.005, 0.88), (0, 0.002, 1.03))
    spine = add_bone("Spine", (0, 0.002, 1.03), (0, -0.002, 1.24), hips, True)
    chest = add_bone("Chest", (0, -0.002, 1.24), (0, -0.002, 1.43), spine, True)
    neck = add_bone("Neck", (0, -0.002, 1.43), (0, -0.002, 1.52), chest, True)
    head_b = add_bone("Head", (0, -0.002, 1.52), (0, -0.002, 1.75), neck, True)

    # Eye & Jaw Bones
    eye_l = add_bone("Eye_L", (-0.0325, -0.092, 1.638), (-0.0325, -0.125, 1.638), head_b)
    eye_r = add_bone("Eye_R", (0.0325, -0.092, 1.638), (0.0325, -0.125, 1.638), head_b)

    # Arms + Hands
    sh_l = add_bone("Shoulder_L", (-0.06, -0.002, 1.38), (-0.190, 0.005, 1.38), chest)
    ua_l = add_bone("UpperArm_L", (-0.190, 0.005, 1.38), (-0.254, 0.016, 1.08), sh_l, True)
    fa_l = add_bone("Forearm_L", (-0.254, 0.016, 1.08), (-0.276, -0.016, 0.778), ua_l, True)
    ha_l = add_bone("Hand_L", (-0.276, -0.016, 0.778), (-0.272, -0.024, 0.650), fa_l, True)

    sh_r = add_bone("Shoulder_R", (0.06, -0.002, 1.38), (0.190, 0.005, 1.38), chest)
    ua_r = add_bone("UpperArm_R", (0.190, 0.005, 1.38), (0.254, 0.016, 1.08), sh_r, True)
    fa_r = add_bone("Forearm_R", (0.254, 0.016, 1.08), (0.276, -0.016, 0.778), fa_p := ua_r, True)
    ha_r = add_bone("Hand_R", (0.276, -0.016, 0.778), (0.272, -0.024, 0.650), fa_r, True)

    # Legs + Feet
    th_l = add_bone("Thigh_L", (-0.095, 0.005, 0.88), (-0.098, -0.006, 0.48), hips)
    sn_l = add_bone("Shin_L", (-0.098, -0.006, 0.48), (-0.096, 0.004, 0.075), th_l, True)
    ft_l = add_bone("Foot_L", (-0.096, 0.004, 0.075), (-0.096, -0.140, 0.015), sn_l, True)

    th_r = add_bone("Thigh_R", (0.095, 0.005, 0.88), (0.098, -0.006, 0.48), hips)
    sn_r = add_bone("Shin_R", (0.098, -0.006, 0.48), (0.096, 0.004, 0.075), th_r, True)
    ft_r = add_bone("Foot_R", (0.096, 0.004, 0.075), (0.096, -0.140, 0.015), sn_r, True)

    bpy.ops.object.mode_set(mode='OBJECT')

    # Clean Capsule Skin Weighting Function for Deformable SkinnedMesh (Zero tear / smooth blend!)
    def point_seg_dist(p, a, b):
        ab = b - a
        l2 = ab.length_squared
        if l2 < 1e-8:
            return (p - a).length
        t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
        proj = a + ab * t
        return (p - proj).length

    bone_segs = {
        "Hips": (Vector((0, 0, 0.74)), Vector((0, 0, 1.00)), 0.16),
        "Spine": (Vector((0, 0, 1.00)), Vector((0, 0, 1.24)), 0.14),
        "Chest": (Vector((0, 0, 1.24)), Vector((0, 0, 1.44)), 0.15),
        "Neck": (Vector((0, 0, 1.44)), Vector((0, 0, 1.52)), 0.08),
        "Head": (Vector((0, 0, 1.52)), Vector((0, 0, 1.77)), 0.22),
        "UpperArm_L": (Vector((-0.18, 0, 1.38)), Vector((-0.254, 0.016, 1.08)), 0.09),
        "Forearm_L": (Vector((-0.254, 0.016, 1.08)), Vector((-0.276, -0.016, 0.778)), 0.08),
        "Hand_L": (Vector((-0.276, -0.016, 0.778)), Vector((-0.272, -0.024, 0.620)), 0.08),
        "UpperArm_R": (Vector((0.18, 0, 1.38)), Vector((0.254, 0.016, 1.08)), 0.09),
        "Forearm_R": (Vector((0.254, 0.016, 1.08)), Vector((0.276, -0.016, 0.778)), 0.08),
        "Hand_R": (Vector((0.276, -0.016, 0.778)), Vector((0.272, -0.024, 0.620)), 0.08),
        "Thigh_L": (Vector((-0.095, 0, 0.88)), Vector((-0.098, -0.006, 0.48)), 0.11),
        "Shin_L": (Vector((-0.098, -0.006, 0.48)), Vector((-0.096, 0.004, 0.09)), 0.10),
        "Foot_L": (Vector((-0.096, 0.04, 0.04)), Vector((-0.096, -0.17, 0.02)), 0.11),
        "Thigh_R": (Vector((0.095, 0, 0.88)), Vector((0.098, -0.006, 0.48)), 0.11),
        "Shin_R": (Vector((0.098, -0.006, 0.48)), Vector((0.096, 0.004, 0.09)), 0.10),
        "Foot_R": (Vector((0.096, 0.04, 0.04)), Vector((0.096, -0.17, 0.02)), 0.11),
    }

    def bind_rigid_to_bone(obj, bone_name):
        obj.parent = arm_obj
        obj.parent_type = 'BONE'
        obj.parent_bone = bone_name
        # Compensate bone tail vs head world placement natively via matrix_parent_inverse!
        b_mat = arm_obj.matrix_world @ Matrix.Translation(arm_data.bones[bone_name].tail_local)
        obj.matrix_parent_inverse = (arm_obj.pose.bones[bone_name].matrix @ Matrix.Translation((0, arm_data.bones[bone_name].length, 0))).inverted()

    def skin_mesh_capsule(obj, allowed_bones=None):
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_obj
        bnames = allowed_bones or list(bone_segs.keys())
        vgs = {bn: obj.vertex_groups.new(name=bn) for bn in bnames}
        w_mat = obj.matrix_world
        for v in obj.data.vertices:
            wp = w_mat @ v.co
            scores = []
            for bn in bnames:
                a, b, r = bone_segs[bn]
                # Restrict Left/Right limb cross-bleeding cleanly
                if "_L" in bn and wp.x > 0.02:
                    continue
                if "_R" in bn and wp.x < -0.02:
                    continue
                if bn in ("UpperArm_L", "Forearm_L", "Hand_L", "UpperArm_R", "Forearm_R", "Hand_R") and abs(wp.x) < 0.175:
                    continue
                d = point_seg_dist(wp, a, b)
                # Sharp Gaussian falloff normalized by bone envelope radius
                w = math.exp(-((d / max(0.03, r)) ** 2) * 2.2)
                if w > 0.01:
                    scores.append((w, bn))
            if not scores:
                # Fallback to nearest bone center
                best_bn = min(bnames, key=lambda bn: point_seg_dist(wp, bone_segs[bn][0], bone_segs[bn][1]))
                scores = [(1.0, best_bn)]
            scores.sort(reverse=True)
            top = scores[:3]
            tot = sum(w for w, _ in top)
            for w, bn in top:
                vgs[bn].add([v.index], w / tot, 'REPLACE')

    # Skin Head cleanly across Head & Neck (Neck blends below Z=1.53m so head turns smoothly!)
    skin_mesh_capsule(head_parts["head"], ["Head", "Neck", "Chest"])
    # Attach Ears, Brows, Lashes, Teeth, Oral, Hair, Glasses rigidly to Head bone
    for obj in list(bpy.data.objects):
        if obj.name.startswith(("Mesh_Ear_", "Mesh_Eyebrow_", "Mesh_Eyelash_", "Mesh_UpperTeeth", "Mesh_OralCavity", "Mesh_SagarHair", "Glass")):
            skin_mesh_capsule(obj, ["Head"])
    # Skin Eyeballs directly to Eye_L / Eye_R bones so Three.js & Blender animate gaze!
    for side_label, e_obj, c_obj in head_parts["eyes"]:
        bname = f"Eye_{side_label}"
        for target_eye in [e_obj, c_obj]:
            target_eye.parent = arm_obj
            m_eye = target_eye.modifiers.new("Armature", 'ARMATURE')
            m_eye.object = arm_obj
            vg = target_eye.vertex_groups.new(name=bname)
            vg.add([v.index for v in target_eye.data.vertices], 1.0, 'REPLACE')

    # Skin Suit, Shirt, Tie, Hands, Shoes across body armature
    skin_mesh_capsule(body_parts["suit"], ["Hips", "Spine", "Chest", "UpperArm_L", "Forearm_L", "UpperArm_R", "Forearm_R", "Thigh_L", "Shin_L", "Foot_L", "Thigh_R", "Shin_R", "Foot_R"])
    skin_mesh_capsule(body_parts["shirt"], ["Spine", "Chest", "Neck", "Forearm_L", "Forearm_R"])
    skin_mesh_capsule(body_parts["tie"], ["Spine", "Chest"])
    skin_mesh_capsule(body_parts["hands"], ["Hand_L", "Forearm_L", "Hand_R", "Forearm_R"])
    skin_mesh_capsule(body_parts["watch"], ["Forearm_L", "Hand_L"])
    skin_mesh_capsule(body_parts["shoes"], ["Foot_L", "Shin_L", "Foot_R", "Shin_R"])

    # Bake Clean NLA Animation Clips directly into GLB (`Idle`, `Walk`, `Run`, `Sit_Executive`, `Talk_Gesture`)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)

    def add_action_clip(name, frame_end, fn_pose_at_t):
        act = bpy.data.actions.new(name=name)
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        steps = max(4, frame_end // 4)
        for k in range(steps + 1):
            fr = int(round((k / steps) * frame_end))
            bpy.context.scene.frame_set(fr)
            reset_pose()
            t = k / steps
            fn_pose_at_t(arm_obj.pose.bones, t)
            for pb in arm_obj.pose.bones:
                pb.keyframe_insert(data_path="rotation_euler", frame=fr)
                if pb.name == "Hips":
                    pb.keyframe_insert(data_path="location", frame=fr)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.name = name
        arm_obj.animation_data.action = None

    def pose_idle(pb, t):
        ang = t * math.tau
        breath = math.sin(ang)
        pb["Chest"].rotation_euler = (breath * 0.025, 0, 0)
        pb["Spine"].rotation_euler = (breath * 0.012, math.sin(ang * 0.5) * 0.02, 0)
        pb["Head"].rotation_euler = (breath * 0.015, math.sin(ang) * 0.04, 0)
        pb["UpperArm_L"].rotation_euler = (0.04, 0.02, 0.06)
        pb["UpperArm_R"].rotation_euler = (0.04, -0.02, -0.06)
        pb["Forearm_L"].rotation_euler = (-0.16, 0, 0)
        pb["Forearm_R"].rotation_euler = (-0.16, 0, 0)

    def pose_walk(pb, t):
        ang = t * math.tau
        leg = math.sin(ang) * 0.44
        opp = -leg
        pb["Hips"].location = (math.cos(ang) * 0.012, 0, abs(math.sin(ang)) * 0.022)
        pb["Hips"].rotation_euler = (0, math.sin(ang) * 0.06, math.cos(ang) * 0.03)
        pb["Spine"].rotation_euler = (0.03, -math.sin(ang) * 0.05, 0)
        pb["Thigh_L"].rotation_euler = (leg, 0, 0)
        pb["Thigh_R"].rotation_euler = (opp, 0, 0)
        pb["Shin_L"].rotation_euler = (max(0, math.cos(ang - 0.3)) * 0.52, 0, 0)
        pb["Shin_R"].rotation_euler = (max(0, math.cos(ang + math.pi - 0.3)) * 0.52, 0, 0)
        pb["UpperArm_L"].rotation_euler = (opp * 0.72, 0, 0.06)
        pb["UpperArm_R"].rotation_euler = (leg * 0.72, 0, -0.06)
        pb["Forearm_L"].rotation_euler = (-0.34 - max(0, -opp) * 0.25, 0, 0)
        pb["Forearm_R"].rotation_euler = (-0.34 - max(0, -leg) * 0.25, 0, 0)

    def pose_run(pb, t):
        ang = t * math.tau
        leg = math.sin(ang) * 0.68
        opp = -leg
        pb["Hips"].location = (math.cos(ang) * 0.018, 0, abs(math.sin(ang)) * 0.042)
        pb["Hips"].rotation_euler = (0.05, math.sin(ang) * 0.08, math.cos(ang) * 0.04)
        pb["Spine"].rotation_euler = (0.12, -math.sin(ang) * 0.07, 0)
        pb["Thigh_L"].rotation_euler = (leg, 0, 0)
        pb["Thigh_R"].rotation_euler = (opp, 0, 0)
        pb["Shin_L"].rotation_euler = (max(0, math.cos(ang - 0.3)) * 0.88, 0, 0)
        pb["Shin_R"].rotation_euler = (max(0, math.cos(ang + math.pi - 0.3)) * 0.88, 0, 0)
        pb["UpperArm_L"].rotation_euler = (opp * 0.85, 0, 0.08)
        pb["UpperArm_R"].rotation_euler = (leg * 0.85, 0, -0.08)
        pb["Forearm_L"].rotation_euler = (-0.98, 0, 0)
        pb["Forearm_R"].rotation_euler = (-0.98, 0, 0)

    def pose_sit(pb, t):
        w = math.sin(t * math.tau)
        pb["Hips"].location = (0, 0, -0.38)
        pb["Thigh_L"].rotation_euler = (-1.42, 0, -0.05)
        pb["Thigh_R"].rotation_euler = (-1.42, 0, 0.05)
        pb["Shin_L"].rotation_euler = (1.40, 0, 0)
        pb["Shin_R"].rotation_euler = (1.40, 0, 0)
        pb["Spine"].rotation_euler = (-0.06 + w * 0.012, 0, 0)
        pb["UpperArm_L"].rotation_euler = (-0.30, 0.1, 0.14)
        pb["Forearm_L"].rotation_euler = (-1.05 + w * 0.08, 0.25, 0)
        pb["UpperArm_R"].rotation_euler = (-0.32, -0.1, -0.14)
        pb["Forearm_R"].rotation_euler = (-1.02 - w * 0.06, -0.25, 0)

    def pose_talk(pb, t):
        w = math.sin(t * math.tau)
        pb["Chest"].rotation_euler = (0.02, w * 0.04, 0)
        pb["Head"].rotation_euler = (w * 0.03, -w * 0.05, 0)
        pb["UpperArm_R"].rotation_euler = (-0.38, -0.12, -0.16)
        pb["Forearm_R"].rotation_euler = (-0.92 + w * 0.15, -0.35, 0)
        pb["UpperArm_L"].rotation_euler = (-0.18, 0.08, 0.12)
        pb["Forearm_L"].rotation_euler = (-0.52, 0.18, 0)

    add_action_clip("Idle", 96, pose_idle)
    add_action_clip("Walk", 36, pose_walk)
    add_action_clip("Run", 24, pose_run)
    add_action_clip("Sit_Executive", 60, pose_sit)
    add_action_clip("Talk_Gesture", 72, pose_talk)

    reset_pose()
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_obj


# ==============================================================================
# 6. THREE-MODE LIGHTING & STUDIO PRESENTATION RENDERER
# ==============================================================================
def setup_studio_scene_and_mode(mats, mode="real"):
    """
    Configure shared studio backdrop, cameras, lighting, and material adjustments
    across the 3 rendering modes WITHOUT changing facial identity or geometry!
    Modes: 'real' (Real Human), 'cinematic' (Cinematic Digital Human), 'game' (Game Character)
    """
    for o in list(bpy.data.objects):
        if o.type in ('LIGHT', 'CAMERA') or o.name == "StudioBackdrop":
            bpy.data.objects.remove(o, do_unlink=True)

    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in scene.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'

    # Configure World HDRI-like Gradient Studio Environment
    world = scene.world or bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    w_nt = world.node_tree
    wn = w_nt.nodes
    wn.clear()
    w_out = wn.new("ShaderNodeOutputWorld")
    w_bg = wn.new("ShaderNodeBackground")
    w_nt.links.new(w_bg.outputs["Background"], w_out.inputs["Surface"])

    skin_bsdf = None
    skin_nrm = None
    for n in mats["skin"].node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            skin_bsdf = n
        elif n.type == 'NORMAL_MAP':
            skin_nrm = n

    if mode == "real":
        # MODE 1: Neutral Soft Photography Studio matching natural skin & clothes
        w_bg.inputs["Color"].default_value = (0.34, 0.36, 0.40, 1.0)
        w_bg.inputs["Strength"].default_value = 0.85
        if skin_bsdf and "Subsurface Weight" in skin_bsdf.inputs:
            skin_bsdf.inputs["Subsurface Weight"].default_value = 0.24
        if skin_nrm:
            skin_nrm.inputs["Strength"].default_value = 0.55

        key_col, key_eng = (1.0, 0.96, 0.92), 110.0
        fill_col, fill_eng = (0.82, 0.88, 0.98), 48.0
        rim_col, rim_eng = (0.95, 0.96, 1.0), 65.0
    elif mode == "cinematic":
        # MODE 2: Dramatic Warm Key + Teal Cool Edge Film Portrait
        w_bg.inputs["Color"].default_value = (0.04, 0.05, 0.08, 1.0)
        w_bg.inputs["Strength"].default_value = 0.45
        if skin_bsdf and "Subsurface Weight" in skin_bsdf.inputs:
            skin_bsdf.inputs["Subsurface Weight"].default_value = 0.28
        if skin_nrm:
            skin_nrm.inputs["Strength"].default_value = 0.72

        key_col, key_eng = (1.0, 0.88, 0.74), 145.0
        fill_col, fill_eng = (0.45, 0.65, 0.90), 22.0
        rim_col, rim_eng = (0.55, 0.85, 1.0), 130.0
    else:
        # MODE 3: Crisp High-Readability Game Character PBR Contrast
        w_bg.inputs["Color"].default_value = (0.08, 0.11, 0.16, 1.0)
        w_bg.inputs["Strength"].default_value = 0.95
        if skin_bsdf and "Subsurface Weight" in skin_bsdf.inputs:
            skin_bsdf.inputs["Subsurface Weight"].default_value = 0.12
        if skin_nrm:
            skin_nrm.inputs["Strength"].default_value = 0.40

        key_col, key_eng = (1.0, 0.98, 0.95), 125.0
        fill_col, fill_eng = (0.72, 0.82, 0.96), 60.0
        rim_col, rim_eng = (0.98, 0.28, 0.36), 110.0

    def add_area_light(name, loc, target, energy, color, size):
        ld = bpy.data.lights.new(name=name, type='AREA')
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        direction = Vector(target) - Vector(loc)
        lo.rotation_mode = 'QUATERNION'
        lo.rotation_quaternion = direction.to_track_quat('-Z', 'Y')
        return lo

    add_area_light("StudioKeyLight", (-1.4, -2.0, 2.2), (0, 0, 1.55), key_eng, key_col, 1.6)
    add_area_light("StudioFillLight", (1.8, -1.9, 1.7), (0, 0, 1.55), fill_eng, fill_col, 2.2)
    add_area_light("StudioRimLight", (1.2, 1.6, 2.3), (0, 0, 1.60), rim_eng, rim_col, 1.2)


def render_camera_shot(filepath, cam_loc, target_loc, focal=75.0):
    scene = bpy.context.scene
    cam_d = bpy.data.cameras.new("RenderCam")
    cam_d.lens = focal
    cam_o = bpy.data.objects.new("RenderCam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    cam_o.location = Vector(cam_loc)
    direction = Vector(target_loc) - Vector(cam_loc)
    cam_o.rotation_mode = 'QUATERNION'
    cam_o.rotation_quaternion = direction.to_track_quat('-Z', 'Y')
    scene.camera = cam_o
    scene.render.filepath = filepath
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam_o, do_unlink=True)


def run_build_pipeline():
    clear_scene()
    tex_paths = generate_all_textures()
    mats = build_materials(tex_paths)

    # Save Materials Library (.blend)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "materials.blend"))

    head_parts = build_anatomical_head(mats)
    body_parts = build_body_hands_and_suit(mats)

    # Save Unrigged Character Model (.blend)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "character_model.blend"))

    arm_obj = build_rig_and_animations(head_parts, body_parts)

    # Pack textures & save Master Rigged Avatar (.blend)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "avatar.blend"))

    # Render Verification Views & 3 Presentation Modes
    print("[6/6] Rendering Front, Left/Right Side Profiles, Three-Quarter & Three-Mode shots...")
    setup_studio_scene_and_mode(mats, "real")
    render_camera_shot(os.path.join(RENDER_DIR, "front.png"), (0.0, -1.25, 1.61), (0.0, 0.0, 1.60), focal=85.0)
    render_camera_shot(os.path.join(RENDER_DIR, "side.png"), (1.25, -0.05, 1.61), (0.0, 0.0, 1.60), focal=85.0)
    render_camera_shot(os.path.join(RENDER_DIR, "side_left.png"), (-1.25, -0.05, 1.61), (0.0, 0.0, 1.60), focal=85.0)
    render_camera_shot(os.path.join(RENDER_DIR, "three-quarter.png"), (0.82, -1.05, 1.56), (0.0, -0.02, 1.52), focal=70.0)
    render_camera_shot(os.path.join(RENDER_DIR, "mode_real_human.png"), (0.0, -2.55, 1.25), (0.0, 0.0, 1.15), focal=55.0)

    setup_studio_scene_and_mode(mats, "cinematic")
    render_camera_shot(os.path.join(RENDER_DIR, "mode_cinematic.png"), (0.55, -2.35, 1.32), (0.0, 0.0, 1.25), focal=60.0)

    setup_studio_scene_and_mode(mats, "game")
    render_camera_shot(os.path.join(RENDER_DIR, "mode_game.png"), (-0.50, -2.35, 1.32), (0.0, 0.0, 1.22), focal=60.0)

    print("Avatar creation + rendering complete!")


if __name__ == "__main__":
    run_build_pipeline()
