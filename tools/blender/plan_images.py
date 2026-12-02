"""Render orthographic plan images from the published GLBs in an isolated Blender scene."""

import argparse
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def area(scene, position, power, size):
    light = bpy.data.lights.new("Plan softbox", "AREA")
    light.energy = power
    light.shape = "DISK"
    light.size = size
    obj = bpy.data.objects.new("Plan softbox", light)
    scene.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (-Vector(position)).to_track_quat("-Z", "Y").to_euler()


def outline_silhouette(scene):
    # A fine inside edge keeps pale furniture readable on timber and stone at plan scale.
    scene.use_nodes = True
    tree = scene.node_tree
    render = tree.nodes.get("Render Layers")
    shrink = tree.nodes.new("CompositorNodeDilateErode")
    shrink.mode = "DISTANCE"
    shrink.distance = -3
    tree.links.new(render.outputs["Alpha"], shrink.inputs[0])
    rim = tree.nodes.new("CompositorNodeMath")
    rim.operation = "SUBTRACT"
    tree.links.new(render.outputs["Alpha"], rim.inputs[0])
    tree.links.new(shrink.outputs[0], rim.inputs[1])
    ink = tree.nodes.new("CompositorNodeMixRGB")
    ink.blend_type = "MULTIPLY"
    ink.inputs[2].default_value = (0.34, 0.30, 0.27, 1)
    tree.links.new(rim.outputs[0], ink.inputs[0])
    tree.links.new(render.outputs["Image"], ink.inputs[1])
    tree.links.new(ink.outputs[0], tree.nodes.get("Composite").inputs[0])


def render_plan(model_dir, item):
    previous = bpy.context.window.scene
    libraries = (
        bpy.data.objects,
        bpy.data.meshes,
        bpy.data.collections,
        bpy.data.materials,
        bpy.data.images,
        bpy.data.worlds,
        bpy.data.cameras,
        bpy.data.lights,
        bpy.data.node_groups,
    )
    existing = {block.as_pointer() for library in libraries for block in library}
    scene = bpy.data.scenes.new("Kokoro plan photography")
    bpy.context.window.scene = scene
    try:
        bpy.ops.import_scene.gltf(filepath=str(model_dir / (item["id"] + ".glb")))
        points = [
            obj.matrix_world @ vertex.co
            for obj in scene.objects
            if obj.type == "MESH"
            for vertex in obj.data.vertices
        ]
        low = Vector(tuple(min(point[i] for point in points) for i in range(3)))
        high = Vector(tuple(max(point[i] for point in points) for i in range(3)))
        size = high - low
        extent = max(size.x, size.y, size.z)
        world = bpy.data.worlds.new("Plan ambient")
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
        world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.65
        scene.world = world
        camera = bpy.data.objects.new("Plan top", bpy.data.cameras.new("Plan top"))
        scene.collection.objects.link(camera)
        camera.location = (
            (low.x + high.x) / 2,
            (low.y + high.y) / 2,
            high.z + extent * 2,
        )
        camera.rotation_euler = (0, 0, 0)
        camera.data.type = "ORTHO"
        camera.data.sensor_fit = "HORIZONTAL"
        camera.data.ortho_scale = size.x * 1.003
        scene.camera = camera
        area(
            scene,
            (-extent * 1.7, extent * 2, extent * 3.4),
            380 * extent**2,
            extent * 2.7,
        )
        area(scene, (extent * 2, -extent, extent * 2.8), 140 * extent**2, extent * 2)
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 12
        scene.cycles.use_denoising = True
        scene.view_settings.view_transform = "AgX"
        scene.render.film_transparent = True
        scene.render.resolution_percentage = 100
        px_per_meter = 384 / max(item["width"], item["depth"])
        scene.render.resolution_x = round(item["width"] * px_per_meter)
        scene.render.resolution_y = round(item["depth"] * px_per_meter)
        outline_silhouette(scene)
        scene.render.image_settings.file_format = "WEBP"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.quality = 90
        scene.render.filepath = str(model_dir / "plan" / (item["id"] + ".webp"))
        bpy.ops.render.render(write_still=True)
    finally:
        bpy.context.window.scene = previous
        bpy.data.scenes.remove(scene)
        temporary = [
            block
            for library in libraries
            for block in library
            if block.as_pointer() not in existing
        ]
        bpy.data.batch_remove(ids=temporary)


def generate(model_dir, items):
    model_dir = Path(model_dir).resolve()
    (model_dir / "plan").mkdir(parents=True, exist_ok=True)
    for item in items:
        render_plan(model_dir, item)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("catalog", type=Path)
    parser.add_argument("models", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    generate(args.models, json.loads(args.catalog.read_text())["items"])
