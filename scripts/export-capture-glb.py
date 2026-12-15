"""Run in Blender with a saved, aligned scene and separately authored mesh collections."""
import sys
from pathlib import Path
import bpy

if "--" not in sys.argv or len(sys.argv[sys.argv.index("--") + 1:]) != 1:
    raise SystemExit("Usage: blender asset.blend -b -P scripts/export-capture-glb.py -- OUTPUT_DIR")
output = Path(sys.argv[-1]).resolve()
output.mkdir(parents=True, exist_ok=True)

for name in ("VISUAL", "COLLISION"):
    collection = bpy.data.collections.get(name)
    meshes = [obj for obj in collection.all_objects if obj.type == "MESH"] if collection else []
    if not meshes:
        raise ValueError(f"Populate the {name} collection with scene meshes")
    if name == "COLLISION" and set(meshes).intersection(bpy.data.collections["VISUAL"].all_objects):
        raise ValueError("Collision requires separate simplified meshes")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        if obj.name not in bpy.context.view_layer.objects:
            raise ValueError(f"{obj.name} is excluded from the active view layer")
        obj.hide_set(False)
        obj.select_set(True)
    if name == "COLLISION":
        bpy.ops.export_scene.gltf(filepath=str(output / "collision.glb"), export_format="GLB",
                                  use_selection=True, export_yup=True, export_materials="NONE")
    else:
        bpy.ops.export_scene.gltf(filepath=str(output / "visual.glb"), export_format="GLB",
                                  use_selection=True, export_yup=True)
