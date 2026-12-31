---
name: setup-pstack
description: "t3-pstack-ja がロールごとに使う T3 プロバイダ・モデル・推論予算を設定する。T3 で実行可能なモデルを検出し、スキル既定値を上書きするモデルシート ~/.config/t3-pstack-ja/models.md を書き出して検証する。/setup-pstack、「pstack のモデル設定」「推論予算を変えたい」、またはモデル選択の変更で使用する。"
---

# Setup pstack（モデルシートの構成）

このスキルはモデルシートを作る。シートには共通シートと親プロバイダ別の上書きシートの2種類があり、解決順・パス・エントリ文法・ファミリ／ベンダ判定は [`../poteto-mode/references/t3-dispatch.md`](../poteto-mode/references/t3-dispatch.md) が単一情報源である（セッション開始時は選ばれた1枚だけがファイル単位で効き、ロール単位のマージはしない）。ここでは書き出し手順だけを扱う。

シートは `node <plugin root>/skills/setup-pstack/scripts/t3-sheet.mjs` が機械検証できる形でなければならない。判断は柔軟でよいが、出力ファイルの形はこのスキルの規約として厳密に守る。`<plugin root>` は本プラグインの `skills/` と `models.json` を含むディレクトリ。

## 規約（出力ファイルの形）

- 先頭のコメント行に `# defaults: 3` と `# budget: <large|medium|small> (<effort>)` を必ず含める。`<effort>` はラベルに対応する `xhigh` / `high` / `medium`。
- ロール行は `<role>: <value>` の1行1ロール。ロール名は [`models.json`](../../models.json) の `roles[].role` と完全一致する次の9つだけを使う（小文字・コロンの後は半角スペース1つ・インデントや装飾なし）。
  - 単一エントリ: `feature, refactoring` / `bug-fix` / `perf-issue` / `hillclimb` / `judgment and prose` / `swarm workers`
  - カンマ区切りリスト（通常は実ターゲットに2ファミリ以上、ただし `arena cross-judge pool` は `inherit-parent` / `auto` 不可かつ2ベンダ以上。`interrogate reviewers` も `deep-review` の異ベンダ審査母集団を兼ねるため複数ベンダ環境では2ベンダ以上を含める。`single vendor: allow` 時のみ1ベンダ・1要素以上可）: `arena runners` / `arena cross-judge pool` / `interrogate reviewers`
- 単一ベンダ環境でユーザーが明示承認した場合のみ、任意行 `single vendor: allow` を追加できる（既定は省略または `single vendor: off`）。
- 最終行に `session hook: on` または `session hook: off`。
- 推論オプション（`effort` / `reasoningEffort` / `thought_level`）は `none` / `minimal` / `low` / `medium` / `high` / `xhigh` の範囲とし、`xhigh` を上限とする。標準速度・標準枠で動かすため、有償の高速・優先・拡張計算オプションは書かない（`fastMode` は値によらず禁止、`serviceTier` は `default` 以外禁止、`ultracode` は `false` 以外禁止。プロバイダが列挙しないオプションも書かない）。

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

## 進め方（指定済み事項は再質問せず最短で進める）

ユーザーの依頼で既に指定されている項目（「予算を small にして」「このロールを変えて」等）はそのまま反映し、未確定の選択点だけを簡潔に確認する。

1. **カタログ検出**: `orchestrator_capabilities`（必要なら `search` 引数で個別モデルを補完、非露出時は `acp-mcp-call`）を呼び、`canRunChildTask: true` かつ `canRunCrossProviderChildTask !== false` のプロバイダが列挙するモデルとオプション値（`effort` / `reasoningEffort` / `thought_level`）だけを有効集合とする（`inherit-parent` / `auto` は `arena cross-judge pool` とリストロール単独指定を除き常に有効）。未確認ターゲットは書かない。
2. **書き出し先と初期値の決定**:
   - **書き出し先**: 共通シート（既定）か、今の親プロバイダ用の上書きシート（既にシンボリックリンクでない独立実ファイルがあればこちらを既定）。
   - **初期値の優先順**: (1) 上書きシート作成時の既存親プロバイダ別実ファイル → (2) 共通シート `~/.config/t3-pstack-ja/models.md` → (3) どちらも不在で旧 `~/.config/t3-pstack/models.md` がある場合は**引き継ぐか1度だけ確認**し、現行9ロールかつ有効な値のみ非破壊で取り込む（旧ファイルは一切変更・削除しない） → (4) `models.json` 既定値。廃止ロール（`models.json` の `retired`）や非互換行は落としてユーザーへ示す。
3. **予算シフトとロール確認**:
   - **予算段階**（`xhigh` > `high` > `medium` > `low`）: 既定エントリのレベルに対し `large (xhigh)` は据え置き、`medium (high)` は1段下げ、`small (medium)` は2段下げ（下限 `low`、未提供レベルは目標以下で最高値、なければ「要選択」）。ユーザーがカスタマイズ済みのモデル選択や `inherit-parent` / `auto` は維持する。
   - **単一ベンダ環境**: 1ベンダしか使えない・またはユーザーが明示希望した場合は、異ベンダ独立監査の保証が弱まるリスクを1度説明して承諾を得てから `single vendor: allow` を入れ、既定値フォールバックで他ベンダが混ざらないよう全9ロールをそのベンダで明示記述する。
   - **確認**: 9ロールの候補値（`arena runners` と `interrogate reviewers` はリスト長＝起動数・コスト、`arena cross-judge pool` は異ベンダ先頭1名のみ使用。「要選択」や落とした旧行、未指定なら `session hook: on|off` — `off` 時は単純質問等で実行体制行が出ない旨を含む）を提示して確定させる。既定値がこのマシンで動かないロールは省略せず必ず行を出力する。
4. **機械検証（必須）**:
   - 候補シートと、候補＋既定値に関わるプロバイダカタログ JSON（`{"providers": [{"providerInstanceId": "...", "canRunChildTask": true, "canRunCrossProviderChildTask": true, "models": [{"id": "...", "options": [{"id": "effort", "values": ["high"]}]}]}]}`。各フィールドは `orchestrator_capabilities` の返却どおりに写し、短縮一覧にないモデルは `search` 結果のモデル定義を該当プロバイダの `models` 配列へ合流する）を一時ファイルへ書き、`node <plugin root>/skills/setup-pstack/scripts/t3-sheet.mjs --strict-headers <candidate> <catalog.json>` が終了コード `0`（`ok:`）になるまで修正する（`--strict-headers` は先頭2ヘッダ行に加え、複数ベンダ環境での `interrogate reviewers` の2ベンダ以上も検証する。`node` 不在時のみ目視照合しその旨を明言）。
5. **安全な書き出し（規約）**:
   - ファイル全体を丸ごと書き出す（既存実ファイルの上書き時は確認を取る）。
   - **親プロバイダ別シートの分離保護**: 書き出し先が親プロバイダ別シートで、既存パスが共通シートへのシンボリックリンクである場合は、共通設定の巻き込み上書きを防ぐため**必ず先に `unlink` でリンクを削除してから**独立した実ファイルとして書き出す（逆に共通シートを書いた際、独立実ファイルの親プロバイダ別シートが存在する場合はそちらが優先される旨を伝え、勝手に消さない）。設定が新規セッションから有効になることを伝えて終える。
