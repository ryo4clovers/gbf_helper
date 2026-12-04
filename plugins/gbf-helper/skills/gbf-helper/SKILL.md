---
name: gbf-helper
description: グラブルの人物・物語・開催履歴・装備やゲーム仕様の質問、ユーザー提供編成の解析、通常攻撃の比較、ローカル計算画面の起動に使う。
---

# GBF Helper

このファイルから2階層上がインストール済みプラグインのルート。以下の相対パスはそのルートを基準とする。MCPのツール名にはホスト側の接頭辞が付く場合がある。

- 人物・仕様は `search_characters`、`search_mechanics` 等で候補を絞り、対応する詳細と `knowledge/` 内の記事で出典・確認時点・確度を確認する。人物とプレイアブル版を区別する。第2章までのラカム加入の経緯は `knowledge/mechanics/new-player-tutorial.md` の該当場面を参照する。出典を添え、下書きや観測外の条件、ユーザーの進行度を尊重する。
- 過去の告知は同梱の `docs/history/notice-archive/` が一次資料の記録。タイトル検索は `runtime/node.exe tools/notices.mjs "検索語"`。結果の年別ファイルとIDから本文・開催期間を確認し、記事の出典リンクと公開日時を示す。
- ユーザーが指定したローカルのゲーム編成JSONは `runtime/node.exe tools/convert-deck.mjs "ファイルの絶対パス"` で計算用の編成に変換する。アカウント情報・所持個体ID・受信本文を回答に載せない。ゲームAPIにはアクセスしない。
- 通常攻撃の比較は `calculate_normal_attack_damage` を使う。入力例は `mcp-server/examples/normal-attack-request.v1.json`。同じ敵・強化・乱数条件で元の編成と変更候補を計算し、差とモデルの対応範囲を説明する。
- 画面で検証する依頼なら、同梱の `runtime/node.exe mcp-server/dist/webServer.js` を起動し、表示されたループバックURLを案内する。WebとMCPは同じ計算処理を使う。
