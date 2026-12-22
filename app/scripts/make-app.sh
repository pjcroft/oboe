#!/bin/sh
# Builds ~/Applications/Oboe.app: a renamed, re-iconed Electron that loads the code from this folder.
# shortcut: the code stays here, so don't move this folder; package properly (electron-builder) to share the app.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
src="$here/node_modules/electron/dist/Electron.app"
app="$HOME/Applications/Oboe.app"
id=local.oboe.app
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

[ -d "$src" ] || { echo "Electron is missing. Run: npm install" >&2; exit 1; }
# Only ever replace an app this script made.
if [ -e "$app" ] && [ "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist" 2>/dev/null)" != "$id" ]; then
  echo "$app exists and is not ours; leaving it alone." >&2; exit 1
fi

mkdir "$tmp/i.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s "$here/assets/icon.png" --out "$tmp/i.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$here/assets/icon.png" --out "$tmp/i.iconset/icon_${s}x${s}@2x.png" >/dev/null
done

new="$tmp/Oboe.app"
ditto "$src" "$new"
iconutil -c icns "$tmp/i.iconset" -o "$new/Contents/Resources/oboe.icns"
plist="$new/Contents/Info.plist"
for kv in CFBundleName=Oboe CFBundleDisplayName=Oboe CFBundleIdentifier=$id CFBundleIconFile=oboe.icns; do
  plutil -replace "${kv%%=*}" -string "${kv#*=}" "$plist"
done
for key in NSAudioCaptureUsageDescription NSMicrophoneUsageDescription; do
  plutil -replace "$key" -string "Oboe transcribes your meetings on this Mac." "$plist"
done
mkdir "$new/Contents/Resources/app"
printf '{"name":"Oboe","type":"module","main":"main.js"}\n' > "$new/Contents/Resources/app/package.json"
printf "import %s;\n" "$(node -p 'JSON.stringify(require("url").pathToFileURL(process.argv[1]).href)' "$here/main.js")" > "$new/Contents/Resources/app/main.js"
codesign --force --deep --sign - "$new"

mkdir -p "$HOME/Applications"
rm -rf "$app"
mv "$new" "$app"
echo "Built $app"
open -R "$app"
