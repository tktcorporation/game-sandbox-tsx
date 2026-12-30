# 潮待ちの資料ノート

[先に書いた観察、架空の設定、平面と断面](README.md)　／　[参考資料の作り方](../../REFERENCES.md)

## 生成画像に依頼した構図

夜明けの一場面を決めるために ImageGen に渡した文。生成した[目標画](target.png)は今回の設計資料。ゲーム配信物、空、素材、テクスチャには含めていない。屋根高や機械の寸法はゲーム内の動作を試して決めた。実在する市場の測量値は未確認。

> Generate one striking, grounded environment reference for an original 3D first person video game. Landscape 16:9 wide, no overlay, no UI, no weapon, no people. Standing at eye level, outside at the mouth of an intimate wet Japanese fishing port wholesale market, a moody blue hour broken by a luminous warm apricot sunrise over the water. A believable small place. Foreground shaded rain-dark asphalt, drain, two scuffed thin white lines lead into depth, puddles reflecting warm lamps broken up by gravel. The left third is an open-sided market auction hall with steel posts, wet concrete and stacks of blue fish crates, deep petrol-blue corrugated metal fascia with big white painted Japanese characters 競り場, a broad cantilevered canopy, warm light strips underneath. On the right is an off-white weathered corrugated metal ice plant, an amber steel outdoor staircase climbing up and away from us to a catwalk attached to the right wall. A light jet of white frost streaming out of silver chiller equipment. In the middle distance, framed by the two buildings and *open sky* a red-orange overhead dock gantry crane with large hook across our path, beyond it blue water, silhouettes of a white fishing boat, a small red lighthouse and blue mountainous islands in the haze. Flecks of warm marigold paint and cream against deep teal, variations of wear, realistic lens, believable scale, readable geometry. A single small yellow cargo case at a market stall. Look like an exceptionally art-directed contemporary FPS gameplay space photographed in Japan, negative space to run through, convincing steel beams, dramatic natural sky and water, specular highlights, rich light, nothing futuristic except one small maintenance robot on the distant quay with a single tiny red sensor. No logos, no external borders, no split views, no text outside signs.

## 観察を決定に移す

|資料で見えること|プレイ中に確かめたいこと|実装と反例|
|---|---|---|
|目標画の左では、棚より手前の柱と奥の箱で、手前・奥が分かれる|初回の指示を消しても、最初の一品を選べるか|[白模型](blockout.jpg)では最初の品を柱が隠した。売台の端に寄せ、FPSの画角と待機の画角で再確認|
|目標画の右には、階段の下と上の空間が同時に見える|降りる前に下の巡回を確認できるか|下を貫通できる階段は弾道と見た目が食い違うため、側板を張って下を閉じた。保冷庫へ入る横断通路は踊り場の下に開けた|
|遠景の大きなフックの先に小さな灯台がある|室内から戻ったとき、一目で海側が分かるか|赤いクレーンの横梁、海面の反射、塔をそれぞれ現地の座標に置いた。冒頭案の連絡船を直す目標は、離れた場所からも変化が分かる灯台の再点灯に変更|
|路面の反射が温かい点列になっている|警備機の赤い目や回収品の黄色と競合するか|[初回の描画](first-pass.jpg)では製氷所の縦管で看板の文字が欠け、屋内の明るさが一様。管を動かし、屋内の光を場所ごとに調整|
|霧沢の車の前で、移動開始時刻だけで同じ経路の結果が異なった|同じ隙間を使う意味が、出るタイミングや装備で変わるか|地形の比較後に、巡回位置4種と出発時刻8種を交差させた。結果は[記録](README.md)から追える|

写真の複製や建築考証に関する主張はしない。後日、権利を確認した実写を追加するなら、競りの始業前と終了直後の同じ通路を比べる。荷物の流れに対して、濡れた床、電力設備、歩く人がいる位置を照合する。変える箇所を一つ選び、同じ高さと通り方を維持して差を測る。
