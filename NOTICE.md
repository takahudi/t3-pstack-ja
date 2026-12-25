# NOTICE

`t3-pstack-ja` は MIT ライセンスで公開された以下の上流プロジェクト群を基に、「規約・安全境界と判断原則の分離」という2層構成で日本語へ再設計・再編したプラグインです。

| 対象コンポーネント | 上流リポジトリ | 著作権表示 | ライセンス |
| --- | --- | --- | --- |
| 原典 pstack スキル体系・原則・スクリプト (`statechart`, `watch-pr`, `log.sh`) | [cursor/plugins/pstack](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/pstack) | (c) 2026 Lauren Tan | [MIT](LICENSE) |
| PR・コード整理ユーティリティ (`deslop`, `make-pr-easy-to-review`, `fix-ci`, `fix-merge-conflicts`, `recall` 統合元 `what-did-i-get-done`, `babysit` 統合元 `get-pr-comments`) | [cursor/plugins/cursor-team-kit](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/cursor-team-kit) | (c) 2026 Cursor | [MIT](LICENSE-cursor-team-kit) |
| 深層レビュー (`deep-review` 統合元 `thermos`, `thermo-nuclear-review`, `thermo-nuclear-code-quality-review`) | [cursor/plugins/thermos](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/thermos) | (c) 2026 Cursor | [MIT](LICENSE-thermos) |
| セッション開始フック・`read-sheet.sh`・worktree 監査保護・プラグインアイコン | [michael-denyer/pstack-claude](https://github.com/michael-denyer/pstack-claude) | (c) 2026 Michael Denyer | [MIT](LICENSE) |
| Worktree 安全削除ステップ | [sergchil/jutsu](https://github.com/sergchil/jutsu/commit/da9442422c72cc99442c1ce3500d2f2485234a31) | (c) 2026 Sergey Chilingaryan | [MIT](LICENSE) |
| T3 Code オーケストレーション適応 (`t3-pstack`, `t3-sheet.mjs`) | [chhoumann/t3-pstack](https://github.com/chhoumann/t3-pstack/tree/5055ebb2ee86696634477f81e5d1204ed6996f4d) | (c) 2026 Christian Bager Bach Houmann | [MIT](LICENSE) |
| 図解主役の解説ページ生成スキル (`naruhodo`) | [nobunosuke/naruhodo](https://github.com/nobunosuke/naruhodo/tree/370cbfb05994e893ee51424aff4bf45e6c42744f) | (c) 2026 nobunosuke | [MIT](LICENSE) |

## 上流追従・採否記録

- 基準コミット（`chhoumann/t3-pstack`）: [`5055ebb`](https://github.com/chhoumann/t3-pstack/tree/5055ebb2ee86696634477f81e5d1204ed6996f4d)（v3.1.2 相当、2026-12-19 時点確認）
- `control-ui`（上流 v3.1.0 追加、Web / Electron ローカルブラウザ・CDP ハーネス）: **未収録（見送り）**。T3 Code 標準の共有ブラウザ案内（`preview_*`）および [`verification-skill`](skills/verification-skill/SKILL.md) で主要用途を補えるため、独立スキルとしては収録していない。

日本語による規約・原則分離の再設計、スキル統合、インストーラおよび検証ツール群は (c) 2026 TAKAFUJI Masaya により同一の [MIT ライセンス](LICENSE) で提供されます。
