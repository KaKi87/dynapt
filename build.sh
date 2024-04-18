#!/usr/bin/env bash

if [[ -z "$VERSION" ]]; then
    echo '"VERSION" env variable missing' >&2
    exit 1
fi

for target in 'x86_64-unknown-linux-gnu' 'aarch64-unknown-linux-gnu'; do
  deno compile -A --target "$target" -o build/dynamic-ppa-"$VERSION"-"$target" ./main.js
done