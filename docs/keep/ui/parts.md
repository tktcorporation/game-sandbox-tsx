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
| `chip` | 印と数 | T-7, T-8 |
| `card` | カード（兵種・相手） | S-2, S-3, L-5, C-3 |
| `over` | 世界の上の字の台 | T-6, C-4 |
| `damage` | ダメージの数字 | T-2, T-6, C-2 |
| `head-tag` | 頭の上の名前と体力 | T-6, L-6 |
| `crosshair` | 照準 | L-2, T-6 |
| `screen` | 画面（上の帯と中身） | S-4, C-3, P-1 |
| `sheet` | 世界の上のパネル | S-2, S-3, L-5, C-3 |
| `cards` | カードの並び | S-1, T-5 |
| `test-ground` | 試す地面（見本ページだけ） | C-4 |
| `device` | 端末の枠（見本ページだけ） | U-2 |
| `page` | 見本ページの地 | S-4, C-3 |

<!-- parts:end -->
