# PR 作成・Babysit・スタック出荷プレイブック

本ガイドは PR の作成、マージ可能状態までの育成（Babysit）、および検証済み PR スタックの順次マージ（Shipping）における規約と安全境界を定義する。

## 1. フォージ CLI と T3 PR ツールの解決

- T3 の `pull_request_*` / `watch_pull_request` / `unwatch_pull_request` ツールが利用可能な場合はそれを優先し、作成した PR は直ちにスレッドへリンクする。
- CLI 操作が必要な場合は、リポジトリで `origin` CLI が使えれば `origin pr`、それ以外は GitHub CLI（`gh pr`）を使う（Graphite `gt` は前提としない）。

## 2. PR を開く（Opening a PR）

1. **残存ワーカーの停止確認**: 作業ツリーを触ったサブエージェントがいる場合は `task_cancel` と `task_status` で完全停止を確認してから `git status` を点検する。
2. **履歴とコードの整理**: [`deslop`](../../deslop/SKILL.md) の観点で不要なスロップや言い訳コメントを掃除し、レビューしやすい小さな論理単位のコミットに整える。
3. **非ドラフトでの作成**: PR は原則としてレビュー可能状態（`draft: false` / `gh pr create` / `origin pr create --status open`）で開く。
   - タイトル: `type(scope): 要約`。scope を付けない慣習のリポジトリでは `type: 要約` でよい。
   - 本文: [`technical-writing`](../../technical-writing/SKILL.md) の基準に従い1分で読める簡潔なブリーフィングにする（動機・変更内容・影響範囲・トレードオフ・実物検証のうち意味がある項目だけを書き、見出し言語はリポジトリの慣習に合わせる。長大なログや表は別ファイル・コメントへ分離してリンクする）。

## 3. PR の育成・監視（Babysit）

PR をマージ可能状態（CI グリーン＋未解決レビュースレッド解消）まで駆動する。**明示的にマージを指示されない限り、Babysit 単体ではマージ・勝手なリベース・force-push を行わない。**

モード選択、`watch-pr` スクリプトの引数・終了コード規約（`0 / 2 / 3 / 4 / 5 / 6 / 7 / 64`）、T3 `watch_pull_request` の登録・解除・子エージェント禁止ルール、コメント取得・JSON 経由返信の規約はすべて [`babysit`](../../babysit/SKILL.md) を正本として従う。レビュー指摘の `fix` / `dismiss` / `ask` 判定は [`references/bugbot-triage.md`](../references/bugbot-triage.md)、CI 失敗の根因修正は [`fix-ci`](../../fix-ci/SKILL.md) を使う。

## 4. 検証済みスタックの順次出荷（Shipping）

人間からマージ（land / ship / merge）を指示されたグリーンな PR（または下から上へ連続するスタック）を安全に着地させる。

1. **独立ベリファイアによる最終証明**: コードを書いた主体とは別のサブエージェント（`swarm workers` ロール、`isolation: "worktree"` で PR の head SHA をチェックアウト）を起動し、テストと実物面の動作を再実行して `PASS` / `PASS+NOTES` / `FAIL` を判定させる。
2. **`git patch-id` による検証引き継ぎ**: スタック下位の PR がマージされた後に上位 PR を新しいベースへリベースした際、`git diff <旧base>..<旧head> | git patch-id --stable` と `<新base>..<新head>` の patch-id 一致を一次判定とする。ただし `patch-id` は行内の空白差を無視しベース側の変更も捉えないため、空白を含む実差分（文字列リテラルやインデント等）が変わっておらず、新ベース側で依存先の契約も動いておらず、かつ新 head で CI がグリーンである場合に限り独立検証結果を引き継げる。いずれかを満たさない場合は新 head で再検証する。
3. **ヘッド一致条件付きマージ**: 下位 PR から順に `gh pr merge <番号> --squash --match-head-commit <検証済みSHA>`（または `origin pr merge`）でマージし、直上の PR のベースブランチを `gh pr edit --base <trunk>` で更新してリベース・CI 通過後に次をマージする。マージキュー利用時は `watch-pr --queued-stack --stack-prs <下から上のカンマ区切り番号> --timeout 540` で完了を見届ける。出荷後にスレッドを締める依頼があれば、`unwatch_pull_request` の解除を確認した上で `t3_thread_organize`（`action: "settle"` 等）で整理する。
