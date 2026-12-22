# PR 作成プレイブック（Opening a PR）

## 1. フォージ CLI と T3 PR ツールの解決

- T3 の `pull_request_*` / `watch_pull_request` / `unwatch_pull_request` ツールが利用可能な場合はそれを優先し、作成した PR は直ちにスレッドへリンクする。
- CLI 操作が必要な場合は、リポジトリで `origin` CLI が使えれば `origin pr`、それ以外は GitHub CLI（`gh pr`）を使う（Graphite `gt` は前提としない）。

## 2. PR を開く（Opening a PR）

1. **残存ワーカーの停止確認**: 作業ツリーを触ったサブエージェントがいる場合は `task_cancel` と `task_status` で完全停止を確認してから `git status` を点検する。
2. **履歴とコードの整理**: [`deslop`](../../deslop/SKILL.md) の観点で不要なスロップや言い訳コメントを掃除し、レビューしやすい小さな論理単位のコミットに整える。
3. **非ドラフトでの作成**: PR は原則としてレビュー可能状態（`draft: false` / `gh pr create` / `origin pr create --status open`）で開く。
   - タイトル: `type(scope): 要約`。scope を付けない慣習のリポジトリでは `type: 要約` でよい。
   - 本文: [`technical-writing`](../../technical-writing/SKILL.md) の基準に従い1分で読める簡潔なブリーフィングにする（動機・変更内容・影響範囲・トレードオフ・実物検証のうち意味がある項目だけを書き、見出し言語はリポジトリの慣習に合わせる。長大なログや表は別ファイル・コメントへ分離してリンクする）。
