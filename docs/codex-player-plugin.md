# Codex用GBF Helper試作版

## 初回導入（Windows x64）

プラグイン対応のCodexを用意し、配布ZIPを任意の常設フォルダーに展開する。以下は展開先で実行する。利用者側のビルドやnpmによる依存関係の導入は不要。

```powershell
codex plugin marketplace add .
codex plugin add gbf-helper@gbf-helper-players
codex plugin list --marketplace gbf-helper-players
```

新しいチャットで「GBF Helperで、第2章までの情報からラカムが協力した理由を教えて。出典も示して」と質問する。告知は「正式サービス開始の告知日と出典は？」、計算は「同梱の通常攻撃入力例を基準に、2枠目の武器を外した場合と比較して」で試せる。「GBF Helperの計算画面を開いて」と頼めば同梱のローカルWebサーバーを使える。編成解析は利用者が明示したJSONを対象にする。

この試作はローカルマーケットプレイスとして導入する。展開先は登録後も保持する。GitHubリリースへの自動更新は今後の配布工程で扱う。

## 開発者による再ビルドと検証

このリポジトリのルートで実行する。ビルド側ではWindows版Node.js/npm、Git、PowerShell、tar.exeを使う。

```powershell
npm.cmd ci --prefix mcp-server
./scripts/codex-plugin/build.ps1
```

成果物は `artifacts/codex/<version>/gbf-helper-<version>-win-x64.zip`。再ビルド時は `-OutputDirectory` に新しいディレクトリを指定できる。ビルドは固定した公式Node.jsのZIPとSHA-256を照合し、ライセンスを同梱する。事前取得済みのZIPは `-NodeArchive` で指定できる。プレイヤーに配るデータはGit管理下のナレッジ・告知・カタログ等から選ぶ。ローカルの記録、任意の画像、開発者用収集スキルは配布対象外。

検証スクリプトはZIPを一時フォルダーに展開し、専用の空のCodex設定にプラグインをインストールする。実際のCodexネイティブ実行ファイルを `-CodexExe` に渡す。npm版Codexでは、Codexのプラットフォーム別パッケージにある `codex.exe` を指定する。

```powershell
./scripts/codex-plugin/verify.ps1 -Archive <配布ZIP> -CodexExe <codex.exeのパス>
```

検証では、CodexのアプリサーバーからMCPを呼び出し、ラカム加入の出典・確度、告知検索、合成編成の変換、武器差し替え前後の通常攻撃、WebとMCPの結果一致を調べる。ランタイムは配布物内のものを使う。テスト用の市場・設定は最後に表示する一時フォルダーに残る。
