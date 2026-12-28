# ローカル画像

計算機とナレッジ文書はローカル画像だけを参照します。表示・起動・check/buildで収集しません。未保存・不正・オフラインでも名前と代替アイコンで編成選択・戦闘計算を利用できます（ローカルサーバーは必要です）。画像バイナリはGitやプラグインのZIPに含めません。利用者が画像を希望したら、AIは[管理者の公開Googleドライブからの導入手順](../../user/README.md#googleドライブから画像を導入する)を使います。以下の収集コマンドは開発者向けです。

Windowsの画像本体は、開発版・配布版ともに `%LOCALAPPDATA%\GBFHelper\user\images\` を基準にします。`GBF_IMAGE_DIR` を設定済みの場合はその保存先を使います。以下のフォルダー名はこの基準からの相対パスです。

| フォルダー | 通常版 / 低解像度版の例 |
| --- | --- |
| job | 100501_01.jpg / 100501_01_low.jpg |
| character | 3040456000_01.jpg / 3040456000_01_low.jpg |
| ability | 18_3.png / 18_3_low.png |
| bufficon | effect.png / effect_low.png |
| weapon | 1040014300.jpg / 1040014300_low.jpg |
| summon | 2040090000.jpg / 2040090000_low.jpg |
| enemy | training-dummy-1.png（木人） / 300441.png（マグナHL）。通常版のみ |

敵画像は[添付画像の出典とハッシュ](enemy/manifest.json)に記録し、外部URLからの収集対象には含めません。禁禍の表記は[GameWithの禁禍シリーズ一覧](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/537605)（2026-12-27参照）でも照合しました。木人の末尾の1～7は火・水・土・風・光・闇・無属性の順です。タレットは提供されたαの画像をβ・γでも共用します。`thumb_99031.png`～`thumb_99036.png` は火・水・土・風・光・闇、`thumb_99037.png` はランダム属性の「？」です。[英語Wiki](https://gbf.wiki/Trial_Battles)（2026-12-27参照）と提供画像に基づきます。ランダム時の計算対象は手動指定した1体で、複数体の属性抽選は未対応です。

ボスは提供された画像のファイル名をそのまま使います。`305821_2.png` のような数字の枝番も保持します。複数属性の画像は `elementCodes` の各属性に対応し、現在の敵属性が対象外の場合のみ `elementCode` を初期値にします。

通常版と低解像度版は別ファイルです。拡張子直前の `_low` で区別し、相互に上書き・代用しません。別スタイルは `3040456000_01_st2.jpg` / `3040456000_01_st2_low.jpg` のように保持します。ナレッジIDは変えません。計算機カタログは通常版、武器文書は既存の低解像度版を参照します。

`knowledge/_image/manifest.json` は出典URL・参照文書・論理パス・サイズ・SHA-256・取得日時の対応表です。画像管理スクリプトは相対リンクを持つMarkdown用にチェックアウト内に参照用ファイルを用意します。同一ボリュームでは可能ならハードリンクを使用します。

リポジトリルートで実行します。

```powershell
# 通信なし: 対象確認、参照変換/旧配置からコピー、厳密な参照/ハッシュ検証
node scripts/localize-knowledge-images.mjs --scan
node scripts/localize-knowledge-images.mjs --apply
node scripts/localize-knowledge-images.mjs --verify
```

`--apply` は未保存でも参照をローカル化して missing に記録します。`--verify` は未保存もエラーとして報告する任意の棚卸しで、アプリ起動条件ではありません。画像がないcheckoutでもcheck/buildと計算は利用できます。

収集はユーザー自身、またはユーザーが生成AIへ明示的に依頼した場合だけ行います。次のコマンドはネットワーク取得を伴い、その依頼があるときだけ実行します。

```powershell
# 登録済み対象の未保存分を通常版/low版それぞれ収集
node scripts/localize-knowledge-images.mjs --collect --both-variants
# 特定の公開静的画像を追加（各版の存在は取得結果で確認）
node scripts/localize-knowledge-images.mjs --collect --both-variants --source=https://prd-game-a-granbluefantasy.akamaized.net/assets/img/sp/assets/npc/m/3040456000_01.jpg
```

固定CDNの既知の静的パスだけを直列で取得し、開始間隔最低1.5秒、タイムアウト15秒、各画像最大1MiBです。保存済み正常画像は再取得しません。リダイレクト・ゲームAPI・不正形式を拒否します。破損した既存ファイルは上書きせず、失敗は同一実行内で自動再試行しません。同時に複数の収集コマンドを起動しないでください。bufficonは手動配置用で、取得元の規則を確認するまで自動収集に対応しません。

`--apply` は対応表に従い、チェックアウトにある取得済みの画像を検査して固定フォルダーへコピーします。別のチェックアウトから移行する場合は `--apply --legacy-root=C:/path/to/old-checkout` を指定します。`knowledge/_image/` と旧 `knowledge/_images/cdn/` の両方に対応し、コピー元を保持します。対応表に含まれない手動配置の画像は、同じ分類とファイル名で固定フォルダーへコピーできます。

Webは `/images/<分類>/<ファイル名>` で配信します。以前の配布版でも固定フォルダーを使いたい場合は、Windowsユーザー環境変数 `GBF_IMAGE_DIR` に展開済みの絶対パスを指定して、起動元と計算機サーバーを再起動します。JPEG/PNGのみ、最大1MiB、ブラウザーキャッシュ1時間です。
