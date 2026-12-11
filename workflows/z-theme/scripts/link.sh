#!/bin/zsh --no-rcs
# Development link. Refuse an existing entry belonging to another checkout or workflow.
set -e
root=${0:A:h:h}
sync=$(/usr/bin/defaults read com.runningwithcrayons.Alfred-Preferences syncfolder 2>/dev/null || true)
if [[ -n $sync ]]; then
  preferences="${~sync}/Alfred.alfredpreferences"
else
  preferences="$HOME/Library/Application Support/Alfred/Alfred.alfredpreferences"
fi
destination="$preferences/workflows/user.workflow.izsk-theme"
if [[ -e $destination || -L $destination ]]; then
  [[ -L $destination && $(readlink "$destination") == "$root/workflow" ]] || {
    print -u2 'A different workflow or checkout already occupies the development link.'
    exit 1
  }
else
  ln -s "$root/workflow" "$destination"
fi
for attempt in 1 2 3 4 5; do
  if /usr/bin/osascript -e 'tell application id "com.runningwithcrayons.Alfred" to reload workflow "user.workflow.izsk-theme"' 2>/dev/null; then
    print 'Theme Browser development link is ready.'
    exit 0
  fi
  /bin/sleep 0.2
done
print -u2 'Alfred has not indexed the new workflow yet. Run bun run link again.'
exit 1
