"""Measures the cap heights in docs/keep/ui/measure.md again, from the same boxes.

    python3 -I scripts/keep-ui-measure.py <dir with the screenshots>

The screenshots are other studios' (the links are in docs/keep/ui/measure.md) and are not kept in
the repository: fetch them, name them as below, and point this at their folder. Each line prints
the text's height in px and in u (1 % of the image's short side), counting only the pixels of the
text's own colour, so the outline and the shadow are left out.
"""
import sys
from PIL import Image

WHITE = lambda p: p[0] > 215 and p[1] > 215 and p[2] > 215
CREAM = lambda p: p[0] > 225 and p[1] > 215
BLUEGREY = lambda p: p[2] > p[0] + 25 and p[0] < 140
GREY = lambda p: 130 < p[0] < 215 and abs(p[0] - p[2]) < 25
LIGHT = lambda p: min(p) > 190
YELLOW = lambda p: p[0] > 200 and p[1] > 160 and p[2] < 90

COC6, COC7, COC8, COC9 = ("06-clash-of-clans-attack-hud.jpg", "07-clash-of-clans-victory.jpg",
                          "08-clash-of-clans-army.jpg", "09-clash-of-clans-build-shop.jpg")
APX2, APX3, APX4 = ("22-apex-legends-lobby.jpg", "23-apex-legends-champion-squad.jpg", "24-apex-legends-hud.jpg")

BOXES = [
    ("CoC", "Available at Town Hall level 5", COC8, (300, 375, 555, 398), BLUEGREY),
    ("CoC", "Battle ends in:", COC6, (578, 13, 705, 32), WHITE),
    ("CoC", "1 282", COC6, (66, 88, 125, 113), WHITE),
    ("CoC", "Surrender", COC6, (30, 520, 158, 552), WHITE),
    ("CoC", "Archer Tower", COC9, (30, 290, 202, 316), CREAM),
    ("CoC", "19%", COC6, (1200, 525, 1265, 557), WHITE),
    ("CoC", "1 000", COC9, (72, 538, 162, 572), WHITE),
    ("CoC", "848", COC7, (580, 290, 655, 330), WHITE),
    ("CoC", "2M 41s", COC6, (575, 35, 712, 75), WHITE),
    ("Apex", "3-round burst assault rifle.", APX4, (766, 292, 925, 309), GREY),
    ("Apex", "TRAINING", APX2, (118, 480, 200, 499), LIGHT),
    ("Apex", "275", APX2, (1102, 28, 1132, 46), WHITE),
    ("Apex", "HEMLOK BURST AR", APX4, (766, 266, 930, 288), WHITE),
    ("Apex", "PLAY", APX2, (286, 22, 330, 44), WHITE),
    ("Apex", "500 XP", APX3, (595, 624, 690, 652), YELLOW),
    ("Apex", "8", APX4, (1160, 635, 1195, 672), WHITE),
    ("Apex", "CHAMPION SQUAD", APX3, (475, 0, 810, 30), YELLOW),
]
# Measured by eye on 4 to 10 times enlargements (too small or too mixed for a colour box):
# CoC "Buildings & Traps" 33 px (its T, outline taken off), Apex "KILLS" 7, "cherwood" 8, "13" 15, "READY" 17.


def height(path, box, pred):
    im = Image.open(path).convert("RGB")
    c = im.crop(box)
    px = c.load()
    rows = [y for y in range(c.height) if any(pred(px[x, y]) for x in range(c.width))]
    return (rows[-1] - rows[0] + 1, min(im.size)) if rows else (0, min(im.size))


if __name__ == "__main__":
    folder = sys.argv[1] if len(sys.argv) > 1 else "."
    for game, what, f, box, pred in BOXES:
        h, short = height(f"{folder}/{f}", box, pred)
        print(f"{game:5s} {what:32s} {h:3d} px  {100 * h / short:.2f} u")
