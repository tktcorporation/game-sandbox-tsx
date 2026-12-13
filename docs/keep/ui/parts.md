# KEEP の部品

画面は下の部品だけで組み立てる（ルール P-2）。表は `src/keep/ui/index.ts` の `PARTS` から書き出したもので、手で直さない。部品を足すときは `src/keep/ui/parts/` に書いて `PARTS` に入れ、`npm run lint:keep -- --write` を走らせる。

どの部品も CoC と Apex の二組のトークンのどちらでも描ける。見本ページ `/keep/parts/` で二組を切り替え・並べて見られる。

<!-- parts:start — written from src/keep/ui/index.ts by `npm run lint:keep -- --write`; add a part there. -->

| 部品 | 何か | 従うルール |
| --- | --- | --- |
| `root` | 土台（組・字の段・字面・色の意味） | U-1, U-2, T-1, T-2, T-3, T-4, T-6, T-7, C-1, C-4 |
| `anchor` | 世界の上の9か所 | P-1, S-4 |
| `stack` | 縦に並べる | S-1, S-3 |
| `row` | 横に並べる | S-1, S-3 |
| `heading` | 見出し | T-1, T-2, T-3, T-4 |
| `label` | ラベル | T-1, T-3, T-4 |
| `body` | 本文（複数行） | T-5 |
| `stat` | 数字（単位・印つき） | T-7, T-8 |
| `button` | ボタン（主・ふつう・危ない・押せない） | T-1, L-2, L-4, L-5, S-2, C-2, C-3, C-4 |
| `key` | キーの印 | L-2, T-7 |
| `close` | 閉じる（×） | L-5, S-2 |
| `tabs` | タブ | L-2, L-3, C-3 |
| `plate` | 台（世界の上の黒・シートの中の一段） | C-3, L-5, T-6 |
| `bar` | バー | L-2, L-6, C-1 |
| `pips` | 段（点） | L-6, C-2 |
| `chip` | 印と数 | T-7, T-8, C-1 |
| `stars` | 星（三つのうちいくつ） | T-8, C-2 |
| `badge` | 名前の横の枠つきの語（AI） | L-1, L-2, T-4 |
| `list` | 一行ずつの並び（記録） | L-1, L-2, S-1 |
| `card` | カード（兵種・相手） | S-2, S-3, L-5, C-3 |
| `over` | 世界の上の字の台 | T-6, C-4 |
| `damage` | ダメージの数字 | T-2, T-6, C-2 |
| `head-tag` | 頭の上の名前と体力 | T-6, L-6 |
| `crosshair` | 照準 | L-2, T-6 |
| `pin` | 世界の一点に付くもの | P-3 |
| `hurt` | 撃たれた向き | P-5, C-1 |
| `edge` | 体力が少ないときの縁 | P-5, L-2 |
| `live` | 値で描き直す部品 | P-2 |
| `overlay` | ゲームの画面を載せる層 | P-1, U-1 |
| `picture` | 画面が描く絵（地図・配置図） | S-3 |
| `split` | 画面を絵と横の欄に分ける | S-3, T-5, P-6, P-8 |
| `tray` | 配置の編集：地図と下の置ける物の列 | P-7, P-4, L-5, C-3, S-3, T-2 |
| `touch` | スマホの操作 | P-4, L-2, L-5, C-2 |
| `screen` | 画面（上の帯と中身と下の操作） | S-4, C-3, P-1, P-6 |
| `sheet` | 世界の上のパネル | S-2, S-3, L-5, C-3, P-6 |
| `cards` | カードの並び | S-1, T-5 |
| `test-ground` | 試す地面（見本ページだけ） | C-4 |
| `device` | 端末の枠（見本ページだけ） | U-2 |
| `page` | 見本ページの地 | S-4, C-3 |

<!-- parts:end -->
