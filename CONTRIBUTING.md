# 開発・ナレッジ更新ガイド

## 参加する前に

| 目的 | 最初の手順 |
| --- | --- |
| 記事の訂正・計算結果のずれ | [通常のIssue](https://github.com/ryo4clovers/gbf_helper/issues/new)に、対象と期待する結果、確認日、根拠を記載 |
| 不具合・改善提案 | 対象機能、利用環境、再現手順や解決したいことをIssueに記載 |
| 脆弱性・個人データの漏えい | 公開Issueを使わず、[非公開の報告手順](SECURITY.md)に従う |
| コードや文書の変更 | 下記のブランチ運用と検証手順を確認 |

### 提出前の確認

- [ ] 変更の目的、確認した内容、未確認の点を説明した。
- [ ] 自分に提供する権限がある内容だけを含め、外部コードや素材の出典と利用条件を示した。
- [ ] 例示には架空のデータを使い、ID、認証情報、生の受信JSON、保存ファイルを含めていない。
- [ ] 保存先や外部通信を変更した場合は[個人データの取り扱い](PRIVACY.md)も更新した。
- [ ] 新しい依存関係や配布素材を追加した場合は[権利表記](NOTICE.md)と配布物に必要な通知を確認した。

[ライセンス案](LICENSE)と[利用規約案](TERMS.md)は正式適用前です。既存の投稿や第三者の素材について、権利の譲渡や新条件への同意を前提にしないでください。

## ブランチとリリース

- **日常開発**の起点と合流先は `develop` です。機能追加時は `git fetch origin` で最新にしてから、例えば `git switch --no-track -c codex/recorder-launcher origin/develop` で作業ブランチを作ります。通常は変更に応じた検証後、作業ブランチを `develop` に直接マージします。PRは依頼された場合に使用します。
- **リリース**時は、配布バージョンと対象の変更を `develop` で確認し、リリース対象を `master` に取り込みます。`master` のリリースコミットにバージョンタグを付け、そのタグのソースから作成・検証したZIPをGitHub Releaseに添付します。

## 利用者からのナレッジ訂正

利用者本人または依頼を受けたAIからの報告を [GitHub Issues](https://github.com/ryo4clovers/gbf_helper/issues) で受け付けます。担当者は記事と根拠を照合し、採用する修正を通常の開発手順で取り込みます。未確認の点は記事の検証状態に反映し、対応したコミットをIssueからたどれるようにします。

## 複数エージェントでの開発

dot（dots）が複数エージェントの同時並行作業を指揮する場合は、実装担当ごとに「1タスク・1ブランチ・1worktree」を必須とします。
worktreeを使った同時並行運用はdotからの利用に限り、直接指示を受けた担当が独断で並行化しません。
ユーザーからの直接指示による基本単独作業は、既存チェックアウトを作業ブランチに切り替えて進められます。
dot/clover経由でも単独であれば、それだけを理由に分離を必須とはしません。同じworktreeの同時編集は禁止です。
並行作業を始める際は、最初は実装担当1人と読み取り中心のレビュー担当1人から始めることを推奨します。
作成、差分確認、検証、統合と競合時の中止手順は
[複数エージェント運用ガイド](docs/development/multi-agent-workflow.md)を参照します。
補助スクリプトは `node scripts/development/worktree.mjs --help` で確認できます。

## 文書の役割と権限

- 恒久ルールは `AGENTS.md` と本書を正本とし、[開発文書の案内](docs/development/development-docs.md) で仕様・実装状況・履歴・将来案を区別します。
- 操作の権限はユーザーの最新依頼・適用される委譲・実行環境で有効な承認に従います。リポジトリに恒久的な包括権限や毎回の承認義務を複製しません。既に許可された操作は重ねて承認を求めません。
- 委譲があっても依頼範囲、アクセス制限、ゲームAPI直接呼び出し禁止、機密情報保護は守ります。編集だけからpush等の権限を推定しません。

## セットアップ

リポジトリ直下でWindows版Node.js 24とpnpm 11を使います。

```powershell
pnpm install --frozen-lockfile
pnpm run check
pnpm run build
```

依存関係はルートの `pnpm-lock.yaml` で固定します。

### Windows と WSL

`esbuild` はOS固有のバイナリを使用します。このWindows上のチェックアウトではWindows版Node.jsを使用し、同じ `node_modules/` をWSL/Linuxから利用しないでください。Linuxで実行する場合は、Linuxファイルシステム上の別clone/worktree、またはクリーンなCI環境で `pnpm install --frozen-lockfile` を実行します。

## 検証コマンド

`knowledge/` または `apps/`・`packages/`・`data/` の変更時は、リポジトリ直下で次を実行します。

```powershell
pnpm run check       # 実ナレッジ検証、型チェック、ユニットテスト
pnpm run build       # 配布用JavaScriptの生成
```

実ナレッジ検証では、必須frontmatter、ファイル名とID、ステータス、カテゴリREADMEの索引、abilities JSONの基本構造を確認します。

文書のみの変更では、参照先・相対リンク・旧ルール残存・`git diff --check` と差分を確認します。
運用スクリプトを変更した場合は `node --test scripts/development/worktree.test.mjs`、画面変更では対象画面の確認も行います。
実行できない検証は理由と影響を報告します。

## ナレッジ更新

- 各カテゴリの `_template.md` と `README.md` に従います。
- 不確実な内容は削除して断定するのではなく、「未確認・要検証事項」と出典に残します。
- `検証済み` は、公式情報または実機確認により内容を確認し、出典と確認日を記録した場合にのみ使用します。
- 現行の情報源・収集方針は [データ取得・保護方針](docs/development/data-policy.md)、取得履歴と観測条件は `docs/history/data-collection-notes.md` を参照します。
- `draft/` は依頼がある場合だけ読み取り、無依頼の定期確認や列挙をしません。受け渡し手段をチャット／draftだけに限定しません。ゲームAPI禁止・受動記録・出典確認・匿名化等の保護は手段によらず維持します。
- `draft/` と `tools/network-recorder/captures/` はローカル専用です。アカウント固有情報を含む可能性があるためコミットしません。

### 計算機カタログ画面

現行仕様と対応範囲は [計算機の現行仕様・実装状況](docs/specifications/calculator-current-spec.md#計算機カタログ画面) を参照します。

### 主人公の強化設定

LB等の数値・確認範囲・未接続項目は [現行仕様](docs/specifications/calculator-current-spec.md#主人公の強化設定) に分離しています。

## コミットメッセージ

- 規約と記入例は `.gitmessage` に記載しています。
- 各自のクローンで一度だけ次を実行し、コミット時にテンプレートを表示させます。

```powershell
git config --local commit.template .gitmessage
```

- 形式は `<スコープ>: <日本語の要約>`（句点なし）。本文は任意ですが、データ更新・仕様変更では推奨します。記載時は72文字前後を目安に折り返し、出典・カバレッジ・保留事項・必要な生データ保存先を箇条書きで残します。秘密やアカウント情報は含めません。

## 実測戦闘ログとの照合

手順、暫定モデル、対応キャラ、入力・出力契約、未対応範囲は
[計算機の現行仕様・実装状況](docs/specifications/calculator-current-spec.md#実測戦闘ログとの照合) を参照します。
記録の解析と予測計算を区別し、合成テストや限定条件の一致を実測済みの根拠に置き換えません。

## 公開カタログシート同期

Google Sheetsの閲覧用カタログはGit管理のJSONを正本とし、
`scripts/sheets/sync-catalog-sheet.mjs` で一方向同期します。
内部コードはJSON内に保持し、シートへの書き出し時だけ属性・武器種・レアリティ・シリーズを
利用者向け表示名へ変換します。`提案`タブは同期処理で上書きしません。

変更前の確認やCIでは認証不要のdry-runを使用できます。

```powershell
node scripts/sheets/sync-catalog-sheet.mjs --dry-run
```

認証方法と本同期の手順は [scripts/sheets/README.md](scripts/sheets/README.md) を参照してください。

## MCP開発

- MCPのstdoutはJSON-RPC専用です。ログはstderrへ出力します。
- ツールを追加・変更した場合は、読み取り専用注釈、入力上限、曖昧な検索結果、空結果をテストします。
- 実データの信頼度をAIが判断できるよう、ステータスと出典を失わない設計にします。

### 画像はローカル参照・収集は明示操作

Connector用にプロジェクトで自作・生成した画像は、由来と配布の可否を確認して `apps/connector/af-images.json` にファイル名・SHA-256を登録し、配布できる。ゲーム本家の画像や由来未確認の画像は同梱しない。旧ツール由来の素材もファイルごとに扱う。

計算機と画像取得ツールはWindowsで `%LOCALAPPDATA%\GBFHelper\user\images` を共有します。配下の分類は job / character / ability / bufficon / weapon / summon です。文書の相対リンクと対応表には `knowledge/_image/` を使います。通常版と低解像度版は ID.jpg / ID_low.jpg（アビ等はpng）として別々に保持し、スタイル等の識別子も保持します。本家画像のバイナリはGit・リリースZIPの対象外です。利用者向けには管理者の公開Googleドライブで別途提供し、ユーザーの希望時にAIが配置します。[利用者向けの配布元・手順](user/README.md#googleドライブから画像を導入する)

WebのimageUrlは /images/<分類>/<ファイル名> です。GBF_IMAGE_DIR に保存先の絶対パスを指定できます。表示・起動・check/buildは本家への取得を発生させず、未保存なら404と名前・代替アイコンへ退避します。編成選択と戦闘計算は画像なしで動くことを前提に維持します。旧 /thumbnails/ の自動取得と GBF_THUMBNAIL_CACHE_DIR は廃止しました。

収集はユーザー自身、またはユーザーが生成AIへ明示的に依頼した場合のみ行います。node scripts/collection/localize-knowledge-images.mjs --apply はオフラインの参照変換・旧配置からのコピーです。--scan は対象確認、--verify はローカル画像・参照・SHA-256の厳密な任意検証です。画像がないcheckoutでも通常のcheck/buildは成功する必要があります。

外部取得は明示した --collect だけで行い、--both-variants で通常版とlow版をそれぞれ対象にします。固定CDNの既知の静的画像だけを直列、開始間隔最低1.5秒で収集し、ゲームAPI・認証通信を使用しません。保存済み正常画像は再取得せず、破損画像は勝手に置換しません。出典URLは表示用画像と区別して残します。このcheckoutの旧 _images/ は移行完了後に削除済みで、knowledge/_image/manifest.json を正本とします。他の旧checkoutからのオフライン移行機能は残しています。詳細は [ローカル画像のREADME](knowledge/_image/README.md) を参照してください。
