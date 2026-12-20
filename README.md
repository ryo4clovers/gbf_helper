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

<p align="center">
  あなたのAIをグラブル博士にする。<br>
  騎空士のための非公式ファンメイドツールです。<br>
  ※AIの回答には誤情報や古い情報が含まれる場合があります。
</p>

<p align="center">
  <a href="https://github.com/ryo4clovers/gbf_helper/releases">Windows版</a> ·
  <a href="#start">導入手順</a> ·
  <a href="#examples">質問例</a> ·
  <a href="#terms">利用早見表</a>
</p>

## 📖 ラジエルの書（GBF Helper）とは

- 「ダメージ計算をしたい」
- 「リソースを使う前に確認したい」
- 「このキャラクターっていつ登場した？」
- 「AF管理手伝ってほしい」

そんな願いを叶えるツールを目指して開発しています。

AIに、あなたの騎空士ライフをサポートするための「知識」と「道具」を与えます。

## 🧰 主な機能

以下は**開発版**の機能です。ダウンロードできる版の機能は[リリース一覧](https://github.com/ryo4clovers/gbf_helper/releases)で確認できます。

| 機能 | 使い方 |
| --- | --- |
| AIアシスタント | AIに装備の役割や代用候補を相談 |
| ナレッジ検索 | 物語・キャラクター・ゲームの仕組みを出典付きで確認 |
| ダメージ計算機 | 敵の防御値などをそろえて編成を比較 |
| 戦闘シミュレータ | 攻撃やアビリティの順番を変えてターンごとの結果を確認 |
| アーティファクト（AF）管理 | 記録済みのAFを絞り込み、スコアや評価を確認 |
| Chrome拡張機能 | プレイ中に受信した編成やAFのデータを記録 |

<details>
<summary>ダメージ計算機の画面</summary>

編成を編集すると、予測ダメージと計算結果を見比べられます。

![編成欄と予測ダメージが並ぶ計算機](docs/images/readme/calculator.png)

</details>

<details>
<summary>戦闘シミュレータの画面</summary>

計算機の「戦闘シミュレート」から、現在の編成で試せます。

![敵の残りHPと奥義のオン・オフを選べる攻撃ボタン](docs/images/readme/battle.png)

</details>

<details>
<summary>アーティファクト管理の画面</summary>

計算機の「AFデータ一覧」から開きます。画像はサンプルデータです。

![AFのスキル、スコア、評価の一覧](docs/images/readme/af.png)

</details>

<details>
<summary>Chrome拡張機能の画面</summary>

「GBF Helper Connector」の操作例です。[初期設定と記録方法](apps/connector/README.md)

<img src="docs/images/readme/connector.png" width="320" alt="AF管理、計算機、レコーダーを開く拡張機能のメニュー">

</details>

<a id="examples"></a>

## 💡 こんな使い方ができます

ラジエルの書と連携したAIに、次のように聞いてみてください。

**物語を振り返る**

> GBF Helperで、第2章までの情報からラカムが仲間になった理由を教えて。出典も見せて。

**過去の告知を探す**

> グラブルの正式サービス開始の告知はいつ？ 元の告知も教えて。

**武器の効果を比べる**

> 同梱の通常攻撃のサンプルで、2枠目の武器を外すとダメージはどれくらい変わる？

<a id="start"></a>

## 🔰 はじめかた

> [!TIP]
> **インストール方法がわからないときは、いつものAIに聞いてみましょう。**
> 次の一文をそのままチャットに貼り付けてください。
>
> 「これをインストールしたいです。手順を教えてください。 https://github.com/ryo4clovers/gbf_helper 」

現在はCodexを中心に開発しています。Claude、Gemini、GitHub Copilotなど、普段使っているAIでも同じように相談できることを目指しています。

Claude Desktopで試す方は、[開発版の接続手順](apps/mcp/README.md#claude-desktop-への登録)をご覧ください。

以下は**Windows x64向けのCodex版**の導入手順です。プラグインを利用できるCodexをご用意ください。配布版には実行環境が含まれています。

1. [リリース一覧](https://github.com/ryo4clovers/gbf_helper/releases)の「Assets」から、名前が `-win-x64.zip` で終わるファイルをダウンロードします。
2. ZIPを任意のフォルダーに展開します。**登録後も展開先を移動・削除しないでください。**
3. 展開先でPowerShellを開き、以下を順番に実行します。

```powershell
codex plugin marketplace add .
codex plugin add gbf-helper@gbf-helper-players
codex plugin list --marketplace gbf-helper-players
```

一覧に `gbf-helper` が表示されたら、Codexの新しいチャットで[質問例](#examples)を試してください。

**更新方法**　[リリース一覧](https://github.com/ryo4clovers/gbf_helper/releases)で新しい版の案内を確認してください。更新機能を含む版では「GBF Helperの更新ある？」と聞いて正式版を確認できます。

[導入・更新ガイド](docs/development/codex-player-plugin.md)

## ⚠️ 利用上の注意

- **計算結果は推定値です。** 未対応のスキルや仕様変更により、ゲーム内の表示と異なる場合があります。[計算の対応範囲](docs/specifications/calculator-current-spec.md)
- **記録したJSONをそのまま公開しないでください。** プレイヤーIDや他の参加者の情報が含まれる場合があります。
- **AIに渡す内容を確認してください。** 相談内容やツールの結果が、利用中のAIサービスに送られる場合があります。[個人データの取り扱い](PRIVACY.md)

## ❓ よくある質問

<details>
<summary>無料で使えますか？</summary>

個人利用は無料とする方針です。Codexなど外部サービスの利用料は別途かかる場合があります。

</details>

<details>
<summary>ゲームの画像が表示されません</summary>

公式ゲーム画像はZIPに含まれません。画像がなくても編成の選択や計算はできます。[画像の導入方法](user/README.md)

</details>

<details>
<summary>編成はどこに保存されますか？</summary>

開発版の名前付き編成は、Windowsの `%LOCALAPPDATA%\GBFHelper\user\formations\` に保存されます。編集中の自動保存はブラウザごとに残ります。[保存先と削除方法](PRIVACY.md)

</details>

<details>
<summary>計算結果がゲーム内の値と違うときは？</summary>

敵の防御値、残りHP、強化効果などをそろえて比較してください。差が残る場合は、比較した条件と両方の数値を添えてお知らせください。

</details>

## 💬 コミュニティ・お問い合わせ

参加する前に[行動規範](CODE_OF_CONDUCT.md)をご確認ください。

| 目的 | 窓口 |
| --- | --- |
| 質問・交流 | [Discordに参加](https://discord.gg/SCrZAs7CBX) |
| お知らせ | [X（@games_ryo）](https://x.com/games_ryo) |
| 不具合・計算結果のずれ・記事の訂正・改善要望 | [報告・提案の種類を選ぶ](https://github.com/ryo4clovers/gbf_helper/issues/new/choose) |
| 脆弱性・個人データの漏えい | [非公開の報告手順](SECURITY.md) |

記事の訂正には、記事名・訂正案・根拠・確認日を添えてください。公開Issueには個人情報を載せないでください。

<a id="terms"></a>

## 📜 ライセンス・利用規約

**個人利用は無料です。商用利用は禁止です。**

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

結果の共有だけならソース公開は不要です。アプリの配布やBotなどでの機能提供には、無料・団内限定でも[ライセンス第3条](LICENSE)の条件が適用されます。

[ライセンス本文](LICENSE) · [License (English)](LICENSE.en.md) · [利用規約と収益化の例](TERMS.md)

## 🗺️ ロードマップ

**今後の取り組み**

- **ダメージ計算・戦闘シミュレータ** — 計算に反映できる武器スキルやキャラクターのアビリティを増やします。
- **ナレッジ検索** — キャラクターの登場シーンやイベントの記録を充実させ、出典をたどりやすくします。

**将来の構想**

Claude、Gemini、GitHub Copilotなど、普段使っているAIに、手持ちの装備やAFを踏まえて相談できることを目指しています。

> 「この武器にダマスカス鋼を使うと、今の編成でどれくらいダメージが伸びる？」
>
> 「手持ちのAFのうち、このキャラ用に残しておくならどれ？」

実装時期や順番は未定です。

## 🛠️ 開発に参加する

[ナレッジの探し方](knowledge/README.md) から個別記事を、[計算データと収集元資料](data/README.md) からマスターと記事の対応を確認できます。

- [開発・貢献ガイド](CONTRIBUTING.md) — 環境構築、動作確認、記事の更新
- [リポジトリの構成](docs/architecture/workspace.md) — 各フォルダーの役割と開発コマンド
- [開発資料一覧](docs/development/development-docs.md) — 仕様、検証記録、データの取り扱い
- [AI連携の設定](apps/mcp/README.md) — MCPサーバーの使い方

## ⚖️ 著作権・商標・免責事項

GBF Helperは株式会社Cygamesおよび関係各社の公認・提携・協賛を受けていないファンプロジェクトです。

『グランブルーファンタジー』（GRANBLUE FANTASY）に関する商標権や、ゲームのキャラクター・画像などの著作権は、株式会社Cygamesまたは各権利者に帰属します。

GBF Helperのロゴには生成AIを用いた二次創作が含まれます。[権利表記](NOTICE.md)

本ツールが提供する情報や計算結果の正確性は保証していません。
