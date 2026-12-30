# PR 作成プレイブック（Opening a PR）

## 1. T3 PR ツールとフォージ CLI の解決

T3 の PR ツール（`pull_request_create` 等）が使える環境ではそれを優先し、非 T3 環境やリポジトリ固有ラッパーが必要な場合のみ `origin pr`（あれば）→ `gh pr`（または指定 CLI）の順で使う（Graphite `gt` は前提としない。CLI で作成・push した PR は T3 環境なら直ちに `link_pull_request` / `link_pull_requests` でリンクする）。

## 2. PR を開く（Opening a PR）

1. **残存ワーカー停止と履歴整理**: 作業ツリーを触ったサブエージェントがいる場合は `task_cancel` → `task_status` で完全停止を確認し、[`deslop`](../../deslop/SKILL.md) の観点で掃除して論理単位のコミットに整える。
2. **規約・テンプレート優先の作成**:
   - **優先順位**: ユーザーの直接指示 ＞ リポジトリ規約（`AGENTS.md` / `CLAUDE.md` / `CONTRIBUTING.md` および `.github/pull_request_template.md`・`.github/PULL_REQUEST_TEMPLATE/` 等） ＞ 下記の既定値。
   - **テンプレートの明示読込**: `pull_request_create` も `gh pr create --body` も本文を渡すとテンプレートが自動挿入されないため、テンプレートが存在する場合は先に読んで構造を埋める（複数ある場合は変更種別に合うものを選ぶ）。
   - **既定値**: レビュー可能状態（`draft: false`）、タイトルは `type(scope): 要約`（または `type: 要約`）、本文は [`technical-writing`](../../technical-writing/SKILL.md) に従い1分で読めるブリーフィング（動機・変更内容・影響範囲・実物検証のうち意味がある項目のみ。既存テストや検査設定を変更した場合はその根拠を独立して明記し、長大なログや表は別所へ分離してリンクする）。
