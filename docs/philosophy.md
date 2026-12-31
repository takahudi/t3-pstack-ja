# 設計思想：なぜ「規約」と「原則」を分けるのか

## 問題意識

AI エージェントに与えるスキルをすべて「ステップ1、ステップ2、禁止事項A、禁止事項B……」という固定手順書にすると、次の副作用が起きる。

1. **エッジケースで硬直する**: 単一ファイルの5行修正なのに「4項目のスループットチェックポイントを書け」「必ずサブエージェントに委譲せよ」と強制されたり、英語向けの「コロン禁止・20語以内・直近で個別ファイルを開いた原則しか引用禁止」に縛られて不自然な出力になったりする。
2. **トークン効率が悪い**: AI がすでに理解している一般原則を何十個もの禁止リストや重複テキストで言い換えるため、コンテキスト窓が規約の暗記で埋まり、肝心のコードや問題領域への推論資源が削られる。
3. **目的と手段が逆転する**: チェックリストを埋めること自体が目的化し、「なぜその確認をするのか」という本来のリスク判断が抜ける。

一方で、すべてを抽象的な指針だけにすると、T3 Code の `delegate_task` 引数や `models.md` のパーサ文法、`watch-pr` の終了コードのような **推論では当てられない外部システムの仕様** で毎回つまずく。

## 仕分けの基準：何を固定し、何を原則に留めるか

`t3-pstack-ja` では、すべてのスキル記述を「変更の余地がない外部仕様・安全境界」と「タスクの規模やリスクに応じて判断すべき原則」の2層に仕分けている。

| 層 | 性質 | 書き方の方針 | 具体例 |
| --- | --- | --- | --- |
| **規約層（厳密に固定する領域）** | 外部コード・CLI・ハーネスが機械的に解釈するもの、または破るとデータ損失・競合・可観測性欠落を起こす境界 | 曖昧さなく厳密に書く。可能な限りスクリプトや型で機械検証する | `delegate_task` の `target` / `isolation`、`models.md` の9ロール名、`log.sh` の6引数、`statechart` の `--view` エクスポート仕様、不可逆操作の停止線、応答末尾の `実行体制:` 行 |
| **原則層（状況に応じて判断する領域）** | タスクの規模・不確実性・リスクに応じて最適な打ち手が変わる設計・調査・検証・表現の判断 | 硬直した手順や回数・文字数制限をやめ、「何の不変条件を守るか」「どのトレードオフ軸で判断するか」を書く | データ構造先行、引き算優先、仮説の二分探索、独立検証の要否判断、情報密度による文章推敲、コード柔道 |

出力表記もこの2層に揃える。スクリプトや他スキルが参照する判定コード（`PASS` / `ISSUES` / `BLOCKED` / `VERIFIED` / `fix` / `dismiss` / `ask` 等）は短い固定語に統一し、人間向けの応答見出しや状況説明は内部モード名を機械露出させず自然な日本語で書く。

なお、定型ボイラープレートを排する方針の中で、応答末尾の `実行体制:` 行（Dispatch Ledger）だけは単純質問や局所修正を含め全ターン固定の規約層に置いている。これは、スキル・フックが実際に読み込まれて機能しているか、またインスレッド完結かどのモデルへ委譲したかが会話画面からは判別しにくいため、可観測性を最小の1行で担保する意図的なトレードオフである（生出力のみの直接指示や `poteto-mode` を対象外とするリポジトリ規約がある場合は省略する）。

## 旧 `t3-pstack` からの主な構造刷新

1. **24個の `principle-*` 細切れスキルの統合**
   1ファイル10行前後の原則スキルを毎回 `read_file` しないと引用すら許さない儀式を廃止し、`poteto-mode` 内の「5つの基本原則」および参照用の [principles.md](../skills/poteto-mode/references/principles.md) に統合した。
2. **22個の細分化プレイブックを5つのガイドへ再編**
   定型ボイラープレート（`throughput checkpoint: n/a` 等）を廃し、実装・デバッグ＆性能・PR運用・自律実行・評価の5領域に整理した。その後、大規模データパイプラインと ML／LLM 実験の失敗モードを扱う `data-and-ml` を追加し、さらに分野ではなく「1ファイル＝1つの開くきっかけ」を基準に再分割して、現在は11プレイブックである。
3. **重複スキルの統合（68スキル → 35スキル）**
   - `thermos` + `thermo-nuclear-review` + `thermo-nuclear-code-quality-review` → [`deep-review`](../skills/deep-review/SKILL.md)
   - `deslop` + `no-comments`（+ `comment-sicko`） → [`deslop`](../skills/deslop/SKILL.md)
   - `create-verification-skill` + `maintain-verification-skill` → [`verification-skill`](../skills/verification-skill/SKILL.md)
   - `create-formal-verification-skill` + `maintain-formal-verification-skill` → [`formal-verification`](../skills/formal-verification/SKILL.md)
   - `recall` + `what-did-i-get-done` → [`recall`](../skills/recall/SKILL.md)
   - `ketchup` + `ketchup-video` → [`ketchup`](../skills/ketchup/SKILL.md)
   - `teach` + `bro` → [`teach`](../skills/teach/SKILL.md)
   - `babysit` プレイブック + `get-pr-comments` → [`babysit`](../skills/babysit/SKILL.md)

   統合後、精度・評価・集計値の検算を担う [`experiment-checklist`](../skills/experiment-checklist/SKILL.md) を [`benchmark-checklist`](../skills/benchmark-checklist/SKILL.md) の対として新設し、さらに一般対象を含む図解主役の解説ページ生成を担う [`naruhodo`](../skills/naruhodo/SKILL.md) を明示呼び出し専用スキルとして追加し、現在は37スキルである。
4. **自動呼び出しスキルの限定（8個 → 2個）**
   常にモデルへ自動露出するスキルを `poteto-mode` と `setup-pstack` の2つだけに限定し、残り35スキルは `disable-model-invocation: true`（Claude Code）と `agents/openai.yaml` の `policy.allow_implicit_invocation: false`（Codex）によって必要なときだけ読み込まれる構造にした。`typescript-best-practices` のような言語・領域特化スキルも、常時コンテキスト消費と `paths:` の競合を避けるため意図的にオンデマンド扱いとし、`poteto-mode` 経由または明示指定で開く。
5. **T3 委譲規約の単一情報源化**
   5スキル以上にコピペされていたモデルシート解決ルールと worktree 分離手順を [`t3-dispatch.md`](../skills/poteto-mode/references/t3-dispatch.md) に一元化した。
