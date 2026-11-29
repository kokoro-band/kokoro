"""Build seamless grayscale floor maps for the catalog's sRGB finish colors.

Blender 4.5 LTS:
  blender -b --factory-startup -P tools/blender/floor_materials.py -- frontend/public/models/finishes
Floor wood covers 2.4 x 1.2 meters. Stone covers 1.2 x 1.2 meters.
The vertical oak door veneer covers 0.9 x 2.1 meters.
"""

from pathlib import Path
import sys

import bpy
import numpy as np


def smooth_noise(x, y, columns, rows, rng):
    """Periodic value noise. Opposite sides share their lattice values."""
    values = rng.uniform(-1, 1, (rows, columns))
    x, y = x * columns, y * rows
    left, top = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - left, y - top
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a = values[top % rows, left % columns] * (1 - u) + values[top % rows, (left + 1) % columns] * u
    b = values[(top + 1) % rows, left % columns] * (1 - u) + values[(top + 1) % rows, (left + 1) % columns] * u
    return a * (1 - v) + b * v


def wood(x, y, rng, walnut):
    # 150 mm oak boards and 200 mm walnut boards with staggered end joints.
    rows = 6 if walnut else 8
    lane = np.floor(y * rows).astype(int)
    offsets = rng.permutation(rows) / rows
    ends = (2 * x + offsets[lane]) % 2
    plank = np.floor(ends).astype(int)
    shade = rng.uniform(-0.07, 0.05, (rows, 2))[lane, plank]
    bend = smooth_noise(x, y, 2, rows, rng) * (0.026 if walnut else 0.011)
    ribbons = smooth_noise(x, y + bend, 3, rows * 5, rng)
    pores = smooth_noise(x, y + bend, 14, rows * 23, rng)
    streaks = np.sin(2 * np.pi * (y + bend) * (74 if walnut else 126))
    long_edge = np.minimum(y * rows % 1, 1 - y * rows % 1) * 1.2 / rows
    end_edge = np.minimum(ends % 1, 1 - ends % 1) * 1.2
    edge = np.minimum(long_edge, end_edge)
    bevel = np.clip(1 - edge / 0.005, 0, 1)
    return 0.92 + shade + (0.067 if walnut else 0.047) * ribbons + 0.035 * pores + 0.017 * streaks - 0.28 * bevel


def stone(x, y, rng):
    # Four honed limestone tiles, each 600 mm square.
    tx, ty = x * 2, y * 2
    shade = np.array([[0.018, -0.023], [-0.008, 0.01]])[ty.astype(int), tx.astype(int)]
    clouds = 0.027 * smooth_noise(x, y, 5, 5, rng) + 0.018 * smooth_noise(x, y, 17, 17, rng)
    grain = 0.012 * smooth_noise(x, y, 115, 115, rng)
    edge = np.minimum.reduce([tx % 1, 1 - tx % 1, ty % 1, 1 - ty % 1]) * 0.6
    grout = np.clip(1 - (edge - 0.002) / 0.004, 0, 1)
    return 0.95 + shade + clouds + grain - 0.39 * grout


def veneer(x, y, rng):
    # The door uses a continuous vertical sheet with fine pores and no plank joints.
    drift = 0.024 * smooth_noise(x, y, 3, 2, rng)
    grain = smooth_noise(x + drift, y, 42, 4, rng)
    pores = smooth_noise(x + drift, y, 160, 22, rng)
    rings = np.cos(2 * np.pi * (x + drift) * 23)
    return 0.925 + 0.057 * grain + 0.025 * pores + 0.018 * rings


def generate(output):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    scene = bpy.data.scenes.new("Kokoro floor maps")
    try:
        scene.view_settings.view_transform = "Standard"
        scene.render.image_settings.file_format = "WEBP"
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.quality = 91
        for seed, finish in enumerate(("oak", "walnut", "stone", "door-oak"), start=430):
            width, height = (768, 768) if finish == "stone" else (1024, 512)
            if finish == "door-oak":
                width, height = 384, 768
            y, x = np.mgrid[:height, :width]
            x, y = (x + 0.5) / width, (y + 0.5) / height
            rng = np.random.default_rng(seed)
            if finish == "door-oak":
                tone = veneer(x, y, rng)
            elif finish == "stone":
                tone = stone(x, y, rng)
            else:
                tone = wood(x, y, rng, finish == "walnut")
            srgb = np.clip(tone, 0, 1)
            rgba = np.ones((height, width, 4), dtype=np.float32)
            rgba[:, :, :3] = ((srgb[:, :, None] + 0.055) / 1.055) ** 2.4
            image = bpy.data.images.new(finish, width, height, float_buffer=True)
            try:
                image.colorspace_settings.name = "Linear Rec.709"
                image.pixels.foreach_set(rgba.ravel())
                name = "oak-door.webp" if finish == "door-oak" else f"{finish}-floor.webp"
                image.save_render(str(output / name), scene=scene)
            finally:
                bpy.data.images.remove(image)
    finally:
        bpy.data.scenes.remove(scene)


if __name__ == "__main__":
    generate(sys.argv[sys.argv.index("--") + 1])
