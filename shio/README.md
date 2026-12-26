# 潮待ち｜汐見魚市場

![汐見魚市場の出発地点](../docs/prompts/extraction-fps/trials/shio/screens/market.jpg)

左の競り場で台帳を拾った。背後には搬出車。目の前で製氷機がうなり始め、道路の先に黄色い階段が見える。今なら足音が紛れる。台帳だけで引き上げるか、上階の起動リレーも取りに行くか。

雨上がりの魚市場を舞台にした、一人用のブラウザ脱出FPS。[ビジュアル・マップ](../docs/prompts/extraction-fps/01-visuals-map.md) と [ゲームシステム・コンセプト](../docs/prompts/extraction-fps/02-concept-systems.md) を組み合わせた、独立した試作です。DUSK、RINGFALLの対戦や口座、セーブは使いません。

## 遊ぶ

配布版の **Shiomachi.html** に本体、地形、音、スタイルが入っています。ダウンロードして最近のChromeまたはEdgeで開いてください。デスクトップとマウスを推奨。WebGL 2、gzipのDecompressionStream、JavaScriptが必要です。添付のプレビューアや管理端末でHTMLを実行できない場合は、展開したフォルダで `python3 -m http.server 8080 --bind 127.0.0.1` を起動し、同じPCから [http://127.0.0.1:8080/Shiomachi.html](http://127.0.0.1:8080/Shiomachi.html) を開けます。

- **出撃する** を押すと港で操作開始。黄色いケースに近寄り、Eを長押し。近くの搬出車か、海側の桟橋で再度長押しして生還。一品で成功です。倒れるか撤退すると、今回まだ運び出せていない品を失います。敵の全滅や時間内の全回収は求めません。
- **敵のいない港を歩く** では同じ地形、階段、室内を確認できます。回収、戦闘、記録はありません。中断から散策を終えます。
- 先にゲーム内の地図を開く必要はありません。困ったら **M** で現在地と出口を確認。地図と一時停止中は敵も時計も止まります。

### 操作

|行動|PC|タッチ（横向き推奨）|
|---|---|---|
|移動・走る|WASD、前進しながらShift|左側をドラッグ、前へ大きく倒すと走る|
|見る|マウス。固定できないときはドラッグまたは矢印キー|右側をドラッグ|
|狙う・撃つ|右ボタンを押し続ける、左ボタンまたはFで連射|照準をタップ、射撃を押しながら視点調整|
|再装填|R。空で自動装填|右下の弾数をタップ|
|跳ぶ・低くなる|Space、Cまたは左Ctrl。走ってから低くなると滑走|跳ぶ・低姿勢|
|回収・搬出|対象のそばでE長押し。撃つと中断|回収・搬出を長押し|
|持ち込んだ道具|Q|道具をタップ|
|現在地・中断|M、Esc|右上の地図・一時停止|
|振り返る|戦果からM、時刻は矢印またはクリック|今回の足取り→時刻か地図の印をタップ|

初期の照準アシストは強。設定で標準、オフも選べます。感度、画質、音量、カメラの揺れも調整できます。ポインター固定が許可されなければ、ドラッグとFを併用してください。タブを離れると中断します。音声はユーザー操作後に開始します。

## 二戦目に試すこと

- **音を使う**。出撃3秒後から6秒間、その後は15秒周期で、中央の道と製氷所の一部で足音が紛れます。蒸気とゲージが合図。銃声は届き、正面に出れば見つかります。
- **狙いを外す**。警備機の赤い線が黄色になると射撃地点が決まります。最後の0.38秒で切り返すか、壁や魚箱を挟む。監視機は初弾から、巡回機は追っている間の2発目から直進を先読みします。小型の追跡機は距離を詰めます。
- **一つだけ持ち込む**。救急キットは体力を55回復。0.65秒かかり、撃つと中断します。初生還後にはデコイも選べます。こちらが見つかる前に、向かう道から外して投げてみてください。3回の音に反応した機体はその方向に注意を向けます。次に同じ道を通るとき、そこに敵が残ることもあります。
- **上階から降りる**。製氷所2階の渡り廊下には、手すりが途切れる場所があります。海まで進むか、冷却器の陰へ下りて引き返すかを途中で変えられます。

|回収品|場所|点|
|---|---|---:|
|水揚げ台帳|競り場の売台|1|
|起動リレー|製氷所 2F|2|
|冷却セル|製氷所 1F|2|
|信号弾|クレーンの奥|1|
|無線基板|無線室|4|

リレー、セル、基板を持ち帰ると港の灯台が復旧します。複数の出撃に分けて構いません。一戦の最高は10点。次の出撃では巡回の開始位置が変わります。未帰還からの「再挑戦」は同じ巡回です。

### 自分の一戦を資料にする

戦果 → **今回の足取り** で、初めて敵に見つかった地点、初被弾、回収、道具、最後の位置を選べます。白線は回収前、金線は回収後、破線は上階。向きは自分の照準です。出ていない出来事や敵の軌跡は補いません。

調べたい時点で「試遊メモを保存」。[プロンプトの閲覧ページ](../docs/prompts/extraction-fps/README.md) の「対象の作品や今回の条件を追加する」から、保存したMarkdownを開きます。一戦の記録と自分の観察を分け、次の開発指示を作れます。[メモから帰り道を変えた実例](../docs/prompts/extraction-fps/trials/shio/FIELD-NOTES.md)。

履歴は同じブラウザの `localStorage`（`shiomachi.1`）に直近12件、回収済みの品、最高点、道具、設定などを保存します。**足取りの詳細は今の戦果だけ**で、再出撃、港への帰還や再読込で消えます。出撃中の途中保存やサーバー同期はありません。保存を拒否された場合はページ内で遊べます。「保存を再試行」で回復を確認してください。開くURLや端末が変わると保存先が変わります。

## ソースから動かす

このフォルダ内で実行します。Node.js 24.19で動作確認。依存は正確なバージョンで固定。`min-release-age` に対応するnpm 11.10以降を推奨します。配布版の起動にNode.jsやBlenderは不要です。

```sh
npm ci --ignore-scripts --no-audit
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory build
```

[http://127.0.0.1:8080/Shiomachi.html](http://127.0.0.1:8080/Shiomachi.html) で遊べます。親リポジトリのVite用入口は `/shio/`。単体のHTMLはローカルのCSSとスクリプト、GLBを圧縮して同梱し、外部ファイルを読み込みません。`build/Test.html` は動作確認用です。公開版と混ぜないでください。

## 作る

1. [制作と検証の記録](../docs/prompts/extraction-fps/trials/shio/README.md)で平面・断面、手すりの比較、警備機とデコイの調整をたどれます。
2. [Blenderで魚箱を動かす](art/README.md)。生成元は `art/layout.py` 、`data/placement.json` と `data/patrols.json`。地形を再生成するときは新しい出力先を指定します。
3. [プレイテストの記録](../docs/prompts/extraction-fps/trials/shio/PLAYTEST.md)で入力、映像、端末サイズ、負荷と限界を確認できます。[素材・ライセンス](LICENSES.md)。

|変更するもの|入口|
|---|---|
|移動、カメラの高さ、段差、当たり判定|`src/physics.js` の `BODY`、`MOVE`、`src/view.js`|
|回収、射撃、道具、警備機ごとの調整値|`src/tuning.js`、`src/simulation.js`|
|視認、聴覚、追跡、経路|`src/guards.js`、`src/path.js`、`data/patrols.json`|
|街、明け方の空、路面、照明|`src/world.js`、`src/daybreak.js`、`src/harbor-lights.js`|
|手・装備・警備機、照準、操作、効果音|`src/actors.js`、`src/coating.js`、`src/hud.js`、`src/controls.js`、`src/sound.js`|
|進行、記録、地図|`src/main.js`、`src/panels.js`、`src/locker.js`、`src/trail.js`、`src/chart.js`|

### 検証

```sh
npm test                 # ルール、地形、操作、精算、記録
npm run test:routes      # 経路448、道具320、追いエイム144、帰り道96
node tests/archive.mjs   # 保存した3,043刻みの入力で桟橋まで再現
npm run test:art         # Blenderでの生成・再読込と判定の照合
npm run test:desk        # Blenderの作業コピーで魚箱を動かし、戻す
npm run test:browser     # Chromium、実際のキーとマウス、タッチ、レイアウト
npm run test:notes       # 足取り、ダウンロード、再挑戦
npm run test:release     # 外部の読込を遮断した単体版
node tests/http.mjs      # Viteが入った親リポジトリ内で /shio/ を検査
```

ブラウザ試験は `CHROME` 環境変数または `/usr/bin/chromium` のChromiumを使用。ブラウザ・Blenderの一部の検査にはPOSIXシェルを使います。Vite、親リポジトリのWorker、API、外部アカウントは単体版のビルドには不要です。

## 次の版を残す

変更したい判断を一つ選び、試遊メモと変更前後の画面を `docs/prompts/extraction-fps/trials/` に残します。共通の手順は [REFERENCES.md](../docs/prompts/extraction-fps/REFERENCES.md) で更新します。プロンプトを変更した理由を追うにはリポジトリのルートで `git log -p -- docs/prompts/extraction-fps/01-visuals-map.md` などを使えます。

元のGitリポジトリで変更をコミットしたら、`shio/` から `python3 pack.py build/delivery01`。Python 3、Pandoc、Blender 4.3.2と上記のNode依存が必要です。新しい出力先へ本体、Blenderの2版、閲覧ページ、正本と試験資料を含む `Shiomachi_Kit.zip` を出します。`build/` 内の過去の実験や `node_modules/` は含みません。生成した地形と判定がGitの版から変わった場合は停止します。

今回の差分用 `Shiomachi.bundle` は親コミット `bdde3341cd13953f469ae667685a87c1a5ab5f51` がある元リポジトリで使います。展開用ZIPとは別配布です。以下はローカルの空いている名前へ読み、現在の作業ツリーを変えずに確認する例です。

```sh
git bundle verify /path/to/Shiomachi.bundle
git fetch /path/to/Shiomachi.bundle refs/heads/codex/shio-fps:refs/heads/review/shio-fps
git log --oneline bdde3341..review/shio-fps
```
