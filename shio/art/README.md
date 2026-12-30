# 無線室の前で、魚箱を1m動かす

角を削ったら、無線基板を持って帰る抜け道になるか。その道からこちらを撃たれるようにもなるか。まず一つの魚箱で比べる。

|元の位置|右へ1m|
|---|---|
|![照準が魚箱の側面](../../docs/prompts/extraction-fps/trials/shio/screens/edition-before.jpg)|![同じ照準で警備機が見える](../../docs/prompts/extraction-fps/trials/shio/screens/shift-before.jpg)|
|[一発後](../../docs/prompts/extraction-fps/trials/shio/screens/edition-after.jpg)　魚箱で止まる。こちらは発見されない|[一発後](../../docs/prompts/extraction-fps/trials/shio/screens/shift-after.jpg)　30ダメージ。同時にこちらも見つかる|

ゲーム内の同じ視点に一機を置いた比較。実戦では敵も動くので、この位置の安全は保証されない。製品は左の配置。ここで一手分の遮蔽を残し、通り抜けは東の製氷所の手すりで試した。[手すりを選んだときの記録](../../docs/prompts/extraction-fps/trials/shio/README.md)。

## 動かして遊ぶ

Blender 4.3.2、Node.js 24、POSIXシェルで確認。ゲームを遊ぶだけなら付属のHTMLを開く。以下のコマンドは `shio/` で実行する。

1. `npm ci --ignore-scripts --no-audit` でビルドの依存を入れる。
2. 配布した `Shiomachi_Edit.blend` を開く。手元で作る場合は `sh art/generate.sh build/desk desk` を実行して `build/desk/Shio.blend` を使う。Blenderファイルに埋め込まれたスクリプトの許可は不要。通常版の `Shiomachi.blend` は観察用。
3. オブジェクトモードで `MOVE_X` が選択されている。3Dビュー上で **G → X → 1 → Enter**。座標は X = −10.6 → −9.6 m。別名で `right.blend` に保存する。開いたときの位置から戻すには G → X → −1 → Enter を使う。
4. 例の入力パスを保存先に合わせて実行。出力は毎回新しいフォルダを指定する。

```sh
sh art/from-blender.sh ./right.blend build/try01
diff -u data/placement.json build/try01/placement.json
```

5. `build/try01/Shiomachi.html` で「敵のいない港を歩く」を選び、無線室の南東で通れる幅を確認。次は出撃して、基板を取った後に背後を守れるか試す。試遊メモには巡回、道具、体力、魚箱のXの値を残す。

この作業ファイルから読んでいるのは魚箱一組の原点のX座標だけ。有効範囲は −11.6 〜 −9.6 m。Y = 31.5、Z = 0、回転なし、原寸。ほかの形状の編集は無視される。保存直後のガイドと焼き込んだ光は移動前のまま。コマンドが配置の差分 `placement.json` を取り出し、地形 `harbor.glb`、判定 `level.json`、光、ガイド、確認用 `Shio.blend`、遊べるHTMLを作り直す。既存の出力先は拒否する。生成途中で失敗したときも別名でやり直せる。

## 港全体を観察する

標準ファイルは `sh art/generate.sh build/look01` で生成できる。**generate.sh は同じフォルダの生成物を上書きする**。手で直したものは別名保存。`npm run art` は `data/` の配布用GLBと判定も更新するので、比較中は使わない。

- `01 Street` は出発点、`02 Mezzanine` は渡り廊下、`03 Bay` は海側から来た道を見るカメラ。`04 Plan` は真上。シーンのカメラを切り替えてテンキー0で確認する。
- ソリッド表示の色を「属性」にし、オーバーレイを有効にする。アウトライナーで `00 Guides - toggle eye` を表示。`01 - Interactions` に開始時の目、回収品5個と出口2か所。`02 - Patrol goals` は8機の巡回目標を結ぶ。実際に通る線は警戒と経路探索で変わる。
- `03 - Body volumes` と `04 - Extra sight blockers` はそれぞれの目も開く。前者は体を止める形状と階段の斜面、後者は追加の遮蔽。手すりの細い棒など、通行と射線で扱いが違うものがある。ガイドはゲームのメッシュには出さない。
- 単位は1m。陸から海を向いてXが右、Yが海、Zが上。ゲーム内の計算も同じ。Three.jsの座標だけ `(x, z, -y)`。文字、水面、雲、可動物、警備機、武器、照明の仕上げはブラウザが担当。

## 生成元を直す

|目的|正本|
|---|---|
|地形、通路、斜面、当たりと射線|`layout.py`、`harbor.py`、`../data/placement.json`|
|巡回目標|`../data/patrols.json`。実行時の探索は `../src/path.js`|
|外装、内装、車両、岸壁など|`finish.py`、`bay.py`、`interiors.py`、`yard.py`、`berth.py`|
|頂点ごとの遮蔽、朝日、灯り|`irradiance.py`|
|案内用の線と作業用ファイル|`guides.py`、`desk.py`、`read_stack.py`|

`study A` は連続した手すり、`study` は手すりに切れ目のある形、`study shift` はそこから右に魚箱を1m動かす試験。`shift` は基準X = −10.6 m用。製品として別の値を採用する場合は、変更前後の位置を固定した比較を別に保ち、経路と入力の記録への影響を確認してから正本、テスト、観測記録を一緒に更新する。

## 同じ比較を再現する

```sh
npm run test:art
npm run test:desk
# Trial folder の行に表示された実際のパスを使う
node tests/desk-view.mjs build/placement.XXXXXX
```

`test:desk` はBlenderで作業ファイルを開いてXを +1 m、保存し直した版から −1 m。双方を再生成し、元位置で配布用の配置、地形、判定、HTMLのバイト列が一致することを検査。範囲外移動と上書き拒否も試す。手によるキー入力ではなくBlenderのオブジェクト変換を使う。最後のコマンドはカメラを固定したChromiumで照準アシストを外し、Fで一発撃つ。

|試したもの|元の位置|+1m|戻した後|
|---|---:|---:|---:|
|GLBで最初に当たった面のY|30.540|区間内になし|30.540|
|88刻み前進後の体のY|30.260|32.680|30.260|
|警備機の検知 / 1発の命中|なし / 0|あり / 1|なし / 0|
|機体の経路の節点数|13|17|13|

始点 (−11.26, 29.70)、終点 (−11.26, 32.80)。面の照合は高さ1.50mで行い、射撃試験は機体のセンサーに合わせた実際の目線。経路の節点数は距離や危険度の点数には使わない。[再生成のログ](../../docs/prompts/extraction-fps/trials/shio/measurements/desk.txt) と [ブラウザの観測値](../../docs/prompts/extraction-fps/trials/shio/measurements/stack-shot.json)。
