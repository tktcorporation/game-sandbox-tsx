"""Read-only overlays in the Blender source. Loaded by harbor.py after the GLB export."""
def make_guides():
    root = bpy.data.collections.new('00 Guides - toggle eye')
    root.hide_render = True
    sc.collection.children.link(root)
    root.color_tag = 'COLOR_03'

    def layer(name):
        col = bpy.data.collections.new(name)
        root.children.link(col)
        return col

    def add(col, name, data, role, colour):
        obj = bpy.data.objects.new(name, data)
        obj['reference'] = role
        obj.color = (*colour, 1)
        obj.display_type = 'WIRE'
        obj.show_in_front = True
        obj.hide_render = True
        obj.hide_select = True
        col.objects.link(obj)
        return obj

    def marker(col, name, p, size, role, colour, shape='CUBE'):
        ob = add(col, name, None, role, colour)
        ob.empty_display_type = shape
        ob.empty_display_size = 1
        ob.location = p
        ob.scale = size
        return ob

    def line(col, name, coords, role, colour):
        curve = bpy.data.curves.new(name, 'CURVE')
        curve.dimensions = '3D'
        loop = curve.splines.new('POLY')
        loop.points.add(len(coords) - 1)
        for pt, v in zip(loop.points, coords):
            pt.co = (*v, 1)
        loop.use_cyclic_u = True
        return add(col, name, curve, role, colour)

    objects = layer('01 - Interactions')
    marker(objects, 'One metre', (0, -6.5, .5), (.5, .5, .5), 'metre', (1, 1, 1))
    marker(objects, 'Player eye', (0, -5, 1.635), (.17,) * 3, 'start', (.1, 1, .9), 'SPHERE')
    for tag, name, x, y, z, value, area in meta['cases']:
        ob = marker(objects, tag+' - '+name, (x, y, z+.28), (.42, .31, .28), 'case', (1, .52, .03))
        ob['id'] = tag
        ob['points'] = value
        ob['area'] = area
        ob.show_name = True
    for tag, name, x, y, z in meta['exits']:
        ob = marker(objects, tag+' - '+name, (x, y, z+.08), (2.51,)*3, 'exit', (0, 1, .59), 'CIRCLE')
        ob.rotation_euler.x = math.pi/2
        ob.show_name = True
        ob['id'] = tag
    tracks = layer('02 - Patrol goals')
    routes = json.loads((Path(__file__).resolve().parents[1] / 'data' / 'patrols.json').read_text())
    palette = {'scout': (1, .32, .09), 'rush': (1, .72, .09), 'watch': (0, .88, .77)}
    for i, (kind, *points) in enumerate(routes):
        coords = [(p[0], p[1], (p[2] if len(p)>2 else 0)+.1) for p in points]
        ob = line(tracks, 'P%02d %s' % (i, kind), coords, 'goals', palette[kind])
        ob['unit'] = kind
        ob['index'] = i
        ob['note'] = 'Goal order only. Paths between goals are found at runtime.'
        for n, p in enumerate(coords):
            marker(tracks, 'P%02d.%d'%(i,n), p, (.14,)*3, 'target', palette[kind], 'SPHERE')
    solid = layer('03 - Body volumes')
    sight = layer('04 - Extra sight blockers')
    for typ, col in [('colliders',solid), ('sight',sight)]:
        for i, (x, X, y, Y, z, Z, label) in enumerate(meta[typ]):
            ob = marker(col, '%s %03d %s'%(typ,i,label), ((x+X)/2,(y+Y)/2,(z+Z)/2),
                        ((X-x)/2,(Y-y)/2,(Z-z)/2), typ, (.05, .72, 1) if typ=='colliders' else (1,.2,.07))
            ob['index'] = i
            ob['blocks_sight'] = label != 'rail'
    for i, (x, X, y, Y, z, Z) in enumerate(meta['ramps']):
        line(solid, 'Ramp %d'%i, [(x,y,z),(X,y,z),(X,Y,Z),(x,Y,Z)], 'ramp', (1, 1, .08))
    bpy.context.view_layer.update()
    tree = bpy.context.view_layer.layer_collection.children[root.name]
    tree.hide_viewport = True
    tree.children[solid.name].hide_viewport = True
    tree.children[sight.name].hide_viewport = True
    bpy.data.texts.new('READ ME - 潮待ち').write("""潮待ち｜汐見魚市場
画面右のアウトライナーで 00 Guides の目を開くと、回収点と巡回目標を表示。
03 と 04 の目を開くと接触面と視線を止める追加の面を表示。透過表示は端末によって異なります。
文字と目印はビューポートのオーバーレイをオンにしてください。カメラ 04 Plan は真上からの確認用です。
経路の線は巡回目標の順番です。機体の移動はゲーム中に経路探索します。
1 m = 1 unit. +X 右手、+Y 海、+Z 高さ。制作の正本は art/layout.py と data/patrols.json です。
ゲーム内の文字、水面、雲、可動物、機体、武器、照明の仕上げはブラウザで描きます。
手で変更する場合は別名保存。生成先を分けて sh art/generate.sh build/experiment を実行。
""")

make_guides()
