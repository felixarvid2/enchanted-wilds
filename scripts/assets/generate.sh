#!/usr/bin/env bash
# Validate (normal + --strict-quality) and generate the img2threejs blockout factory for every
# assets-src/<id>/object-sculpt-spec.json  ->  src/assets/generated/<id>.ts
# A BLOCKED spec writes assets-src/<id>/BLOCKED.json and fails the script (no factory is faked).
set -u
cd "$(dirname "$0")/../.."
FORGE=tools/img2threejs/forge
status=0
mkdir -p src/assets/generated
for spec in assets-src/*/object-sculpt-spec.json; do
  id=$(basename "$(dirname "$spec")")
  out="src/assets/generated/${id}.ts"
  echo "== $id"
  if ! python3 $FORGE/stage2_spec/validate_sculpt_spec.py "$spec" >/dev/null; then echo "  validate: FAIL"; status=1; continue; fi
  if ! python3 $FORGE/stage2_spec/validate_sculpt_spec.py "$spec" --strict-quality >/dev/null; then echo "  strict-quality: FAIL"; status=1; continue; fi
  echo "  validate + strict-quality: PASS"
  if python3 $FORGE/stage3_build/generate_threejs_factory.py "$spec" --out "$out" --force --blocked-report "assets-src/$id/BLOCKED.json" >/dev/null; then
    rm -f "assets-src/$id/BLOCKED.json"
    echo "  generated $out ($(wc -l < "$out") lines)"
  else
    echo "  generate: BLOCKED (see assets-src/$id/BLOCKED.json)"; status=1
  fi
done
exit $status
