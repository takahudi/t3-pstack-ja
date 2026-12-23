---
name: setup-pstack
description: "t3-pstack-ja がロールごとに使う T3 プロバイダ・モデル・推論予算を設定する。T3 で実行可能なモデルを検出し、スキル既定値を上書きするモデルシート ~/.config/t3-pstack-ja/models.md を書き出して検証する。/setup-pstack、「pstack のモデル設定」「推論予算を変えたい」、またはモデル選択の変更で使用する。"
---

# Setup pstack（モデルシートの構成）

このスキルはモデルシートを作る。シートは2種類あり、セッション開始時は親プロバイダ別シートがあればそれ、なければ共通シートの1枚だけが丸ごと効く（ロール単位のマージはしない）。

- 共通シート: `~/.config/t3-pstack-ja/models.md`（`$XDG_CONFIG_HOME` 設定時は `$XDG_CONFIG_HOME/t3-pstack-ja/models.md`）。どの親でも使う既定。
- 親プロバイダ別シート（上書き用）: Claude Code は `${CLAUDE_CONFIG_DIR:-~/.claude}/t3-pstack-ja-models.md`、Codex は `${CODEX_HOME:-~/.codex}/t3-pstack-ja-models.md`、Antigravity は `$HOME/.gemini/config/t3-pstack-ja-models.md`（T3 の `GEMINI_HOME` ではなく実ホーム基準）。

シートの解釈規則（エントリ文法・ファミリ判定・`inherit-parent`）は [`../poteto-mode/references/t3-dispatch.md`](../poteto-mode/references/t3-dispatch.md) が単一情報源であり、ここでは書き出し手順だけを扱う。

シートは `node <plugin root>/skills/setup-pstack/scripts/t3-sheet.mjs` が機械検証できる形でなければならない。判断は柔軟でよいが、出力ファイルの形はこのスキルの規約として厳密に守る。`<plugin root>` は本プラグインの `skills/` と `models.json` を含むディレクトリ。

## 規約（出力ファイルの形）

- 先頭のコメント行に `# defaults: 3` と `# budget: <large|medium|small> (<effort>)` を必ず含める。`<effort>` はラベルに対応する `xhigh` / `high` / `medium`。
- ロール行は `<role>: <value>` の1行1ロール。ロール名は [`models.json`](../../models.json) の `roles[].role` と完全一致する次の9つだけを使う（小文字・コロンの後は半角スペース1つ・インデントや装飾なし）。
  - 単一エントリ: `feature, refactoring` / `bug-fix` / `perf-issue` / `hillclimb` / `judgment and prose` / `swarm workers`
  - カンマ区切りリスト（通常は実ターゲットに2ファミリ以上、ただし `arena cross-judge pool` は `inherit-parent` / `auto` 不可かつ2ベンダ以上。`single vendor: allow` 時のみ1ベンダ・1要素以上可）: `arena runners` / `arena cross-judge pool` / `interrogate reviewers`
- 単一ベンダ環境でユーザーが明示承認した場合のみ、任意行 `single vendor: allow` を追加できる（既定は省略または `single vendor: off`）。
- 最終行に `session hook: on` または `session hook: off`。
- 推論オプションは `xhigh` を上限とする。Opus 5.5 は標準速度で動かすため `fastMode` は書かない（T3 では有償の高速モード）。プロバイダが速度オプションを列挙しないモデル（Fable 5.2、Gemini 系）にも書かない。

各ロールの既定ターゲットは [`models.json`](../../models.json) の `tiers` と `roles` が単一情報源である。書き出すファイルの構文見本は次のとおり。

```markdown
# t3-pstack-ja モデル設定（T3）。1行1ロール。行を消すとそのロールは models.json の既定値に戻る。
# defaults: 3
# budget: large (xhigh)
feature, refactoring: <providerInstanceId>/<modelId> <optionId>=<value>
judgment and prose: inherit-parent
interrogate reviewers: <target1>, <target2>, <target3>
session hook: on
```

## 手順

### 1. 実行可能なモデルを検出する

`orchestrator_capabilities` を呼ぶ（T3 ツールが露出していない環境では `acp-mcp-call orchestrator_capabilities '{}'`）。ターゲットが有効なのは、そのプロバイダインスタンスが子タスクを実行でき、かつモデルを列挙している場合だけ。推論オプションの ID と取り得る値はプロバイダごとに違う（Claude は `effort`、Codex と Grok は `reasoningEffort`、Antigravity は `thought_level`）ので、ここで見た値だけを使う。見ていないターゲットは書かない。`inherit-parent` と `auto` は `arena cross-judge pool` およびリストロールの単独指定を除き常に有効。

### 2. 現在の選択を読み込む

まず書き出し先を決める。今の親プロバイダ（このスキルを動かしているチャットのプロバイダ）とその親プロバイダ別シートの有無、共通シートの有無を示し、構造化された選択式の質問で「共通シートを書く」か「今の親プロバイダ用の上書きシートを書く」かを尋ねる。既定は共通シート。ただし今の親プロバイダ別シートが実ファイル（共通シートを指すリンクでないもの）として既にあれば、それが効いているので上書きシートを既定にする。親プロバイダ別シートが共通シートを指すシンボリックリンク（旧版の setup-pstack が作ったもの）なら中身は共通シートと同じなので、共通シートの有無だけで判断する。

出発点は次の優先順で1つ選ぶ。

1. 上書きシートを書く場合、今の親プロバイダ別シートがある → その `# budget` 行とロール値を現在の選択とする。
2. 共通シート `~/.config/t3-pstack-ja/models.md` がある → 同様に読む（上書きシートを新規に作る場合も共通シートを出発点にする）。
3. どちらもないが、旧プラグインのシート `~/.config/t3-pstack/models.md`（`$XDG_CONFIG_HOME/t3-pstack/models.md`）がある → **引き継ぐかどうかをユーザーに1度だけ尋ねる**。引き継ぐ場合は、9つの現行ロール名に一致し、T3 エントリ文法に合い、手順1のカタログで実行可能な値だけを初期選択として取り込む。旧ファイルは読むだけで、移動・書き換え・削除・リンク張り替えを一切しない（旧 `t3-pstack` と共存させるため）。
4. いずれもない → `models.json` の既定値から始める。

どの経路でも、現行9ロール以外の行（`models.json` の `retired` にある旧ロールなど）、`<providerInstanceId>/<modelId>` 形式でも `inherit-parent` / `auto` でもない値、`default effort` 行は取り込まず、落とした行を手順3で一覧する。カタログにないオプション ID は、同じモデルが列挙する同等の推論オプションへそのまま読み替えられるなら引き継ぎ、対応できなければ「要選択」とする。

### 3. 予算・対応表・確認

**(a) 予算を尋ねる。** ハーネスに構造化質問ツール（`AskUserQuestion` / `ask_question` 等）があればそれを使い、なければ番号付きの選択肢で次の3つを示す。既存シートの予算があれば現在値として示し、シートがなければ `large` がスキル既定値と同じだと添える。

- `large - xhigh reasoning`
- `medium - high reasoning`
- `small - medium reasoning`

**(b) 予算を適用する。** 推論レベルの段階は `xhigh` > `high` > `medium` > `low` である。各エントリの目標レベルは「そのロールの既定エントリのレベルを、`large` なら据え置き、`medium` なら1段、`small` なら2段下げたもの」で、`low` より下には下げない。パネル内のエントリも同じ規則で個別に動かす（たとえば `medium` では `effort=high` が `effort=medium`、`thought_level=xhigh` が `thought_level=high` になる）。プロバイダがその値を提供しなければ、目標以下で最も高い値を使い、それもなければ「要選択」とする。再実行時、ユーザーが既定値からプロバイダ・ファミリ・リスト構成を変えたロールや `inherit-parent` / `auto` のロールは選択として尊重し、予算でレベルだけを動かす（`inherit-parent` / `auto` は変更しない）。

**(c) 全ロールを示して確認する。** 9ロールすべてを値つきで示し、検出集合にないターゲットを「要選択」と明示し、手順2で落とした行も並べる。そのまま採用するか、どのロールを変えるかを尋ね、選択肢には `xhigh` 以下の検出済みターゲットと `inherit-parent` / `auto` を出す。判断の材料として次を伝える。

- パネルロール（`arena runners`、`interrogate reviewers`）はエントリ1つにつき子が1つ起動するので、リストの長さが起動数とコストを決める。
- `arena cross-judge pool` は1人だけ審査員を使い、親と異なるベンダのエントリをリスト順に試すので、好みの順に並べる（通常は2ベンダ以上が必要。ベンダ判定と `inherit-parent` / `auto` 禁止は `t3-dispatch.md` に従う）。
- 他の2つのリストロール（`arena runners`、`interrogate reviewers`）は通常、実ターゲットに2ファミリ以上が要る（`claude-fable-*` は独立ファミリ）。
- **単一ベンダしか使えない環境（社内契約の制約などで1ファミリのみ、またはユーザーが明示的に1ベンダ構成を希望した場合）**: 異ベンダによる独立監査・クロスジャッジの保証が弱まるリスクを1度だけ説明し、ユーザーの明示的な承諾を得たらシートに `single vendor: allow` を追記する。その場合、全9ロールをそのベンダの利用可能ターゲットで明示的に埋め（同一ターゲット文字列の重複を避けるため、同ベンダ内の別モデル・別推論レベル・`inherit-parent` の併用、または1モデルのみの環境では1要素リストを使う）、既定値へのフォールバックで他ベンダが混ざらないようにする。
- `swarm workers` は、レースや比較でレーンごとにモデルを指定しない限り全ワーカーの既定ターゲットになる。

**(d) セッション開始フックを尋ねる。** 新しいチャットに「いつ `/t3-pstack-ja:poteto-mode` へ入るべきか」を伝えるフックを有効にするかを尋ね、`session hook: on` か `session hook: off` を書く。

### 4. 検証する

1. 候補シートを一時ファイルに書く。
2. `orchestrator_capabilities` をもう一度呼び、候補または既定値が名指すプロバイダインスタンスのエントリを `{"providers": [...]}` の形でそのまま一時ファイルに保存する。一覧は短縮されているため、候補か既定値が名指すのに載っていないモデルは `search` にそのモデル ID を渡して得たエントリを各プロバイダの `models` に足す。
3. `node <plugin root>/skills/setup-pstack/scripts/t3-sheet.mjs --strict-headers <candidate> <catalog.json>` を実行し、出力された行をすべて直す。終了コード `0` と `ok:` 行が合格条件。
4. `node` が無ければカタログと突き合わせて目視で確認し、機械検証できなかったことを明言する。
5. 行の無いロールは既定値で動くので、既定値がこのマシンで動かないロールには必ず行を足す。

### 5. 書き出す

- 書き出し先は手順2で選んだシート（共通シートか、今の親プロバイダ別シート）。ディレクトリを作成した上でファイル全体を丸ごと書き出す（追記や部分編集はしない）。
- **親プロバイダ別シートを書く場合の分離保護**: 書き出し先が親プロバイダ別シートであり、既存パスが共通シートを指すシンボリックリンク（旧版が作成したもの）である場合は、`realpath` でリンク先を上書きすると他プロバイダの共通設定まで書き換わってしまう。必ず**先にそのシンボリックリンクを削除（`unlink`）してから**、親プロバイダ専用の独立した実ファイルとして書き出す。共通シート自体を書く場合のみ、`realpath` を解決して実体ファイルを更新する。
- すでに別内容の実ファイルがあれば、先にチェッカーに掛けてから置き換えてよいかを尋ねる。
- 共通シートを書いたとき、既存の親プロバイダ別シートが共通シートを指すリンクならそのまま残し、独立した実ファイルなら共通シートより優先されて今回の変更が効かないことを伝える（消すかどうかはユーザーに委ね、勝手に消さない）。旧プラグインの `t3-pstack-models.md` には触れない。

### 6. 結果を伝える

シートを書いたパスと、それが共通シートか親プロバイダ別シートか、設定は新しいセッションから効くこと、このスキルを再実行すれば更新できることを伝える。
