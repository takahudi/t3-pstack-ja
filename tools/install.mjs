#!/usr/bin/env node
// t3-pstack-ja installer / doctor / uninstaller CLI (Node.js >= 20, zero external dependencies).
// Commands:
//   node tools/install.mjs install [--dry-run]
//   node tools/install.mjs update  [--dry-run]
//   node tools/install.mjs doctor
//   node tools/install.mjs uninstall [--dry-run]

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkSheet, parseSheet } from "../skills/setup-pstack/scripts/t3-sheet.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_NAME = "t3-pstack-ja";
const PLUGIN_ITEMS = [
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

function readPkgVersion() {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
  return pkg.version;
}

export function resolveHomes(env = process.env) {
  const home = env.HOME || env.USERPROFILE || homedir();
  const xdgConfig = env.XDG_CONFIG_HOME || join(home, ".config");
  const claudeHome = env.CLAUDE_CONFIG_DIR || join(home, ".claude");
  const codexHome = env.CODEX_HOME || join(home, ".codex");
  const t3Home = env.T3CODE_HOME || join(home, ".t3");
  const kiroHome = env.KIRO_HOME || join(home, ".kiro");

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
      label: "Claude Code cache",
      dest: join(claudeHome, "plugins", "cache", PLUGIN_NAME, PLUGIN_NAME, version),
      rootDir: join(claudeHome, "plugins", "cache", PLUGIN_NAME),
    });
  }
  if (existsSync(codexHome)) {
    targets.push({
      kind: "codex",
      label: "Codex cache",
      dest: join(codexHome, "plugins", "cache", PLUGIN_NAME, PLUGIN_NAME, version),
      rootDir: join(codexHome, "plugins", "cache", PLUGIN_NAME),
    });
  }
  if (existsSync(kiroHome)) {
    targets.push({
      kind: "kiro",
      label: "Kiro",
      dest: join(kiroHome, PLUGIN_NAME),
      skillsDir: join(kiroHome, "skills"),
    });
  }

  return {
    home,
    sheetPath: join(xdgConfig, PLUGIN_NAME, "models.md"),
    legacySheetPath: join(xdgConfig, "t3-pstack", "models.md"),
    targets,
  };
}

function copyPluginTree(dest) {
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const item of PLUGIN_ITEMS) {
    const src = join(REPO_ROOT, item);
    if (!existsSync(src)) {
      throw new Error(`missing required plugin file: ${src}`);
    }
    cpSync(src, join(dest, item), { recursive: true });
  }
  writeFileSync(
    join(dest, ".t3-pstack-ja-install.json"),
    JSON.stringify(
      {
        name: PLUGIN_NAME,
        version: readPkgVersion(),
        installedAt: new Date().toISOString(),
        source: REPO_ROOT,
      },
      null,
      2,
    ) + "\n",
  );
}

function syncKiroSkillLinks(pluginDest, kiroSkillsDir) {
  mkdirSync(kiroSkillsDir, { recursive: true });
  const skillsRoot = join(pluginDest, "skills");
  for (const entry of readdirSync(skillsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const linkPath = join(kiroSkillsDir, entry.name);
    const targetPath = join(skillsRoot, entry.name);
    if (existsSync(linkPath)) {
      const st = lstatSync(linkPath);
      if (!st.isSymbolicLink()) continue;
      rmSync(linkPath, { force: true });
    }
    symlinkSync(targetPath, linkPath, "dir");
  }
}

function removeKiroSkillLinks(pluginDest, kiroSkillsDir) {
  if (!existsSync(kiroSkillsDir)) return;
  const prefix = join(pluginDest, "skills");
  for (const entry of readdirSync(kiroSkillsDir)) {
    const linkPath = join(kiroSkillsDir, entry);
    try {
      const st = lstatSync(linkPath);
      if (st.isSymbolicLink() && resolve(dirname(linkPath), readFileSyncLinkSafe(linkPath)).startsWith(prefix)) {
        rmSync(linkPath, { force: true });
      }
    } catch {
      // ignore broken links
    }
  }
}

import { readlinkSync } from "node:fs";
function readFileSyncLinkSafe(p) {
  return readlinkSync(p);
}

export function runInstall({ env = process.env, dryRun = false, log = console.log } = {}) {
  const { targets, sheetPath, legacySheetPath } = resolveHomes(env);
  if (targets.length === 0) {
    log("検出された対象ホームがありません（~/.t3, ~/.claude, ~/.codex, ~/.kiro のいずれも未作成）。");
    return { installed: [], dryRun };
  }
  const installed = [];
  for (const t of targets) {
    if (dryRun) {
      log(`[dry-run] install (${t.label}): ${t.dest}`);
    } else {
      copyPluginTree(t.dest);
      if (t.kind === "kiro" && t.skillsDir) {
        syncKiroSkillLinks(t.dest, t.skillsDir);
      }
      log(`installed (${t.label}): ${t.dest}`);
    }
    installed.push(t.dest);
  }
  if (!existsSync(sheetPath)) {
    if (existsSync(legacySheetPath)) {
      log(`ヒント: モデル設定シートが未作成です（${sheetPath}）。既存の ${legacySheetPath} から設定を引き継ぐには T3 Code で /t3-pstack-ja:setup-pstack を実行するか、ファイルをコピーしてください。`);
    } else {
      log(`ヒント: 初回利用時に T3 Code で /t3-pstack-ja:setup-pstack を実行するとモデル設定シート（${sheetPath}）を作成できます。`);
    }
  }
  return { installed, dryRun };
}

export function runUninstall({ env = process.env, dryRun = false, log = console.log } = {}) {
  const { targets } = resolveHomes(env);
  const removed = [];
  for (const t of targets) {
    const dirToRemove = t.rootDir || t.dest;
    if (!existsSync(dirToRemove)) continue;
    if (dryRun) {
      log(`[dry-run] remove (${t.label}): ${dirToRemove}`);
    } else {
      if (t.kind === "kiro" && t.skillsDir) {
        removeKiroSkillLinks(t.dest, t.skillsDir);
      }
      rmSync(dirToRemove, { recursive: true, force: true });
      log(`removed (${t.label}): ${dirToRemove}`);
    }
    removed.push(dirToRemove);
  }
  if (removed.length === 0) {
    log("アンインストール対象の t3-pstack-ja コピーは見つかりませんでした。");
  }
  return { removed, dryRun };
}

export function runDoctor({ env = process.env, log = console.log } = {}) {
  const { targets, sheetPath } = resolveHomes(env);
  const issues = [];
  log(`=== ${PLUGIN_NAME} doctor (v${readPkgVersion()}) ===`);
  if (targets.length === 0) {
    log("対象ホーム: 検出なし");
  } else {
    for (const t of targets) {
      const ok = existsSync(join(t.dest, ".claude-plugin", "plugin.json"));
      log(`- ${t.label}: ${ok ? "installed" : "not installed"} (${t.dest})`);
    }
  }

  if (existsSync(sheetPath)) {
    const modelsJson = JSON.parse(readFileSync(join(REPO_ROOT, "models.json"), "utf8"));
    const parsed = parseSheet(readFileSync(sheetPath, "utf8"));
    const problems = checkSheet(parsed, {
      roles: modelsJson.roles,
      defaults: modelsJson.tiers,
      catalog: null,
      retired: modelsJson.retired,
    });
    if (problems.length > 0) {
      log(`モデルシート (${sheetPath}): 文法エラー ${problems.length} 件`);
      for (const p of problems) {
        log(`  ! ${p}`);
        issues.push(p);
      }
    } else {
      log(`モデルシート (${sheetPath}): 文法 OK (${parsed.length} 行)`);
    }
  } else {
    log(`モデルシート (${sheetPath}): 未作成（スキル既定値を使用）`);
  }

  return { ok: issues.length === 0, issues };
}

const invoked = process.argv[1] && existsSync(process.argv[1]) ? resolve(process.argv[1]) : null;
if (invoked === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const cmd = args.find((a) => !a.startsWith("-")) || "doctor";

  if (cmd === "install" || cmd === "update") {
    runInstall({ dryRun });
  } else if (cmd === "uninstall") {
    runUninstall({ dryRun });
  } else if (cmd === "doctor") {
    const res = runDoctor();
    if (!res.ok) process.exit(1);
  } else {
    console.error("usage: t3-pstack-ja <install|update|doctor|uninstall> [--dry-run]");
    process.exit(2);
  }
}
