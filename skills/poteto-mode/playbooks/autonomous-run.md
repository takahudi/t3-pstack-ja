# 自律ループ・Autopilot プレイブック

## 1. 自律ループ（Autonomous Run）

単一課題を無人駆動するときは、「時間」ではなく**反証可能な完了述語（パス／フェイルが機械判定できるチェック）**を終了条件にする。

- ユーザーが無人継続・定期ティックを求めた場合は T3 の `schedule_task`（スレッド紐づけ・わかりやすい `title` 付き、`everyMs` は `60000` 以上）で継続ティックを組み、返却された `scheduledTaskId` を控えて完了または停止時に必ず `delete_scheduled_task` で解除する（ID が不明な場合は `list_scheduled_tasks` でこのスレッドに紐づくタスクのみ特定し、別スレッドやユーザー作成など帰属が確認できないタスクは削除しない。通常の PR 待機には `schedule_task` ではなく `watch_pull_request` を使う）。イベント駆動で起動する場合は `schedule: { type: "webhook" }`（`signature`・`dedupe`・`filters` 付き）を使う（`webhookUrl` は作成時のみ返るため直ちに控える）。
- 各ステップは「仮説 → 最小変更 → 実物検証 → 前進ならコミット／非前進なら巻き戻し」で回し、分岐は [`show-me-your-work`](../../show-me-your-work/SKILL.md) の TSV に追記する。

## 2. 複数 PR の自律並列運用（Autopilot-full / Autopilot-stack）

複数タスクのキュー運用では、親スレッドは**コーディネーター兼最終審査官**に徹し、コード編集は各 PR 専任のオーナーサブエージェントへ分離する。

- **スコープとモード**:
  - **Autopilot-full**: 指定キューの各項目を `trunk` から並列オーナー（`delegate_task`、`mode: "async"`、`isolation: "worktree"`）で実装・PR 作成・独立検証まで進め、条件を満たしたものをマージする。オペレーター確認指定の項目、キュー外の PR、および「ゲートを緩める変更」（下記）はマージ可能状態で止める。
  - **Autopilot-stack**: スタック構成を許可し、独立検証と CI グリーン（マージ可能状態）で停止して**一切自動マージしない**。リベース時の検証引き継ぎは [`shipping.md`](shipping.md) の `git patch-id` と実差分・依存境界の確認条件に従う。
- **オーナーと独立検証の分離**:
  - 各オーナーは `${XDG_STATE_HOME:-~/.local/state}/t3-pstack-ja/` 配下の [`show-me-your-work`](../../show-me-your-work/SKILL.md) ログへ記録しながら `deslop`・テスト・PR 作成・自己検証を行う。親はオーナーのブリーフに「手順が指定するサブエージェント（`show-me-your-work` 3.2 の異ベンダ監査者など）に限って起動してよい（孫ワーカーはリーフのまま）」と明記する。
  - コード完成時の SHA に対し、親は実装に関与していない独立ベリファイア群（[`swarm`](../../swarm/SKILL.md) 経由で `interrogate reviewers` から親と異なるベンダへ絞った複数モデルファミリへラウンドロビン割り当て。異ベンダ審査・`single vendor: allow`・`BLOCKED: independent review` は [`t3-dispatch.md`](../references/t3-dispatch.md) 準拠）で実物面の動作証明を取る。CI グリーンだけでは絶対にマージしない。
  - 既存テストの削除・`skip`・閾値緩和・検査設定の allowlist 追加など「ゲートを緩める変更」は、独立ベリファイアの裏付けと親の承認を必須とし、オペレーターの事前承認がない限り `Autopilot-full` でも自動マージせずマージ可能状態で止める。
- **マージ直前のスマート衝突判定**: `trunk` 進行のたびに無闇なリベースはしない。マージ直前に `trunk` を fetch し、同一ファイル変更・競合・CI 定義変更があればリベース、ロックファイルのみの両側変更ならマージ結果での frozen install 成功確認、呼び出し元や依存先の変更ならマージ結果上でのテスト通過を確認してから着地させる。
- **1時間ごとの生存・ドリフト監査**: 長時間運用時は `schedule_task`（`{type: "interval", everyMs: 3600000}`）で定期監査し、返却された `scheduledTaskId` を保持する。無応答ワーカーを副作用（push やログ追記）の有無で判定して交代させ、変化があったティックのみ [`ketchup`](../../ketchup/SKILL.md) で簡潔に報告し、終了時に `delete_scheduled_task`（`scheduledTaskId` 指定）でスケジュールを削除する。停止指示が出たら即座に全オーナーを書き込みゼロで待機させる。
