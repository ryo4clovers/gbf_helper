# GBF Helper の開発構成

Windows 版 Node.js 26.15.1 と pnpm 12.30.1 を使い、リポジトリ直下で操作します。依存関係は利用する各ワークスペースの `package.json` に宣言し、ルートの `pnpm-lock.yaml` で固定します。

| 場所 | 責務 |
| --- | --- |
| [apps/web](../../apps/web) | 計算機、AF管理、戦闘、カタログ、行動検証の React 画面 |
| [apps/connector](../../apps/connector) | Chrome 拡張の HTML、バックグラウンド、ランチャー、React 画面 |
| [apps/server](../../apps/server) | ローカル HTTP API、静的ファイルの配信 |
| [apps/mcp](../../apps/mcp) | MCP の起動とツール登録 |
| [packages](../../packages) | 計算、戦闘、AF、ナレッジ検索、永続化、共通 UI、パス解決 |
| [assets/brand](../../assets/brand) | ロゴとファビコンの原本 |
| [knowledge](../../knowledge) | 記事、カテゴリ索引、画像の出典 |
| [data](../../data) | 計算用マスターとリクエスト例 |
| [tools](../../tools) | 配布版でも利用するコマンド |
| [scripts](../../scripts) | 開発、検証、収集、配布、シート同期 |
| [tests/unit](../../tests/unit) | 単体テスト |
| [tests/integration](../../tests/integration) | ビルドした画面と HTTP サーバーの結合テスト |
| [tests/regression](../../tests/regression) | 計算結果や警告の回帰テスト |
| [tests/helpers](../../tests/helpers) | テスト用サーバーの起動・終了処理 |
| [tests/fixtures](../../tests/fixtures) | 匿名化した入力例とテスト用データ |

複数のワークスペースで使う外部ライブラリのバージョンは `pnpm-workspace.yaml` の `catalog` にまとめ、各依存定義に `"catalog:"` を指定します。

## パッケージ間の参照

- 別のパッケージを使う場合は、利用側の `dependencies` に `"@gbf/calculator": "workspace:*"` のように追加し、`pnpm install` でロックファイルを更新します。公開するモジュールは提供側の `exports` に含めます。
- 計算処理は TypeScript、React コンポーネントは TSX で管理します。Node.js 用の import は `@gbf/calculator/deck/equipmentUncap.js` のように出力時の拡張子を使います。Vite はソースをバンドルし、サーバーと MCP は `tsc` の後に `tsc-alias` で相対パスに変換します。
- Windows 配布版はルートの本番依存だけをインストールするため、実行時に必要な外部ライブラリはルートの `dependencies` にも追加します。配布先で直接実行する AF の `.mjs` は相対パスで共通処理を参照します。

## テストの実行

単体テストは pnpm run test:unit、回帰テストは pnpm run test:regression で実行します。結合テストは pnpm run build の後に pnpm run test:integration を実行します。pnpm test はビルド、各テスト、拡張機能のテストを順に実行します。

## 起動と検証

- 初回は `pnpm install --frozen-lockfile` を実行します。
- `pnpm dev` で Web と拡張のビルドを監視し、API を起動します。MCP は `pnpm dev:mcp`、拡張単体の監視は `pnpm dev:connector` です。
- `pnpm check` はナレッジ検証、Web 型検査、ビルドとテストを行います。開発用 Git スクリプトは `node --test scripts/development/worktree.test.mjs` で確認します。
- `pnpm build` 後に `pnpm start:web` で Web、`pnpm start` で MCP を起動できます。Chrome では apps/connector を読み込みます。旧フォルダを登録している場合は再登録が必要です。
- ZIP の作成と検証は [配布手順](../development/codex-player-plugin.md) を参照してください。

## 依存関係と保存先

サーバーと MCP は packages の計算処理を共有します。Web と拡張は `@gbf/ui` を通じて共通部品を参照します。ビルド出力は dist と apps/connector/ui-dist に生成されます。拡張直下のブランド素材、テーマ、AF サムネイル用スクリプトはビルド時にコピーされます。

個人データは [user の説明](../../user/README.md) の保存場所を維持します。旧レコーダーの非公開データは移動せず、配布対象に含めません。

## ファイル名と公開 URL

- 業務ロジックや画面の状態管理には camelCase の `.ts`、React コンポーネントには PascalCase の `.tsx` を使います。画面のエントリーは `index.tsx`、shadcn/ui の部品は生成元の規則を維持します。
- ブラウザ向け URL とソース名は独立しています。例として `apps/web/calculator/namedProfiles.ts` は `vite.config.ts` で `named-profiles.js` にビルドし、`apps/server/staticFiles.ts` で配信します。
- Chrome 拡張は `apps/connector/` を登録します。`src/` 配下を popup、viewer、artifacts、storage、shared に分けています。サービスワーカーは `background.js` から JavaScript を直接読み込むため、モジュールの移動時は `scripts/release/stage-connector.mjs` の配布対象も更新してください。

## 計算と戦闘の境界

- `packages/calculator/` では編成入力を `deck/`、入力解析を `parsers/`、ダメージ計算を `damage/`、実測値との検算を `validation/` に置きます。武器・召喚石・キャラクター・主人公の固有処理は対象別に管理します。
- `deck/calculatorDeckResolver.ts` は `deck/resolution/` のカタログ読み込み、ステータス解決、警告収集、編成構築、補正適用を順に呼び出します。計算機の型は `packages/calculator/types/index.ts` から参照します。
- `packages/battle/` はターン進行と行動生成を担当し、戦闘記録の復元・比較は `recordings/` に置きます。戦闘側から計算処理を呼び出し、計算側は戦闘側に依存しません。

## Web画面

`apps/web/` の各画面は `index.html` と `styles.css` を持ち、React の入口は `vite.config.ts` で指定します。画面間で共有する処理は `shared/` に置きます。公開URLは `apps/server/staticFiles.ts` の配信表で維持します。API は `apps/server/routes/`、リクエスト処理や共通ヘッダーは `apps/server/http.ts` に置きます。配布時に必要な静的ファイルを追加した場合は `scripts/release/build.ps1` も確認してください。

計算機の `calculator/app.ts` は初期化と画面操作の接続を行います。`state/` はカタログ・編成操作・計算入力・結果表示、`services/` はAPI通信・保存・WebMCP・戦闘連携を担当します。
