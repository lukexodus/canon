#!/usr/bin/env bash
# Load the plugin in the running Omarchy shell and report QML errors.
#
#   scripts/check-qml.sh
#
# The shell's own QML engine is the only reliable syntax check for this plugin:
# the system qmllint/qmlformat cannot parse the typed function declarations
# (`function open(): void`) that every Omarchy plugin uses, and they fail on
# untouched files too. This script touches the entry points, waits for the
# shell's hot reload, then asks the shell itself whether the plugin has an error.
#
# A plugin that is already failing keeps re-reporting the same memoized error
# until the shell restarts; use `omarchy restart shell` when this script
# reports an error that the current source does not explain.
set -uo pipefail

dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
manifest="$dir/manifest.json"

if [ ! -f "$manifest" ]; then
  echo "check-qml: no manifest.json in $dir" >&2
  exit 2
fi

id="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["id"])' "$manifest")" || exit 2
since="$(date '+%Y-%m-%d %H:%M:%S')"

# Trigger the shell's file watcher on the QML entry points.
find "$dir" -maxdepth 1 -name '*.qml' -exec touch {} +

sleep 3

# The shell reports a plugin that failed to load as a non-null error.
reported="$(omarchy-shell shell listPlugins 2>/dev/null | python3 -c '
import json, sys
try:
    plugins = json.load(sys.stdin)
except Exception:
    sys.exit(0)
target = sys.argv[1]
for p in plugins:
    if p.get("id") == target and p.get("error"):
        print(p["error"])
' "$id")"

# Anything the shell logged about this plugin after the reload, minus the
# routine change notifications.
logged="$(journalctl --user --since "$since" --no-pager 2>/dev/null \
  | grep -F "$id" \
  | grep -viE "plugin changed|Module path" \
  | grep -iE "error|fail|warn|undefined|TypeError|ReferenceError|is not a")"

if [ -n "$reported" ] || [ -n "$logged" ]; then
  echo "check-qml: $id reported problems" >&2
  [ -n "$reported" ] && echo "  plugin error: $reported" >&2
  [ -n "$logged" ] && printf '%s\n' "$logged" | sed 's/^/  /' >&2
  exit 1
fi

echo "check-qml: $id loaded cleanly"
