---
name: deep-review
description: "deep-review（旧 thermos / thermo-nuclear 系を統合した2軸深層レビュー）。異なるモデルファミリの独立レビュアー2名を並列起動し、互いの軸を読ませず専念させる（軸A: 正確性・セキュリティ・DevEx・機能フラグ漏洩／軸B: 構造単純化・コード柔道）。/deep-review、thermos、深層レビュー、コード柔道、厳しめのコード品質監査で使用する。"
disable-model-invocation: true
---

# Deep review（2軸分離の独立深層レビュー）

「壊れていないか」を追う注意力と、「もっと単純な構造に組み直せないか」を疑う想像力は向きが逆である。1人に両方を持たせるとどちらかが浅くなるため、**異なるモデルファミリの2名に1軸ずつ専念させ、互いの軸の文書は読ませない**。[`interrogate`](../interrogate/SKILL.md) が実行で実証された失敗のみを残すのに対し、本スキルは静的な深層追跡と構造改善まで扱う。

報告だけを返し、修正は適用しない。

## 1. 範囲の確定

ユーザーが指定した対象（PR 番号・ブランチ・ファイル）、未指定ならベースブランチとのマージベースから作業ツリーまでを対象とする。本文や差分をプロンプトに丸貼りせず、**リポジトリの絶対パスと差分取得コマンド**（`git -C <repo> diff $(git -C <repo> merge-base <base> HEAD)` 等）を渡して必要なファイルだけを自分で読ませる。

## 2. 2軸の並列起動（規約）

`delegate_task`・worktree・モデル解決は [`../poteto-mode/references/t3-dispatch.md`](../poteto-mode/references/t3-dispatch.md) に従う。

- モデルは `interrogate reviewers` 行から、**親（実装者）と異なるベンダを優先した上で、異なるモデルファミリの2つ**を選ぶ（ベンダ判定上 `claude-fable-*` は Claude と同一ベンダ扱い）。出荷前の必須独立レビューゲートで実装者と独立したベンダ・ファミリを確保できなければ、`t3-dispatch.md` の `single vendor: allow` オプトインがない限り自己レビューで代替せず `BLOCKED: independent review` と報告する。`single vendor: allow` 時や探索的な参考レビューに限り、同一ベンダ・ファミリ（1要素リストなら同一ターゲットを2軸それぞれ）で独立ワーカーを走らせてよく、その場合は報告冒頭に単一ベンダ構成であることを明記する。
- 2つの `delegate_task`（`mode: "async"`, `role: "review"`, 読み取り専用）を1回の応答で並列起動する。
- ブリーフ1行目は `worker.md` の読み込み指示とし、続けて `<plugin root>/agents/deep-reviewer.md` と**担当軸の参照ファイルだけ**を指定する（親の本ファイルや反対側の軸は読ませない）。
  - 軸A（正確性・セキュリティ・DevEx・機能フラグ）: `<plugin root>/skills/deep-review/references/axis-correctness.md`
  - 軸B（構造単純化・コード柔道）: `<plugin root>/skills/deep-review/references/axis-structure.md`
- 各ブリーフには対象範囲（絶対パス・ベース・差分コマンド・PR 番号）と変更の意図を添える。レビュー対象が親チェックアウトと異なるコミット（PR の head 等）なら、`t3-dispatch.md` に従い `isolation: "worktree"` を与え（未コミット変更を専用 worktree で見せる場合は `git diff --binary HEAD` と新規未追跡ファイルも渡す）、現在の親チェックアウトそのままを静的に読むだけなら `isolation: "shared"` でよい。

## 3. 統合と承認基準

2名の結果が揃ったら親が統合する。

- 重複を束ね、両軸から挙がった所見は重く扱う。各指摘の採否（`fix` / `dismiss` / `ask`）と過剰防御指摘の扱いは [`../poteto-mode/references/review-triage.md`](../poteto-mode/references/review-triage.md) に従い、意見が割れたら該当コードを自分で読んで裁定する。
- 各所見に優先度・`file:line`・根拠・改善案・出所の軸を添える。個別のサマリーがすでにユーザーに見えているなら丸ごと繰り返さず、統合判定と最重要所見・残る不確実性に絞る。
- **承認基準**: 正確性・セキュリティ・DevEx・機能フラグの退行がなく、構造的な退行や明白なコード柔道の見落としもないこと。満たさない場合は具体的で実行可能な指摘を返す。
