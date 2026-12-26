"""Package the committed Shio slice and its prompt sources, without the rest of the monorepo."""
import argparse
import hashlib
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import zipfile

project = Path(__file__).resolve().parent
root = project.parent
docs = Path("docs/prompts/extraction-fps")
# These seven files are linked directly from the study notes.
inputs = ["shio", str(docs), "dusk/README.md", "dusk/STATION.md", "dusk/STRONGHOLDS.md",
          "dusk/evidence/station/1-market.jpg", "dusk/evidence/strongholds/3-gallery.jpg",
          "docs/ringfall/field-design.md", "docs/ringfall/glossary.md"]


def git(*args):
    return subprocess.check_output(["git", *args], cwd=root).decode().strip()


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("destination", type=Path, help="New directory. Never overwrites an existing one.")
    out = cli.parse_args().destination.resolve()
    if git("rev-parse", "--show-toplevel") != str(root):
        raise SystemExit("Run in the original Git checkout.")
    if git("status", "--porcelain", "--", *inputs):
        raise SystemExit("Commit the selected changes before exporting.")
    head = git("rev-parse", "HEAD")
    files = git("ls-files", "-z", "--", *inputs).rstrip("\x00").split("\x00")
    history = git("log", "--reverse", "--format=%h  %s", "--", "shio", str(docs))
    out.mkdir(parents=True, exist_ok=False)
    reader = root / docs / "reader" / "build.py"
    subprocess.run([sys.executable, str(reader), str(out)], cwd=project, check=True)
    subprocess.run(["node", "build.mjs", "data", str(out / "Shiomachi.html")], cwd=project, check=True)

    # The editor scene contains an extra movable mesh. Never use that one as the game mesh.
    for mode in ([], ["desk"]):
        with TemporaryDirectory(dir=out) as name:
            work = Path(name)
            subprocess.run(["sh", "art/generate.sh", name, *mode], cwd=project, check=True)
            for asset in (["level.json"] if mode else ["level.json", "harbor.glb"]):
                if (work / asset).read_bytes() != (project / "data" / asset).read_bytes():
                    raise SystemExit(f"{asset} differs from the committed data. Check the Blender version and sources.")
            (work / "Shio.blend").rename(out / ("Shiomachi_Edit.blend" if mode else "Shiomachi.blend"))

    if head != git("rev-parse", "HEAD") or git("status", "--porcelain", "--", *inputs):
        raise SystemExit("The source changed during export.")
    name = out / "Shiomachi_Kit.zip"
    manifest = []
    with zipfile.ZipFile(name, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=7) as z:
        def add(key, data):
            z.writestr("Shiomachi/" + key, data)
            manifest.append(f"{hashlib.sha256(data).hexdigest()}  {key}\n")

        for path in files:
            src = root / path
            if not src.is_file() or src.is_symlink():
                raise SystemExit("Expected a regular tracked file: " + path)
            add(path, src.read_bytes())
        for f in ("Shiomachi.html", "Shiomachi.blend", "Shiomachi_Edit.blend",
                  "Astra63_Extraction_FPS.html", "Astra63_Extraction_FPS.md"):
            add(f, (out / f).read_bytes())
        add("HISTORY.txt", (head + "\n\n" + history + "\n").encode())
        add("START.txt", (project / "kit.txt").read_bytes())
        z.writestr("Shiomachi/SHA256SUMS", "".join(manifest))
    with zipfile.ZipFile(name) as z:
        if z.testzip() is not None:
            raise SystemExit("Corrupt ZIP entry")
    print(name, head, len(manifest), "files plus SHA256SUMS")


if __name__ == "__main__":
    main()
