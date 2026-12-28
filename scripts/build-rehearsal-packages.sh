#!/bin/bash
# build-rehearsal-packages.sh <outdir>: the two packages for the install rehearsal (0.7.2).
#   <outdir>/a.zip  built from this checkout (the repository's own version)
#   <outdir>/b.zip  built from a temporary clone of the same commit whose manifest has another
#                   version. The repository itself is never changed.
# Needs node, pnpm and git, and network for the second `pnpm install` (like the package job).
set -eu
out=${1:?usage: build-rehearsal-packages.sh <outdir>}
root=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$out"
cd "$root"

version=$(node -p "JSON.parse(require('node:fs').readFileSync('custom_components/snugboard/manifest.json','utf8')).version")
node scripts/package.mjs
cp "dist/snugboard-$version.zip" "$out/a.zip"

copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
git clone -q "$root" "$copy/clone"
git -C "$copy/clone" checkout -q "$(git rev-parse HEAD)"
(
  cd "$copy/clone"
  node -e "
    const fs = require('node:fs');
    const f = 'custom_components/snugboard/manifest.json';
    const m = JSON.parse(fs.readFileSync(f, 'utf8'));
    m.version = '99.0.0';
    fs.writeFileSync(f, JSON.stringify(m, null, 2) + '\n');
  "
  pnpm install --frozen-lockfile --ignore-scripts
  node scripts/package.mjs
  cp dist/snugboard-99.0.0.zip "$out/b.zip"
)
echo "a.zip: version $version, b.zip: version 99.0.0"
