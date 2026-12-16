#!/usr/bin/env node
// Bump the plugin version across every manifest in one step, then rebuild docs and validate.
//
// Usage:
//   node scripts/bump-version.mjs <patch|minor|major|X.Y.Z> [--dry-run] [--no-docs]
//   npm run version:bump -- patch

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

// Every location that must carry the same version. `paths` are JSON key paths; "plugins[]" fans out.
export const VERSION_TARGETS = [
  { file: "package.json", paths: [["version"]] },
  { file: ".antigravity-plugin/plugin.json", paths: [["version"]] },
  { file: ".claude-plugin/plugin.json", paths: [["version"]] },
  { file: ".claude-plugin/marketplace.json", paths: [["version"], ["plugins[]", "version"]] },
  { file: ".codex-plugin/plugin.json", paths: [["version"]] },
];

export function parseSemver(value) {
  const m = typeof value === "string" ? value.match(SEMVER_RE) : null;
  if (!m) throw new Error(`invalid SemVer (expected X.Y.Z): ${JSON.stringify(value)}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

export function computeNextVersion(current, spec) {
  const [major, minor, patch] = parseSemver(current);
  if (spec === "patch") return `${major}.${minor}.${patch + 1}`;
  if (spec === "minor") return `${major}.${minor + 1}.0`;
  if (spec === "major") return `${major + 1}.0.0`;
  parseSemver(spec);
  if (compareSemver(spec, current) <= 0) {
    throw new Error(`explicit version ${spec} must be greater than current ${current}`);
  }
  return spec;
}

function setVersion(obj, path, version, label) {
  const [head, ...rest] = path;
  if (head === "plugins[]") {
    if (!Array.isArray(obj.plugins)) throw new Error(`${label}: "plugins" must be an array`);
    for (const entry of obj.plugins) setVersion(entry, rest, version, label);
    return;
  }
  if (rest.length === 0) {
    obj[head] = version;
    return;
  }
  setVersion(obj[head], rest, version, label);
}

// Returns { from, to, files }. Writes manifests unless dryRun. Docs/validation are CLI concerns.
export function bumpVersion({ root = ROOT, spec, dryRun = false } = {}) {
  if (!spec) throw new Error("missing bump spec: patch | minor | major | X.Y.Z");
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const from = pkg.version;
  const to = computeNextVersion(from, spec);

  const updates = VERSION_TARGETS.map(({ file, paths }) => {
    const full = join(root, file);
    if (!existsSync(full)) throw new Error(`missing manifest: ${file}`);
    const data = JSON.parse(readFileSync(full, "utf8"));
    for (const p of paths) setVersion(data, p, to, file);
    return { file, full, data };
  });

  if (!dryRun) {
    for (const { full, data } of updates) {
      writeFileSync(full, JSON.stringify(data, null, 2) + "\n", "utf8");
    }
  }
  return { from, to, files: updates.map((u) => u.file) };
}

const invoked = process.argv[1] && existsSync(process.argv[1]) ? resolve(process.argv[1]) : null;
if (invoked === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const noDocs = args.includes("--no-docs");
  const unknown = args.filter((a) => a.startsWith("-") && a !== "--dry-run" && a !== "--no-docs");
  const positional = args.filter((a) => !a.startsWith("-"));
  if (unknown.length > 0 || positional.length !== 1) {
    console.error("usage: node scripts/bump-version.mjs <patch|minor|major|X.Y.Z> [--dry-run] [--no-docs]");
    process.exit(2);
  }

  let result;
  try {
    result = bumpVersion({ spec: positional[0], dryRun });
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }

  const prefix = dryRun ? "[dry-run] " : "";
  console.log(`${prefix}version: ${result.from} -> ${result.to}`);
  for (const f of result.files) console.log(`${prefix}  update ${f}`);

  if (dryRun) {
    console.log(`${prefix}  ${noDocs ? "skip" : "rebuild"} docs/index.html`);
    process.exit(0);
  }

  if (!noDocs) {
    execFileSync(process.execPath, [join(ROOT, "scripts", "build-docs.mjs")], { stdio: "inherit" });
  }
  const { validateRepository } = await import("./validate.mjs");
  const errors = validateRepository(ROOT);
  if (errors.length > 0) {
    for (const e of errors) console.error(`ERROR: ${e}`);
    process.exit(1);
  }
  console.log(`ok: bumped to v${result.to} and validated.`);
}
