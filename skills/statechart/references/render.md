# 図を描画する

リポジトリ外に `pele@1.9.0` を1度だけ導入し（例: `npm install --prefix <リポジトリ外> --save-exact pele@1.9.0`）、見せる `.mmd` をそれぞれ Pele（[Pele API](https://pele.run/api)）で描画して同ベース名の `.svg` を隣に書き、オペレーターへ渡す。500状態の図でも切れないよう `render` には `{ limit: 1_000_000, outputLimit: 8_000_000, maxEdges: 10_000 }` を渡し、`PeleError` 時は Mermaid テキストとエラーを見せる。

## 色とテーマ CSS（同梱アセットをそのまま差し込む）

Pele は Mermaid の `theme` / `themeVariables` を無視し、`classDef` の色をインライン `style` 属性として出力する。[Pele theming reference](https://pele.run/theming) の `--pele-*` 変数と印・ライト／ダーク対応の完全なスタイル定義は同梱の [`pele-theme.css`](pele-theme.css) に置いてある。

手書きや転記をせず、[`pele-theme.css`](pele-theme.css) を読み込んで `<style>...</style>` ブロックとしてルート `<svg>` 要素の先頭へ挿入する（TLA+ は `rect`、Lean 4 の `flowchart TD` は `rect` / `polygon` / `circle` を対象にしている）。

```js
import { readFileSync, writeFileSync } from "node:fs";

const css = readFileSync("<skill dir>/references/pele-theme.css", "utf8");
const styledSvg = rawSvg.replace(/(<svg\b[^>]*>)/, `$1<style>${css}</style>`);
writeFileSync(outSvgPath, styledSvg, "utf8");
```
