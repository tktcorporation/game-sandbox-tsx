# KEEP の見た目（砦とまわり）

KEEP の砦は箱（`src/keep/sim/map.ts` の `BOXES`）でできていて、当たり判定・視線・弾はすべて箱だけを読む。見た目は `src/keep/view/scenery.ts` が箱から組み立てる。描くだけで、規則は何も変えない。

## 何を物差しにしたか

Apex Legends のキングスキャニオン（砂岩の峡谷、乾いた砂地、コンクリートとトタンの建物、木箱・土嚢・コンテナの遮蔽）を物差しにした。借りたのは考え方だけで、形・絵・名前は写していない。画像は持ってきておらず、出典だけ書く。

- 砂岩の崖は、厚い層が段になって重なり、塊ごとに少し前後し、上の縁がでこぼこの稜線になる（[Skull Town（シーズン5前）](https://apexlegends.wiki.gg/images/Season5_Skulltown_before.jpg)、[Artillery の崖](https://apexlegends.fandom.com/wiki/File:Obliterated_Kings_Canyon_Artillery.jpg)、[Spotted Lakes の峡谷](https://apexlegends.fandom.com/wiki/File:Obliterated_Kings_Canyon_Spotted_Lakes_1.jpg)）。崖は形と細かな地の質感を重ねて作る（[作り手の解説、ArtStation](https://dbentley3d.artstation.com/projects/B3qR94)）。
- 建物は打ち放しのコンクリートに縁取り（帯・目地・まぐさ）、屋根はトタン（[Market](https://apexlegends.wiki.gg/images/S1_market_1.jpg?601c83)、[Bunker](https://apexlegends.wiki.gg/images/S1_bunker_1.jpg?6b334e)）。
- 遮蔽は「それが何か」が一目でわかる物（木箱の山、土嚢、コンテナ、トラック、ドラム缶）。灰色の箱にはしない。
- 地面は砂と枯れ草、岩の足元に石が寄る。遠くは霞んで、地平は岩の稜線で閉じる。

## 何をどう描くか

| もの | 箱 | 描き方 |
| --- | --- | --- |
| 光と空 | — | Ringfall と同じ光（太陽 3.2、空 0.72、ACES、露出 1.05）、空のドーム、霞 `0xdcd2c0` の霧 110〜560 m |
| 地面 | — | 3 m ごとに色を塗った平面（外は砂と枯れ草、岩の足元は暗く、中庭は踏み固めた土、建物の中はタイル）。外は 16 m ごと。石と枯れ草を撒く |
| 岩 | `rock` | 10〜20 m の柱に分け、5〜9 m の層を少しずつ引っ込めて積む。上の面は箱の高さぴったり。シェーダーで層・目地・足元の陰・上の縁の明るさ。登れない崖（20 m 以上）だけ、上に段の稜線を足す |
| 外の稜線 | — | 世界の外に岩の塊を置いて地平を閉じる（行けない、描くだけ） |
| 外壁・門の塔 | `wall`（厚さ 1.1 m 以上か高さ 8.5 m 以上） | 石積み（0.6 m の段、1.4 m の石）、笠石 |
| 建物の壁 | `wall`（それ以外） | コンクリートに Ringfall の縁取り（`trimBox`） |
| 床 | `floor` | 本館はタイル、見張り台は板張り、通路と城壁は鋼板 |
| 屋根 | `roof` | 倉庫は錆びたトタン、兵舎は青緑のトタン、本館は砂利と笠木 |
| 階段 | `stair` | 岩のそばは岩、本館の中はコンクリート、外は鋼 |
| 手すり | `rail` | 横棒・中段・支柱 |
| 遮蔽 | `cover` | `look` の物（下） |

遮蔽の物（`Look`、`map.ts` で一つずつ決める）: `sandbags`・`barrier`・`pallets`・`rubble` は Ringfall の `buildStatic` の小物、`container` はコンテナ、`crates`（木箱の山）・`drums`（ドラム缶）・`truck`・`pipes`（管）・`planter`・`lip`（岩の縁）は `scenery.ts` が描く。物は箱の中に収まる（縁取りと登れない崖の稜線だけ数 cm〜十数 m はみ出る）。

## 重さ

砦は 1 枚のメッシュ（約 2.8 万三角形）、地面は 2 枚、小物と石・草は数個のメッシュにまとめる。シェーダーの乱数は sin を使わない安い式にし、影は砦が動かないので毎秒 30 回だけ描き直す（Ringfall の `shadowHz` と同じ考え）。ソフトウェア描画（SwiftShader）で、`keep-shots.mjs` の 2 画面目の撮影が元の灰色の箱の 8.7 秒から 4.1 秒になった。

## 撮り比べ

`node scripts/keep-look-shots.mjs [出力先]` が、同じ 10 か所から（固めの兵士を物差しに立てて）撮る。変える前と後で撮って並べる。
