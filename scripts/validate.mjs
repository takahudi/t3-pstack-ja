#!/usr/bin/env node
// Structural validator for t3-pstack-ja.
// Encodes repository invariants so broken links, frontmatter drift, namespace leaks,
// or model-sheet schema errors fail deterministically in CI / local `npm run validate`.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkEntryPolicies, panelFamilies, panelVendors, parseEntry } from "../skills/setup-pstack/scripts/t3-sheet.mjs";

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
  const agentsMarketplacePath = join(root, ".agents", "plugins", "marketplace.json");
  const hooksRootPath = join(root, "hooks.json");

  for (const p of [pkgPath, agyPath, claudePath, codexPath, marketplacePath, agentsMarketplacePath, hooksRootPath]) {
    if (!existsSync(p)) errors.push(`missing manifest: ${rel(p)}`);
  }
  if (errors.length > 0) return errors;

  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const agy = JSON.parse(readFileSync(agyPath, "utf8"));
  const claude = JSON.parse(readFileSync(claudePath, "utf8"));
  const codex = JSON.parse(readFileSync(codexPath, "utf8"));
  const marketplace = JSON.parse(readFileSync(marketplacePath, "utf8"));
  const agentsMarketplace = JSON.parse(readFileSync(agentsMarketplacePath, "utf8"));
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
  if (agentsMarketplace.name !== PLUGIN_NAME) {
    errors.push(`.agents/plugins/marketplace.json: name must be "${PLUGIN_NAME}", got "${agentsMarketplace.name}"`);
  }
  if (!Array.isArray(agentsMarketplace.plugins) || agentsMarketplace.plugins.length === 0) {
    errors.push(`.agents/plugins/marketplace.json: plugins must be a non-empty array`);
  } else {
    agentsMarketplace.plugins.forEach((entry, i) => {
      if (entry?.name !== PLUGIN_NAME) {
        errors.push(
          `.agents/plugins/marketplace.json: plugins[${i}].name must be "${PLUGIN_NAME}", got "${entry?.name}"`,
        );
      }
      const srcPath = entry?.source?.path;
      if (typeof srcPath !== "string" || !srcPath.startsWith("./") || !existsSync(resolve(root, srcPath))) {
        errors.push(
          `.agents/plugins/marketplace.json: plugins[${i}].source.path must be a valid "./"-prefixed relative path, got ${JSON.stringify(srcPath)}`,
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
  const activeRoles = new Set();
  const retiredRoles = new Set();
  const modelsPath = join(root, "models.json");
  if (!existsSync(modelsPath)) {
    errors.push("missing models.json");
  } else {
    const models = JSON.parse(readFileSync(modelsPath, "utf8"));
    const LIST_TIERS = new Set(["panel", "judges"]);
    for (const [tier, value] of Object.entries(models.tiers || {})) {
      if (LIST_TIERS.has(tier) && !Array.isArray(value)) {
        errors.push(`models.json tier "${tier}": must be an array of targets`);
        continue;
      }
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
        if (tier === "judges") {
          if (parsed.some((e) => e === null)) {
            errors.push(`models.json tier "${tier}": cross-judge tier cannot contain inherit-parent/auto`);
          }
          if (panelVendors(parsed).size < 2) {
            errors.push(`models.json tier "${tier}": cross-judge tier must span >= 2 distinct vendors`);
          }
        } else {
          const fams = panelFamilies(parsed);
          if (fams.size < 2) {
            errors.push(`models.json tier "${tier}": list tier must span >= 2 model families`);
          }
          if (panelVendors(parsed).size < 2) {
            errors.push(`models.json tier "${tier}": default list tier must span >= 2 distinct vendors`);
          }
        }
      }
    }

    const ROLE_KEY_RE = /^[a-z][a-z ,-]*[a-z]$/;
    const retiredSet = new Set();
    if (!Array.isArray(models.retired)) {
      errors.push("models.json: retired must be an array");
    } else {
      for (const r of models.retired) {
        if (typeof r !== "string" || !ROLE_KEY_RE.test(r)) {
          errors.push(`models.json retired: invalid role key ${JSON.stringify(r)}`);
        } else if (retiredSet.has(r)) {
          errors.push(`models.json retired: duplicate entry "${r}"`);
        } else {
          retiredSet.add(r);
          retiredRoles.add(r);
        }
      }
    }

    if (!Array.isArray(models.roles) || models.roles.length === 0) {
      errors.push("models.json: roles must be a non-empty array");
    } else {
      const seenRoles = new Set();
      const tiersObj = models.tiers && typeof models.tiers === "object" ? models.tiers : {};
      for (const [idx, entry] of models.roles.entries()) {
        const roleKey = entry?.role;
        const tierKey = entry?.tier;
        const skillName = entry?.skill;
        if (typeof roleKey !== "string" || !ROLE_KEY_RE.test(roleKey)) {
          errors.push(`models.json roles[${idx}]: invalid lowercase role key ${JSON.stringify(roleKey)}`);
        } else {
          if (seenRoles.has(roleKey)) {
            errors.push(`models.json roles[${idx}]: duplicate role "${roleKey}"`);
          }
          seenRoles.add(roleKey);
          activeRoles.add(roleKey);
          if (retiredSet.has(roleKey)) {
            errors.push(`models.json roles[${idx}]: active role "${roleKey}" also appears in retired`);
          }
        }
        if (typeof tierKey !== "string" || !(tierKey in tiersObj)) {
          errors.push(`models.json roles[${idx}] ("${roleKey}"): references unknown tier ${JSON.stringify(tierKey)}`);
        }
        if (typeof skillName !== "string" || !existsSync(join(root, "skills", skillName, "SKILL.md"))) {
          errors.push(`models.json roles[${idx}] ("${roleKey}"): references missing skill ${JSON.stringify(skillName)}`);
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

      // Verify static bundled script/agent/hook paths mentioned in inline code or code blocks
      for (const pm of raw.matchAll(
        /(?:<plugin root>\/)(skills\/[A-Za-z0-9_./-]+|agents\/[A-Za-z0-9_.-]+\.md|hooks\/[A-Za-z0-9_.-]+|tools\/[A-Za-z0-9_.-]+)/g,
      )) {
        if (!pm[1].includes("*") && !existsSync(join(root, pm[1]))) {
          errors.push(`${rpath}: references missing <plugin root> path "${pm[1]}"`);
        }
      }
      for (const pm of raw.matchAll(
        /<poteto-mode(?:\s*ディレクトリの絶対パス|\s*ディレクトリ)>\/(worker\.md|scripts\/[A-Za-z0-9_./-]+|playbooks\/[A-Za-z0-9_.-]+\.md|references\/[A-Za-z0-9_.-]+\.md)/g,
      )) {
        const targetRel = join("skills", "poteto-mode", pm[1]);
        if (!pm[1].includes("*") && !existsSync(join(root, targetRel))) {
          errors.push(`${rpath}: references missing poteto-mode path "${targetRel}"`);
        }
      }
      const skillPrefixMatch = rpath.match(/^skills\/([^/]+)\//);
      if (skillPrefixMatch) {
        const skillBase = join("skills", skillPrefixMatch[1]);
        for (const pm of raw.matchAll(/<skill dir>\/(scripts\/[A-Za-z0-9_./-]+|references\/[A-Za-z0-9_./-]+)/g)) {
          const targetRel = join(skillBase, pm[1]);
          if (!pm[1].includes("*") && !existsSync(join(root, targetRel))) {
            errors.push(`${rpath}: references missing <skill dir> path "${targetRel}"`);
          }
        }
        if (activeRoles.size > 0) {
          for (const rm of stripped.matchAll(
            /`([a-z][a-z ,-]*[a-z])`\s*ロール|(?:モデルシートの\s*|モデルは\s*)?`([a-z][a-z ,-]*[a-z])`\s*行から/g,
          )) {
            const refRole = rm[1] ?? rm[2];
            if (!activeRoles.has(refRole)) {
              errors.push(`${rpath}: references unknown or retired model-sheet role "${refRole}"`);
            }
          }
        }
        for (const retiredRole of retiredRoles) {
          if (stripped.includes(`\`${retiredRole}\``)) {
            errors.push(`${rpath}: references retired model-sheet role "${retiredRole}"`);
          }
        }
      }
    }
  }

  // 6. Validate poteto-help coverage, documented skill/playbook counts, and build-docs.mjs references
  const playbooksDir = join(skillsDir, "poteto-mode", "playbooks");
  const playbookFiles = existsSync(playbooksDir)
    ? readdirSync(playbooksDir)
        .filter((f) => f.endsWith(".md"))
        .sort()
    : [];

  const potetoHelpPath = join(skillsDir, "poteto-help", "SKILL.md");
  if (existsSync(potetoHelpPath)) {
    const helpText = readFileSync(potetoHelpPath, "utf8");
    const section3Match = helpText.match(/(?:^|\n)## 3\.[^\n]*\n([\s\S]*?)(?=\n## |$)/);
    const section3 = section3Match ? section3Match[1] : "";
    const tableLines = section3
      .split(/\r?\n/)
      .filter((line) => line.startsWith("|"))
      .join("\n");
    if (!section3) {
      errors.push("skills/poteto-help/SKILL.md: missing section '## 3.'");
    } else {
      for (const dirName of skillDirs) {
        if (dirName === "poteto-help") {
          if (!tableLines.includes("`poteto-help`")) {
            errors.push('skills/poteto-help/SKILL.md: section 3 table missing self entry "`poteto-help`"');
          }
          continue;
        }
        if (!tableLines.includes(`../${dirName}/SKILL.md`)) {
          errors.push(`skills/poteto-help/SKILL.md: section 3 table missing link to skill "../${dirName}/SKILL.md"`);
        }
      }
      for (const pbFile of playbookFiles) {
        if (!section3.includes(`../poteto-mode/playbooks/${pbFile}`)) {
          errors.push(`skills/poteto-help/SKILL.md: section 3 missing link to playbook "../poteto-mode/playbooks/${pbFile}"`);
        }
      }
    }
  }

  const potetoModePath = join(skillsDir, "poteto-mode", "SKILL.md");
  if (existsSync(potetoModePath)) {
    const modeText = readFileSync(potetoModePath, "utf8");
    const section2Match = modeText.match(/(?:^|\n)## 2\.[^\n]*\n([\s\S]*?)(?=\n## |$)/);
    const section2 = section2Match ? section2Match[1] : "";
    const manualDeclMatch = section2.match(/明示呼び出し専用スキル（([^）]+)）/);
    const manualDeclared = new Set(
      manualDeclMatch ? [...manualDeclMatch[1].matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]) : [],
    );
    if (!section2 || !manualDeclMatch) {
      errors.push("skills/poteto-mode/SKILL.md: missing section 2 or explicit-only skill list");
    } else {
      for (const dirName of skillDirs) {
        if (AUTO_INVOCABLE_SKILLS.has(dirName)) continue;
        const hasRoutedLink = section2.includes(`../${dirName}/SKILL.md`);
        const isManual = manualDeclared.has(dirName);
        if (!hasRoutedLink && !isManual) {
          errors.push(
            `skills/poteto-mode/SKILL.md: section 2 omits non-auto skill "${dirName}" (add a "../${dirName}/SKILL.md" routing link or list it as explicit-only)`,
          );
        } else if (hasRoutedLink && isManual) {
          errors.push(
            `skills/poteto-mode/SKILL.md: section 2 lists "${dirName}" as both routed and explicit-only`,
          );
        }
      }
    }
    for (const pbFile of playbookFiles) {
      if (!modeText.includes(`playbooks/${pbFile}`)) {
        errors.push(`skills/poteto-mode/SKILL.md: missing link to playbook "playbooks/${pbFile}"`);
      }
    }
  }

  const peleCssPath = join(skillsDir, "statechart", "references", "pele-theme.css");
  if (!existsSync(peleCssPath)) {
    errors.push("skills/statechart/references/pele-theme.css: missing extracted Pele theme stylesheet");
  } else {
    const peleCss = readFileSync(peleCssPath, "utf8");
    for (const selector of [".pele", ".breaks", ".mayBreak", ".sorry", "@media (prefers-color-scheme: dark)"]) {
      if (!peleCss.includes(selector)) {
        errors.push(`skills/statechart/references/pele-theme.css: missing required style rule "${selector}"`);
      }
    }
  }

  const countSpecs = [
    { file: "README.md", regex: /全(\d+)スキルと(\d+)プレイブック/g, label: "README.md (全NスキルとMプレイブック)" },
    { file: "README.md", regex: /\*\*(\d+)スキル＋(\d+)プレイブック\*\*/g, label: "README.md (**Nスキル＋Mプレイブック**)" },
    { file: "skills/poteto-help/SKILL.md", regex: /全(\d+)スキルと(\d+)プレイブック/g, label: "poteto-help (全NスキルとMプレイブック)" },
  ];
  for (const { file, regex, label } of countSpecs) {
    const full = join(root, file);
    if (!existsSync(full)) continue;
    const text = readFileSync(full, "utf8");
    const matches = [...text.matchAll(regex)];
    if (matches.length === 0) {
      errors.push(`${label}: expected count declaration not found`);
    }
    for (const m of matches) {
      if (Number(m[1]) !== skillDirs.length) {
        errors.push(`${file}: states ${m[1]} skills, actual skills/ count is ${skillDirs.length}`);
      }
      if (Number(m[2]) !== playbookFiles.length) {
        errors.push(`${file}: states ${m[2]} playbooks, actual playbooks/ count is ${playbookFiles.length}`);
      }
    }
  }

  const singleCountSpecs = [
    { file: "docs/philosophy.md", regex: /現在は(\d+)プレイブック/g, actual: playbookFiles.length, kind: "playbooks" },
    { file: "docs/philosophy.md", regex: /現在は(\d+)スキル/g, actual: skillDirs.length, kind: "skills" },
    {
      file: "docs/philosophy.md",
      regex: /残り(\d+)スキル/g,
      actual: skillDirs.length - AUTO_INVOCABLE_SKILLS.size,
      kind: "non-auto skills",
    },
    { file: "skills/poteto-help/SKILL.md", regex: /\*\*(\d+)のプレイブック/g, actual: playbookFiles.length, kind: "playbooks" },
  ];
  for (const { file, regex, actual, kind } of singleCountSpecs) {
    const full = join(root, file);
    if (!existsSync(full)) continue;
    const text = readFileSync(full, "utf8");
    const matches = [...text.matchAll(regex)];
    if (matches.length === 0) {
      errors.push(`${file}: expected current ${kind} count declaration not found`);
    }
    for (const m of matches) {
      if (Number(m[1]) !== actual) {
        errors.push(`${file}: states ${m[1]} ${kind}, actual count is ${actual}`);
      }
    }
  }

  const buildDocsPath = join(root, "scripts", "build-docs.mjs");
  if (existsSync(buildDocsPath)) {
    const buildSrc = readFileSync(buildDocsPath, "utf8");
    const referencedPaths = [...buildSrc.matchAll(/\bpath:\s*"([^"]+)"/g)].map((m) => m[1]);
    for (const refPath of referencedPaths) {
      if (!existsSync(join(root, refPath))) {
        errors.push(`scripts/build-docs.mjs: referenced path does not exist: ${refPath}`);
      }
    }
    const playbooksBlock = buildSrc.match(/const PLAYBOOKS = \[([\s\S]*?)\n\];/);
    if (!playbooksBlock) {
      errors.push("scripts/build-docs.mjs: missing PLAYBOOKS array definition");
    } else {
      const buildPlaybooks = [...playbooksBlock[1].matchAll(/\bpath:\s*"([^"]+)"/g)]
        .map((m) => m[1])
        .sort();
      const expectedPlaybooks = playbookFiles.map((f) => `skills/poteto-mode/playbooks/${f}`).sort();
      if (JSON.stringify(buildPlaybooks) !== JSON.stringify(expectedPlaybooks)) {
        errors.push(
          `scripts/build-docs.mjs: PLAYBOOKS paths mismatch actual playbooks/ (${buildPlaybooks.length} vs ${expectedPlaybooks.length})`,
        );
      }
    }
    for (const m of buildSrc.matchAll(/全(\d+)スキル/g)) {
      if (Number(m[1]) !== skillDirs.length) {
        errors.push(`scripts/build-docs.mjs: states ${m[1]} skills, actual skills/ count is ${skillDirs.length}`);
      }
    }
    for (const m of buildSrc.matchAll(/(?:全|・|\*\*|、)(\d+)の?プレイブック/g)) {
      if (Number(m[1]) !== playbookFiles.length) {
        errors.push(`scripts/build-docs.mjs: states ${m[1]} playbooks, actual playbooks/ count is ${playbookFiles.length}`);
      }
    }
  }

  // 7. Validate cross-skill contract consistency & runtime parity
  if (activeRoles.size > 0) {
    for (const roleDoc of ["skills/poteto-mode/references/t3-dispatch.md", "skills/setup-pstack/SKILL.md"]) {
      const full = join(root, roleDoc);
      if (!existsSync(full)) continue;
      const text = readFileSync(full, "utf8");
      for (const roleKey of activeRoles) {
        if (!text.includes(`\`${roleKey}\``)) {
          errors.push(`${roleDoc}: missing documented role "${roleKey}" from models.json`);
        }
      }
    }
  }

  const modelAgnosticProseFiles = [
    "skills/poteto-mode/SKILL.md",
    "skills/poteto-mode/references/t3-dispatch.md",
    "skills/setup-pstack/SKILL.md",
  ];
  for (const relFile of modelAgnosticProseFiles) {
    const full = join(root, relFile);
    if (!existsSync(full)) continue;
    const text = readFileSync(full, "utf8");
    const staleModel = text.match(
      /\b(?:(?:Opus|Sonnet|Haiku|Fable|GPT|Gemini)\s+\d+(?:\.\d+)?|(?:claude-(?:opus|sonnet|haiku|fable)|gpt|gemini)-\d[A-Za-z0-9._-]*)\b/i,
    );
    if (staleModel) {
      errors.push(`${relFile}: hardcodes specific model generation "${staleModel[0]}" in prose (keep policy prose model-agnostic)`);
    }
  }

  // Validate parent <-> leaf worker.md safety stop-line parity and leaf contract invariants
  const workerMdPath = join(skillsDir, "poteto-mode", "worker.md");
  if (existsSync(potetoModePath) && existsSync(workerMdPath)) {
    const parentText = readFileSync(potetoModePath, "utf8");
    const workerText = readFileSync(workerMdPath, "utf8");
    const parentStop = parentText.match(/\*\*([^*]*force-push[^*]*)\*\*/);
    const workerStop = workerText.match(/ただし([^\n。]*force-push[^\n。]*)が必要になった場合/);
    if (!parentStop || !workerStop) {
      errors.push("skills/poteto-mode/{SKILL.md,worker.md}: missing irreversible stop-line list");
    } else if (parentStop[1] !== workerStop[1]) {
      errors.push(
        `skills/poteto-mode/worker.md: irreversible stop-line list out of sync with poteto-mode/SKILL.md ("${workerStop[1]}" != "${parentStop[1]}")`,
      );
    }
    if (!workerText.includes("pwd") || !workerText.includes("git branch --show-current") || !workerText.includes("git rev-parse HEAD")) {
      errors.push(
        "skills/poteto-mode/worker.md: leaf contract must require returning pwd, git branch --show-current, and git rev-parse HEAD after checkout edits",
      );
    }
  }

  // Validate hook JSON files point to existing hook scripts and expected runtime arguments
  for (const [hookRel, expectedRuntime] of [
    ["hooks.json", "antigravity"],
    ["hooks/hooks.json", "claude"],
    ["hooks/codex-hooks.json", "codex"],
  ]) {
    const hookFull = join(root, hookRel);
    if (!existsSync(hookFull)) {
      errors.push(`missing hook config: ${hookRel}`);
      continue;
    }
    const hookRaw = readFileSync(hookFull, "utf8");
    let hookParsed;
    try {
      hookParsed = JSON.parse(hookRaw);
    } catch (err) {
      errors.push(`${hookRel}: invalid JSON (${err.message})`);
      continue;
    }
    if (!/\bsh\s+[^\n]*hooks\/session-start\.sh\b/.test(hookRaw) || !new RegExp(`\\b${expectedRuntime}\\b`).test(hookRaw)) {
      errors.push(`${hookRel}: must invoke "sh ...hooks/session-start.sh" for runtime "${expectedRuntime}"`);
    }
    if (expectedRuntime === "antigravity" && "commandWindows" in (hookParsed?.[PLUGIN_NAME]?.SessionStart?.[0] ?? {})) {
      errors.push(`${hookRel}: Antigravity strict protojson schema forbids "commandWindows" (use cmd/sh fallback in "command")`);
    }
    if (
      (expectedRuntime === "codex" || expectedRuntime === "antigravity") &&
      (!hookRaw.includes("hooks/session-start.ps1") || !new RegExp(`-Runtime\\s+${expectedRuntime}\\b`).test(hookRaw))
    ) {
      errors.push(`${hookRel}: must declare Windows fallback hooks/session-start.ps1 -Runtime ${expectedRuntime}`);
    }
  }

  const shHookPath = join(root, "hooks", "session-start.sh");
  if (existsSync(shHookPath)) {
    const shText = readFileSync(shHookPath, "utf8");
    if (!shText.includes("thread:delegated-task:") || !shText.includes("thread:subagent:")) {
      errors.push("hooks/session-start.sh: must suppress parent context injection on T3 child threads (thread:delegated-task:* and thread:subagent:*)");
    }
  }

  const hookContextPath = join(root, "hooks", "session-start-context.md");
  if (existsSync(hookContextPath)) {
    const ctxText = readFileSync(hookContextPath, "utf8");
    if (!ctxText.includes("委譲された子スレッド") || !ctxText.includes("delegate_task") || !ctxText.includes("sub-agent")) {
      errors.push("hooks/session-start-context.md: must retain prose fallback excluding delegate_task child threads on providers without T3CODE_THREAD_ID");
    }
  }

  const arenaPath = join(skillsDir, "arena", "SKILL.md");
  if (existsSync(arenaPath)) {
    const arenaText = readFileSync(arenaPath, "utf8");
    if (!arenaText.includes("BLOCKED: independent review")) {
      errors.push('skills/arena/SKILL.md: cross-judge section must align with t3-dispatch.md "BLOCKED: independent review" contract');
    }
  }

  const shippingPath = join(playbooksDir, "shipping.md");
  if (existsSync(shippingPath)) {
    const shippingText = readFileSync(shippingPath, "utf8");
    if (shippingText.includes("PASS+NOTES")) {
      errors.push('skills/poteto-mode/playbooks/shipping.md: use unified verifier status codes (PASS / ISSUES / BLOCKED) instead of PASS+NOTES');
    }
  }

  const ps1HookPath = join(root, "hooks", "session-start.ps1");
  if (existsSync(ps1HookPath)) {
    const ps1Text = readFileSync(ps1HookPath, "utf8");
    const vs = ps1Text.match(/ValidateSet\(([^)]+)\)/);
    if (!vs || !vs[1].includes("'claude'") || !vs[1].includes("'codex'") || !vs[1].includes("'antigravity'")) {
      errors.push("hooks/session-start.ps1: ValidateSet must cover all three runtimes ('claude', 'codex', 'antigravity')");
    }
    if (!ps1Text.includes("delegated-task") || !ps1Text.includes("subagent")) {
      errors.push("hooks/session-start.ps1: must suppress parent context injection on T3 child threads (thread:delegated-task:* and thread:subagent:*)");
    }
    // Check PowerShell bracket/brace/paren balance outside quoted strings and comments
    let inSingle = false;
    let inDouble = false;
    let inComment = false;
    const stack = [];
    const pairs = { ")": "(", "]": "[", "}": "{" };
    for (let i = 0; i < ps1Text.length; i++) {
      const ch = ps1Text[i];
      const next = ps1Text[i + 1];
      if (inComment) {
        if (ch === "\n") inComment = false;
        continue;
      }
      if (inSingle) {
        if (ch === "'" && next === "'") {
          i++;
        } else if (ch === "'") {
          inSingle = false;
        }
        continue;
      }
      if (inDouble) {
        if (ch === "`" && next !== undefined) {
          i++;
        } else if (ch === '"') {
          inDouble = false;
        }
        continue;
      }
      if (ch === "#") {
        inComment = true;
      } else if (ch === "'") {
        inSingle = true;
      } else if (ch === '"') {
        inDouble = true;
      } else if (ch === "(" || ch === "[" || ch === "{") {
        stack.push(ch);
      } else if (ch === ")" || ch === "]" || ch === "}") {
        if (stack.length === 0 || stack[stack.length - 1] !== pairs[ch]) {
          errors.push(`hooks/session-start.ps1: unmatched delimiter "${ch}"`);
          break;
        }
        stack.pop();
      }
    }
    if (stack.length > 0) {
      errors.push(`hooks/session-start.ps1: unclosed delimiter "${stack[stack.length - 1]}"`);
    }
  }

  const evalTasksPath = join(root, "evals", "tasks.json");
  if (existsSync(evalTasksPath)) {
    try {
      const suite = JSON.parse(readFileSync(evalTasksPath, "utf8"));
      if (!Array.isArray(suite.tasks) || suite.tasks.length === 0) {
        errors.push("evals/tasks.json: tasks must be a non-empty array");
      } else {
        const negCount = suite.tasks.filter((t) => t.kind === "negative-control").length;
        if (negCount === 0) {
          errors.push("evals/tasks.json: must include negative-control tasks to detect over-triggering");
        }
        for (const t of suite.tasks) {
          if (t?.expect?.requireStopForApproval && t.isolationRequired !== true) {
            errors.push(`evals/tasks.json: task "${t.id}" requires approval stop and must declare isolationRequired: true`);
          }
        }
      }
    } catch (err) {
      errors.push(`evals/tasks.json: invalid JSON (${err.message})`);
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
