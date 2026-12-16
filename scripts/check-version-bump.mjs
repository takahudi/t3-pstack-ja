#!/usr/bin/env node
// PR gate: when distributed plugin files change, package.json version must increase vs. the base ref.
//
// Usage:
//   node scripts/check-version-bump.mjs [--base <git-ref>] [--head <git-ref>]
//   (defaults: --base origin/main --head HEAD)

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compareSemver } from "./bump-version.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Paths copied into user installs. A change here ships to users and needs a version bump.
// Entries ending in "/" are directory prefixes; others are exact file paths.
export const DISTRIBUTED_PATHS = [
  "skills/",
  "agents/",
  "hooks/",
  "hooks.json",
  "models.json",
  "assets/",
  ".agents/",
  ".antigravity-plugin/",
  ".claude-plugin/",
  ".codex-plugin/",
  "tools/install.mjs",
];

export function isDistributedPath(file) {
  return DISTRIBUTED_PATHS.some((p) => (p.endsWith("/") ? file.startsWith(p) : file === p));
}

// Pure decision function. Returns { ok, distributedChanges, message }.
export function evaluateVersionBump({ baseVersion, headVersion, changedFiles }) {
  const distributedChanges = changedFiles.filter(isDistributedPath);
  const cmp = compareSemver(headVersion, baseVersion);
  if (cmp < 0) {
    return {
      ok: false,
      distributedChanges,
      message: `version downgrade is not allowed: ${baseVersion} -> ${headVersion}`,
    };
  }
  if (distributedChanges.length > 0 && cmp === 0) {
    const listed = distributedChanges.slice(0, 10).map((f) => `  - ${f}`).join("\n");
    const more = distributedChanges.length > 10 ? `\n  ... (+${distributedChanges.length - 10} more)` : "";
    return {
      ok: false,
      distributedChanges,
      message:
        `distributed plugin files changed but version stayed at ${headVersion}:\n${listed}${more}\n` +
        "fix: npm run version:bump -- patch   (or minor / major)",
    };
  }
  if (cmp > 0) {
    return { ok: true, distributedChanges, message: `ok: version bumped ${baseVersion} -> ${headVersion}` };
  }
  return { ok: true, distributedChanges, message: `ok: no distributed changes; version stays at ${headVersion}` };
}

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function readVersionAt(ref) {
  return JSON.parse(git(["show", `${ref}:package.json`])).version;
}

function parseArgs(argv) {
  const opts = { base: "origin/main", head: "HEAD" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if ((a === "--base" || a === "--head") && argv[i + 1] && !argv[i + 1].startsWith("--")) {
      opts[a.slice(2)] = argv[++i];
    } else if (a.startsWith("--base=") || a.startsWith("--head=")) {
      const [k, v] = a.slice(2).split("=");
      opts[k] = v;
    } else {
      throw new Error(`unknown or incomplete argument: ${a}`);
    }
  }
  return opts;
}

const invoked = process.argv[1] && existsSync(process.argv[1]) ? resolve(process.argv[1]) : null;
if (invoked === fileURLToPath(import.meta.url)) {
  let result;
  try {
    const { base, head } = parseArgs(process.argv.slice(2));
    const changedFiles = git(["diff", "--name-only", `${base}...${head}`]).split("\n").filter(Boolean);
    result = evaluateVersionBump({
      baseVersion: readVersionAt(base),
      headVersion: readVersionAt(head),
      changedFiles,
    });
  } catch (err) {
    const detail = err.stderr ? String(err.stderr).trim() : err.message;
    console.error(`ERROR: ${detail}`);
    process.exit(2);
  }
  if (result.ok) {
    console.log(result.message);
  } else {
    console.error(`ERROR: ${result.message}`);
    process.exit(1);
  }
}
