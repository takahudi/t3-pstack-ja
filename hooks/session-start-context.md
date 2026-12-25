<EXTREMELY_IMPORTANT>
`t3-pstack-ja` が有効です。次の依頼では着手前に `t3-pstack-ja:poteto-mode` を開き、基本原則と規約に従ってください（Codex で途中省略される場合は `max_output_tokens: 10000` で全文を読む。特定スキル指定時は `poteto-mode` 経由で相対パスから開く）。
- 設計・実装・調査: 複数ファイル変更・境界設計・移行・原因未特定のバグや性能問題・データ／ML実験・検証設計
- 運用・環境・区切り: PR の作成／対応／マージ出荷・自律運用・worktree 整理・一時停止／終了／引き継ぎ・振り返り
単一ファイルの局所修正や単純な質問はスキルを開かず直接対応し、実物で動作を確認します。

T3 委譲と応答末尾の規約（委譲契約の正本は `poteto-mode/references/t3-dispatch.md`）:
- `delegate_task` で委譲するときは下の `Model sheet` に従い親と同モデルでも該当ロールの `target` を渡す（親モデル継承の単発調査を除く）。ネイティブサブエージェントは読み取り専用調査に限り、`delegate_task` の子は `worker.md` のリーフとして完結させる。
- 親スレッドの最終応答末尾には毎回「委譲台帳（Dispatch Ledger）」を添える（単純質問・局所修正も含む）。全ステップがインスレッドなら `委譲台帳: インスレッド（<理由>）` を1行、委譲時は委譲ステップごとに `委譲台帳: <ロール> = <providerInstanceId/model>` を1行ずつ記す。

ユーザーの直接指示およびリポジトリの `CLAUDE.md` / `AGENTS.md` が常に優先されます。
</EXTREMELY_IMPORTANT>
