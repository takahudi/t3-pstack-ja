import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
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

  // Without explicit opt-in, a single-family panel MUST be rejected
  const singleVendorBase = `# defaults: 3
# budget: medium (high)
feature, refactoring: claudeAgent/claude-opus-5-5 effort=medium
bug-fix: claudeAgent/claude-opus-5-5 effort=medium
perf-issue: claudeAgent/claude-opus-5-5 effort=medium
hillclimb: claudeAgent/claude-opus-5-5 effort=high
judgment and prose: inherit-parent
arena runners: claudeAgent/claude-opus-5-5 effort=high, claudeAgent/claude-sonnet-5-5 effort=high
arena cross-judge pool: claudeAgent/claude-opus-5-5 effort=high
swarm workers: claudeAgent/claude-sonnet-5-5 effort=medium
interrogate reviewers: claudeAgent/claude-opus-5-5 effort=medium
session hook: on
`;
  const rejected = checkSheet(parseSheet(singleVendorBase), {
    roles: modelsJson.roles,
    defaults: modelsJson.tiers,
    catalog: null,
    retired: modelsJson.retired,
  });
  assert.equal(rejected.length, 3);
  assert.match(rejected[0], /single vendor: allow/);

  // With explicit "single vendor: allow", single-family multi-model & 1-model panels pass
  const optedInProblems = checkSheet(parseSheet(singleVendorBase + "single vendor: allow\n"), {
    roles: modelsJson.roles,
    defaults: modelsJson.tiers,
    catalog: null,
    retired: modelsJson.retired,
  });
  assert.deepEqual(optedInProblems, []);

  // Invalid single vendor value is caught
  const invalidSv = checkSheet(parseSheet(singleVendorBase + "single vendor: maybe\n"), {
    roles: modelsJson.roles,
    defaults: modelsJson.tiers,
    catalog: null,
    retired: modelsJson.retired,
  });
  assert.equal(invalidSv.some((p) => /single vendor: "maybe" is not allow or off/.test(p)), true);
});

test("session-start.sh injects valid JSON on Antigravity T3, Kiro note on Kiro, and stays silent when off or non-T3", () => {
  const tmp = mkdtempSync(join(tmpdir(), "t3-pstack-ja-hook-"));
  try {
    const xdg = join(tmp, "config");
    mkdirSync(join(xdg, "t3-pstack-ja"), { recursive: true });
    writeFileSync(
      join(xdg, "t3-pstack-ja", "models.md"),
      "# defaults: 3\n# budget: medium (high)\nfeature, refactoring: claudeAgent/claude-opus-5-5 effort=medium\nsingle vendor: allow\nsession hook: on\n",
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
    assert.match(sysMsg, /single vendor: allow/);
    assert.doesNotMatch(sysMsg, /session hook: on/);

    // 3. Kiro T3 session -> includes namespaced adapter guidance t3-pstack-ja-<name>
    const kiroOut = execFileSync("sh", [hookScript, "kiro", ROOT], {
      env: {
        PATH: process.env.PATH,
        HOME: tmp,
        XDG_CONFIG_HOME: xdg,
        T3CODE_THREAD_ID: "thread-1",
      },
      encoding: "utf8",
    });
    assert.match(kiroOut, /t3-pstack-ja-<name>/);

    // 4. session hook: off -> returns {}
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

test("tools/install.mjs registers Claude/Codex/Kiro/Antigravity, coexists with t3-pstack, and uninstalls cleanly", () => {
  const tmp = mkdtempSync(join(tmpdir(), "t3-pstack-ja-install-"));
  try {
    const claudeDir = join(tmp, ".claude");
    const codexDir = join(tmp, ".codex");
    const agentsDir = join(tmp, ".agents");
    const t3AgyConfig = join(tmp, ".t3", "userdata", "providers", "antigravity", "inst1", "config");
    const kiroDir = join(tmp, ".kiro");

    mkdirSync(join(claudeDir, "plugins"), { recursive: true });
    mkdirSync(codexDir, { recursive: true });
    mkdirSync(t3AgyConfig, { recursive: true });
    mkdirSync(join(kiroDir, "skills"), { recursive: true });

    // Pre-populate existing t3-pstack & user settings across Claude, Codex, and Kiro
    writeFileSync(
      join(claudeDir, "settings.json"),
      JSON.stringify({ theme: "dark", enabledPlugins: { "t3-pstack@t3-pstack": true } }, null, 2),
    );
    writeFileSync(
      join(claudeDir, "plugins", "installed_plugins.json"),
      JSON.stringify(
        {
          version: 2,
          plugins: { "t3-pstack@t3-pstack": [{ scope: "user", installPath: "/existing/t3-pstack", version: "2.10.1" }] },
        },
        null,
        2,
      ),
    );
    writeFileSync(join(codexDir, "config.toml"), 'model = "gpt-6.1-sol"\n\n[plugins."t3-pstack@local-personal"]\nenabled = true\n');

    // Kiro: existing t3-pstack bare symlink, a dangling symlink, and a prefix-trap symlink (skills-backup)
    const fakeUpstreamSkill = join(kiroDir, "t3-pstack", "skills", "poteto-mode");
    mkdirSync(fakeUpstreamSkill, { recursive: true });
    symlinkSync(fakeUpstreamSkill, join(kiroDir, "skills", "poteto-mode"), "dir");
    symlinkSync(join(tmp, "does-not-exist"), join(kiroDir, "skills", "dangling-skill"), "dir");
    const prefixTrapTarget = join(kiroDir, "t3-pstack-ja", "skills-backup", "custom");
    mkdirSync(prefixTrapTarget, { recursive: true });
    symlinkSync(prefixTrapTarget, join(kiroDir, "skills", "t3-pstack-ja-custom-unowned"), "dir");

    const env = {
      HOME: tmp,
      XDG_CONFIG_HOME: join(tmp, ".config"),
      CLAUDE_CONFIG_DIR: claudeDir,
      CODEX_HOME: codexDir,
      AGENTS_HOME: agentsDir,
      T3CODE_HOME: join(tmp, ".t3"),
      KIRO_HOME: kiroDir,
    };

    // Before install, doctor MUST detect unconfigured homes and return ok: false
    const preDoc = runDoctor({ env, log: () => {} });
    assert.equal(preDoc.ok, false);
    assert.equal(preDoc.issues.length > 0, true);

    // Run install
    const res = runInstall({ env, log: () => {} });
    assert.equal(res.installed.length, 4);

    // Doctor MUST pass now
    const postDoc = runDoctor({ env, log: () => {} });
    assert.deepEqual(postDoc.issues, []);
    assert.equal(postDoc.ok, true);

    // Verify Claude registration + t3-pstack coexistence
    const claudeSettings = JSON.parse(readFileSync(join(claudeDir, "settings.json"), "utf8"));
    assert.equal(claudeSettings.theme, "dark");
    assert.equal(claudeSettings.enabledPlugins["t3-pstack@t3-pstack"], true);
    assert.equal(claudeSettings.enabledPlugins["t3-pstack-ja@t3-pstack-ja"], true);
    const claudeInstalled = JSON.parse(readFileSync(join(claudeDir, "plugins", "installed_plugins.json"), "utf8"));
    assert.equal(Array.isArray(claudeInstalled.plugins["t3-pstack-ja@t3-pstack-ja"]), true);
    assert.equal(Array.isArray(claudeInstalled.plugins["t3-pstack@t3-pstack"]), true);

    // Verify Codex registration + coexistence
    const codexToml = readFileSync(join(codexDir, "config.toml"), "utf8");
    assert.match(codexToml, /model = "gpt-6\.1-sol"/);
    assert.match(codexToml, /\[plugins\."t3-pstack@local-personal"\]/);
    assert.match(codexToml, /\[plugins\."t3-pstack-ja@local-personal"\]/);
    const agentsMkt = JSON.parse(readFileSync(join(agentsDir, "plugins", "marketplace.json"), "utf8"));
    assert.equal(agentsMkt.plugins.some((p) => p.name === "t3-pstack-ja"), true);

    // Verify Kiro coexistence, namespaced adapter frontmatter, and SessionStart hook
    assert.equal(readlinkSync(join(kiroDir, "skills", "poteto-mode")), fakeUpstreamSkill);
    assert.equal(lstatSync(join(kiroDir, "skills", "dangling-skill")).isSymbolicLink(), true);
    const kiroAdapterMd = readFileSync(join(kiroDir, "skills", "t3-pstack-ja-poteto-mode", "SKILL.md"), "utf8");
    assert.match(kiroAdapterMd, /^name: t3-pstack-ja-poteto-mode$/m);
    const kiroHook = JSON.parse(readFileSync(join(kiroDir, "hooks", "t3-pstack-ja.json"), "utf8"));
    assert.equal(kiroHook.version, "v1");
    assert.equal(kiroHook.hooks[0].trigger, "SessionStart");

    // Uninstall and verify every pre-existing t3-pstack / user file survived untouched
    const un = runUninstall({ env, log: () => {} });
    assert.equal(un.removed.length, 4);
    assert.equal(existsSync(join(t3AgyConfig, "plugins", "t3-pstack-ja")), false);
    assert.equal(readlinkSync(join(kiroDir, "skills", "poteto-mode")), fakeUpstreamSkill);
    assert.equal(lstatSync(join(kiroDir, "skills", "dangling-skill")).isSymbolicLink(), true);
    assert.equal(lstatSync(join(kiroDir, "skills", "t3-pstack-ja-custom-unowned")).isSymbolicLink(), true);
    assert.equal(existsSync(join(kiroDir, "skills", "t3-pstack-ja-poteto-mode")), false);
    assert.equal(existsSync(join(kiroDir, "hooks", "t3-pstack-ja.json")), false);

    const claudeSettingsAfter = JSON.parse(readFileSync(join(claudeDir, "settings.json"), "utf8"));
    assert.equal(claudeSettingsAfter.enabledPlugins["t3-pstack@t3-pstack"], true);
    assert.equal("t3-pstack-ja@t3-pstack-ja" in claudeSettingsAfter.enabledPlugins, false);

    const codexTomlAfter = readFileSync(join(codexDir, "config.toml"), "utf8");
    assert.match(codexTomlAfter, /\[plugins\."t3-pstack@local-personal"\]/);
    assert.doesNotMatch(codexTomlAfter, /t3-pstack-ja/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
