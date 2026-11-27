# Exports the remodeled teeth from the Blender file into the files the 3D
# chart reads. See README.md in this folder for why and how.
#
# Usage (Blender runs it, not plain Python):
#   blender -b full_mouth_chart_matched.blend --python scripts/remodeled-teeth/export-teeth.py -- <output folder>
#
# Writes into <output folder>:
#   teeth/<FMA>.stl            the tooth the viewer draws
#   glb/tooth_<FDI>_<FMA>.glb  the tooth plus one hidden mesh per mark
#   fallback.json              per tooth: triangle count and the triangles
#                              each mark covers (update-presets.mjs puts
#                              these into presets.json)
import bpy, json, os, struct, sys
from mathutils.bvhtree import BVHTree

# FDI tooth number -> file name, the same as TOOTH_FILES in ToothModelViewer.js.
TOOTH_FILES = {
    11: "FMA55681", 12: "FMA55680", 13: "FMA55798", 14: "FMA55689", 15: "FMA55688", 16: "FMA55698", 17: "FMA55697",
    21: "FMA55682", 22: "FMA55683", 23: "FMA55799", 24: "FMA55690", 25: "FMA55691", 26: "FMA55699", 27: "FMA55700",
    31: "FMA57143", 32: "FMA57141", 33: "FMA55687", 34: "FMA55693", 35: "FMA55692", 36: "FMA55704", 37: "FMA55703",
    41: "FMA57142", 42: "FMA57140", 43: "FMA55686", 44: "FMA55694", 45: "FMA55695", 46: "FMA55705", 47: "FMA55706",
}

# The marks sit 0.035 mm above the tooth. A point of the tooth counts as
# under a mark if the mark is within this distance (mm).
UNDER_MARK_DISTANCE = 0.07


def output_folder_from_arguments():
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not arguments:
        raise SystemExit("Give the output folder after --")
    folder = arguments[0]
    os.makedirs(os.path.join(folder, "teeth"), exist_ok=True)
    os.makedirs(os.path.join(folder, "glb"), exist_ok=True)
    return folder


def make_every_object_selectable():
    # The marks are hidden in the file, and hidden objects can't be selected
    # for export. The file is never saved, so this doesn't change it.
    for blender_object in bpy.data.objects:
        blender_object.hide_set(False)
        blender_object.hide_viewport = False
        blender_object.hide_select = False


def select_only(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for blender_object in objects:
        blender_object.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def export_tooth_stl(tooth, stl_path):
    select_only([tooth])
    # Forward Y and up Z keep Blender's coordinates, which are the
    # BodyParts3D body coordinates (mm) the viewer expects.
    bpy.ops.wm.stl_export(filepath=stl_path, export_selected_objects=True, ascii_format=False, apply_modifiers=True,
                          global_scale=1.0, use_scene_unit=False, forward_axis="Y", up_axis="Z")


def export_tooth_glb(tooth, marks, glb_path):
    select_only([tooth] + marks)
    # export_yup=False keeps the STL's Z-up coordinates, so the marks land on
    # the STL tooth. export_extras turns each mark's "preset" property into
    # userData.preset, which presetOverlays.js looks for. No Draco: the
    # viewer's loader has no Draco decoder.
    bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", use_selection=True,
                              export_yup=False, export_extras=True, export_apply=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_animations=False,
                              export_draco_mesh_compression_enable=False)


def read_stl_triangles(stl_path):
    data = open(stl_path, "rb").read()
    triangle_count = struct.unpack_from("<I", data, 80)[0]
    triangles = []
    for index in range(triangle_count):
        values = struct.unpack_from("<12f", data, 84 + 50 * index)
        triangles.append((values[3:6], values[6:9], values[9:12]))
    return triangles


def triangles_under_mark(triangles, mark):
    # Read from the exported STL, so the numbers follow the triangle order
    # the viewer loads. A triangle counts when at least 3 of 4 points spread
    # over it are under the mark, which is roughly "most of its area".
    world = mark.matrix_world
    mark_surface = BVHTree.FromPolygons([world @ vertex.co for vertex in mark.data.vertices],
                                        [polygon.vertices[:] for polygon in mark.data.polygons])
    covered = []
    for index, (a, b, c) in enumerate(triangles):
        centre = [(a[axis] + b[axis] + c[axis]) / 3 for axis in range(3)]
        samples = [centre] + [[(2 * centre[axis] + corner[axis]) / 3 for axis in range(3)] for corner in (a, b, c)]
        under = sum(1 for point in samples if mark_surface.find_nearest(point, UNDER_MARK_DISTANCE)[0] is not None)
        if under >= 3:
            covered.append(index)
    return covered


def as_ranges(indices):
    # [5, 6, 7, 12] -> [[5, 3], [12, 1]], the [firstTriangle, count] form of presets.json.
    ranges = []
    for index in indices:
        if ranges and ranges[-1][0] + ranges[-1][1] == index:
            ranges[-1][1] += 1
        else:
            ranges.append([index, 1])
    return ranges


def main():
    folder = output_folder_from_arguments()
    make_every_object_selectable()
    fallback = {}
    for tooth_number, file_name in TOOTH_FILES.items():
        tooth = bpy.data.objects[f"Tooth {tooth_number}"]
        marks = list(tooth.children)
        stl_path = os.path.join(folder, "teeth", f"{file_name}.stl")
        export_tooth_stl(tooth, stl_path)
        export_tooth_glb(tooth, marks, os.path.join(folder, "glb", f"tooth_{tooth_number}_{file_name}.glb"))
        triangles = read_stl_triangles(stl_path)
        presets = {mark["preset"]: as_ranges(triangles_under_mark(triangles, mark)) for mark in marks}
        fallback[str(tooth_number)] = {"fma": file_name, "triangle_count": len(triangles), "presets": presets}
        print("exported tooth", tooth_number, "-", len(triangles), "triangles,", len(marks), "marks")
    with open(os.path.join(folder, "fallback.json"), "w") as file:
        json.dump(fallback, file)


main()
