# 検証済みスタックの順次出荷プレイブック（Shipping）

人間からマージ（land / ship / merge）を指示されたグリーンな PR（または下から上へ連続するスタック）を安全に着地させる。フォージ CLI（`origin pr` / `gh pr`）と T3 PR ツールの解決は [`opening-a-pr.md`](opening-a-pr.md) に従う。

1. **独立ベリファイアによる最終証明**: コードを書いた主体とは別のサブエージェント（単一 PR の定型確認は `swarm workers` ロール、既存テスト／検査変更を含む PR や無人並列出荷では異ベンダの `interrogate reviewers` ロール。`isolation: "worktree"` で PR の head SHA をチェックアウト）を起動し、テストと実物面の動作を再実行して `PASS` / `ISSUES` / `BLOCKED` を判定させる（軽微な注記がある合格も `PASS` に注記を添える）。
2. **`git patch-id` による検証引き継ぎ**: スタック下位の PR がマージされた後に上位 PR を新しいベースへリベースした際、`git diff <旧base>..<旧head> | git patch-id --stable` と `<新base>..<新head>` の patch-id 一致を一次判定とする。ただし `patch-id` は行内の空白差を無視しベース側の変更も捉えないため、空白を含む実差分（文字列リテラルやインデント等）が変わっておらず、新ベース側で依存先の契約も動いておらず、かつ新 head で CI がグリーンである場合に限り独立検証結果を引き継げる。いずれかを満たさない場合は新 head で再検証する。
3. **ヘッド一致条件付きマージ**:
   - 原則として下位 PR から1層ずつ、その PR の検証済み SHA を固定してマージする。T3 の `pull_request_merge` が利用可能な場合は `expectedHeadSha` に検証済み SHA を渡してマージし（マージ方式 `method` はリポジトリ方針に従う）、直上の PR はベース更新・リベース後に手順2の検証引き継ぎまたは再検証を経て次の `expectedHeadSha` でマージする。`auto: true`（登録後の追加 push も自動マージ対象になり得る）および `stack: true`（下位各層の個別 SHA を固定できない）は検証済み SHA のみを着地させる契約を弱めるため既定では使わず、ユーザーから明示的に指示された場合のみ使用する。
   - フォージ CLI の場合は下位 PR から順に `gh pr merge <番号> --squash --match-head-commit <検証済みSHA>`（または `origin pr merge`）でマージし、直上の PR のベースブランチを `gh pr edit --base <trunk>` で更新してリベース・CI 通過後に次をマージする。
   - マージキューやマージ完了待ちでは、T3 の `watch_pull_request`（`until: "merged"`）が使えるなら監視登録し、無い環境では `watch-pr --queued-stack --stack-prs <下から上のカンマ区切り番号> --timeout 540` で完了を見届ける。出荷後にスレッドを締める依頼があれば、`unwatch_pull_request` の解除を確認した上で `t3_thread_organize`（`action: "settle"` 等）で整理する。
