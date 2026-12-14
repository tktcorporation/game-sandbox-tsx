# 雨あがり

WebGL 2 と EXT_color_buffer_float に対応するブラウザで、開発サーバーの /alley/ を開く。起動は npm ci のあと npm run dev。npm run build:alley でテクスチャと Three.js を含む dist/alley.html も生成できる。

WASD で移動し、左 Shift で早歩き。ドラッグか矢印で視点を動かす。F で全画面、H で操作案内。タッチ操作は左下のパッドと右側のスワイプを使う。1〜4 キーまたは URL の #1〜#4 で、入口、カーブミラー、車の手前、曲がり角へ移動する。

![路地入口](offline.jpg)
![玄関](offlineLeft.jpg)
![曲がり角](offbend.jpg)

## 描画

- src/alley/bake.ts で静的な建物と光源をボクセル化し、26 方向からの拡散光を 2 回集める。起動時に計算した照度と空の遮蔽を 3D テクスチャに保存する。
- main.ts で生成画像の雲を球面に投影し、水平線付近の輝度を拡張して HDR 環境光を構成する。雲は固定で、体積シミュレーションは行わない。
- road.ts は反射用カメラの映像を水膜の厚みと舗装の凹凸に合わせて合成する。film.ts が自動露出、グレア、レンズ歪み、粒状感を処理する。
- 舗装と建材のマップは scripts/alley-asphalt.py と scripts/alley-surfaces.py で再生成できる。NumPy、SciPy、Pillow を使用。通常のビルドには同梱の WebP を使う。
