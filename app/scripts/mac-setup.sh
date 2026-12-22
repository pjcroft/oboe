#!/bin/sh
# Dev-only: give the local Electron.app the usage strings macOS needs, or system audio is silently dead.
# shortcut: patches node_modules; replace with real packaging (and signing) when we ship.
[ "$(uname)" = Darwin ] || exit 0
app=node_modules/electron/dist/Electron.app
[ -d "$app" ] || node node_modules/electron/install.js || exit 1
for key in NSAudioCaptureUsageDescription NSMicrophoneUsageDescription; do
  plutil -replace "$key" -string "Oboe transcribes your meetings on this Mac." "$app/Contents/Info.plist" || exit 1
done
codesign --force --deep --sign - "$app"
