#!/usr/bin/env node
// t3-pstack-ja installer / doctor / uninstaller CLI (Node.js >= 20, zero external dependencies).
// Safely coexists with upstream t3-pstack across Antigravity, Claude Code, and Codex.
//
// Commands:
//   node tools/install.mjs install   [--dry-run] [--target <kind>] [--trust-codex-hooks]
//   node tools/install.mjs update    [--dry-run] [--target <kind>] [--trust-codex-hooks]
//   node tools/install.mjs doctor    [--target <kind>]
//   node tools/install.mjs uninstall [--dry-run] [--target <kind>]
//
// --target limits the run to antigravity | claude | codex (comma-separated or repeated).
// --trust-codex-hooks (opt-in, default off) updates [hooks.state] in Codex config.toml after install/update.

import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  statSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { checkSheet, checkSheetHeaders, parseSheet } from "../skills/setup-pstack/scripts/t3-sheet.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_NAME = "t3-pstack-ja";
const CLAUDE_PLUGIN_KEY = `${PLUGIN_NAME}@${PLUGIN_NAME}`;
const PLUGIN_ITEMS = [
  ".agents",
  ".antigravity-plugin",
  ".claude-plugin",
  ".codex-plugin",
  "LICENSE",
  "LICENSE-cursor-team-kit",
  "LICENSE-thermos",
  "NOTICE.md",
  "README.md",
  "agents",
  "assets",
  "hooks",
  "hooks.json",
  "models.json",
  "skills",
];

export const TARGET_KINDS = ["antigravity", "claude", "codex"];
const INSTALL_RECEIPT = ".t3-pstack-ja-install.json";
const SEMVER_DIR_RE = /^(\d+)\.(\d+)\.(\d+)$/;

// Codex hashes every distributed file for hook trust, and repeated installs copy trees up to 5x;
// keep repository-only test suites and large corpora out of user plugin directories.
export function shouldCopyDistributedPath(srcPath) {
  const rel = relative(REPO_ROOT, resolve(srcPath)).split(sep).join("/");
  if (rel === "skills/statechart/scripts/test" || rel.startsWith("skills/statechart/scripts/test/")) {
    return false;
  }
  if (
    rel.endsWith(".test.ts") ||
    rel.endsWith(".test.mjs") ||
    rel.endsWith(".test-helper.ts") ||
    rel.endsWith("/types.compile.ts") ||
    rel.endsWith("/.prettierrc.json")
  ) {
    return false;
  }
  return true;
}

function compareSemverDesc(a, b) {
  const pa = a.match(SEMVER_DIR_RE).slice(1).map(Number);
  const pb = b.match(SEMVER_DIR_RE).slice(1).map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pb[i] - pa[i];
  }
  return 0;
}

// Keeps `currentVersion` plus at most `keepPrevious` latest prior SemVer directories
// so active sessions keep their resolved plugin root while older versions do not pile up.
export function pruneVersionCache(versionParentDir, currentVersion, keepPrevious = 1) {
  if (!existsSync(versionParentDir)) return [];
  const otherVersions = readdirSync(versionParentDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && SEMVER_DIR_RE.test(d.name) && d.name !== currentVersion)
    .map((d) => d.name)
    .sort(compareSemverDesc);
  const removed = [];
  for (const oldVer of otherVersions.slice(keepPrevious)) {
    const target = join(versionParentDir, oldVer);
    rmSync(target, { recursive: true, force: true });
    removed.push(target);
  }
  return removed;
}

// Normalizes --target values (strings, possibly comma-separated) into a validated kind list.
export function parseTargetFilter(values) {
  const kinds = values
    .flatMap((v) => String(v).split(","))
    .map((v) => v.trim())
    .filter(Boolean);
  const invalid = kinds.filter((k) => !TARGET_KINDS.includes(k));
  if (invalid.length > 0) {
    throw new Error(`unknown --target: ${invalid.join(", ")} (allowed: ${TARGET_KINDS.join(", ")})`);
  }
  if (kinds.length === 0) {
    throw new Error(`--target requires a value (allowed: ${TARGET_KINDS.join(", ")})`);
  }
  return [...new Set(kinds)];
}

function selectTargets(targets, targetFilter) {
  return Array.isArray(targetFilter) ? targets.filter((t) => targetFilter.includes(t.kind)) : targets;
}

function readPkgVersion() {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
  return pkg.version;
}

function lstatExists(p) {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function readJsonOr(filePath, fallback) {
  if (!existsSync(filePath)) return fallback;
  try {
    const raw = readFileSync(filePath, "utf8").trim();
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
}

export function resolveHomes(env = process.env) {
  const home = env.HOME || env.USERPROFILE || homedir();
  const xdgConfig = env.XDG_CONFIG_HOME || join(home, ".config");
  const claudeHome = env.CLAUDE_CONFIG_DIR || join(home, ".claude");
  const codexHome = env.CODEX_HOME || join(home, ".codex");
  const agentsHome = env.AGENTS_HOME || join(home, ".agents");
  const t3Home = env.T3CODE_HOME || join(home, ".t3");

  const antigravityTargets = [];
  const agyProvidersDir = join(t3Home, "userdata", "providers", "antigravity");
  if (existsSync(agyProvidersDir)) {
    for (const entry of readdirSync(agyProvidersDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const configDir = join(agyProvidersDir, entry.name, "config");
      if (existsSync(configDir)) {
        antigravityTargets.push(join(configDir, "plugins", PLUGIN_NAME));
      }
    }
  }

  const version = readPkgVersion();
  const targets = [];

  for (const agyTarget of antigravityTargets) {
    targets.push({ kind: "antigravity", label: "T3 Antigravity", dest: agyTarget });
  }
  if (existsSync(claudeHome)) {
    targets.push({
      kind: "claude",
      label: "Claude Code",
      claudeHome,
      dest: join(claudeHome, "plugins", "cache", PLUGIN_NAME, PLUGIN_NAME, version),
      cacheRoot: join(claudeHome, "plugins", "cache", PLUGIN_NAME),
      marketplaceDir: join(claudeHome, "plugins", "marketplaces", PLUGIN_NAME),
      knownMarketplacesPath: join(claudeHome, "plugins", "known_marketplaces.json"),
      installedPluginsPath: join(claudeHome, "plugins", "installed_plugins.json"),
      settingsPath: join(claudeHome, "settings.json"),
    });
  }
  if (existsSync(codexHome)) {
    const agentsMarketplacePath = join(agentsHome, "plugins", "marketplace.json");
    // Codex installs plugins under cache/<marketplace>/<plugin>/<version>.
    const codexMarketplaceName = readJsonOr(agentsMarketplacePath, {})?.name || "local-personal";
    const codexCacheRoot = join(codexHome, "plugins", "cache", codexMarketplaceName, PLUGIN_NAME);
    targets.push({
      kind: "codex",
      label: "Codex",
      codexHome,
      dest: join(codexCacheRoot, version),
      cacheRoot: codexCacheRoot,
      legacyCacheRoot: join(codexHome, "plugins", "cache", PLUGIN_NAME),
      marketplaceDir: join(codexHome, "plugins", "marketplaces", PLUGIN_NAME),
      agentsMarketplacePath,
      configTomlPath: join(codexHome, "config.toml"),
    });
  }

  return {
    home,
    version,
    sheetPath: join(xdgConfig, PLUGIN_NAME, "models.md"),
    // Per-parent-provider sheets; each replaces the shared sheet for that parent.
    parentSheets: [
      { label: "Claude Code", path: join(claudeHome, `${PLUGIN_NAME}-models.md`) },
      { label: "Codex", path: join(codexHome, `${PLUGIN_NAME}-models.md`) },
      { label: "Antigravity", path: join(home, ".gemini", "config", `${PLUGIN_NAME}-models.md`) },
    ],
    legacySheetPath: join(xdgConfig, "t3-pstack", "models.md"),
    targets,
  };
}

function copyPluginTree(dest, extraMeta = {}) {
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const item of PLUGIN_ITEMS) {
    const src = join(REPO_ROOT, item);
    if (!existsSync(src)) {
      throw new Error(`missing required plugin file: ${src}`);
    }
    cpSync(src, join(dest, item), { recursive: true, filter: shouldCopyDistributedPath });
  }
  writeJsonAtomic(join(dest, INSTALL_RECEIPT), {
    name: PLUGIN_NAME,
    version: readPkgVersion(),
    installedAt: new Date().toISOString(),
    source: REPO_ROOT,
    ...extraMeta,
  });
}

// --- Claude Code Registration ---
function registerClaude(t, version) {
  copyPluginTree(t.marketplaceDir);
  copyPluginTree(t.dest);
  const now = new Date().toISOString();

  const known = readJsonOr(t.knownMarketplacesPath, {});
  known[PLUGIN_NAME] = {
    source: {
      source: "directory",
      path: t.marketplaceDir,
    },
    installLocation: t.marketplaceDir,
    lastUpdated: now,
  };
  writeJsonAtomic(t.knownMarketplacesPath, known);

  const installed = readJsonOr(t.installedPluginsPath, { version: 2, plugins: {} });
  if (!installed.version) installed.version = 2;
  if (!installed.plugins || typeof installed.plugins !== "object") installed.plugins = {};
  installed.plugins[CLAUDE_PLUGIN_KEY] = [
    {
      scope: "user",
      installPath: t.dest,
      version,
      installedAt: now,
      lastUpdated: now,
    },
  ];
  writeJsonAtomic(t.installedPluginsPath, installed);

  const settings = readJsonOr(t.settingsPath, {});
  if (!settings.enabledPlugins || typeof settings.enabledPlugins !== "object") {
    settings.enabledPlugins = {};
  }
  settings.enabledPlugins[CLAUDE_PLUGIN_KEY] = true;
  writeJsonAtomic(t.settingsPath, settings);
  pruneVersionCache(dirname(t.dest), version);
}

function unregisterClaude(t) {
  let touched = false;
  if (existsSync(t.knownMarketplacesPath)) {
    const known = readJsonOr(t.knownMarketplacesPath, {});
    if (PLUGIN_NAME in known) {
      delete known[PLUGIN_NAME];
      writeJsonAtomic(t.knownMarketplacesPath, known);
      touched = true;
    }
  }
  if (existsSync(t.installedPluginsPath)) {
    const installed = readJsonOr(t.installedPluginsPath, { version: 2, plugins: {} });
    if (installed.plugins && CLAUDE_PLUGIN_KEY in installed.plugins) {
      delete installed.plugins[CLAUDE_PLUGIN_KEY];
      writeJsonAtomic(t.installedPluginsPath, installed);
      touched = true;
    }
  }
  if (existsSync(t.settingsPath)) {
    const settings = readJsonOr(t.settingsPath, {});
    if (settings.enabledPlugins && CLAUDE_PLUGIN_KEY in settings.enabledPlugins) {
      delete settings.enabledPlugins[CLAUDE_PLUGIN_KEY];
      writeJsonAtomic(t.settingsPath, settings);
      touched = true;
    }
  }
  for (const dir of [t.cacheRoot, t.marketplaceDir]) {
    if (lstatExists(dir)) {
      rmSync(dir, { recursive: true, force: true });
      touched = true;
    }
  }
  return touched;
}

function checkClaudeHealth(t) {
  const problems = [t.dest, t.marketplaceDir].flatMap((dir) => checkPluginTree(dir, "claude"));
  if (!existsSync(join(t.dest, ".claude-plugin", "plugin.json"))) {
    problems.push(`Claude キャッシュ未配置 (${t.dest})`);
  }
  if (!existsSync(join(t.marketplaceDir, ".claude-plugin", "marketplace.json"))) {
    problems.push(`Claude ローカルマーケットプレイス未配置 (${t.marketplaceDir})`);
  }
  const known = readJsonOr(t.knownMarketplacesPath, {});
  if (!known[PLUGIN_NAME]) {
    problems.push(`known_marketplaces.json に ${PLUGIN_NAME} が未登録`);
  }
  const installed = readJsonOr(t.installedPluginsPath, {});
  const entries = installed?.plugins?.[CLAUDE_PLUGIN_KEY];
  if (!Array.isArray(entries) || entries.length === 0) {
    problems.push(`installed_plugins.json に ${CLAUDE_PLUGIN_KEY} が未登録`);
  }
  if (Array.isArray(entries) && !entries.some((entry) => typeof entry.installPath === "string" && resolve(entry.installPath) === resolve(t.dest))) {
    problems.push(`installed_plugins.json の installPath が配置先と一致しない (${t.dest})`);
  }
  const settings = readJsonOr(t.settingsPath, {});
  if (settings?.enabledPlugins?.[CLAUDE_PLUGIN_KEY] !== true) {
    problems.push(`settings.json の enabledPlugins["${CLAUDE_PLUGIN_KEY}"] が有効化されていない`);
  }
  return problems;
}

// --- Codex Registration ---
const CODEX_TOML_BEGIN = `# BEGIN ${PLUGIN_NAME} managed block`;
const CODEX_TOML_END = `# END ${PLUGIN_NAME} managed block`;
const CODEX_HOOKS_LIST_HELPER = `
const { spawn } = require("node:child_process");
const readline = require("node:readline");
const cwd = process.argv[1];
const codexCmd = process.argv[2] || "codex";
const child = spawn(codexCmd, ["app-server", "--stdio"], {
  stdio: ["pipe", "pipe", "pipe"],
  shell: process.platform === "win32",
});
let stderr = "";
child.stderr.on("data", (d) => { stderr += d.toString(); });
let settled = false;
const finish = (code, out, err) => {
  if (settled) return;
  settled = true;
  clearTimeout(timer);
  try { child.kill(); } catch {}
  if (out) process.stdout.write(out);
  if (err) process.stderr.write(err);
  process.exit(code);
};
child.on("error", (err) => finish(1, "", err.message));
const timer = setTimeout(() => finish(1, "", "codex app-server hooks/list timed out\\n" + stderr), 15000);
const rl = readline.createInterface({ input: child.stdout });
const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\\n");
let sentList = false;
rl.on("line", (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.id === 1 && !sentList) {
    sentList = true;
    send({ jsonrpc: "2.0", method: "initialized", params: {} });
    send({ jsonrpc: "2.0", id: 2, method: "hooks/list", params: { cwds: [cwd] } });
  } else if (msg.id === 2) {
    if (msg.error) finish(1, "", JSON.stringify(msg.error));
    else finish(0, JSON.stringify(msg.result));
  }
});
child.on("exit", (code) => {
  finish(1, "", "codex app-server exited before hooks/list response (code=" + code + ")\\n" + stderr);
});
send({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { clientInfo: { name: "t3-pstack-ja-installer", version: "1.0" }, capabilities: { experimentalApi: true } },
});
`;

export function parseCodexHookHash(currentHash) {
  if (typeof currentHash !== "string" || !currentHash.trim()) {
    throw new Error("Codex hooks/list から有効な currentHash を取得できませんでした");
  }
  const parts = currentHash.trim().split("/");
  if (parts.length > 2 || parts.some((p) => !p)) {
    throw new Error(`想定外の Codex hook currentHash 形式です: ${currentHash}`);
  }
  return {
    trustedHash: parts[0],
    trustedContentHash: parts[1] || null,
  };
}

function updateTomlKey(lines, key, valueLiteral) {
  const keyRe = new RegExp(`^\\s*${key}\\s*=`);
  const idx = lines.findIndex((line) => keyRe.test(line));
  if (valueLiteral === null) {
    if (idx >= 0) lines.splice(idx, 1);
    return;
  }
  const nextLine = `${key} = ${valueLiteral}`;
  if (idx >= 0) {
    lines[idx] = nextLine;
  } else {
    let insertAt = 1;
    if (key === "trusted_content_hash") {
      const hashIdx = lines.findIndex((line) => /^\s*trusted_hash\s*=/.test(line));
      if (hashIdx >= 0) insertAt = hashIdx + 1;
    }
    lines.splice(insertAt, 0, nextLine);
  }
}

export function upsertCodexHookTrust(tomlText, hooks) {
  if (!Array.isArray(hooks) || hooks.length === 0) {
    throw new Error(`信頼対象の ${PLUGIN_NAME} Codex フックが見つかりませんでした`);
  }
  const sections = tomlSections(tomlText || "");
  const appended = [];
  for (const hook of hooks) {
    if (!hook || typeof hook.key !== "string" || !hook.key) {
      throw new Error("Codex hooks/list のフック定義に key がありません");
    }
    const { trustedHash, trustedContentHash } = parseCodexHookHash(hook.currentHash);
    const header = `[hooks.state.${JSON.stringify(hook.key)}]`;
    const idx = sections.findIndex((section) => section.trimStart().startsWith(header));
    if (idx >= 0) {
      const lines = sections[idx].split(/\r?\n/);
      updateTomlKey(lines, "trusted_hash", JSON.stringify(trustedHash));
      updateTomlKey(lines, "trusted_content_hash", trustedContentHash ? JSON.stringify(trustedContentHash) : null);
      sections[idx] = lines.join("\n");
    } else {
      const blockLines = [header, `trusted_hash = ${JSON.stringify(trustedHash)}`];
      if (trustedContentHash) blockLines.push(`trusted_content_hash = ${JSON.stringify(trustedContentHash)}`);
      appended.push(blockLines.join("\n"));
    }
  }
  let merged = sections.join("").trimEnd();
  if (appended.length > 0) {
    const addition = appended.join("\n\n");
    const markerIdx = merged.indexOf(CODEX_TOML_BEGIN);
    if (markerIdx >= 0) {
      const before = merged.slice(0, markerIdx).trimEnd();
      const after = merged.slice(markerIdx);
      merged = before ? `${before}\n\n${addition}\n\n${after}` : `${addition}\n\n${after}`;
    } else {
      merged = merged ? `${merged}\n\n${addition}` : addition;
    }
  }
  return `${merged}\n`;
}

export function queryCodexPluginHooks({ codexHome, cwd = REPO_ROOT, pluginId, env = process.env, codexBin = "codex" }) {
  // Codex hashes the entire distributed plugin bundle; query Codex itself instead of reimplementing its digest.
  const res = spawnSync(process.execPath, ["-e", CODEX_HOOKS_LIST_HELPER, cwd, codexBin], {
    env: { ...process.env, ...env, CODEX_HOME: codexHome },
    encoding: "utf8",
    timeout: 20000,
  });
  if (res.error) {
    throw new Error(`Codex フック情報の取得に失敗しました: ${res.error.message}`);
  }
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || "").trim();
    throw new Error(`Codex app-server hooks/list が失敗しました (exit ${res.status}): ${detail}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(res.stdout);
  } catch (err) {
    throw new Error(`Codex hooks/list 応答の JSON 解析に失敗しました: ${err.message}`);
  }
  const byKey = new Map();
  for (const entry of parsed?.data || []) {
    for (const h of entry?.hooks || []) {
      if (h?.source === "plugin" && h?.pluginId === pluginId && typeof h?.key === "string") {
        byKey.set(h.key, h);
      }
    }
  }
  return [...byKey.values()];
}

function trustCodexPluginHooks(t, { env = process.env, resolver = queryCodexPluginHooks } = {}) {
  const mktName = readJsonOr(t.agentsMarketplacePath, {})?.name || "local-personal";
  const pluginId = `${PLUGIN_NAME}@${mktName}`;
  const hooks = resolver({ codexHome: t.codexHome, cwd: REPO_ROOT, pluginId, env });
  if (!Array.isArray(hooks) || hooks.length === 0) {
    throw new Error(`Codex hooks/list から ${pluginId} のフックが検出されませんでした`);
  }
  const existing = existsSync(t.configTomlPath) ? readFileSync(t.configTomlPath, "utf8") : "";
  const updated = upsertCodexHookTrust(existing, hooks);
  writeFileSync(t.configTomlPath, updated, "utf8");
  return hooks;
}

// Preserve host-written tables inside our markers; only plugin enablement is ours.
function tomlSections(text) {
  return text.split(/(?=^\s*\[[^\n]+\]\s*(?:#.*)?$)/m);
}

function stripManagedTomlBlock(tomlText, uninstall = false) {
  const cleaned = tomlText.replace(
    /# BEGIN t3-pstack-ja managed block\r?\n([\s\S]*?)# END t3-pstack-ja managed block/g,
    (_, body) => tomlSections(body).filter((section) =>
      !/^\s*\[plugins\."t3-pstack-ja@/.test(section)).join(""),
  );
  return (uninstall ? tomlSections(cleaned).filter((section) =>
    !/^\s*\[hooks\.state\."t3-pstack-ja@/.test(section)).join("") : cleaned).trim();
}

function codexRemovalDirs(t) {
  const cache = join(t.codexHome, "plugins", "cache");
  const dirs = [t.cacheRoot, t.legacyCacheRoot, t.marketplaceDir];
  if (existsSync(cache)) {
    for (const entry of readdirSync(cache, { withFileTypes: true })) {
      if (entry.isDirectory()) dirs.push(join(cache, entry.name, PLUGIN_NAME));
    }
  }
  return [...new Set(dirs)].filter(lstatExists);
}

function checkPluginTree(dir, kind) {
  const problems = [];
  const manifest = join(dir, `.${kind}-plugin`, "plugin.json");
  if (!readJsonOr(manifest, null)) problems.push(`プラグインマニフェストが読めない (${manifest})`);
  for (const name of ["hooks", "skills"]) {
    try {
      if (statSync(join(dir, name)).isDirectory()) continue;
    } catch {}
    problems.push(`ディレクトリ未配置 (${join(dir, name)})`);
  }
  return problems;
}

// Codex resolves local marketplace sources relative to the marketplace root (the
// directory that contains `.agents/`) and rejects paths that do not start with `./`.
export function codexMarketplaceSourcePath(agentsMarketplacePath, marketplaceDir) {
  const root = dirname(dirname(dirname(agentsMarketplacePath)));
  const rel = relative(root, marketplaceDir).split(sep).join("/");
  if (rel === "" || rel === ".." || rel.startsWith("../") || resolve(root, rel) !== resolve(marketplaceDir)) {
    throw new Error(`Codex のマーケットプレイス配置 (${marketplaceDir}) がマーケットプレイスルート (${root}) の外にあるため登録できません`);
  }
  return `./${rel}`;
}

function registerCodex(t, version) {
  const sourcePath = codexMarketplaceSourcePath(t.agentsMarketplacePath, t.marketplaceDir);
  if (lstatExists(t.legacyCacheRoot)) rmSync(t.legacyCacheRoot, { recursive: true, force: true });
  copyPluginTree(t.marketplaceDir);
  copyPluginTree(t.dest);

  const mkt = readJsonOr(t.agentsMarketplacePath, {
    name: "local-personal",
    interface: { displayName: "Local Personal Plugins" },
    plugins: [],
  });
  if (!mkt.name) mkt.name = "local-personal";
  if (!Array.isArray(mkt.plugins)) mkt.plugins = [];

  const entry = {
    name: PLUGIN_NAME,
    source: {
      source: "local",
      path: sourcePath,
    },
    policy: {
      installation: "AVAILABLE",
      authentication: "ON_INSTALL",
    },
  };
  const idx = mkt.plugins.findIndex((p) => p?.name === PLUGIN_NAME);
  if (idx >= 0) mkt.plugins[idx] = entry;
  else mkt.plugins.push(entry);
  writeJsonAtomic(t.agentsMarketplacePath, mkt);

  const pluginKey = `${PLUGIN_NAME}@${mkt.name}`;
  const existingToml = existsSync(t.configTomlPath) ? readFileSync(t.configTomlPath, "utf8") : "";
  const cleaned = stripManagedTomlBlock(existingToml);
  const block = `${CODEX_TOML_BEGIN}\n[plugins."${pluginKey}"]\nenabled = true\n${CODEX_TOML_END}`;
  const nextToml = cleaned ? `${cleaned}\n\n${block}\n` : `${block}\n`;
  mkdirSync(dirname(t.configTomlPath), { recursive: true });
  writeFileSync(t.configTomlPath, nextToml, "utf8");
  pruneVersionCache(dirname(t.dest), version);
}

function unregisterCodex(t) {
  let touched = false;
  if (existsSync(t.agentsMarketplacePath)) {
    const mkt = readJsonOr(t.agentsMarketplacePath, null);
    if (mkt && Array.isArray(mkt.plugins)) {
      const before = mkt.plugins.length;
      mkt.plugins = mkt.plugins.filter((p) => p?.name !== PLUGIN_NAME);
      if (mkt.plugins.length !== before) {
        writeJsonAtomic(t.agentsMarketplacePath, mkt);
        touched = true;
      }
    }
  }
  if (existsSync(t.configTomlPath)) {
    const existing = readFileSync(t.configTomlPath, "utf8");
    const cleaned = stripManagedTomlBlock(existing, true);
    if (cleaned !== existing.trim()) {
      writeFileSync(t.configTomlPath, cleaned ? `${cleaned}\n` : "", "utf8");
      touched = true;
    }
  }
  for (const dir of codexRemovalDirs(t)) {
    if (lstatExists(dir)) {
      rmSync(dir, { recursive: true, force: true });
      touched = true;
    }
  }
  return touched;
}

function checkCodexHealth(t) {
  const problems = [t.dest, t.marketplaceDir].flatMap((dir) => checkPluginTree(dir, "codex"));
  if (!existsSync(join(t.dest, ".codex-plugin", "plugin.json"))) {
    problems.push(`Codex キャッシュ未配置 (${t.dest})`);
  }
  if (!existsSync(join(t.marketplaceDir, ".codex-plugin", "plugin.json"))) {
    problems.push(`Codex ローカルマーケットプレイス未配置 (${t.marketplaceDir})`);
  }
  const mkt = readJsonOr(t.agentsMarketplacePath, null);
  const entry = Array.isArray(mkt?.plugins) ? mkt.plugins.find((p) => p?.name === PLUGIN_NAME) : null;
  if (!entry) {
    problems.push(`${t.agentsMarketplacePath} に ${PLUGIN_NAME} が未登録`);
  } else if (typeof entry.source?.path !== "string" || !entry.source.path.startsWith("./") ||
    resolve(dirname(dirname(dirname(t.agentsMarketplacePath))), entry.source.path) !== resolve(t.marketplaceDir)) {
    problems.push(`${t.agentsMarketplacePath} の ${PLUGIN_NAME} の source.path が配置先と一致しない、または \`./\` 始まりでない（Codex が読み込めない）`);
  }
  const mktName = mkt?.name || "local-personal";
  const expectedSection = `[plugins."${PLUGIN_NAME}@${mktName}"]`;
  const toml = existsSync(t.configTomlPath) ? readFileSync(t.configTomlPath, "utf8") : "";
  const section = tomlSections(toml).find((part) => part.trimStart().startsWith(expectedSection));
  if (!section || !/^enabled\s*=\s*true\s*(?:#.*)?$/m.test(section)) {
    problems.push(`${t.configTomlPath} で ${expectedSection} が有効化されていない`);
  }
  return problems;
}

// Claude/Codex cache dirs are versioned, so read the receipt from the stable marketplace copy.
function checkInstalledVersion(t, repoVersion) {
  const dir = t.marketplaceDir || t.dest;
  const receiptPath = join(dir, INSTALL_RECEIPT);
  if (!existsSync(receiptPath) && !lstatExists(dir)) return [];
  const installedVersion = readJsonOr(receiptPath, {})?.version;
  if (installedVersion === repoVersion) return [];
  const shown = installedVersion ? `v${installedVersion}` : "v(不明)";
  return [`インストール済み ${shown} != リポジトリ v${repoVersion}（node tools/install.mjs update で更新してください）`];
}

// --- Public CLI Operations ---
export function runInstall({
  env = process.env,
  dryRun = false,
  log = console.log,
  targetFilter = null,
  trustCodexHooks = false,
  codexHookResolver = queryCodexPluginHooks,
} = {}) {
  const homes = resolveHomes(env);
  const { version, sheetPath, legacySheetPath } = homes;
  const targets = selectTargets(homes.targets, targetFilter);
  if (targets.length === 0) {
    log(
      targetFilter
        ? `指定ターゲット（${targetFilter.join(", ")}）の対象ホームが検出されませんでした。`
        : "検出された対象ホームがありません（~/.t3, ~/.claude, ~/.codex のいずれも未作成）。",
    );
    return { installed: [], dryRun };
  }
  for (const t of targets) {
    if (t.kind === "codex") codexMarketplaceSourcePath(t.agentsMarketplacePath, t.marketplaceDir);
  }
  const installed = [];
  for (const t of targets) {
    if (dryRun) {
      log(`[dry-run] install (${t.label}): ${t.dest}`);
      if (t.kind === "codex" && trustCodexHooks) {
        log(`[dry-run] trust hooks (${t.label}): ${t.configTomlPath}`);
      }
    } else {
      if (t.kind === "antigravity") {
        copyPluginTree(t.dest);
      } else if (t.kind === "claude") {
        registerClaude(t, version);
      } else if (t.kind === "codex") {
        registerCodex(t, version);
      }
      log(`installed (${t.label}): ${t.dest}`);
      if (t.kind === "codex" && trustCodexHooks) {
        const trusted = trustCodexPluginHooks(t, { env, resolver: codexHookResolver });
        log(`trusted hooks (${t.label}): ${trusted.length} hook(s) in ${t.configTomlPath}`);
      }
    }
    installed.push(t.dest);
  }
  if (!existsSync(sheetPath)) {
    if (existsSync(legacySheetPath)) {
      log(
        `ヒント: モデル設定シートが未作成です（${sheetPath}）。既存の ${legacySheetPath} から設定を引き継ぐには T3 Code で /t3-pstack-ja:setup-pstack を実行してください。`,
      );
    } else {
      log(
        `ヒント: 初回利用時に T3 Code で /t3-pstack-ja:setup-pstack を実行するとモデル設定シート（${sheetPath}）を作成できます。`,
      );
    }
  }
  return { installed, dryRun };
}

export function runUninstall({ env = process.env, dryRun = false, log = console.log, targetFilter = null } = {}) {
  const targets = selectTargets(resolveHomes(env).targets, targetFilter);
  const removed = [];
  for (const t of targets) {
    const dirs = t.kind === "codex" ? codexRemovalDirs(t)
      : (t.kind === "claude" ? [t.cacheRoot, t.marketplaceDir] : [t.dest]).filter(lstatExists);
    const registrations = [];
    if (t.kind === "codex") {
      const plugins = readJsonOr(t.agentsMarketplacePath, {})?.plugins;
      if (Array.isArray(plugins) && plugins.some((p) => p?.name === PLUGIN_NAME)) {
        registrations.push(t.agentsMarketplacePath);
      }
      if (existsSync(t.configTomlPath)) {
        const text = readFileSync(t.configTomlPath, "utf8");
        if (stripManagedTomlBlock(text, true) !== text.trim()) registrations.push(t.configTomlPath);
      }
    } else if (t.kind === "claude") {
      if (PLUGIN_NAME in readJsonOr(t.knownMarketplacesPath, {})) registrations.push(t.knownMarketplacesPath);
      if (CLAUDE_PLUGIN_KEY in (readJsonOr(t.installedPluginsPath, {})?.plugins || {})) registrations.push(t.installedPluginsPath);
      if (CLAUDE_PLUGIN_KEY in (readJsonOr(t.settingsPath, {})?.enabledPlugins || {})) registrations.push(t.settingsPath);
    }
    if (dryRun) {
      for (const path of [...dirs, ...registrations.filter(existsSync)]) {
        log(`[dry-run] remove/update (${t.label}): ${path}`);
      }
      if (dirs.length || registrations.some(existsSync)) removed.push(t.cacheRoot || t.dest);
      continue;
    }

    let didRemove = false;
    if (t.kind === "antigravity") {
      if (lstatExists(t.dest)) {
        rmSync(t.dest, { recursive: true, force: true });
        didRemove = true;
      }
    } else if (t.kind === "claude") {
      didRemove = unregisterClaude(t);
    } else if (t.kind === "codex") {
      didRemove = unregisterCodex(t);
    }

    if (didRemove) {
      const labelPath = t.cacheRoot || t.dest;
      log(`removed (${t.label}): ${labelPath}`);
      removed.push(labelPath);
    }
  }
  if (removed.length === 0) {
    log("アンインストール対象の t3-pstack-ja 設定・コピーは見つかりませんでした。");
  }
  return { removed, dryRun };
}

export function runDoctor({ env = process.env, log = console.log, targetFilter = null } = {}) {
  const homes = resolveHomes(env);
  const { sheetPath, version } = homes;
  const targets = selectTargets(homes.targets, targetFilter);
  const issues = [];
  log(`=== ${PLUGIN_NAME} doctor (v${version}) ===`);
  if (targets.length === 0) {
    log("対象ホーム: 検出なし");
    issues.push("対象ホームが1つも検出されませんでした");
  } else {
    for (const t of targets) {
      let problems = t.kind === "antigravity" ? checkPluginTree(t.dest, "antigravity") : [];
      if (t.kind === "antigravity") {
        if (!existsSync(join(t.dest, ".antigravity-plugin", "plugin.json"))) {
          problems.push(`Antigravity プラグイン未配置 (${t.dest})`);
        }
      } else if (t.kind === "claude") {
        problems = checkClaudeHealth(t);
      } else if (t.kind === "codex") {
        problems = checkCodexHealth(t);
      }
      problems.push(...checkInstalledVersion(t, version));

      if (problems.length === 0) {
        log(`- ${t.label}: OK (${t.dest})`);
      } else {
        log(`- ${t.label}: NG (${problems.join("; ")})`);
        issues.push(...problems);
      }
    }
  }

  const modelsJson = JSON.parse(readFileSync(join(REPO_ROOT, "models.json"), "utf8"));
  const checkSheetFile = (title, path) => {
    const raw = readFileSync(path, "utf8");
    const parsed = parseSheet(raw);
    const problems = checkSheet(parsed, {
      roles: modelsJson.roles,
      defaults: modelsJson.tiers,
      catalog: null,
      retired: modelsJson.retired,
    });
    if (problems.length > 0) {
      log(`${title} (${path}): 文法エラー ${problems.length} 件`);
      for (const p of problems) {
        log(`  ! ${p}`);
        issues.push(`${path}: ${p}`);
      }
    } else {
      log(`${title} (${path}): 文法 OK (${parsed.length} 行)`);
      const headerWarnings = checkSheetHeaders(raw);
      if (headerWarnings.length > 0) {
        log(`  ヒント: ヘッダ不足または形式不正（${headerWarnings.join("; ")}）。/t3-pstack-ja:setup-pstack の再実行を推奨します。`);
      }
    }
  };

  if (existsSync(sheetPath)) {
    checkSheetFile("モデルシート（共通）", sheetPath);
  } else {
    log(`モデルシート（共通） (${sheetPath}): 未作成（スキル既定値を使用）`);
  }
  for (const { label, path } of homes.parentSheets) {
    if (!existsSync(path)) continue;
    const linked = lstatSync(path).isSymbolicLink() && existsSync(sheetPath) && realpathSync(path) === realpathSync(sheetPath);
    if (linked) {
      log(`モデルシート（親 ${label}） (${path}): 共通シートへのリンク`);
    } else {
      checkSheetFile(`モデルシート（親 ${label}、共通より優先）`, path);
    }
  }

  return { ok: issues.length === 0, issues };
}

const invoked = process.argv[1] && existsSync(process.argv[1]) ? resolve(process.argv[1]) : null;
if (invoked === fileURLToPath(import.meta.url)) {
  const usage = `usage: t3-pstack-ja <install|update|doctor|uninstall> [--dry-run] [--target <${TARGET_KINDS.join("|")}>] [--trust-codex-hooks]`;
  const args = process.argv.slice(2);
  let dryRun = false;
  let trustCodexHooks = false;
  const targetValues = [];
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--dry-run") dryRun = true;
    else if (a === "--trust-codex-hooks") trustCodexHooks = true;
    else if (a === "--target") {
      const v = args[i + 1];
      if (!v || v.startsWith("-")) {
        console.error(`ERROR: --target requires a value\n${usage}`);
        process.exit(2);
      }
      targetValues.push(v);
      i++;
    } else if (a.startsWith("--target=")) targetValues.push(a.slice("--target=".length));
    else if (a.startsWith("-")) {
      console.error(`ERROR: unknown option ${a}\n${usage}`);
      process.exit(2);
    } else positional.push(a);
  }
  let targetFilter = null;
  if (targetValues.length > 0) {
    try {
      targetFilter = parseTargetFilter(targetValues);
    } catch (err) {
      console.error(`ERROR: ${err.message}`);
      process.exit(2);
    }
  }
  const cmd = positional[0] || "doctor";

  if (trustCodexHooks && cmd !== "install" && cmd !== "update") {
    console.error(`ERROR: --trust-codex-hooks is only supported with install or update\n${usage}`);
    process.exit(2);
  }

  if (cmd === "install" || cmd === "update") {
    runInstall({ dryRun, targetFilter, trustCodexHooks });
  } else if (cmd === "uninstall") {
    runUninstall({ dryRun, targetFilter });
  } else if (cmd === "doctor") {
    const res = runDoctor({ targetFilter });
    if (!res.ok) process.exit(1);
  } else {
    console.error(usage);
    process.exit(2);
  }
}
