#!/bin/bash
# Builds the Crate-Digger plugin (VST3 and Audio Unit) and installs it for this user:
#   ~/Library/Audio/Plug-Ins/VST3/Crate-Digger.vst3
#   ~/Library/Audio/Plug-Ins/Components/Crate-Digger.component
# Copies of both also go in dist/Crate-Digger-plugins.zip, to share.
#
# Needs: Apple's command line tools (xcode-select --install), CMake and JUCE in
# .tools/ (the script says how to get them if they're missing), and the Crate-Digger
# Mac app installed (the plugin runs on its built-in Node.js; desktop/build-app.sh).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PROJECT="$(cd "$HERE/.." && pwd)"
TOOLS="$PROJECT/.tools"
BUILD="$PROJECT/build/plugin"
DIST="$PROJECT/dist"
CMAKE="$TOOLS/cmake/CMake.app/Contents/bin/cmake"

if ! xcode-select -p >/dev/null 2>&1; then echo "Apple's command line tools are missing. Run: xcode-select --install"; exit 1; fi
if [ ! -x "$CMAKE" ]; then echo "CMake is missing. Download cmake-<version>-macos-universal.tar.gz from github.com/Kitware/CMake/releases, check it against the SHA-256 list there, and unpack it into .tools/cmake"; exit 1; fi
if [ ! -f "$TOOLS/juce/CMakeLists.txt" ]; then echo "JUCE is missing. Run: git clone --depth 1 --branch 9.0.6 https://github.com/juce-framework/JUCE.git .tools/juce"; exit 1; fi

echo "1/4 Building (the first build takes a few minutes)"
"$CMAKE" -S "$HERE" -B "$BUILD" -G "Unix Makefiles" -DCMAKE_BUILD_TYPE=Release >/dev/null
"$CMAKE" --build "$BUILD" --config Release -j "$(sysctl -n hw.ncpu)" 2>&1 | grep -E "error|warning: unused|Built target CrateDigger_(VST3|AU)" || true
OUT="$BUILD/CrateDigger_artefacts/Release"
for b in "$OUT/VST3/Crate-Digger.vst3" "$OUT/AU/Crate-Digger.component"; do [ -d "$b" ] || { echo "Build failed: $b is missing"; exit 1; }; done

echo "2/4 Adding the app and its helper"
for b in "$OUT/VST3/Crate-Digger.vst3" "$OUT/AU/Crate-Digger.component"; do
  H="$b/Contents/Resources/helper"
  rm -rf "$H"; mkdir -p "$H/app/js" "$H/app/img"
  cp "$HERE/plugin-helper.js" "$PROJECT/live/stems-host.js" "$PROJECT/live/save-host.js" "$PROJECT/live/folders-host.js" "$H/"
  cp "$PROJECT/index.html" "$PROJECT/style.css" "$H/app/"
  cp "$PROJECT"/js/*.js "$H/app/js/"
  cp "$PROJECT"/img/* "$H/app/img/"
  codesign --force --deep --sign - "$b" >/dev/null 2>&1
done

echo "3/4 Installing in your plug-in folders"
VST3_DIR="$HOME/Library/Audio/Plug-Ins/VST3"; AU_DIR="$HOME/Library/Audio/Plug-Ins/Components"
mkdir -p "$VST3_DIR" "$AU_DIR"
rm -rf "$VST3_DIR/Crate-Digger.vst3" "$AU_DIR/Crate-Digger.component"
ditto "$OUT/VST3/Crate-Digger.vst3" "$VST3_DIR/Crate-Digger.vst3"
ditto "$OUT/AU/Crate-Digger.component" "$AU_DIR/Crate-Digger.component"
# Make the Mac notice the new Audio Unit.
killall -9 AudioComponentRegistrar >/dev/null 2>&1 || true

echo "4/4 Zipping a copy to share"
mkdir -p "$DIST"
SHARE="$BUILD/share/Crate-Digger plugins"
rm -rf "$BUILD/share"; mkdir -p "$SHARE"
ditto "$OUT/VST3/Crate-Digger.vst3" "$SHARE/Crate-Digger.vst3"
ditto "$OUT/AU/Crate-Digger.component" "$SHARE/Crate-Digger.component"
cp "$HERE/Read me first.txt" "$SHARE/"
cp "$PROJECT/LICENSE.md" "$SHARE/License (AGPLv3).md"
rm -f "$DIST/Crate-Digger-plugins.zip"
ditto -c -k --keepParent "$SHARE" "$DIST/Crate-Digger-plugins.zip"

echo
echo "Done:"
echo "  VST3: $VST3_DIR/Crate-Digger.vst3"
echo "  AU:   $AU_DIR/Crate-Digger.component"
echo "  To share: $DIST/Crate-Digger-plugins.zip"
