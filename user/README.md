# プレイヤーの個人データ（Windows）

チャットをまたいで使う個人データは、Windowsユーザーごとの `%LOCALAPPDATA%\GBFHelper\user\` に保存します。開発リポジトリとインストール済みプラグインの `user/` に置くのは、この説明書だけです。

```text
%LOCALAPPDATA%\GBFHelper\user\
├─ memory.md        攻略目標、プレイ方針、次回の相談に引き継ぐ要点
├─ inventory.json   ユーザーが確認した手持ちと確認日
└─ formations\      保存した編成を1件につき1つのJSONで管理
```

## チャットでの読み書き

PowerShellでは次のように保存先を求めます。相談に必要なファイルだけを読み、ファイルがなければ未記録として扱います。

```powershell
$userDir = Join-Path $env:LOCALAPPDATA 'GBFHelper\user'
```

保存を頼まれたときに初めて `[IO.Directory]::CreateDirectory($userDir)` でフォルダーを作ります。編成を保存するときは `[IO.Directory]::CreateDirectory((Join-Path $userDir 'formations'))` で親フォルダーも作れます。既存ファイルは内容を読んでから該当箇所だけを更新し、未使用のファイルは空で作成しません。

- **会話メモ**には次回も役立つ要点を記録します。目標や方針が変わったら、該当する記述を更新します。
- **所持状況**は `characters`、`weapons`、`summons` に分け、確認できた名前・個数・強化状態と確認日を記録します。未記録の装備は所持不明として扱い、提案中の候補は加えません。
- **編成**には計算機で読み込める編成JSONを使います。ゲームの編成詳細から取り込むときは `tools/convert-deck.mjs` で変換した結果を保存します。生の受信データ、アカウントID、所持個体IDは対象外です。

ローカルWeb計算画面の自動保存先はブラウザ内です。その編成をチャットでも使うときは、画面の「JSON保存」で書き出したファイルを指定できます。
