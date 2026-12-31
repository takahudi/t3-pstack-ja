# Worktree 安全整理プレイブック（Worktree Cleanup）

肥大化した git worktree を掃除するときは、未保存の作業や設定ファイルを絶対に消さない。

1. **監査スクリプトの実行**: `<poteto-mode ディレクトリ>/scripts/worktree-audit.sh --fetch`（統合先が既定ブランチと異なる場合は `-b origin/<branch>` を追加）を実行する（`GIT_OPTIONAL_LOCKS=0` で安全に9列の TSV `SIZE / AGE / MERGED / DIRTY / REMOTE / PR / LAST_CHAT / BUCKET / WORKTREE` を出力する。T3 は会話をファイルではなくスレッドで持つため `LAST_CHAT` 列は常に `-` になる）。
2. **T3 アクティブスレッドとの照合**: `LAST_CHAT` の代わりに `t3_thread_list`（`includeSubagents: true`）および `t3_thread_read`（必要なら `t3_worktree_list`）で各スレッドの `worktreePath` を確認し、稼働中スレッドが掴んでいる worktree を保護対象にする。
3. **保護バケットの厳守**: `DIRTY` に `wip:N`・`scratch:N`・`ignored:N`（`.env` 等のビルドキャッシュ外の gitignore ファイル）・`reflog:N`（どのブランチからも到達できない HEAD reflog 限定コミット）・`unknown` が含まれるもの、オープン PR があるもの、`PR` 列が `?`（`gh`/`origin` 未認証や `jq` 不在でオープン PR 未確認のもの、スクリプト側でも `safe` ではなく `review` になる）、アクティブスレッド使用中のものは自動削除候補から外し、人間に一覧を提示して確認を取る。
4. **`--force` なしの削除**: 人間の承認後、削除直前に稼働中ワーカーの不在（監査から時間が空いた場合は手順1〜3の再監査）を確認した上で、`safe` 対象のみビルドキャッシュ等を掃除して通常の `git worktree remove <path>`（**`--force` は使わない**）を実行する。通常の remove は未コミットの追跡・未追跡ファイルを拒否するが、`.env` 等の gitignore ファイルや HEAD reflog 限定コミットは拒否せず消してしまうため、保護判定は必ず手順1〜3の監査で担保する。
