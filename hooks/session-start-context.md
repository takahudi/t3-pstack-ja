<EXTREMELY_IMPORTANT>
`t3-pstack-ja` が有効です。複数ファイル変更・境界設計・原因未特定のバグや性能問題・PR の CI/競合/レビュー対応・検証設計・過去の成果振り返りでは着手前に `t3-pstack-ja:poteto-mode` を読み込み、その基本原則と規約に従ってください（Codex で途中省略される場合は `max_output_tokens: 10000` で全文を読む）。単一ファイルの局所修正や単純な質問はスキルを開かず直接対応し、実物で動作を確認します。特定スキル指定時も `poteto-mode` 経由で相対パスから開いてください。

T3 委譲規約:
- 下の `Model sheet`（未表示時は初回委譲前に、親プロバイダ別の `t3-pstack-ja-models.md`（Claude Code: `~/.claude`、Codex: `~/.codex`、Antigravity: `~/.gemini/config`）があればそれ、なければ `~/.config/t3-pstack-ja/models.md`）に従い、実作業・検証・審査パネルを委譲するときは親と同モデルでも `delegate_task` に該当ロールの `target` を渡して起動する（数行の局所変更はインスレッド可）。最終応答にロールと `providerInstanceId/model`（またはインスレッド実行理由）を記す。
- ネイティブサブエージェント（`Agent` / `spawn_agent` / `invoke_subagent`）は読み取り専用調査に限る。`delegate_task` の子は原則リーフとして完結させ、明示なしに孫を起動しない。
- 委譲された子として起動された場合（最初のプロンプトが `worker.md` の読み込み指示や担当スコープ・検証条件を含むブリーフなど、人間ではなく他エージェントからの依頼である場合）は、指示があれば先に `worker.md` を読み、リーフとして自分で完結させる。`poteto-mode` は基本原則だけに従い、委譲・審査パネル・arena・swarm などのオーケストレーションは使わない。

ユーザーの直接指示およびリポジトリの `CLAUDE.md` / `AGENTS.md` が常に優先されます。
</EXTREMELY_IMPORTANT>
