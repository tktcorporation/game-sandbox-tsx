# グレーボックスでマップ全体を組み直す案

見た目の磨き（崖の層、光、密度）はいったん置き、地形と配置そのものを組み直す。地域の分け方、高低差、通り道、視線の切り方、拠点の間隔を、グレーの箱と高さの面だけで比べる。

案は3つ。どれも今の21拠点と建物をそのまま運び込み（拠点の周りだけ平らにして持ち上げる）、地形だけを入れ替えた。描いたのは `scripts/ringfall-greybox.ts`（`npx tsx scripts/ringfall-greybox.ts [now a b c]`、Chromium で1分ほど）。

## Apex から借りる考え方

地図も名前も絵も借りない。考え方だけ。

- 地域ごとに地面の種類と、遠くから見える目印を一つずつ持たせる。Storm Point は地域を名前のついた狭い道でつなぐ。[EA: Storm Point](https://www.ea.com/news/stormpoint-map-blog)
- 地域の境を越える道は2、3本に絞る。World's Edge の割れ目は渡れる所がちょうど2か所。[EA: Season 4 map update](https://ea.com/games/apex-legends/news/season-4-map-update)
- 近道を削って、計画して回ることに報いる。[EA: Kings Canyon 改修](https://www.ea.com/news/reforged-kings-canyon-map-update)
- 長い見通しは大きな物で切る。Olympus は長い視線を船で塞いだ。[EA: Olympus map update](https://ea.com/games/apex-legends/news/olympus-map-update)
- 真ん中に全員が通る一点を作らない。Kings Canyon は真ん中に人が寄り、端の拠点が空いた。Storm Point はそれを避けた。[Dot Esports](https://dotesports.com/apex-legends)
- 拠点ごとに「どう攻めるか、どう漁るか、どう守るか」が答えられること。[Game Developer: Skull Town](https://gamedeveloper.com/design/q-a-why-i-apex-legends-i-players-are-so-in-love-with-skull-town)
- 高さは屋根と通り、尾根と谷の差で作る。[EA: E-District](https://www.ea.com/news/apex-edistrict-deep-dive)
- 地域を順に開く前例は Arc Raiders（地図ごとに地形の種類が違い、遊んだ回数で開く）。[allthings.how](https://allthings.how/arc-raiders-maps-unlocks-timers-events-and-best-loot-spots)

## 上空から

左上が今、右上がA、左下がB、右下がC。オレンジが地域をまたぐ道、白丸が峠。

![上空図](img/greybox/sheet-top.jpg)

- **A 山の島**：真ん中の山の上の火口にボス。すそを4本の尾根が切って4地域。ダム湖が南の入口で、発射場と機械都市が左右、港湾は山の向こう。
- **B 谷をのぼる**：細長い島に地域が一列。尾根を越えるたびに次の地域。
- **C すり鉢**：縁の高みに4地域、底の台地にボス。縁を回るのが正しい道で、底を突っ切ると早いが開けている。

## 一人称で

峠の手前 120 m から（ダム湖から隣の地域へ）。

![峠の手前](img/greybox/sheet-pass.jpg)

ダム湖の上空 180 m から島の真ん中へ。

![上空から](img/greybox/sheet-air.jpg)

野営地の門から補給所へ。

![野営地の門](img/greybox/sheet-camp.jpg)

## 数字

| | 今 | A | B | C |
|---|---|---|---|---|
| 陸 | 2.76 km² | 2.59 | 2.47 | 2.72 |
| 拠点の間の起伏（120 m 四方、真ん中） | 28.6 m | 42.1 | 46.4 | 47.3 |
| 見通し（250 m 以内で見える地面） | 42% | 50% | 44% | 48% |
| 拠点の間（直線、真ん中） | 312 m | 262 | 266 | 316 |
| 400 m を超える道 | 12 本 | 5 | 1 | 5 |
| 歩く道÷直線（最大） | 2.14 | 1.37 | 2.71 | 1.38 |
| 地域をまたぐ道（真ん中） | 693 m | 481 | 226 | 433 |

見通しはどの案も今より開いた。拠点の間の地面にまだ何も置いていないため（今の地図には散らばった遮蔽がある）。組み直したあと、土手と涸れ川（`LANDFORMS`）と遮蔽を入れて下げる。

## 開く順（根づく時間との関係）

- **A**：ダム湖 → 発射場・機械都市 → 港湾（山の向こう、最後）。ダム湖が要で、今の「ダム湖から広がる」と同じ。
- **B**：ダム湖 → 発射場 → 機械都市 → 港湾。一本道で順番がはっきりするが、寄り道がない。
- **C**：Aと同じ順。底を突っ切れば港湾へ早い。

どの案も地域をまたぐ6本の組み合わせが変わる。[#389](https://github.com/tktcorporation/game-sandbox-tsx/pull/389)（根づく時間）の地域の開く順と合わせて組み直す。

## おすすめ：A

- 遠くから見える目印が一つ（真ん中の山とボスの火口）。どこにいても方角がわかる。
- 地域の境が尾根で、越える所が2か所ずつ。境を越えるのが「決めて回る」ことになる。
- 港湾が山の向こうで最後に開く。根づく時間で少しずつ広げる流れに合う。
- 長い道が12本から5本に、回り道の最大が2.14倍から1.37倍に。
- 弱み：真ん中の山に人が寄るおそれ。ボスは峰の上で、通り抜ける道にはしない。

Bは順番がいちばんはっきりするが、毎回同じ峠を通り、港湾が野営地から1.9 km 先。Cは縁の形がきれいだが、底の近道が開けすぎる。

## 決めること

1. どの形で組み直すか：A / B / C
2. 拠点の中身：今の建物ごと運ぶ（早い）か、拠点も箱から作り直す（遅いが形が揃う）か

決まったら、地形の面を入れ替える → 拠点を運ぶ → 地域をまたぐ道と根づく順を合わせる → 拠点の間に土手と遮蔽、の順で段ごとに PR にする。各段で `npm run world:ringfall` を測る。
