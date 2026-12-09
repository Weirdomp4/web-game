#!/usr/bin/env python3
"""Bake the Map models.zip BRRES collection into a compact viewer-only pack.

Usage:
    PYTHONPATH=/tmp/web-game-pydeps python3 tools/map/bake_map_models.py /tmp/map-models [map-textures.zip]

The model archive is kept outside the repository; the supplementary landscape
texture archive is checked in at tools/map/map textures.zip. Generated files are
src/assets/map/map_geo.bin, map_tex.png and mapmeta.ts.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import struct
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "str"))
import mdl0  # noqa: E402


SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "tools" / "map" / "source"
TEXTURE_ARCHIVE = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "tools" / "map" / "map textures.zip"
OUT = ROOT / "src" / "assets" / "map"
POS_SCALE = 16.0
UV_SCALE = 256.0
ATLAS_WIDTH = 4096
ATLAS_PADDING = 8

# Resolve shared field textures under their real names, with explicit fallbacks
# for the known texture names omitted from the source archive.
TEXTURE_ALIASES = {
    "grassBrd": "tex_grass",
    "tex_river_cliff": "tex_cliff",
    "tex_wave_shadow": "tex_water03",
    "tex_wave_light": "tex_water03",
    "tex_soil_sand": "tex_sand",
    "tex_bridge": "tex_floor",
    "tex_sand_sea": "tex_sand",
    "tex_fall": "tex_water03",
    "tex_cliff_slope": "tex_cliff",
    "tex_fall_hamon": "tex_water03",
    "tex_kemuri": "tex_alpha",
}

def u16(d: bytes, o: int) -> int:
    return struct.unpack_from(">H", d, o)[0]


def i16(d: bytes, o: int) -> int:
    return struct.unpack_from(">h", d, o)[0]


def u32(d: bytes, o: int) -> int:
    return struct.unpack_from(">I", d, o)[0]


def i32(d: bytes, o: int) -> int:
    return struct.unpack_from(">i", d, o)[0]


def f32(d: bytes, o: int) -> float:
    return struct.unpack_from(">f", d, o)[0]


def archive_string(d: bytes, start: int) -> str | None:
    if start < 0 or start >= len(d):
        return None
    end = d.find(b"\0", start, min(len(d), start + 512))
    if end < 0:
        return None
    try:
        return d[start:end].decode("ascii")
    except UnicodeDecodeError:
        return None


def group_string(d: bytes, group: int, offset: int) -> str | None:
    return archive_string(d, group + offset)


def walk_resources(d: bytes, group: int, depth: int = 0) -> list[tuple[str, str | None, int]]:
    if group < 0 or group + 8 > len(d):
        return []
    count = i32(d, group + 4)
    if count < 0 or count > 2048 or group + 8 + 16 * (count + 1) > len(d):
        return []
    out: list[tuple[str, str | None, int]] = []
    for i in range(1, count + 1):
        entry = group + 8 + 16 * i
        name_offset = i32(d, entry + 8)
        data_offset = i32(d, entry + 12)
        data = group + data_offset
        if data < 0 or data + 4 > len(d):
            continue
        sig = d[data:data + 4]
        name = group_string(d, group, name_offset)
        if sig in (b"MDL0", b"TEX0", b"CHR0", b"SHP0", b"PLT0"):
            out.append((sig.decode("ascii"), name, data))
        elif depth < 5:
            out.extend(walk_resources(d, data, depth + 1))
    return out


def normalized_name(name: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", (name or "").lower())


def rgb565(value: int) -> tuple[int, int, int, int]:
    r = (value >> 11) & 0x1F
    g = (value >> 5) & 0x3F
    b = value & 0x1F
    return ((r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2), 255)


def rgb5a3(value: int) -> tuple[int, int, int, int]:
    if value & 0x8000:
        r = (value >> 10) & 0x1F
        g = (value >> 5) & 0x1F
        b = value & 0x1F
        return ((r << 3) | (r >> 2), (g << 3) | (g >> 2), (b << 3) | (b >> 2), 255)
    r = (value >> 8) & 0x0F
    g = (value >> 4) & 0x0F
    b = value & 0x0F
    a = value & 0x07
    return (r * 17, g * 17, b * 17, a * 255 // 7)


def decode_palette(d: bytes, palette: int) -> list[tuple[int, int, int, int]]:
    data_offset = u32(d, palette + 0x10)
    color_count = u16(d, palette + 0x1C)
    # NW4R ResPlttData stores GXTlutFmt at +0x18; +0x20 is path metadata.
    fmt = u32(d, palette + 0x18)
    start = palette + data_offset
    colors: list[tuple[int, int, int, int]] = []
    for i in range(color_count):
        o = start + i * 2
        if o + 2 > len(d):
            break
        value = u16(d, o)
        # PLT0 uses Wii TLUT formats: 0=IA8, 1=RGB565, 2=RGB5A3.
        if fmt == 0:
            intensity, alpha = value >> 8, value & 0xFF
            colors.append((intensity, intensity, intensity, alpha))
        elif fmt == 1:
            colors.append(rgb565(value))
        elif fmt == 2:
            colors.append(rgb5a3(value))
        else:
            colors.append((255, 0, 255, 255))
    return colors


def untiled_offset(x: int, y: int, width: int, height: int, block: int, bytes_per_block: int) -> int:
    blocks_x = (width + block - 1) // block
    bx, by = x // block, y // block
    return (by * blocks_x + bx) * bytes_per_block


def decode_texture(
    d: bytes,
    texture: int,
    palettes: dict[str, int],
) -> tuple[Image.Image, str | None]:
    width = u16(d, texture + 0x1C)
    height = u16(d, texture + 0x1E)
    fmt = u32(d, texture + 0x20)
    image_offset = u32(d, texture + 0x10)
    palette_offset = u32(d, texture + 0x14)
    image = texture + image_offset
    palette_name = group_string(d, texture, palette_offset)
    palette: list[tuple[int, int, int, int]] = []
    if fmt in (8, 9):
        candidates = [palette_name]
        if palette_name and palette_name.startswith("tex_"):
            candidates.append(palette_name[4:])
        palette_pos = next((palettes[normalized_name(name)] for name in candidates if normalized_name(name) in palettes), None)
        if palette_pos is None:
            # A few unused TEX0 entries reference palettes omitted from the zip.
            # Keep their indices visible as a neutral grayscale ramp.
            palette = [(i, i, i, 255) for i in range(256)]
        else:
            palette = decode_palette(d, palette_pos)

    pixels = bytearray(width * height * 4)

    def put(x: int, y: int, color: tuple[int, int, int, int]) -> None:
        if 0 <= x < width and 0 <= y < height:
            o = (y * width + x) * 4
            pixels[o:o + 4] = bytes(color)

    if fmt == 14:  # CMPR / DXT1-like 8x8 macroblocks.
        for by in range(0, height, 8):
            for bx in range(0, width, 8):
                base = untiled_offset(bx, by, width, height, 8, 32)
                for sub in range(4):
                    sx = bx + (sub & 1) * 4
                    sy = by + (sub >> 1) * 4
                    o = image + base + sub * 8
                    c0 = rgb565(u16(d, o))
                    c1 = rgb565(u16(d, o + 2))
                    colors = [c0, c1]
                    if c0 > c1:
                        colors.extend([
                            tuple((2 * c0[i] + c1[i]) // 3 for i in range(3)) + (255,),
                            tuple((c0[i] + 2 * c1[i]) // 3 for i in range(3)) + (255,),
                        ])
                    else:
                        colors.extend([
                            tuple((c0[i] + c1[i]) // 2 for i in range(3)) + (255,),
                            (0, 0, 0, 0),
                        ])
                    bits = u32(d, o + 4)
                    for i in range(16):
                        index = (bits >> (30 - i * 2)) & 3
                        put(sx + (i & 3), sy + (i >> 2), colors[index])
    else:
        formats = {
            0: (4, 8),   # I4
            1: (4, 16),  # I8
            3: (4, 32),  # IA8
            4: (4, 32),  # RGB565
            5: (4, 32),  # RGB5A3
            6: (4, 64),  # RGBA8
            8: (4, 8),   # CI4
            9: (4, 16),  # CI8
        }
        if fmt not in formats:
            raise ValueError(f"unsupported texture format {fmt}")
        block, bytes_per_block = formats[fmt]
        blocks_x = (width + block - 1) // block
        for by in range(0, height, block):
            for bx in range(0, width, block):
                base = image + (by // block * blocks_x + bx // block) * bytes_per_block
                for y in range(by, min(by + block, height)):
                    for x in range(bx, min(bx + block, width)):
                        lx, ly = x - bx, y - by
                        if fmt == 0:
                            value = d[base + ly * 2]
                            intensity = (value >> 4 if lx & 1 == 0 else value & 0xF) * 17
                            color = (intensity, intensity, intensity, 255)
                        elif fmt == 1:
                            intensity = d[base + ly * 4 + lx]
                            color = (intensity, intensity, intensity, 255)
                        elif fmt == 3:
                            o = base + (ly * 4 + lx) * 2
                            intensity, alpha = d[o], d[o + 1]
                            color = (intensity, intensity, intensity, alpha)
                        elif fmt == 4:
                            color = rgb565(u16(d, base + (ly * 4 + lx) * 2))
                        elif fmt == 5:
                            color = rgb5a3(u16(d, base + (ly * 4 + lx) * 2))
                        elif fmt == 6:
                            o = base + (ly * 4 + lx) * 4
                            # These BRES files store RGBA8 texels in A8R8G8B8
                            # byte order (for example grass starts c1 00 b7 00).
                            color = (d[o + 1], d[o + 2], d[o + 3], d[o])
                        elif fmt == 8:
                            value = d[base + ly * 2]
                            index = (value >> 4 if lx & 1 == 0 else value & 0xF)
                            color = palette[index] if index < len(palette) else (255, 0, 255, 255)
                        else:  # CI8
                            index = d[base + ly * 4 + lx]
                            color = palette[index] if index < len(palette) else (255, 0, 255, 255)
                        put(x, y, color)

    return Image.frombytes("RGBA", (width, height), bytes(pixels)), palette_name


def transform_point(matrix: list[list[float]], point: tuple[float, ...]) -> tuple[float, float, float]:
    x, y, z = (list(point) + [0.0, 0.0, 0.0])[:3]
    return (
        matrix[0][0] * x + matrix[0][1] * y + matrix[0][2] * z + matrix[0][3],
        matrix[1][0] * x + matrix[1][1] * y + matrix[1][2] * z + matrix[1][3],
        matrix[2][0] * x + matrix[2][1] * y + matrix[2][2] * z + matrix[2][3],
    )


def transform_normal(matrix: list[list[float]], normal: tuple[float, ...]) -> tuple[float, float, float]:
    # All source transforms are rigid or uniformly scaled. Normalizing the
    # transformed direction is sufficient and avoids a general matrix inverse.
    x, y, z = (list(normal) + [0.0, 0.0, 0.0])[:3]
    nx = matrix[0][0] * x + matrix[0][1] * y + matrix[0][2] * z
    ny = matrix[1][0] * x + matrix[1][1] * y + matrix[1][2] * z
    nz = matrix[2][0] * x + matrix[2][1] * y + matrix[2][2] * z
    length = math.sqrt(nx * nx + ny * ny + nz * nz)
    if length < 1e-8:
        return (0.0, 1.0, 0.0)
    return (nx / length, ny / length, nz / length)


def compute_normals(positions: list[tuple[float, float, float]], indices: list[int]) -> list[tuple[float, float, float]]:
    normals = [[0.0, 0.0, 0.0] for _ in positions]
    for i in range(0, len(indices), 3):
        a, b, c = indices[i:i + 3]
        if a >= len(positions) or b >= len(positions) or c >= len(positions):
            continue
        p0, p1, p2 = positions[a], positions[b], positions[c]
        ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
        vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        for index in (a, b, c):
            normals[index][0] += nx
            normals[index][1] += ny
            normals[index][2] += nz
    out = []
    for nx, ny, nz in normals:
        length = math.sqrt(nx * nx + ny * ny + nz * nz)
        out.append((nx / length, ny / length, nz / length) if length > 1e-8 else (0.0, 1.0, 0.0))
    return out


def fallback_color(name: str) -> tuple[int, int, int, int]:
    key = name.lower()
    if any(word in key for word in ("grass", "leaf", "foliage")):
        return (102, 154, 88, 255)
    if any(word in key for word in ("water", "river", "wave", "fall", "hamon")):
        return (83, 151, 184, 255)
    if any(word in key for word in ("sand", "soil", "earth")):
        return (190, 170, 119, 255)
    if any(word in key for word in ("cliff", "rock", "stone")):
        return (128, 126, 116, 255)
    if any(word in key for word in ("shadow", "smoke", "kemuri")):
        return (48, 54, 58, 180)
    if any(word in key for word in ("wall", "floor", "roof")):
        return (196, 183, 157, 255)
    digest = hashlib.sha1(key.encode("utf-8")).digest()
    return (96 + digest[0] % 80, 96 + digest[1] % 80, 96 + digest[2] % 80, 255)


def pack_atlas(textures: list[Image.Image]) -> tuple[Image.Image, list[list[float]]]:
    order = sorted(range(len(textures)), key=lambda i: (-textures[i].height, -textures[i].width, i))
    x, y, row_height, height = ATLAS_PADDING, ATLAS_PADDING, 0, 0
    placements: list[tuple[int, int, int, int] | None] = [None] * len(textures)
    for index in order:
        image = textures[index]
        w, h = image.size
        if x + w + ATLAS_PADDING > ATLAS_WIDTH:
            x = ATLAS_PADDING
            y += row_height + ATLAS_PADDING
            row_height = 0
        if y + h + ATLAS_PADDING > ATLAS_WIDTH:
            raise ValueError("texture atlas exceeds 4096x4096")
        placements[index] = (x, y, w, h)
        x += w + ATLAS_PADDING
        row_height = max(row_height, h)
        height = max(height, y + h + ATLAS_PADDING)
    atlas = Image.new("RGBA", (ATLAS_WIDTH, height), (0, 0, 0, 0))
    rects: list[list[float]] = []
    for image, placement in zip(textures, placements):
        if placement is None:
            raise AssertionError("unplaced texture")
        x, y, w, h = placement
        atlas.paste(image, (x, y))
        # Normalize against the actual atlas surface. WebGL texture coordinates
        # always span 0..1 regardless of the PNG's trimmed height.
        rects.append([
            x / ATLAS_WIDTH,
            y / height,
            (x + w) / ATLAS_WIDTH,
            (y + h) / height,
        ])
    return atlas, rects


def main() -> None:
    if not SOURCE.is_dir():
        raise SystemExit(f"source directory not found: {SOURCE}")
    OUT.mkdir(parents=True, exist_ok=True)
    files = sorted(SOURCE.glob("*.brres"))
    if not files:
        raise SystemExit(f"no .brres files in {SOURCE}")

    # First pass: resources and textures. Texture identity is content-based, so
    # repeated dummy/shadow atlases are stored only once.
    texture_images: list[Image.Image] = []
    texture_hashes: dict[bytes, int] = {}
    texture_names: dict[str, int] = {}
    file_textures: dict[str, dict[str, int]] = {}
    parsed_files: dict[str, list[tuple[str, str | None, int]]] = {}
    texture_conflicts: Counter[str] = Counter()

    for path in files:
        d = path.read_bytes()
        mdl0.load(d)
        root = u16(d, 0x0C)
        resources = walk_resources(d, root + 8)
        parsed_files[path.name] = resources
        palettes: dict[str, int] = {}
        for sig, name, pos in resources:
            if sig == "PLT0":
                palettes[normalized_name(name)] = pos
                palettes[normalized_name(name.removeprefix("pl_"))] = pos
        local: dict[str, int] = {}
        for sig, name, pos in resources:
            if sig != "TEX0":
                continue
            image, palette_name = decode_texture(d, pos, palettes)
            digest = hashlib.sha256(image.tobytes()).digest()
            texture_id = texture_hashes.get(digest)
            if texture_id is None:
                texture_id = len(texture_images)
                texture_hashes[digest] = texture_id
                texture_images.append(image)
            if name:
                local[name] = texture_id
                previous = texture_names.get(name)
                if previous is not None and previous != texture_id:
                    texture_conflicts[name] += 1
                else:
                    texture_names[name] = texture_id
        file_textures[path.name] = local

    # Map models often reference Nintendo's shared field textures by name.
    # Load the base-season field pack as a separate source so these references
    # resolve to their authoritative landscape textures rather than accidental
    # same-name textures from unrelated map-model BRRES files.
    landscape_texture_names: dict[str, int] = {}
    user_texture_overrides: dict[str, int] = {}
    if TEXTURE_ARCHIVE.is_file():
        with zipfile.ZipFile(TEXTURE_ARCHIVE) as archive:
            entry = next((item for item in archive.infolist() if Path(item.filename).name == "pat0season00.brres"), None)
            if entry is None:
                raise ValueError(f"{TEXTURE_ARCHIVE}: missing pat0season00.brres")
            d = archive.read(entry)
            mdl0.load(d)
            resources = walk_resources(d, u16(d, 0x0C) + 8)
            palettes: dict[str, int] = {}
            for sig, name, pos in resources:
                if sig == "PLT0":
                    palettes[normalized_name(name)] = pos
                    palettes[normalized_name(name.removeprefix("pl_"))] = pos
            for sig, name, pos in resources:
                if sig != "TEX0" or not name:
                    continue
                image, _ = decode_texture(d, pos, palettes)
                digest = hashlib.sha256(image.tobytes()).digest()
                texture_id = texture_hashes.get(digest)
                if texture_id is None:
                    texture_id = len(texture_images)
                    texture_hashes[digest] = texture_id
                    texture_images.append(image)
                landscape_texture_names[name] = texture_id
    else:
        print(f"Landscape texture pack not found: {TEXTURE_ARCHIVE}", file=sys.stderr)

    # User-provided PNGs are authoritative overrides for matching named
    # textures, regardless of the source model's original Nintendo encoding.
    override_dir = ROOT / "tools" / "map" / "texture-overrides"
    for path in sorted(override_dir.glob("*.png")):
        image = Image.open(path).convert("RGBA")
        # tex_shadow_02 is an inverted shadow mask: its alpha channel records
        # visibility of the source artwork, so transparent source pixels must
        # become opaque black shadow and opaque white pixels must disappear.
        override_name = path.stem[:-3] if path.stem.endswith("out") else path.stem
        if override_name == "tex_shadow_02":
            inverse_alpha = image.getchannel("A").point(lambda value: 255 - value)
            image = Image.new("RGBA", image.size, (0, 0, 0, 0))
            image.putalpha(inverse_alpha)
        digest = hashlib.sha256(image.tobytes()).digest()
        texture_id = texture_hashes.get(digest)
        if texture_id is None:
            texture_id = len(texture_images)
            texture_hashes[digest] = texture_id
            texture_images.append(image)
        # City texture exports use an ``out`` suffix; resolve them against the
        # original BRRES texture name while keeping the upload filename intact.
        user_texture_overrides[override_name] = texture_id

    # Second pass: models and geometry. Joint bind-pose transforms are baked so
    # the viewer does not need an animation or skinning runtime.
    raw_models: list[dict] = []
    material_records: list[dict] = []
    material_keys: dict[tuple, int] = {}
    block_records: list[dict] = []
    block_hashes: dict[bytes, int] = {}
    missing_textures: Counter[str] = Counter()

    def resolve_texture(file_name: str, name: str | None) -> int:
        if not name:
            return -1
        local = file_textures.get(file_name, {})
        # Explicitly uploaded PNG replacements must override the model-local
        # TEX0 resource with the same name.
        if name in user_texture_overrides:
            return user_texture_overrides[name]
        alias = TEXTURE_ALIASES.get(name)
        if alias in user_texture_overrides:
            return user_texture_overrides[alias]
        if name in local:
            return local[name]
        # Prefer the dedicated shared landscape pack before opportunistic
        # same-name matches from unrelated map-model BRRES files.
        if name in landscape_texture_names:
            return landscape_texture_names[name]
        if name in texture_names:
            return texture_names[name]
        if alias in texture_names:
            return texture_names[alias]
        missing_textures[name] += 1
        return -1

    def material_id(file_name: str, name: str, texture_name: str | None) -> int:
        texture = resolve_texture(file_name, texture_name)
        key = (name, texture)
        if key in material_keys:
            return material_keys[key]
        index = len(material_records)
        material_keys[key] = index
        texture_key = (texture_name or name).lower()
        overlay_shadow = texture_key in {"tex_shadow", "tex_shadow_01"}
        inverse_alpha_shadow = texture_key == "tex_shadow_02"
        transparent = overlay_shadow or inverse_alpha_shadow or any(word in texture_key for word in (
            "shadow", "glass", "window", "alpha", "light", "hamon", "kemuri", "smoke", "water",
        ))
        material_record = {
            "name": name,
            "texture": texture,
            "transparent": transparent,
            "alphaTest": 0.0 if overlay_shadow or inverse_alpha_shadow else (0.02 if transparent else 0.04),
        }
        if overlay_shadow:
            material_record["blendMode"] = "overlay"
            material_record["opacity"] = 0.0
        if inverse_alpha_shadow:
            material_record["opacity"] = 0.5
        material_records.append(material_record)
        return index

    for path in files:
        d = path.read_bytes()
        mdl0.load(d)
        resources = parsed_files[path.name]
        for sig, model_name, model_pos in resources:
            if sig != "MDL0":
                continue
            parsed = mdl0.parse(model_pos)
            node_world = {joint["node"]: joint["world"] for joint in parsed["joints"]}
            identity = [[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0]]
            model_blocks: list[dict] = []
            model_min = [math.inf, math.inf, math.inf]
            model_max = [-math.inf, -math.inf, -math.inf]
            for mesh in parsed["meshes"]:
                if not mesh["vs"]:
                    continue
                matrix = node_world.get(mesh["node"], identity)
                positions = [transform_point(matrix, p) for p in mesh["ps"]]
                source_normals = [transform_normal(matrix, n) for n in mesh["ns"]]
                uvs = [tuple(v) for v in mesh["uvs"]]
                source_indices = [vertex.p for vertex in mesh["vs"]]
                had_source_normals = bool(source_normals)
                if had_source_normals:
                    normals = source_normals
                else:
                    normals = compute_normals(positions, source_indices)

                # MDL0 keeps positions, normals and UVs in separate arrays. The
                # packed format has one normal/UV pair per position, so remap
                # the source index soup by the complete (position, normal, UV)
                # tuple. This also preserves UV seams instead of reusing the
                # first UV encountered at a shared position.
                remap: dict[tuple[int, int, int], int] = {}
                remapped_positions: list[tuple[float, float, float]] = []
                remapped_normals: list[tuple[float, float, float]] = []
                remapped_uvs: list[tuple[float, float]] = []
                remapped_colors: list[tuple[int, int, int, int]] = []
                indices: list[int] = []
                for vertex in mesh["vs"]:
                    if vertex.p < 0 or vertex.p >= len(positions):
                        raise ValueError(f"{path.name}/{model_name}: bad position index {vertex.p}")
                    if vertex.uv < 0 or vertex.uv >= len(uvs):
                        uvs.append((0.0, 0.0))
                        vertex.uv = len(uvs) - 1
                    normal_index = vertex.n if had_source_normals else vertex.p
                    if normal_index < 0 or normal_index >= len(normals):
                        normals.append((0.0, 1.0, 0.0))
                        normal_index = len(normals) - 1
                    key = (vertex.p, normal_index, vertex.uv, vertex.c0, vertex.c1)
                    output_index = remap.get(key)
                    if output_index is None:
                        output_index = len(remapped_positions)
                        if output_index > 65535:
                            raise ValueError(f"{path.name}/{model_name}: mesh exceeds 65536 vertices")
                        remap[key] = output_index
                        remapped_positions.append(positions[vertex.p])
                        remapped_normals.append(normals[normal_index])
                        remapped_uvs.append(uvs[vertex.uv])
                        color = mesh["cs0"][vertex.c0] if 0 <= vertex.c0 < len(mesh["cs0"]) else (255, 255, 255, 255)
                        if 0 <= vertex.c1 < len(mesh["cs1"]):
                            color = tuple(color[i] * mesh["cs1"][vertex.c1][i] // 255 for i in range(4))
                        remapped_colors.append(color)
                    indices.append(output_index)

                pos_q = [max(-32768, min(32767, round(v * POS_SCALE))) for p in remapped_positions for v in p]
                nrm_q = [max(-127, min(127, round(v * 127))) for n in remapped_normals for v in n]
                uv_q = [max(-32768, min(32767, round(v * UV_SCALE))) for uv in remapped_uvs for v in uv]
                color_q = [channel for color in remapped_colors for channel in color]
                idx_q = indices
                digest = hashlib.sha1()
                for array, code in ((pos_q, "h"), (nrm_q, "b"), (uv_q, "h"), (color_q, "B"), (idx_q, "H")):
                    digest.update(struct.pack("<" + code * len(array), *array))
                key = digest.digest()
                block_id = block_hashes.get(key)
                if block_id is None:
                    block_id = len(block_records)
                    block_hashes[key] = block_id
                    block_records.append({
                        "nv": len(remapped_positions), "nt": len(indices),
                        "pos": pos_q, "nrm": nrm_q, "uv": uv_q, "color": color_q, "idx": idx_q,
                    })
                mat_index = mesh["material"]
                if mat_index < 0 or mat_index >= len(parsed["materials"]):
                    raise ValueError(f"{path.name}/{model_name}: bad material index {mat_index}")
                source_material = parsed["materials"][mat_index]
                mid = material_id(path.name, source_material["name"], source_material["tex"])
                model_blocks.append({"block": block_id, "material": mid})
                for p in positions:
                    for axis in range(3):
                        model_min[axis] = min(model_min[axis], p[axis])
                        model_max[axis] = max(model_max[axis], p[axis])
            if not model_blocks:
                continue
            file_base = path.stem
            model_id = file_base if sum(1 for s, _, _ in resources if s == "MDL0") == 1 else f"{file_base}__{model_name}"
            raw_models.append({
                "id": model_id,
                "file": path.name,
                "name": model_name or file_base,
                "blocks": model_blocks,
                "bounds": [model_min, model_max],
            })

    if missing_textures:
        print("Unresolved textures (solid fallback):", dict(missing_textures), file=sys.stderr)

    atlas, rects = pack_atlas(texture_images)
    atlas.save(OUT / "map_tex.png", optimize=True)

    # Export every texture referenced by a map material as a standalone PNG.
    # Numeric IDs prevent collisions between identically named BRRES resources.
    used_texture_ids = sorted({m["texture"] for m in material_records if m["texture"] >= 0})
    texture_labels: dict[int, set[str]] = defaultdict(set)
    for label_map in (texture_names, landscape_texture_names, user_texture_overrides):
        for label, texture_id in label_map.items():
            texture_labels[texture_id].add(label)
    png_dir = OUT / "textures_png"
    png_dir.mkdir(parents=True, exist_ok=True)
    for old_png in png_dir.glob("*.png"):
        old_png.unlink()
    for texture_id in used_texture_ids:
        labels = sorted(texture_labels.get(texture_id, {"unnamed"}), key=str.lower)
        label = re.sub(r"[^A-Za-z0-9._-]+", "_", labels[0]).strip("._") or "texture"
        texture_images[texture_id].save(png_dir / f"{texture_id:04d}_{label}.png", optimize=True)

    # Binary layout: header, then per-block quantization payloads. All multi-byte
    # values are little-endian in the browser pack.
    binary = bytearray()
    binary.extend(b"MAPG")
    binary.extend(struct.pack("<IIII", 1, len(block_records), len(raw_models), int(POS_SCALE)))
    binary.extend(struct.pack("<f", UV_SCALE))
    block_meta = []
    for block in block_records:
        offset = len(binary)
        nv, nt = block["nv"], block["nt"]
        binary.extend(struct.pack("<" + "h" * len(block["pos"]), *block["pos"]))
        binary.extend(struct.pack("<" + "b" * len(block["nrm"]), *block["nrm"]))
        binary.extend(struct.pack("<" + "h" * len(block["uv"]), *block["uv"]))
        binary.extend(bytes(block["color"]))
        binary.extend(struct.pack("<" + "H" * len(block["idx"]), *block["idx"]))
        block_meta.append({"off": offset, "nv": nv, "nt": nt})
    (OUT / "map_geo.bin").write_bytes(binary)

    texture_meta = [{"rect": rect} for rect in rects]
    meta = {
        "atlas": {"w": atlas.width, "h": atlas.height},
        "textures": texture_meta,
        "materials": material_records,
        "blocks": block_meta,
        "models": raw_models,
    }
    meta_ts = """/* Auto-generated by tools/map/bake_map_models.py from Map models.zip. */
export interface MapBlockMeta { off: number; nv: number; nt: number }
export interface MapMaterialMeta { name: string; texture: number; transparent: boolean; alphaTest: number; blendMode?: 'overlay'; opacity?: number }
export interface MapModelMeta {
  id: string;
  file: string;
  name: string;
  blocks: { block: number; material: number }[];
  bounds: [[number, number, number], [number, number, number]];
}
export interface MapMeta {
  atlas: { w: number; h: number };
  textures: { rect: [number, number, number, number] }[];
  materials: MapMaterialMeta[];
  blocks: MapBlockMeta[];
  models: MapModelMeta[];
}
"""
    meta_ts += "export const MAP: MapMeta = " + json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (OUT / "mapmeta.ts").write_text(meta_ts, encoding="utf-8")

    print(f"models={len(raw_models)} blocks={len(block_records)} materials={len(material_records)} textures={len(texture_images)}")
    print(f"vertices={sum(b['nv'] for b in block_records)} indices={sum(b['nt'] for b in block_records)}")
    print(f"atlas={atlas.width}x{atlas.height} geo={len(binary)} png={(OUT / 'map_tex.png').stat().st_size}")
    if texture_conflicts:
        print("texture name conflicts (local file copy wins):", dict(texture_conflicts), file=sys.stderr)


if __name__ == "__main__":
    main()
