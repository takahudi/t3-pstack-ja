# t3-pstack-ja

**公式の暗記ではなく「導出原理」で動く、T3 Code 向け日本語エンジニアリングスキル群。**

Lauren Tan の [pstack](https://github.com/cursor/plugins/tree/main/pstack) および Christian Bager Bach Houmann の [t3-pstack](https://github.com/chhoumann/t3-pstack) をベースに、以下の設計思想で構造から日本語へ再構築したプラグインです。

> AI に与えるスキルには、カチッとした手順書にするべきケースと、それが悪さするケースがある。  
> AI の賢さを信じて、手順そのものではなく上位概念（思想・考え方）を書く。  
> 数学で言えば、公式を丸暗記させるのではなく「公式の導出方法」を持たせる。  
> その方がトークン効率も良く、想定外の状況にも柔軟に対応でき、頑固にならない。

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

## スキル一覧（全35スキル）

### 中核・設定・案内
- [`poteto-mode`](skills/poteto-mode/SKILL.md): 5大導出原理・T3委譲契約・5つの領域別プレイブックを束ねる中核モード
- [`setup-pstack`](skills/setup-pstack/SKILL.md): 利用可能な T3 モデルを検出し、`~/.config/t3-pstack-ja/models.md` を構成・検証する（既存 `t3-pstack` 設定の引き継ぎ対応）
- [`poteto-help`](skills/poteto-help/SKILL.md): タスクに適したスキル選択・プロンプト設計・トラブルシュート案内

### 設計・マルチモデル協調・レビュー
- [`architect`](skills/architect/SKILL.md): コードを書く前にデータの形・状態の単一所有権・モジュール境界の複数案を比較する
- [`arena`](skills/arena/SKILL.md): 複数モデルで同一課題を並列実装し、異ベンダ審査を経て最良ベースへ他案の強みを接ぎ木する
- [`swarm`](skills/swarm/SKILL.md): 独立スライスの並列カバレッジ検証やモデル間レースを実行し、単一レポートに集約する
- [`interrogate`](skills/interrogate/SKILL.md): 複数モデルが変更を壊しにかかり、実コード実行で実証された不具合だけを残す敵対的レビュー
- [`blast-radius`](skills/blast-radius/SKILL.md): 差分の外側に波及する破壊経路を探り、安全性の核心前提を5段階の証拠レベルで実証する
- [`deep-review`](skills/deep-review/SKILL.md): 正確性・セキュリティ・DevEx と、構造単純化（コード柔道）の2軸で行う静的深層レビュー（旧 `thermos` 群を統合）

### PR 運用・コード衛生
- [`babysit`](skills/babysit/SKILL.md): `watch-pr` と T3 の PR 監視を用いて CI 修正・レビューコメント対応をマージ可能状態まで駆動する
- [`fix-ci`](skills/fix-ci/SKILL.md): 失敗している PR チェックのログから根本エラーを特定し最小修正でグリーンにする
- [`fix-merge-conflicts`](skills/fix-merge-conflicts/SKILL.md): マージ競合を意図に沿って解消し、ロックファイル再生成とビルド・テストを通す
- [`make-pr-easy-to-review`](skills/make-pr-easy-to-review/SKILL.md): ツリーハッシュ完全一致を保証しながらコミット履歴を依存順に整え、レビュー案内を添える
- [`deslop`](skills/deslop/SKILL.md): AI 特有の冗長コード・過剰防御・言い訳コメント・危険な lint 抑制を除去し、コード自体を自明にする（旧 `no-comments` を統合）

### コード理解・文脈復元・対話
- [`how`](skills/how/SKILL.md): 現在のコード構造・実行フロー・責務の置き場所を解明する
- [`why`](skills/why/SKILL.md): git 履歴・PR・Issue の一次記録から設計意図や閾値の根拠を辿り、事実と推論を分けて示す
- [`teach`](skills/teach/SKILL.md): `how` と `why` を統合し、段階的な図解と平易な言葉で仕組みと背景を腑に落ちるよう解説する
- [`sharpen`](skills/sharpen/SKILL.md): スコープを広げずに、専門家の着眼点・一次データ・外部検証条件を加えてプロンプトを深める
- [`reframe`](skills/reframe/SKILL.md): 作っているものの専門用語と隣接分野の知見を裏取り付きで提示し、問題の捉え方を再定義する
- [`recall`](skills/recall/SKILL.md): T3 スレッド履歴・git コミット・PR から最近の作業文脈や期間内の成果を復元する
- [`ketchup`](skills/ketchup/SKILL.md): 前回メッセージ以降の進捗と人間の判断待ち事項を、一目で即決できる要約（または無音字幕スライド動画）で伝える

### 検証・形式手法・品質基準
- [`tdd`](skills/tdd/SKILL.md): 安価で壊れにくい振る舞いテストが書ける場面を見極め、失敗テスト先行で修正を証明する
- [`benchmark-checklist`](skills/benchmark-checklist/SKILL.md): 性能数値の律速要因・理論上限・反復再現性・計測対象の実在性を7観点で検証する
- [`verification-skill`](skills/verification-skill/SKILL.md): アプリをユーザー同様に操作して動作証明するプロジェクト固有 `verify-<app>` スキルを生成・保守する
- [`formal-verification`](skills/formal-verification/SKILL.md): テストでは届きにくい並行処理や不変条件に対し、変異テスト済みの形式検証スキルを生成・同期する
- [`statechart`](skills/statechart/SKILL.md): TLA+ 仕様（TLC）および Lean 4 証明（`v4.34.1`）を検査し、平易な言葉の Mermaid 図と反例経路を出力する
- [`typescript-best-practices`](skills/typescript-best-practices/SKILL.md): 不正状態を型で表現不能にし、境界パースと網羅性検査を徹底する TypeScript 設計指針

### 文章・メタ改善・自律実行
- [`unslop`](skills/unslop/SKILL.md): 日本語・英語の AI スロップ（空疎な抽象語・前置き・主語欠落・根拠なき断定）を情報密度の原理から削ぎ落とす
- [`technical-writing`](skills/technical-writing/SKILL.md): Diátaxis の4モード分離と一文一義・条件先行で読み手の認知負荷を下げる技術文書設計
- [`figure-it-out`](skills/figure-it-out/SKILL.md): 定型に収まらない大規模・未知の課題に対し、反証可能な完了条件と仮説検証ワークフローを設計して遂行する
- [`show-me-your-work`](skills/show-me-your-work/SKILL.md): 長時間・自律実行の意思決定を追記専用 TSV（`log.sh`）に記録し、トランスクリプト照合と異ベンダ監査を行う
- [`correct`](skills/correct/SKILL.md): エージェントが繰り返す失敗を「構造 → 型 → 修正を示す Lint → テスト → 最後に文書」の順で再発不能にする
- [`no-prose`](skills/no-prose/SKILL.md): エージェント向け散文ルールを棚卸しし、コードで強制できるものを置換した上で盲検アブレーションにより不要文を削る
- [`reflect`](skills/reflect/SKILL.md): セッション履歴から半年後も通用する学びを抽出し、既存スキルへの具体的な改善差分として提案する
- [`automate-me`](skills/automate-me/SKILL.md): 会話履歴と短い対話からユーザー固有の作業流儀を抽出し、個人用 `<handle>-mode` スキルを作成する

## 検証とインストール（レビュー後）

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
