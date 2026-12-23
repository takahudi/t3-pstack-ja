#!/usr/bin/env node
// Structural validator for t3-pstack-ja.
// Encodes repository invariants so broken links, frontmatter drift, namespace leaks,
// or model-sheet schema errors fail deterministically in CI / local `npm run validate`.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkEntryPolicies, panelFamilies, parseEntry } from "../skills/setup-pstack/scripts/t3-sheet.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_NAME = "t3-pstack-ja";
const AUTO_INVOCABLE_SKILLS = new Set(["poteto-mode", "setup-pstack"]);

function parseFrontmatter(text, fileLabel) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) {
    return { error: `${fileLabel}: missing YAML frontmatter (--- ... ---)` };
  }
  const fields = Object.create(null);
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2].trim();
    if (val === "" || val === ">-" || val === "|" || val === ">") {
      const cont = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        i++;
        cont.push(lines[i].trim());
      }
      val = cont.join(" ");
    } else if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    fields[key] = val;
  }
  return { fields, body: text.slice(match[0].length) };
}

function stripFencedCodeBlocks(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, "").replace(/~~~[\s\S]*?~~~/g, "");
}

function collectMarkdownFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectMarkdownFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

export function validateRepository(root = ROOT) {
  const errors = [];
  const rel = (p) => relative(root, p);

  // 1. Validate manifests & version sync
  const pkgPath = join(root, "package.json");
  const agyPath = join(root, ".antigravity-plugin", "plugin.json");
  const claudePath = join(root, ".claude-plugin", "plugin.json");
  const codexPath = join(root, ".codex-plugin", "plugin.json");
  const marketplacePath = join(root, ".claude-plugin", "marketplace.json");
  const hooksRootPath = join(root, "hooks.json");

  for (const p of [pkgPath, agyPath, claudePath, codexPath, marketplacePath, hooksRootPath]) {
    if (!existsSync(p)) errors.push(`missing manifest: ${rel(p)}`);
  }
  if (errors.length > 0) return errors;

  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const agy = JSON.parse(readFileSync(agyPath, "utf8"));
  const claude = JSON.parse(readFileSync(claudePath, "utf8"));
  const codex = JSON.parse(readFileSync(codexPath, "utf8"));
  const marketplace = JSON.parse(readFileSync(marketplacePath, "utf8"));
  const hooksRoot = JSON.parse(readFileSync(hooksRootPath, "utf8"));

  if (typeof pkg.version !== "string" || !/^\d+\.\d+\.\d+$/.test(pkg.version)) {
    errors.push(`package.json: version must be strict SemVer X.Y.Z, got ${JSON.stringify(pkg.version)}`);
  }

  for (const [label, manifest] of [
    ["package.json", pkg],
    [".antigravity-plugin/plugin.json", agy],
    [".claude-plugin/plugin.json", claude],
    [".claude-plugin/marketplace.json", marketplace],
    [".codex-plugin/plugin.json", codex],
  ]) {
    if (manifest.name !== PLUGIN_NAME) {
      errors.push(`${label}: name must be "${PLUGIN_NAME}", got "${manifest.name}"`);
    }
    if (manifest.version !== pkg.version) {
      errors.push(`${label}: version "${manifest.version}" != package.json version "${pkg.version}"`);
    }
  }
  if (!Array.isArray(marketplace.plugins) || marketplace.plugins.length === 0) {
    errors.push(`.claude-plugin/marketplace.json: plugins must be a non-empty array`);
  } else {
    marketplace.plugins.forEach((entry, i) => {
      if (entry?.version !== pkg.version) {
        errors.push(
          `.claude-plugin/marketplace.json: plugins[${i}].version "${entry?.version}" != package.json version "${pkg.version}"`,
        );
      }
    });
  }
  if (!(PLUGIN_NAME in hooksRoot)) {
    errors.push(`hooks.json: top-level key must be "${PLUGIN_NAME}"`);
  }

  // Check asset and hook paths referenced by manifests
  for (const assetRel of [agy.logo, codex.interface?.logo, codex.interface?.composerIcon, codex.hooks]) {
    if (assetRel && !existsSync(join(root, assetRel))) {
      errors.push(`manifest references missing path: ${assetRel}`);
    }
  }

  // 2. Validate models.json via t3-sheet.mjs grammar
  const modelsPath = join(root, "models.json");
  if (!existsSync(modelsPath)) {
    errors.push("missing models.json");
  } else {
    const models = JSON.parse(readFileSync(modelsPath, "utf8"));
    for (const [tier, value] of Object.entries(models.tiers || {})) {
      const list = Array.isArray(value) ? value : [value];
      const parsed = [];
      for (const item of list) {
        try {
          const entry = parseEntry(item);
          parsed.push(entry);
          if (entry) {
            for (const p of checkEntryPolicies(entry)) {
              errors.push(`models.json tier "${tier}": ${p}`);
            }
          }
        } catch (err) {
          errors.push(`models.json tier "${tier}": ${err.message}`);
        }
      }
      if (Array.isArray(value)) {
        const fams = panelFamilies(parsed);
        if (fams.size < 2) {
          errors.push(`models.json tier "${tier}": list tier must span >= 2 model families`);
        }
      }
    }
  }

  // 3. Validate agents/*.md against .claude-plugin/plugin.json
  const agentsDir = join(root, "agents");
  const agentFiles = existsSync(agentsDir)
    ? readdirSync(agentsDir)
        .filter((f) => f.endsWith(".md"))
        .sort()
    : [];
  const expectedClaudeAgents = agentFiles.map((f) => `./agents/${f}`);
  const actualClaudeAgents = [...(claude.agents || [])].sort();
  if (JSON.stringify(expectedClaudeAgents) !== JSON.stringify(actualClaudeAgents)) {
    errors.push(
      `.claude-plugin/plugin.json agents mismatch: expected ${JSON.stringify(expectedClaudeAgents)}, got ${JSON.stringify(actualClaudeAgents)}`,
    );
  }
  for (const f of agentFiles) {
    const full = join(agentsDir, f);
    const stem = f.replace(/\.md$/, "");
    const fm = parseFrontmatter(readFileSync(full, "utf8"), rel(full));
    if (fm.error) {
      errors.push(fm.error);
      continue;
    }
    if (fm.fields.name !== stem) {
      errors.push(`${rel(full)}: frontmatter name "${fm.fields.name}" != "${stem}"`);
    }
    if (!fm.fields.description) {
      errors.push(`${rel(full)}: missing frontmatter description`);
    }
  }

  // 4. Validate skills/*/SKILL.md
  const skillsDir = join(root, "skills");
  const skillDirs = existsSync(skillsDir)
    ? readdirSync(skillsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
    : [];

  if (skillDirs.length === 0) {
    errors.push("skills/: no skill directories found");
  }

  for (const dirName of skillDirs) {
    if (dirName.startsWith("principle-")) {
      errors.push(`skills/${dirName}: fragmented principle-* skill should be consolidated into poteto-mode`);
    }
    const skillMd = join(skillsDir, dirName, "SKILL.md");
    if (!existsSync(skillMd)) {
      errors.push(`skills/${dirName}: missing SKILL.md`);
      continue;
    }
    const fm = parseFrontmatter(readFileSync(skillMd, "utf8"), rel(skillMd));
    if (fm.error) {
      errors.push(fm.error);
      continue;
    }
    if (fm.fields.name !== dirName) {
      errors.push(`${rel(skillMd)}: frontmatter name "${fm.fields.name}" != directory "${dirName}"`);
    }
    if (!fm.fields.description) {
      errors.push(`${rel(skillMd)}: missing frontmatter description`);
    }
    const dmi = fm.fields["disable-model-invocation"];
    if (AUTO_INVOCABLE_SKILLS.has(dirName)) {
      if (dmi === "true") {
        errors.push(`${rel(skillMd)}: ${dirName} must stay auto-invocable (omit disable-model-invocation: true)`);
      }
    } else {
      if (dmi !== "true") {
        errors.push(`${rel(skillMd)}: non-entrypoint skill must set "disable-model-invocation: true" to guard idle context`);
      }
      if ("paths" in fm.fields) {
        errors.push(
          `${rel(skillMd)}: "paths:" frontmatter conflicts with "disable-model-invocation: true" (remove paths: or keep auto-invocable)`,
        );
      }
    }

    // Codex ignores disable-model-invocation; it reads policy.allow_implicit_invocation
    // from agents/openai.yaml (default true). Keep both hosts in sync.
    const openaiYaml = join(skillsDir, dirName, "agents", "openai.yaml");
    const codexImplicit = existsSync(openaiYaml)
      ? readFileSync(openaiYaml, "utf8").match(/^\s*allow_implicit_invocation:\s*(\S+)\s*$/m)?.[1] ?? "true"
      : "true";
    if (AUTO_INVOCABLE_SKILLS.has(dirName)) {
      if (codexImplicit === "false") {
        errors.push(`${rel(openaiYaml)}: ${dirName} must stay auto-invocable on Codex (allow_implicit_invocation must not be false)`);
      }
    } else if (codexImplicit !== "false") {
      errors.push(`skills/${dirName}: non-entrypoint skill must have agents/openai.yaml with "policy.allow_implicit_invocation: false" for Codex`);
    }
  }

  // 5. Validate Markdown relative links and namespace leaks across all .md files
  const mdFiles = collectMarkdownFiles(root);
  const linkRegex = /(?<!!)\[[^\]]+\]\(([^)]+)\)/g;

  for (const mdFile of mdFiles) {
    const rpath = rel(mdFile);
    if (rpath.startsWith("skills/statechart/scripts/")) continue;
    const raw = readFileSync(mdFile, "utf8");
    const stripped = stripFencedCodeBlocks(raw);

    let m;
    while ((m = linkRegex.exec(stripped)) !== null) {
      const rawTarget = m[1].trim().split(/\s+/)[0];
      if (
        !rawTarget ||
        rawTarget.startsWith("#") ||
        /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawTarget)
      ) {
        continue;
      }
      const cleanTarget = rawTarget.split("#")[0];
      if (!cleanTarget) continue;
      const resolved = resolve(dirname(mdFile), cleanTarget);
      if (!existsSync(resolved)) {
        errors.push(`${rpath}: broken relative link "${rawTarget}" -> ${rel(resolved)}`);
      } else {
        // Ensure it exists (file or directory)
        statSync(resolved);
      }
    }

    // Namespace leak check: forbid stale `t3-pstack:` skill invocation prefixes
    const isAttributionFile =
      rpath === "NOTICE.md" ||
      rpath === "README.md" ||
      rpath.startsWith("docs/") ||
      rpath === "skills/setup-pstack/SKILL.md";

    if (/\bt3-pstack:[a-z]/.test(raw)) {
      errors.push(`${rpath}: stale "t3-pstack:<skill>" reference (use "${PLUGIN_NAME}:<skill>")`);
    }
    if (!isAttributionFile && /\.config\/t3-pstack\/models\.md/.test(raw)) {
      errors.push(`${rpath}: stale "~/.config/t3-pstack/models.md" path (use "~/.config/${PLUGIN_NAME}/models.md")`);
    }

    // Check for retired slash commands that no longer exist as skills in t3-pstack-ja
    if (!isAttributionFile) {
      const retiredSlashMatch = raw.match(
        /(?:^|[\s"'`（(、，])\/(?:t3-pstack-ja:)?(bro|ketchup-video|create-verification-skill|maintain-verification-skill|create-formal-verification-skill|maintain-formal-verification-skill|no-comments|what-did-i-get-done|get-pr-comments|in-your-own-words|thermos|thermo-nuclear-review|thermo-nuclear-code-quality-review)(?=$|[\s"'`、。，．)）])/m,
      );
      if (retiredSlashMatch) {
        errors.push(
          `${rpath}: references retired slash command "/${retiredSlashMatch[1]}" (use the consolidated skill command instead)`,
        );
      }

      // T3 delegate checkouts must use `isolation: "worktree"`, never manual `git worktree add <path>` instructions
      if (/\bgit worktree add\s+\S/.test(raw)) {
        errors.push(
          `${rpath}: instructs manual "git worktree add <path>" (use delegate_task isolation: "worktree" instead)`,
        );
      }
    }
  }

  return errors;
}

const invoked = process.argv[1] && existsSync(process.argv[1]) ? resolve(process.argv[1]) : null;
if (invoked === fileURLToPath(import.meta.url)) {
  const errors = validateRepository(ROOT);
  if (errors.length > 0) {
    for (const e of errors) console.error(`ERROR: ${e}`);
    console.error(`\nvalidate failed with ${errors.length} error(s).`);
    process.exit(1);
  }
  const skillsCount = readdirSync(join(ROOT, "skills"), { withFileTypes: true }).filter((d) =>
    d.isDirectory(),
  ).length;
  console.log(`ok: ${PLUGIN_NAME} validated cleanly (${skillsCount} skills).`);
}
