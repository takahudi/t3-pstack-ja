# T3 オーケストレーション・モデル解決の規約

本ファイルは `poteto-mode`・`arena`・`swarm`・`interrogate`・`deep-review`・`setup-pstack` が共通して従う T3 Code 上の委譲・worktree・モデル解決仕様の**単一情報源**である。

## 1. モデル設定シートの解決順序と文法

1. 親スレッドのプロバイダ別シートがあればそれを読む。パスは Claude Code: `${CLAUDE_CONFIG_DIR:-~/.claude}/t3-pstack-ja-models.md`、Codex: `${CODEX_HOME:-~/.codex}/t3-pstack-ja-models.md`、Antigravity: `$HOME/.gemini/config/t3-pstack-ja-models.md`（T3 の `GEMINI_HOME` ではなく実ホーム基準）。
2. 親プロバイダ別シートがなければマシン共通の `~/.config/t3-pstack-ja/models.md`（`$XDG_CONFIG_HOME` 設定時は `$XDG_CONFIG_HOME/t3-pstack-ja/models.md`）を読む。どちらもなければプラグインルートの [`models.json`](../../../models.json) に定義されたロール既定値を使用する。
   - 選ばれたシート1枚がファイル単位で丸ごと効く（親プロバイダ別シートと共通シートのロール単位のマージはしない）。親プロバイダ別シートで行のないロールは共通シートではなく `models.json` の既定値になる。
   - セッション開始フックですでにシステムメッセージ末尾に `Model sheet (<path>)` が注入されている場合は、そのパスが上の順で選ばれたシートなので再読込不要。シートに `# defaults: 3` 行がない場合は旧バージョンの設定なので、記載行はそのまま尊重しつつセッション中1回だけ `/t3-pstack-ja:setup-pstack` の再実行を案内する。
3. 各エントリの形式は `<providerInstanceId>/<modelId> [<optionId>=<value> ...]`、または親モデルを引き継ぐ `inherit-parent`（別名 `auto`）である。
   - 最初の `/` の前が `delegate_task` の `target.providerInstanceId`、後ろ全体が `target.model`（OpenCode 等の `provider/model` 形式を含む）、キー値ペアが `target.options` に1対1対応する。
   - `inherit-parent` または `auto` の場合は `delegate_task` の `target` を省略する。

### ロール一覧（`models.json` と完全一致する小文字英語キー）

- 単一ターゲットロール:
  - `feature, refactoring`（機能実装・リファクタリング）
  - `bug-fix`（バグ原因調査・修正）
  - `perf-issue`（性能分析・改善）
  - `hillclimb`（反復最適化ループ）
  - `judgment and prose`（設計判断・文書推敲・単発のコード衛生監査）
  - `swarm workers`（並列スライス処理・定型検証・履歴採掘ワーカー）
- カンマ区切りリストロール（通常は実ターゲットに2ファミリ以上、ただし `arena cross-judge pool` は `inherit-parent` / `auto` 不可かつ2ベンダ以上。シートに `single vendor: allow` がある明示オプトイン環境のみ1ベンダ・実ターゲット1件以上を許容）:
  - `arena runners`（並列競作ランナー。リスト要素数＝起動数。`single vendor: allow` かつ1要素時は2ワーカーに展開）
  - `arena cross-judge pool`（異ベンダ審査員候補リスト。`inherit-parent` / `auto` 不可。`arena` の審査や `show-me-your-work` の独立監査で、親と異なるベンダの先頭1件を使用）
  - `interrogate reviewers`（敵対的レビュー・深層監査パネル）
- 制御行（任意）:
  - `single vendor: allow`（または `off` / 省略。社内制約などで1ベンダしか使えない環境向けの明示オプトイン）
  - `session hook: on`（または `off`）
- 読み取り専用探索の例外: 親と同じ文脈理解を保ちたい単発のコード構造探索（`how` 等）は、読み取り専用のネイティブサブエージェント（`Agent` / `spawn_agent` / `invoke_subagent`）または `target` を省略した `delegate_task`（`role: "research"`、親モデル継承）のどちらかを使う。

### モデルファミリとベンダ判定・フォールバック

- **ファミリ名**: モデル ID の最後の `/` 以降における先頭セグメント（`claude`, `gpt`, `gemini`, `grok` 等）。ただし `claude-fable-*` はパネル多様性判定において独立ファミリ `claude-fable` として扱う。
- **異ベンダ審査の制約**（`arena` クロスジャッジ・`deep-review` 出荷前独立ゲート・`show-me-your-work` 監査・`shipping` の既存テスト／検査変更 PR や無人並列出荷〔`autonomous-run`〕の独立ベリファイア・`eval-and-skills` の盲検審査。単一 PR の定型確認は対象外）:
  - 審査員・必須独立レビュアーには `inherit-parent` / `auto` を使わず必ず実ターゲットを選ぶ。
  - 既定では親（実装者）モデルと**同一ベンダ**のモデルを選ばない（このベンダ判定では `claude-fable-*` も Claude と同一ベンダとみなす）。`deep-review` のように複数名を選ぶ場合も、親と異なるベンダへ先に絞ってから異なるファミリを選ぶ（`interrogate reviewers` 内だけで異ベンダが不足する場合は、同一シートまたは既定値の `arena cross-judge pool` にある異ベンダ実ターゲットから補完する。利用可能な異ベンダが1社1ファミリのみの2ベンダ環境では、親と同一ベンダを混ぜず、その異ベンダ候補を2軸それぞれに独立ブリーフで割り当ててよい）。
  - モデルシートに `single vendor: allow` が明示設定されている環境のみ、異ベンダ不在で停止せず同一ベンダ内で可能な限り別モデルまたは別推論設定＋独立ブリーフ／別 worktree で実行してよい。この場合、**最終報告の冒頭に「単一ベンダ構成（異ベンダ独立保証なし）」と必ず明記する**。
- **ターゲット拒否時のフォールバックとオプション制約**:
  - 有効なターゲットは `canRunChildTask: true` かつ `canRunCrossProviderChildTask !== false` のプロバイダが列挙するモデルに限る。同じ不正ターゲットは再送しない。
  - `orchestrator_capabilities`（必要なら `search` 引数）から同一ファミリの利用可能ターゲットへ切り替える。
  - 同一ファミリにも候補がない場合：通常の作業ロールは `target` を省略してフォールバックした事実を応答に明記する。一方、必須の独立審査・クロスジャッジでは `target` 省略で親モデルへフォールバックせず、`single vendor: allow` オプトインがなければ `BLOCKED: independent review` と報告する。
  - 有償の高速・優先・拡張計算オプションは渡さない（`fastMode` は値によらず禁止、`serviceTier` は `default` 以外禁止、`ultracode` は `false` 以外禁止。モデルを問わず標準速度・標準枠で動かす）。推論レベル（`effort` / `reasoningEffort` / `thought_level`）は `none` / `minimal` / `low` / `medium` / `high` / `xhigh` の範囲とし、`xhigh` を上限とする。

## 2. T3 ツール解決・委譲基準・Worktree 分離の契約

- **T3 遅延ロードツールの解決（不在と早合点しない）**:
  - T3 の個別ツール（`pull_request_*`・`watch_pull_request`・`ci_logs`・`html_preview`・`html_render`・`preview_*`・`device_*`・`t3_thread_*`・`t3_worktree_*`・`schedule_task`・`request_secret` 等）は初期ツール宣言に露出していなくても、まず `tool_search` でスキーマを引き `tool_call`（MCP 非露出時は `T3_ACP_MCP_NODE` による `acp-mcp-call`）で呼ぶ。`tool_search` でも見つからない場合のみ非対応環境としてフォールバックする。
- **委譲する3条件（儀式的な単発委譲をしない）**:
  - 委譲は **(1) 異ベンダ／新鮮な目による独立性が必要（審査・監査・競作）、(2) 独立した書き込み境界の並列実行で壁時計時間が縮む、(3) 大量ログ・大規模探索・複数スレッド採掘など生データが親のコンテキスト窓を汚す** のいずれかを満たすときに限定する。親の文脈で一貫して扱える数ファイル規模の調査・実装・修正はインスレッドで完結させる。
- **基本パラメータとブリーフ先頭契約**:
  - スレッドで初めて `delegate_task` を呼ぶ前に `orchestrator_capabilities` を1回呼び、親モデル（`inheritedModel`）と利用可能なプロバイダ・ターゲットを確認する。
  - `mode: "async"` を基本とし、一意でリトライ時に安定した `clientRequestId` を付与し `taskId` を保持する（稼働中の子がある間は完了で自動起床するためポーリングしない）。
  - 子は親の会話履歴を持たないため、対象パスはすべて**絶対パス**で渡す（大きな本文の丸貼りはしない）。
  - ブリーフ1行目は `まず <poteto-mode ディレクトリの絶対パス>/worker.md を読んで従うこと（別マシン環境などで見つからない場合は ${CLAUDE_CONFIG_DIR:-~/.claude}/plugins/{marketplaces,cache}/、${CODEX_HOME:-~/.codex}/plugins/{marketplaces,cache}/、${T3CODE_HOME:-~/.t3}/userdata/providers/antigravity/*/config/plugins/ 配下の t3-pstack-ja にある skills/poteto-mode/worker.md〔複数版があれば最新版〕を読むこと）。` とする。
- **ターン終了時の再開保証**:
  - 稼働中の子が1つもなくなると、スレッドを再開できるのはユーザー、`watch_pull_request`、このスレッドに紐づく `schedule_task`、`t3_background_wait` で待つシェルに限られる。
  - ターンを終える前に、着手可能なすべての作業単位について `delegate_task` の子を起動するか、待機理由と再開契機をタスクリストまたはトラッカーへ記録する。ユーザー待ちだけが残った状態で終える場合は、完了ではなく停止として報告する。
- **Worktree 分離（書き込み競合の防止）**:
  - チェックアウト分離は `delegate_task` の `isolation: "worktree"` に一本化する（手動の worktree 作成はしない）。親が一切編集せず単一ワーカーだけが動く場合のみ `isolation: "shared"` でよい。
  - 並列ライターや親・他ワーカーと並行して動く場合は `isolation: "worktree"` を指定する。T3 は親の `HEAD` から新しい worktree とブランチを作るため、**土台の未コミット変更は起動前に必ずコミットする**。
  - **別コミット・PR head・未コミット変更を別 worktree で検証する場合**: 親の `HEAD` 以外を起点にするワーカーは読み取り専用でも `isolation: "worktree"` で起動し、`git fetch` と `git reset --hard <ref>` で対象へ合わせるよう指示する。未コミット変更を含めて検証させる場合は、親で `git diff --binary HEAD` のパッチとスコープ内の新規未追跡ファイルを各 worktree へ反映し、対象ファイル集合の一致を確認してから作業させる。
  - **非 git 環境**: `isolation: "worktree"` が使えない場合は、出力先ディレクトリ（`/tmp/<slug>/candidate-<n>/` 等）を物理分離するか直列で実行する。
  - T3 管理の worktree ブランチ名は実行中に変わり得るため、`isolation: "worktree"` のワーカーには応答末尾に `pwd`・`git branch --show-current`・`git rev-parse HEAD` を添えさせ、確認後に `git merge <branch>` で取り込む。
- **放棄・交代時の確実な停止**:
  - ワーカーのやり直しや最終コミット・PR 作成へ進む前は、`task_cancel` を呼び `task_status` が完了状態（`hasPendingChildRuns` なし）になることを確認してから作業ツリーを操作する。

## 3. 応答末尾の実行体制（Dispatch Ledger）

`t3-pstack-ja` の適用と担当モデルの割当を毎ターン可視化するため、親スレッドがターンを終える応答の末尾に毎回置く（単純質問・局所修正・待機や途中経過で終えるターン・本文でモデル名に触れた場合も省略せず、他の末尾セクションより後に置く。ただし JSON・コード・文面のみの生出力を直接求められた場合や、`poteto-mode` を対象外とするリポジトリ規約がある場合はそちらを優先して省略する）。

- **対象**: このターンで起動した委譲・稼働中の委譲・結果を受け取り報告する委譲。
- **対象が0件のとき**: `実行体制: インスレッド（<理由>）` を1行記す。
- **対象が1件以上のとき**（独立レビューのみ・ネイティブ調査・待機ターンを含む）: 委譲ごとに `実行体制: <ロールまたは用途> = <providerInstanceId/model>`（`target` 省略時は `inherit-parent`、ネイティブ調査は `native/<種別>`）を1行ずつ記し、親のインスレッド作業も併用したときは `実行体制: インスレッド（<担当・理由>）` を併記する。
