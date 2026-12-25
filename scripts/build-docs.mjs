#!/usr/bin/env node
/**
 * Builds the standalone official-style documentation site at docs/index.html
 * directly from the live skills, playbooks, references, agents, hooks, and docs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function readUtf8(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "").trim();
  }
  return { meta, body: m[2] };
}

function estimateTokens(text) {
  const ascii = (text.match(/[\x00-\x7F]/g) || []).length;
  const nonAscii = text.length - ascii;
  return Math.round(ascii / 4 + nonAscii * 0.9);
}

const CATEGORIES = [
  { id: "core", label: "中核・設定" },
  { id: "design", label: "設計・レビュー" },
  { id: "pr", label: "PR運用・衛生" },
  { id: "understand", label: "理解・対話" },
  { id: "verify", label: "検証・型" },
  { id: "meta", label: "文章・メタ改善" },
];

const ACTUAL_SKILL_DIRS = fs
  .readdirSync(path.join(ROOT, "skills"), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const ACTUAL_PLAYBOOK_PATHS = fs
  .readdirSync(path.join(ROOT, "skills/poteto-mode/playbooks"))
  .filter((f) => f.endsWith(".md"))
  .map((f) => `skills/poteto-mode/playbooks/${f}`)
  .sort();
const SKILL_COUNT = ACTUAL_SKILL_DIRS.length;
const PLAYBOOK_COUNT = ACTUAL_PLAYBOOK_PATHS.length;
const AUTO_SKILL_COUNT = ACTUAL_SKILL_DIRS.filter(
  (name) => parseFrontmatter(readUtf8(`skills/${name}/SKILL.md`)).meta["disable-model-invocation"] !== "true",
).length;
const NON_AUTO_SKILL_COUNT = SKILL_COUNT - AUTO_SKILL_COUNT;

const SKILL_GUIDES = [
  // 中核・設定
  {
    name: "poteto-mode",
    cat: "中核・設定",
    subtitle: `5つの基本原則・T3委譲規約・${PLAYBOOK_COUNT}プレイブックを束ねる中核モード`,
    when: "普段の設計・実装・調査・出荷の標準モードとして自動適用されます。明示的に呼ぶ必要はほぼありません。",
    mechanism:
      `「引き算と最小構造」「データ構造と境界規律」「反証可能性と実物検証」「自律とコンテキスト経済」「教訓の構造化」の5原理を思考軸にし、T3 の並列委譲・worktree 分離・${PLAYBOOK_COUNT}のプレイブックへのルーティングを担います。`,
    contractVsPrinciple:
      "規約: t3-dispatch.md の委譲ルールと不可逆操作の停止線。原則: 規模に応じて直接作業か委譲かを選び、過度な儀式を省く判断。",
    prompt: "認証ミドルウェアの重複処理を整理して、実サーバーでログインから再発行まで検証してほしい",
    related: ["setup-pstack", "poteto-help", "architect", "deep-review"],
    refs: [
      { label: "worker.md（子ワーカー規約）", path: "skills/poteto-mode/worker.md" },
      { label: "t3-dispatch.md（T3 委譲契約）", path: "skills/poteto-mode/references/t3-dispatch.md" },
      { label: "principles.md（5つの基本原則の詳細）", path: "skills/poteto-mode/references/principles.md" },
      { label: "review-triage.md（レビュー指摘の選別）", path: "skills/poteto-mode/references/review-triage.md" },
    ],
  },
  {
    name: "setup-pstack",
    cat: "中核・設定",
    subtitle: "T3 利用可能モデルの自動検出と models.md 生成・検証",
    when: "t3-pstack-ja を導入した直後、新しいモデルを追加したいとき、または推論予算（軽め〜最大）を切り替えたいときに使います。",
    mechanism:
      "orchestrator_capabilities で現在利用可能なプロバイダ・モデル一覧を取得し、9ロール構成の共通シート ~/.config/t3-pstack-ja/models.md、または親プロバイダ別の上書きシート t3-pstack-ja-models.md（既存の共通シートへのリンクがある場合は分離保護のため unlink して独立実ファイル化）を生成して t3-sheet.mjs で機械検証します。旧 t3-pstack の設定がある場合は1回だけ安全な引き継ぎを提案します。",
    contractVsPrinciple:
      "規約: 9ロールキー名・# defaults: 3・session hook: on|off・親プロバイダ別シートのリンク分離保護・既定2ファミリ多様性（社内制約等で1ベンダのみの環境は確認のうえ single vendor: allow で明示オプトイン可）。原則: 予算感と手持ちモデルに合わせた無理のない配分。",
    prompt: "/t3-pstack-ja:setup-pstack バランス予算でモデルシートを作成して",
    related: ["poteto-mode", "poteto-help", "arena", "deep-review"],
    refs: [],
  },
  {
    name: "poteto-help",
    cat: "中核・設定",
    subtitle: `全${SKILL_COUNT}スキル・${PLAYBOOK_COUNT}プレイブックの案内、プロンプト設計、診断`,
    when: "「この作業にはどのスキルを使うべき？」「モデル委譲が動かない」「うまく依頼するコツは？」と迷ったときの窓口です。",
    mechanism:
      "目的から最短のスキル・プレイブックを案内し、完了条件（pass/fail）と境界条件を明確にするプロンプト設計ガイドと実践レシピ集を提供します。",
    contractVsPrinciple:
      `規約: 全${SKILL_COUNT}スキル名・露出設計（自動露出${AUTO_SKILL_COUNT}個＋手動${NON_AUTO_SKILL_COUNT}個）の正確な対応。原則: 手順の細指定よりゴールと検証条件を渡す依頼設計。`,
    prompt: "/t3-pstack-ja:poteto-help 並列リファクタからPR監査までどのスキルを組み合わせるのが良い？",
    related: ["poteto-mode", "setup-pstack", "sharpen"],
    refs: [
      { label: "prompting.md（依頼のコツ）", path: "skills/poteto-help/references/prompting.md" },
      { label: "recipes.md（実戦レシピ集）", path: "skills/poteto-help/references/recipes.md" },
    ],
  },

  // 設計・レビュー
  {
    name: "architect",
    cat: "設計・レビュー",
    subtitle: "実装前に型・状態所有者・境界構造を複数案比較する設計スキル",
    when: "複数モジュールやAPI境界をまたぐ新機能・大きなリファクタに着手する前に、構造の骨格を固めたいときに使います。",
    mechanism:
      "コードを書く前に最低2つの構造的に異なる設計案を出し、状態の単一所有者・データ表現の単純さ・呼び出し側が知るべき知識量で比較して最適案を選びます。人間へ比較提示する際は html_preview → html_render による並列比較＋インライン SVG 構成図も活用し、判断が割れる難題は arena に渡します。",
    contractVsPrinciple:
      "規約: 実装着手前の比較案提示と影響ファイル・型境界の明示。原則: 既存の継ぎ足しではなく最初から前提だった構造を探す姿勢。",
    prompt: "/t3-pstack-ja:architect 通知配信を同期送信からキュー方式へ移行する設計を2案以上比較して",
    related: ["arena", "blast-radius", "typescript-best-practices"],
    refs: [],
  },
  {
    name: "arena",
    cat: "設計・レビュー",
    subtitle: "複数モデル並列実装 → 異ベンダ審査 → 最良案への接ぎ木",
    when: "正解が1つに定まらない重要機能・難解なアルゴリズム・UI設計で、単一モデルの視野狭窄を超えたいときに使います。",
    mechanism:
      "各モデルに独立した worktree で同一課題を実装させ、実装に関わっていない別ベンダのモデルで審査します。最良の土台を選び、敗者案の優れた着想だけをコピペではなく構造に合わせて再実装（接ぎ木）し、実物で検証します。",
    contractVsPrinciple:
      "規約: isolation: 'worktree' 完全分離、異ベンダ審査（2ファミリ多様性、single vendor: allow かつ1要素時は2ワーカー展開）、t3-dispatch.md 準拠。原則: 勝者総取りではなく拡張しやすい土台に良いアイデアを統合する。",
    prompt: "/t3-pstack-ja:arena オフライン同期エンジンの競合解決モジュールを2モデルで競作して最良案に統合して",
    related: ["architect", "swarm", "deep-review"],
    refs: [],
  },
  {
    name: "swarm",
    cat: "設計・レビュー",
    subtitle: "独立スライス並列検証・モデル間レースの一括オーケストレーション",
    when: "複数パッケージ・複数観点の横断監査や、同じ難問を複数モデルで並列アタックして最短解・最良解を取りたいときに使います。",
    mechanism:
      "独立した単位（スライス）へ分割して並列ワーカーを走らせ、各ワーカーに検証対象 SHA と計測方法を復唱させたうえで、PASS / ISSUES / BLOCKED の単一レポートへ統合します。",
    contractVsPrinciple:
      "規約: worktree 分離、SHA・計測条件の明示、単一集約表。原則: 並列化による競合を設計でゼロにし、親スレッドを要約だけに保つ。",
    prompt: "/t3-pstack-ja:swarm packages/ 配下の全APIクライアントでタイムアウト処理とリトライ設計を並列監査して",
    related: ["arena", "interrogate", "blast-radius"],
    refs: [],
  },
  {
    name: "interrogate",
    cat: "設計・レビュー",
    subtitle: "変更を壊しにかかる攻撃的検証（再現実証できた不具合のみ残す）",
    when: "「テストは通っているが本当に壊れないか不安」な変更を、マージ前に複数モデルで徹底的に突きたいときに使います。",
    mechanism:
      "未コミット差分（git diff --binary HEAD と新規未追跡ファイル）も含めて各レビュアーの isolation: 'worktree' 環境に再現し、境界値・競合・異常系で実装を壊しにかかります。親が実コードで再現できた指摘だけを残し、同一原因の指摘は統合します（このスキル自体は修正を行いません）。",
    contractVsPrinciple:
      "規約: git diff --binary HEAD + 未追跡ファイル反映による作業差分再現、isolation: 'worktree' 分離、再現確認ゲート。原則: 机上の推測を捨て、反証可能な不具合だけに絞る。",
    prompt: "/t3-pstack-ja:interrogate 今回の決済リトライ変更に対して境界値・二重実行で壊せる箇所を探して",
    related: ["deep-review", "blast-radius", "tdd"],
    refs: [],
  },
  {
    name: "blast-radius",
    cat: "設計・レビュー",
    subtitle: "差分外の破壊経路を追い、安全性の核心前提を5段階の証拠で実証",
    when: "共通ユーティリティ・DBスキーマ・認証・設定パーサなど、差分ファイルの外側に波及しうる変更を安全に出したいときに使います。",
    mechanism:
      "単純な grep で拾えない動的参照・型推論・ランタイム依存・シリアライズ境界まで辿り、「この変更が安全な唯一の根拠」を特定してレベル1（主張）〜レベル5（実アプリ動作）の証拠階梯で裏付けます。",
    contractVsPrinciple:
      "規約: 5段階の証拠スケールでの明示。原則: 変更行だけでなく『依存している側』から破壊経路を逆算する。",
    prompt: "/t3-pstack-ja:blast-radius SessionToken のペイロード形式変更が全サービスと既存クライアントに与える波及を調べて",
    related: ["deep-review", "interrogate", "architect"],
    refs: [],
  },
  {
    name: "deep-review",
    cat: "設計・レビュー",
    subtitle: "正確性・セキュリティ軸と構造単純化軸を2名に物理分離した深層監査",
    when: "大きめの PR や重要なブランチをマージする前に、バグ・セキュリティ漏れと設計の複雑化を同時に見抜きたいときに使います。",
    mechanism:
      "親（実装者）と異なるベンダを優先して別モデルファミリの2名へ並列委譲し、軸A（バグ・破壊的変更・セキュリティ・機能フラグ漏れ）と軸B（コード柔道による単純化・責務混在）を物理的に別ファイルで渡します。互いの軸を読まないため指摘が希釈されず、親が実コード照合して最終報告をまとめます。",
    contractVsPrinciple:
      "規約: 異ベンダ優先の2ファミリ並列委譲、2軸ファイルの物理分離、PRスレッドは独自監査後に読む。原則: 1000行超は禁止ではなく責務混在の兆候として構造から解く。",
    prompt: "/t3-pstack-ja:deep-review 現在のブランチを main との差分で深層レビューして",
    related: ["interrogate", "blast-radius", "deslop"],
    refs: [
      { label: "axis-correctness.md（軸A: 正確性・セキュリティ）", path: "skills/deep-review/references/axis-correctness.md" },
      { label: "axis-structure.md（軸B: 構造・コード柔道）", path: "skills/deep-review/references/axis-structure.md" },
      { label: "deep-reviewer.md（エージェント定義）", path: "agents/deep-reviewer.md" },
    ],
  },

  // PR運用・衛生
  {
    name: "babysit",
    cat: "PR運用・衛生",
    subtitle: "PR の CI 修正・レビューコメント対応をマージ可能状態まで自動駆動",
    when: "PR を出した後、CI 失敗の修正やレビュー指摘への対応・返信を張り付いて終わらせたいときに使います。",
    mechanism:
      "T3 環境では watch_pull_request（until: 'checks' / 'merged' 使い分け）・unwatch_pull_request と pull_request_read / pull_request_respond を最優先し、非 T3 環境や詳細判定では watch-pr スクリプト（終了コード 0,2,3,4,5,6,7,64）とページネーション対応の GraphQL reviewThreads（isResolved: false 基準）で状態変化を検知します。CI 失敗修正・レビュー対応・返信までを駆動し、マージや rebase は明示指示があるまで勝手に実行しません。",
    contractVsPrinciple:
      "規約: T3 pull_request_read/respond・watch_pull_request(until) 優先、watch-pr 終了コード表（READY/COMPLETE と STATUS の分離）、全ページ GraphQL reviewThreads、--input JSON 返信、競合時停止。原則: 人間のレビュー意図を汲みつつ勝手に危険操作へ踏み込まない。",
    prompt: "/t3-pstack-ja:babysit PR #142 の CI が緑になって全レビューコメントに返信が終わるまで面倒をみて",
    related: ["fix-ci", "fix-merge-conflicts", "make-pr-easy-to-review"],
    refs: [],
  },
  {
    name: "fix-ci",
    cat: "PR運用・衛生",
    subtitle: "CI ログから根本エラーを特定し、差分起因だけをローカル再現して最小修正",
    when: "PR の GitHub Actions や外部チェックが落ちたとき、ログを漁って素早く確実に緑へ戻したいときに使います。",
    mechanism:
      "T3 の ci_logs / ci_rerun を最優先し、必要に応じて gh pr checks / gh run view --log-failed で失敗ログを取得します。ノイズではなく最初の根本エラーを特定し、ローカルで再現→最小修正→再確認します。既存 flake と差分起因を明確に切り分けます。",
    contractVsPrinciple:
      "規約: T3 ci_logs/ci_rerun → origin pr → gh CLI の優先順。原則: 闇雲なリトライやテスト無効化をせず、再現可能な根本原因だけを直す。",
    prompt: "/t3-pstack-ja:fix-ci このブランチの落ちている CI を調べて修正して",
    related: ["babysit", "fix-merge-conflicts", "tdd"],
    refs: [],
  },
  {
    name: "fix-merge-conflicts",
    cat: "PR運用・衛生",
    subtitle: "両側の変更意図を読んで競合解消し、生成物はツールで再生成",
    when: "main 取り込みや rebase でコンフリクトが発生し、手作業の取り違えなく安全に解消したいときに使います。",
    mechanism:
      "git log --merge と merge-base からの差分で双方の意図を読み取り、単なる ours/theirs 選びではなく意味的に統合します。lockfile や自動生成ファイルは手編集せずパッケージマネージャやコード生成器で作り直し、共有ブランチへの force-push 前は必ず確認します。",
    contractVsPrinciple:
      "規約: ロックファイル・生成物の再生成、共有ブランチ force-push 前の確認。原則: 競合マーカーの機械処理ではなく両ブランチの設計意図を両立させる。",
    prompt: "/t3-pstack-ja:fix-merge-conflicts origin/main に rebase して競合を安全に解消して",
    related: ["babysit", "make-pr-easy-to-review", "fix-ci"],
    refs: [],
  },
  {
    name: "make-pr-easy-to-review",
    cat: "PR運用・衛生",
    subtitle: "内容不変（HEAD^{tree} 一致）を証明しつつコミット履歴を依存順に整理",
    when: "試行錯誤の wip コミットが溜まった PR を、レビュアーが上から順に気持ちよく読める構成へ整えたいときに使います。",
    mechanism:
      "書き換え前に PR head と HEAD の一致を確認しバックアップブランチを作成。リファクタと機能追加を依存順コミットへ再編成した後、最終ツリー（HEAD^{tree}）が元コミットと完全一致することを証明し、元 HEAD 固定の --force-with-lease で安全に push します。",
    contractVsPrinciple:
      "規約: バックアップ作成、HEAD^{tree} 不変証明、元 HEAD 固定の --force-with-lease。原則: コード挙動を1ビットも変えずにレビュアーの読解コストだけを下げる。",
    prompt: "/t3-pstack-ja:make-pr-easy-to-review この PR のコミット履歴をレビューしやすい依存順に整理して",
    related: ["deslop", "deep-review", "babysit"],
    refs: [],
  },
  {
    name: "deslop",
    cat: "PR運用・衛生",
    subtitle: "冗長コメント・過剰防御・危険な lint 抑制を除去し構造を自明にする",
    when: "AI や急ぎの実装で増えた「言い訳コメント」「ありえない null チェック」「安易な eslint-disable / as any」を掃除したいときに使います。",
    mechanism:
      "コメントやワークアラウンドを機械的に消すのではなく、「なぜそれが必要に見えたか」を辿って命名や型や制御フローを整理し、コード自体が意図を語る状態にします。テストと挙動を保ったままノイズだけを削ぎ落とします。",
    contractVsPrinciple:
      "規約: 既存の公開挙動・テストを壊さない検証、大きな差分での独立監査は judgment and prose ロールへ委譲。原則: 引き算の原理で読み手の認知負荷と将来の保守地雷を減らす。",
    prompt: "/t3-pstack-ja:deslop 今回の差分から不要なコメント・過剰な防御コード・場当たり的な型キャストを掃除して",
    related: ["deep-review", "typescript-best-practices", "unslop"],
    refs: [],
  },

  // 理解・対話
  {
    name: "how",
    cat: "理解・対話",
    subtitle: "現在のコード構造・データ変換・状態所有者のメンタルモデルを返す",
    when: "初見のモジュールや複雑な処理フローについて、「今どう動いているのか」の正確な地図を素早く掴みたいときに使います。",
    mechanism:
      "表面のファイル一覧ではなく、データの入口から出口までの変換・状態の単一所有者・境界で守られている不変条件に絞って現在形（how）を整理します。小規模な質問はスレッド内で即答し、広大な探索だけ委譲します。",
    contractVsPrinciple:
      "規約: 根拠ファイル・行番号の実コード裏付け。原則: 実装細部の羅列ではなく、読み手が頭の中で実行を再現できるメンタルモデルを渡す。",
    prompt: "/t3-pstack-ja:how 認証セッションの生成から失効・リフレッシュまでの仕組みを教えて",
    related: ["why", "teach", "blast-radius"],
    refs: [],
  },
  {
    name: "why",
    cat: "理解・対話",
    subtitle: "git・PR・Issue の一次記録から設計意図や閾値の根拠を辿る",
    when: "「なぜこの謎の 300ms スリープがあるの？」「なぜこのライブラリを選んだの？」と過去の判断理由を知りたいときに使います。",
    mechanism:
      "git blame / git log -S / PR・Issue 履歴などの一次記録を掘り、確認できた事実と推測をはっきり分けて回答します。記録が残っていない場合は正直に不明と伝え、もっともらしい作り話をしません。",
    contractVsPrinciple:
      "規約: コミット SHA・PR・Issue など一次証跡の引用と事実/推論の分離。原則: 歴史的経緯を知らずに善意のリファクタで地雷を踏む事故を防ぐ。",
    prompt: "/t3-pstack-ja:why worker の同時実行数上限が 4 に固定されている理由を履歴から調べて",
    related: ["how", "teach", "recall"],
    refs: [],
  },
  {
    name: "teach",
    cat: "理解・対話",
    subtitle: "how と why を統合し、インライン SVG/HTML 図解付きの HTML と平易な日本語で腑に落とす",
    when: "未知のサブシステムや難解なアルゴリズムを、単なる要約ではなく本質から理解したいときに使います。",
    mechanism:
      "現在の仕組み（how）と設計理由（why）を1つの説明に統合し、利用者から見た目的から内部へ1層ずつ下ります。既定で T3 の html_preview → html_render で自己完結 HTML を表示し、図はインライン SVG / HTML+CSS で段階的に組み立てます。",
    contractVsPrinciple:
      "規約: 実コード・一次記録に裏打ちされた正確な説明と、html_preview 確認後の html_render 出力。原則: 相手の現在地に合わせて認知負荷を階段状に積む教育設計。",
    prompt: "/t3-pstack-ja:teach このリポジトリのリアクティブ状態管理の仕組みを初心者にも腑に落ちる順で解説して",
    related: ["how", "why", "naruhodo", "reframe", "technical-writing"],
    refs: [],
  },
  {
    name: "naruhodo",
    cat: "理解・対話",
    subtitle: "説明・報告・調査まとめを図解主役・一次素材・ツールチップ／トグル付きの解説ページにする",
    when: "コードベースに限らない仕様説明・調査レポート・チーム向け解説を、文字の壁ではなく開いた瞬間に分かる図解主役のページとして作りたいときに明示指定して使います。",
    mechanism:
      "文章量を抑えて中身に合わせた図解（インライン SVG / HTML+CSS）を毎回ゼロから設計し、詳細な補足はツールチップやトグルへ逃がします。取得可能な環境では一次データ・実スクショ・公式ロゴを取りに行き（絵文字禁止・線画アイコン）、未確認の数字は本文に入れず補足へ明記した上で、渡す前に実際の画面を目視検品します。",
    contractVsPrinciple:
      "規約: 明示呼び出し専用（自動露出・自動ルーティングなし）、未確認数値の本文混入禁止、T3 の html_preview → html_render（または単体 HTML／アーティファクト）での出力前目視検品。原則: 文章量削減・ゼロから描く図解・一次素材の活用による視覚的理解の最大化。",
    prompt: "/t3-pstack-ja:naruhodo 新しい権限モデルと移行手順をチーム向けに開いた瞬間に分かる図解ページにして",
    related: ["teach", "technical-writing", "unslop"],
    refs: [],
  },
  {
    name: "sharpen",
    cat: "理解・対話",
    subtitle: "スコープを広げず、専門家の着眼点と反証条件を加えて依頼を研ぎ澄ます",
    when: "自分の書いた依頼文・調査プロンプトが漠然としていて、そのまま投げると浅い答えしか返ってこなさそうなときに使います。",
    mechanism:
      "要件を勝手に膨らませず、まず専門家の着眼点・加工前の一次データ・具体的な道具と手法・外部の反証可能な確認条件の4点を明示した上で、それらを織り込んだ研ぎ直しプロンプトを返します（タスク自体は実行しません）。",
    contractVsPrinciple:
      "規約: スコープ非拡張・タスク非実行・4つの問いを示してから書き直す。原則: 良い答えは良い問いと反証条件から生まれる。",
    prompt: "/t3-pstack-ja:sharpen 「このAPIが遅いから原因調べて直して」を的確な調査依頼に磨き上げて",
    related: ["reframe", "poteto-help", "figure-it-out"],
    refs: [],
  },
  {
    name: "reframe",
    cat: "理解・対話",
    subtitle: "専門用語と隣接分野の類推（実在確認リンク付き）で問題を捉え直す",
    when: "自分の語彙だけでは行き詰まった問題に、確立された学術・設計概念や別分野の解法を当てはめたいときに使います。",
    mechanism:
      "問題構造を抽象化し、対応する専門用語（10語前後、狭い問題なら少数）と隣接分野の構造的類推を提示します。参照リンクは実在確認したものだけを載せ、架空の論文や URL を混ぜません。",
    contractVsPrinciple:
      "規約: 実在確認済みリンクのみ提示。原則: 問題の表現（名前）を変えると、既存の定理や設計パターンが一気に使えるようになる。",
    prompt: "/t3-pstack-ja:reframe 分散ジョブの重複実行と部分失敗の再試行設計を別分野の概念で捉え直して",
    related: ["sharpen", "architect", "teach"],
    refs: [],
  },
  {
    name: "recall",
    cat: "理解・対話",
    subtitle: "同プロジェクトの T3 スレッドと git/PR 実状態から文脈・期間成果を復元",
    when: "「先週どこまで進めたっけ？」「今月自分がマージした成果をまとめたい」というときに使います。",
    mechanism:
      "現在の projectId に限定して過去スレッドを検索（allProjects は使わない）しつつ、すべての記憶主張を現在の git / gh 実状態と照合します。スレッド由来の主張は t3_thread_read の link をそのまま引用し、期間サマリーでは --no-merges と著者日付（%ad）で正確に集計します。",
    contractVsPrinciple:
      "規約: projectId 必須・allProjects 禁止、git/gh 実状態照合、%ad 著者日付再確認。原則: 古い会話ログを鵜呑みにせず、現在のリポジトリ事実で裏を取る。",
    prompt: "/t3-pstack-ja:recall 先週から今日までにこのプロジェクトで進めた作業と残課題をまとめて",
    related: ["ketchup", "why", "reflect"],
    refs: [],
  },
  {
    name: "ketchup",
    cat: "理解・対話",
    subtitle: "前回発言以降の進捗と判断待ちを即決できる要約（または動画）で報告",
    when: "長時間席を外した後や並列エージェントが大量に動いた後に、「今どうなっていて、自分が何を決めるべきか」を一瞬で把握したいときに使います。",
    mechanism:
      "ログを開き直さずにそのまま返信・決断できる情報だけを残し、判断待ち項目には選択肢・リスク・推奨案を添えます。PR スタックや数値比較の図解は html_preview → html_render でインライン SVG / HTML として描画し、動画依頼時は html_preview → ヘッドレス描画 → ffmpeg で字幕付き MP4 動画（4〜6文字/秒以上）も生成できます。",
    contractVsPrinciple:
      "規約: 無音・字幕帯固定・読字速度（4〜6文字毎秒）以上の完全表示・縮小目視とフレーム照合。原則: 報告の完了基準は文字数ではなく『この1通だけで意思決定できるか』。",
    prompt: "/t3-pstack-ja:ketchup 前回の指示からこれまでの進捗と判断待ち事項をすぐ返信できる形でまとめて",
    related: ["recall", "show-me-your-work", "unslop"],
    refs: [{ label: "video.md（字幕動画生成ガイド）", path: "skills/ketchup/references/video.md" }],
  },

  // 検証・型
  {
    name: "tdd",
    cat: "検証・型",
    subtitle: "壊れにくい振る舞いテストを見極め、失敗先行で修正を証明する",
    when: "バグ修正や仕様追加で、回帰を防ぎながら「本当に直ったこと」を機械的に証明したいときに使います。",
    mechanism:
      "修正前に失敗するテスト（Red）を観測してテスト自身の検出力を証明し、最小修正で通過（Green）を確認します。内部実装のモック地獄や維持費が高すぎるフィクスチャになる場合は無理に単体テストへ押し込めず、実物再現スクリプトへ切り替えます。",
    contractVsPrinciple:
      "規約: Red（失敗観測）→ Green（通過観測）の順序。原則: テストの網羅率ではなく、内部リファクタに耐える『振る舞い境界』で固定する。",
    prompt: "/t3-pstack-ja:tdd タイムゾーン跨ぎの日次集計バグを失敗テスト先行で修正して",
    related: ["verification-skill", "fix-ci", "interrogate"],
    refs: [],
  },
  {
    name: "benchmark-checklist",
    cat: "検証・型",
    subtitle: "律速・理論上限・A/B 反復など7観点で性能改善の数値を検算する",
    when: "高速化や省メモリ化を行ったあと、「本当に速くなったのか？計測バイアスではないか？」を厳密に裏付けたいときに使います。",
    mechanism:
      "アムダールの法則と帯域幅の概算、本番同等データ規模、エラー0件確認、仕事が省略されていない実出力検証、交互 A/B 実行（最低5回の中央値とレンジ）など7観点で性能主張を検証し、比較や推移は html_preview → html_render のチャートで可視化します。",
    contractVsPrinciple:
      "規約: 交互 A/B 最低5回・中央値＋レンジ・エラー0確認。原則: 速い数字を作るのではなく『偽の高速化』をすべて反証し切る。",
    prompt: "/t3-pstack-ja:benchmark-checklist 新しいパーサの3倍高速化という計測結果を7観点で検算して",
    related: ["tdd", "verification-skill", "figure-it-out"],
    refs: [],
  },
  {
    name: "experiment-checklist",
    cat: "検証・型",
    subtitle: "リーク・データ健全性・本番制約など7観点で精度・評価・集計値を検算する",
    when: "モデル改善・LLM 評価スコア・大規模データ集計の結果について、リークや行落ち、本番制約の超過がないか裏付けたいときに使います。",
    mechanism:
      "リーク・汚染、結合前後の件数と分布、同条件ベースライン、複数シードと信頼区間、重要スライスと校正、本番制約（レイテンシ・コスト・特徴量取得可否）と学習／推論パリティ、実サンプル目視の7観点で数値主張を検証し、比較や制約照合は html_preview → html_render のチャートで可視化します。速度の実測は benchmark-checklist に委ねます。",
    contractVsPrinciple:
      "規約: 結論ラベル（改善／退行／測定可能な差はない／採用不能（本番制約超過）／判断不能）と、リーク・データ健全性・本番制約の未確認時は判断不能。原則: 見かけのスコアを追うのではなく、偽の改善をすべて反証し切る。",
    prompt: "/t3-pstack-ja:experiment-checklist 新特徴量で PR-AUC が 0.02 上がった結果を、リークと p99 レイテンシ制約込みで検算して",
    related: ["benchmark-checklist", "show-me-your-work", "figure-it-out"],
    refs: [],
  },
  {
    name: "verification-skill",
    cat: "検証・型",
    subtitle: "実アプリをユーザー同様に操作するプロジェクト固有 verify-<app> を生成・保守",
    when: "Web アプリ・CLI・API サーバーを毎回ブラウザや実プロセスで確実にエンドツーエンド検証できる専用スキルをリポジトリへ育てたいときに使います。",
    mechanism:
      "Create（初期生成）と Maintain（変更追従）の単一ライフサイクルを持ち、Doctor 事前診断・隔離ポートと隔離状態・起動した PID のみ停止（pkill/killall 禁止）・証拠ファイル非削除・request_secret による秘密保護を組み込みます。Web UI は T3 の preview_*（environment-port・profileId・resize・appearance）を優先活用し、保守実行は clean / changed / blocked で終了します。",
    contractVsPrinciple:
      "規約: Doctor 先行、PID 単位停止、証拠保全、clean/changed/blocked 判定。原則: モックではなくユーザーが触る現実面で動くことを毎回同じ品質で証明する。",
    prompt: "/t3-pstack-ja:verification-skill この Web アプリ向けに主要導線を実ブラウザ検証する verify-app スキルを作って",
    related: ["formal-verification", "tdd", "poteto-mode"],
    refs: [
      { label: "feature-map-example/README.md", path: "skills/verification-skill/references/feature-map-example/README.md" },
      { label: "feature-map-example/create-note.md", path: "skills/verification-skill/references/feature-map-example/create-note.md" },
      { label: "feature-map-example/search.md", path: "skills/verification-skill/references/feature-map-example/search.md" },
    ],
  },
  {
    name: "formal-verification",
    cat: "検証・型",
    subtitle: "並行処理・不変条件向けに、変異感度確認済みの形式検証スキルを生成・同期",
    when: "状態遷移・分散ロック・キャッシュ整合性など、通常テストでは取りこぼす並行バグを TLA+ / Lean 4 で継続検証したいときに使います。",
    mechanism:
      "仕様をモデル化した後、わざとバグを注入してモデル検査が確実に失敗すること（変異感度）を証明し、対象コードの同期 SHA を記録します。反例が見つかったら実コードへリプレイし、in sync / updated / bug / blocked で終了します。",
    contractVsPrinciple:
      "規約: 変異テスト通過証明、同期 SHA 記録、実コード反例リプレイ、4状態終了。原則: 仕様と実装が乖離した『飾りの形式仕様』を許さない。",
    prompt: "/t3-pstack-ja:formal-verification 注文ステータス遷移と在庫引当の並行制御を検証する形式検証スキルを作って",
    related: ["statechart", "verification-skill", "architect"],
    refs: [],
  },
  {
    name: "statechart",
    cat: "検証・型",
    subtitle: "TLA+（TLC）や Lean 4（v4.34.1）を検査し、Mermaid 図と最短反例を出力",
    when: "TLA+ や Lean 4 で書いた状態機械・証明を走らせ、人間が一目で理解できる状態遷移図や最小反例レポートへ可視化したいときに使います。",
    mechanism:
      "TLC（500状態/100,000状態の上限管理）や Lean 4（v4.34.1 固定）をパイプラインで実行し、標準化された classDef スタイル付きの Mermaid 図・breaks/mayBreak 判定・平易なレポートファイルを生成します。",
    contractVsPrinciple:
      "規約: Lean v4.34.1 ピン、CLI 引数・--view エクスポート・状態上限・出力ファイル名・CSS 契約。原則: 形式手法の出力を専門家以外も読める視覚的証拠へ翻訳する。",
    prompt: "/t3-pstack-ja:statechart specs/OrderFlow.tla を検査して状態図と不変条件違反の有無をレポートして",
    related: ["formal-verification", "architect", "teach"],
    refs: [
      { label: "tla.md（TLA+ モード仕様・--view 規約）", path: "skills/statechart/references/tla.md" },
      { label: "lean.md（Lean 4 モード仕様・--view 規約）", path: "skills/statechart/references/lean.md" },
      { label: "render.md（Mermaid 描画・CSS 適用規約）", path: "skills/statechart/references/render.md" },
      { label: "pele-theme.css（Pele テーマ CSS）", path: "skills/statechart/references/pele-theme.css" },
      { label: "tlc-details.md（TLC 内部挙動・レポート詳細）", path: "skills/statechart/references/tlc-details.md" },
    ],
  },
  {
    name: "typescript-best-practices",
    cat: "検証・型",
    subtitle: "判別共用体・ブランド型・境界パースで不正状態を表現不能にする型設計",
    when: "TypeScript（.ts / .tsx）の設計・リファクタ・型エラー修正で、any や場当たり的キャストに逃げず堅牢な型を組みたいときに使います。",
    mechanism:
      "「コンパイラを味方につけて不正状態を表現不能にし、境界でのみ未知データをパースする」を軸に、判別共用体・exhaustive check（satisfies never）・ブランド型・zod 等による境界検証パターンを適用します。",
    contractVsPrinciple:
      "規約: strict TypeScript で実際に型検査を通すパターン群。原則: 実行時防御を散らすのではなく、型システムで違法状態をコンパイル前に消す。",
    prompt: "/t3-pstack-ja:typescript-best-practices この API レスポンス処理と状態管理を判別共用体と境界パースへ書き換えて",
    related: ["architect", "deslop", "correct"],
    refs: [{ label: "patterns.md（型パターン実装集）", path: "skills/typescript-best-practices/references/patterns.md" }],
  },

  // 文章・メタ改善
  {
    name: "unslop",
    cat: "文章・メタ改善",
    subtitle: "日本語・英語の AI スロップを情報密度と主体性の原理で削ぎ落とす",
    when: "ドキュメント・PR 説明文・設計メモ・提案書が「いかにも AI が書いた空疎な長文」になっていると感じたときに使います。",
    mechanism:
      "英語の禁止語リスト丸暗記ではなく、「前置き・水増し修飾・主語欠落・同じ内容の言い換え・装飾だけの箇条書き」を取り除く情報密度の原理で推敲します。削っても意味が減らない語を徹底して落とします。",
    contractVsPrinciple:
      "規約: 元の事実・技術仕様・数値を落とさない。原則: すべての文に『削ると読み手の判断が変わる情報』だけを宿らせる。",
    prompt: "/t3-pstack-ja:unslop この設計提案書と README を簡潔で芯のある日本語に推敲して",
    related: ["technical-writing", "deslop", "no-prose"],
    refs: [],
  },
  {
    name: "technical-writing",
    cat: "文章・メタ改善",
    subtitle: "Diátaxis 4モード分離・一文一義・条件先行で認知負荷を下げる技術文書設計",
    when: "README・API ガイド・移行手順書・ADR など、チームや未来の自分が迷わず読める技術文書を新規作成・再構成したいときに使います。",
    mechanism:
      "チュートリアル／ハウツー／リファレンス／解説の4モード（Diátaxis）が混ざるのを防ぎ、結論先行・条件先行・一文一義・具体例付きで読み手のワーキングメモリ消費を最小化します。",
    contractVsPrinciple:
      "規約: 記載するコマンド・パス・設定例の実在確認。原則: 書き手の時系列ではなく、読み手が次に取る行動と疑問の順序で構造化する。",
    prompt: "/t3-pstack-ja:technical-writing この CLI ツールの README を導入手順とリファレンスに整理して書き直して",
    related: ["unslop", "teach", "poteto-help"],
    refs: [],
  },
  {
    name: "figure-it-out",
    cat: "文章・メタ改善",
    subtitle: "定型外の大型・未知課題に完了述語と仮説検証ループを設計して遂行",
    when: "手順書のない難題・原因不明の障害・探索的な R&D タスクを、途中で迷子にならず自律完遂させたいときに使います。",
    mechanism:
      "最初に反証可能な「完了述語（何が観測できたら終わりか）」を定義し、最も不確実性の高い仮説から潰す実験ワークフローを組んで反復します。同じ前提で2回詰まったら前提自体を棄却して組み直します。",
    contractVsPrinciple:
      "規約: 反証可能な完了述語と停止条件の明文化。原則: 固定レシピに頼らず、不確実性の大きい順に情報を獲得して収束させる。",
    prompt: "/t3-pstack-ja:figure-it-out 夜間バッチが稀にメモリ枯渇する原因を特定して再現・恒久対策まで進めて",
    related: ["show-me-your-work", "sharpen", "benchmark-checklist"],
    refs: [],
  },
  {
    name: "show-me-your-work",
    cat: "文章・メタ改善",
    subtitle: "長時間作業の判断を追記専用 TSV に記録し、ログ照合と異ベンダ監査を行う",
    when: "自律ループや大規模調査で「AI が途中でごまかしや思い込みをしていないか」を後から厳密に監査したいときに使います。",
    mechanism:
      "log.sh を使って意思決定・証拠・保留事項を追記専用 TSV（スプレッドシート数式インジェクション防御付き）へ記録し、作業後に t3_thread_read（view: 'activity' 全ページ）との照合および arena cross-judge pool の異ベンダモデルによる独立監査を行います。",
    contractVsPrinciple:
      "規約: log.sh CLI（通常追記と --start 境界行）・追記専用 TSV スキーマ・数式セル防御・activity 全ページ照合・arena cross-judge pool による異ベンダ監査。原則: 事後の綺麗な作文ではなく、実行時の一次証跡で誠実さを検証する。",
    prompt: "/t3-pstack-ja:show-me-your-work 今回の大規模移行作業の意思決定ログを監査して漏れや根拠薄弱な箇所を洗い出して",
    related: ["figure-it-out", "ketchup", "deep-review"],
    refs: [],
  },
  {
    name: "correct",
    cat: "文章・メタ改善",
    subtitle: "繰り返す失敗を 構造→型→Lint→テスト→最後に散文 の順で再発不能にする",
    when: "AI や人間が同じミスを繰り返したとき、CLAUDE.md に注意書きを足す代わりに根本から再発を潰したいときに使います。",
    mechanism:
      "失敗の根本原因を分析し、①アーキテクチャ変更 → ②型システム → ③修正方法まで示す Lint → ④自動テスト → ⑤スクリプト → ⑥最後の手段として最小散文、の優先順位で強制機構へ落とし込みます。",
    contractVsPrinciple:
      "規約: 過去の失敗で実際に落ちるチェックを確認し、構造化できたら散文ルールと追跡行を撤去する。原則: 原則5『教訓の構造化』を直接実行し、注意書きの肥大化を防ぐ。",
    prompt: "/t3-pstack-ja:correct API ハンドラで認可チェックを付け忘れるミスが再発しない構造にして",
    related: ["no-prose", "reflect", "typescript-best-practices"],
    refs: [],
  },
  {
    name: "no-prose",
    cat: "文章・メタ改善",
    subtitle: "エージェント向け散文をコード・型・Lint に置換し、盲検アブレーションで削る",
    when: "CLAUDE.md や AGENTS.md、カスタムスキルが長大化して AI の判断が鈍っていると感じたときに使います。",
    mechanism:
      "散文ルールを機械強制できるものからコード・型・Lint へ移行し、残った散文も「これを抜いてもモデルが同じ判断をするか」を盲検アブレーションで検証して不要文を大胆に削ります。",
    contractVsPrinciple:
      "規約: 盲検比較・順序入替による品質維持確認。原則: 賢いモデルほど無駄な説教を減らす方が精度も速度も上がる。",
    prompt: "/t3-pstack-ja:no-prose このリポジトリの AGENTS.md を精査して、型・Lint 化できる項目と不要な散文を整理して",
    related: ["correct", "unslop", "reflect"],
    refs: [],
  },
  {
    name: "reflect",
    cat: "文章・メタ改善",
    subtitle: "セッション履歴から半年後も通用する教訓を抽出し、既存スキルへ編集提案",
    when: "大きめのタスクやトラブルシュートを終えた後、その場限りのメモではなく再利用可能な知見としてスキル群を育てたいときに使います。",
    mechanism:
      "セッション中の手戻りや発見を振り返り、一回性の出来事を除いた「半年後も有効な原理・落とし穴」だけを抽出して、新規ファイル乱造ではなく既存スキルやプレイブックへの最小編集案として提案します。",
    contractVsPrinciple:
      "規約: 既存スキルへの具体的な差分提案、無断書き込み禁止。原則: 経験を増やすのではなく、少ない言葉の解像度を上げて資産化する。",
    prompt: "/t3-pstack-ja:reflect 今回のセッションで出た手戻りから、既存スキルに反映すべき恒久的な教訓だけを提案して",
    related: ["correct", "no-prose", "automate-me"],
    refs: [],
  },
  {
    name: "automate-me",
    cat: "文章・メタ改善",
    subtitle: "会話履歴と短い対話から自分の作業流儀を抽出し、個人用 <handle>-mode を作成",
    when: "自分好みの設計観・レビュー基準・口調・ワークフローを凝縮した、自分専用のパーソナルモードスキルを作りたいときに使います。",
    mechanism:
      "過去のやり取りと数問の対話から好みの判断軸と反復パターンを抽出し、poteto-mode と同じ「規約＋原則」構成で個人用 <handle>-mode スキルを組み立てます。",
    contractVsPrinciple:
      "規約: ユーザー階層（ローカル保存）とリポジトリ共有（worktree + PR）の分離、frontmatter と Codex 用 agents/openai.yaml による暗黙発火抑止。原則: 好みの箇条書きを並べるのではなく、一貫した判断につながる原則へ圧縮する。",
    prompt: "/t3-pstack-ja:automate-me 自分の普段の開発スタイルを聞き取って専用の個人モードスキルを設計して",
    related: ["poteto-mode", "reflect", "no-prose"],
    refs: [],
  },
];

const PLAYBOOKS = [
  {
    slug: "code-and-design",
    title: "実装・リファクタ・試作・段階計画",
    path: "skills/poteto-mode/playbooks/code-and-design.md",
    summary: "設計先行の機能実装、振る舞いピン留め → 引き算 → 構造置換のリファクタリング、使い捨てプロトタイプ、依存順 PR の複数フェーズ計画。",
    when: "機能実装、構造リファクタリング、プロトタイプ検証、大型変更の段階的 PR 分割を行うときに poteto-mode が自動参照します。",
  },
  {
    slug: "migration",
    title: "パリティ移行と無停止変更",
    path: "skills/poteto-mode/playbooks/migration.md",
    summary: "変更前出力の正解凍結、スライス単位の worktree 移行と一致証明、Expand-Contract によるスキーマ／API の無停止切替。",
    when: "外から見た振る舞いを変えずに UI・データ基盤・バックエンドのスキーマや API を移行するときに自動参照されます。",
  },
  {
    slug: "bug-and-forensics",
    title: "バグ修正・調査・フォレンジック",
    path: "skills/poteto-mode/playbooks/bug-and-forensics.md",
    summary: "実物再現と仮説の二分探索、証拠で裏付けられない防御コードの禁止、ライブプロセス診断、オフライン証跡の SQLite 化解析。",
    when: "原因不明のバグ再現・修正、読み取り専用の構造／経緯調査、プロファイルやトレースのフォレンジック解析を行うときに自動参照されます。",
  },
  {
    slug: "perf-and-hillclimb",
    title: "性能改善・反復最適化（Hillclimb）",
    path: "skills/poteto-mode/playbooks/perf-and-hillclimb.md",
    summary: "ベースライン計測と律速特定、7つの最適化階層、前後プロファイル比較、凍結ハーネス上での1仮説1実験ループ。",
    when: "ボトルネックの特定と高速化・省メモリ化、または明確な数値目標に向けた反復最適化を回すときに自動参照されます。",
  },
  {
    slug: "data-and-ml",
    title: "データパイプライン・ML 実験",
    path: "skills/poteto-mode/playbooks/data-and-ml.md",
    summary: "ミニデータと実行計画先行、統計プロファイル差分による完了証拠、冪等な書き込み、本番制約を固定した ML／LLM 実験ループと学習／推論パリティ。",
    when: "Spark 等の大規模データ変換、学習データ作成、モデル・LLM の改善実験を行うときに自動参照されます。",
  },
  {
    slug: "opening-a-pr",
    title: "PR 作成（Opening a PR）",
    path: "skills/poteto-mode/playbooks/opening-a-pr.md",
    summary: "T3 PR ツール（pull_request_create / link_pull_request）と origin / gh CLI の解決、残存ワーカー停止確認、deslop と論理単位の履歴整理、リポジトリ規約・PR テンプレート優先の PR 作成。",
    when: "作業を終えて新しく PR を開くときに自動参照されます（子ワーカーの PR 作成規約の正本でもあります）。",
  },
  {
    slug: "shipping",
    title: "検証済みスタックの順次出荷（Shipping）",
    path: "skills/poteto-mode/playbooks/shipping.md",
    summary: "独立ベリファイアによる最終証明、git patch-id と実差分・依存境界確認による検証引き継ぎ、T3 pull_request_merge（expectedHeadSha）および CLI によるヘッド一致条件付きの順次マージ。",
    when: "人間からマージを指示されたグリーンな PR やスタック PR を下から順に着地させるときに自動参照されます。",
  },
  {
    slug: "autonomous-run",
    title: "自律ループ・Autopilot",
    path: "skills/poteto-mode/playbooks/autonomous-run.md",
    summary: "反証可能な完了述語による無人ループ（interval / webhook）、Autopilot-full / Autopilot-stack の並列オーナー運用、独立検証と1時間ごとの生存監査。",
    when: "完了条件まで単一課題を無人駆動するとき、または複数 PR のタスクキューを並列自律運用するときに自動参照されます。",
  },
  {
    slug: "session-handoff",
    title: "セッション引き継ぎ・一時停止",
    path: "skills/poteto-mode/playbooks/session-handoff.md",
    summary: "既存ブランチ・スレッドからの意思決定復元と実物再確認、別マシンへのハンドオフ、wip: コミットと再開メモによる安全な一時停止、完了時のスレッド整理。",
    when: "既存スレッドやブランチを引き継ぐとき、作業を安全に一時停止するとき、完了後にスレッドを閉じるときに自動参照されます。",
  },
  {
    slug: "worktree-cleanup",
    title: "Worktree 安全整理",
    path: "skills/poteto-mode/playbooks/worktree-cleanup.md",
    summary: "worktree-audit.sh による ignored / reflog 監査、T3 アクティブスレッドとの照合、保護バケット厳守、--force を使わない安全な削除。",
    when: "溜まった git worktree を未保存作業や設定ファイルを消さずに棚卸し・削除するときに自動参照されます。",
  },
  {
    slug: "eval-and-skills",
    title: "スキル設計・盲検アブレーション",
    path: "skills/poteto-mode/playbooks/eval-and-skills.md",
    summary: "判断を変える文だけを残す執筆指針と、対照群・過剰反応課題・事前試走・誤差判定を含む二重盲検比較。",
    when: "スキルやプロンプトを新規設計・圧縮し、改悪していないことを盲検評価で確かめるときに自動参照されます。",
  },
];

// Verify 1:1 coverage with actual skills/ directories and playbooks/
const guideSkillNames = SKILL_GUIDES.map((s) => s.name).sort();
if (JSON.stringify(ACTUAL_SKILL_DIRS) !== JSON.stringify(guideSkillNames)) {
  const missing = ACTUAL_SKILL_DIRS.filter((n) => !guideSkillNames.includes(n));
  const extra = guideSkillNames.filter((n) => !ACTUAL_SKILL_DIRS.includes(n));
  throw new Error(`Skill list mismatch! missing=${missing.join(",")} extra=${extra.join(",")}`);
}

const definedPlaybookPaths = PLAYBOOKS.map((p) => p.path).sort();
if (JSON.stringify(ACTUAL_PLAYBOOK_PATHS) !== JSON.stringify(definedPlaybookPaths)) {
  const missing = ACTUAL_PLAYBOOK_PATHS.filter((p) => !definedPlaybookPaths.includes(p));
  const extra = definedPlaybookPaths.filter((p) => !ACTUAL_PLAYBOOK_PATHS.includes(p));
  throw new Error(`Playbook list mismatch! missing=${missing.join(",")} extra=${extra.join(",")}`);
}

const potetoModeRaw = readUtf8("skills/poteto-mode/SKILL.md");
const playbooksData = PLAYBOOKS.map((pb) => {
  const raw = readUtf8(pb.path);
  return {
    ...pb,
    lines: raw.split(/\r?\n/).length,
    tokens: estimateTokens(raw),
    raw,
  };
});

const skillsData = SKILL_GUIDES.map((guide) => {
  const relPath = `skills/${guide.name}/SKILL.md`;
  const raw = readUtf8(relPath);
  const { meta } = parseFrontmatter(raw);
  const auto = meta["disable-model-invocation"] !== "true";
  const routedSources = [];
  if (!auto) {
    if (potetoModeRaw.includes(`../${guide.name}/`)) {
      routedSources.push("poteto-mode");
    }
    for (const pb of playbooksData) {
      if (pb.raw.includes(`../${guide.name}/`) || pb.raw.includes(`\`${guide.name}\``) || pb.raw.includes(`/${guide.name}`)) {
        routedSources.push(`playbooks/${pb.slug}.md`);
      }
    }
  }
  const invocationMode = auto ? "always" : routedSources.length > 0 ? "routed" : "manual";
  let invocationNote;
  if (invocationMode === "always") {
    invocationNote =
      guide.name === "poteto-mode"
        ? "常時自動露出。セッション開始フックとハーネスの常時露出により、複数ファイル変更・境界設計・移行・バグ／性能調査・データ／ML実験・検証設計に加え、PR の作成／対応／マージ出荷・自律運用・worktree 整理・作業の一時停止／終了／引き継ぎ・振り返りなどでコマンド不要で自動起動し、下位スキルを自動ルーティングします（該当しない単一ファイルの局所修正や単純質問は儀式を省いて直接対応）。"
        : "常時自動露出。モデル設定や推論予算の調整を依頼したときにコマンド不要で自動認識され、`/t3-pstack-ja:setup-pstack` での明示起動もできます。";
  } else if (invocationMode === "routed") {
    invocationNote = `poteto-mode 自動選択（経由: ${routedSources.join(" / ")}）。平常時はシステムプロンプトへ自動露出せず、poteto-mode 有効時にエージェントが状況を判断して自動で読み込みます。確実に単発実行したい場合は /t3-pstack-ja:${guide.name} で明示呼び出しも可能です。`;
  } else {
    invocationNote = `明示呼び出し専用（元祖 t3-pstack と同じ設計）。通常の開発タスク中に意図せず発火してノイズにならないよう、poteto-mode からは自動起動しません。使いたいときに /t3-pstack-ja:${guide.name} を指定して呼び出します。`;
  }
  const refs = (guide.refs || []).map((r) => {
    const rRaw = readUtf8(r.path);
    return {
      label: r.label,
      path: r.path,
      raw: rRaw,
      lines: rRaw.split(/\r?\n/).length,
      tokens: estimateTokens(rRaw),
    };
  });
  return {
    name: guide.name,
    cat: guide.cat,
    auto,
    invocationMode,
    routedSources,
    invocationNote,
    subtitle: guide.subtitle,
    when: guide.when,
    mechanism: guide.mechanism,
    contractVsPrinciple: guide.contractVsPrinciple,
    prompt: guide.prompt,
    related: guide.related,
    filePath: relPath,
    lines: raw.split(/\r?\n/).length,
    tokens: estimateTokens(raw),
    raw,
    refs,
  };
});

const EXPECTED_MANUAL_SKILLS = [
  "automate-me",
  "formal-verification",
  "naruhodo",
  "no-prose",
  "poteto-help",
  "reflect",
  "reframe",
  "sharpen",
  "statechart",
  "teach",
];
const actualManualSkills = skillsData
  .filter((s) => s.invocationMode === "manual")
  .map((s) => s.name)
  .sort();
if (JSON.stringify(actualManualSkills) !== JSON.stringify(EXPECTED_MANUAL_SKILLS)) {
  throw new Error(
    `3-tier invocation drift: expected manual skills ${JSON.stringify(EXPECTED_MANUAL_SKILLS)}, got ${JSON.stringify(actualManualSkills)}`,
  );
}

const philosophyRaw = readUtf8("docs/philosophy.md");
const runtimeDocs = [
  { label: "agents/deep-reviewer.md", role: "深層監査レビュアー定義", path: "agents/deep-reviewer.md", raw: readUtf8("agents/deep-reviewer.md") },
  { label: "hooks/session-start-context.md", role: "セッション開始時の軽量常駐コンテキスト", path: "hooks/session-start-context.md", raw: readUtf8("hooks/session-start-context.md") },
];

const SITE_VERSION = JSON.parse(readUtf8("package.json")).version;
if (typeof SITE_VERSION !== "string" || !/^\d+\.\d+\.\d+$/.test(SITE_VERSION)) {
  throw new Error(`package.json version must be strict SemVer X.Y.Z, got ${JSON.stringify(SITE_VERSION)}`);
}

const SITE_DATA = {
  version: SITE_VERSION,
  categories: CATEGORIES,
  skills: skillsData,
  playbooks: playbooksData,
  philosophy: {
    path: "docs/philosophy.md",
    lines: philosophyRaw.split(/\r?\n/).length,
    tokens: estimateTokens(philosophyRaw),
    raw: philosophyRaw,
  },
  runtimeDocs: runtimeDocs.map((d) => ({
    ...d,
    lines: d.raw.split(/\r?\n/).length,
    tokens: estimateTokens(d.raw),
  })),
};

// Escape "<" as "\u003c" so inline JSON can never contain raw <script>, </script>, or <!--
const serializedData = JSON.stringify(SITE_DATA).replace(/</g, "\\u003c");

const template = readUtf8("scripts/docs-template.html");
if (!template.includes("<!--__SITE_DATA__-->")) {
  throw new Error("Missing <!--__SITE_DATA__--> placeholder in scripts/docs-template.html");
}
if (!template.includes("<!--__SITE_VERSION__-->")) {
  throw new Error("Missing <!--__SITE_VERSION__--> placeholder in scripts/docs-template.html");
}
const html = template
  .replace("<!--__SITE_DATA__-->", () => serializedData)
  .replaceAll("<!--__SITE_VERSION__-->", SITE_VERSION);

// Self-verify emitted client JS syntax and JSON integrity
const dataMatch = html.match(/<script id="site-data" type="application\/json">([\s\S]*?)<\/script>/);
if (!dataMatch) throw new Error("Built HTML missing site-data script");
JSON.parse(dataMatch[1]);
const mainScriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
if (!mainScriptMatch) throw new Error("Built HTML missing main script");
new Function(mainScriptMatch[1]);

const outPath = path.join(ROOT, "docs/index.html");
fs.writeFileSync(outPath, html, "utf8");
const kb = (Buffer.byteLength(html, "utf8") / 1024).toFixed(1);
console.log(`Built ${path.relative(ROOT, outPath)} (${kb} KB, ${skillsData.length} skills, ${playbooksData.length} playbooks, JS syntax OK)`);
