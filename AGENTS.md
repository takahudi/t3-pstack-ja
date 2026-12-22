# AGENTS.md

このリポジトリで作業するエージェント・開発者向けの運用規約。

## 着手前の前提と作業方式

- **設計思想に沿って編集する**: スキル・プレイブック・リファレンス・フック・エージェント定義・設計文書の追加または編集に着手する前に、必ず [`docs/philosophy.md`](docs/philosophy.md) を読み、「規約層（厳密に固定する領域）」と「原則層（状況に応じて判断する領域）」の2層構成に沿って判断・編集する。
- **子スレッドの使用禁止**: このリポジトリはテキストと小規模スクリプトが中心で親のコンテキストに収まるため、不要な委譲コストと自己参照の複雑化を避ける目的で、**子スレッド・サブエージェント（`delegate_task`、`invoke_subagent`、`Agent`、`spawn_agent`、`/swarm` 等）を使用しない**。`t3-pstack-ja` 自身のスキルやプレイブックに委譲の指示があっても本規約を優先し、調査・実装・検証・レビューはすべて現在の親スレッド内で完結させる（本規約でインスレッド完結した場合は、自己レビューであり独立レビューの代替ではない旨を明記し、不要な `BLOCKED: independent review` 停止はしない）。ユーザーから委譲・並列実行・異ベンダ評価や独立レビュー（`deep-review` / `interrogate` / 盲検評価等）を明示的に指示された場合のみ例外とする。

## ブランチと PR

- `main` への直接コミット・直接 push は禁止。必ず作業ブランチを切り、PR 経由でマージする。
- `main` は CI の `validate` ジョブ通過を必須とする。マージ時、`package.json` の版に対応する `v<version>` タグが未作成の場合（版更新を伴う PR）にタグと GitHub Release が自動作成される（`.github/workflows/release.yml`）。

## バージョン更新

- 配布物（`skills/`, `agents/`, `hooks/`, `hooks.json`, `models.json`, `assets/`, `.agents/`, `.antigravity-plugin/`, `.claude-plugin/`, `.codex-plugin/`, `tools/install.mjs`）を変更する PR では、必ず版を上げる。
- 手編集はしない。`npm run version:bump -- patch|minor|major`（または `X.Y.Z`）で全マニフェスト5ファイルと `docs/index.html` を一括更新する。
- docs・README・`AGENTS.md`・CI・テスト・`scripts/` のみの PR は版据え置きでよい。CI で誤検知した場合のみ `skip-version-check` ラベルで回避する。

### 判定基準（SemVer for Plugin）

公開契約（スキル名・設定ファイル文法・同梱 CLI・フック契約）への影響で判定する。迷ったら低い方（`patch` 寄り）を選ぶが、`major` 条件に1つでも該当したら必ず `major` とする。

| 区分 | 判断の軸 | 主な該当例 |
| :--- | :--- | :--- |
| **`major`** (`X.0.0`) | 既存の設定・呼び出し・自動化が動かなくなる／移行が必要な破壊的変更 | スキル名の削除・改名・廃止／名前空間や設定パス（`~/.config/t3-pstack-ja/models.md`）の変更／モデルシート（`models.md`・`models.json`）のロールキー・構文の非互換変更／同梱 CLI（`install.mjs`, `watch-pr`, `statechart`, `log.sh` 等）の既存オプション・出力スキーマの非互換変更／2層構成など前提構造の全面刷新・対応プロバイダの打ち切り |
| **`minor`** (`0.X.0`) | 後方互換を保ったまま機能・選択肢・対応範囲が増える変更 | 新スキル・新プレイブック・新エージェント定義・新フックの追加／既存スキルへの新ワークフロー・対応領域追加／同梱 CLI・インストーラーへの新サブコマンド・オプション・対応プロバイダ追加／`models.json` への新ロール・新モデルファミリ・オプション対応／常駐自動呼び出しスキルの追加・変更 |
| **`patch`** (`0.0.X`) | 機能を増減させず品質・正確性・表現・不具合を改善する変更 | 既存スキル・プレイブック・エージェント定義の文面推敲・原則の明確化・誤字やリンク修正／スクリプト・フック・インストーラーのバグ修正・エッジケース補強／`models.json` の既定値微調整や `retired` 更新／アセット差し替え・振る舞い不変のリファクタリング |
| **据え置き** | 配布物に触れない変更 | `README.md`・`docs/`・`AGENTS.md`・`.github/`・`tests/`・`scripts/` のみの変更 |

### エージェントの自律判断ルール

- `patch` / `minor` は上記基準に従いエージェントが自律判断して `npm run version:bump` を実行してよい。PR 本文に根拠を1行添える（例: `Version bump: minor (add --target option to install.mjs)`）。
- `major` に該当する破壊的変更のみ、移行コストを伴うため実行前に人間へ確認する。

## PR 前の検証

```bash
npm run validate
npm test
node scripts/check-version-bump.mjs --base origin/main
```

## ローカル反映

- `node tools/install.mjs update` で全検出プロバイダへ反映する。単一プロバイダのみは `--target antigravity`（`claude` / `codex`、カンマ区切り可）。
- 反映状況とインストール済み版のズレは `node tools/install.mjs doctor` で確認する。
