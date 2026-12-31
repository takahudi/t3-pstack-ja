#!/bin/sh
set -eu

user_home="${HOME:-${USERPROFILE:-}}"
reply_head=
reply_tail=
case "${1:-}" in
  claude)
    home_sheet="${CLAUDE_CONFIG_DIR:-$user_home/.claude}/t3-pstack-ja-models.md"
    reader="${CLAUDE_PLUGIN_ROOT}/skills/setup-pstack/scripts/read-sheet.sh"
    context="${CLAUDE_PLUGIN_ROOT}/hooks/session-start-context.md"
    ;;
  codex)
    home_sheet="${CODEX_HOME:-$user_home/.codex}/t3-pstack-ja-models.md"
    reader="${CLAUDE_PLUGIN_ROOT}/skills/setup-pstack/scripts/read-sheet.sh"
    context="${CLAUDE_PLUGIN_ROOT}/hooks/session-start-context.md"
    ;;
  antigravity)
    plugin_root="${PLUGIN_ROOT:-.}"
    home_sheet="$user_home/.gemini/config/t3-pstack-ja-models.md"
    reader="${plugin_root}/skills/setup-pstack/scripts/read-sheet.sh"
    context="${plugin_root}/hooks/session-start-context.md"
    reply_head='{"injectSteps":[{"systemMessage":{"systemMessage":'
    reply_tail='}}]}'
    ;;
  *)
    echo "session-start.sh: unknown runtime '${1:-}' (expected claude, codex, or antigravity)" >&2
    exit 2
    ;;
esac

# The parent provider's own sheet replaces the shared one as a whole.
sheet=$home_sheet
if [ -z "$sheet" ] || [ ! -f "$sheet" ]; then
  sheet="${XDG_CONFIG_HOME:-$user_home/.config}/t3-pstack-ja/models.md"
fi

if ! { [ -n "$sheet" ] && [ -f "$sheet" ] && [ -r "$sheet" ] && normalized=$(sh "$reader" "$sheet"); }; then
  normalized=
fi

t3=false
if [ -n "${T3CODE_THREAD_ID:-}" ] || [ -n "${T3_ACP_MCP_ENDPOINT:-}" ] ||
  [ "${CLAUDE_CODE_ENTRYPOINT:-}" = t3-code ] ||
  [ "${CODEX_INTERNAL_ORIGINATOR_OVERRIDE:-}" = 'T3 Code' ]; then
  t3=true
fi
case "${GEMINI_HOME:-}" in
  */providers/antigravity/*|*\\providers\\antigravity\\*) t3=true ;;
esac

subagent=false
case "${T3CODE_THREAD_ID:-}" in
  thread:delegated-task:*|thread:subagent:*) subagent=true ;;
esac

off=false
if ! $t3 || $subagent || printf '%s\n' "$normalized" | grep -qx 'session hook: off'; then
  off=true
fi

sheet_lines() {
  printf '%s\n' "$normalized" | sheet=$sheet awk '
    /^# (defaults|budget):/ { lines = lines $0 "\n" }
    !/^(#|session hook:|[ \t]*$)/ { lines = lines $0 "\n"; roles++ }
    END { if (roles) printf "\nModel sheet (%s):\n%s", ENVIRON["sheet"], lines }'
}

if [ -n "$reply_head" ]; then
  if $off; then
    echo '{}'
  else
    sheet_lines | awk -v head="$reply_head" -v tail="$reply_tail" 'BEGIN { printf "%s\"", head }
      { gsub(/\\/, "\\\\"); gsub(/"/, "\\\""); gsub(/\t/, "\\t"); gsub(/\r/, "\\r"); printf "%s\\n", $0 }
      END { print "\"" tail }' "$context" -
  fi
elif ! $off; then
  cat "$context"
  sheet_lines
fi
