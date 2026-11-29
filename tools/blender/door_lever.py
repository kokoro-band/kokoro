"""Build Kokoro's satin door lever in Blender and export its indexed mesh in meters.

blender -b --factory-startup -P tools/blender/door_lever.py -- frontend/src/features/studio/door-lever.ply
"""

import math
from pathlib import Path
import sys

import bmesh
import bpy


def generate(output):
    bm = bmesh.new()
    mesh = bpy.data.meshes.new("Kokoro door lever")
    try:
        def vertex(x, y, z):
            # Work in web coordinates, then build in Blender's Z-up space.
            return bm.verts.new((x, -z, y))

        def solid(rings):
            bm.faces.new(tuple(reversed(rings[0])))
            for previous, current in zip(rings, rings[1:]):
                for i in range(len(current)):
                    j = (i + 1) % len(current)
                    bm.faces.new((previous[i], previous[j], current[j], current[i]))
            bm.faces.new(rings[-1])

        # The mounting plate sits flush against the door. Beveled edges catch side light.
        angles = [i * math.tau / 20 for i in range(20)]
        solid([[vertex(radius * math.cos(a), radius * math.sin(a), depth) for a in angles]
               for radius, depth in [(0.0235, 0), (0.026, 0.002), (0.026, 0.005), (0.024, 0.007)]])

        # Sweep the grip's oval cross-section along its curved return to the spindle.
        path = [(0, 0.006, 0.010), (0, 0.033, 0.010), (-0.002, 0.040, 0.010),
                (-0.006, 0.046, 0.0105), (-0.013, 0.049, 0.0105),
                (-0.024, 0.050, 0.011), (-0.090, 0.050, 0.0095),
                (-0.102, 0.049, 0.009), (-0.108, 0.048, 0.006), (-0.110, 0.048, 0.003)]
        rings = []
        for i, (x, z, radius) in enumerate(path):
            before, after = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
            dx, dz = after[0] - before[0], after[1] - before[1]
            length = math.hypot(dx, dz)
            rings.append([vertex(x + dz / length * radius * math.cos(a),
                                 0.80 * radius * math.sin(a),
                                 z - dx / length * radius * math.cos(a)) for a in angles])
        solid(rings)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        mesh.calc_loop_triangles()
        lines = [
            "ply", "format ascii 1.0", "comment Kokoro door lever in meters (Y up)",
            f"element vertex {len(mesh.vertices)}", "property float x", "property float y", "property float z",
            f"element face {len(mesh.loop_triangles)}", "property list uchar ushort vertex_indices", "end_header",
        ]
        for vert in mesh.vertices:
            x, y, z = vert.co
            lines.append(f"{x:.5f} {z:.5f} {-y:.5f}")
        for triangle in mesh.loop_triangles:
            a, b, c = triangle.vertices
            lines.append(f"3 {a} {b} {c}")
        Path(output).write_text("\n".join(lines) + "\n", encoding="ascii")
        print(f"Kokoro door lever: {len(mesh.vertices)} vertices, {len(mesh.loop_triangles)} triangles")
    finally:
        bm.free()
        bpy.data.meshes.remove(mesh)


if __name__ == "__main__":
    generate(sys.argv[sys.argv.index("--") + 1])
