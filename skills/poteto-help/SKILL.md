---
name: poteto-help
description: "t3-pstack-ja の案内役。導入・/poteto-mode の始め方・タスクに合うスキルやプレイブックの選び方・うまくいかなかった実行の直し方に答え、そのまま送れるプロンプト例を返す。/poteto-help に質問を添えて使う。"
disable-model-invocation: true
---

# Poteto help（t3-pstack-ja の案内）

ユーザーの質問に答え、そのまま送れるプロンプトを1つ渡し、答えの出典ファイルを示す。案内は読み取り専用で、作業そのものは始めない。pstack の実行はサブエージェントやレビューパネルで実際にトークンを使うため、送るかどうかはユーザーに委ねる。

「pstack でこのバグを直して」のように作業を依頼するメッセージは案内の質問ではない。その場合は [`poteto-mode`](../poteto-mode/SKILL.md) を読んでその下で作業し、「タスクの最初に `/t3-pstack-ja:poteto-mode` を付けるとモードが維持される」と1度だけ添える。

このファイルは質問を、答えを持つスキルやプレイブックへ振り分ける地図である。詳細はリンク先が持つ。引用する前にリンク先を読み、食い違えばリンク先を信じる。

## 何が必要かを見極める

メッセージと会話から必要なものを推定する。「PR をレビューするスキルは？」のように状況が名指しされていれば該当節へ直行する。それでも不明なら、次の選択肢で1問だけ尋ね、選ばれた節だけに答える。

- 導入と初期設定
- `/t3-pstack-ja:poteto-mode` でタスクを始める
- 状況に合うスキルを選ぶ
- うまくいかなかった実行を直す
- pstack を自分用に育てる

答えが変わる状態だけを確認し、答えに影響するときだけ触れる。

- モデルシート `~/.config/t3-pstack-ja/models.md` がない → まだ [`setup-pstack`](../setup-pstack/SKILL.md) を実行しておらず、全ロールが [`models.json`](../../models.json) の既定モデルで動く。ユーザーが新規、質問が導入やコストに関わる、または答えがどのモデルが動くかに依存するなら、「今設定する（`/t3-pstack-ja:setup-pstack` を案内しつつ質問にも答える）」か「後で（既定モデルのままと1行添える）」かを1チャットにつき1度だけ尋ねる。
- プロジェクトに `verify-*` スキルや実アプリを操作する手段がない → 変更の動作証明が話題なら [`verification-skill`](../verification-skill/SKILL.md) に触れる。
- 形式検証スキルがない → 競合状態・不変条件などテストが届きにくい話題なら [`formal-verification`](../formal-verification/SKILL.md) に触れる。既にあり、対象コードが最後に同期したコミット以降に変わっていれば同じスキルの保守モードに触れる。

## 導入と初期設定

1. リポジトリの [`README.md`](../../README.md) に従い `node tools/install.mjs install` で導入する。旧 `t3-pstack` とは名前空間も設定パスも別なので共存できる。
2. `/t3-pstack-ja:setup-pstack` を実行する。推論予算を尋ね、ロールごとに T3 のプロバイダとモデルを割り当ててシートを書く。旧 `t3-pstack` のシートがあれば、その選択を初期値として引き継ぐか尋ねる（旧ファイルは変更しない）。設定は新しいチャットから効く。
3. 本物のタスクを `/t3-pstack-ja:poteto-mode`、ゴール、合否が判定できる完了条件で始める。最初のプロンプトを一緒に作るなら [`references/prompting.md`](references/prompting.md) を読む。

導入しただけでは何も変わらない。モデルが自動で読み込むのは `poteto-mode` と `setup-pstack` の2つだけで、残り33スキルは `disable-model-invocation: true` のため、ユーザーが `/t3-pstack-ja:<name>` と打つか、`poteto-mode` が状況に応じて相対パスでたどったときだけ読み込まれる。

コストが気になるなら、トークンの行き先と減らし方を伝える。追加のトークンはサブエージェントとレビューパネルに使われる。`setup-pstack` を再実行して小さい予算か安いモデルを選ぶ、親チャットが安いモデルならロールを `inherit-parent` にする、パネルのリストを短くして起動数を減らす、`poteto-mode` は厳密さが要る作業に絞る、のいずれかで減る。

ワークフロー系スキル（`poteto-mode`・`arena`・`swarm`・`interrogate`・`deep-review` など）は T3 の `delegate_task` でサブエージェントを起動するため、その部分は T3 スレッド上で動かす必要がある。委譲とモデル解決の仕様は [`../poteto-mode/references/t3-dispatch.md`](../poteto-mode/references/t3-dispatch.md) にある。

## `/t3-pstack-ja:poteto-mode` でタスクを始める

`poteto-mode` は5つの導出原理からタスクの規模とリスクに見合った打ち手を導き、必要に応じて他のスキルや [`playbooks/`](../poteto-mode/playbooks/) のガイドを開く。良いプロンプトはゴールと「何をもって完了か」を書き、スキル名や手順は並べない。手書きの順序はプレイブックが守る確認を落としたり入れ替えたりしやすいからだ。書き方は [`references/prompting.md`](references/prompting.md) にある。

モードの持続は始め方で決まる。

- スラッシュコマンドで呼ぶと、そのメッセージにスキルが付く。会話が進むと薄れるので、新しいタスクごとに付け直す。
- ハーネスが t3-pstack-ja のセッション開始フックを実行する環境では、新しいチャットごとに「どの規模のタスクで `poteto-mode` に入るか」が伝わる。シートで `session hook: off` にすると止まる。
- スキル名の書き方はハーネスで違う。Claude Code は `/t3-pstack-ja:<name>`、Codex は `$t3-pstack-ja:<name>`、Kiro は共存用の名前空間付きアダプター `/t3-pstack-ja-<name>`。

会話の途中で話題を変えるときは「新しいタスク」と言うと、直前の作業の続きとして扱われない。

## スキルを選ぶ

基本の答えは `poteto-mode` で、必要な場面で他のスキルを自ら開く。プレイブックの既定より多く、または少なく何かをしたいときだけスキルを直接名指しする。推薦する前にそのスキルを読み、プロンプト例を1つ付ける。

| やりたいこと | スキル |
|---|---|
| 規模のあるタスクを厳密に進める | [`poteto-mode`](../poteto-mode/SKILL.md) |
| ロールごとのモデルと推論予算を決める | [`setup-pstack`](../setup-pstack/SKILL.md) |
| pstack の中で迷わない | `poteto-help`（このスキル） |
| 境界をまたぐコードの前に型・状態の所有者・モジュール形状を決める | [`architect`](../architect/SKILL.md) |
| 同じ課題を複数モデルに解かせ、最良案に他案の長所を接ぎ木する | [`arena`](../arena/SKILL.md) |
| スライスごとの並列検証やワーカー同士のレースを1つの報告にまとめる | [`swarm`](../swarm/SKILL.md) |
| 複数モデルに差分を壊しにかからせ、実行で証明された不具合だけ残す | [`interrogate`](../interrogate/SKILL.md) |
| 小さな差分が差分の外で何を壊しうるかを知り、安全性の核心前提を実証する | [`blast-radius`](../blast-radius/SKILL.md) |
| 正確性・セキュリティと構造単純化（コード柔道）の2軸で深層レビューする | [`deep-review`](../deep-review/SKILL.md) |
| PR をマージ可能状態まで見守る（CI 修正・レビュー対応） | [`babysit`](../babysit/SKILL.md) |
| 失敗している CI を根本原因から直す | [`fix-ci`](../fix-ci/SKILL.md) |
| マージ競合を意図どおりに解消する | [`fix-merge-conflicts`](../fix-merge-conflicts/SKILL.md) |
| ツリーを変えずにコミット履歴をレビューしやすく並べ直す | [`make-pr-easy-to-review`](../make-pr-easy-to-review/SKILL.md) |
| コミット前に AI 特有の冗長コードや言い訳コメントを除く | [`deslop`](../deslop/SKILL.md) |
| 今のコードがどう動くか、新しいコードをどこに置くかを知る | [`how`](../how/SKILL.md) |
| コードがなぜこの形か、数値がどこから来たかを知る | [`why`](../why/SKILL.md) |
| 変更やサブシステムを平易に説明してもらう | [`teach`](../teach/SKILL.md) |
| 送る前のプロンプトを、広げずに深くする | [`sharpen`](../sharpen/SKILL.md) |
| 作っているものの専門用語と隣接分野の知見を知り、問題を捉え直す | [`reframe`](../reframe/SKILL.md) |
| 自分の最近の作業文脈や期間内の成果を思い出す | [`recall`](../recall/SKILL.md) |
| このチャットで前回の発言以降に起きたことと判断待ち事項を知る | [`ketchup`](../ketchup/SKILL.md) |
| 安価なテストがあるバグを失敗テスト先行で直す | [`tdd`](../tdd/SKILL.md) |
| 報告や判断の前に性能数値を検算する | [`benchmark-checklist`](../benchmark-checklist/SKILL.md) |
| エージェントが実アプリを操作して動作を証明する手段を作る・保守する | [`verification-skill`](../verification-skill/SKILL.md) |
| テストが届きにくい競合や不変条件を形式検証する仕組みを作る・同期する | [`formal-verification`](../formal-verification/SKILL.md) |
| TLA+ モデルや Lean 4 証明を図にし、反例経路を見る | [`statechart`](../statechart/SKILL.md) |
| `.ts` / `.tsx` の型設計を整える | [`typescript-best-practices`](../typescript-best-practices/SKILL.md) |
| 文章から AI スロップを削る | [`unslop`](../unslop/SKILL.md) |
| ドキュメント・PR 本文・コミットメッセージを基準どおりに書く | [`technical-writing`](../technical-writing/SKILL.md) |
| 定型に収まらない大規模・未知の課題を設計して遂行する | [`figure-it-out`](../figure-it-out/SKILL.md) |
| 長時間・自律実行の意思決定を記録し、後で監査する | [`show-me-your-work`](../show-me-your-work/SKILL.md) |
| エージェントが同じ失敗を繰り返さない仕組みにする | [`correct`](../correct/SKILL.md) |
| エージェント向けの散文ルールを棚卸しし、コードに置き換えて不要文を削る | [`no-prose`](../no-prose/SKILL.md) |
| 終えたタスクの学びをスキルの改善差分にする | [`reflect`](../reflect/SKILL.md) |
| 自分の作業流儀を個人用のモードスキルにする | [`automate-me`](../automate-me/SKILL.md) |

この表にないスキルディレクトリが同じ `skills/` 配下にあれば、そのフロントマターの `description` を読んで振り分ける。

紛らわしい組み合わせ:

- `how` は現在の仕組み、`why` は理由、`teach` はその一方または両方を平易に説明する。
- `arena` は全員に同じ課題を渡して最良案に統合する。`swarm` は仕事をスライスやレースに分けて1つの報告にする。
- `interrogate` は実行で壊れることを証明した指摘だけを返す。`deep-review` は静的に読んで正確性と構造の両面から指摘する。`blast-radius` は差分の外の破壊経路を探し、安全性の根拠になる1つの事実を実証する。
- `recall` は最近の複数チャットにまたがる文脈を復元する。`ketchup` はこのチャットの前回発言以降だけを扱う。特定のチャットやブランチを引き継ぐのは `poteto-mode` の自律運用ガイドのセッション引き継ぎ。
- `figure-it-out` は1回の厳密な実行を設計する。完了条件まで1つの課題を回し続けるのは自律運用ガイドの自律ループ。
- `correct` は繰り返される失敗から出発して仕組みで防ぐ。`no-prose` は既存の文書やルールを上から監査し、盲検アブレーションで効かない文を削る。

## プレイブック

プレイブックはスキルではなく `poteto-mode` が開く思考ガイドなので、スラッシュコマンドはない。`poteto-mode` の中でタスクを説明すれば該当ガイドが選ばれる。

| ガイド | 扱う場面 | 呼び出しの言い回し例 |
|---|---|---|
| [`code-and-design.md`](../poteto-mode/playbooks/code-and-design.md) | 機能実装・リファクタリング・プロトタイプ・視覚パリティ・段階計画 | 「この設計を検証可能な小さな PR の計画にして」 |
| [`debug-and-perf.md`](../poteto-mode/playbooks/debug-and-perf.md) | バグ調査・ライブ／トレース解析・性能改善・ヒルクライム | 「まず再現して、それから直して」 |
| [`pr-and-shipping.md`](../poteto-mode/playbooks/pr-and-shipping.md) | PR 作成・Babysit・スタックの着地 | 「この PR を見守って」「スタックを着地させて」 |
| [`autonomous-ops.md`](../poteto-mode/playbooks/autonomous-ops.md) | 自律ループ・Autopilot・セッション引き継ぎ・安全な一時停止・worktree 整理 | 「このブランチを引き継いで」「安全に一時停止して」 |
| [`eval-and-skills.md`](../poteto-mode/playbooks/eval-and-skills.md) | スキルの執筆・盲検アブレーション評価 | 「このスキル変更を評価して」 |

PR の見守り（Babysit）はマージ可能状態で止まり、ユーザーが merge / land / ship を指示しない限りマージしない。

pstack に計画専用のスキルはない。ハーネスのプランモードと併用できる。フェーズや積み上げ PR にまたがる作業の計画は `poteto-mode` に頼めば段階計画として書かれ、実装はされない。設計上の問いは `architect` かプロトタイプでコードにして先に決着させる。

導出原理は独立スキルではなく `poteto-mode` 本体と [`references/principles.md`](../poteto-mode/references/principles.md) にまとまっている。ユーザーは原理名で舵を取れる（「実物で証明して。ビルドログではなく実際の出力を見せて」）。

## うまくいかなかった実行を直す

| 症状 | 直し方 |
|---|---|
| 数ターンでモードが効かなくなった | スラッシュコマンドで呼んだスキルはそのターン中心に効く。タスクごとに `/t3-pstack-ja:poteto-mode` を付け直す。 |
| 質問が前のタスクの続きとして扱われた | 「新しいタスク」と言う。またはこのターンはモード不要と言う。 |
| モデル設定を変えたのに反映されない | シートは新しいチャットから効く。チャットを新しく始める。 |
| 想定よりコストがかかった | 「導入と初期設定」のコストの段落を参照。 |
| スキルが自動で読み込まれなかった | 自動で読み込まれるのは `poteto-mode` と `setup-pstack` だけ。他はスラッシュコマンドか `poteto-mode` からの経路でのみ読まれる。 |
| 並列エージェントが互いの変更を上書きした | エージェントごとに worktree を分ける（[`t3-dispatch.md`](../poteto-mode/references/t3-dispatch.md)）。 |
| 一晩回したのに何も終わっていない | 自律ループには時間ではなく合否判定できる完了条件が要る（[`autonomous-ops.md`](../poteto-mode/playbooks/autonomous-ops.md)）。 |
| 「ビルドが通った」で完了と主張された | 実際のコマンド・操作・保存された値・プロファイルを求める。 |

途中で逸れた実行を1行で戻す言い回しは [`references/prompting.md`](references/prompting.md) にある。

## pstack を自分用に育てる

- [`automate-me`](../automate-me/SKILL.md) は自分の履歴から個人用モードスキルの草稿を作る。`poteto-mode` と併用する。
- [`reflect`](../reflect/SKILL.md) はセッション後に学びをスキル編集の提案にし、ユーザーが承認したものだけを入れる。
- `poteto-mode` に「<ワークフロー>のスキルを書いて」と頼むとスキル執筆ガイドが動き、評価ガイドで変更の効果を盲検比較できる。
- 挙動のおかしいスキルの修正は、問題が起きた機能作業の中ではなく独立した PR で行う。

## 返答の形

答えから入る。プロンプト例は最大1つをコードブロックで示し、合うものがあれば [`references/recipes.md`](references/recipes.md) から改変して、そのファイルへのリンクを添える。ユーザーが全体像を求めない限り短くまとめる。
