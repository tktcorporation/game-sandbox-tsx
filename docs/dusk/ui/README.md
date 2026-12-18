# Dusk の画面：決まりから値、値から部品

KEEP（`docs/keep/ui/`）と同じ形で、Dusk の画面も手で書かない。決まりを文章にし、そこから値（トークン）を出し、値から部品を作り、画面は部品を呼ぶだけにする。直すのはいつも上の段から。

```
rules.md            番号つきの決まり（C・T・P）
   ↓
dusk/ui/tokens.js   色・字の大きさ・太さ。どれも決まりの番号つき → CSS 変数 --d-*
   ↓
dusk/ui/            部品。値は --d-* だけ
   ↓
画面（下の一覧）     部品を呼んで置くだけ
```

画面のファイル：`dusk/` の `app` `campaign` `history` `hud` `lab` `league` `options` `rivals` `tactical` `training` `workshop`（.js）と、すべての .css・`index.html`。3D の街や機体（`board` `town` `garage` `view` など）は画面ではない。

## しくみ

| どこで | 何を止める |
| --- | --- |
| `npm run lint:dusk`（`scripts/dusk-ui-lint.ts`、`npm run build` と CI） | `shell.css` のトークンの段が `tokens.js` と違うこと。読む `var(--…)` がどこにも無いこと。スタイルシートに手で書いた色・字の大きさ・段に無い太さが、ファイルごとに `scripts/dusk-ui-baseline.json` より増えること（減ったら `--write` で縮める。増やす方には書き換えない） |
| Claude Code のフック（`.claude/settings.json` → `scripts/dusk-ui-hook.mjs`） | スタイルに色・字の大きさを手で書き足す編集、画面のファイルに DOM 組み立て・クラス・スタイルを足す編集を、書く前に止める |

今の画面は部品の前に書かれたもの。凍結の数は減る一方で、画面を部品へ移すたびに縮める。

## 段取り

1. 決まり・トークン・検査・フックを入れる（見た目は変えない）
2. 似た色・大きさをトークンへまとめる（ファイルごと。画面の差はスクショで見せる）
3. 部品を作り、画面を一つずつ部品へ移す（攻略先から）

## 変えるとき

- 色や大きさを足す・変える：`rules.md` の決まりを直し、`dusk/ui/tokens.js` を直して `npm run lint:dusk -- --write`。
- 画面を作る・直す：`dusk/ui/` の部品を並べる。足りなければ部品を足す。
