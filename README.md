<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/raziel-dark.png">
    <img src="assets/brand/raziel-light.png" width="720" alt="ラジエルの書 — GBF Helper">
  </picture>
</h1>

<p align="center">
  <a href="https://discord.gg/SCrZAs7CBX"><img src="assets/brand/discord.svg" alt="Discordに参加" width="122"></a>
  &nbsp;
  <a href="https://x.com/games_ryo"><img src="assets/brand/x.svg" alt="Xで @games_ryo を見る" width="148"></a>
</p>

『グランブルーファンタジー』の知識をAIで検索し、編成やダメージを検証できる非公式のファンプロジェクトです。

## 利用早見表（案）

**個人利用は無料。結果の共有は非営利に限ります。**

| 利用内容 | 許可 |
| --- | :---: |
| 個人での利用（自費で契約した有料AIも含む） | ✅ |
| 個人での動作検証・研究 | ✅ |
| 個人利用を目的とした改変 | ✅ |
| 非営利での攻略情報の共有 | ✅ |
| 無料Discordで非営利の共有 | ✅ |
| 収益化や勧誘のない動画での紹介 | ✅ |
| ソースコードを公開し、第3条に従って改変版を無償配布 | ✅ |
| ソースコードを非公開にした改変版の配布 | ❌ |
| アプリケーションの販売 | ❌ |
| 有料サービスへの組み込み | ❌ |
| 有料攻略記事の作成 | ❌ |
| 有料Discord・オンラインサロンへの勧誘 | ❌ |
| 広告収入を目的とした攻略サイトでの利用 | ❌ |
| 収益化されたYouTube動画・配信での利用 | ❌ |
| アフィリエイト目的の利用 | ❌ |
| 有料AI・有料Botへの組み込み | ❌ |
| 計算結果やナレッジデータの販売 | ❌ |
| ソースコードを非公開にしたWebサービスの提供 | ❌ |

**結果の共有だけならソース公開は不要です。** アプリの配布やWeb・API・Botでの機能提供には、無料・団内限定でもソース公開を含む第3条の条件が適用されます。

[ライセンス本文](LICENSE) · [利用規約と収益化の例](TERMS.md)（いずれも正式適用前の案）

[権利表記](NOTICE.md) · [個人データの保存と削除](PRIVACY.md) · [開発への参加](CONTRIBUTING.md) · [脆弱性の非公開報告](SECURITY.md)

## 作成背景

GBF Helperの中心は、AIがグラブルについての質問に答えるためのナレッジです。「ラカムはどんな経緯で仲間になったの？」「このイベントが初めて開催されたのはいつ？」といった、ストーリーやキャラクター、ゲームの歴史に関する疑問も扱います。ナレッジの主な読み手はAIです。プレイヤーが自分の言葉で質問できるように、AIが人物や出来事のつながりをたどり、回答の根拠を見つけられる形で知識を蓄積します。

攻略では、上級者が公開した編成を参考にしても、同じ武器やキャラクターを持っていないために挑戦を見送ってしまうことがあります。身近に相談相手がいないと、その装備が火力を出すために必要なのか、敵の攻撃を耐えるために必要なのかも判断しづらいものです。AIが編成の意図を説明し、手持ちで同じ役割を担える候補を一緒に探すことで、初心者やライトユーザーにも攻略の選択肢を広げたいと考えています。

グラブルのダメージ計算は複雑で、編成を比較するには、敵の防御値や強化効果などの条件をそろえる必要があります。計算機の主な利用者はAIです。たとえば「この武器の代わりに何を使える？」という相談を受けたAIが、ナレッジと手持ちから候補を選び、武器を1本入れ替えたときのダメージを計算して提案の根拠を示します。

上級者には、自分で仮説を立て、条件を変えながら検証したい場面もあります。そのため、AIはMCPツールから、プレイヤーはローカルWeb画面から同じ計算コアを使えるように設計します。AIが比較に使った条件をプレイヤーが画面で再現し、敵の防御値だけを変えて結果を確かめる、といった使い方を想定しています。

## 目的

- グラブルに関する知識(キャラクター、召喚石、武器、イベント、ゲームシステムなど)を構造化して蓄積する
- 蓄積したデータを生成AI(Claude等)のコンテキスト/RAGソースとして利用し、グラブルに特化した回答を可能にする
- AIによる編成候補の数値検証を主用途とし、プレイヤーも条件を指定して直接検証できるよう、MCPツールとローカルWeb画面で計算コアを共有する

## プラグインの構成と配布

利用者がインストールする単位は、GBF Helperプラグインひとつです。開発リポジトリのルートが、そのままプラグインのルートに対応します。たとえば、開発者が編集する `knowledge/mechanics/new-player-tutorial.md` は、インストール後も同じパスでAIが参照します。

```text
./                               開発リポジトリのルート
├─ knowledge/                    AIが参照するグラブルの知識集
├─ docs/history/notice-archive/  年別のゲーム内告知
├─ apps/                         Web・API・MCP・Chrome拡張
├─ packages/                     計算・戦闘・AF・保存・UIなどの共通処理
├─ data/                         計算用マスター・入力例
├─ dist/                         ビルド済みコード
├─ tools/                        notices.mjs（告知検索）、convert-deck.mjs（編成解析）
├─ skills/gbf-helper/SKILL.md    AI向けの利用手順
├─ user/README.md                Windowsでの個人データの保存先と形式
├─ .codex-plugin/plugin.json     プラグインの名前・バージョン・入口
├─ .mcp.json                     MCPサーバーの起動設定
└─ runtime/                      実行用Node.js（開発時は初回準備で生成、配布時は同梱）
```

- **ナレッジ**：ストーリー、人物、歴史、攻略、ゲーム仕様を、AIが出典とともに参照できる知識集。
- **計算機**：計算コアとカタログ、AIが計算を呼び出すMCPツール、プレイヤーが直接検証に使うローカルWeb画面。
- **AI用ツールと使い方**：質問に関係する記事を探す検索ツールや、利用者が渡した編成データを読み解く解析スクリプト、その使いどころを示すスキル。

ナレッジ・計算機・ツールを一緒に動作確認し、一つのバージョンとしてGitHubから配布します。「GBF Helperの更新ある？」で正式版を確認し、「GBF Helperを更新して」でプラグインを更新できます。確認は依頼時だけ実行します。利用者の保存編成やプレイ記録は更新対象の外に置きます。開発者が実機の受信データを収集・照合するためのスキルは、非公開の開発者用プラグインで管理します。

Windows x64向けの一式ZIPには、ナレッジ、年別告知、検索・編成解析ツール、計算機、実行用Node.jsとChrome拡張「GBF Helper Connector」が含まれます。Chrome拡張を使う場合は、展開先の `connector` フォルダーを読み込みます。AF表示用の自作画像も同梱しています。[初回導入と動作確認](docs/development/codex-player-plugin.md)

ナレッジは人物（`characters/`）、召喚石（`summons/`）、武器（`weapons/`）、ジョブ（`jobs/`）、アビリティ（`abilities/`）、ゲーム仕様（`mechanics/`）、イベント（`events/`）、その他（`misc/`）などに分け、各カテゴリの記事をMarkdownで管理します。

開発リポジトリには、配布物を作る `scripts/release/`、Chrome拡張「GBF Helper Connector」の `apps/connector/` もあります。ビルド時に利用者向けファイルだけを選び、実行に必要な配置でZIPに収めます。

## プレイヤーの個人データ

チャットの引き継ぎメモ、所持状況、保存編成の実体は `%LOCALAPPDATA%\GBFHelper\user\` に置きます。開発時も配布版も同じWindowsユーザーの保存先を使い、最初の保存時に必要なフォルダーを作ります。リポジトリ直下の `user/` から配布するのは保存方法の説明書だけです。[個人データの構成](user/README.md)

GBF Helper Connectorのレコーダーは、初期設定では受信したJSONをブラウザー内に記録し、ユーザーが選んだときにファイルへ書き出します。「お任せ収集」を有効にすると、記録中のJSONを専用の一時フォルダーへ自動保存します。チャットで「今開いた編成を保存して」と頼むと、AIは該当する記録を読み、計算機用に変換して個人フォルダーに整理します。[レコーダーの初回設定](apps/connector/README.md#使い方)

## ローカル計算画面

```powershell
# Node.js 24 + pnpm 11
pnpm install --frozen-lockfile
pnpm run build
pnpm run start:web
```

起動後に `http://127.0.0.1:4173` を開く。詳しい入力形式とAI向けMCP設定は
`apps/mcp/README.md`を参照する。

開発時の構成とコマンドは[ワークスペース構成](docs/architecture/workspace.md)にまとめています。

## ナレッジの訂正を報告する

記事の誤りや仕様変更に気づいたら、お使いのAIに「この記事の訂正をGBF HelperのGitHubに報告して」と頼めます。記事名、現在の記述、訂正案、根拠や確認日が分かると調査しやすくなります。公開されるため、プレイヤーIDや生の通信記録は含めずに報告してください。本人からも送れます。[GitHub Issues](https://github.com/ryo4clovers/gbf_helper/issues)

## 関連ドキュメント

- [.codex/README.md](.codex/README.md) — Codexのプロジェクト権限設定と安全上の注意
- [CONTRIBUTING.md](CONTRIBUTING.md) — 開発環境、検証コマンド、ナレッジ更新ルール
- [docs/development/development-docs.md](docs/development/development-docs.md) — 恒久ルール・暫定仕様・実装状況・履歴・将来案の案内
- [docs/development/data-policy.md](docs/development/data-policy.md) — 現行の情報源・取得制約・ローカルデータ保護
- [docs/specifications/calculator-current-spec.md](docs/specifications/calculator-current-spec.md) — 計算機の現行仕様・対応範囲・未検証事項
- [docs/ideas/future-ideas.md](docs/ideas/future-ideas.md) — 過去の将来案・優先順位（未採用の実装許可ではない）
- [docs/history/data-collection-notes.md](docs/history/data-collection-notes.md) — 日付付きの取得・観測・検証履歴
- [apps/mcp/README.md](apps/mcp/README.md) — ナレッジベースをMCPサーバーとして公開する仕組みのセットアップ手順
- [apps/connector/README.md](apps/connector/README.md) — GBF Helper Connectorの使い方（レコーダー・計算機の起動）
