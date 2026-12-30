#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out=${1:-build/full}
test $# -eq 0 || shift
blender -b --factory-startup --python-exit-code 1 --python art/harbor.py -- "$out" "$@"
