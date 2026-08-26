#!/usr/bin/env bash

tag=$(git tag --points-at HEAD)
hash="0.0.0-dev.$(git rev-parse --short HEAD)"
version=${tag:-$hash}

for arch in 'amd64' 'arm64'; do
  deb_path=build/dynapt-$arch

  package="Package: dynapt\n"
  package+="Version: $version\n"
  package+="Architecture: $arch\n"
  package+="Maintainer: KaKi87 <KaKi87@proton.me>\n"
  package+="Description: Dynamic APT repository\n"
  package+="Depends: bash, coreutils, dpkg, squashfs-tools, file, apt, dpkg-dev\n"
  package+="Recommends: dwarfsextract\n"

  target=""
  case $arch in
    "amd64") target="bun-linux-x64";;
    "arm64") target="bun-linux-arm64";;
  esac

  filename="dynapt-$arch-$version"

  rm -rf $deb_path
  mkdir -p $deb_path/DEBIAN
  mkdir -p $deb_path/opt/dynapt
  mkdir -p $deb_path/usr/bin

  echo -e $package > $deb_path/DEBIAN/control

  bun build \
    --compile \
    --target "$target" \
    --define "process.env.IS_COMPILED='true'" \
    --define "process.env.DYNAPT_VERSION='$arch $version'" \
    --outfile build/$filename \
    ./main.js

  cp build/$filename $deb_path/opt/dynapt/$filename
  bash -c "cd $deb_path/usr/bin && ln -s ../../opt/dynapt/$filename ./dynapt"
  dpkg-deb -Zgzip --build $deb_path
done