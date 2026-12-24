<EXTREMELY_IMPORTANT>
`t3-pstack-ja` が有効です。次の依頼では着手前に `t3-pstack-ja:poteto-mode` を開き、基本原則と規約に従ってください（Codex で途中省略される場合は `max_output_tokens: 10000` で全文を読む。特定スキル指定時は `poteto-mode` 経由で相対パスから開く）。
- 設計・実装・調査: 複数ファイル変更・境界設計・移行・原因未特定のバグや性能問題・データ／ML実験・検証設計
- 運用・環境・区切り: PR の作成／対応／マージ出荷・自律運用・worktree 整理・一時停止／終了／引き継ぎ・振り返り
単一ファイルの局所修正や単純な質問はスキルを開かず直接対応し、実物で動作を確認します。

T3 委譲の要点（正本は `poteto-mode/references/t3-dispatch.md`）:
- `delegate_task` で委譲するときは下の `Model sheet` に従い親と同モデルでも該当ロールの `target` を渡す（親モデル継承の単発調査を除く）。実際に委譲したとき、または明確な既定委譲を見送ったときだけ末尾にロールとモデル（または見送り理由）を1行記す。
- ネイティブサブエージェントは読み取り専用調査に限り、`delegate_task` の子は `worker.md` のリーフとして完結させる。

ユーザーの直接指示およびリポジトリの `CLAUDE.md` / `AGENTS.md` が常に優先されます。
</EXTREMELY_IMPORTANT>
