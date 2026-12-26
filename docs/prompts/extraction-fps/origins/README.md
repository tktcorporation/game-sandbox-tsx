# 初期の依頼文と観察メモ

ここは、どの試作から何を引き継いだかをたどるための保存版。今回の制作中に以前の配布物からMarkdownを取り出し、行末の空白と末尾の改行を整理した。Gitに取り込んだ順は制作順と異なる。新しい試作に使う本文は[01と02](../README.md)で更新する。

|制作順|保存したファイル|引き継いだ問い|
|---|---|---|
|1|[汎用マップ開発指示書](FPS_MAP_PROMPT.md) と対象別の追記 [DUSK](DUSK.md)・[RINGFALL](RINGFALL.md)|目標へ届く時間が同じでも、地形を覚えた人が先に倒したい相手を選べるか。第3節付近に観察先のURLを収録|
|2|[4枚の構想画を読むためのメモ](MAP_NOTES.md)|階段の一段目、橋の下、船腹の出口で、どこなら進路を選び直せるか|
|3|霧沢製紙専用線の[平面と断面](KIRISAWA_PLAN.md)・[検証記録](KIRISAWA_TESTS.md)|速い帰り道を一度発見したあと、別の道を試す理由が残るか|
|4|Gitの `8e9c47b9` で分けた[空間](../01-visuals-map.md)と[ゲームシステム](../02-concept-systems.md)|地形を直した効果と、敵や道具を直した効果を別々に測れるか|
|5|[潮待ちの試験](../trials/shio/README.md)|同じ魚市場で投げる方向や戻る時間だけを変えると、帰り道のリスクも変わるか|

出典は順に `FPS_MAP_BLENDER_KIT.zip` の指示書、`FPS_Map_Concepts.zip` の `MAP_NOTES.md`、`Kirisawa_Kit.zip` の `PLAN.md` と `TESTS.md`。以下には同じ配布物から図版と検査に必要な生成元を取り出した。旧版のゲーム本体は元のキットにある。記録に登場する環境、時刻、ファイル名、未確認項目はそれぞれの当時のもの。外部URLの内容は今回一括で再検証していない。採用時は[資料の手順](../REFERENCES.md)に沿って再確認する。

## 絵から比較へ

以下の構想画は各試作のために生成したもの。写真や実際のプレイ映像とは区別する。いずれも元キットの画像ファイルをそのまま保存した。[画像の検査値](images.sha256)はこのフォルダで `sha256sum -c images.sha256`。

|どこに立つか|構想画|試すこと|
|---|---|---|
|逆潮放水路の一番下の段|[目線](concepts/01_DUSK_PressureHall.png)|階段と橋の下で最初に戦う機体が変わるか|
|白礁解体港の船腹|[目線](concepts/02_RINGFALL_WhiteReef.png)|乗るときに見えたスクリューを、降りたときの遮蔽として使えるか|
|夕凪坂の魚屋前|[目線](concepts/03_DUSK_YunagiSlope.png)・[俯瞰](concepts/04_DUSK_YunagiSlope_Overview.png)|階段を上がる前の一枚で、坂、店内、ホームに行く理由が読めるか|
|霧沢の守衛所|[目線](kirisawa/gate.png)・[俯瞰](kirisawa/yard_overview.png)|当時のゲームの[入口](kirisawa/gate.jpg)・[全体](kirisawa/over.jpg)で、貨車に隠れる場所と建物の関係を見比べる。構図や実寸は一致しない|

## 柱を動かす教材の再試験

[元の使い方と4つの視点](BLENDER_METHOD.md)も収録。現在は出力先を引数で指定できる。リポジトリのルートから次を実行する。既存の出力があれば別名を選ぶ。検査はルートにあるThree.jsとDUSKの移動・視線処理を読み込む。DUSKのソースや保存データは変更しない。

```sh
lab=docs/prompts/extraction-fps/origins/lab
out=shio/build/lab-initial
blender -b --factory-startup --python-exit-code 1 --python "$lab/build.py" -- "$out"
node "$lab/check.mjs" . "$out"
python3 "$lab/roundtrip.py" . "$out"
node dusk/tests/upper.mjs
```

Blender 4.3.2、Node.js 24で再実行し、[視線と歩行](lab/results.json)、[左へ1m動かして復元](lab/roundtrip.json)、[DUSK上段の12配置](lab/dusk-run.txt)の全出力を当時のログと照合。一致した。モデルは再生成するため、書き出しバイナリを重複して保存していない。

## 霧沢の再試験

元キットの判定と地形だけを [sim.mjs](kirisawa/sim.mjs) と [level.json](kirisawa/level.json) として収録。[検査用の入力](kirisawa/flank.mjs) は参照先をこのフォルダに移し、0〜7秒の出発待ちを追加した。Node.js 24で `node docs/prompts/extraction-fps/origins/kirisawa/flank.mjs` を実行すると、出発直後の5通りと追加の4経路 × 8条件を検査する。プレイヤーの座標は飛ばさない。[出力](kirisawa/results.txt) の後半は生還時の残り体力で、ハイフンは未帰還。車の判定がない状態と同じ移動先での違いを確かめる。
