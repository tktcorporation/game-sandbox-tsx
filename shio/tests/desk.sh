#!/bin/sh
# Real designer round trip. Separate working files and immutable production data.
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
work=$(mktemp -d build/placement.XXXXXX)
echo "Trial folder $work"
if [ "$#" -gt 0 ]; then
    cp -R "$1" "$work/B"
else
    sh art/generate.sh "$work/B" desk
fi
cmp "$work/B/level.json" data/level.json
copy_moved() {
    blender -b --disable-autoexec "$1" --python-exit-code 1 --python tests/nudge.py -- "$2" "$3"
}
copy_moved "$work/B/Shio.blend" "$work/right.blend" 1
sh art/from-blender.sh "$work/right.blend" "$work/shift"
copy_moved "$work/right.blend" "$work/back.blend" -1
sh art/from-blender.sh "$work/back.blend" "$work/edition"
cmp "$work/edition/placement.json" data/placement.json
cmp "$work/edition/level.json" data/level.json
cmp "$work/edition/harbor.glb" data/harbor.glb
node build.mjs data "$work/check.html"
cmp "$work/edition/Shiomachi.html" "$work/check.html"
if sh art/from-blender.sh "$work/back.blend" "$work/shift"; then
    echo 'Should not overwrite a previous test' >&2
    exit 1
fi
copy_moved "$work/right.blend" "$work/too-far.blend" 1
if sh art/from-blender.sh "$work/too-far.blend" "$work/invalid" >"$work/invalid.log" 2>&1; then
    echo 'Out-of-range position was accepted' >&2
    exit 1
fi
grep -F 'MOVE_X must be between' "$work/invalid.log"
test ! -f "$work/invalid/placement.json"
for variant in B shift edition;do
    blender -b --disable-autoexec "$work/$variant/Shio.blend" --python-exit-code 1 --python tests/blend.py
done
node tests/roundtrip.mjs "$work" desk
echo 'PASS Blender move, return, collision, rebake, byte-identical HTML, overwrite and bounds checks'
