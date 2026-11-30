"""Seamless fabric and wood detail shared by Kokoro's original furniture and WebXR."""

from pathlib import Path
import json
import struct
import zlib

import bpy
import numpy as np


# These names come from the original material recipes. A grey or brown paint is
# not sufficient evidence that a part is cloth or solid wood.
LINEN = {
    "Rug field",
    "Terracotta weft",
    "Bound oat stripe",
    "Woven fringe",
    "Braided sage field",
    "Cream braided binding",
    "Dark braided detail",
    "Inner cream stitch",
    "Oat linen",
    "Oat seam",
    "Clay cotton throw",
    "Unbleached cotton border",
    "Moss wool",
    "Deep moss weave",
    "Oat boucle pillow",
    "Washed linen",
    "Ecru cotton",
    "Sage folded throw",
    "Ochre throw",
    "Brick bouclé",
    "Forest upholstery",
    "Sand woven fabric",
    "Linen shade",
    "Inset woven flax",
    "Sage terry",
    "Undyed terry",
    "Clothbound book",
}
WOOD = {
    "Natural oak",
    "Smoked ash",
    "Warm oak",
    "Oak frame",
    "Ash frame",
    "Waxed walnut",
    "Waxed oak",
    "Honey oak frame",
    "Dark ash legs",
    "Beech",
    "Beech chopping block",
    "Oiled timber",
    "Edge grain",
    "Linen cabinet ash",
    "Oiled walnut rails",
    "Oak top",
    "End grain",
    "Oiled oak shelving",
    "Turned oak",
    "Pale ash",
}
# Physical patch size along and across each board or cut of cloth, in metres.
TILE = {"linen": (0.112, 0.112), "wood": (0.72, 0.26)}
NORMAL_STRENGTH = {"linen": 0.42, "wood": 0.13}


def kind(name):
    label = name.split(".")[0]
    return "linen" if label in LINEN else "wood" if label in WOOD else None


def png(path, values):
    """Write unsigned grey or RGB samples without a display colour transform."""
    pixels = np.uint8(np.clip(values, 0, 1) * 255 + 0.5)
    height, width = pixels.shape[:2]
    depth = 0 if pixels.ndim == 2 else 2

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data))
        )

    # Sub-filter improves compression on smooth grain and normal slopes.
    packed = pixels.reshape(height, width, -1)
    delta = packed.copy()
    delta[:, 1:] -= packed[:, :-1]
    content = b"".join(b"\x01" + row.tobytes() for row in delta)
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, depth, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(content, 9))
        + chunk(b"IEND", b"")
    )


def write_maps(directory):
    directory.mkdir(parents=True, exist_ok=True)
    v, u = np.mgrid[:128, :128]
    x, y = (u + 0.5) / 128 * 2 * np.pi, (v + 0.5) / 128 * 2 * np.pi
    # Over/under alternation gives alternate yarn crowns the light. Integer
    # frequencies and periodic derivatives keep both axes seamless.
    warp = np.cos(16 * x + 0.28 * np.sin(2 * y))
    weft = np.cos(16 * y + 0.24 * np.sin(3 * x))
    over = (1 + np.cos(8 * x) * np.cos(8 * y)) / 2
    linen = (
        0.48 * over * warp
        + 0.48 * (1 - over) * weft
        + 0.20 * warp * weft
        + 0.065 * np.sin(3 * x + y)
        + 0.04 * np.cos(5 * y - 2 * x)
    )
    # Latewood makes narrow dark growth lines; their spacing and sweep change
    # gradually along a board rather than repeating parallel dark stripes.
    drift = (
        3.1 * np.sin(x + 0.52 * np.sin(y))
        + 1.15 * np.sin(2 * x + y)
        + 0.46 * np.sin(3 * x - 2 * y)
    )
    growth = 6 * y + drift + 0.82 * np.sin(2 * y + 0.7 * np.sin(x))
    latewood = ((1 + np.cos(growth)) * 0.5) ** 4
    pores = np.sin(31 * y + 2 * drift + 0.7 * np.sin(3 * x + y))
    wood = (
        0.20
        - 0.66 * latewood
        + 0.12 * np.sin(2 * y - x)
        + 0.12 * pores
        + 0.09 * np.cos(13 * y + drift)
    )
    for name, relief, contrast in [("linen", linen, 0.18), ("wood", wood, 0.11)]:
        tone = np.clip(0.946 + contrast * relief, 0.78, 1)
        dx = np.roll(relief, -1, axis=1) - np.roll(relief, 1, axis=1)
        dy = np.roll(relief, -1, axis=0) - np.roll(relief, 1, axis=0)
        n = np.stack((-dx, dy, np.ones_like(dx)), axis=-1)
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        png(directory / (name + "-tone.png"), tone)
        png(directory / (name + "-normal.png"), n * 0.5 + 0.5)


def unwrap(objects):
    """Planar metre-scale UVs per local face; grain follows each part's length."""
    present = False
    for obj in objects:
        data = obj.data
        materials = [kind(m.name) if m else None for m in data.materials]
        if not any(materials):
            continue
        present = True
        uv = data.uv_layers.active or data.uv_layers.new(name="Surface metres")
        # Local geometry retains each rail/leg/cushion's construction axes.
        vertices = [v.co for v in data.vertices]
        bounds = [
            max(v[i] for v in vertices) - min(v[i] for v in vertices) for i in range(3)
        ]
        for face in data.polygons:
            material = materials[face.material_index]
            if not material:
                continue
            normal_axis = max(range(3), key=lambda a: abs(face.normal[a]))
            a, b = [axis for axis in range(3) if axis != normal_axis]
            if material == "wood" and bounds[b] > bounds[a]:
                a, b = b, a
            width, height = TILE[material]
            for loop in face.loop_indices:
                co = vertices[data.loops[loop].vertex_index]
                uv.data[loop].uv = (co[a] / width, co[b] / height)
    return present


def publish(path, obj, images):
    """Reference the shared maps in the GLB; Blender previews use the same UVs."""
    payload = path.read_bytes()
    length = struct.unpack_from("<I", payload, 12)[0]
    doc = json.loads(payload[20 : 20 + length])
    binary = payload[20 + length :]
    maps = {}
    images_json = doc.setdefault("images", [])
    textures = doc.setdefault("textures", [])
    samplers = doc.setdefault("samplers", [])
    sampler = len(samplers)
    samplers.append(
        {"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}
    )
    for material in doc["materials"]:
        family = kind(material["name"])
        if not family:
            continue
        for channel in ("tone", "normal"):
            key = family + "-" + channel
            if key not in maps:
                maps[key] = len(textures)
                source = len(images_json)
                images_json.append({"uri": "surfaces/" + key + ".png"})
                textures.append({"source": source, "sampler": sampler, "name": key})
        material["pbrMetallicRoughness"]["baseColorTexture"] = {
            "index": maps[family + "-tone"]
        }
        material["normalTexture"] = {
            "index": maps[family + "-normal"],
            "scale": NORMAL_STRENGTH[family],
        }
    encoded = json.dumps(doc, separators=(",", ":")).encode()
    encoded += b" " * (-len(encoded) % 4)
    path.write_bytes(
        struct.pack("<4sII", b"glTF", 2, 20 + len(encoded) + len(binary))
        + struct.pack("<I4s", len(encoded), b"JSON")
        + encoded
        + binary
    )
    for material in obj.data.materials:
        family = kind(material.name)
        if not family:
            continue
        nodes, links = material.node_tree.nodes, material.node_tree.links
        bsdf = nodes.get("Principled BSDF")

        def image(channel):
            file = path.parent / "surfaces" / (family + "-" + channel + ".png")
            node = nodes.new("ShaderNodeTexImage")
            if file not in images:
                images[file] = bpy.data.images.load(str(file), check_existing=False)
                if channel == "normal":
                    images[file].colorspace_settings.name = "Non-Color"
            node.image = images[file]
            return node.outputs["Color"]

        mix = nodes.new("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1
        mix.inputs[1].default_value = bsdf.inputs["Base Color"].default_value
        links.new(image("tone"), mix.inputs[2])
        links.new(mix.outputs[0], bsdf.inputs["Base Color"])
        normal = nodes.new("ShaderNodeNormalMap")
        normal.inputs["Strength"].default_value = NORMAL_STRENGTH[family]
        links.new(image("normal"), normal.inputs["Color"])
        links.new(normal.outputs[0], bsdf.inputs["Normal"])
