"""python3 roundtrip.py /path/to/game-sandbox-tsx [models directory]
Work in an isolated temporary directory. Original files are untouched.
"""
from pathlib import Path
import json, subprocess, sys, tempfile

repo = Path(sys.argv[1]).resolve()
lab = Path(__file__).resolve().parent
models = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else lab/'models'
out = []
with tempfile.TemporaryDirectory() as tmp:
    dst = Path(tmp)
    src = models/'B.blend'
    for name, delta in [('moved', -1), ('restored', 1)]:
        output = dst/(name+'.blend')
        change = "import bpy; bpy.data.objects['PIER_move'].location.x += (%s); bpy.ops.wm.save_as_mainfile(filepath=%r)" % (delta,str(output))
        subprocess.run(['blender','--background','--disable-autoexec',str(src),'--python-exit-code','1','--python-expr',change],check=True,stdout=sys.stderr)
        subprocess.run(['blender','--background','--disable-autoexec',str(output),'--python-exit-code','1','--python',str(lab/'export.py'),'--',str(dst/name)],check=True,stdout=sys.stderr)
        src = output
    if json.loads((models/'B.json').read_text()) != json.loads((dst/'restored.json').read_text()):
        raise RuntimeError('Unrestored coordinates')
    subprocess.run(['node',str(lab/'roundtrip.mjs'),str(repo),str(models/'B'),str(dst/'moved'),str(dst/'restored')],check=True)
