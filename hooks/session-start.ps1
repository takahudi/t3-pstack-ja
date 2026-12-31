# Windows PowerShell SessionStart hook (wired via Codex commandWindows and Antigravity cmd /c fallback;
# Claude Code invokes hooks/session-start.sh via Git Bash on Windows, while -Runtime claude preserves CLI parity).
param([ValidateSet('claude', 'codex', 'antigravity')] [string] $Runtime = 'codex')
$ErrorActionPreference = 'Stop'

$homeRoot = if ($env:USERPROFILE) { $env:USERPROFILE } else { $env:HOME }
# The parent provider's own sheet replaces the shared one as a whole.
if ($Runtime -eq 'antigravity') {
    $sheet = Join-Path $homeRoot '.gemini\config\t3-pstack-ja-models.md'
} elseif ($Runtime -eq 'claude') {
    $sheetRoot = $env:CLAUDE_CONFIG_DIR
    if (-not $sheetRoot) {
        $sheetRoot = Join-Path $homeRoot '.claude'
    }
    $sheet = Join-Path $sheetRoot 't3-pstack-ja-models.md'
} else {
    $sheetRoot = $env:CODEX_HOME
    if (-not $sheetRoot) {
        $sheetRoot = Join-Path $homeRoot '.codex'
    }
    $sheet = Join-Path $sheetRoot 't3-pstack-ja-models.md'
}
if (-not (Test-Path -LiteralPath $sheet -PathType Leaf)) {
    $configRoot = $env:XDG_CONFIG_HOME
    if (-not $configRoot) {
        $configRoot = Join-Path $homeRoot '.config'
    }
    $sheet = Join-Path $configRoot 't3-pstack-ja\models.md'
}

$t3 = $env:T3CODE_THREAD_ID -or $env:T3_ACP_MCP_ENDPOINT -or
    $env:CLAUDE_CODE_ENTRYPOINT -ceq 't3-code' -or
    $env:CODEX_INTERNAL_ORIGINATOR_OVERRIDE -ceq 'T3 Code' -or
    $env:GEMINI_HOME -match '[\\/]providers[\\/]antigravity[\\/]'
$subagent = $env:T3CODE_THREAD_ID -cmatch '^thread:(delegated-task|subagent):'
$off = (-not $t3) -or $subagent
$lines = @()
if (-not $off -and (Test-Path -LiteralPath $sheet -PathType Leaf)) {
    try {
        $bytes = [System.IO.File]::ReadAllBytes($sheet)
        $encoding = if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) { [System.Text.Encoding]::Unicode } else { [System.Text.UTF8Encoding]::new($false) }
        $lines = $encoding.GetString($bytes).TrimStart([char]0xFEFF) -split "`n" | ForEach-Object { $_ -replace "`r$", '' }
        $off = $lines -ccontains 'session hook: off'
    } catch { }
}
if ($off) {
    if ($Runtime -eq 'antigravity') {
        [Console]::Write("{}`n")
    }
    exit 0
}

[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$context = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'session-start-context.md'), [System.Text.Encoding]::UTF8)
$shown = @($lines | Where-Object { $_ -cmatch '^# (defaults|budget):' -or $_ -cnotmatch '^(#|session hook:|[ \t]*$)' })
if (@($shown | Where-Object { $_ -cnotmatch '^#' }).Count) {
    $context += "`nModel sheet ($sheet):`n" + (($shown | ForEach-Object { "$_`n" }) -join '')
}
if ($Runtime -eq 'antigravity') {
    $text = $context.Replace('\', '\\').Replace('"', '\"').Replace("`t", '\t').Replace("`r", '\r').Replace("`n", '\n')
    $context = '{"injectSteps":[{"systemMessage":{"systemMessage":"' + $text + '"}}]}' + "`n"
}
[Console]::Write($context)
