# TypeScript 境界パターン集

[`SKILL.md`](../SKILL.md) の原則を境界コードへ落とす際の非自明なパターン（`strict: true` 前提、スキーマはプロジェクト既存のライブラリに読み替える）。

## 1. 検証由来のブランド型（`as` を使わない発行）

ブランド表現はリポジトリ内で1種類に揃え、検証を行う型ガードまたはパーサからのみ発行する。

```ts
type UserId = string & { readonly __brand: "UserId" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUserId = (input: string): input is UserId => UUID.test(input);

export function parseUserId(input: string): UserId {
  if (!isUserId(input)) throw new Error(`不正な UserId: ${input}`);
  return input;
}
```

## 2. 既存型への網羅バインドと永続化データの境界保護

- 既にドメイン型 `T` がある箇所でスキーマを書くときは `z.ZodType<T>` を注釈し、フィールド追加時の検証漏れをコンパイルエラーにする。
- ワイヤ形式は前方互換のため未知フィールドを無視してパースし、永続化 JSON はバージョンを付けて破損・旧形式を境界で既定値または移行処理へ落とす。

```ts
import { z } from "zod";

type Account = { id: string; name: string };
export const AccountSchema: z.ZodType<Account> = z.object({ id: z.string(), name: z.string() });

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
