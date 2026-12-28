#!/bin/sh
# Sets up, repairs or removes Architecture board on macOS and Linux, for the person who runs it. Run it from a git clone:
#   sh installer/install.sh              set up, or repair
#   sh installer/install.sh --uninstall  remove the menu entry and the connection with Claude Code
# It installs no other programs and needs no sudo. ARCHBOARD_APPS and ARCHBOARD_CLAUDE are for tests.
set -eu
app=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
boards=${ARCHBOARD_HOME:-$HOME/ArchitectureBoard}
claude=${ARCHBOARD_CLAUDE:-claude}
mcp="$app/mcp/index.mjs"
if [ "$(uname -s)" = Darwin ]; then
  mac=1 entry="${ARCHBOARD_APPS:-$HOME/Applications}/Architecture board.app"
else
  mac='' entry="${ARCHBOARD_APPS:-${XDG_DATA_HOME:-$HOME/.local/share}/applications}/architecture-board.desktop"
fi

stop() { printf '\n%s\n' "$1" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }
# ask <question> <usual answer, y or n>. Without an answer, nothing is agreed to.
ask() {
  if [ "$2" = y ]; then printf '%s [Y/n] ' "$1"; else printf '%s [y/N] ' "$1"; fi
  read -r answer || { echo; return 1; }
  case ${answer:-$2} in [Yy]*) return 0 ;; *) return 1 ;; esac
}
# What Claude Code knows: nothing, this copy, or another one
connection() {
  if about=$("$claude" mcp get architecture-board 2>&1 </dev/null); then
    case $about in *"$mcp"*) echo this ;; *) echo other ;; esac
  else echo none; fi
}
# Is the menu entry from this copy?
ours() { grep -qsF -- "$app/server/start.mjs" "$entry" "$entry/Contents/MacOS/start"; }

if [ "${1:-}" = --uninstall ]; then
  echo "Remove Architecture board"
  echo "Your boards stay in $boards"
  ask 'Remove it?' n || { echo 'Nothing was changed.'; exit 0; }
  # The app's own server. The list is read first, so this search does not find itself.
  running=$(ps -eo pid=,args=)
  printf '%s\n' "$running" | grep -F -- "$app/server/index.mjs" | while read -r pid rest; do kill "$pid" && echo '  OK  Stopped the app'; done || true
  if has "$claude" && [ "$(connection)" = this ] && ask 'Also remove the connection with Claude Code?' y; then
    "$claude" mcp remove --scope user architecture-board </dev/null || true
  fi
  if ours; then rm -rf -- "$entry"; echo '  OK  Removed the menu entry'; fi
  printf '\nThe app itself is still here. To delete it too, run:\n  rm -rf "%s"\n' "$app"
  exit 0
fi

echo "Set up Architecture board"
echo "App:          $app"
echo "Your boards:  $boards (kept apart from the app)"
has git || stop 'Git is missing. Get it from https://git-scm.com (on a Mac: xcode-select --install), then run this again.'
[ "$(git -C "$app" rev-parse --abbrev-ref HEAD 2>/dev/null)" = main ] || stop "This is not a git clone on the main branch, so it would get no updates. Get the app as the README says, then run this again."
has node || stop 'Node.js is missing. Get version 22 or newer from https://nodejs.org, then run this again.'
version=$(node -p 'process.versions.node.split(".")[0]')
[ "$version" -ge 22 ] || stop "Node.js 22 or newer is needed, and this computer has $version. Get it from https://nodejs.org, then run this again."
has npm || stop 'npm is missing. It belongs to Node.js: install Node.js again from https://nodejs.org.'
ask 'Set it up here?' y || { echo 'Nothing was changed.'; exit 0; }

echo 'Preparing the app. This can take a few minutes...'
log=$(mktemp)
(cd "$app" && unset NODE_ENV && npm ci --include=dev --no-audit --no-fund) >"$log" 2>&1 </dev/null || { tail -n 15 "$log"; stop "The app could not be prepared. Check your internet connection and run this again. All details: $log"; }
rm -f "$log"
echo '  OK  The app is ready'

node=$(node -p 'process.execPath')
if [ "$mac" ]; then
  quote() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }
  mkdir -p "$entry/Contents/MacOS" "$entry/Contents/Resources"
  cp "$app/installer/icon.icns" "$entry/Contents/Resources/icon.icns"
  printf '#!/bin/sh\nexec %s %s\n' "$(quote "$node")" "$(quote "$app/server/start.mjs")" >"$entry/Contents/MacOS/start"
  chmod +x "$entry/Contents/MacOS/start"
  cat >"$entry/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Architecture board</string>
  <key>CFBundleIdentifier</key><string>local.architecture-board</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>start</string>
  <key>CFBundleIconFile</key><string>icon</string>
</dict></plist>
PLIST
else
  # In a desktop entry, these characters need a backslash inside quotes, and % is doubled.
  quote() { printf '"%s"' "$(printf '%s' "$1" | sed 's/[\\"`$]/\\\\&/g; s/%/%%/g')"; }
  mkdir -p "$(dirname -- "$entry")"
  cat >"$entry" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Architecture board
Comment=Draw how your software fits together
Exec=$(quote "$node") $(quote "$app/server/start.mjs")
Icon=$app/installer/icon.png
Categories=Development;
DESKTOP
fi
echo '  OK  Architecture board is in your apps menu'

add="claude mcp add --scope user architecture-board -- node \"$mcp\""
if ! has "$claude"; then printf 'Claude Code was not found, which is fine. If you get it later, connect it with:\n  %s\n' "$add"
else case $(connection) in
  this) echo '  OK  Claude Code is already connected' ;;
  other) printf 'Claude Code already has a connection called architecture-board to another copy. I left it as it is. To use this copy instead, run:\n  claude mcp remove architecture-board\n  %s\n' "$add" ;;
  *) if ask 'Connect Claude Code, so Claude can work on your boards when you ask?' y; then
       if "$claude" mcp add --scope user architecture-board -- node "$mcp" </dev/null; then echo '  OK  Connected. Restart Claude Code sessions that are already open'; else printf 'That did not work. You can try it yourself:\n  %s\n' "$add"; fi
     else printf 'You can do it later with:\n  %s\n' "$add"; fi ;;
esac; fi

printf '\nDone. Open Architecture board from your apps menu.\n'
if ask 'Open it now?' y; then node "$app/server/start.mjs"; fi
