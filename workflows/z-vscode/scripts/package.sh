#!/bin/zsh --no-rcs
# Build both distributable variants without including local workflow preferences.
set -e
root=${0:A:h:h}
mkdir -p "$root/dist"
package_workflow() {
  local folder=$1 out="$root/dist/$2.alfredworkflow"
  rm -f "$out"
  (cd "$folder" && zip -qr "$out" . -x "prefs.plist" -x ".DS_Store" -x "*/.DS_Store" -x ".omc/*" -x "*/.omc/*")
  (cd "$root" && zip -q "$out" LICENSE THIRD_PARTY_NOTICES.md)
  echo "Built $out ($(du -h "$out" | cut -f1))"
}
package_workflow "$root/workflow" "VS Code"
package_workflow "$root/dist/rscode-workflow" "RSCode"
