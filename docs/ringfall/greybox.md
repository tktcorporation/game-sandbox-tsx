# グレーボックスでマップ全体を組み直す案

見た目の磨き（崖の層、光、密度）はいったん置き、地形と配置そのものを組み直す。軸は「探索しがい」：寄り道したくなる地形、遠くから見える目印と隠れた場所、高低差、見つけ物を置ける所。ボスは考えない。地域の境は絞らず、広く歩いて渡れる。地域が開く順は境の狭さではなく、野営地や根づいた拠点からの距離で決まる（[#389](https://github.com/tktcorporation/game-sandbox-tsx/pull/389) 根づく時間）。

案は3つ。どれも島の形と4地域の並び（南にダム湖、西に発射場、東に機械都市、北に港湾）は同じで、拠点の間の地面だけが違う。今の21拠点は建物ごと運び込んだ。描いたのは `scripts/ringfall-greybox.ts`（`npx tsx scripts/ringfall-greybox.ts [now hills ring steps]`、Chromium で1分ほど。`MEASURE_ONLY=1` で数字だけ数秒）。

## 前例から借りる考え方

地図も名前も絵も借りない。考え方だけ。

- 目印は一つでなく、違う方へ引っぱるものを複数。BotW の試遊では大半が本筋を進み、2割ほどが寄り道した。画面に塔が1、2本、小さな目印がたくさん。[idbrii のメモ](https://gist.github.com/idbrii/e39fe96279aa1670319bfa521d907399)、[GMTK](https://gmtk.substack.com/p/how-nintendo-solved-zeldas-open-world)
- 大きさの違う「三角」を三段に。大きい物は目印、中くらいは向こう側を隠し、小さい物は歩く調子を作る。[Radiator Blog](https://www.blog.radiator.debacle.us/2017/10/open-world-level-design-spatial.html)
- 40秒ごとに何かが見えてくる。2分何もないと退屈になる。走って 7.6 m/s なら 300 m ほど。[MY.GAMES](https://medium.com/my-games-company/how-to-make-an-exciting-open-world-the-pois-diversity-rule-90de6d748eac)
- 道は曲がり、目的地への道は二つ以上。[Game Developer: BotW](https://gamedeveloper.com/design/breath-of-the-wild-open-world-analysis-gravity-to-go-forward)
- 地域ごとに一つ、背が高く形の変わった目印（ディズニーの「ウィーニー」）。[Above the Garage](https://www.above-the-garage.com/wienies/)
- 目的地の印は画面でなく世界の中に。[ESPN: Ghost of Tsushima](https://www.espn.com/esports/story/_/id/29524519/how-made-world-ghost-tsushima)
- 最初の眺めで遠くを見せ、隠れた層はあとから。[PC Gamer: Elden Ring](https://www.pcgamer.com/au/elden-rings-smartest-trick-is-scale/)
- 変わった形が隠し物の合図になる（コログ）。[GamesRadar](https://www.gamesradar.com/zelda-breath-of-the-wild-has-a-ridiculous-amount-of-korok-seeds-because-you-were-never-meant-to-find-them-all)
- 危なさと見返りを釣り合わせる。[Arc Raiders](https://arcraiders.com/news/risk-and-reward-blog)
- 浅く渡れる所を多く、高みは身をさらす。[PC Gamer: Hunt 1896](https://pcgamer.com/games/this-is-the-most-polished-map-we-ve-ever-shipped-hunt-showdown-1896-director-goes-deep-on-hunt-s-first-new-map-in-3-years)
- 長い見通しは大きな物で切る。[EA: Olympus](https://ea.com/games/apex-legends/news/olympus-map-update)

密度の目安：Hunt の敷地はおよそ 16 か所／km²、BotW の祠はおよそ 6 か所／km²。

## 上空から

左上が今、右上が案1、左下が案2、右下が案3。紫は「道から 250 m 以内なのに、どの道からも見えない地面」（隠れた場所）、青緑の菱形は寄り道の見つけ物（小さな廃墟）、桃色の星は遠くから見える目印、白い三角は見晴らし。

![上空図](img/greybox/sheet-top.jpg)

- **案1 起伏の島**：丘と涸れ川で地面を波打たせ、真ん中に錨の塔。丘の上に見つけ物、涸れ川の底に隠れた道。
- **案2 落ちた環**：島を斜めに横切る環の残骸。高さ 20 m の桁が倒れ、折れ、もたれかかり、下をくぐれる。落ちた所にくぼみ。世界の由来がそのまま目印になる。
- **案3 段々の台地**：発射場は高い台地、機械都市は段丘、真ん中に高台。縁は崖で、坂が200 m おきにある。

## 一人称で

見晴らしから（いちばん高い所から、下を見る向きで）。

![見晴らし](img/greybox/sheet-look.jpg)

ダム湖から港湾へ、地域の境で。

![地域の境](img/greybox/sheet-cross.jpg)

ダム湖の上空 180 m から島の真ん中へ。

![上空から](img/greybox/sheet-air.jpg)

野営地の門から補給所へ。

![野営地の門](img/greybox/sheet-camp.jpg)

## 数字

| | 今 | 案1 起伏 | 案2 環 | 案3 段々 |
|---|---|---|---|---|
| 陸 | 2.76 km² | 3.20 | 3.14 | 3.20 |
| 拠点の間の起伏（120 m 四方、真ん中） | 28.6 m | 35.1 | 24.5 | 25.1 |
| 見通し（250 m 以内で見える地面） | 42% | 49% | 58% | 59% |
| 歩いて 400 m を超える道 | 13 本 | 10 | 11 | 11 |
| 歩く道÷直線（最大） | 3.12 | **1.87** | 2.56 | 2.57 |
| 歩いて行ける陸 | 83% | 94% | 95% | 93% |
| 道の近くの隠れた地面 | 19% | 20% | 20% | 21% |
| 寄り道の見つけ物 | 7.6 / km² | **10.9** | 8.6 | 8.4 |
| 次の見つけ物まで（真ん中／遠い1割） | 115 / 255 m | **98 / 162** | 104 / 177 | 106 / 176 |
| 道を歩いて新しく見えてくる物（1 km あたり） | 15.7 | **25.8** | 19.9 | 14.1 |
| 何も見えてこない最長 | 530 m | **296** | 315 | 544 |
| 目印 | 4 | 5 | **9** | 4 |
| 目印が見える地面 | 95% | 96% | **99%** | 97% |
| 見晴らし | 12 か所 | 22 | 21 | 23 |
| 地域の境の歩いて渡れる幅 | 328〜712 m | 1150〜1330 | 1160〜1280 | 1170〜1220 |

- 「何も見えてこない最長」は 300 m（40秒）が目安。届いたのは案1だけで、案2もそれに近い。
- 「目印が見える地面」は今の地図でも 95% で、差がつかない。見える数（真ん中で3〜4）で比べる。
- 見通しはどの案も今より開いた。拠点の間に遮蔽をまだ置いていないため。組み直したあと土手と遮蔽を入れて下げる。
- 道は今のゲームと同じく、壁を通らず、戸口や門は通る（薄い壁も道探しが止める）。拠点へは核まで歩く。
- ダム湖↔港湾の境が 290 m と短いのは、二つの地域が触れ合う所が短いだけ（間に発射場と機械都市が入る）。どこでも歩いて渡れる。

## 他のゲームと並べる

同じ縮尺で並べた。他のゲームは形を写さず、測られた大きさの四角に名のある場所の数だけ点を置いた（並びは模式）。描いたのは `scripts/ringfall-map-compare.mjs`。

![撃ち合いの地図と同じ縮尺で](img/greybox/compare-near.jpg)

![広い地図と同じ縮尺で](img/greybox/compare-far.jpg)

| | 広さ | 名のある場所 | 1か所あたり | 間の目安 √(広さ÷数) | 全力で走って |
|---|---|---|---|---|---|
| 今 | 2.76 km² | 21 | 0.13 km² | 360 m | 48 秒（7.6 m/s） |
| 案1〜3 | 3.1〜3.2 | 21、小さな見つけ物 27〜35 | 0.15 | 390 m | 51 秒 |
| Kings Canyon | 約3.2 | 19 | 0.17 | 410 m | 72 秒（5.7 m/s） |
| World's Edge | 約3.7 | 15 | 0.25 | 500 m | 87 秒 |
| Storm Point | 約4.2 | 17 | 0.25 | 500 m | 88 秒 |
| Hunt の各マップ | 1.0 | 敷地 16 | 0.06 | 250 m | 不明 |
| Erangel（PUBG） | 64 | 25 | 2.6 | 1600 m | 250 秒（6.3 m/s） |
| BotW | 約75 | 祠と塔 135、コログ 約900 | 0.55（コログ 0.08） | 740 m（コログ 290 m） | 不明 |

出典：[Kings Canyon と World's Edge の広さ](https://www.dexerto.com/apex-legends/apex-legends-comparison-worlds-edge-kings-canyon-1103550)（有志の測定）、[Storm Point](https://www.ea.com/news/stormpoint-map-blog)（公式：World's Edge より15%広い、名のある場所17）、[Apex の走る速さ](https://apexlegends.fandom.com/wiki/Movement)、[Hunt](https://huntshowdown.fandom.com/wiki/Maps)、[Erangel](https://pubg.com/game-info/maps)（公式）、[PUBG の走る速さ](https://samurai-gamers.com/playerunknowns-battlegrounds-pubg/movement-speed/)、[BotW の広さ](https://twinfinite.net/ps4/this-console-generations-8-largest-open-world-maps/17/)（有志）、[祠の数の決め方](https://www.famitsu.com/news/201708/31140870.html)、[Gray Zone Warfare](https://twinfinite.net/guides/gray-zone-warfare-map-all-poi-size/)、[Ghost of Tsushima](https://twinfinite.net/features/how-big-ghost-of-tsushimas-map-is-measured/)、[Elden Ring](https://www.pcgamer.com/games/rpg/elden-ring-geographer-tests-rigorous-calculation-against-weed-fueled-horse-math-to-determine-the-exact-size-of-the-lands-between)（いずれも有志）。Tarkov と Arc Raiders の広さ、どのゲームの起伏・見通し・目印の数も、公開された数字は見つからなかった。

- **広さと拠点の密度は Kings Canyon とほぼ同じ。** 3案とも同じ（違うのは拠点の間の地面）。
- **ただし走る速さが Apex の1.3倍。** 拠点の間は 51 秒で、Apex の 72〜88 秒より短い。秒で数えると、今の島は Apex の速さなら 1.8 km² ほどの地図で、Kings Canyon の半分ほど。Kings Canyon と同じ秒にするには約 5.7 km²、今の1.8倍の広さがいる。
- **小さな見つけ物は足りている。** 案1は拠点と合わせて 1 km² あたり 17 か所で、Hunt の敷地（16）や BotW のコログ（12）と同じくらい。
- **目印は多い方。** 案1〜2は 3 km² に 5〜9 本。BotW の塔は 5 km² に 1 本。
- 起伏と見通しは比べられる数字がない。比べるなら遊んだ画面で。

## 開く順（根づく時間との関係）

境を絞らないので、地域は距離で開く。野営地から歩いて届く所から始め、根づいた拠点が次の出撃点になって先へ伸びる。

- **案1**：ダム湖 → 発射場・機械都市（野営地から 800 m）→ 港湾（1.3 km、根づいた拠点から）
- **案2**：同じ順。環の下はほとんどの所でくぐれる
- **案3**：ダム湖 → 機械都市（段丘）→ 発射場（高い台地）→ 港湾（高台の向こう）

## おすすめ：案1に案2の環を足す

- 探索の数字は案1がいちばん良い。見えてくる物が今の1.6倍、何も見えない最長が 530 m から 296 m、次の見つけ物まで遠い1割で 162 m、回り道の最大も 1.87 倍でいちばん小さい。
- 案1の弱みは目印。案2の環は目印が9つ見え、島のどこからでも方角がわかる。世界の由来（落ちた軌道環）が地形そのものになる。
- 足すと：丘と涸れ川の波打つ地面の上に、環の残骸が一本横切る。真ん中の錨は塔のまま。
- 案3は崖が多く、台地の上が平らで見えてくる物が少ない（今より少ない 14.1）。

## 決めること

1. どの形で組み直すか：案1／案2／案1に環を足す（おすすめ）／案3
2. 拠点の中身：今の建物ごと運ぶ（早い）か、拠点も箱から作り直す（遅いが形が揃う）か
3. 島の広さ：今の 3.2 km² のままか、Apex と同じ秒になる 5〜6 km² に広げるか（おすすめ。間は見つけ物で埋め、40秒ごとに何か見える目安は保つ）

決まったら、地形の面を入れ替える → 拠点を運ぶ → 根づく順を距離で合わせる → 見つけ物と見晴らしを置く → 拠点の間に土手と遮蔽、の順で段ごとに PR にする。各段で `npm run world:ringfall` を測る。
