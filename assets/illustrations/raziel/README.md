# ラジエルのデフォルメ素材

[元絵](../raziel-chibi.png)をもとに生成した透過PNGと、Codex用のペット素材です。表情や羽の動きには髪や衣装も含まれます。各PNGを1枚ずつ切り替えて使えます。

| 喜 | 怒 | 哀 | 楽 |
| --- | --- | --- | --- |
| ![喜](expressions/joy.png) | ![怒](expressions/anger.png) | ![哀](expressions/sadness.png) | ![楽](expressions/laughter.png) |
| 驚き | 困惑 | ドヤ顔 | 照れ |
| ![驚き](expressions/surprise.png) | ![困惑](expressions/confusion.png) | ![ドヤ顔](expressions/smug.png) | ![照れ](expressions/blush.png) |

## ペット

![待機モーションの見本](animations/idle-preview.gif)

[pet](pet/) 内の pet.json と spritesheet.webp を一緒に使います。シートは v1 形式で、192 × 208 px のコマを横8列、縦9行に配置しています。

待機中は元絵の間に[羽を上げて目を閉じた姿](animations/wings-up-eyes-closed.png)と[羽を下ろした姿](animations/wings-down.png)を挟みます。GIFの再生速度は見本用です。[まばたき追加前のシート](animations/spritesheet-before-blink.webp)も比較用に残しています。
