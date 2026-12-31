---
name: poteto-help
description: "t3-pstack-ja の案内役。導入・/poteto-mode の始め方・タスクに合うスキルやプレイブックの選び方・うまくいかなかった実行の直し方に答え、そのまま送れるプロンプト例を返す。/poteto-help に質問を添えて使う。"
disable-model-invocation: true
---

# Poteto help（t3-pstack-ja の案内）

ユーザーの質問に短く答え、そのまま送れるプロンプト例を最大1つ（[`references/recipes.md`](references/recipes.md) を調整）と出典ファイルへのリンクを返す。**読み取り専用であり、作業自体は開始しない**（「pstack でこのバグを直して」のように作業依頼そのものなら [`poteto-mode`](../poteto-mode/SKILL.md) へ入る）。引用する詳細は必ずリンク先を読んで確認する。

## 1. 意図と環境の把握

質問から該当セクションへ直行し、意図が曖昧なときだけ「導入・初期設定／`poteto-mode` の始め方／スキル選び／失敗時の対処／カスタマイズ」から1問で絞る。答えが変わる場合だけ以下を確認して触れる。

- モデルシート不在（共通の `~/.config/t3-pstack-ja/models.md` も親プロバイダ別の `t3-pstack-ja-models.md` もない。新規・コスト・モデル関連の質問時）: [`setup-pstack`](../setup-pstack/SKILL.md) の実行を1チャット1回だけ案内。
- 動作証明や並行不変条件の質問でプロジェクト固有スキル不在: [`verification-skill`](../verification-skill/SKILL.md) / [`formal-verification`](../formal-verification/SKILL.md) を案内。

## 2. 導入・始め方・コスト調整

- **導入と設定**: [`README.md`](../../README.md) に従い `node tools/install.mjs install` で導入し（旧 `t3-pstack` と共存可能）、`/t3-pstack-ja:setup-pstack` でロール別モデルと推論予算を設定する（設定は新規チャットから有効）。
- **呼び出し方**: 自動でモデルに露出するのは `poteto-mode` と `setup-pstack` の2つのみ。残りのスキルは暗黙呼び出しを抑止しており（`disable-model-invocation: true` / Codex の `allow_implicit_invocation: false`）、明示指定（Claude Code: `/t3-pstack-ja:<name>`、Codex: `$t3-pstack-ja:<name>`、Antigravity: `/` はネイティブ `/swarm` 等のシステム機能と衝突するためスラッシュなしのスキル名指定、例 `t3-pstack-ja の <name> スキルで`）か `poteto-mode` 経由でのみ読み込まれる。
- **良いプロンプト**: ゴールと反証可能な完了条件を書き、手順やスキル列をマイクロマネジメントしない（[`references/prompting.md`](references/prompting.md)）。会話の途中で切り替えるときは「新しいタスク」と伝える。
- **コスト抑制**: `setup-pstack` で予算を下げる、安価な親チャットで `inherit-parent` を使う、パネルリストを短くする、`poteto-mode` を規模のある作業に絞る。

## 3. 全37スキルと11プレイブックの対応表

基本は `poteto-mode` に任せ、特定の働きを明示的に増減したいときだけ個別スキルを指定する。表にないスキルが同じ `skills/` 配下にあればフロントマターの `description` で振り分ける。

| やりたいこと | スキル |
| --- | --- |
| 規模のあるタスクを基本原則と実物検証で進める | [`poteto-mode`](../poteto-mode/SKILL.md) |
| ロール別モデル・推論予算・フックを設定する | [`setup-pstack`](../setup-pstack/SKILL.md) |
| スキル選び・使い方・トラブルシュートを尋ねる | `poteto-help`（本スキル） |
| 境界をまたぐ実装前に型・状態所有・モジュール構造を比較設計する | [`architect`](../architect/SKILL.md) |
| 複数モデルで並列実装し、異ベンダ審査を経て最良案へ接ぎ木する | [`arena`](../arena/SKILL.md) |
| 独立スライスの並列検証やモデル間レースを1報告に集約する | [`swarm`](../swarm/SKILL.md) |
| 複数モデルが変更を壊しにかかり、実行で実証された不具合だけ残す | [`interrogate`](../interrogate/SKILL.md) |
| 差分外の破壊経路を探り、安全性の核心前提を実コードで証明する | [`blast-radius`](../blast-radius/SKILL.md) |
| 正確性・セキュリティと構造単純化（コード柔道）の2軸で深層監査する | [`deep-review`](../deep-review/SKILL.md) |
| PR を CI グリーン・スレッド解消のマージ可能状態まで見守る | [`babysit`](../babysit/SKILL.md) |
| 失敗している CI の根本エラーを特定し最小修正する | [`fix-ci`](../fix-ci/SKILL.md) |
| マージ競合を意図に沿って解消しロックファイル再生成・テストを通す | [`fix-merge-conflicts`](../fix-merge-conflicts/SKILL.md) |
| ツリー完全一致を証明しながらコミット履歴を依存順に整える | [`make-pr-easy-to-review`](../make-pr-easy-to-review/SKILL.md) |
| コミット前に AI スロップ・言い訳コメント・危険な抑制を除去する | [`deslop`](../deslop/SKILL.md) |
| 現在のコード構造・実行フロー・責務配置を解明する | [`how`](../how/SKILL.md) |
| git・PR・Issue の一次記録から設計意図や閾値の根拠を辿る | [`why`](../why/SKILL.md) |
| `how` と `why` を束ね、段階的な図解付きの自己完結 HTML と平易な言葉で解説する | [`teach`](../teach/SKILL.md) |
| 説明・報告・調査まとめを、図解主役・一次素材活用の解説ページにする | [`naruhodo`](../naruhodo/SKILL.md) |
| スコープを広げず専門家の視点と検証条件でプロンプトを深める | [`sharpen`](../sharpen/SKILL.md) |
| 専門用語と隣接分野の類推を裏取り付きで示し問題を捉え直す | [`reframe`](../reframe/SKILL.md) |
| 最近の作業文脈や期間内の出荷成果を履歴と実状態から復元する | [`recall`](../recall/SKILL.md) |
| 前回発言以降の変化と判断待ち事項を要約（または字幕動画）で伝える | [`ketchup`](../ketchup/SKILL.md) |
| 安価な振る舞いテストが書けるバグを失敗テスト先行で直す | [`tdd`](../tdd/SKILL.md) |
| 性能数値を7観点（律速・再現性・実在性等）で検算する | [`benchmark-checklist`](../benchmark-checklist/SKILL.md) |
| 精度・LLM 評価・データ集計値を7観点（リーク・データ健全性・本番制約等）で検算する | [`experiment-checklist`](../experiment-checklist/SKILL.md) |
| 実アプリを操作して動作証明する `verify-<app>` を生成・保守する | [`verification-skill`](../verification-skill/SKILL.md) |
| 並行処理・不変条件向けの変異テスト済み形式検証を生成・同期する | [`formal-verification`](../formal-verification/SKILL.md) |
| TLA+ モデルや Lean 4 証明を検査し平易な Mermaid 図と反例を出す | [`statechart`](../statechart/SKILL.md) |
| `.ts` / `.tsx` の型設計指針を適用する | [`typescript-best-practices`](../typescript-best-practices/SKILL.md) |
| 文章から AI スロップを情報密度の原理で削る | [`unslop`](../unslop/SKILL.md) |
| README・RFC・PR 本文・コミット文を技術文書基準で書く | [`technical-writing`](../technical-writing/SKILL.md) |
| 定型外の大型・未知課題に対し反証可能なワークフローを設計し回す | [`figure-it-out`](../figure-it-out/SKILL.md) |
| 長時間実行の意思決定を追記専用 TSV に残し異ベンダ監査する | [`show-me-your-work`](../show-me-your-work/SKILL.md) |
| 繰り返すミスを構造・型・Lint・テストの順で再発不能にする | [`correct`](../correct/SKILL.md) |
| エージェント向け散文ルールをコード置換と盲検アブレーションで削る | [`no-prose`](../no-prose/SKILL.md) |
| セッションの教訓を既存スキルへの編集案へ還元する | [`reflect`](../reflect/SKILL.md) |
| 会話履歴から自分専用の `<handle>-mode` スキルを作る | [`automate-me`](../automate-me/SKILL.md) |

**紛らわしい使い分け**: `how`（仕組み）／`why`（経緯）／`teach`（両方を平易解説）／`naruhodo`（コードに限らない説明・報告・まとめの図解主役ページ生成）。`interrogate`（実行で実証した不具合のみ）／`deep-review`（2軸の静的深層監査）／`blast-radius`（差分外の安全前提実証）。`arena`（同課題の競作＋接ぎ木）／`swarm`（分割網羅またはレース）。`recall`（過去スレッド横断・期間成果）／`ketchup`（本チャットの差分キャッチアップ）。`correct`（失敗から構造防御）／`no-prose`（既存散文の棚卸しと削減）。`benchmark-checklist`（速度・資源の数値）／`experiment-checklist`（精度・評価スコア・集計値と本番制約）。

**11のプレイブック（`poteto-mode` が自動選択、コマンドなし）**: [`code-and-design.md`](../poteto-mode/playbooks/code-and-design.md)（実装・リファクタ・試作・段階計画）、[`migration.md`](../poteto-mode/playbooks/migration.md)（パリティ移行・無停止変更）、[`bug-and-forensics.md`](../poteto-mode/playbooks/bug-and-forensics.md)（バグ修正・調査・フォレンジック）、[`perf-and-hillclimb.md`](../poteto-mode/playbooks/perf-and-hillclimb.md)（性能改善・ヒルクライム）、[`data-and-ml.md`](../poteto-mode/playbooks/data-and-ml.md)（大規模データパイプライン・ML／LLM 実験ループ）、[`opening-a-pr.md`](../poteto-mode/playbooks/opening-a-pr.md)（PR 作成）、[`shipping.md`](../poteto-mode/playbooks/shipping.md)（検証済みスタックの順次出荷）、[`autonomous-run.md`](../poteto-mode/playbooks/autonomous-run.md)（自律ループ・Autopilot）、[`session-handoff.md`](../poteto-mode/playbooks/session-handoff.md)（セッション引き継ぎ・一時停止・完了整理）、[`worktree-cleanup.md`](../poteto-mode/playbooks/worktree-cleanup.md)（worktree 安全整理）、[`eval-and-skills.md`](../poteto-mode/playbooks/eval-and-skills.md)（スキル執筆・盲検評価）。5つの基本原則は [`poteto-mode`](../poteto-mode/SKILL.md) と [`principles.md`](../poteto-mode/references/principles.md) に集約されている。

## 4. トラブルシュートと自分用カスタマイズ

- **数ターンで効きが薄れた**: 新しいタスクごとに `/t3-pstack-ja:poteto-mode` を付け直す（話題転換は「新しいタスク」）。
- **設定変更が効かない**: 新しいチャットから反映される。
- **並列ワーカーが衝突した**: [`t3-dispatch.md`](../poteto-mode/references/t3-dispatch.md) の worktree 分離を使う。
- **ビルド通過だけで完了と言われた**: 「実物で証明して」と実コマンド・実画面の出力を求める。
- **自律ループが空回りした**: 時間ではなく合否判定できる完了述語を渡す（[`autonomous-run.md`](../poteto-mode/playbooks/autonomous-run.md)）。
- **自分用に育てる**: 個人流儀は `automate-me`、セッション後の学び還元は `reflect`、スキルの不具合修正は機能作業と別 PR で行う。
