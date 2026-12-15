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
  另外寫 poses.json：每格的鏡頭與各零件位移，前端靠它把筆畫算到任意時間點。

.blend 原本的動畫會被清掉，拆法在這支腳本裡重新定義。
"""

import json
import math as M
import os
import sys

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector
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

# 輪框與外胎各是兩個半圓，接縫會被線稿畫成兩道橫線
for n in ("前輪", "後輪"):
    me = bpy.data.objects[n].data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.02)
    bm.to_mesh(me)
    bm.free()

def split(name, pick, src="車架"):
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
meshes = [o for o in s.objects if o.type == "MESH"]

bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
HOME = {o.name: o.location.copy() for o in meshes}
HROT = {o.name: Euler(o.rotation_euler) for o in meshes}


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
    move("左變把", off=ck + Vector((-14, -14, 4)), delay=0.25)
    move("右變把", off=ck + Vector((14, -14, 4)), delay=0.25)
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
    move("左變把", off=ck + Vector((-16, -8, 18)), delay=0.25)
    move("右變把", off=ck + Vector((16, -8, 18)), delay=0.25)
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
    if o.name not in ("前輪", "後輪"):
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


def surface(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def part_of(points, trees):
    """筆畫都貼在零件表面上，取樣幾點找最近的零件。"""
    picks = [points[round(q * (len(points) - 1) / 6)] for q in range(7)]
    return min(range(len(trees)), key=lambda n: sum(trees[n][0].find_nearest(trees[n][1] @ p)[3] for p in picks))


def strokes_of(obj, trees):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    mw = ev.matrix_world
    to_cam = cam.matrix_world.inverted()
    focal = cam.data.lens / cam.data.sensor_width * W
    out = []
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
            world = [mw @ Vector(pos[j * 3:j * 3 + 3]) for j in range(a, b)]
            pts = []
            for j, p in zip(range(a, b), world):
                v = world_to_camera_view(s, cam, p)
                depth = -(to_cam @ p).z
                pts.append([round(v.x * W, 2), round((1 - v.y) * H, 2), round(rad[j] * focal / depth, 3), round(depth, 3)])
            out.append({"part": part_of(world, trees), "points": pts})
    return out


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
    surfaces = [surface(o) for o in meshes]
    for i in range(OPTS["from"], OPTS["to"] + 1):
        path = os.path.join(OPTS["out"], f"strokes-{i:03d}.json")
        if os.path.exists(path):
            continue
        set_pose(i)
        trees = [(t, o.matrix_world.inverted()) for t, o in zip(surfaces, meshes)]
        data = {"width": W, "height": H, "outline": strokes_of(outline, trees) + strokes_of(detail, trees), "inner": strokes_of(gp, trees), "boxes": boxes()}
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        print(f"[render-bike] {OPTS['layout']} strokes {i + 1}/{count}", flush=True)


if OPTS["strokes"]:
    export_strokes()
else:
    main()
