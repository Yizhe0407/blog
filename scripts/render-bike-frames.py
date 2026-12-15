"""從 bike_exploded.blend 出首頁拆解序列的 PNG 母片與線稿筆畫。

    blender -b <blend> --python scripts/render-bike-frames.py -- \
        --layout wide --out DIR [--count 72] [--from 0] [--to 71] [--extras] [--idmap] [--strokes]

--layout wide 出 3840x2160（桌機），tall 出 2160x3840（手機，零件改成上下堆疊）。
每格輸出 src-NNN.png 與 src-NNN.json（各零件在畫面上的外框，單位是畫面比例）。
--extras 只出最後一格的衍生圖：每個熱區一張高亮版 hl-<key>.png、點擊判定用的 idmap.png，
  以及 focus.png（只塗各熱區的代表零件，給標籤找引線的落點）。
--idmap 只出 idmap.png 與 focus.png（向量版不需要高亮圖，紅色填色由前端依 idmap 畫）。
--strokes 不出圖，改寫每格的線稿筆畫 strokes-NNN.json：outline／inner 各是一串筆畫，
  每筆是 {part: 零件編號, points: [[x, y, 半寬, 深度], ...]}，x、y、半寬的單位是出圖像素。
  另外寫 poses.json：每格的鏡頭與各零件位移，前端靠它把筆畫算到任意時間點；
  wheels.json：兩顆輪子完整的輻條、輪框線（含被擋住的）與第 0 格的遮擋圖，前端轉輪子時用；
  parts.json：依零件編號排的名稱與組好時的中心（世界座標），前端靠名稱找零件、靠中心找輪軸。

.blend 原本的動畫會被清掉，拆法在這支腳本裡重新定義。
"""

import base64
import json
import math as M
import os
import sys

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"layout": "wide", "out": None, "count": 72, "from": 0, "to": None, "extras": False,
            "strokes": False, "idmap": False}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("--extras", "--strokes", "--idmap"):
            opts[a[2:]] = True
        elif a in ("--layout", "--out", "--count", "--from", "--to"):
            i += 1
            opts[a[2:]] = argv[i]
        else:
            raise SystemExit(f"未知參數：{a}")
        i += 1
    if not opts["out"]:
        raise SystemExit("--out 為必填")
    if opts["layout"] not in ("wide", "tall"):
        raise SystemExit("--layout 只能是 wide 或 tall")
    opts["count"] = int(opts["count"])
    opts["from"] = int(opts["from"])
    opts["to"] = opts["count"] - 1 if opts["to"] is None else int(opts["to"])
    return opts


OPTS = parse_args()
TALL = OPTS["layout"] == "tall"
# Retina 全寬顯示需要約 2900px，4K 出圖後再裁掉空白
W, H = (2160, 3840) if TALL else (3840, 2160)
with open(os.path.join(HERE, "bike-hotspots.json"), encoding="utf-8") as f:
    HOTSPOTS = json.load(f)["hotspots"]
os.makedirs(OPTS["out"], exist_ok=True)

s = bpy.context.scene
s.frame_set(1)
s.render.resolution_x, s.render.resolution_y = W, H
s.render.resolution_percentage = 100
s.render.film_transparent = True
s.view_settings.view_transform = "Standard"
s.view_settings.look = "None"
s.eevee.taa_render_samples = 32
# 預設 1.5px 濾鏡會把線稿邊緣抹糊
s.render.filter_size = 0.75
s.render.image_settings.file_format = "PNG"
s.render.image_settings.color_mode = "RGBA"
cam = s.camera
cam.scale = (1, 1, 1)
cam.data.sensor_fit = "HORIZONTAL"
cam.data.sensor_width = 36


def lin(c):
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def hexc(h):
    h = h.lstrip("#")
    return lin(tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))


meshes = [o for o in s.objects if o.type == "MESH"]
for o in meshes:
    o.animation_data_clear()

# ── 模型整理 ────────────────────────────────────────────────────────────

# 車頭朝 -y，騎士的右手邊是 -x（傳動側），原模型的左右變把標反了
left, right = bpy.data.objects["右變把"], bpy.data.objects["左變把"]
left.name = "變把"
right.name, left.name = "右變把", "左變把"

# 輪框與外胎各是兩個半圓，接縫會被線稿畫成兩道橫線
for n in ("前輪", "後輪"):
    me = bpy.data.objects[n].data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.02)
    bm.to_mesh(me)
    bm.free()

def split(name, pick, src="車架", keep=False):
    """把 src 裡符合 pick 的網格塊拆成新物件；keep 時原物件不動，只複製一份。"""
    fr = bpy.data.objects[src]
    bm = bmesh.new()
    bm.from_mesh(fr.data)
    mw = fr.matrix_world
    seen, out = set(), set()
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, island = [v], []
        seen.add(v.index)
        while stack:
            x = stack.pop()
            island.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen:
                    seen.add(y.index)
                    stack.append(y)
        if pick([mw @ x.co for x in island]):
            out |= {x.index for x in island}
    o = fr.copy()
    o.data = fr.data.copy()
    o.name = name
    for c in fr.users_collection:
        c.objects.link(o)
    if not keep:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index in out], context="VERTS")
        bm.to_mesh(fr.data)
    bm.free()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in out], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()


# 前卡鉗整顆塞在叉肩裡，畫得到的只有一截油管，前叉抽出後會翹在上面
bpy.data.objects.remove(bpy.data.objects["前卡鉗"])

# 前叉（含叉肩）在原模型裡併在車架，拆成獨立物件才能從頭管抽出
split("前叉", lambda ps: max(p.y for p in ps) < -36)
# 車架只描剪影，五通孔另外拆出來才畫得到
split("五通", lambda ps: max(p.z for p in ps) < 30)
# 前叉只描剪影，遠側叉腳拆開才會在兩支叉腳之間留一條線；鏡頭都在 -x 側
split("前叉遠側", lambda ps: sum(p.x for p in ps) > 0 and min(p.z for p in ps) < 60, src="前叉")
# 煞車把要能單獨拉動。線稿仍照整支變把描，拆成兩個物件描的話接縫會多出線；煞車把只用來分辨哪一筆屬於它
LEVERS = {"front": ("左變把", "左煞車把"), "rear": ("右變把", "右煞車把")}


def is_lever(ps):
    """握把的每一塊都比煞車把高或比它靠後。"""
    return max(p.z for p in ps) < 82.1 and max(p.y for p in ps) < -60


for hood, lever in LEVERS.values():
    split(lever, is_lever, src=hood, keep=True)
    bpy.data.objects[lever].lineart.usage = "EXCLUDE"
    bpy.data.objects[lever].hide_render = True
meshes = [o for o in s.objects if o.type == "MESH"]

bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
HOME = {o.name: o.location.copy() for o in meshes}
HROT = {o.name: Euler(o.rotation_euler) for o in meshes}


def islands(o):
    """把一個物件裡互不相連的網格分開，回傳各塊的頂點編號。"""
    link = list(range(len(o.data.vertices)))

    def root(a):
        while link[a] != a:
            link[a] = link[link[a]]
            a = link[a]
        return a

    for e in o.data.edges:
        link[root(e.vertices[0])] = root(e.vertices[1])
    out = {}
    for v in o.data.vertices:
        out.setdefault(root(v.index), []).append(v.index)
    return list(out.values())


def without_lever(o):
    """變把去掉煞車把後的網格。"""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    gone = [i for ids in islands(o) if is_lever([o.matrix_world @ o.data.vertices[i].co for i in ids]) for i in ids]
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in gone], context="VERTS")
    data = o.data.copy()
    bm.to_mesh(data)
    bm.free()
    return data


BARE = {hood: without_lever(bpy.data.objects[hood]) for hood, _ in LEVERS.values()}


def hull(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    geom = bmesh.ops.convex_hull(bm, input=bm.verts)["geom"]
    pts = [v.co.copy() for v in geom if isinstance(v, bmesh.types.BMVert)]
    bm.free()
    return pts


# 取景要對齊看得到的線稿；外框盒的角常常離零件很遠，車子會被擠偏又縮小
HULL = {o.name: hull(o) for o in meshes}

# 面數很高的傳動零件只畫輪廓，不然線稿會糊成黑塊
for n in ("飛輪", "鏈條", "大盤", "後變"):
    la = bpy.data.objects[n].lineart
    la.use_crease_override = True
    la.crease_threshold = M.radians(40)

# ── 拆法 ────────────────────────────────────────────────────────────────
# 墊片、五通螺絲、碟盤跟著主零件走；水壺架、卡鉗、前變留在車架上

STEER = Vector((0, 0.29, 0.96))
SEAT = Vector((0, 0.28, 0.96))
PLAN = {}


def move(*names, off, delay=0.0):
    for n in names:
        PLAN[n] = (Vector(off), delay)


if not TALL:
    fw, rw, ck = Vector((0, -42, -4)), Vector((0, 42, -4)), STEER * 30
    move("前輪", "前碟盤", off=fw)
    move("後輪", "後碟盤", off=rw)
    move("前叉", "前叉遠側", off=-STEER * 24, delay=0.12)
    move("飛輪", off=rw + Vector((-22, 0, 0)), delay=0.2)
    move("後變", off=(-30, 30, -14), delay=0.25)
    move("鏈條", off=(-14, 4, -22), delay=0.2)
    move("大盤", off=(-28, 0, -6), delay=0.15)
    move("曲柄", "五通螺絲", off=(26, 0, -6), delay=0.15)
    move("右卡踏", off=(-50, -4, -10), delay=0.28)
    move("左卡踏", off=(48, -4, -10), delay=0.28)
    move("一體把", "墊片", off=ck, delay=0.05)
    move("右變把", "右煞車把", off=ck + Vector((-14, -14, 4)), delay=0.25)
    move("左變把", "左煞車把", off=ck + Vector((14, -14, 4)), delay=0.25)
    move("坐管", off=SEAT * 26, delay=0.1)
    move("坐墊", off=SEAT * 44, delay=0.15)
    move("水壺1", off=(-24, -10, 8), delay=0.3)
    move("水壺2", off=(-24, 8, 4), delay=0.3)
    # 方位 x、方位 y、仰角、焦距；組裝時 3/4 前方，拆開時轉向接近側面
    CAM = lambda k: (-1, -0.8 + 0.55 * k, 22 - 10 * k, 40 + 10 * k)
else:
    # 直式畫面寬度不夠，改成上下堆疊：上層座墊與把手、中層車架、下層輪子、最下層傳動
    ck = STEER * 62
    move("前輪", "前碟盤", off=(0, 0, -60))
    move("後輪", "後碟盤", off=(0, 0, -60))
    move("前叉", "前叉遠側", off=-STEER * 20, delay=0.12)
    move("飛輪", off=(-18, 0, -60), delay=0.2)
    move("後變", off=(-24, -6, -84), delay=0.25)
    move("鏈條", off=(-12, 0, -90), delay=0.2)
    move("大盤", off=(-20, 0, -100), delay=0.15)
    move("曲柄", "五通螺絲", off=(20, 0, -100), delay=0.15)
    move("右卡踏", off=(-40, 0, -106), delay=0.28)
    move("左卡踏", off=(38, 0, -106), delay=0.28)
    move("一體把", "墊片", off=ck, delay=0.05)
    move("右變把", "右煞車把", off=ck + Vector((-16, -8, 18)), delay=0.25)
    move("左變把", "左煞車把", off=ck + Vector((16, -8, 18)), delay=0.25)
    move("坐管", off=SEAT * 52, delay=0.1)
    move("坐墊", off=SEAT * 80, delay=0.15)
    move("水壺1", off=(-22, -6, 30), delay=0.3)
    move("水壺2", off=(-22, 8, 36), delay=0.3)
    CAM = lambda k: (-1, -1.2 + 0.45 * k, 14 - 2 * k, 32 + 4 * k)


def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def pose(k):
    for o in meshes:
        off, delay = PLAN.get(o.name, (Vector(), 0.0))
        o.location = HOME[o.name] + off * smooth((k - delay) / 0.6)
        o.rotation_euler = HROT[o.name]
    bpy.context.view_layer.update()


# ── 線稿：只畫看得到的線，外輪廓粗、內部細，兩端收筆 ─────────────────────

gp = bpy.data.objects["線稿"]
la = gp.modifiers["線稿"]
la.use_multiple_levels = False
la.level_start = la.level_end = 0
la.use_contour = False
la.use_intersection = la.use_crease = la.use_edge_mark = True
# 模型是 CAD 轉檔，零件內部有大量互相穿插的面，相交線只留輪框與外胎之間那圈
for o in meshes:
    if o.name not in ("前輪", "後輪") and not o.hide_render:
        o.lineart.usage = "NO_INTERSECTION"
la.chaining_image_threshold = 0.004
la.smooth_tolerance = 0.05
la.radius = 0.52
bpy.data.materials["黑色.001"].grease_pencil.color = (0.12, 0.11, 0.10, 1)

outline = gp.copy()
outline.data = gp.data.copy()
outline.name = "外輪廓"
s.collection.objects.link(outline)
ola = outline.modifiers["線稿"]
ola.use_contour = True
ola.use_crease = ola.use_intersection = ola.use_edge_mark = False
ola.radius = 1.44

# 細碎零件只描外形剪影，內部重疊的輪廓（飛輪齒片、鏈節、後變連桿）不畫；
# 水壺、把手這類零件只剩剪影會像沒畫完，另開一層畫完整輪廓
KEEP = ("五通", "坐管", "一體把", "坐墊", "曲柄", "水壺1", "水壺2")
keep = bpy.data.collections.new("保留細節")
rest = bpy.data.collections.new("只描剪影")
for o in meshes:
    (keep if o.name in KEEP else rest).objects.link(o)
detail = outline.copy()
detail.data = outline.data.copy()
detail.name = "細節輪廓"
s.collection.objects.link(detail)
# 用反選集合時剪影過濾會失效，所以兩邊各建一個集合
ola.source_collection = rest
ola.silhouette_filtering = "INDIVIDUAL"
detail.modifiers["線稿"].source_collection = keep
INKS = (gp, outline, detail)

for o in INKS:
    t = o.modifiers.new("taper", "GREASE_PENCIL_THICKNESS")
    t.use_custom_curve = True
    pts = t.custom_curve.curves[0].points
    pts[0].location = (0.0, 0.15)
    pts[1].location = (1.0, 0.15)
    pts.new(0.15, 1.0)
    pts.new(0.85, 1.0)
    t.custom_curve.update()
LINEART = [m for o in INKS for m in o.modifiers if m.type == "LINEART"]
# 貼著視線方向的管面會讓輪廓時有時無，畫成虛線
for m in LINEART:
    m.use_back_face_culling = True


def flat(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*rgb, 1)
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


PAPER = flat("paper", lin((0.968, 0.957, 0.933)))
RED = flat("highlight", hexc("#e04a2f"))


def paint(mat_for):
    for o in meshes:
        o.data.materials.clear()
        o.data.materials.append(mat_for(o.name))


# ── 鏡頭：每格依當下零件範圍取景，組裝時自然拉近 ──────────────────────────


def frame_camera(k):
    ax, ay, elev, lens = CAM(k)
    cam.data.lens = lens
    pts = [o.matrix_world @ p for o in meshes for p in HULL[o.name]]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    c = (lo + hi) / 2
    d = Vector((ax, ay, 0)).normalized()
    e = M.radians(elev)
    dirv = Vector((d.x * M.cos(e), d.y * M.cos(e), M.sin(e)))
    rot = (-dirv).to_track_quat("-Z", "Y")
    inv = rot.to_matrix().transposed()
    fx = lens / 36
    fy = fx * W / H
    # 手機版的第 0 格要夾在上下兩段文案之間，左右多留一點；拆開後疊成直欄，上下少留一點
    mx, my = (0.135, 0.07) if TALL else (0.08, 0.14)

    # 鏡頭在 c + dirv * dist、朝 -dirv 看，點在鏡頭座標的深度是 dist - u.z
    def project(us, dist):
        return [(0.5 + u.x / (dist - u.z) * fx, 0.5 + u.y / (dist - u.z) * fy, dist - u.z) for u in us]

    # 近處與遠處的點平移量不同，置中要反覆修正
    for _ in range(30):
        us = [inv @ (p - c) for p in pts]
        a, b = 30.0, 3000.0
        for _ in range(36):
            m = (a + b) / 2
            ok = all(mx < x < 1 - mx and my < y < 1 - my and z > 0 for x, y, z in project(us, m))
            a, b = (a, m) if ok else (m, b)
        vs = project(us, b)
        ox = (min(v[0] for v in vs) + max(v[0] for v in vs)) / 2 - 0.5
        oy = (min(v[1] for v in vs) + max(v[1] for v in vs)) / 2 - 0.5
        if abs(ox) < 5e-4 and abs(oy) < 5e-4:
            break
        w = b * 36 / lens
        c = c + rot.to_matrix() @ Vector((ox * w, oy * w * H / W, 0))
    cam.location = c + dirv * b
    cam.rotation_euler = rot.to_euler()
    bpy.context.view_layer.update()


def camera_path():
    """每格都貼緊最外側的零件取景，最外側換人時鏡頭會急轉，所以把位置沿時間平滑；頭尾兩格不變。"""
    last = OPTS["count"] - 1
    raw = []
    for i in range(last + 1):
        pose(i / last)
        frame_camera(i / last)
        raw.append(cam.location.copy())

    def at(i):
        if i < 0:
            return 2 * raw[0] - raw[-i]
        return 2 * raw[last] - raw[2 * last - i] if i > last else raw[i]

    sigma = 0.042 * last
    reach = min(last, int(4 * sigma))
    weights = [(d, M.exp(-d * d / (2 * sigma * sigma))) for d in range(-reach, reach + 1)]
    total = sum(w for _, w in weights)
    return [sum((at(i + d) * w for d, w in weights), Vector()) / total for i in range(last + 1)]


def show_lineart(on):
    for m in LINEART:
        m.show_viewport = on


def place(i):
    k = i / (OPTS["count"] - 1)
    pose(k)
    frame_camera(k)
    cam.location = CAMERA_PATH[i]
    bpy.context.view_layer.update()


def set_pose(i):
    show_lineart(False)
    place(i)
    show_lineart(True)


# 取景時每次 update 都會觸發線稿重算，關掉能快幾十倍
show_lineart(False)
CAMERA_PATH = camera_path()


def boxes():
    out = {}
    for o in meshes:
        sp = [world_to_camera_view(s, cam, o.matrix_world @ Vector(b)) for b in o.bound_box]
        xs = [p.x for p in sp]
        ys = [1 - p.y for p in sp]
        out[o.name] = [round(min(xs), 4), round(min(ys), 4), round(max(xs), 4), round(max(ys), 4)]
    return out


def render(path):
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    count = OPTS["count"]
    out = OPTS["out"]
    if not (OPTS["extras"] or OPTS["idmap"]):
        paint(lambda name: PAPER)
        for i in range(OPTS["from"], OPTS["to"] + 1):
            base = os.path.join(out, f"src-{i:03d}")
            if os.path.exists(base + ".png") and os.path.exists(base + ".json"):
                continue
            set_pose(i)
            with open(base + ".json", "w", encoding="utf-8") as f:
                json.dump(boxes(), f, ensure_ascii=False)
            render(base + ".png")
            print(f"[render-bike] {OPTS['layout']} {i + 1}/{count}", flush=True)
        return

    set_pose(count - 1)
    for spot in ([] if OPTS["idmap"] else HOTSPOTS):
        parts = set(spot["parts"])
        paint(lambda name: RED if name in parts else PAPER)
        render(os.path.join(out, f"hl-{spot['key']}.png"))
        print(f"[render-bike] {OPTS['layout']} highlight {spot['key']}", flush=True)

    # 點擊判定圖：每個熱區一種純色，其他零件塗黑擋住後方，不畫線、不反鋸齒
    black = flat("id-none", (0, 0, 0))
    id_mats = {spot["key"]: flat(f"id-{spot['key']}", tuple(c / 255 for c in spot["idColor"])) for spot in HOTSPOTS}
    for o in INKS:
        o.hide_render = True
    s.eevee.taa_render_samples = 1
    s.render.filter_size = 0
    key_of = {n: spot["key"] for spot in HOTSPOTS for n in spot["parts"]}
    paint(lambda name: id_mats[key_of[name]] if name in key_of else black)
    render(os.path.join(out, "idmap.png"))
    print(f"[render-bike] {OPTS['layout']} idmap", flush=True)
    # 同一個熱區常有好幾個零件（車架與前叉），只塗代表零件，引線的點才不會落到別的零件上
    focus_of = {spot.get("focus", n): spot["key"] for spot in HOTSPOTS for n in spot["parts"][:1]}
    paint(lambda name: id_mats[focus_of[name]] if name in focus_of else black)
    render(os.path.join(out, "focus.png"))
    print(f"[render-bike] {OPTS['layout']} focus", flush=True)


def surface(data, matrix=None):
    bm = bmesh.new()
    bm.from_mesh(data)
    if matrix:
        bm.transform(matrix)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


NUMBER = {o.name: i for i, o in enumerate(meshes)}
WHOLE = {hood: bpy.data.objects[hood].data for hood in BARE}
BARE_SURFACE = {hood: surface(data) for hood, data in BARE.items()}
# 煞車把的原點跟變把不同，換到變把的座標才能一起比
LEVER_SURFACE = {
    lever: surface(bpy.data.objects[lever].data, bpy.data.objects[hood].matrix_world.inverted() @ bpy.data.objects[lever].matrix_world)
    for hood, lever in LEVERS.values()
}


def part_of(points, trees):
    """筆畫都貼在零件表面上，取樣幾點找最近的零件。"""
    picks = [points[round(q * (len(points) - 1) / 6)] for q in range(7)]
    return min(trees, key=lambda n: sum(trees[n][0].find_nearest(trees[n][1] @ p)[3] for p in picks))


def cut_lever(part, points):
    """變把的一筆常常從握把連到煞車把，在交界切開；回傳 (零件編號, 起點, 終點)。"""
    for hood, lever in LEVERS.values():
        if meshes[part].name != hood:
            continue
        back = meshes[part].matrix_world.inverted()
        near = lambda tree, p: tree.find_nearest(back @ p)[3]
        on = [near(LEVER_SURFACE[lever], p) < near(BARE_SURFACE[hood], p) for p in points]
        cuts = [0] + [i for i in range(1, len(on)) if on[i] != on[i - 1]] + [len(on)]
        at = {True: NUMBER[lever], False: part}
        return [(at[on[a]], a, min(b + 1, len(on))) for a, b in zip(cuts[:-1], cuts[1:])]
    return [(part, 0, len(points))]


def curves_of(obj):
    """線稿算出來的每一筆：世界座標的點與對應的半寬。"""
    ev = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mw = ev.matrix_world
    for layer in ev.data.layers:
        fr = layer.current_frame()
        if not fr:
            continue
        dr = fr.drawing
        if "radius" not in dr.attributes:
            continue
        n = len(dr.attributes["position"].data)
        pos = [0.0] * (n * 3)
        rad = [0.0] * n
        dr.attributes["position"].data.foreach_get("vector", pos)
        dr.attributes["radius"].data.foreach_get("value", rad)
        offs = [o.value for o in dr.curve_offsets]
        for a, b in zip(offs[:-1], offs[1:]):
            yield [mw @ Vector(pos[j * 3:j * 3 + 3]) for j in range(a, b)], rad[a:b]


def strokes_of(obj, label):
    """label：把一筆（世界座標的點）分給哪些零件，回傳 (零件編號, 起點, 終點)。"""
    to_cam = cam.matrix_world.inverted()
    focal = cam.data.lens / cam.data.sensor_width * W
    out = []
    for world, rad in curves_of(obj):
        pts = []
        for p, r in zip(world, rad):
            v = world_to_camera_view(s, cam, p)
            depth = -(to_cam @ p).z
            pts.append([round(v.x * W, 2), round((1 - v.y) * H, 2), round(r * focal / depth, 3), round(depth, 3)])
        for part, a, b in label(world):
            out.append({"part": part, "points": pts[a:b]})
    return out


# 遮擋圖涵蓋的半徑與格數；前端照 wheels.json 裡的值讀
MASK_REACH = 28
MASK_SIZE = 192
# 這個半徑以內只有花鼓、輻條與氣嘴
RIM_INNER = 25.5
RIM_STEPS = 120


def rim_line(o, rad, hub, eye):
    """從鏡頭看出去輪框內緣的那一圈：輪子平面上每個角度由內往外，第一個被輪框擋住的半徑。"""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    bm.verts.ensure_lookup_table()
    # 輻條與氣嘴的根部插在輪框裡，要整塊拿掉
    inside = [i for ids in islands(o) if min(rad(bm.verts[i].co) for i in ids) < RIM_INNER for i in ids]
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in inside], context="VERTS")
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    out = []
    for i in range(RIM_STEPS):
        a = i / RIM_STEPS * M.tau
        r = RIM_INNER - 3
        while not tree.ray_cast(eye, Vector((hub.x, hub.y + r * M.cos(a), hub.z + r * M.sin(a))) - eye)[0]:
            r += 0.02
            if r > MASK_REACH:
                raise SystemExit(f"{o.name} 在 {M.degrees(a):.0f} 度找不到輪框")
        out.append(round(r, 2))
    return out


def mask(center, reach, size, eye, blocked):
    """center 周圍、左右不變的平面上切成方格，逐格問從鏡頭看過去是不是被擋住。"""
    bits = []
    for row in range(size):
        for col in range(size):
            y, z = (((v + 0.5) / size * 2 - 1) * reach for v in (col, row))
            ray = Vector((center.x, center.y + y, center.z + z)) - eye
            bits.append(blocked(ray.normalized(), ray.length))
    return bits


def solid(bits, size):
    """視線會穿過鏈節間的小洞，留下碎點；每格改看周圍 5×5 的多數。"""
    near = range(-2, 3)
    at = lambda row, col: bits[min(size - 1, max(0, row)) * size + min(size - 1, max(0, col))]
    return [sum(at(r + i, c + j) for i in near for j in near) > 12 for r in range(size) for c in range(size)]


def packed(bits):
    return base64.b64encode(bytes(sum(b << i for i, b in enumerate(bits[j:j + 8])) for j in range(0, len(bits), 8))).decode()


# 踩踏板時整組一起轉的零件，分左右兩側各算一張遮擋圖；plane 是那一側的左右位置
CRANK_SIDES = {"right": (-7, ("大盤", "右卡踏")), "left": (7, ("曲柄", "五通螺絲", "左卡踏"))}
CRANK = [n for _, names in CRANK_SIDES.values() for n in names]
CRANK_REACH = 38
CRANK_SIZE = 288
CRANK_STEPS = 24


def export_wheels(path):
    """線稿只有看得到的線，輪子轉起來會缺輻條也不知道誰擋在前面，所以另外存完整的輻條與輪框線，
    以及第 0 格從鏡頭看過去，輪子平面（x = 輪心）上的每一點有沒有被其他零件擋住。"""
    place(0)
    world = {o.name: surface(o.data, o.matrix_world) for o in meshes}
    eye = cam.location
    out = {"reach": MASK_REACH, "size": MASK_SIZE}
    for key, name in (("front", "前輪"), ("rear", "後輪")):
        o = bpy.data.objects[name]
        hub = HOME[name]
        rad = lambda p: M.hypot(p.y - hub.y, p.z - hub.z)
        spokes = []
        for ids in islands(o):
            ps = [o.matrix_world @ o.data.vertices[i].co for i in ids]
            rs = [rad(p) for p in ps]
            lo, hi = min(rs), max(rs)
            # 輻條：從花鼓一路到輪框、面數很少的細長條
            if lo < 5 and 20 < hi < 28 and len(ps) < 100:
                ends = [[p for p, r in zip(ps, rs) if abs(r - e) < 1] for e in (lo, hi)]
                spokes.append([round(v, 2) for e in ends for v in sum(e, Vector()) / len(e)])
        others = [t for n, t in world.items() if n != name and n not in CRANK]
        bits = mask(hub, MASK_REACH, MASK_SIZE, eye, lambda ray, far: any(t.ray_cast(eye, ray, far)[0] for t in others))
        rim = rim_line(o, rad, hub, eye)
        out[key] = {"spokes": spokes, "rim": rim, "hidden": packed(bits)}
        print(f"[render-bike] {OPTS['layout']} {name} 輻條 {len(spokes)}，輪框線半徑 {min(rim)}–{max(rim)}，被擋住 {sum(bits) / len(bits):.0%}", flush=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f)


def lines_behind(covers, curves, trees, skip):
    """線條裡被 covers 擋住的部分，每段 [起點 xyz, 終點 xyz, 兩端半寬, 零件編號]；skip 的零件不要。"""
    eye = cam.location

    def behind(p):
        ray = p - eye
        return any(t.ray_cast(eye, ray.normalized(), ray.length)[0] for t in covers)

    segs = []
    for points, rad in curves:
        part = part_of(points, trees)
        if meshes[part].name in skip:
            continue
        for a, b, ra, rb in zip(points, points[1:], rad, rad[1:]):
            n = max(1, M.ceil((b - a).length / 0.2))
            cuts = [a.lerp(b, i / n) for i in range(n + 1)]
            on = [i for i in range(n) if behind(cuts[i]) or behind(cuts[i + 1])]
            if on:
                lo, hi = on[0], on[-1] + 1
                r = lambda i: ra + (rb - ra) * i / n
                segs.append([round(v, 3) for v in (*cuts[lo], *cuts[hi], r(lo), r(hi))] + [part])
    return segs


# 煞車把的遮擋圖：涵蓋的半徑與格數
COVER_REACH = 9
COVER_SIZE = 192


def export_levers(path, trees):
    """線稿沒有被煞車把擋住的線，拉動時後面會空一塊，所以拿掉煞車把再描一次，只留它後面的部分。"""
    for hood in BARE:
        bpy.data.objects[hood].data = BARE[hood]
    set_pose(0)
    eye = cam.location.copy()
    curves = [c for ink in (outline, detail, gp) for c in curves_of(ink)]
    world = {o.name: surface(o.data, o.matrix_world) for o in meshes}
    out = {"reach": COVER_REACH, "size": COVER_SIZE}
    for key, (_, lever) in LEVERS.items():
        tree = world[lever]
        others = [t for n, t in world.items() if n != lever]

        def in_front(ray, _):
            hit = tree.ray_cast(eye, ray)[3]
            return hit is not None and not any(t.ray_cast(eye, ray, hit)[0] for t in others)

        segs = lines_behind([tree], curves, trees, BARE)
        bits = mask(HOME[lever], COVER_REACH, COVER_SIZE, eye, in_front)
        out[key] = {"cover": packed(bits), "behind": segs}
        print(f"[render-bike] {OPTS['layout']} {lever} 後面的線 {len(segs)} 段，遮擋 {sum(bits) / len(bits):.0%}", flush=True)
    for hood in BARE:
        bpy.data.objects[hood].data = WHOLE[hood]
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f)


# 會跟著輪子或踏板走的零件：遮擋圖涵蓋的半徑與格數
GEARS = {"frontDisc": ("前碟盤", 9, 128), "rearDisc": ("後碟盤", 9, 128), "cassette": ("飛輪", 8, 128), "chain": ("鏈條", 29, 256)}


def chain_loop():
    """滾子中心排成一圈（y、z），方向是踩踏板時鏈條走的方向。"""
    o = bpy.data.objects["鏈條"]
    left = []
    for ids in islands(o):
        ps = [o.matrix_world @ o.data.vertices[i].co for i in ids]
        # 滾子：左右長、側面看是圓的
        if max(max(p[k] for p in ps) - min(p[k] for p in ps) for k in (1, 2)) < 0.5:
            c = sum(ps, Vector()) / len(ps)
            left.append(Vector((c.y, c.z)))
    loop = [left.pop()]
    while left:
        loop.append(left.pop(min(range(len(left)), key=lambda i: (left[i] - loop[-1]).length)))
    steps = [(b - a).length for a, b in zip(loop, loop[1:] + loop[:1])]
    if max(steps) > 1.5 * min(steps):
        raise SystemExit(f"鏈條接不成一圈：間距 {min(steps):.2f}–{max(steps):.2f}")
    area = sum(a.x * b.y - b.x * a.y for a, b in zip(loop, loop[1:] + loop[:1]))
    return loop if area > 0 else loop[::-1]


def wrap_radius(loop, name):
    """鏈條繞在齒盤上的半徑：離軸心最近的那些滾子。name 的中心要在軸心上，大盤連著曲柄所以不行。"""
    axis = Vector((HOME[name].y, HOME[name].z))
    rs = sorted((p - axis).length for p in loop)
    return round(sum(rs[:8]) / 8, 3)


def export_gears(path):
    """線稿只有看得到的線，零件轉起來會缺線，所以每個零件單獨描一次完整的線，另外存遮擋圖。"""
    usage = {o: o.lineart.usage for o in meshes}
    place(0)
    eye = cam.location.copy()
    world = {o.name: surface(o.data, o.matrix_world) for o in meshes}
    out = {"strokes": [], "masks": {}}
    for key, (name, reach, size) in GEARS.items():
        for o in meshes:
            o.lineart.usage = usage[o] if o.name == name else "EXCLUDE"
        set_pose(0)
        lines = [q for ink in INKS for q in strokes_of(ink, lambda points: [(NUMBER[name], 0, len(points))])]
        blockers = [t for n, t in world.items() if n not in (name, "前輪", "後輪", *CRANK)]
        # 輻條跟碟盤一起轉，不能當成固定的遮擋；花鼓是圓的可以
        for wheel in ("前輪", "後輪"):
            o, hub = bpy.data.objects[wheel], HOME[wheel]
            keep = {i for ids in islands(o) if max(M.hypot(p.y - hub.y, p.z - hub.z) for p in (o.matrix_world @ o.data.vertices[i].co for i in ids)) < 6 for i in ids}
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context="VERTS")
            bm.transform(o.matrix_world)
            blockers.append(BVHTree.FromBMesh(bm))
            bm.free()
        bits = solid(mask(HOME[name], reach, size, eye, lambda ray, far: any(t.ray_cast(eye, ray, far)[0] for t in blockers)), size)
        out["strokes"] += lines
        out["masks"][key] = {"reach": reach, "hidden": packed(bits)}
        print(f"[render-bike] {OPTS['layout']} {name} 單獨描 {len(lines)} 筆，被擋住 {sum(bits) / len(bits):.0%}", flush=True)
    for o, u in usage.items():
        o.lineart.usage = u
    loop = chain_loop()
    out["loop"] = [round(v, 3) for p in loop for v in p]
    out["ring"], out["cog"] = wrap_radius(loop, "五通螺絲"), wrap_radius(loop, "後輪")
    print(f"[render-bike] 滾子 {len(loop)}，大盤半徑 {out['ring']}，飛輪半徑 {out['cog']}", flush=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f)


def spindle(name):
    """踏板軸心（y、z）：最靠近曲柄的那一小段就是軸。"""
    o = bpy.data.objects[name]
    ps = [o.matrix_world @ v.co for v in o.data.vertices]
    near = min(abs(p.x) for p in ps)
    ps = [p for p in ps if abs(p.x) < near + 0.5]
    return Vector((0, *((min(p[k] for p in ps) + max(p[k] for p in ps)) / 2 for k in (1, 2))))


def export_crank(path, trees):
    """曲柄轉到不同角度，看得到的輪廓不一樣，所以每隔幾度描一次完整的線；踏板一直保持水平。"""
    place(0)
    eye = cam.location.copy()
    bb = Vector((0, HOME["五通螺絲"].y, HOME["五通螺絲"].z))
    spindles = {n: spindle(n) for n in ("右卡踏", "左卡踏")}
    still = [surface(o.data, o.matrix_world) for o in meshes if o.name not in CRANK]
    covers = [surface(bpy.data.objects[n].data, bpy.data.objects[n].matrix_world) for n in CRANK]
    usage = {o: o.lineart.usage for o in meshes}

    for o in meshes:
        o.lineart.usage = "EXCLUDE" if o.name in CRANK else usage[o]
    set_pose(0)
    curves = [c for ink in INKS for c in curves_of(ink)]
    hub = HOME["後輪"]
    # 踩踏板一定會帶動後輪與鏈條，它們另外畫
    behind = [q for q in lines_behind(covers, curves, trees, ("飛輪", "鏈條", "後碟盤"))
              if meshes[q[8]].name != "後輪" or not 2.9 <= M.hypot((q[1] + q[4]) / 2 - hub.y, (q[2] + q[5]) / 2 - hub.z) <= 28]

    for o in meshes:
        o.lineart.usage = usage[o] if o.name in CRANK else "EXCLUDE"
    rest = {n: bpy.data.objects[n].matrix_world.copy() for n in CRANK}
    surfaces = {n: surface(bpy.data.objects[n].data) for n in CRANK}
    frames, masks = [], {side: [] for side in CRANK_SIDES}
    for i in range(CRANK_STEPS):
        turn = Matrix.Rotation(i / CRANK_STEPS * M.tau, 4, "X")
        show_lineart(False)
        for n in CRANK:
            swing = turn @ (spindles[n] - bb) - (spindles[n] - bb) if n in spindles else None
            bpy.data.objects[n].matrix_world = (Matrix.Translation(swing) if swing else Matrix.Translation(bb) @ turn @ Matrix.Translation(-bb)) @ rest[n]
        bpy.context.view_layer.update()
        show_lineart(True)
        here = {NUMBER[n]: (surfaces[n], bpy.data.objects[n].matrix_world.inverted()) for n in CRANK}
        frames.append([q for ink in INKS for q in strokes_of(ink, lambda points: [(part_of(points, here), 0, len(points))])])
        for side, (x, names) in CRANK_SIDES.items():
            own = [surface(bpy.data.objects[n].data, bpy.data.objects[n].matrix_world) for n in names]

            def in_front(ray, _):
                hits = [h for h in (t.ray_cast(eye, ray)[3] for t in own) if h is not None]
                return bool(hits) and not any(t.ray_cast(eye, ray, min(hits))[0] for t in still)

            bits = mask(Vector((x, bb.y, bb.z)), CRANK_REACH, CRANK_SIZE, eye, in_front)
            rim = (0, CRANK_SIZE - 1)
            if any(b and (n % CRANK_SIZE in rim or n // CRANK_SIZE in rim) for n, b in enumerate(bits)):
                raise SystemExit(f"曲柄轉到第 {i} 個角度時超出遮擋圖，CRANK_REACH 要加大")
            masks[side].append(packed(bits))
    show_lineart(False)
    for o, u in usage.items():
        o.lineart.usage = u
    sides = {}
    for side, (x, _) in CRANK_SIDES.items():
        bits = mask(Vector((x, bb.y, bb.z)), CRANK_REACH, CRANK_SIZE, eye, lambda ray, far: any(t.ray_cast(eye, ray, far)[0] for t in still))
        sides[side] = {"x": x, "hidden": packed(solid(bits, CRANK_SIZE)), "covers": masks[side]}
    out = {"reach": CRANK_REACH, "frames": frames, "sides": sides, "behind": behind, "spindles": {n: [round(p.y, 3), round(p.z, 3)] for n, p in spindles.items()}}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f)
    print(f"[render-bike] {OPTS['layout']} 曲柄 {len(frames)} 個角度，共 {sum(map(len, frames))} 筆，後面的線 {len(behind)} 段", flush=True)


def export_strokes():
    count = OPTS["count"]
    poses = []
    for i in range(count):
        place(i)
        poses.append({
            "camera": [v for row in cam.matrix_world.inverted()[:3] for v in row],
            "focal": cam.data.lens / cam.data.sensor_width * W,
            "offsets": [v for o in meshes for v in o.location - HOME[o.name]],
        })
    with open(os.path.join(OPTS["out"], "poses.json"), "w", encoding="utf-8") as f:
        json.dump(poses, f, separators=(",", ":"))
    with open(os.path.join(OPTS["out"], "parts.json"), "w", encoding="utf-8") as f:
        json.dump([{"name": o.name, "center": [round(v, 2) for v in HOME[o.name]]} for o in meshes], f, ensure_ascii=False)
    export_wheels(os.path.join(OPTS["out"], "wheels.json"))
    export_gears(os.path.join(OPTS["out"], "gears.json"))
    surfaces = [surface(o.data) for o in meshes]
    drawn = lambda: {i: (t, o.matrix_world.inverted()) for i, (t, o) in enumerate(zip(surfaces, meshes)) if o.name not in LEVER_SURFACE}
    place(0)
    export_levers(os.path.join(OPTS["out"], "levers.json"), drawn())
    place(0)
    export_crank(os.path.join(OPTS["out"], "crank.json"), drawn())
    for i in range(OPTS["from"], OPTS["to"] + 1):
        path = os.path.join(OPTS["out"], f"strokes-{i:03d}.json")
        if os.path.exists(path):
            continue
        set_pose(i)
        trees = drawn()
        label = lambda points: cut_lever(part_of(points, trees), points)
        data = {"width": W, "height": H, "outline": strokes_of(outline, label) + strokes_of(detail, label), "inner": strokes_of(gp, label), "boxes": boxes()}
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        print(f"[render-bike] {OPTS['layout']} strokes {i + 1}/{count}", flush=True)


if OPTS["strokes"]:
    export_strokes()
else:
    main()
