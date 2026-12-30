# 潮待ちの素材とライセンス

|収録したもの|制作元と利用範囲|
|---|---|
|港の地形、運搬車、警備機、装備、魚、建物、標識、ロゴ、アイコン|この作品用のオリジナル。Blender用の `art/*.py`、Three.js用の `src/`、`index.html` から作成した。実在施設の寸法、製品や既存ゲームの地形を再現していない|
|色、汚れ、雲、濡れた路面、反射、霧|自作の頂点色、手続き生成したテクスチャ、シェーダー。撮影写真、外部のHDRI、既存ゲームのテクスチャを配信していない|
|足音、機械、銃、搬出、環境音|`src/sound.js` で作ったWeb Audioによる効果音。録音された第三者の音源、楽曲は使っていない。記録映像では同じ効果音をOfflineAudioContextで合成|
|日本語・数字|端末上のサンセリフ書体。Noto Sans CJK JP、游ゴシック等の指定はローカル書体の候補。フォントファイルを含まない|
|ブラウザ用Three.jsとアドオン|[three.js](https://github.com/mrdoob/three.js) 0.186.1、MIT。Copyright © 2010–2026 three.js authors。[同梱全文](THREE-LICENSE.txt) をビルド時にインストールした版と照合し、配布用の単体HTMLにも埋め込む。分割して再配布する際もライセンスを含める|
|試験・制作資料|[潮待ちの目標画](../docs/prompts/extraction-fps/trials/shio/reference.md)はこの依頼のために生成した設計資料。画面証拠はブラウザのキャプチャ。以前の試作資料の出典は[来歴](../docs/prompts/extraction-fps/origins/README.md)。外部作品の参考URLは閲覧先のみ。実景・他作品の配布素材は収録していない|

制作・検査用の [Blender](https://www.blender.org/about/license/) 4.3.2、[esbuild](https://github.com/evanw/esbuild/blob/main/LICENSE.md) 0.28.2、[Playwright](https://github.com/microsoft/playwright/blob/main/LICENSE) Core 1.63.0、Chromium、FFmpeg、Python、Pandocの実行ファイルは配布物に含めていない。作り直す場合はそれぞれの配布元のライセンスに従う。プロンプト閲覧ページにブラウザ用外部ライブラリは不要。

本書は依存物と出典の整理。プロジェクト固有のゲームや資料に、新しい第三者向けの利用許諾を設定するものではない。
