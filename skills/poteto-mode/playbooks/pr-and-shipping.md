# PR 作成・Babysit・スタック出荷プレイブック

本ガイドは PR の作成、マージ可能状態までの育成（Babysit）、および検証済み PR スタックの順次マージ（Shipping）における確定的契約を定義する。

## 1. フォージ CLI と T3 PR ツールの解決

- T3 の `pull_request_*` / `watch_pull_request` / `unwatch_pull_request` ツールが利用可能な場合はそれを優先し、作成した PR は直ちにスレッドへリンクする。
- CLI 操作が必要な場合は、リポジトリで `origin` CLI が使えれば `origin pr`、それ以外は GitHub CLI（`gh pr`）を使う（Graphite `gt` は前提としない）。

## 2. PR を開く（Opening a PR）

1. **残存ワーカーの停止確認**: 作業ツリーを触ったサブエージェントがいる場合は `task_cancel` と `task_status` で完全停止を確認してから `git status` を点検する。
2. **履歴とコードの整理**: [`deslop`](../../deslop/SKILL.md) の観点で不要なスロップや言い訳コメントを掃除し、レビューしやすい小さな論理単位のコミットに整える。
3. **非ドラフトでの作成**: PR は原則としてレビュー可能状態（`draft: false` / `gh pr create` / `origin pr create --status open`）で開く。
   - タイトル: `type(scope): 要約`
   - 本文: 40行以内。`## Why`（ゴールと背景）、`## What changed`、`## Scope`、`## Tradeoffs`、`## Blast Radius`、`## Verification` のうち中身がある見出しだけを記載し、長いログや表は別ファイル・コメントへ分離してリンクする。

## 3. PR の育成・監視（Babysit）

PR をマージ可能状態（CI グリーン＋未解決レビュースレッド解消）まで駆動する。**明示的にマージを指示されない限り、Babysit 単体ではマージもベースブランチの勝手なリベースも行わない。**

### `watch-pr` スクリプトの確定的契約

同梱の `<poteto-mode ディレクトリ>/scripts/watch-pr/watch-pr`（Bun 実行）は GitHub PR の CI とレビュー沈静化（既定300秒、👀 リアクション保持上限1800秒）を監視し、NDJSON（`schemaVersion: 1`）と終了コードを返す。

- 単発の状態確認: `watch-pr --pr <番号> --status-only --timeout 120 --max-query-errors 2`
- ブロッカーまたは完了までの待機: `watch-pr --pr <番号> --timeout 540`
- **終了コード契約**:
  - `0`: `READY`（単体／スタック準備完了）、`COMPLETE`（マージキュー完了）、または `--status-only` の `STATUS`
  - `2`: `BLOCKER`（`merge-conflicts` — マージ競合）
  - `3`: `BLOCKER`（`review-threads` — 未解決レビュースレッド）
  - `4`: `BLOCKER`（`failing-checks` — CI 失敗）
  - `5`: `TIMEOUT`（チェック実行中・レビュー沈静化待ち等）→ T3 親スレッドなら `watch_pull_request` を設定してターンを終え、イベント通知で再開する
  - `6`: `BLOCKER`（`merge-gate`: `review-required` / `merge-blocked` / `changes-requested` / `draft-pr` / `closed-without-merge`）→ 人間の承認待ちならその旨を伝えて待機に入る
  - `7`: `BLOCKER`（`status-query` エラー）
  - `64`: CLI 引数エラー

### ブロッカー解消の原則

- **CI 失敗（終了コード `4`）**: 今回の差分に起因する失敗はログから根因を特定して修正・push する（[`fix-ci`](../../fix-ci/SKILL.md) 参照）。ベースブランチ由来の既存フレークである証拠がある場合は勝手に無関係な箇所を弄らず根拠を報告する。
- **レビュースレッド（終了コード `3`）**: [`references/bugbot-triage.md`](../references/bugbot-triage.md) の `fix` / `dismiss` / `ask` 基準で1件ずつ判定する。返信はシェル展開事故を防ぐため必ず `--input <json-file>` で送信する。

## 4. 検証済みスタックの順次出荷（Shipping）

人間からマージ（land / ship / merge）を指示されたグリーンな PR（または下から上へ連続するスタック）を安全に着地させる。

1. **独立ベリファイアによる最終証明**: コードを書いた主体とは別のサブエージェント（`swarm workers` ロール、`isolation: "worktree"` で PR の head SHA をチェックアウト）を起動し、テストと実物面の動作を再実行して `PASS` / `PASS+NOTES` / `FAIL` を判定させる。
2. **`git patch-id` による検証引き継ぎ**: スタック下位の PR がマージされた後に上位 PR を新しいベースへリベースした際、`git diff <旧base>..<旧head> | git patch-id --stable` と `<新base>..<新head>` の patch-id が一致し、かつ新 head で CI がグリーンであれば、同一パッチに対する独立検証結果をそのまま引き継げる。実質的な差分が変わった場合は再検証する。
3. **ヘッド一致条件付きマージ**: 下位 PR から順に `gh pr merge <番号> --squash --match-head-commit <検証済みSHA>`（または `origin pr merge`）でマージし、直上の PR のベースブランチを `gh pr edit --base <trunk>` で更新してリベース・CI 通過後に次をマージする。マージキュー利用時は `watch-pr --queued-stack --stack-prs <下から上のカンマ区切り番号> --timeout 540` で完了を見届ける。
