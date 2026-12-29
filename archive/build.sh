#!/bin/sh
set -eu
cd "$(dirname "$0")"
app=build/Archive.app
bin="$app/Contents/MacOS"
mkdir -p "$bin"
blood build archive_cli.main -o build/archive
cp build/archive "$bin/archive-engine"
swiftc -parse-as-library -O mac/*.swift -o "$bin/Archive"
cp mac/Info.plist "$app/Contents/Info.plist"
codesign --force --sign - "$bin/archive-engine"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
