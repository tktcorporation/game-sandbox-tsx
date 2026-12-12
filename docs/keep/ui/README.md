# KEEP の画面：ルール文章から部品を導く

KEEP の画面は手で書かない。決まりを文章にし、そこから値を出し、値から部品を作り、画面は部品を呼ぶだけにする。直すのはいつも上の段から。

```
measure.md  実画面（CoC・Apex）を測った数字
   ↓
rules.md    番号つきの決まり（U・T・L・S・C・P）。値は「測る」か「式」だけ
   ↓
src/keep/ui/tokens.ts   MEASURED（measure.md の写し）→ derive() → CSS 変数 --k-*（どれも決まりの番号つき）
   ↓
src/keep/ui/parts/      部品。値は --k-* だけ。どの決まりに従うかを名乗る（parts.md）
   ↓
画面（src/keep/main.ts, src/keep/view/ の 3D 以外, keep/index.html）  部品を呼んで置くだけ
```

## 二組（CoC と Apex）

同じ部品を二組の値で描ける。`uiRoot(set)` / `page(set)` / `device(set, …)` の `data-ui="coc" | "apex"` で切り替わる。見本ページ `/keep/parts/`（`?set=coc`、`?set=apex`、`?set=both` で並べる）で、戦いの HUD（PC・スマホ）、偵察、兵舎、部品の一覧を二組で見比べる。どちらで行くか決めたら、もう一方の組を消す。

ゲームそのもの（`/keep/`）も、広間・攻める・偵察・強化・配置・戦いの HUD・地図・結果・止めた画面・攻められた知らせ・スマホの操作まで、すべてこの部品だけで組んである（`src/keep/main.ts`、`keep/index.html` は `#stage` だけ、`src/keep/style.css` は土台だけ）。本物の世界の上で二組を切り替えるのは開発用の手段で：

- `/keep/?ui=coc`、`/keep/?ui=apex`（選んだ組は localStorage の `keep.ui` に残る）
- コンソールで `keep.ui("apex")`（今の組を返す。引数なしなら今の組だけ）

## 変えるとき

- 見た目を変える：まず `rules.md` の決まりを足すか直す。測る値なら `measure.md` に測り方と数字を書き、`tokens.ts` の `MEASURED` に写す。次に部品を直す。画面のファイルは触らない。
- 部品を足す：`src/keep/ui/parts/` に書き、`PARTS`（`src/keep/ui/index.ts`）に入れ、`npm run lint:keep -- --write` で `parts.md` を書き出す。見本ページにも置く。
- 画面を作る・直す：`src/keep/ui` から部品を import して並べる。足りない部品があれば部品を足す。

## しくみ（手で画面を書けないようにする）

| どこで | 何を止める |
| --- | --- |
| `npm run lint:keep`（`scripts/keep-ui-library.ts`、`npm run build` と CI） | 部品の CSS に --k-* 以外の長さ・色・ぼかし・字間・大文字。tokens.ts の外の色。決まりにない番号。`parts.md` と登録のずれ。二組のトークンのずれ。字の段の比が 1.3 未満（T-2）。画面が `ui/` の中身を直に import すること。画面の DOM 組み立て・クラス・スタイルの数が `scripts/keep-ui-baseline.json` より増えること（減ったら `--write` で縮める。増やす方には書き換えない） |
| CI の `scripts/keep-ui-gate.ts` | `src/keep/ui/` を変えたのに `docs/keep/ui/` が変わっていない PR。決まりを変えない直し（部品のバグ）はコミットに `KEEP-UI-Rules: unchanged — 理由` を書く |
| Claude Code のフック（`.claude/settings.json` → `scripts/keep-ui-hook.mjs`） | 画面のファイルに DOM 組み立て・クラス・スタイルを足す編集、`src/keep/style.css` に足す編集、`keep/index.html` に class / style を足す編集を、書く前に止める |

今の画面（`src/keep/style.css` と `main.ts` の組み立て）は古いもの（`legacy.md`）で、部品へ移しながら減らす。凍結の数は減る一方。

## 見る

```bash
npx vite --port 5199                                        # /keep/parts/ を開く
node scripts/keep-ui-shots.mjs --url http://localhost:5199  # shots/keep/ui/ に二組と並べたもの、端末ごとの絵
node scripts/keep-game-shots.mjs                            # ゲームの画面を二組で（shots/keep/game/ に -coc・-apex・左右並べの -both）。`npm run build` の後で
python3 -I scripts/keep-ui-measure.py <画像のフォルダ>          # measure.md の字の高さを測り直す（画像は measure.md のリンクから手元に。リポジトリには入れない）
```
