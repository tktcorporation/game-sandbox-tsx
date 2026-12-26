#!/bin/sh
# Run from shio/. Extract just the basket position, rebake the scene and
# launchable build in a separate new directory. Never write the input file.
set -eu
if [ "$#" -ne 2 ] || [ ! -f "$1" ] || [ -e "$2" ]; then
  echo "Usage from shio/: sh art/from-blender.sh edited.blend NEW-FOLDER" >&2
  exit 1
fi
out=$2
mkdir -p "$(dirname "$out")"
mkdir "$out"
blender -b --disable-autoexec "$1" --python-exit-code 1 --python art/read_stack.py -- "$out/placement.json"
sh art/generate.sh "$out" "placement=$out/placement.json"
node build.mjs "$out" "$out/Shiomachi.html"
