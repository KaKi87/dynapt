#!/usr/bin/env bash

tag=$(git tag --points-at HEAD)
hash=$(git rev-parse --short HEAD)
version=${tag:-$hash}

for target in 'x86_64-unknown-linux-gnu' 'aarch64-unknown-linux-gnu'; do
  deno compile -A --target "$target" -o build/dynapt-"$version"-"$target" ./main.js --is-compiled --set-version="$version-$target"
done