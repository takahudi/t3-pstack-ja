# ノートを作成する

ユーザーはブラウザか CLI からタイトル付きのノートを保存でき、書きかけの下書きを取り消せ、保存したノートをユーザー向けの別の画面から確かめられる。

## サブ機能

- `create-open`: ブラウザの各入口から空のエディタを開く。
- `create-save`: タイトルと本文を保存する。
- `create-cancel`: ブラウザで書きかけの下書きを破棄する。
- `create-cli`: 同じ形のノートを端末から作成する。

## 到達方法（ユーザー視点）

- ブラウザのツールバーで `New note` ボタンを選ぶ。
- 編集可能な欄にフォーカスがない状態で、ブラウザで `n` を押す。
- 端末で `notes create --title <title> --body <body>` を実行する。

## control-notes での操作

前提条件:

- Notes が `http://127.0.0.1:4173` で健全に動いている。
- `Release checklist` というタイトルのノートが存在しない。
- `control-notes doctor` が、期待する URL と使い捨てのデータディレクトリを報告する。

- **エディタを開く。** `New note` を選ぶ。`control-notes browser click --role button --name "New note"` を実行する。`Note editor` という名前のフォームが現れ、`Title` テキストボックスにフォーカスがある。
- **内容を入力する。** タイトルと本文を入力する。`control-notes browser fill --role textbox --name "Title" --value "Release checklist"` と `control-notes browser fill --role textbox --name "Body" --value "Tag and publish"` を実行する。`Save note` ボタンが有効になる。
- **保存する。** `Save note` を選ぶ。`control-notes browser click --role button --name "Save note"` を実行する。`Note saved` という名前のステータスが現れ、見出しが `Release checklist` になる。
- **永続化を確かめる。** ノート一覧に戻り、ノートを開き直す。`control-notes browser click --role link --name "All notes"` と `control-notes browser click --role link --name "Release checklist"` を実行する。エディタに保存した2つの値が表示される。
- **下書きを取り消す。** 新しいノートを開き、`Discard me` と入力して `Cancel` を選ぶ。`control-notes browser click --role button --name "New note"`、`control-notes browser fill --role textbox --name "Title" --value "Discard me"`、`control-notes browser click --role button --name "Cancel"` を実行する。ノート一覧に戻り、`Discard me` のリンクがない。
- **CLI の入口。** 2つ目のノートを作成する。`control-notes cli -- notes create --title "CLI note" --body "Created from terminal" --format json` を実行する。終了コードが `0` で、標準出力に新しいノートの ID とタイトルが含まれる。
- **証拠。** `All notes` から保存した2つのノートを開き直す。`control-notes browser snapshot --aria --path artifacts/create-note/list.aria.txt` と `control-notes browser screenshot --path artifacts/create-note/list.png` を実行する。成果物に `Release checklist` と `CLI note` が写っている。

## 落とし穴

- テキストボックスにフォーカスがある状態で `n` を押すと、新しいエディタは開かず、文字が入力される。
- タイトルは保存時に前後の空白が除かれる。下書きの入力値ではなく、表示されたタイトルを確かめる。
- 保存ステータスだけでは証拠として足りない。一覧からノートを開き直す。
- フィクスチャの後片付けで `Release checklist` と `CLI note` は消すが、それらの証拠は残す。
