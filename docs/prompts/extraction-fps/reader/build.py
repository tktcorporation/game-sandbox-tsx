"""Assemble the offline reader from the working tree. No downloads or server."""
import argparse
import base64
import json
from pathlib import Path
import re
import subprocess

here = Path(__file__).resolve().parent
docs = here.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("destination", type=Path)
config = parser.parse_args()
out = config.destination.resolve()
if out == docs:
    raise SystemExit("Use a separate directory for the published files.")
out.mkdir(exist_ok=True, parents=True)


def revision():
    # Files unpacked from a ZIP have no Git history. Do not use an unrelated
    # parent repository as their label.
    try:
        def git(*cmd):
            return subprocess.check_output(
                ["git", *cmd], cwd=docs, text=True, stderr=subprocess.DEVNULL
            ).strip()
        if not git("ls-files", "01-visuals-map.md"):
            return "作業コピー"
        clean = not git("status", "--porcelain", "--", ".")
        return git("log", "-1", "--format=%h", "--", ".") + ("" if clean else " ＋ 編集中")
    except (OSError, subprocess.CalledProcessError):
        return "作業コピー"


def nested(markdown):
    return re.sub(r"^#(?=#* )", "##", markdown, flags=re.M)


def markup(raw):
    # The reader contains its own example, so the link works away from Git.
    in_reader = raw.replace("(trials/shio/README.md)", "(#trace)")
    body = subprocess.check_output(
        ["pandoc", "-f", "gfm-raw_html", "-t", "html5", "--wrap=none"],
        input=in_reader, text=True
    )
    return (body.replace("<table>", '<div class="wide" tabindex="0"><table>')
            .replace("</table>", "</table></div>")
            .replace('<a href="https://', '<a target="_blank" rel="noopener noreferrer" href="https://'))


def photo(name, alt, caption):
    data = (docs / "trials/shio/screens" / (name+".jpg")).read_bytes()
    return {"src":"data:image/jpeg;base64," + base64.b64encode(data).decode(),
            "alt":alt, "caption":caption}


names = ["01-visuals-map.md", "02-concept-systems.md", "Astra63_Extraction_FPS.md", "REFERENCES.md"]
visual, systems, refs = [(docs / names[i]).read_text() for i in (0, 1, 3)]
intro = (here / "together.md").read_text()
combined = intro + "\n" + nested(visual) + "\n---\n\n" + nested(systems)
texts = [visual, systems, combined, refs]
for name, body in zip(names, texts):
    (out/name).write_text(body)
source = {
    "raw": texts, "toc": [markup(t) for t in texts], "names": names,
    "photos": [
        photo("t0000", "左に売台、右に製氷所の階段、奥に赤いクレーン", "港の入口"),
        photo("t0146", "台帳を回収中の売台から見える警備機", "台帳を持ち上げる"),
        photo("t0591", "2品を持ち、桟橋を探す。前方には灯台と船", "船を目指して岸壁へ"),
        photo("t0196", "道路を横断した先の階段。左手の上階には止めた巡回機", "製氷所の正面"),
    ],
    "corner": [
        photo("corner-before", "画面左に無線室、その手前に赤いクレーン。中央の魚箱に黄色いケース。右には船の一部が見える。",
              "無線室が読める。船に乗る場所はどちらだろう。"),
        photo("corner-berth", "同じ構図。無線室の文字の左下、クレーンの足元に「桟橋 →」の案内板。",
              "クレーンの足元に「桟橋 →」。右へ入ると船、左奥へ回ると無線室。"),
    ],
}
template = (here/"template.html.in").read_text()
template = template.replace("%%TRIAL%%", (here/"trial.js").read_text())
data = json.dumps(source, ensure_ascii=False, separators=(",", ":")).replace("<","\\u003c")
result = template.replace("%%SHA%%", revision()).replace("%%DATA%%", data)
assert "%%DATA%%" not in result and "%%SHA%%" not in result
(out/"Astra63_Extraction_FPS.html").write_text(result)
print("Generated", out, "Markdown lengths", [len(t) for t in texts])
