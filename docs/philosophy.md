# 設計思想：なぜ「手順書」と「導出原理」を分けるのか

## 問題意識

AI エージェントに与えるスキルをすべて「ステップ1、ステップ2、禁止事項A、禁止事項B……」というカチッとした手順書にすると、次の副作用が起きる。

1. **頑固になる（エッジケースでの破綻）**: 単一ファイルの5行修正なのに「4項目のスループットチェックポイントを書け」「必ずサブエージェントに委譲せよ」と強制されたり、英語向けの「コロン禁止・20語以内・直近で個別ファイルを開いた原則しか引用禁止」に縛られて不自然な出力になったりする。
2. **トークン効率が悪い**: AI がすでに理解している一般原則を何十個もの禁止リストや重複テキストで言い換えるため、コンテキスト窓が規約の暗記で埋まり、肝心のコードや問題領域への推論資源が削られる。
3. **目的と手段が逆転する**: チェックリストを埋めること自体が目的化し、「なぜその確認をするのか」という本来のリスク判断が抜ける。

一方で、すべてを抽象的な精神論にすると、T3 Code の `delegate_task` 引数や `models.md` のパーサ文法、`watch-pr` の終了コードのような **推論では絶対に当てられない外部システムとの約束事** で毎回つまずく。

## 数学の比喩：公理（契約）と導出（原理）

数学において、定義や記法（公理・インターフェース）は勝手に変えてはいけないが、個別問題の解き方は公式の丸暗記ではなく「どう導出するか」を理解している方が圧倒的に応用が利く。

`t3-pstack-ja` では、すべてのスキル記述を次の基準で仕分けている。

| 分類 | 性質 | 書き方の方針 | 具体例 |
| --- | --- | --- | --- |
| **確定的契約（公理）** | 外部コード・CLI・ハーネスが機械的に解釈するもの、または破るとデータ損失・競合を起こす物理的境界 | 曖昧さなくカチッと書く。可能な限りスクリプトや型で機械検証する | `delegate_task` の `target` / `isolation`、`models.md` の9ロール名、`log.sh` の6引数、`statechart` の `--view` エクスポート仕様、不可逆操作の停止線 |
| **導出原理（定理の導き方）** | タスクの規模・不確実性・リスクに応じて最適な打ち手が変わる設計・調査・検証・表現の判断 | 硬直した手順や回数・文字数制限をやめ、「何の不変条件を守るか」「どのトレードオフ軸で判断を導くか」を書く | データ構造先行、引き算優先、仮説の二分探索、独立検証の要否判断、情報密度による文章推敲、コード柔道 |

## 旧 `t3-pstack` からの主な構造刷新

1. **24個の `principle-*` 細切れスキルの統合**
   1ファイル10行前後の原則スキルを毎回 `read_file` しないと引用すら許さない儀式を廃止し、`poteto-mode` 内の「5大導出原理」および参照用の [principles.md](../skills/poteto-mode/references/principles.md) に統合した。
2. **22個の細分化プレイブックを5つの思考ガイドへ再編**
   定型ボイラープレート（`throughput checkpoint: n/a` 等）を廃し、実装・デバッグ＆性能・PR運用・自律実行・評価の5領域に整理した。
3. **重複スキルの統合（68スキル → 35スキル）**
   - `thermos` + `thermo-nuclear-review` + `thermo-nuclear-code-quality-review` → [`deep-review`](../skills/deep-review/SKILL.md)
   - `deslop` + `no-comments`（+ `comment-sicko`） → [`deslop`](../skills/deslop/SKILL.md)
   - `create-verification-skill` + `maintain-verification-skill` → [`verification-skill`](../skills/verification-skill/SKILL.md)
   - `create-formal-verification-skill` + `maintain-formal-verification-skill` → [`formal-verification`](../skills/formal-verification/SKILL.md)
   - `recall` + `what-did-i-get-done` → [`recall`](../skills/recall/SKILL.md)
   - `ketchup` + `ketchup-video` → [`ketchup`](../skills/ketchup/SKILL.md)
   - `teach` + `bro` → [`teach`](../skills/teach/SKILL.md)
   - `babysit` プレイブック + `get-pr-comments` → [`babysit`](../skills/babysit/SKILL.md)
4. **平常時コンテキスト消費の最小化**
   常にモデルへ自動露出するスキルを `poteto-mode` と `setup-pstack` の2つだけに限定し、残り33スキルは `disable-model-invocation: true` によって必要なときだけ読み込まれる構造にした。
5. **T3 委譲仕様の単一情報源化**
   5スキル以上にコピペされていたモデルシート解決ルールと worktree 分離手順を [`t3-dispatch.md`](../skills/poteto-mode/references/t3-dispatch.md) に一元化した。
