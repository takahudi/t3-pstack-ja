# TypeScript パターン集

[`SKILL.md`](../SKILL.md) の原理（「不正な状態を型で表現不能にする」「証明は境界で1回だけ行う」）をコードに落とす際の非自明な実装パターン。`strict: true` を前提とし、スキーマ例はプロジェクト既存のライブラリ（ここでは zod）に読み替える。

## 1. 判別共用体と `never` 網羅性検査

boolean や省略可能フィールドの寄せ集め（`{ loading: boolean; diff?: GitDiff; error?: string }`）は「読み込み中かつエラーあり」等の不正状態を許す。リテラル判別子（リポジトリ内で `kind` / `type` / `tag` の1つに統一）で列挙し、`default` 節で `never` に受けてバリアント追加時の処理漏れをコンパイルエラーにする。

```ts
type DiffState =
  | { kind: "loading" }
  | { kind: "ready"; files: string[] }
  | { kind: "error"; message: string };

function assertNever(value: never): never {
  throw new Error(`想定外のバリアント: ${JSON.stringify(value)}`);
}

function describe(state: DiffState): string {
  switch (state.kind) {
    case "loading":
      return "読み込み中";
    case "ready":
      return `${state.files.length} ファイル`;
    case "error":
      return `失敗: ${state.message}`;
    default:
      return assertNever(state); // void 関数なら `const _exhaustive: never = state;` でもよい
  }
}
```

## 2. 検証由来のブランド型

同じプリミティブ表現を持つ異なる概念の ID 取り違えを防ぐ。ブランドは `as` キャストではなく、検証を行う型ガードまたはパーサからだけ発行する（ブランド表現はリポジトリ内で1種類に揃える）。

```ts
type UserId = string & { readonly __brand: "UserId" };
type OrderId = string & { readonly __brand: "OrderId" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUserId = (input: string): input is UserId => UUID.test(input);

export function parseUserId(input: string): UserId {
  if (!isUserId(input)) throw new Error(`不正な UserId: ${input}`);
  return input; // 絞り込み済みのため `as` 不要
}

declare function loadOrders(userId: UserId): OrderId[];
```

## 3. 構成的な型と全域的シグネチャ

すべての入力に正しい値を返せる全域関数（例: `sum(xs: number[])`）は単純な型のままにする。`!` や「起きるはずがない」`throw` が現れたら部分関数のサインなので、合法な値しか構築できない型に入力を強めるか、戻り値を弱めて全域化する。

```ts
type NonEmpty<T> = [T, ...T[]];
const isNonEmpty = <T>(arr: T[]): arr is NonEmpty<T> => arr.length > 0;

// 入力を強める（または `Session | undefined` を返して戻り値を弱める）ことで `!` を消す
function newestSession<T>(sessions: NonEmpty<T>): T {
  return sessions[0];
}

// 「start <= end」をコメントで約束する代わりに、負の長さを構築しにくい表現を選ぶ
type TimeRange = { start: Date; durationMs: number };
const rangeEnd = (r: TimeRange): Date => new Date(r.start.getTime() + r.durationMs);
```

## 4. 境界でのスキーマパースと型先行の網羅証明

外部入力（RPC・`JSON.parse`・ファイル・環境変数・DB）はすべて `unknown` で受け、境界の1箇所でドメイン型へ変換し、内部では再検証しない。

```ts
import { z } from "zod";

// 新規定義はスキーマを単一情報源にして型を導出する
const UserSchema = z.object({ id: z.string().uuid(), role: z.enum(["admin", "member"]) });
type User = z.infer<typeof UserSchema>;

// 既にドメイン型がある場合は `z.ZodType<T>` を注釈し、フィールド検証漏れをコンパイルエラーにする
type Account = { id: string; name: string };
const AccountSchema: z.ZodType<Account> = z.object({ id: z.string(), name: z.string() });

// 永続化 JSON はバージョンを付け、破損・旧形式データを境界で既定値または移行処理へ落とす
const SettingsV2 = z.object({ version: z.literal(2), fontSize: z.number().int().positive() });
type Settings = z.infer<typeof SettingsV2>;
const DEFAULT_SETTINGS = { version: 2, fontSize: 14 } satisfies Settings;

export function loadSettings(raw: string): Settings {
  try {
    return SettingsV2.parse(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}
```

- **ワイヤ形式の前方互換**: RPC やイベントは古いクライアントが壊れないよう未知フィールドを無視してパースする。
- **生成型からの導出**: `.proto`・OpenAPI・GraphQL・DB スキーマの生成型が既にある箇所では、重複インターフェースを手書きせず `Pick` / `Omit` / `ReturnType` / `Awaited` で導出する。
- **同型引数の並び**: 同じ型の位置引数が複数並ぶ API（`(uri, startLine, startCol, endLine, endCol)` 等）は、ホットパスを除き名前付きオブジェクト引数にして取り違えをコンパイル時に防ぐ。
