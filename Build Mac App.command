#!/bin/bash
# Rebuilds the standalone Crate-Digger app and the zip to share (in the dist folder).
cd "$(dirname "$0")/desktop" || exit 1
./build-app.sh && open ../dist
echo; read -n 1 -s -r -p "Press any key to close this window."
