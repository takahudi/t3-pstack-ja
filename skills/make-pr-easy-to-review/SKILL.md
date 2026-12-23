---
name: make-pr-easy-to-review
description: "コードの振る舞いを変えずに PR をレビューしやすく整える。雑多なコミット履歴を依存順の小さな論理コミットへ組み直し、書き換え前後の HEAD^{tree} 一致で内容不変を機械的に証明する。PR 本文を更新し、本当に非自明な箇所にだけレビュー案内を付ける。/make-pr-easy-to-review、PR を読みやすく、コミット整理、で使用する。"
disable-model-invocation: true
---

# Make PR Easy to Review（内容不変のまま読みやすくする）

レビュアーの負担は差分の量より「どこから読めばよいか」「どれが本質でどれが機械的変更か」が分からないことから来る。本スキルは**コードの中身を1バイトも変えずに**、読む順序と案内だけを整える。

## 1. 規約：ツリーハッシュ一致による内容不変の証明

履歴の書き換えは、書き換え前後でワーキングツリーの内容が完全一致することを `git rev-parse HEAD^{tree}` で証明できたときだけ完了とする。目視の差分確認では代用しない。

PR のベース／ヘッドブランチと本文は T3 の `pull_request_read`（`include: ["body"]`）が使えるならそれで取得し、CLI 環境では `gh pr view` を使う（コミット一覧は `git fetch` 後に Git で確認できる）。

```bash
# CLI フォールバックでブランチ・本文・コミットを取得する場合:
# gh pr view <pr> --json headRefName,baseRefName,commits,body
git fetch origin <baseRefName> <headRefName>
git status --porcelain                                  # 空であること（未コミット変更があれば先に止まる）
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/<headRefName>)"   # 手元が PR の head と同じであること

ORIGINAL_HEAD=$(git rev-parse HEAD)
ORIGINAL_TREE=$(git rev-parse 'HEAD^{tree}')
git branch "backup/<headRefName>-pre-restack" "$ORIGINAL_HEAD"   # 復元点
BASE=$(git merge-base "origin/<baseRefName>" HEAD)

# 書き換え: 変更を作業ツリーに残したまま履歴だけ巻き戻し、論理単位ごとに積み直す
git reset --mixed "$BASE"
git add <paths>        # または git add -p で塊単位に選ぶ
git commit -m "<type(scope): subject>"
# ……論理単位ごとに繰り返す

# 証明
test "$(git rev-parse 'HEAD^{tree}')" = "$ORIGINAL_TREE" && echo TREE-IDENTICAL
git status --porcelain                                  # 空であること
git diff "$ORIGINAL_HEAD" --stat                        # 何も出ないこと
```

- 一致しなければ push しない。`git reset --hard "$ORIGINAL_HEAD"` で戻してやり直す。
- 各中間コミットがビルドできるかは、ツリーを変えずに `GIT_SEQUENCE_EDITOR=: git rebase --exec '<build or test command>' "$BASE"` で確かめる。
- push は `git push --force-with-lease=<headRefName>:"$ORIGINAL_HEAD" origin HEAD:<headRefName>` で行い、確認時点から誰も push していないことを保証する。**他者のコミットを含むブランチや複数人が push するブランチでは、force-push の前にユーザーの確認を取る。** フックは明示指示なしに迂回しない。

## 2. 原則

### コミットの切り方

「読み手が前のコミットだけを知っていれば次のコミットを理解できる」順に並べる。典型的には依存の根から葉へ進む。

1. スキーマ・ストレージ・生成された API 定義
2. コアロジック
3. 配線・統合
4. UI や外部から見える振る舞い
5. テスト（対応するロジックのコミットに含めた方が読みやすければそちらに入れる）

機械的変更（リネーム・移動・フォーマット・生成物の更新）は、ロジック変更と同じコミットに混ぜずに独立させる。レビュアーが「振る舞いは変わっていない」と流し読みできるようにするためである。

### 書き換えではなく分割を勧めるべきとき

整理しても1 PR として大きすぎる、または無関係な変更が混ざっている場合は、案内で取り繕わずに PR の分割を提案する。分割は内容が変わるので、本スキルの範囲外として報告する。

### PR 本文とレビュー案内

- PR 本文はリポジトリの規約・PR テンプレートがある場合はその構造を保った上で、[`technical-writing`](../technical-writing/SKILL.md) の原理で書き直す。実際の差分と一致する要約、本質的なファイルと機械的・生成ファイルの区別、振る舞いの変化・移行順序・検証方法を示す。
- 行単位の案内コメントは、**コードと PR 本文を読んでも意図が分からない箇所にだけ**付ける。自明な箇所への注釈はノイズであり、全ファイルに注釈を付けるのは案内ではない。案内が必要なほど分かりにくいコード自体の改善は、内容が変わるので本スキルではなく別の変更として提案する。
- 本文の更新は T3 の `pull_request_update`（CLI なら `gh pr edit <pr> --body-file <file>`）、行コメントは T3 の `pull_request_review`（`verdict: "comment"` と `comments` 配列、CLI なら `gh api --method POST "repos/<owner>/<repo>/pulls/<pr>/comments" --input <payload.json>` に `body`・`commit_id`・`path`・`line`・`side` を入れる）で送る。

## 3. 報告

組み直したコミット一覧、`ORIGINAL_TREE` と新しい `HEAD^{tree}` の値（一致の証拠）、中間コミットのビルド確認結果、更新した PR 本文の要点、付けた案内コメントの箇所、分割を勧める場合はその理由。
