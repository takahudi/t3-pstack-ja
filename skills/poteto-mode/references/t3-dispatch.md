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
  - `judgment and prose`（設計判断・文書推敲）
  - `swarm workers`（並列スライス処理・定型検証ワーカー）
- カンマ区切りリストロール（通常は最低2つ以上の異なるモデルファミリを含むこと。シートに `single vendor: allow` がある明示オプトイン環境のみ1ファミリ構成を許容）:
  - `arena runners`（並列競作ランナー。リスト要素数＝起動数）
  - `arena cross-judge pool`（異ベンダ審査員候補リスト。親と異なるベンダの先頭1件を使用）
  - `interrogate reviewers`（敵対的レビュー・深層監査パネル）
- 制御行（任意）:
  - `single vendor: allow`（または `off` / 省略。社内制約などで1ベンダしか使えない環境向けの明示オプトイン）
  - `session hook: on`（または `off`）

### モデルファミリとベンダ判定

- **ファミリ名**: モデル ID の最後の `/` 以降における先頭セグメント（`claude`, `gpt`, `gemini`, `grok` 等）。ただし `claude-fable-*` はパネル多様性判定において独立ファミリ `claude-fable` として扱う。
- **異ベンダ審査の制約と単一ベンダオプトイン**: `arena` のクロスジャッジ、`deep-review` の出荷前独立ゲート、`show-me-your-work` の監査では、既定で親モデルと**同一ベンダ**のモデルを審査員に選ばない（このベンダ判定では `claude-fable-*` も Claude と同一ベンダとみなす）。ただしモデルシートに `single vendor: allow` が明示設定されている環境では、異ベンダ不在で停止せず、同一ベンダ内で可能な限り別モデルまたは別推論設定＋独立ブリーフ／別 worktree を使って実行してよい。その場合、**最終報告の冒頭に「単一ベンダ構成（異ベンダ独立保証なし）」と必ず明記する**。
- **ターゲット拒否時のフォールバックとオプション制約**: `delegate_task` が指定ターゲットを拒否した場合、同じ不正ターゲットを再送しない。`orchestrator_capabilities`（必要に応じて `search` 引数を使用）から同一ファミリの利用可能ターゲットへ切り替え、それでも無ければ `target` を省略し、フォールバックした事実を応答に明記する。Opus 5.5 は標準速度で動かすため、有償の高速モードである `fastMode` は渡さない。推論レベルは `xhigh` を上限とする。

## 2. `delegate_task` と Worktree 分離の契約

- **基本パラメータ**:
  - `mode: "async"` を基本とし、それぞれ一意でリトライ時に安定した `clientRequestId` を付与し、返却された `taskId` を保持する。
  - 子タスク完了時はスレッドが自動で再開されるため、`task_status` や `sleep` によるポーリングは行わない。
  - 子エージェントは親の会話履歴を持たないため、対象パスはすべて**絶対パス**で渡す（大きなファイル本文をプロンプトへ直接貼り付けず、ファイルパスを渡す）。
  - ブリーフ1行目は `まず <poteto-mode ディレクトリの絶対パス>/worker.md を読んで従うこと（見つからない場合は ${CLAUDE_CONFIG_DIR:-~/.claude}/plugins/、${CODEX_HOME:-~/.codex}/plugins/、${T3CODE_HOME:-~/.t3}/userdata/providers/antigravity/*/config/plugins/ 配下の skills/poteto-mode/worker.md を読むこと）。` とする。
- **Worktree 分離（書き込み競合の防止）**:
  - 親が一切ファイルを編集せず、単一の実装ワーカーだけが動く場合は `isolation: "shared"` でよい。
  - 複数の書き込みワーカーを並列起動する場合、または親や他ワーカーと並行して動く場合は `isolation: "worktree"` を指定する。T3 は親の `HEAD` コミットから新しい worktree とブランチを作成するため、**土台となる未コミット変更は起動前に必ずコミットする**。
  - **別コミット・PR head・非デフォルトブランチ起点の場合**: 親チェックアウトの `HEAD` 以外を起点にするワーカーは、読み取り専用でも `isolation: "worktree"` で起動する。ブリーフに対象のコミットまたは ref を明記し、作業前に必ず `git fetch` と `git reset --hard <ref>` で自分の worktree ブランチをそこへ合わせてから進めるよう指示する。
  - **非 git ワークスペースや別チェックアウト・未コミット差分コピーの場合**:
    - 親スレッドのプロジェクト自体が git リポジトリでない場合、`t3_worktree_status` と異なるリポジトリを操作する場合、または未コミット差分を各ワーカーへコピーしたい場合は、`delegate_task` の `isolation: "worktree"` ではなく対象リポジトリ側で `git worktree add <path> -b <branch> HEAD` を実行して個別 worktree を作成する。
    - この手動 worktree へ送る子エージェントは `isolation: "shared"` とし、ブリーフで「その worktree の絶対パス内でのみコマンド実行・編集を行うこと」を明示する。委譲前に親の `git status --porcelain` を記録し、完了後に親作業ツリーが変化していないことを確認してから、一時 worktree とブランチを削除する。
  - T3 が管理する worktree ブランチ名は実行中に変わり得るため、`isolation: "worktree"` のワーカーには応答末尾に `pwd`・`git branch --show-current`・`git rev-parse HEAD` の出力を添えさせ、レビュー後に `git merge <branch>` で取り込む。
- **放棄・交代時の確実な停止**:
  - ワーカーをやり直す場合や最終コミット・PR 作成へ進む前は、残存ワーカーが裏でファイルを書き換えないよう `task_cancel` を呼び、`task_status` が完了状態（`hasPendingChildRuns` なし）になることを確認してから作業ツリーを操作する。
