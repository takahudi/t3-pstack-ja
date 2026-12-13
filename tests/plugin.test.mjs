import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { validateRepository } from "../scripts/validate.mjs";
import { checkSheet, family, panelFamilies, parseEntry, parseSheet } from "../skills/setup-pstack/scripts/t3-sheet.mjs";
import { runDoctor, runInstall, runUninstall } from "../tools/install.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("repository passes full structural validation", () => {
  const errors = validateRepository(ROOT);
  assert.deepEqual(errors, [], `Validation errors:\n${errors.join("\n")}`);
});

test("t3-sheet.mjs parses user model sheet and checks panel family diversity", () => {
  const modelsJson = JSON.parse(readFileSync(join(ROOT, "models.json"), "utf8"));
  const sampleSheet = `# defaults: 3
# budget: medium (high)
feature, refactoring: claudeAgent/claude-opus-5-5 effort=medium
bug-fix: codex/gpt-6.1-sol reasoningEffort=medium
perf-issue: codex/gpt-6.1-sol reasoningEffort=medium
hillclimb: claudeAgent/claude-opus-5-5 effort=high
judgment and prose: inherit-parent
arena runners: claudeAgent/claude-opus-5-5 effort=high, codex/gpt-6.1-sol reasoningEffort=high
arena cross-judge pool: claudeAgent/claude-opus-5-5 effort=high, codex/gpt-6.1-sol reasoningEffort=high
swarm workers: claudeAgent/claude-sonnet-5-5 effort=medium
interrogate reviewers: claudeAgent/claude-opus-5-5 effort=medium, codex/gpt-6.1-sol reasoningEffort=medium
session hook: on
`;
  const parsed = parseSheet(sampleSheet);
  const problems = checkSheet(parsed, {
    roles: modelsJson.roles,
    defaults: modelsJson.tiers,
    catalog: null,
    retired: modelsJson.retired,
  });
  assert.deepEqual(problems, []);
  assert.equal(family("claude-fable-5-2"), "claude-fable");
  assert.equal(family("openrouter/claude-opus-5-5"), "claude");
  assert.deepEqual(
    [...panelFamilies([parseEntry("claudeAgent/claude-opus-5-5"), parseEntry("codex/gpt-6.1-sol")])],
    ["claude", "gpt"],
  );
});

test("session-start.sh injects valid JSON on Antigravity T3 and stays silent when off or non-T3", () => {
  const tmp = mkdtempSync(join(tmpdir(), "t3-pstack-ja-hook-"));
  try {
    const xdg = join(tmp, "config");
    mkdirSync(join(xdg, "t3-pstack-ja"), { recursive: true });
    writeFileSync(
      join(xdg, "t3-pstack-ja", "models.md"),
      "# defaults: 3\n# budget: medium (high)\nfeature, refactoring: claudeAgent/claude-opus-5-5 effort=medium\nsession hook: on\n",
    );

    const hookScript = join(ROOT, "hooks", "session-start.sh");

    // 1. Non-T3 session -> returns empty JSON object {}
    const nonT3 = execFileSync("sh", [hookScript, "antigravity"], {
      env: {
        PATH: process.env.PATH,
        HOME: tmp,
        XDG_CONFIG_HOME: xdg,
        PLUGIN_ROOT: ROOT,
      },
      encoding: "utf8",
    });
    assert.deepEqual(JSON.parse(nonT3), {});

    // 2. T3 Antigravity session -> returns injectSteps JSON with Japanese context & model sheet
    const activeT3 = execFileSync("sh", [hookScript, "antigravity"], {
      env: {
        PATH: process.env.PATH,
        HOME: tmp,
        XDG_CONFIG_HOME: xdg,
        PLUGIN_ROOT: ROOT,
        GEMINI_HOME: "/tmp/userdata/providers/antigravity/hash123",
      },
      encoding: "utf8",
    });
    const parsedJson = JSON.parse(activeT3);
    const sysMsg = parsedJson?.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";
    assert.match(sysMsg, /t3-pstack-ja:poteto-mode/);
    assert.match(sysMsg, /Model sheet/);
    assert.match(sysMsg, /feature, refactoring: claudeAgent\/claude-opus-5-5 effort=medium/);
    assert.doesNotMatch(sysMsg, /session hook: on/);

    // 3. session hook: off -> returns {}
    writeFileSync(
      join(xdg, "t3-pstack-ja", "models.md"),
      "feature, refactoring: claudeAgent/claude-opus-5-5 effort=medium\nsession hook: off\n",
    );
    const optedOut = execFileSync("sh", [hookScript, "antigravity"], {
      env: {
        PATH: process.env.PATH,
        HOME: tmp,
        XDG_CONFIG_HOME: xdg,
        PLUGIN_ROOT: ROOT,
        GEMINI_HOME: "/tmp/userdata/providers/antigravity/hash123",
      },
      encoding: "utf8",
    });
    assert.deepEqual(JSON.parse(optedOut), {});
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("show-me-your-work log.sh writes TSV header and guards spreadsheet formula cells", () => {
  const tmp = mkdtempSync(join(tmpdir(), "t3-pstack-ja-log-"));
  try {
    const logPath = join(tmp, "audit", "decisions.tsv");
    const logScript = join(ROOT, "skills", "show-me-your-work", "scripts", "log.sh");
    execFileSync("bash", [logScript, logPath, "frame", "=cmd()", "理由\t改行", "commit abc", "+ok"], {
      encoding: "utf8",
    });
    const lines = readFileSync(logPath, "utf8").trimEnd().split("\n");
    assert.equal(lines.length, 2);
    assert.equal(lines[0], "ts\tphase\tdecision\twhy\tevidence\tresult");
    const cols = lines[1].split("\t");
    assert.equal(cols.length, 6);
    assert.equal(cols[1], "frame");
    assert.equal(cols[2], "'=cmd()");
    assert.equal(cols[3], "理由 改行");
    assert.equal(cols[5], "'+ok");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("tools/install.mjs installs, doctors, and uninstalls cleanly in isolated fake homes", () => {
  const tmp = mkdtempSync(join(tmpdir(), "t3-pstack-ja-install-"));
  try {
    const claudeDir = join(tmp, ".claude");
    const codexDir = join(tmp, ".codex");
    const t3AgyConfig = join(tmp, ".t3", "userdata", "providers", "antigravity", "inst1", "config");
    const kiroDir = join(tmp, ".kiro");
    mkdirSync(claudeDir, { recursive: true });
    mkdirSync(codexDir, { recursive: true });
    mkdirSync(t3AgyConfig, { recursive: true });
    mkdirSync(kiroDir, { recursive: true });

    const env = {
      HOME: tmp,
      XDG_CONFIG_HOME: join(tmp, ".config"),
      CLAUDE_CONFIG_DIR: claudeDir,
      CODEX_HOME: codexDir,
      T3CODE_HOME: join(tmp, ".t3"),
      KIRO_HOME: kiroDir,
    };
    const logs = [];
    const res = runInstall({ env, log: (m) => logs.push(m) });
    assert.equal(res.installed.length, 4);
    for (const dest of res.installed) {
      assert.equal(existsSync(join(dest, ".claude-plugin", "plugin.json")), true);
    }
    assert.equal(existsSync(join(kiroDir, "skills", "poteto-mode", "SKILL.md")), true);

    const doc = runDoctor({ env, log: () => {} });
    assert.equal(doc.ok, true);

    const un = runUninstall({ env, log: () => {} });
    assert.equal(un.removed.length, 4);
    assert.equal(existsSync(join(t3AgyConfig, "plugins", "t3-pstack-ja")), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
