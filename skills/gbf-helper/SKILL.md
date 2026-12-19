---
name: gbf-helper
description: グラブルの人物・物語・開催履歴・ゲーム仕様の質問、攻略メモや手持ちを引き継ぐ相談、編成の保存・解析、通常攻撃の比較、計算機の起動や画像データの導入、ナレッジの訂正報告に使う。
---

# GBF Helper

このファイルから2階層上がインストール済みプラグインのルート。以下の相対パスはそのルートを基準とする。MCPのツール名にはホスト側の接頭辞が付く場合がある。

前回の続き、手持ちに基づく相談、個人データの保存には [Windowsの保存手順](../../user/README.md) を使う。実体は `%LOCALAPPDATA%\GBFHelper\user\` にある。読み取り時はフォルダーを作らず、保存を依頼されたときに必要なファイルだけを作成・更新する。

ユーザーが画像データを希望したら、[Googleドライブからの画像導入](../../user/README.md#googleドライブから画像を導入する)に従う。管理者の公開配布元から希望範囲を一時フォルダーにダウンロードし、同梱ツールで配置して件数と保存先を報告する。通常の計算・起動・画像欠損を取得のきっかけにしない。

「今開いた編成」「レコーダーの最新記録」などの相談では、同手順の「レコーダーの一時フォルダーから整理する」に従い、URLパスに対応するJSON（例: `weapon/list/1.json`）を更新日時とともに確認する。確認できた所持情報または変換済み編成だけを個人データに反映する。

- 人物・仕様は `search_characters`、`search_mechanics` 等で候補を絞り、対応する詳細と `knowledge/` 内の記事で出典・確認時点・確度を確認する。人物とプレイアブル版を区別する。第2章までのラカム加入の経緯は `knowledge/mechanics/new-player-tutorial.md` の該当場面を参照する。出典を添え、下書きや観測外の条件、ユーザーの進行度を尊重する。
- 過去の告知は同梱の `docs/history/notice-archive/` が一次資料の記録。タイトル検索は `runtime/node.exe tools/notices.mjs "検索語"`。結果の年別ファイルとIDから本文・開催期間を確認し、記事の出典リンクと公開日時を示す。
- ユーザーが指定したローカルのゲーム編成JSONは `runtime/node.exe tools/convert-deck.mjs "ファイルの絶対パス"` で計算用の編成に変換する。アカウント情報・所持個体ID・受信本文を回答に載せない。ゲームAPIにはアクセスしない。
- 通常攻撃の比較は `calculate_normal_attack_damage` を使う。入力例は `mcp-server/examples/normal-attack-request.v1.json`。同じ敵・強化・乱数条件で元の編成と変更候補を計算し、差とモデルの対応範囲を説明する。
- 画面で検証する依頼なら、同梱の `runtime/node.exe mcp-server/dist/webServer.js` を起動し、表示されたループバックURLを案内する。WebとMCPは同じ計算処理を使う。

## ナレッジの訂正報告

利用者から公開報告を依頼されたら、対象記事のIDまたは配布版でのパス、現行の記述、訂正案、確認日と根拠を短くまとめる。実測なら再現に必要な条件だけを記し、推測には未確認と明記する。公開本文には会話履歴、所持一覧、プレイヤーID、所持個体ID、生の受信JSONやローカル絶対パスを含めない。

報告先は [GBF Helper の GitHub Issues](https://github.com/ryo4clovers/gbf_helper/issues)。既報を検索し、同内容ならそのURLを案内する。新規なら利用者が許可した公開範囲で、利用できるGitHub連携からIssueを作成してURLを返す。投稿手段が使えない場合は、貼り付け用の件名・本文と [新規Issue画面](https://github.com/ryo4clovers/gbf_helper/issues/new) を渡す。
