# Statechart: Lean 4 モード仕様と `--view` 規約

[`SKILL.md`](../SKILL.md) の Lean 4 モード詳細。Lean `v4.34.1` に固定された `.lean` ファイル、または `lean-toolchain` を持たない単独の `.lean` ファイルに対して実行する。

```sh
<skill dir>/scripts/statechart FILE.lean THEOREM [--view FILE] [--tactics] [--out DIR]
```

## 1. 引数・ツールチェーン・隔離規約

- `THEOREM` には完全な宣言名、または `FILE.lean` 内で一意に定まるドット区切り接尾辞を渡す。`unsafe` な宣言や定理以外の定義は終了コード `2` で失敗する。
- `--out` はチェックアウト外のスクラッチフォルダを指定する（省略時は `FILE.lean` の隣に `<short-theorem>-proof` が作られる）。
- `--view FILE` は平易な言葉のビューモジュールを `lemmas.mmd` と `proof.mmd` に適用する。`--tactics` は生のタクティク行を `proof.mmd` の箱に表示する。
- `--config` は TLA+ 専用であり、`.lean` 入力へ渡すと終了コード `2` で失敗する。
- **ツールチェーン探索順**: `LEAN_SYSROOT` → パッケージルートから見た `PATH` 上の `lean` / `lake` → `v4.34.1` 固定の `mise`（`http:lean`）。解決されたバイナリはすべて `v4.34.1` である必要があり、それ以外は終了コード `2` になる。
- **Lake パッケージの隔離**: Lake パッケージでは内部で `lake setup-file` が走り、`.lake/` や未作成の `lake-manifest.json` を書き出すことがある。チェックアウトを汚さないよう、**先に Lake パッケージを一時フォルダへコピーしてから**実行する。

## 2. 出力ファイル（最大4ファイル）

1回の実行で `FILE.lean` を1回エラボレート（型検査・展開）し、`--out` に次を書き出す。

- **`lemmas.mmd`**: 定理の依存関係を `flowchart TD` で描画（上限60ノード）。各補題にはドキュメント文字列の要約を短い名前の上に置き、凡例に `Arrows mean uses` と注記する。実線辺はコンパイラ補助定義のみを経由、点線の `via def` 辺はユーザー定義・opaque・帰納型を経由、太い辺は最短の未証明経路を表す。
- **`proof.mmd`**: タクティク手順がある定理の証明木を `flowchart TD` で描画（上限40ブロック）。型・束縛子の前置きや入れ子分岐の重複接頭辞（`mp.` 等）を省き、標準ケースタグ（`mp`, `mpr`, `inl`, `inr`, `zero`, `succ`, `nil`, `cons`, `true`, `false`）を平易な英語へ変換する。`--tactics` 未指定時は生のタクティクスクリプトを省き、主張・新しい局所仮定・呼び出した補題・結果（`Proven` / `Unproven gap (sorry)` / `Failing step` / `Open goal` / `Depends on unproven gap`）を示す。
- **`report.md`**: 監査判定、最短の未証明経路、公理一覧、ブロックごとの完全な仮定・ゴール・タクティクスクリプト、補題の文、対象定理に絞った Lean 診断。
- **`facts.json`**: `scripts/lean/Extract.lean` が出力する `format: 1` の JSON。

## 3. `--view` モジュールと健全性3規則

平易な言葉のタイトル・要約・グループ名・分岐説明は `--view FILE` に書く。

- `title`: 文字列、または `{ lemmas?: string, proof?: string }`。
- `lemma(info)`: 平易な言葉の文字列、`{ label, group?, hide? }`、問題のない補助補題を隠す `null`、または `undefined`。
- `group(info)`: 生のモジュール名に代わる平易なサブグラフタイトル、`null`、または `undefined`。
- `branch(info)`: 証明木ノードの平易な文字列または `{ label, detail? }`。`info` は安定した `id`（`"root"`, `"root.0"` 等）と `goal`, `newHyps`, `tactics`, `lemmas`, `status`, `caseTag`, `rawCaseTag`, `depth`, `isRoot`, `isLeaf`, `times` を持つ（`times > 1` で異なるゴールが畳まれた場合、`info.goal` は `""`、`info.newHyps` は空）。
- `caseLabel(tag, info)`: 分岐の辺ラベル文字列、または `undefined`。

コンパイラは次の3つの健全性規則を強制する。

1. 対象定理、`sorry` や失敗手順を持つノード、独自公理、ネイティブ計算ノード、および未証明の穴や公理に依存する補題は隠せない（試みると終了コード `2`）。
2. 信頼クラスや状態クラス、赤・琥珀色の形、太い辺、信頼バッジは常に Lean の事実から決まり、ビューから改変できない。
3. 問題のない補助補題を隠すと、コンパイラは推移的な依存辺を橋渡しし、`checkAxioms` が `Lean.collectAxioms` と一致するよう全公理を保持し、隠した件数を凡例と `report.md` に記録する。

## 4. 終了コード・信頼境界・引き渡し

- **`0`**: 依存公理が高々 `propext`・`Classical.choice`・`Quot.sound` のみの閉じた証明。
- **`1`**: 監査での発見あり（`sorry`、対象定理内の失敗手順、未解決ゴール、`native_decide` / `Lean.ofReduceBool` 等の未検証ネイティブ計算、または独自公理）。
- **`2`**: 不正な引数・`--view` エクスポートまたは健全性違反・未対応 Lean バージョン・`module` ヘッダ付きファイル・定理が見つからない／曖昧・`checkAxioms` / `checkTree` の不変条件失敗。
- **`130` / `143`**: `SIGINT` / `SIGTERM` による中断（ワーカープロセスグループを終了し出力なし）。

タクティク抽出はパッケージをエラボレートするため、Lean の図は証明の解説ツールであり、独立したビルドや公理検証ゲートの代わりにはならない。引き渡し時は `lemmas.mmd` を先頭に置き（必要に応じて `proof.mmd` を添える）、再生成コマンド、各未証明経路、`report.md` の終了判定、`--view` で隠した補助補題を明記する。
