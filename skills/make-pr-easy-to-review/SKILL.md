---
name: make-pr-easy-to-review
description: "コードの振る舞いを変えずに PR をレビューしやすく整える。雑多なコミット履歴を依存順の小さな論理コミットへ組み直し、書き換え前後の HEAD^{tree} 一致で内容不変を機械的に証明する。PR 本文を更新し、本当に非自明な箇所にだけレビュー案内を付ける。/make-pr-easy-to-review、PR を読みやすく、コミット整理、で使用する。"
disable-model-invocation: true
---

# Make PR Easy to Review（内容不変のまま読みやすくする）

**コードの中身を1バイトも変えずに**、コミットの読む順序と PR の案内だけを整える。整理しても1 PR として大きすぎるか無関係な変更が混ざっている場合は、取り繕わずに PR の分割を提案して止まる（分割は内容が変わるため本スキルの範囲外）。

## 1. 規約：ツリーハッシュ一致による内容不変の証明

履歴書き換えの完了条件は、書き換え前後の `git rev-parse 'HEAD^{tree}'` が完全一致することである（目視の差分確認では代用しない）。PR 情報は T3 の `pull_request_read`（なければ `gh pr view`）で取得する。

```bash
git fetch origin <baseRefName> <headRefName>
git status --porcelain                                  # 空であること
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/<headRefName>)"

ORIGINAL_HEAD=$(git rev-parse HEAD)
ORIGINAL_TREE=$(git rev-parse 'HEAD^{tree}')
BACKUP_BRANCH="backup/<headRefName>-pre-restack-${ORIGINAL_HEAD:0:7}"
git branch "$BACKUP_BRANCH" "$ORIGINAL_HEAD"
BASE=$(git merge-base "origin/<baseRefName>" HEAD)

# 履歴を巻き戻し、論理単位ごとにコミットを積み直した後に検証する
git reset --mixed "$BASE"
# ... git add (-p) / git commit を論理単位ごとに積む ...

test "$(git rev-parse 'HEAD^{tree}')" = "$ORIGINAL_TREE" && echo TREE-IDENTICAL
git status --porcelain                                  # 空であること
```

- ツリーが一致しなければ決して push せず、`git reset --hard "$ORIGINAL_HEAD"` で戻してやり直す。
- 中間コミットの健全性は `GIT_SEQUENCE_EDITOR=: git rebase --exec '<build or test command>' "$BASE"` で確かめる。
- push は `git push --force-with-lease=<headRefName>:"$ORIGINAL_HEAD" origin HEAD:<headRefName>` を使う。**他者のコミットを含むブランチや共有ブランチでは force-push 前に必ずユーザーの確認を取る。** push 完了（または中止・復元）後にローカルの `"$BACKUP_BRANCH"` を `git branch -D` で片付ける。フックは明示指示なしに迂回しない。

## 2. 原則：コミット構成とレビュー案内

- **コミットの切り方**: 機械的変更（リネーム・移動・整形・生成物更新）はロジック変更と混ぜずに独立コミットにし、読み手が前のコミットだけで次を理解できる依存順に並べる。
- **PR 本文と最小限の行コメント**: PR 本文はリポジトリの PR テンプレートを尊重しつつ [`technical-writing`](../technical-writing/SKILL.md) に沿って更新し（`pull_request_update`、CLI なら `gh pr edit --body-file`）、本質的な変更と機械的変更の区別・検証方法を示す。行単位の案内コメント（`pull_request_review` の `verdict: "comment"`）は**コードと本文だけでは意図が読み取れない非自明な箇所にだけ**付ける。報告には新旧 `HEAD^{tree}` 一致の値を添える。
