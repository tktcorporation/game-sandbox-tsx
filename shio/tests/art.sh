#!/bin/sh
# The generators use separate folders so neither the shipped GLB nor a working
# Blender scene is written to. Blender 4.3.2 was used for the recorded samples.
set -eu
cd "$(dirname "$0")/.."
sh art/generate.sh build/A study A
sh art/generate.sh build/B study
sh art/generate.sh build/shift study shift
sh art/generate.sh build/edition
for variant in B shift edition; do
    blender -b "build/$variant/Shio.blend" --python-exit-code 1 --python tests/blend.py
done
cmp build/edition/level.json data/level.json
node tests/compare.mjs
node tests/roundtrip.mjs
