# 検証済みスタックの順次出荷プレイブック（Shipping）

人間からマージ（land / ship / merge）を指示されたグリーンな PR（または下から上へ連続するスタック）を安全に着地させる。フォージ CLI（`origin pr` / `gh pr`）と T3 PR ツールの解決は [`opening-a-pr.md`](opening-a-pr.md) に従う。

1. **独立ベリファイアによる最終証明**: コードを書いた主体とは別のサブエージェント（`swarm workers` ロール、`isolation: "worktree"` で PR の head SHA をチェックアウト）を起動し、テストと実物面の動作を再実行して `PASS` / `PASS+NOTES` / `FAIL` を判定させる。
2. **`git patch-id` による検証引き継ぎ**: スタック下位の PR がマージされた後に上位 PR を新しいベースへリベースした際、`git diff <旧base>..<旧head> | git patch-id --stable` と `<新base>..<新head>` の patch-id 一致を一次判定とする。ただし `patch-id` は行内の空白差を無視しベース側の変更も捉えないため、空白を含む実差分（文字列リテラルやインデント等）が変わっておらず、新ベース側で依存先の契約も動いておらず、かつ新 head で CI がグリーンである場合に限り独立検証結果を引き継げる。いずれかを満たさない場合は新 head で再検証する。
3. **ヘッド一致条件付きマージ**: 下位 PR から順に `gh pr merge <番号> --squash --match-head-commit <検証済みSHA>`（または `origin pr merge`）でマージし、直上の PR のベースブランチを `gh pr edit --base <trunk>` で更新してリベース・CI 通過後に次をマージする。マージキュー利用時は `watch-pr --queued-stack --stack-prs <下から上のカンマ区切り番号> --timeout 540` で完了を見届ける。出荷後にスレッドを締める依頼があれば、`unwatch_pull_request` の解除を確認した上で `t3_thread_organize`（`action: "settle"` 等）で整理する。
