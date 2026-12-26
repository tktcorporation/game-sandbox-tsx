"""Open a generated .blend, verify the guides, export its renderable scene again."""
from pathlib import Path
import json
import bpy

scene = bpy.context.scene
base = Path(bpy.data.filepath).parent
level = json.loads((base / "level.json").read_text())
tracks = json.loads((Path(__file__).resolve().parents[1] / "data/patrols.json").read_text())
assert scene.unit_settings.system == 'METRIC' and scene.unit_settings.scale_length == 1
assert {ob.name for ob in scene.objects if ob.type == "CAMERA"} == {
    "01 Street", "02 Mezzanine", "03 Bay", "04 Plan"}
assert scene.camera.name == "01 Street" and scene.objects["04 Plan"].data.type == 'ORTHO'
meshes = [ob for ob in scene.objects if ob.type == 'MESH']
assert meshes and all("Col" in ob.data.color_attributes and ob.get("surface") for ob in meshes)
assert all(ob["daylight"] == meshes[0]["daylight"] for ob in meshes)
def references(tag):
    return [ob for ob in scene.objects if ob.get("reference") == tag]

assert all(ob.hide_render for ob in scene.objects if "reference" in ob)
assert {o["id"] for o in references("case")} == {c[0] for c in level["cases"]}
assert {o["id"] for o in references("exit")} == {c[0] for c in level["exits"]}
assert len(references("goals")) == len(tracks)
assert len(references("target")) == sum(len(route)-1 for route in tracks)
for group in ("colliders", "sight"):
    assert len(references(group)) == len(level[group])
    for ob in references(group):
        expected = level[group][ob["index"]]
        for j in range(3):
            assert abs(ob.location[j]-ob.scale[j]-expected[j*2]) < .0001
            assert abs(ob.location[j]+ob.scale[j]-expected[j*2+1]) < .0001

result = bpy.ops.export_scene.gltf(filepath=str(base / "reopened.glb"),
    export_format="GLB", export_yup=True, export_extras=True, use_renderable=True,
    export_cameras=False, export_lights=False, export_animations=False, export_all_vertex_colors=True)
assert "FINISHED" in result
print("PASS", base.name, len(meshes), "meshes,", len(level["colliders"]), "body volumes,",
      len(tracks), "patrols,", len(level["cases"]), "cases, 4 cameras")
