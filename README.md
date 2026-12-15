# t3-pstack-ja

**公式の暗記ではなく「導出原理」で動く、T3 Code 向け日本語エンジニアリングスキル群。**

Lauren Tan の [pstack](https://github.com/cursor/plugins/tree/main/pstack) および Christian Bager Bach Houmann の [t3-pstack](https://github.com/chhoumann/t3-pstack) をベースに、確定的契約と導出原理を分離する2層アーキテクチャで日本語へ再構築したプラグインです。

設計思想の詳細は [docs/philosophy.md](docs/philosophy.md)、全35スキルと5プレイブックの解説・本体ドキュメントは [GitHub Pages 公式ドキュメントサイト](https://takahudi.github.io/t3-pstack-ja/) を参照してください。

## 2層アーキテクチャ：契約と導出の分離

既存の `t3-pstack`（68スキル＋22プレイブック）では、外部ツールとの厳密なインターフェース仕様と、状況次第で変わるべき設計・文章・調査手順が同じ「絶対遵守のチェックリスト」として混在していました。`t3-pstack-ja` ではこれを明確な2層に分離し、重複や細切れの `principle-*` 24ファイルを統合した **35スキル＋5プレイブック** にスリム化しています。

1. **確定的契約層（カチッとした仕様にする領域）**
   推論では導けない外部仕様・安全境界のみを厳密に定義します。
   - T3 Code の `delegate_task`・worktree 分離・モデルシート（`~/.config/t3-pstack-ja/models.md`）の文法とロール解決
   - 同梱ツール（`t3-sheet.mjs`, `watch-pr`, `worktree-audit.sh`, `statechart`, `log.sh`）の CLI 引数・終了コード・出力スキーマ
   - 不可逆操作（共有ブランチへの force-push・本番デプロイ・データ削除・外部送信）における人間確認ゲート
2. **導出原理層（上位の思想・考え方を書く領域）**
   設計・タスク分解・委譲の要否・デバッグ・テスト・レビュー・日本語表現は、固定手順や禁止語リストではなく「何の不変条件を守るための判断か（導出原理）」として記述します。
   - 1ファイル修正にも4項目のチェックポイント記入やサブエージェント委譲を強制していた儀式を廃止
   - 原則名を引用するために細切れファイルを毎回開かせる儀式を廃止し、`poteto-mode` の5大導出原理へ統合
   - 英語特有の禁止語・文字数縛りだった `unslop` / `technical-writing` を、日本語の情報密度・主語明示・事実／推論分離の原理から再設計
   - 常時システムプロンプトへ露出する自動呼び出しスキルを8個から2個（`poteto-mode`, `setup-pstack`）に絞り、平常時のコンテキスト消費を約75%削減

## 検証とインストール

本リポジトリは既存の `t3-pstack` と名前空間・設定パス（`~/.config/t3-pstack-ja/models.md`）を完全に分離しているため、共存可能です。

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
```

## ライセンス

MIT License. 上流プロジェクトの著作権表示および由来については [NOTICE.md](NOTICE.md) および [LICENSE](LICENSE) を参照してください。
