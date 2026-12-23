---
name: statechart
description: "TLA+ モデルを TLC で、または Lean 4 の証明を検査し、Mermaid 図として描く。TLA+ では最短のバグ経路を、Lean 4 では平易な言葉の補題グラフ・証明木・未証明の穴・失敗した手順・ネイティブコード・独自公理を報告する。/statechart で使用する。"
disable-model-invocation: true
---

# Statechart

TLA+ の状態遷移モデルまたは Lean 4 の証明構造を検査し、人間が読める Mermaid 図とレポートへ変換する。

本スキルの中心は同梱スクリプト `scripts/statechart` が機械的に解釈する**規約（コマンド・フラグ・`--view` エクスポート・終了コード・状態上限・CSS クラス）**である。一方、利用者の言葉でどうラベルを付け、図の粒度をどうまとめるかは判断の領域（原則）として扱う。

## 1. 共通実行規約

`scripts/statechart` は `scripts/statechart.ts` を Node 22.18〜22.x / Node 23.6+ / Bun 1.1.5+ / Deno 2.0+ で実行する（ネイティブ Windows では `node --disable-warning=ExperimentalWarning <skill dir>/scripts/statechart.ts`）。最初の位置引数で TLA+ モードか Lean 4 モードかを判別し、どちらのモードでも `--out DIR` は新規または空ディレクトリでなければならない。出力がリポジトリを汚さないよう、スクラッチフォルダを `--out` に指定する。

```sh
# TLA+ モード
<skill dir>/scripts/statechart SPEC.tla [--config FILE] [--view FILE] [--out DIR]

# Lean 4 モード（Lean v4.34.1 固定）
<skill dir>/scripts/statechart FILE.lean THEOREM [--view FILE] [--tactics] [--out DIR]
```

## 2. モード別リファレンス（使う側だけ読む）

- **TLA+ モデル検査** → [`references/tla.md`](references/tla.md)（仕様記述・`--view` エクスポート・矢印20本以下の粒度調整と遷移隠蔽4規則・500状態予算・実コードでのバグ経路再生。TLC の内部挙動や `100,000` 状態上限の詳細は [`references/tlc-details.md`](references/tlc-details.md)）
- **Lean 4 証明監査** → [`references/lean.md`](references/lean.md)（`v4.34.1` ツールチェーン探索・Lake 一時コピー規約・出力4ファイル・`--view` と健全性3規則・終了コードと信頼境界）

## 3. 図の表示と引き渡し

- TLA+ では `chart.mmd`、Lean 4 では `lemmas.mmd`（必要なら掘り下げとして `proof.mmd`）を `mermaid` コードブロックで見せる。
- 画像を求められたとき、または図が大きすぎてテキストでは読めないときは [`references/render.md`](references/render.md) に従って Pele で描画する（明示依頼なしに他の描画器は使わない）。
- 引き渡しには必ず各図・Mermaid テキスト・新しい `--out` へ再生成するコマンド・モード別の検証所見（TLA+ は各バグ経路と隠した遷移・実コード再生結果、Lean 4 は未証明経路・終了判定・隠した補助補題）を添える。
