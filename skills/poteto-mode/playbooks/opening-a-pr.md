# PR 作成プレイブック（Opening a PR）

## 1. T3 PR ツールとフォージ CLI の解決

- T3 の PR ツール（`pull_request_create` / `pull_request_update` / `pull_request_read` / `pull_request_merge` / `watch_pull_request` / `unwatch_pull_request`）が利用可能な環境では、ユーザーから別 CLI の使用を明示されない限りそれを優先する。`pull_request_create` は push・PR 作成・スレッドへのリンクを一括で行う。
- ユーザー指定、非 T3 環境、または T3 ツールで代替できないリポジトリ固有のラッパー CLI が必要な場合は、リポジトリで `origin` CLI が使えれば `origin pr`、それ以外は GitHub CLI（`gh pr`）または指定 CLI を使う（Graphite `gt` は前提としない）。CLI で作成・push した PR は T3 環境なら直ちに `link_pull_request`（複数なら `link_pull_requests`）でスレッドへリンクする。

## 2. PR を開く（Opening a PR）

1. **残存ワーカーの停止確認**: 作業ツリーを触ったサブエージェントがいる場合は `task_cancel` と `task_status` で完全停止を確認してから `git status` を点検する。
2. **履歴とコードの整理**: [`deslop`](../../deslop/SKILL.md) の観点で不要なスロップや言い訳コメントを掃除し、レビューしやすい小さな論理単位のコミットに整える。
3. **規約・テンプレートの確認と作成**:
   - **優先順位（内容・形式）**: ユーザーの直接指示 ＞ リポジトリ規約（`AGENTS.md` / `CLAUDE.md` / `CONTRIBUTING.md` および `.github/pull_request_template.md`・`.github/PULL_REQUEST_TEMPLATE/` 等のテンプレート） ＞ 下記の既定値。
   - **PR テンプレートの読込**: `pull_request_create` も `gh pr create --body` も本文を明示するとテンプレートが自動挿入されないため、リポジトリにテンプレートがある場合は先に読んでその構造に沿って埋める（`.github/PULL_REQUEST_TEMPLATE/` に複数ある場合は変更種別に最も合うものを選び、判断できないときはユーザーへ確認する。[`technical-writing`](../../technical-writing/SKILL.md) の原則は各欄の書き方に適用する）。
   - **既定値（規約・テンプレートで明示されていない項目に適用）**:
     - 状態: 原則としてレビュー可能状態（`draft: false` / `gh pr create` / `origin pr create --status open`）。
     - タイトル: `type(scope): 要約`。scope を付けない慣習のリポジトリでは `type: 要約` でよい。
     - 本文: [`technical-writing`](../../technical-writing/SKILL.md) の基準に従い1分で読める簡潔なブリーフィングにする（動機・変更内容・影響範囲・トレードオフ・実物検証のうち意味がある項目だけを書き、見出し言語はリポジトリの慣習に合わせる。長大なログや表は別ファイル・コメントへ分離してリンクする）。
