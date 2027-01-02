#!/usr/bin/env bash
# Build, rig, export, validate and measure one character: bash build.sh sprout
# Needs Blender 5.3 and a Python venv with: numpy scipy trimesh scikit-image fast-simplification pillow networkx
set -euo pipefail
cd "$(dirname "$0")"; c="$1"; repo="$(cd ../.. && pwd)"; out="${OUT:-$(mktemp -d)}"; py="${PYTHON:-python3}"
blender="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
case "$c" in
  tobi) body=boots; budget="skin=34000 eyes=14000 coat=26000 boots=9000 buttons=2400";;
  sprout) body=wood; budget="wood=34000 eyes=12000 moss=7000 leaves=27000";;
  nova) body=gear; budget="suit=24000 helmet=22000 visor=9000 gear=18000";;
  dino) body=skin; budget="skin=40000 eyes=12000 plates=16000 spikes=5000 claws=5000";;
  *) echo "unknown character: $c" >&2; exit 64;;
esac
export FIT=1   # leave out the simple hands; fit.py adds detailed ones
POSE=rest "$py" "$c.py" "$out/$c" .0095
"$py" gate_any.py "$out/$c"
# shellcheck disable=SC2086
"$py" web.py "$out/$c" "$out/${c}_web" $budget
"$py" fit.py "$c" "$out/${c}_web"
"$py" rig.py "$c" "$out/${c}_webF"
node glb.mjs "$repo" "$out/${c}_webF_rig" "$out/$c.glb" "$c"
node val.cjs "$repo" "$out/$c.glb"
speed="$("$py" -c "import json,sys;print(json.load(open(sys.argv[1]))['speed'])" "$out/${c}_webF_rig.rig.json")"
"$blender" -b --factory-startup -P move.py -- "$out/$c.glb" "$out/${c}_move" "$body" "$speed" 340 > "$out/$c.log" 2>&1
grep REPORT "$out/$c.log"; "$py" strip.py "$out/${c}_move"; echo "files in $out"
