# CLAUDE.md

このリポジトリの運用ルールの正本は `AGENTS.md` と `CONTRIBUTING.md` です。
Claude Code もそれに従います。

@AGENTS.md
@CONTRIBUTING.md

## Claude 固有の補足

- コミットメッセージは `.gitmessage` の規約に従う（`<スコープ>: <日本語要約>`、句点なし）。
- `knowledge/` か `apps/`・`packages/`・`data/` を変更したら、リポジトリ直下で `pnpm run check` と `pnpm run build` を実行してから結果を報告する。
- `draft/` は依頼がある場合だけ読み、無依頼の定期確認・列挙をしない。`draft/` と `tools/network-recorder/captures/` の生データは明示依頼なしに読み取り・引用・コミット・公開しない。共有時も必要部分に絞って匿名化し、現行方針は `docs/development/data-policy.md` に従う。
- dot指揮の並行作業だけworktree分離必須。基本単独作業は既存チェックアウトでよい。権限は最新の依頼・委譲・実行環境の有効な承認に従い、許可済みの再承認を求めない。
- 引き継ぎ生成器はdraftを列挙するため、確認依頼がない場合は実行せずテンプレートを手動で使う。
- 編集の前後で `git status` を確認し、無関係な変更を巻き込まない。
