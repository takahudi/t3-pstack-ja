#!/bin/sh
set -eu

reply_head=
reply_tail=
case "${1:-}" in
  claude)
    home_sheet="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/t3-pstack-ja-models.md"
    reader="${CLAUDE_PLUGIN_ROOT}/skills/setup-pstack/scripts/read-sheet.sh"
    context="${CLAUDE_PLUGIN_ROOT}/hooks/session-start-context.md"
    ;;
  codex)
    home_sheet="${CODEX_HOME:-$HOME/.codex}/t3-pstack-ja-models.md"
    reader="${CLAUDE_PLUGIN_ROOT}/skills/setup-pstack/scripts/read-sheet.sh"
    context="${CLAUDE_PLUGIN_ROOT}/hooks/session-start-context.md"
    ;;
  antigravity)
    home_sheet=
    reader="${PLUGIN_ROOT}/skills/setup-pstack/scripts/read-sheet.sh"
    context="${PLUGIN_ROOT}/hooks/session-start-context.md"
    reply_head='{"injectSteps":[{"systemMessage":{"systemMessage":'
    reply_tail='}}]}'
    ;;
  devin)
    home_sheet=
    reader="${CLAUDE_PLUGIN_ROOT}/skills/setup-pstack/scripts/read-sheet.sh"
    context="${CLAUDE_PLUGIN_ROOT}/hooks/session-start-context.md"
    reply_head='{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":'
    reply_tail='}}'
    ;;
  kiro)
    home_sheet=
    reader="$2/skills/setup-pstack/scripts/read-sheet.sh"
    context="$2/hooks/session-start-context.md"
    ;;
  *)
    echo "session-start.sh: unknown runtime '${1:-}' (expected claude, codex, antigravity, devin, or kiro)" >&2
    exit 2
    ;;
esac

sheet="${XDG_CONFIG_HOME:-$HOME/.config}/t3-pstack-ja/models.md"
[ -f "$sheet" ] || sheet=$home_sheet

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
  */providers/antigravity/*) t3=true ;;
esac

off=false
if ! $t3 || printf '%s\n' "$normalized" | grep -qx 'session hook: off'; then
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
  if [ "$1" = kiro ]; then
    printf '\n%s%s%s\n' \
      "Kiro 環境ではスキル名にプラグイン名前空間がないため、共存用のアダプター名 \`t3-pstack-ja-<name>\` として登録されています。\`t3-pstack-ja:<name>\` は \`t3-pstack-ja-<name>\`、\`/t3-pstack-ja:<name>\` は \`/t3-pstack-ja-<name>\` として呼び出します。\`<plugin root>\` は \`" \
      "$2" \
      "\` です。T3 のツールは \`t3-code\` MCP サーバーから提供されるため、\`delegate_task\` 等の初回呼び出し前にツール読み込みを実行してください。"
  fi
  sheet_lines
fi
