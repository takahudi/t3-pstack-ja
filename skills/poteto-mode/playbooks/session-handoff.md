# セッション引き継ぎと安全な一時停止プレイブック（Session Pickup / Pause Safely）

- **引き継ぎ（Session Pickup / リモート引き継ぎ）**: 既存ブランチや別スレッドを引き継ぐ際は、同一プロジェクト内の `t3_thread_search` / `t3_thread_read` と git 履歴・TSV ログから「完了済みの意思決定」を復元して二度手間を避ける一方、**最終的な動作主張だけは自己申告を鵜呑みにせず実物アーティファクトで再確認**する。進行中の本スレッドを別マシンへ移す場合は `t3_thread_handoff` を使う。
- **安全な一時停止と完了整理（Pause Safely / Settle）**: 作業を途中で止めるときは、稼働中の子タスクをすべて `task_cancel` して停止を確認し、稼働中の `schedule_task`（`delete_scheduled_task`）と PR 監視（`unwatch_pull_request`）を解除する。その上で中途半端な変更をローカルの `wip:` コミットに収め（リモート push や PR 作成はしない）、再開に必要な現在地・残課題・検証コマンドを `/tmp/<slug>-resume.md` に書き出してパスを伝える。完了してスレッドを閉じる依頼があれば、スケジュール（`delete_scheduled_task`）と PR 監視（`unwatch_pull_request`）を解除した上で `t3_thread_organize`（`action: "settle"` 等）で整理する。
