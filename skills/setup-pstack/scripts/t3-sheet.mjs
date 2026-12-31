#!/usr/bin/env node
// The T3 override sheet: one `<role>: <entry>` line per role, or a
// comma-separated list for a panel role. An entry is
// `<providerInstanceId>/<modelId>` plus `<optionId>=<value>` pairs, or
// `inherit-parent` (alias `auto`). An entry maps one to one onto a
// `delegate_task` target, so this file is the only place the grammar lives:
// the generator checks the models.json tiers with it, and setup-pstack checks
// a sheet against the live `orchestrator_capabilities` catalog with it.
//
//   node t3-sheet.mjs [--strict-headers] <sheet.md> <catalog.json>
//
// prints one line per problem and exits 1 when there is any.

import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const INHERIT = ["inherit-parent", "auto"];
const HOOK_VALUES = ["on", "off"];
const SINGLE_VENDOR_VALUES = ["allow", "off"];
const REASONING_OPTION_IDS = new Set(["effort", "reasoningEffort", "thought_level"]);
const ALLOWED_REASONING_VALUES = new Set(["none", "minimal", "low", "medium", "high", "xhigh"]);
const DEFAULTS_HEADER_RE = /^# defaults: 3$/;
const BUDGET_HEADER_RE = /^# budget: (?:large \(xhigh\)|medium \(high\)|small \(medium\))$/;

// Throws on a malformed entry; returns null for an inherit alias.
export function parseEntry(text) {
  const [target, ...pairs] = text.trim().split(/\s+/);
  if (INHERIT.includes(target)) {
    if (pairs.length) throw new Error(`"${text.trim()}": ${target} takes no options`);
    return null;
  }
  const match = target.match(/^([A-Za-z0-9_-]+)\/([A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*)$/);
  if (!match) throw new Error(`"${text.trim()}" does not start with <providerInstanceId>/<modelId>`);
  const options = Object.create(null);
  for (const pair of pairs) {
    const option = pair.match(/^([A-Za-z0-9_]+)=([A-Za-z0-9._-]+)$/);
    if (!option) throw new Error(`"${text.trim()}": "${pair}" is not <optionId>=<value>`);
    if (option[1] in options) throw new Error(`"${text.trim()}" sets "${option[1]}" twice`);
    options[option[1]] = option[2];
  }
  return { providerInstanceId: match[1], model: match[2], options };
}

// The family is the first segment (`claude`, `gpt`, `gemini`) of the model ID's
// last `/` part, so a Claude model served by a Codex-driver pool still counts as
// Claude, and an OpenCode route prefix such as `openrouter/` decides nothing.
// Fable is its own family, `claude-fable`, as Lauren's pstack has it since 0.15.42.
export function family(model) {
  const id = model.split("/").pop();
  return /^claude-fable(?:-|$)/.test(id) ? "claude-fable" : id.split("-")[0];
}

// A panel's families among its concrete targets. An inherit entry does not
// count: one sheet serves every thread on the machine, so its family depends on
// the thread that dispatches.
export function panelFamilies(entries) {
  return new Set(entries.filter(Boolean).map((e) => family(e.model)));
}

// Vendor identity for cross-vendor judging. Unlike panel diversity (`family`),
// `claude-fable-*` shares the `claude` vendor with other Claude models.
export function vendor(model) {
  const fam = family(model);
  return fam === "claude-fable" ? "claude" : fam;
}

export function panelVendors(entries) {
  return new Set(entries.filter(Boolean).map((e) => vendor(e.model)));
}

function optionPolicyProblem(at, id, value) {
  if (id === "fastMode") {
    return `${at}: fastMode is disallowed in model sheets (use standard speed)`;
  }
  if (id === "ultracode" && value !== "false") {
    return `${at}: ultracode=${value} is disallowed in model sheets (use standard mode)`;
  }
  if (id === "serviceTier" && value !== "default") {
    return `${at}: serviceTier=${value} is disallowed in model sheets (use standard service tier)`;
  }
  if (REASONING_OPTION_IDS.has(id) && !ALLOWED_REASONING_VALUES.has(value)) {
    return `${at}: ${id}=${value} is outside allowed reasoning levels (none, minimal, low, medium, high, xhigh)`;
  }
  return null;
}

// Policy constraints enforced regardless of catalog availability:
// - Paid speed/priority/extended-compute tiers (`fastMode`, `ultracode=true`, `serviceTier=priority`) are disallowed.
// - Reasoning levels are capped at `xhigh` (rejects `max`, `ultra`, `persistent`, `ultrathink`, etc.).
export function checkEntryPolicies(entry) {
  if (!entry) return [];
  const { providerInstanceId, model, options } = entry;
  const at = `${providerInstanceId}/${model}`;
  const problems = [];
  for (const [id, value] of Object.entries(options)) {
    const problem = optionPolicyProblem(at, id, value);
    if (problem) problems.push(problem);
  }
  return problems;
}

// Checks required setup-pstack leading header comments (`# defaults: 3` and `# budget: ...`).
// Only leading comment lines before the first non-blank, non-comment line count as headers.
// Used strictly by `setup-pstack` (`--strict-headers`) and advisories in `doctor`
// so pre-existing hand-written or older sheets remain backward compatible.
export function checkSheetHeaders(markdown) {
  const lines = markdown
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trimEnd());
  const headerLines = [];
  for (const line of lines) {
    if (line.trim() === "") continue;
    if (line.startsWith("#")) headerLines.push(line);
    else break;
  }
  const problems = [];
  if (!headerLines.some((line) => DEFAULTS_HEADER_RE.test(line))) {
    problems.push('header: missing leading "# defaults: 3" line');
  }
  if (!headerLines.some((line) => BUDGET_HEADER_RE.test(line))) {
    problems.push('header: missing or invalid leading "# budget: large (xhigh)|medium (high)|small (medium)" line');
  }
  return problems;
}

// Every line but blank lines and `#` headings, as `{ line, key, value }`, with
// no key or value when the line is not exactly `<key>: <value>`. setup-pstack
// writes the sheet, so it holds no prose, and one strict rule leaves no shape a
// misspelled role line can slip through.
export function parseSheet(markdown) {
  return markdown
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .flatMap((line, i) => {
      if (line.trim() === "" || line.startsWith("#")) return [];
      const match = line.match(/^([a-z][a-z ,-]*[a-z]): (\S(?:.*\S)?)$/);
      return [{ line: i + 1, key: match?.[1], value: match?.[2] }];
    });
}

// Problems with a parsed sheet, for the role vocabulary of models.json (each
// role with its `tier`, and the `alias` a released sheet may still use), its
// tier defaults, and an `orchestrator_capabilities` catalog. A role whose tier
// default is a list, a panel or the cross-judge pool, takes a list that spans
// two model families. A role with no line runs on its tier's default, so that
// default must dispatch here too.
// A `retired` role's line is one a released sheet still carries and no skill
// reads, so it passes unchecked until setup-pstack drops it.
// With no catalog, as in the installer's doctor, grammar and entry policies are checked.
export function checkSheet(sheet, { roles, defaults, catalog, retired = [], strictVendors = false }) {
  const problems = [];
  const byRole = new Map(roles.flatMap((r) => [[r.role, r], ...(r.alias ? [[r.alias, r]] : [])]));
  const seen = new Set();
  const allowSingleVendor = sheet.some((r) => r.key === "single vendor" && r.value === "allow");
  for (const { line, key, value } of sheet) {
    if (!key) {
      problems.push(`line ${line}: not a "<role>: <value>" line (lowercase role, one space after the colon, no indent or markup)`);
      continue;
    }
    if (retired.includes(key)) continue;
    const canonical = byRole.get(key)?.role ?? key;
    if (seen.has(canonical)) problems.push(`"${key}" appears twice; only one line may set it`);
    seen.add(canonical);
    if (key === "session hook") {
      if (!HOOK_VALUES.includes(value)) problems.push(`session hook: "${value}" is not on or off`);
      continue;
    }
    if (key === "single vendor") {
      if (!SINGLE_VENDOR_VALUES.includes(value)) problems.push(`single vendor: "${value}" is not allow or off`);
      continue;
    }
    if (key === "default effort") {
      problems.push("default effort: T3 entries carry their own options; delete this line");
      continue;
    }
    const role = byRole.get(key);
    if (!role) {
      problems.push(`"${key}" is not a pstack role`);
      continue;
    }
    const texts = value.split(",");
    const isList = Array.isArray(defaults[role.tier]);
    if (!isList && texts.length > 1) problems.push(`${key}: takes one entry, not a list`);
    const entries = [];
    for (const text of texts) {
      try {
        entries.push(parseEntry(text));
      } catch (err) {
        problems.push(`${key}: ${err.message}`);
      }
    }
    const runnable = [];
    for (const entry of entries.filter(Boolean)) {
      const found = checkTarget(entry, catalog);
      problems.push(...found.map((p) => `${key}: ${p}`));
      if (!found.length) runnable.push(entry);
    }
    const targets = texts.map((t) => t.trim()).filter((t) => !INHERIT.includes(t));
    if (new Set(targets).size < targets.length) problems.push(`${key}: lists the same target twice`);
    if (isList) {
      const isJudgePool = role.tier === "judges" || role.role === "arena cross-judge pool";
      if (isJudgePool && entries.some((e) => e === null)) {
        problems.push(`${key}: inherit-parent/auto cannot be used in a cross-judge pool`);
      }
      const concrete = entries.filter(Boolean);
      if (allowSingleVendor) {
        if (concrete.length === 0) {
          problems.push(`${key}: a panel needs at least one concrete target (inherit-parent does not count)`);
        }
      } else if (isJudgePool) {
        const vendors = panelVendors(runnable);
        if (vendors.size < 2) {
          problems.push(
            `${key}: a cross-judge pool needs at least two distinct vendors among its targets (claude-fable counts as claude; inherit-parent does not count), got ${[...vendors].join(", ") || "none"} (or opt in explicitly with "single vendor: allow")`,
          );
        }
      } else {
        const families = panelFamilies(runnable);
        if (families.size < 2) {
          problems.push(
            `${key}: a panel needs at least two model families among its targets (inherit-parent does not count), got ${[...families].join(", ") || "none"} (or opt in explicitly with "single vendor: allow")`,
          );
        } else if (strictVendors && role.role === "interrogate reviewers" && panelVendors(runnable).size < 2) {
          const vendors = panelVendors(runnable);
          problems.push(
            `${key}: interrogate reviewers also serves deep-review cross-vendor gating and needs at least two distinct vendors among its targets (claude-fable counts as claude), got ${[...vendors].join(", ") || "none"} (or opt in explicitly with "single vendor: allow")`,
          );
        }
      }
    }
  }
  for (const role of roles.filter((r) => !seen.has(r.role))) {
    for (const entry of [defaults[role.tier]].flat()) {
      const parsed = parseEntry(entry);
      if (!parsed) continue;
      problems.push(...checkTarget(parsed, catalog).map((p) => `${role.role} (no line, tier default): ${p}`));
    }
  }
  return problems;
}

function checkTarget(entry, catalog) {
  if (!catalog) return checkEntryPolicies(entry);
  const { providerInstanceId, model, options } = entry;
  const at = `${providerInstanceId}/${model}`;
  const provider = catalog.providers.find((p) => p.providerInstanceId === providerInstanceId);
  if (!provider) return [...checkEntryPolicies(entry), `${at}: no provider instance "${providerInstanceId}" in this T3`];
  if (!provider.canRunChildTask || provider.canRunCrossProviderChildTask === false) {
    const why = (provider.constraints ?? []).join(" ");
    return [...checkEntryPolicies(entry), `${at}: "${providerInstanceId}" cannot run child tasks${why ? ` (${why})` : ""}`];
  }
  const listed = provider.models.find((m) => m.id === model);
  if (!listed) return [...checkEntryPolicies(entry), `${at}: "${providerInstanceId}" does not list model "${model}"`];
  const known = listed.options ?? [];
  const problems = [];
  for (const [id, value] of Object.entries(options)) {
    const option = known.find((o) => o.id === id);
    const policyProblem = optionPolicyProblem(at, id, value);
    if (!option) {
      problems.push(`${at}: no option "${id}" (has ${known.map((o) => o.id).join(", ") || "none"})`);
      if (policyProblem) problems.push(policyProblem);
      continue;
    }
    if (policyProblem) {
      problems.push(policyProblem);
      continue;
    }
    const allowed = allowedValues(option);
    if (!allowed.includes(value)) problems.push(`${at}: ${id}=${value} is not one of ${allowed.join(", ")}`);
  }
  return problems;
}

// orchestrator_capabilities lists an option's values as a plain array, with
// booleans as JSON booleans. The `type` and `options: [{ id }]` shape is
// still read for catalogs saved in that form.
function allowedValues(option) {
  if (Array.isArray(option?.values)) return option.values.map(String);
  if (option?.type === "boolean") return ["true", "false"];
  return (option?.options ?? []).map((o) => o.id);
}

const invoked = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : null;
if (invoked === fileURLToPath(import.meta.url)) {
  let strictHeaders = false;
  const positional = [];
  for (const arg of process.argv.slice(2)) {
    if (arg === "--strict-headers") strictHeaders = true;
    else if (arg.startsWith("-")) {
      console.error(`unknown option: ${arg}`);
      console.error("usage: t3-sheet.mjs [--strict-headers] <sheet.md> <catalog.json>");
      process.exit(2);
    } else positional.push(arg);
  }
  if (positional.length !== 2) {
    console.error("usage: t3-sheet.mjs [--strict-headers] <sheet.md> <catalog.json>");
    process.exit(2);
  }
  const [sheetPath, catalogPath] = positional;
  const { roles, tiers, retired } = JSON.parse(readFileSync(new URL("../../../models.json", import.meta.url), "utf8"));
  const rawSheet = readFileSync(sheetPath, "utf8");
  const parsedSheet = parseSheet(rawSheet);
  const problems = [
    ...(strictHeaders ? checkSheetHeaders(rawSheet) : []),
    ...checkSheet(parsedSheet, {
      roles,
      defaults: tiers,
      catalog: JSON.parse(readFileSync(catalogPath, "utf8")),
      retired,
      strictVendors: strictHeaders,
    }),
  ];
  for (const problem of problems) console.log(problem);
  if (problems.length) process.exit(1);
  const singleVendor = parsedSheet.some((r) => r.key === "single vendor" && r.value === "allow");
  console.log(
    singleVendor
      ? "ok: every role line parses and dispatches on this T3 (single vendor: allow; cross-vendor diversity relaxed)"
      : "ok: every role line parses and dispatches on this T3",
  );
}
