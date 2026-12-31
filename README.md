# t3-pstack-ja

**ツール仕様は厳密に、設計判断は原則で。T3 Code 向け日本語エンジニアリングスキル群。**

Lauren Tan の [pstack](https://github.com/cursor/plugins/tree/main/pstack) および Christian Bager Bach Houmann の [t3-pstack](https://github.com/chhoumann/t3-pstack) をベースに、規約・安全境界と判断原則を分離する2層構成で日本語へ再設計したプラグインです。

設計思想の詳細は [docs/philosophy.md](docs/philosophy.md)、全37スキルと11プレイブックの解説・本体ドキュメントは [GitHub Pages 公式ドキュメントサイト](https://takahudi.github.io/t3-pstack-ja/) を参照してください。

## 2層構成：規約と原則の分離

既存の `t3-pstack`（68スキル＋22プレイブック）では、外部ツールとの厳密なインターフェース仕様と、状況次第で変わるべき設計・文章・調査手順が同じ「絶対遵守のチェックリスト」として混在していました。`t3-pstack-ja` ではこれを明確な2層に分離し、重複や細切れの `principle-*` 24ファイルを統合した **37スキル＋11プレイブック** にスリム化しています。

1. **規約層（厳密に固定する領域）**
   推論では当てられない外部仕様と安全境界だけを厳密に定義します。
   - T3 Code の `delegate_task`・worktree 分離・モデルシート（共通の `~/.config/t3-pstack-ja/models.md`、または親プロバイダ別の `t3-pstack-ja-models.md`）の文法とロール解決
   - 同梱ツール（`t3-sheet.mjs`, `watch-pr`, `worktree-audit.sh`, `statechart`, `log.sh`）の CLI 引数・終了コード・出力スキーマ
   - 不可逆操作における人間確認ゲート（対象一覧の正本は [poteto-mode](skills/poteto-mode/SKILL.md) の原則4）
2. **原則層（状況に応じて判断する領域）**
   設計・タスク分解・委譲の要否・デバッグ・テスト・レビュー・日本語表現は、固定手順や禁止語リストではなく、守るべき不変条件と判断基準として記述します。
   - 1ファイル修正にも4項目のチェックポイント記入やサブエージェント委譲を強制していた儀式を廃止
   - 原則名を引用するために細切れファイルを毎回開かせる儀式を廃止し、`poteto-mode` の5つの基本原則へ統合
   - 英語特有の禁止語・文字数縛りだった `unslop` / `technical-writing` を、日本語の情報密度・主語明示・事実／推論分離の原則から再設計
   - 常時システムプロンプトへ露出する自動呼び出しスキルを8個から2個（`poteto-mode`, `setup-pstack`）に限定

## 検証とインストール

本リポジトリは既存の `t3-pstack` と名前空間・設定パス（`~/.config/t3-pstack-ja/models.md`）を完全に分離しているため、共存可能です。インストーラ・`doctor`・モデルシート検証（`t3-sheet.mjs`）は Node.js 20 以上、`npm test` は Node.js 22.18 以上（23.0〜23.5 を除く）、同梱の TypeScript CLI（`watch-pr`・`statechart`）は同バージョンの Node.js または Bun 1.1.5+ / Deno 2.0+ で動作します。

```bash
# リポジトリ構造・フロントマター・リンク整合性・スクリプト契約の検証
npm run validate
npm test

# インストール先の事前確認（ファイル変更なし）
node tools/install.mjs install --dry-run

# 実際のインストール / 状態診断 / アンインストール
node tools/install.mjs install
node tools/install.mjs doctor
node tools/install.mjs uninstall

# 特定プロバイダだけに適用（antigravity / claude / codex、カンマ区切り・複数指定可）
node tools/install.mjs update --target antigravity
node tools/install.mjs doctor --target claude,codex

# Codex のフック信頼ハッシュ（~/.codex/config.toml の [hooks.state]）も自動で更新する場合（既定オフ）
node tools/install.mjs update --target codex --trust-codex-hooks
```

`doctor` はインストール済みの版とリポジトリの版を比較し、ズレがあれば `update` を促します。あわせて共通モデルシートと、存在する親プロバイダ別シートの文法を検査します。

## モデルシートの解決順

ロールごとの委譲先モデルは `/t3-pstack-ja:setup-pstack` で書くモデルシートで決まります。セッション開始時に、親スレッドのプロバイダ別シートがあればそれ、なければ共通シートの1枚だけがファイル単位で効きます（ロール単位のマージはしません。シートで行のないロールは `models.json` の既定値になります）。

| 親プロバイダ | 親プロバイダ別シート（優先） |
| :--- | :--- |
| Claude Code | `${CLAUDE_CONFIG_DIR:-~/.claude}/t3-pstack-ja-models.md` |
| Codex | `${CODEX_HOME:-~/.codex}/t3-pstack-ja-models.md` |
| Antigravity | `~/.gemini/config/t3-pstack-ja-models.md`（T3 の `GEMINI_HOME` ではなく実ホーム基準） |

共通シートは `~/.config/t3-pstack-ja/models.md`（`$XDG_CONFIG_HOME` 設定時は `$XDG_CONFIG_HOME/t3-pstack-ja/models.md`）です。旧版の setup-pstack が作った「共通シートを指すリンク」の親プロバイダ別シートは、中身が共通シートと同じなのでそのまま動きます。

## 開発フローとバージョン管理

`main` へは PR 経由でのみ変更します（詳細は [AGENTS.md](AGENTS.md)）。

1. 作業ブランチで変更する。配布物（`skills/`, `agents/`, `hooks/`, `models.json`, `tools/install.mjs` など）を変えた場合は版を上げる:
   ```bash
   npm run version:bump -- patch      # minor / major / X.Y.Z も可。--dry-run で事前確認
   ```
   全マニフェスト（`package.json`・各 `plugin.json`・`marketplace.json`）と `docs/index.html` が一括更新されます。
2. `npm run validate`・`npm test`・`npm run check:version` を通して PR を作成する。CI（`validate` ジョブ）が同じ検証と版の増加を確認します。
3. `main` へマージされると、`package.json` の版に対する `v<version>` タグが未作成の場合（版を上げた PR のマージ時）にタグと GitHub Release が自動作成されます。

## ライセンス

MIT License. 上流プロジェクトの著作権表示および由来については [NOTICE.md](NOTICE.md) および [LICENSE](LICENSE) を参照してください。
