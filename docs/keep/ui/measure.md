# 測った値（CoC と Apex）

`rules.md` の決まりが「測る」と言う値は、ここに書いた実画面の測りからだけ取る。
値は二組ある：**CoC**（Clash of Clans）と **Apex**（Apex Legends）。`src/keep/ui/tokens.ts` の `MEASURED` はこの表を写したもので、ここが元。

## 測り方

- 絵は interfaceingame.com の実画面（下の表）。他社の画面なのでリポジトリには置かない。
  同じ絵を取って `python3 -I scripts/keep-ui-measure.py <絵の置き場>` を走らせると、下の文字の高さを同じ箱で測り直す。
- 単位 **u** は画面の短い辺の 1%（`rules.md` U-1）。絵は 1280 幅で、短い辺は 719 px（06, 08, 22, 24, 41）、693 px（09）、684 px（23）、682 px（07）。
- **文字の高さは大文字・数字の高さ（cap height）**。文字の色の画素だけを数え、上端から下端までを取る（縁取りと影は含めない）。小文字だけの語は使わない。
- 線・角・余白は 4〜10 倍に拡大した切り抜きを目で数えた画素。±1 px の誤差がある（u にして ±0.15）。
- 色は箱の中で最も多い色（8 刻みにまとめた）。

| 絵 | 画面 | 出どころ |
|---|---|---|
| 06 | CoC 攻めの HUD | https://interfaceingame.com/screenshots/clash-of-clans-battle/ |
| 07 | CoC 勝ち | https://interfaceingame.com/screenshots/clash-of-clans-victory/ |
| 08 | CoC 軍隊 | https://interfaceingame.com/screenshots/clash-of-clans-army/ |
| 09 | CoC 建物の店 | https://interfaceingame.com/screenshots/clash-of-clans-defenses/ |
| 41 | CoC 兵を出す | https://interfaceingame.com/screenshots/clash-of-clans-deploy-troops/ |
| 22 | Apex ロビー | https://interfaceingame.com/screenshots/apex-legends-main-menu/ |
| 23 | Apex 勝った部隊 | https://interfaceingame.com/screenshots/apex-legends-champion-squad/ |
| 24 | Apex HUD（武器の入れ替え） | https://interfaceingame.com/screenshots/apex-legends-replace-weapon/ |

## 文字の高さ（T-2）

### CoC

| 何 | 絵 | px | u | 段 |
|---|---|---|---|---|
| 説明文「Available at Town Hall level 5」 | 08 | 10 | 1.39 | 1 |
| 小見出し「Battle ends in:」 | 06 | 11 | 1.53 | 1 |
| 資源の数「1 282」 | 06 | 13 | 1.81 | 2 |
| ボタン「Surrender」 | 06 | 13 | 1.81 | 2 |
| 札の名「Archer Tower」 | 09 | 14 | 2.02 | 2 |
| 壊した割合「19%」 | 06 | 21 | 2.92 | 3 |
| 値段「1 000」 | 09 | 21 | 3.03 | 3 |
| 勝ちの取り分「848」 | 07 | 22 | 3.23 | 3 |
| 残り時間「2M 41s」 | 06 | 26 | 3.62 | 4 |
| 画面の題「Buildings & Traps」 | 09 | 33 | 4.76 | 4 |

段ごとの値（その段の測りの平均、0.05 刻み）：**1.45 / 1.9 / 3.05 / 4.2**。隣の段との比は 1.31、1.61、1.38。

### Apex

| 何 | 絵 | px | u | 段 |
|---|---|---|---|---|
| ラベル「KILLS」 | 23 | 7 | 1.02 | 1 |
| 名前「cherwood」の h | 24 | 8 | 1.11 | 1 |
| 説明文「3-round burst assault rifle.」 | 24 | 10 | 1.39 | 2 |
| メニュー「TRAINING」 | 22 | 10 | 1.39 | 2 |
| 通貨「275」 | 22 | 10 | 1.39 | 2 |
| 武器の名「HEMLOK BURST AR」 | 24 | 11 | 1.53 | 2 |
| タブ「PLAY」 | 22 | 11 | 1.53 | 2 |
| 倒した数「13」 | 23 | 15 | 2.19 | 3 |
| ボタン「READY」 | 22 | 17 | 2.36 | 3 |
| 「500 XP」 | 23 | 17 | 2.49 | 3 |
| 弾「8」 | 24 | 19 | 2.64 | 3 |
| 画面の題「CHAMPION SQUAD」 | 23 | 26 | 3.80 | 4 |

段ごとの値：**1.05 / 1.45 / 2.4 / 3.8**。比は 1.38、1.66、1.58。

## 書体（T-1）

| | CoC | Apex |
|---|---|---|
| 見出し・数字の書体 | 太く丸い、字幅が広い。小文字は小さな大文字の形 | 細身（コンデンス）で角ばった、大文字が主 |
| 文の書体 | 素直なゴシック、縁取りなし | 同じ細身の系統で細め |
| 字間 | 書体のまま（広げていない） | 書体のまま |

書体そのものは使えないので、この形に近い自由な書体を当てる（`rules.md` T-1 の表）。大文字の高さ／字の大きさ（em）は、書体の OS/2 か「H」の形から読んだ：Lilita One 0.704、Barlow Condensed 0.700、M PLUS 1p と M PLUS Rounded 1c 0.73。

## アイコン（T-8）

| | CoC | Apex |
|---|---|---|
| 数字の横のアイコンの高さ | 06 金貨 28 px／「1 282」13 px、07 金貨 44 px／「848」22 px ＝ **2.0 cap** | 22 通貨 17 px／「275」10 px ＝ **1.7 cap** |

## 縁取りと影（T-6, L-4）

| | CoC | Apex |
|---|---|---|
| 見出し書体の縁取り | 1.5 px／大文字 26 px（06「2M 41s」）＝ **0.06 cap**。明るい板の上でも縁取る（08「Troops」、09「Archer Tower」） | なし |
| 文字の影 | 下へ 2.5 px、ぼかしなし＝ **0.1 cap** | なし（HUD の数字は板なしでも影が見えない） |
| ボタンの厚み | ボタンの下の暗い帯 4 px ＝ **0.55 u**。色はボタンの面の **0.55** 倍（08「Edit army」の面 `#75c129`、帯 `#3c5e2b`。06「Surrender」の面 `#ce0c0e`、帯 `#8e171b`〜`#611a20`） | なし（平ら） |

## 線・角（L-2, L-5）

| | CoC | Apex |
|---|---|---|
| 線の太さ | ボタンと×の暗い縁 2 px ＝ **0.28 u** | 札の枠 1.5 px ＝ **0.2 u**（選んだ札は 2 本分） |
| 線の色 | `#504848`（シートの縁） | `#a0a0a0`（札の枠） |
| 角の丸み | 板 10 px、ボタン 8 px、升 6 px → 一つに **1.1 u** | なし（0） |
| 角の切り落とし | なし | 札の角を 45° に 12 px ＝ **1.7 u** |

## 余白（S-1〜S-4）

| | CoC | Apex |
|---|---|---|
| 画面の縁 | 左 17〜19、右 15、上 20 px ＝ **2.4 u** | 左 33、右 30、上 30 px ＝ **4.3 u** |
| 組の中の間 | 右の列のボタンの間 8 px ＝ **1.1 u** | 札の中の行の間 5 px ＝ **0.7 u** |
| 組と組の間 | 軍隊の板と呪文の板の間 32 px ＝ **4.5 u** | メニューと READY の間 12 px ＝ **1.7 u** |
| 押すものの中（横） | 「Surrender」の左右 17 px ＝ **1.3 cap** | （測れる絵がない。縦と同じに置く：式） |
| 押すものの中（縦） | 「Surrender」の上下 15.5 px ＝ **1.2 cap** | 「TRAINING」の上下 14 px ＝ **1.4 cap** |

## 色（C-1〜C-4）

| | CoC | Apex |
|---|---|---|
| 世界の上の板 | 黒を **0.55** 透かす（06 の「Overall Damage」の板 `#464d1e` と隣の草 `#9a9f45` から） | 黒を **0.7** 透かす（22 のメニュー） |
| シート（開いた画面）の地 | `#e7e6de`（不透明） | `#2a2a2a`（不透明） |
| シートの中の升 | `#cdcdc6` | `#343737` |
| シートの上の見出しの字 | 白 `#ffffff`＋縁取り | 白 `#ffffff` |
| シートの上の文 | `#607078` | `#808888` |
| 縁取りと影の色 | `#101010` | — |
| 主の押すもの（測った色） | 緑 `#68b028`（08「Edit army」、07「Return Home」） | 赤 `#c02818`（22 の選んだ札の縁とタブの下線） |
| 目立たせる色（測った色） | 金 `#f8e040`（06 の金貨、07 の帯） | 黄 `#f8d848`（23 の「CHAMPION SQUAD」と選んだ札） |
| 危ない（測った色） | 赤 `#c80808`（06「Surrender」） | 赤 `#c02818` |
