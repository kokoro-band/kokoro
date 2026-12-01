"""Render the small Kokoro campfire in Blender, then downsample with ImageMagick."""

from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

import bpy


def render(output_directory):
    destination = Path(output_directory)
    destination.mkdir(parents=True, exist_ok=True)
    magick = shutil.which("magick")
    if magick is None:
        raise RuntimeError("ImageMagick is required to downsample the icon.")

    scene = bpy.data.scenes.new("Kokoro small campfire")
    assets = []

    def keep(collection, data):
        assets.append((collection, data))
        return data

    def place(name, data):
        obj = keep(bpy.data.objects, bpy.data.objects.new(name, data))
        scene.collection.objects.link(obj)
        return obj

    def patch(name, color, depth, start, curves):
        material = keep(bpy.data.materials, bpy.data.materials.new(name))
        material.use_nodes = True
        nodes = material.node_tree.nodes
        emission = nodes.new("ShaderNodeEmission")
        srgb = [int(color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        linear = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in srgb]
        emission.inputs["Color"].default_value = (*linear, 1)
        material.node_tree.links.new(emission.outputs[0], nodes.get("Material Output").inputs["Surface"])

        curve = keep(bpy.data.curves, bpy.data.curves.new(name, "CURVE"))
        curve.dimensions = "2D"
        curve.fill_mode = "BOTH"
        curve.resolution_u = 16
        curve.materials.append(material)
        spline = curve.splines.new("BEZIER")
        spline.bezier_points.add(len(curves) - 1)
        spline.use_cyclic_u = True

        def board(point):
            return (point[0] - 50, 50 - point[1], 0)

        vertices = [start] + [end for _, _, end in curves[:-1]]
        for i, pt in enumerate(spline.bezier_points):
            pt.co = board(vertices[i])
            pt.handle_left_type = pt.handle_right_type = "FREE"
            pt.handle_left = board(curves[i - 1][1])
            pt.handle_right = board(curves[i][0])
        place(name, curve).location.z = depth

    try:
        patch("Forest green", "203d35", 0, (24, 1), [
            ((37, 1), (63, 1), (76, 1)), ((91, 1), (99, 9), (99, 24)),
            ((99, 37), (99, 63), (99, 76)), ((99, 91), (91, 99), (76, 99)),
            ((63, 99), (37, 99), (24, 99)), ((9, 99), (1, 91), (1, 76)),
            ((1, 63), (1, 37), (1, 24)), ((1, 9), (9, 1), (24, 1)),
        ])
        patch("Amber flame", "ff873c", 1, (51, 10), [
            ((57, 21), (66, 29), (59, 43)),
            ((66, 42), (69, 35), (69, 31)),
            ((81, 42), (79, 57), (71, 65)),
            ((65, 72), (57, 74), (49, 74)),
            ((34, 73), (22, 64), (22, 52)),
            ((22, 43), (27, 36), (33, 31)),
            ((32, 40), (34, 44), (38, 45)),
            ((38, 30), (51, 25), (51, 10)),
        ])
        patch("Golden core", "ffdf83", 2, (48, 43), [
            ((48, 49), (54, 50), (55, 56)),
            ((58, 55), (60, 51), (60, 49)),
            ((67, 61), (60, 70), (51, 71)),
            ((44, 71), (39, 67), (39, 61)),
            ((38, 54), (47, 48), (48, 43)),
        ])
        patch("Far log", "d99459", 3, (28, 79), [
            ((40, 75), (59, 69), (71, 66)),
            ((75, 65), (78, 67), (78, 70)),
            ((79, 73), (77, 75), (74, 76)),
            ((61, 80), (44, 85), (31, 89)),
            ((24, 91), (21, 82), (28, 79)),
        ])
        patch("Near log", "ffbc74", 4, (27, 66), [
            ((41, 70), (59, 76), (73, 80)),
            ((79, 82), (75, 91), (69, 89)),
            ((55, 85), (39, 80), (25, 76)),
            ((18, 74), (21, 64), (27, 66)),
        ])

        camera = keep(bpy.data.cameras, bpy.data.cameras.new("Campfire orthographic"))
        camera.type = "ORTHO"
        camera.ortho_scale = 100
        scene.camera = place("Icon camera", camera)
        scene.camera.location.z = 80
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 8
        scene.render.film_transparent = True
        scene.render.resolution_x = scene.render.resolution_y = 432
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"
        scene.view_settings.view_transform = "Standard"
        with TemporaryDirectory() as temp:
            scene.render.filepath = str(Path(temp) / "campfire.png")
            bpy.ops.render.render(scene=scene.name, write_still=True)
            for size in (16, 32, 36, 72, 108):
                subprocess.run([
                    magick, scene.render.filepath, "-filter", "Lanczos", "-resize", f"{size}x{size}",
                    "+dither", "-colors", "96", "-strip", "-define", "png:compression-level=9", str(destination / f"campfire-{size}.png"),
                ], check=True)
    finally:
        bpy.data.scenes.remove(scene)
        for collection, data in reversed(assets):
            collection.remove(data)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_directory", help="Directory for the five optimized PNGs")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    render(args.output_directory)
