# DUSK ルール9　上を取るか、下を抜けるか

相手の初期配置にAnchorが1基でもあれば潮見排水機場、それ以外は夕凪山城。同じ版の再戦は同じ地形。編集で最後のAnchorを外せば山城に戻る。手動選択や追加の確認はなし。保存済みの座標を守るため、地形を削った空間の一部にも配置制限を残した。

|夕凪山城|潮見排水機場|
|---|---|
|[楼門から出る](evidence/strongholds/0-spawn.jpg)｜6mの高所から降りる場所を決める|[駅](STATION.md)を突破したら[機場の足元](evidence/strongholds/3-base.jpg)で射線を切る|
|[回廊へ跳ぶ](evidence/strongholds/0-air.jpg)｜[中庭](evidence/strongholds/0-core.jpg)へ降りる前に射角を作る|[上段へ跳ぶ](evidence/strongholds/3-air.jpg)｜[タービン前の連絡橋](evidence/strongholds/3-gallery.jpg)で横断する|

階段に戻る手間を減らすため、各地形に2か所ずつ跳躍板を設置。シアンの矢印の上で進みたい方向へジャンプ。歩いて通過すれば地上に残れる。山城で走りながら跳ぶと着地先を越えたため足場を延長した。

## 参考と判断

Quakeの公開マップソース [DM4](https://github.com/fzwoch/quake_map_source/blob/27abebaa3886bb0e3156cce3a604673d22b243f8/dm4.map) の転送入口5か所と [DM6](https://github.com/fzwoch/quake_map_source/blob/27abebaa3886bb0e3156cce3a604673d22b243f8/dm6.map) の4入口・3着地点を確認。離れた高さの間に近道を作り、複数の行き方を合流させる発想を参考にした。DUSKでは飛んでいる間も着地先と敵を見られるようにした。[Oasis](https://github.com/etlegacy/etlegacy/blob/master/etmain/maps/oasis.script) のポンプと経路の関係は[前回の調査](FORK.md)を参照。いずれも素材や地形データの移植なし。

## 検証と残る問題

- tests/springs.mjs で4枚それぞれを30、60、120Hzで立ち跳び、走り跳び、素通りの36条件。跳躍時は高さ4m、素通りは0m。tests/footprints.mjs で旧配置領域との干渉を確認。
- tests/upper.mjs の鍵狙いでは12配置すべてで地上と階段の両方が勝利。配置11の被ダメージは地上275、上段179。配置3は地上160、上段265。tests/strongholds.mjs の東西各12戦では配置11で両方敗北。固定経路・反応0.25秒の自動操作で、勝率の推定には使えない。
- Chromiumの自動入力で跳躍板経由の山城0は42.3秒、機場3は54.7秒で勝利。画像はこの2戦。tests/sites-browser.mjs でAnchor追加、取消、再追加、模擬戦の地形を確認。旧ルール8の駅試験、再計算、精算を含む npm run check:dusk も実施。
- 同種編成が続くと同じ地形。地上直行が依然強く、守備機は高架を登って追撃しない。履歴の平面座標から通った高さは復元できない。次は人の試遊で初見の着地先の読みやすさと、敵の射線を見て進路を変更した場所を記録する。3分の遊び応えや実機性能は未検証。
