# ⚖️ ラジエルの書（GBF Helper）の権利表記

ラジエルの書（GBF Helper）は『グランブルーファンタジー』のプレイヤーによる非公式ファンプロジェクトです。株式会社Cygamesおよび関係各社の公認・提携・協賛を受けていません。

> [!IMPORTANT]
> **GBF Helperの[ライセンス](LICENSE)で改変・再配布できるのは、権利者が許諾できる範囲の独自コード・文書・データです。**
> ゲーム素材や本プロジェクトのロゴ・イラストは、この許諾に含まれません。

## 📚 ゲームの著作権・商標

| 対象 | 権利の帰属 |
| --- | --- |
| 『グランブルーファンタジー』（GRANBLUE FANTASY）の名称・公式ロゴ | 商標権は株式会社Cygamesまたは各権利者に帰属します。 |
| ゲームのキャラクター・画像・文章 | 著作権などの権利は株式会社Cygamesまたは各権利者に帰属します。 |

ゲーム素材を入手・表示できても、それだけで再配布の許可は得られません。[Cygamesのゲーム配信ガイドライン](https://form.cygames.co.jp/streaming_guidelines/)はゲームプレイの配信に関するものです。ロゴやアプリの配布許可として扱わないでください。

[グランブルーファンタジー公式サイト「このサイトについて」](https://granbluefantasy.com/ja/about/)

## 🎨 プロジェクトの制作物と参考資料

| 対象 | 再利用するときの確認事項 |
| --- | --- |
| 独自のコード・文書・データ | 著作権は各著作権者に帰属します。[ライセンス](LICENSE)と[利用規約](TERMS.md)を確認してください。 |
| ロゴ・イラスト | 生成AIを用いた二次創作を含みます。アプリの再配布時は、別途許諾を得た素材に差し替えるか、該当素材を取り除いてください。 |
| Chrome拡張機能のAF表示用素材 | 旧プロジェクト「gbf_af」向けに自作・生成した画像です。[画像リスト](apps/connector/af-images.json)で由来とファイルごとのハッシュ値を確認できます。 |
| ナレッジの引用・参照資料 | 各記事に記載した出典と検証状態を確認してください。引用元の文章や画像には、元の利用条件が適用されます。 |

## 🧩 主な外部ソフトウェア

外部ソフトウェアには各配布元のライセンスが適用されます。GBF Helper独自の非商用条件は、これらのソフトウェア自体には適用されません。

| 用途 | ソフトウェア | ライセンス |
| --- | --- | --- |
| 画面・操作部品 | React、React DOM、[shadcn/ui](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md)、Radix UI（React Slot） | MIT |
| スタイル | Tailwind CSS、clsx、tailwind-merge | MIT |
| スタイルの切り替え | class-variance-authority | Apache-2.0 |
| アイコン | [Lucide React](https://lucide.dev/license) | ISC、Feather由来の一部アイコンはMIT |
| AI連携・データ処理 | Model Context Protocol SDK、Zod、gray-matter | MIT |
| 開発・ビルド | Vite、TypeScript | ViteはMIT、TypeScriptはApache-2.0 |
| 実行環境 | Node.js | MITおよび同梱コンポーネントごとの条件 |

## 📦 再配布前の確認

- [ ] [ライセンス第3条](LICENSE)に従い、配布する版のソースコードや実行手順を公開し、入手先を明記した。
- [ ] [第4条](LICENSE)に従い、再配布の許諾を得ていない素材を差し替えた、または取り除いた。
- [ ] [依存関係とバージョン](pnpm-lock.yaml)を実際の配布物と照合し、ブラウザ用にまとめたコードや同梱ランタイムも含め、各ライセンスが求める本文・著作権表示・通知を同梱した。

## 📬 権利に関するお問い合わせ

[GitHub Issues](https://github.com/ryo4clovers/gbf_helper/issues)で、対象のファイル名やURL、該当する権利、希望する対応をお知らせください。

個人情報や非公開の証拠資料は投稿せず、まずは非公開の連絡方法だけをお尋ねください。
