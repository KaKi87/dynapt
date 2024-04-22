#!/usr/bin/env bash

if [[ -z "$VERSION" ]]; then
  head=$(cat .git/HEAD)
  head=${head:5}
  hash=$(cat .git/$head)
  VERSION=${hash:0:7}
fi

for target in 'x86_64-unknown-linux-gnu' 'aarch64-unknown-linux-gnu'; do
  deno compile -A --target "$target" -o build/dynapt-"$VERSION"-"$target" ./main.js
done