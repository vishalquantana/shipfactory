#!/usr/bin/env bash
# Checks every skill and command in the plugin: frontmatter present, name matches its folder, and the skill's description
# says clearly when to use it (contains "Use when", "Use whenever", "Use before", "Use for" or "Use it when/before"). Exit 1 on any problem.
set -uo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
plugin="$root"
fail=0
err() { echo "✘ $*"; fail=1; }

python3 - "$root" <<'EOF' || fail=1
import json, sys, pathlib
root = pathlib.Path(sys.argv[1])
m = json.loads((root / ".claude-plugin/marketplace.json").read_text())
p = json.loads((root / ".claude-plugin/plugin.json").read_text())
entry = next(x for x in m["plugins"] if x["name"] == "shipfactory")
if entry.get("version") != p.get("version"):
    print(f"✘ version mismatch: marketplace.json {entry.get('version')} vs plugin.json {p.get('version')}"); sys.exit(1)
EOF

fm() { awk 'NR==1 && $0!="---"{exit 1} NR>1 && $0=="---"{exit 0} NR>1{print}' "$1"; }
for d in "$plugin"/skills/*/; do
  s="${d%/}"; name="$(basename "$s")"; f="$s/SKILL.md"
  [ -f "$f" ] || { err "$name: SKILL.md missing"; continue; }
  front="$(fm "$f")" || { err "$name: SKILL.md has no frontmatter"; continue; }
  n="$(printf '%s\n' "$front" | sed -n 's/^name:[[:space:]]*//p' | head -1)"
  [ "$n" = "$name" ] || err "$name: frontmatter name '$n' must match the folder name"
  desc="$(printf '%s\n' "$front" | sed -n 's/^description:[[:space:]]*//p' | head -1)"
  [ -n "$desc" ] || { err "$name: description missing"; continue; }
  printf '%s' "$desc" | grep -qE '\bUse (when|whenever|before|for|it (when|before))\b' \
    || err "$name: description must say \"Use when…\" (when Claude should load it)"
  [ "${#desc}" -ge 80 ] || err "$name: description is too short to say when to use it"
  echo "$name" | grep -qE '^[a-z0-9]+(-[a-z0-9]+)*$' || err "$name: folder must be kebab-case"
done
for f in "$plugin"/agents/*.md; do
  a="$(basename "$f" .md)"
  front="$(fm "$f")" || { err "agent $a: no frontmatter"; continue; }
  printf '%s\n' "$front" | grep -q "^name: $a$" || err "agent $a: name must match the file name"
  printf '%s\n' "$front" | grep -q '^description:' || err "agent $a: description missing"
done
for f in "$plugin"/commands/*.md; do
  c="$(basename "$f" .md)"
  front="$(fm "$f")" || { err "command $c: no frontmatter"; continue; }
  printf '%s\n' "$front" | grep -q '^description:' || err "command $c: description missing"
done
[ $fail -eq 0 ] && echo "skills and commands: OK"
exit $fail
