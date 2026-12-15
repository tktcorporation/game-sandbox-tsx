# 戦闘外の録画と時間

基準 e151f771 と整備所の統合試作。日時は各ページ遷移開始からの相対値。動画はChromiumの合成フレームを100msごとに直前の絵で保持し、時間、フレーム番号、分類、直近の入力を焼き込んだ通常速版。クリックのない区間も削っていない。個別の JSON にフレーム時刻と入力を残す。

|経路|版・録画|読み込み秒|空間秒|併用秒|平面秒|戦闘外の必須区間秒|平面比|任意詳細秒|記録|
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
|AI|[基準](before/ai.mp4)|6.4|0.0|8.5|14.3|22.8|62.7%|0.0|[入力](before/ai-log.json) ・ [分類](before/ai-samples.csv)|
|AI|[試作](after/ai.mp4)|17.8|0.0|10.0|33.5|43.5|77.0%|0.0|[入力](after/ai-log.json) ・ [分類](after/ai-samples.csv)|
|候補|[基準](before/players.mp4)|23.9|14.1|10.0|37.2|61.3|60.7%|0.0|[入力](before/players-log.json) ・ [分類](before/players-samples.csv)|
|候補|[試作](after/players.mp4)|19.0|19.5|21.2|34.9|75.6|46.2%|0.0|[入力](after/players-log.json) ・ [分類](after/players-samples.csv)|
|敗北と勝利|[基準](before/results.mp4)|12.0|0.0|13.6|35.4|49.0|72.2%|0.0|[入力](before/results-log.json) ・ [分類](before/results-samples.csv)|
|敗北と勝利|[試作](after/results.mp4)|16.5|0.0|13.3|51.1|64.4|79.3%|2.2|[入力](after/results-log.json) ・ [分類](after/results-samples.csv)|
|防衛改善|[基準](before/defense.mp4)|13.9|19.0|3.7|40.2|62.9|63.9%|0.0|[入力](before/defense-log.json) ・ [分類](before/defense-samples.csv)|
|防衛改善|[試作](after/defense.mp4)|22.7|38.3|3.2|47.6|89.1|53.4%|0.0|[入力](after/defense-log.json) ・ [分類](after/defense-samples.csv)|
|整備・訓練|[基準](before/units.mp4)|4.2|0.0|28.5|22.7|51.2|44.3%|0.0|[入力](before/units-log.json) ・ [分類](before/units-samples.csv)|
|整備・訓練|[試作](after/units.mp4)|15.6|0.0|68.7|62.8|131.5|47.8%|0.0|[入力](after/units-log.json) ・ [分類](after/units-samples.csv)|

読み込みには最初のフレーム採取より前の時間を含めていない。空間、併用、平面は各経路の review.json の境界に基づく目視分類。任意の戦闘詳細、戦闘、ロードは必須区間の分母から除外した。GPU停止と意図的な待機を映像だけで区別できないため操作不能秒は未分離。記録のない区間は最後に見えた画面の分類に含む。通信はローカルの応答を使用し、追加の待ちは設定していない。実ネットワーク時間、実表示の入力遅延は不明。log.json の raf はイベント後の次のコールバック値で表示完了を表さない。

- 基準の機体切替ではF17で操作部分が一度消える。試作はF14、21、27、34、41で5機種を確認。基準の候補はF22で3枚の地図、F27で切替中にホームが露出。試作はF17から26で同じ街のまま01→02→03→02→01。
- 防衛は基準F47で模擬戦後に金線が消え、試作F35で機体と経路を保持、F36で公開確認。試作の19秒選択は折り畳み内の同名項目を対象にしたため録画では終了時刻のまま。次回用ハーネスを修正し、別試験 garage-browser.mjs で可視の時刻ボタンを押して8秒への復帰を確認した。
- 勝敗経路はテスト側でHP、コア直前の位置、守備機の停止、制圧進捗を与え、ゲームで結果計算。試作F20と34で敗北と勝利。映像は手首の計器、点線、最終フレームの再描画等を加える前の統合時点。最終版の数値として転用しない。
- ソフトウェア描画と複数の並列ブラウザにより、最初の操作を送る前から数十秒の停止がある。平面秒半減、総時間維持、p95や実機FPSの目標は合格扱いにしない。初期の課題は背景描画中の停止と、訓練の内容が図だけで完結すること。低モーションの待機描画を減らし、候補の連続変更を描画直前に合流させ、手袋に実時間比の計器を追加した。

## 再収録

各版の dusk で単独の Vite build を行い、その dist を DIST で指定。新版の dusk で以下を実行する。ffmpeg と Chromium が必要。各フォルダの連続JPEGを確認し、最初のフレーム番号と分類の組を review.json に保存してから2行目を実行する。

```sh
DIST=/tmp/build/dist SHOTS=/tmp/take node tests/spatial-browser.mjs
REVIEW=1 SHOTS=/tmp/take node tests/spatial-browser.mjs ai players results defense units
```
