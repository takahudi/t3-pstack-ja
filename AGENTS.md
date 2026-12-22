# AGENTS.md

このリポジトリで作業するエージェント・開発者向けの運用規約。

## 着手前の前提と作業方式

- **`poteto-mode` の自動適用を対象外とする**: このリポジトリは `t3-pstack-ja` 自身の開発用であるため、セッション開始フックの案内より本ファイルを優先し、`poteto-mode` の自動読込・自動委譲は行わない（`/babysit` 等の個別スキルはユーザーから明示指定されたときのみ使用する）。
- **設計思想に沿って編集する**: スキル・プレイブック・リファレンス・フック・エージェント定義・設計文書・`AGENTS.md` の追加・編集・削除に着手する前に、必ず [`docs/philosophy.md`](docs/philosophy.md) を読み、「規約層（厳密に固定する領域）」と「原則層（状況に応じて判断する領域）」の2層構成に沿って判断・編集する。
- **調査・実装・検証は親スレッドで完結させる**: このリポジトリはテキストと小規模スクリプトが中心で親のコンテキストに収まるため、調査・実装・検証で子スレッド・サブエージェント（`delegate_task`・`invoke_subagent`・`Agent`・`spawn_agent`・`/swarm` 等）は使用しない（ユーザーから明示的に委譲や並列実行を指示された場合を除く）。
- **設計・スキル変更時は独立レビューを1名だけ通す**: スキル・プレイブック・リファレンス・フック・エージェント定義・設計文書・`AGENTS.md` を追加・編集・削除した場合（単なる誤字修正やビルド再生成のみを除く）は、会話バイアスを外すため、PR 作成前（またはマージ前）に親の会話履歴を持たない**読み取り専用の子スレッド1名**（`delegate_task`, `role: "review"`, `isolation: "shared"`）で [`docs/philosophy.md`](docs/philosophy.md) とリポジトリ全体の整合性を監査する。モデルはモデルシートの `interrogate reviewers` から親と異なるベンダを優先して1名選ぶ（異ベンダが選べない環境では同一モデルの新鮮な子スレッドで代替してよく、単一ベンダ構成である旨を明記する）。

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

- スキル・プレイブック・リファレンス・フック・エージェント定義・設計文書・`AGENTS.md` を追加・編集・削除した場合は、上記の読み取り専用独立レビュー（1名）を完了させる。

```bash
npm run validate
npm test
node scripts/check-version-bump.mjs --base origin/main
```

## ローカル反映

- `node tools/install.mjs update` で全検出プロバイダへ反映する。単一プロバイダのみは `--target antigravity`（`claude` / `codex`、カンマ区切り可）。
- 反映状況とインストール済み版のズレは `node tools/install.mjs doctor` で確認する。
