# TypeScript パターン集

[`SKILL.md`](../SKILL.md) の各規則のコード例。どの例も「不正な状態を型で書けなくする」「証明は境界で1回だけ行う」という同じ原理から出ている。例は `strict: true` を前提にし、スキーマの例は zod を使う。リポジトリが別のスキーマライブラリを使っているなら、その推論ヘルパーに読み替える。

## 判別共用体

boolean と省略可能プロパティの寄せ集めは、矛盾した組み合わせを表現できてしまう。判別子で状態を列挙すると、存在しうる状態だけが書ける。

```ts
type GitDiff = { files: string[] };

// 悪い例: 「読み込み中かつエラーあり」「完了したのに diff がない」が書ける
type DiffStateBag = { loading: boolean; diff?: GitDiff; error?: string };

// 良い例: 正当な3状態だけが存在する
type DiffState =
  | { kind: "loading" }
  | { kind: "ready"; diff: GitDiff }
  | { kind: "error"; error: string };

function describe(state: DiffState): string {
  switch (state.kind) {
    case "loading":
      return "読み込み中";
    case "ready":
      return `${state.diff.files.length} ファイル`; // ここでは diff が必ずある
    case "error":
      return `失敗: ${state.error}`;
  }
}
```

判別子の名前（`kind`、`type`、`tag`）はリポジトリで1つに揃える。

## ブランド型

同じ `string` でも、ユーザー ID と注文 ID は取り違えてはいけない。ブランドを付けると、コンパイラが取り違えを拒否する。ブランドは検証からだけ得る。

```ts
type UserId = string & { readonly __brand: "UserId" };
type OrderId = string & { readonly __brand: "OrderId" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUserId(input: string): input is UserId {
  return UUID.test(input);
}

function parseUserId(input: string): UserId {
  if (!isUserId(input)) throw new Error(`不正なユーザー ID: ${input}`);
  return input; // 検証済みなのでキャスト不要
}

function loadOrders(userId: UserId): OrderId[] {
  return []; // 内側では検証済みとして信頼する
}

const userId = parseUserId("6f1c2a9e-3b4d-4e5f-8a7b-9c0d1e2f3a4b");
loadOrders(userId);
// loadOrders("6f1c2a9e-..."); // コンパイルエラー: string は UserId ではない
```

リポジトリ内でブランド型の表現（例: `readonly __brand: "X"` や `unique symbol`）を1つに揃え、混在させない。

## 構成的な型

合法な部品だけで型を組み立てると、不正な値はそもそも構築できない。

```ts
type NonEmpty<T> = [T, ...T[]];

// 悪い例: 呼び出し側全員が長さチェックを繰り返す必要がある
function pickWinnerLoose(entries: string[]): string {
  if (entries.length === 0) throw new Error("候補がない");
  return entries[Math.floor(Math.random() * entries.length)];
}

// 良い例: 空の値はこの型に存在しない
function pickWinner(entries: NonEmpty<string>): string {
  return entries[Math.floor(Math.random() * entries.length)];
}

// T[] が来る場所では、1回だけガードで絞る。以後その事実は型が運ぶ
const isNonEmpty = <T>(arr: T[]): arr is NonEmpty<T> => arr.length > 0;

const names: string[] = ["a", "b"];
if (isNonEmpty(names)) pickWinner(names);

// 偶数長はペアの配列として表す
type Pairs<T> = [T, T][];
const flat: string[] = ([["k1", "v1"], ["k2", "v2"]] satisfies Pairs<string>).flat();

// 時間範囲: 「start <= end」をコメントで約束するのではなく、負の範囲を書けなくする
type TimeRangeLoose = { start: Date; end: Date }; // start <= end（コメントが不変条件を抱えている）
type TimeRange = { start: Date; durationMs: number };
const rangeEnd = (r: TimeRange): Date => new Date(r.start.getTime() + r.durationMs);
```

`durationMs` は素の `number` のままでよい。生の数値が長さとして渡される危険が実際にある場合にだけ、反射的にではなくブランドを付ける。不正な状態を構築できない表現を選び、必要な読み方（`pairs.flat()`、`rangeEnd()`）はその上に用意する。

## 最も単純な全域的シグネチャ

すべてを強める必要はない。すべての操作が全域的なら `T[]` のままでよい。

```ts
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0); // [] は 0 で正しい
```

強めるのは、緩い型が使用箇所で嘘を強いるときである。目印は `!`、`arr[0] as T`、「起きるはずがない」throw である。

```ts
type NonEmpty<T> = [T, ...T[]];
type Session = { id: string; startedAt: Date };

// 悪い例: 部分関数であることを ! でコンパイラから隠している
function newestSessionLie(sessions: Session[]): Session {
  return sessions.at(0)!;
}

// 良い例 1: 入力を強める。アサーションが消える
function newestSession(sessions: NonEmpty<Session>): Session {
  return sessions[0];
}

// 良い例 2: 戻り値を弱める。これも全域的なシグネチャである
function newestSessionOrNone(sessions: Session[]): Session | undefined {
  return sessions[0];
}
```

オーバーロードを重ねたり条件型を凝ったりして「どの入力ならどの出力」を表現したくなったら、まず単純な全域的シグネチャ（入力を強めるか戻り値を弱める）で足りないかを確かめる。

## `any` ではなく `unknown`

外部データは常に `unknown` として受け取り、使う前に絞り込む。

```ts
// 悪い例: input.foo.bar が存在しなくてもコンパイルが通る
function handleAny(input: any) {
  return input.foo.bar;
}

// 良い例: コンパイラが各アクセスを検証する
function handle(input: unknown): unknown {
  if (typeof input === "object" && input !== null && "foo" in input) {
    return input.foo; // input は { foo: unknown } に絞られている
  }
  return undefined;
}
```

外部の出所には、RPC のペイロード、`JSON.parse`、`postMessage`、IPC、ファイルの内容、環境変数、DB の結果が含まれる。

## 手書きガードの前にスキーマ

外部データについてプロパティごとの型ガードを手書きする前に、リポジトリのランタイムスキーマライブラリと既存のスキーマを探す。1つのスキーマに検証を任せ、TypeScript の型はそこから導出する。

```ts
import { z } from "zod";

const UserSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(["admin", "member"]),
});

type User = z.infer<typeof UserSchema>;

function parseUser(input: unknown): User {
  return UserSchema.parse(input); // 失敗すると例外
}

// 失敗が想定内の分岐なら safeParse
function tryParseUser(input: unknown): User | undefined {
  const result = UserSchema.safeParse(input);
  return result.success ? result.data : undefined;
}
```

型が先にある場合は、バリデータにその型を注釈する。バリデータが型より少ししか証明しないと、コンパイラが代入を拒否する。下の `name` を消すとコンパイルが失敗する。

```ts
import { z } from "zod";

type User = { id: string; name: string };

const userSchema: z.ZodType<User> = z.object({ id: z.string(), name: z.string() });
```

## `as` キャストをしない

```ts
import { z } from "zod";

type User = { id: string; name: string };
declare const data: unknown;

// 悪い例: 何も確かめずに信じている
const user1 = data as User;

// 悪い例: 名前は「安全」と言うが、name を確かめていない嘘のガード
function isUserLie(value: unknown): value is User {
  return typeof value === "object" && value !== null && "id" in value;
}

// 良い例: スキーマが証明する
const userSchema: z.ZodType<User> = z.object({ id: z.string(), name: z.string() });
const user2: User = userSchema.parse(data);
```

既存コードから `as` を取り除くときは、なぜ TypeScript が推論できないのかを特定する。

- 判別子がない → 判別子を足し、判別共用体にする。
- 元の型が広すぎる（`Record<string, unknown>` など）→ 絞る。
- 型のない境界 → その形を持つスキーマでパースする。スキーマがない場所にだけ新しく足す。
- 本当に表現できない → ブランド型か `satisfies` を使う。

## 絞り込みの優先順位

上ほどコンパイラが自動で証明し、下ほど人間の主張に頼る。

1. 判別子での `switch` / `if`
2. `in` 演算子
3. `typeof` / `instanceof`
4. ユーザー定義の型ガード
5. 検証後の `as`

```ts
type Shape =
  | { kind: "circle"; radius: number }
  | { kind: "rect"; width: number; height: number };

function areaByIn(s: Shape): number {
  if ("radius" in s) return Math.PI * s.radius ** 2; // circle に絞られる
  return s.width * s.height; // rect に絞られる
}

// 型ガードは主張を本当に検証する。判別子で絞れるならそちらを優先する
function isCircle(s: Shape): s is Extract<Shape, { kind: "circle" }> {
  return s.kind === "circle";
}
```

## 網羅性検査

`default` 節で判別対象を `never` に代入すると、バリアントを足したときに処理し忘れた箇所すべてでコンパイルが失敗する。

```ts
type Shape =
  | { kind: "circle"; radius: number }
  | { kind: "rect"; width: number; height: number };

function assertNever(value: never): never {
  throw new Error(`想定外のバリアント: ${JSON.stringify(value)}`);
}

// 値を返す switch
function area(s: Shape): number {
  switch (s.kind) {
    case "circle":
      return Math.PI * s.radius ** 2;
    case "rect":
      return s.width * s.height;
    default:
      return assertNever(s);
  }
}

// 値を返さない switch（関数を足したくない場合のインライン形）
function log(s: Shape): void {
  switch (s.kind) {
    case "circle":
      console.info("circle", s.radius);
      break;
    case "rect":
      console.info("rect", s.width, s.height);
      break;
    default: {
      const _exhaustive: never = s;
      void _exhaustive;
    }
  }
}
```

`Shape` に `{ kind: "triangle"; ... }` を足すと、`assertNever(s)` と `const _exhaustive: never = s` の両方がコンパイルエラーになり、対応漏れを教えてくれる。

## `as` ではなく `satisfies`

`satisfies` は型に合うことを検証しつつ、リテラル型を広げない。

```ts
type Config = { theme: "dark" | "light"; cols: number };

// 悪い例: 余分なプロパティや誤りを見逃し、リテラル型も失う
const configAs = { theme: "dark", cols: 3 } as Config;

// 良い例: 検証し、かつリテラル型を保つ
const config = { theme: "dark", cols: 3 } satisfies Config;
const theme: "dark" = config.theme; // string ではなく "dark"
```

## 境界での検証

データが入ってくる場所で1回だけ検証し、内側では型を信頼する。

- **ワイヤ形式**（proto、JSON-RPC）: 前方互換の変更で古いクライアントが壊れないよう、未知のフィールドを無視してパースする（protobuf なら `ignoreUnknownFields`）。
- **永続化した JSON**: バージョン付きのデータにし、パースを try/catch で囲む。
- 深い呼び出しの中で**再検証しない**。

```ts
import { z } from "zod";

const SettingsV2 = z.object({ version: z.literal(2), fontSize: z.number().int().positive() });
type Settings = z.infer<typeof SettingsV2>;

const DEFAULT_SETTINGS: Settings = { version: 2, fontSize: 14 };

function loadSettings(raw: string): Settings {
  try {
    return SettingsV2.parse(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS; // 壊れた・古い保存データは既定値に落とす
  }
}

// 内側は Settings を信頼し、再検証しない
const lineHeight = (s: Settings): number => s.fontSize * 1.5;
```

## スキーマから導出した型

`.proto`、OpenAPI、GraphQL スキーマ、DB マイグレーションが既に形を定義しているなら、重複したインターフェースを書かずに生成された型から導出する。

```ts
// <generated module> はプロジェクトのコード生成の出力に読み替える
import type { ChecksMessage } from "<generated module>";

// 悪い例: スキーマが変わるとずれる複製
type CheckSummary = {
  totalCount: number;
  checks: { name: string; status: string }[];
};

// 良い例: 生成された型から必要な部分だけを導出する
function renderChecks(s: Pick<ChecksMessage, "totalCount" | "checks">): void {
  /* ... */
}
```

新しいインターフェースを書く前に、`Pick`、`Omit`、`Parameters`、`ReturnType`、`Awaited`、`typeof` を試す。

## 名前付きオブジェクト引数

同じ型の引数が並ぶと、順序を取り違えてもコンパイルが通る。オブジェクトで受け取ると、呼び出し側が自己記述的になり順序に依存しなくなる。

```ts
type Selection = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };

// 悪い例: 4つの number のどれを入れ替えてもコンパイルが通る
declare function openFileAt(uri: string, startLine: number, startCol: number, endLine: number, endCol: number): void;
openFileAt("file:///a.ts", 10, 1, 10, 1);

// 良い例: 名前で渡すので取り違えようがない
declare function openFile(args: { uri: string; selection: Selection }): void;
openFile({
  uri: "file:///a.ts",
  selection: { startLineNumber: 10, startColumn: 1, endLineNumber: 10, endColumn: 1 },
});
```

毎フレームの描画、トークナイザ、パーサなど、割り当てコストが効くタイトなループでは使わない。
