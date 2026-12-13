# ノートを検索する

ユーザーはタイトルや本文の文字でノートを探し、一致したノートを開き、「一致なし」と「検索が使えない」を見分けられる。

## サブ機能

- `search-open`: 対応する各ブラウザの入口から検索を開く。
- `search-match`: ノートのデータを変えずに、タイトルと本文の一致を返す。
- `search-open-result`: 検索結果をノートエディタで開く。
- `search-empty`: 一致しないクエリに対して、完結した「該当なし」状態を表示する。
- `search-clear`: クエリを消し、最近のノートの表示に戻す。
- `search-cli`: 端末から同じ一致ノートを返す。

## 到達方法（ユーザー視点）

- ブラウザのツールバーで `Search` ボタンを選ぶ。
- 編集可能な欄にフォーカスがない状態で、ブラウザで `/` を押す。
- 端末で `notes search <query>` を実行する。

## control-notes での操作

前提条件:

- Notes が `http://127.0.0.1:4173` で健全に動いている。
- 使い捨てのデータディレクトリに、本文が `Draft budget` の `Quarterly plan` がある。
- `control-notes doctor` が、期待する URL とデータディレクトリを報告する。

- **ツールバーの入口。** `Search` ボタンを選ぶ。`control-notes browser click --role button --name "Search"` を実行する。`Search notes` という名前のダイアログが現れ、その検索ボックスにフォーカスがある。
- **キーボードの入口。** ダイアログを閉じ、ページにフォーカスを当てて `/` を押す。`control-notes browser press --key "/"` を実行する。同じダイアログが現れ、ページにスラッシュは入力されない。
- **タイトルでの一致。** `quarterly` と入力する。`control-notes browser fill --role searchbox --name "Search notes" --value "quarterly"` を実行する。`Search results` の一覧に `Quarterly plan` があり、`Grocery list` はない。
- **本文での一致。** クエリを `budget` に置き換える。`control-notes browser fill --role searchbox --name "Search notes" --value "budget"` を実行する。結果の `Quarterly plan` が本文一致の抜粋付きで表示されたままになる。
- **結果を開く。** `Quarterly plan` を選ぶ。`control-notes browser click --role link --name "Quarterly plan"` を実行する。ダイアログが閉じ、エディタの見出しが `Quarterly plan` になる。
- **該当なし。** 検索を開き直して `volcano` と入力する。`control-notes browser fill --role searchbox --name "Search notes" --value "volcano"` を実行する。検索の完了後、`No matching notes` という名前のステータスが現れる。
- **クエリを消す。** `Clear search` を選ぶ。`control-notes browser click --role button --name "Clear search"` を実行する。検索ボックスが空になり、結果一覧の代わりに `Recent notes` 領域が表示される。
- **CLI での一致。** 端末から検索する。`control-notes cli -- notes search "quarterly" --format json` を実行する。終了コードが `0` で、標準出力にタイトルが `Quarterly plan` のオブジェクトがちょうど1つ含まれる。
- **CLI での不一致。** 存在しない値を検索する。`control-notes cli -- notes search "volcano" --format json` を実行する。終了コードが `0` で、標準出力が `[]` である。
- **証拠。** 結果が表示された状態を取得する。`control-notes browser snapshot --aria --path artifacts/search/results.aria.txt` と `control-notes browser screenshot --path artifacts/search/results.png` を実行する。どちらの成果物からも、Notes であること、クエリ、`Quarterly plan` が分かる。

## 落とし穴

- エディタや検索ボックスにフォーカスがある状態で `/` を押すと、検索は開かず、文字が入力される。
- 結果は短いデバウンスの後に更新される。固定時間のスリープではなく、結果一覧か「該当なし」ステータスの出現を待つ。
- アーカイブしたノートは、ユーザーが `Include archived` を有効にしない限り除外される。
- CLI の既定出力は人間向けの形式である。安定したアサーションには `--format json` を使う。
- 結果を開くとブラウザの状態が変わる。別のクエリを証明する前に検索を開き直す。
