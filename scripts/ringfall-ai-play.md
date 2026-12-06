# ringfall-ai-play ドライバ運用メモ

AI テストプレイヤーが RINGFALL を実ブラウザ（Playwright + Chromium）でプレイするためのドライバ `scripts/ringfall-ai-play.mjs` の運用記録。再現手順と、この環境固有のハマりどころを残す。

## 使い方

```sh
# 本番でプレイ（標準）
node scripts/ringfall-ai-play.mjs --live --scenario <scenario.json> [--out <dir>] [--viewport 640x400]

# ローカルビルドでプレイ（フォールバック）
npm run build
node scripts/ringfall-ai-play.mjs --scenario <scenario.json> --serve .cloudflare/output/v0/workers/default/assets [--out <dir>]
```

- シナリオは JSON のステップ列。主なステップ: `goto` / `clickText` / `depart` / `hold`（キー長押し、mode:"sim" で advanceTime と同期）/ `face`（地点を向く）/ `aim`（最も近い敵へ yaw+pitch）/ `look` / `fire` / `tap` / `advance` / `camp` / `place` / `quiet` / `shot` / `eval` / `note`。
- 各ステップ後に `render_game_to_text()` の状態が記録され、`<out>/report.json` に出る。ページエラー・失敗ステップがあると終了コード 1。
- Chromium の解決順: `CHROMIUM_PATH` 環境変数 → `~/.cache/ms-playwright` の最新フル Chromium → playwright-core 標準。

## 本番（--live）の仕組みと理由（2026-12-06 確立）

この VM の Chromium は出口プロキシ（`$https_proxy` = hatch-egress-proxy:3128）を**直接使えない**:

- Chromium から CONNECT すると、許可済みホスト（github.com 等）を含め**全ホストで** `ERR_TUNNEL_CONNECTION_FAILED`。ドメイン許可の問題ではない。
- 一方、curl と生の TCP CONNECT は認証なしでも 200 で成功する。

そこで `--live` は次を行う:

1. `$https_proxy` のホストを DNS 解決し、CONNECT のバイト列を出口プロキシへ素通しする **localhost リレー** をドライバ内に起動。
2. Chromium の proxy にそのリレーを指定。
3. プロキシが TLS を MITM する CA を Chromium が信頼しないため（`ERR_CERT_AUTHORITY_INVALID`）、live 時のみ `ignoreHTTPSErrors: true`。対象は自プロジェクトのゲームのみで、リレーはそのランの通信しか運ばない。

検証済み: 本番で出撃→移動→目標進行→射撃のシナリオがエラーなしで完走（2026-12-06）。

## ゲーム側の前提（既存の自動化フック）

ゲーム本体（`src/ringfall/main.ts`）に最初から自動化フックがある。ドライバはこれを使う:

- `window.render_game_to_text()` — 全状態の JSON（画面、プレイヤー座標/HP/シールド/弾薬、目標、接触中の敵、統計）。
- `window.advanceTime(ms)` — ゲーム時間を正確に進める。**一度使うと手動時間モード**になり、実時間の wait では進まなくなる。シナリオ内は sim モードで統一する。
- `window.ringfallCamp` / `ringfallMove` / `ringfallPlace` / `ringfallYaw` 等 — 野営地・出撃・テレポート（セットアップ用。通常プレイの評価と分ける）。

## ハマりどころ（実測で踏んだもの）

- **出撃直後のポーズ**: ヘッドレスでは出撃直後にポーズ画面が開いた状態になることがあり、その間は射撃（mousedown）が無効になる。`depart` ステップが自動で `#resume` を押して解消する。ポーズ解消は advanceTime を使う前に行うこと。
- **ポインタロック中の実マウスは届かない**: 視点（look）と射撃（fire）はゲーム自身のリスナへの synthetic イベントで代替している（レポート上も synthetic と分かる形）。実マウスの movementX はドライバから与えられない。
- **キー割り当て**（`src/ringfall/view/keys.ts`）: 前進 KeyW、射撃 Mouse0、覗く Mouse2/F、ジャンプ Space、しゃがむ C/Ctrl、リロード R、武器 1/2、戦術 Q、ウルト Z、回復 H、使用 E、対象切替 T、バッグ Tab（押している間）、マップ M、切替 N、印 P。**Shift は割り当てなし＝ダッシュは存在しない**。歩行速度は実測 約7.5 m/s。
- **移動評価の注意**: 移動はキー長押しで測る。タップ連打で「遅い」と判断しない（2026-12-01 ユーザー訂正）。
- **初回モーダル**: 新規プロフィールでは初回マルチ案内モーダル（`#mp-howto`、3枚）が野営地を凍結する。`depart` ステップが Enter で突破する。
- **描画コスト**: advanceTime 後も rAF が実時間描画を続けるため swiftshader の負荷が高い。`--viewport 640x400` で約20%速くなる（ゲームプレイは解像度非依存）。

## 運用

- デイリーテストプレイ（朝 09:00 / 夜 21:27 JST の cron）が `--live` で本番をプレイし、このチャットに報告する。`--live` が失敗した回だけローカルビルド（ハッシュ照合付き）にフォールバックする。
- ドライバの改善はローカルブランチ `ai-play-driver` 上で行い、再走で確認してからコミットする。ゲーム本体 `src/` は変更しない。
- GitHub への反映（ブランチ/PR）は Muse GitHub App の書き込み権限（403）のため保留中。権限が付けばこのドキュメントごと push される。
