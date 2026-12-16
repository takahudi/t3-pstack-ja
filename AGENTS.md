# AGENTS.md

このリポジトリで作業するエージェント・開発者向けの運用規約。

## ブランチと PR

- `main` への直接コミット・直接 push は禁止。必ず作業ブランチを切り、PR 経由でマージする。
- `main` は CI の `validate` ジョブ通過を必須とする。マージ時に `package.json` の版から `v<version>` タグと GitHub Release が自動作成される（`.github/workflows/release.yml`）。

## バージョン更新

- 配布物（`skills/`, `agents/`, `hooks/`, `hooks.json`, `models.json`, `assets/`, `.antigravity-plugin/`, `.claude-plugin/`, `.codex-plugin/`, `tools/install.mjs`）を変更する PR では、必ず版を上げる。
- 手編集はしない。`npm run version:bump -- patch|minor|major`（または `X.Y.Z`）で全マニフェスト5ファイルと `docs/index.html` を一括更新する。
- 判断基準: 互換を壊さない修正は `patch`、スキル・機能の追加は `minor`、スキル名・CLI・設定パスの破壊的変更は `major`。
- docs・README・CI・テストのみの PR は版据え置きでよい。CI で誤検知した場合のみ `skip-version-check` ラベルで回避する。

## PR 前の検証

```bash
npm run validate
npm test
node scripts/check-version-bump.mjs --base origin/main
```

## ローカル反映

- `node tools/install.mjs update` で全検出プロバイダへ反映する。単一プロバイダのみは `--target antigravity`（`claude` / `codex` / `kiro`、カンマ区切り可）。
- 反映状況とインストール済み版のズレは `node tools/install.mjs doctor` で確認する。
