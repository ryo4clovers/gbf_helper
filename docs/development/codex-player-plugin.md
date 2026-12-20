# Codex用GBF Helper試作版

## 初回導入（Windows x64）

プラグイン対応のCodexを用意し、配布ZIPを任意の常設フォルダーに展開する。以下は展開先で実行する。利用者側のビルドやnpmによる依存関係の導入は不要。

```powershell
codex plugin marketplace add .
codex plugin add gbf-helper@gbf-helper-players
codex plugin list --marketplace gbf-helper-players
```

新しいチャットで「GBF Helperで、第2章までの情報からラカムが協力した理由を教えて。出典も示して」と質問する。告知は「正式サービス開始の告知日と出典は？」、計算は「同梱の通常攻撃入力例を基準に、2枠目の武器を外した場合と比較して」で試せる。「GBF Helperの計算画面を開いて」と頼めば同梱のローカルWebサーバーを使える。編成解析は利用者が明示したJSONを対象にする。

この配布版はローカルマーケットプレイスとして導入する。登録した展開先はそのまま保持する。

## 配布版の更新

「GBF Helperの更新ある？」で導入版とGitHubの最新正式版を確認できる。「GBF Helperを更新して」と頼むと、新版がある場合にWindows x64用ZIPのSHA-256と収録バージョンを確認し、登録済みの場所でプラグインを更新する。新しいチャットから新版を使える。通常の起動や攻略相談で更新チェックは発生しない。

更新スキルを収録する前の版から移行する場合は、初回だけ公式Releaseの新版ZIPを別フォルダーに展開し、そこから `./plugins/gbf-helper/skills/gbf-helper-update/scripts/update.ps1 -Apply` を実行する。以後はチャットから更新できる。個人データはWindowsのユーザーフォルダーに保持される。Chromeが読み込むConnectorは別管理で、プラグイン更新の対象はナレッジ・計算機・AI用ツール・スキル。

Chrome拡張も使う場合は、同じZIPの展開先にある `connector` フォルダーを、Chromeの拡張機能画面で読み込む。Connectorだけを取得する場合は同じReleaseの `gbf-helper-connector-<version>.zip` を使う。どちらにも自作のAF表示画像が含まれる。[Connectorの初回設定](../../apps/connector/README.md)・[手持ちや編成への取り込み](../../user/README.md#レコーダーの一時フォルダーから整理する)

## 開発リポジトリで使う（Windows x64）

リポジトリ直下がプラグインのルート。Windows版Node.js 26.15.1・pnpm 12.30.1とPowerShellで、次のコマンドをルートから実行する。初回準備で配布版と同じ `runtime/node.exe` と `dist/` がそろう。

```powershell
pnpm.cmd install --frozen-lockfile
./scripts/release/prepare-runtime.ps1
pnpm.cmd run build
./runtime/node.exe tools/notices.mjs "正式サービス開始"
```

利用者向けスキルに載せるパスやコマンドは、この状態のリポジトリでそのまま試せる。ナレッジや告知の編集は次回起動時に参照できる。計算機のTypeScriptを編集したときは `pnpm.cmd run build` で再コンパイルする。

## 配布ZIPの作成と新規インストールの検証

開発リポジトリのルートで実行する。パッケージ作成にはGitとtar.exeも使う。

```powershell
./scripts/release/build.ps1
```

成果物は `artifacts/codex/<version>/` 内の一式ZIPとConnector単体ZIP。再ビルド時は `-OutputDirectory` に新しいディレクトリを指定できる。ビルドは固定した公式Node.jsのZIPとSHA-256を照合し、ライセンスを同梱する。事前取得済みのZIPは `-NodeArchive` で指定できる。プレイヤーに配るデータはGit管理下のナレッジ・告知・カタログ等から選ぶ。Connectorの画像は管理者が配布可能と確認したファイルをリストで指定し、内容のハッシュが一致したものを収録する。

検証スクリプトはZIPを一時フォルダーに展開し、専用の空のCodex設定にプラグインをインストールする。実際のCodexネイティブ実行ファイルを `-CodexExe` に渡す。npm版Codexでは、Codexのプラットフォーム別パッケージにある `codex.exe` を指定する。

```powershell
./scripts/release/verify.ps1 -Archive <配布ZIP> -CodexExe <codex.exeのパス>
```

検証では、CodexのアプリサーバーからMCPを呼び出し、ラカム加入の出典・確度、告知検索、合成編成の変換、武器差し替え前後の通常攻撃、WebとMCPの結果一致を調べる。ランタイムは配布物内のものを使う。テスト用の市場・設定は最後に表示する一時フォルダーに残る。

## GitHub Release の公開

[Git Flowの運用方針](../../CONTRIBUTING.md#-ブランチとリリース)に従い、通常版は `develop` から `release/<version>`、緊急修正版は `master` から `hotfix/<version>` を作成する。そのブランチで `.codex-plugin/plugin.json` の `version` を配布バージョンに設定し、`master` 宛てにリリースPRを開く。既存タグと同じ版や、現在のリリースブランチ以下の版はPRの検証でエラーになる。

`Verify Windows plugin` はWindowsでテスト、配布ZIPのビルド、空のCodex環境へのインストール、MCP・CLI・Web計算機の動作確認を行う。`develop` へのpushでも検証を実行する。`master` はPRと検証を必須とし、第三者の承認数は0とする。検証済みの `release/*` または `hotfix/*` のコミットをFast-forwardのみで取り込む。PRの検証時とSHAが異なる場合は再検証する。ブランチ保護とFast-forwardを両立できない場合は公開を止め、管理者に相談する。保護の回避や別方式での統合は行わない。

公開時の変更は上記の運用方針に沿って `develop` にも反映する。

マージ後のActionsは `master` の実際のコミットで再度ビルドと検証を行い、合格したZIPを引き継ぐ。そのコミットに `v<version>` タグを付け、ZIPを添付したGitHub Releaseを公開する。例として `0.2.0` の添付名は `gbf-helper-0.2.0-win-x64.zip` と `gbf-helper-connector-0.2.0.zip`。`v0.x.x` はすべてプレリリースとし、`v1.0.0` を初回の正式版とする。それ以降も `-beta.1` や `-rc.1` などの識別子付きはプレリリースとする。公開文は `docs/releases/v<version>.md` があればその内容を使い、なければ自動生成する。

失敗時はActionsの該当runを確認し、一時的な障害は同じrunを再実行する。公開途中のドラフトは同じタグで再開する。別コミットの既存タグはエラーとして扱い、公開済みのReleaseとZIPは上書きしない。
