#!/bin/bash
# Builds Crate-Digger.app (standalone Mac app, Apple-chip Macs) and a zip to share.
# Run again after any change to the app; it rebuilds from scratch.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PROJECT="$(cd "$HERE/.." && pwd)"
ELECTRON_ZIP="$HERE/vendor/electron-v45.6.1-darwin-arm64.zip"
VERSION="$(/usr/bin/ruby -rjson -e 'puts JSON.parse(File.read(ARGV[0]))["version"]' "$HERE/package.json")"
DIST="$PROJECT/dist"
APP="$DIST/Crate-Digger.app"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# Electron (the app shell) is too big for GitHub, so the first build downloads it from
# Electron's official releases and checks it against the checksum kept in vendor/.
if [ ! -f "$ELECTRON_ZIP" ]; then
  echo "Downloading Electron 45.6.1 (about 120 MB, first build only)"
  curl -fL --progress-bar -o "$ELECTRON_ZIP.part" "https://github.com/electron/electron/releases/download/v45.6.1/$(basename "$ELECTRON_ZIP")"
  mv "$ELECTRON_ZIP.part" "$ELECTRON_ZIP"
fi
WANT="$(grep " \*$(basename "$ELECTRON_ZIP")\$" "$HERE/vendor/SHASUMS256.txt" | cut -d" " -f1)"
GOT="$(shasum -a 256 "$ELECTRON_ZIP" | cut -d" " -f1)"
[ -n "$WANT" ] && [ "$WANT" = "$GOT" ] || { echo "The Electron download doesn't match its checksum. Delete $ELECTRON_ZIP and try again."; exit 1; }
rm -rf "$APP" "$DIST/Crate-Digger-mac.zip"
mkdir -p "$DIST"

echo "1/7 Unpacking the app shell"
ditto -x -k "$ELECTRON_ZIP" "$WORK/electron"
mv "$WORK/electron/Electron.app" "$APP"
echo "2/7 Making the icon"
"$APP/Contents/MacOS/Electron" "$HERE/render-icon.js" "$HERE/icon.svg" "$WORK/icon.png" >/dev/null 2>&1
SET="$WORK/Crate-Digger.iconset"; mkdir -p "$SET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$WORK/icon.png" --out "$SET/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2)); sips -z $d $d "$WORK/icon.png" --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$SET" -o "$APP/Contents/Resources/electron.icns"
rm -f "$APP/Contents/Resources/default_app.asar"

echo "3/7 Copying Crate-Digger into it"
R="$APP/Contents/Resources/app"
mkdir -p "$R/web/js" "$R/web/img"
cp "$HERE/package.json" "$HERE/main.js" "$PROJECT/live/stems-host.js" "$PROJECT/live/save-host.js" "$PROJECT/live/folders-host.js" "$R/"
cp "$PROJECT/index.html" "$PROJECT/style.css" "$R/web/"
cp "$PROJECT"/js/*.js "$R/web/js/"
cp "$PROJECT"/img/* "$R/web/img/"


echo "4/7 Naming it"
P="$APP/Contents/Info.plist"
plutil -replace CFBundleName -string "Crate-Digger" "$P"
plutil -replace CFBundleDisplayName -string "Crate-Digger" "$P"
plutil -replace CFBundleIdentifier -string "app.cratedigger.desktop" "$P"
plutil -replace CFBundleShortVersionString -string "$VERSION" "$P"
plutil -replace CFBundleVersion -string "$VERSION" "$P"
plutil -replace NSHumanReadableCopyright -string "Crate-Digger" "$P" 2>/dev/null || true

echo "5/7 Signing it (ad hoc, for running on any Mac)"
xattr -cr "$APP"
codesign --force --deep --sign - "$APP" 2>/dev/null
codesign --verify --deep --strict "$APP"

echo "6/7 Zipping a copy to share"
SHARE="$WORK/Crate-Digger"
mkdir -p "$SHARE"
ditto "$APP" "$SHARE/Crate-Digger.app"
cp "$HERE/Read me first.txt" "$SHARE/"
ditto -c -k --keepParent "$SHARE" "$DIST/Crate-Digger-mac.zip"

echo "7/7 Installing it in Applications, with a shortcut on the Desktop"
INSTALLED="/Applications/Crate-Digger.app"
# Quit a running copy first, so the new one replaces it cleanly.
pkill -f "$INSTALLED/Contents/MacOS/" 2>/dev/null && sleep 1 || true
rm -rf "$INSTALLED"
ditto "$APP" "$INSTALLED"
ln -sfn "$INSTALLED" "$HOME/Desktop/Crate-Digger"

echo
echo "Done:"
echo "  App:      $INSTALLED (shortcut on the Desktop)"
echo "  To share: $DIST/Crate-Digger-mac.zip ($(du -h "$DIST/Crate-Digger-mac.zip" | cut -f1 | tr -d ' '))"
