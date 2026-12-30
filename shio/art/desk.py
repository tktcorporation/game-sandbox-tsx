"""An opt-in modelling file with a single movable assembly.
Only run after exporting the game scene. Export a tiny placement change
from the saved project with read_stack.py. Don't ship the edit workspace.
"""
from mathutils import Euler, Matrix


def desk_file():
    pieces = collections['16 Radio stack'].objects
    assert len(pieces) == 1, 'The basket and its shell must move together.'
    basket = pieces[0]
    pivot = Vector((stack_x, 31.5, 0))
    basket.data.transform(Matrix.Translation(-pivot))
    basket.location = pivot
    basket.name = 'MOVE_X'
    basket['placement'] = 'radio_stack_x'
    basket['index'] = stack_index
    basket['note'] = 'G X    -11.6 ... -9.6 m'
    basket.lock_location = (False, True, True)
    basket.lock_rotation = basket.lock_scale = (True, True, True)
    basket.show_name = True
    for other in sc.objects:
        other.select_set(False)
        if other != basket:
            other.hide_select = True
    basket.select_set(True)
    bpy.context.view_layer.objects.active = basket
    bpy.context.view_layer.update()
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.region_3d.view_perspective = 'PERSP'
            view.region_3d.view_distance = 8.6
            view.region_3d.view_location = pivot+Vector((0,0,.8))
            view.region_3d.view_rotation = Euler((.636,0,.13)).to_quaternion()
            view.overlay.show_overlays = True
            view.overlay.show_floor = False
            view.overlay.show_cursor = False
            view.shading.type = 'SOLID'
            view.shading.color_type = 'VERTEX'
    note = bpy.data.texts['READ ME - 潮待ち']
    note.write("""
このファイルは配置比較用です。無線室前の魚箱 MOVE_X だけを選択し、G X 1 Enter で東に1m。
X の有効範囲は -11.6 から -9.6 m まで。オブジェクトモードで移動し、別名で保存します。
生成元の shio/ で sh art/from-blender.sh 変更後.blend build/try01 を実行すると、
配置差分、光と当たり判定を再計算した地形、遊べるHTMLが新しいフォルダに出ます。
このファイルの他の変更やガイドは出力されません。元位置の陰影と補助線は再生成までそのままです。
""")
    print('Desk:', basket.name, stack_x, len(basket.data.vertices), 'vertices')


desk_file()
