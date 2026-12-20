"""Выгрузка комнат, объектов и нужной графики из world.db для просмотрщика.

Запуск: python -I tools/export_world.py [world.db] [папка grafic]
База открывается только на чтение. Результат: viewer/data/world.js и viewer/assets/.
"""
import json
import shutil
import sqlite3
import sys
from pathlib import Path

GRID = 37
ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB = ROOT / "data" / "world.db"
DEFAULT_GRAFIC = ROOT / "data" / "grafic"


def decode_rle(text, size=GRID * GRID):
    """Раскладывает строку вида '0:314;2:3;1;...' в плоский список в порядке записи."""
    cells = []
    for chunk in text.split(";"):
        if chunk:
            value, _, count = chunk.partition(":")
            cells.extend([value] * (int(count) if count else 1))
    if len(cells) != size:
        raise ValueError(f"ожидалось {size} ячеек, получено {len(cells)}")
    return cells


def to_grid(flat):
    """Запись идёт змейкой: нечётные строки в обратную сторону. Результат grid[y][x]."""
    grid = [[None] * GRID for _ in range(GRID)]
    for k, value in enumerate(flat):
        y = k // GRID
        x = GRID - k % GRID - 1 if y % 2 else k % GRID
        grid[y][x] = value
    return grid


def num(value):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def tile_candidates(legend):
    """Файлы тайла по значению из tiles/subtiles вида 'Имя_кадр_сдвиг' (порядок как в клиенте)."""
    name, frame = (legend.split("_") + [""])[:2]
    if name in ("blank", "cycle"):
        return []
    files = [f"{name}_{frame}.png"] if frame else []
    return [f"tiles/bitmaps/{f}" for f in files + [f"{name}_1.png", f"{name}.png"]]


def model_candidate(model):
    """'grafic.landscape.a.b.c' -> 'landscape/a/b/c.png'; голое имя - из tilesprite."""
    if "." in model:
        return model.split(".", 1)[1].replace(".", "/") + ".png"
    return f"tilesprite/bitmaps/{model}.png"


class Assets:
    """Копирует в viewer/assets только используемые файлы и собирает их рамки из manifest.json."""

    def __init__(self, source):
        self.source = source
        self.dest = ROOT / "viewer" / "assets"
        self.manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
        self.bounds = {}

    def take(self, relative):
        """Возвращает относительный путь, если файл есть, и копирует его."""
        src = self.source / relative
        if not src.is_file():
            return None
        target = self.dest / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, target)
        box = self.manifest.get(relative)
        if box:
            self.bounds[relative] = [box["x"], box["y"], box["w"], box["h"]]
        return relative

    def first(self, candidates):
        return next(filter(None, (self.take(c) for c in candidates)), None)


def main():
    db_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DB
    assets = Assets(Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_GRAFIC)
    shutil.rmtree(assets.dest, ignore_errors=True)

    db = sqlite3.connect(f"file:{db_path.as_posix()}?mode=ro", uri=True)

    objects = {}
    for object_id, room_id, dest_id, cls, name, hidden, attrs in db.execute(
            "select object_id, room_id, dest_id, class, name, hidden, attributes from room_objects"):
        a = json.loads(attrs) if attrs else {}
        coords = a.get("coords") or {}
        # цель перехода: у выходов в dest, у входов в инстансы в instance
        dest = (a.get("dest") or {}).get("room_id") or (a.get("instance") or {}).get("room_id")
        objects.setdefault(room_id, []).append({
            "id": object_id,
            "class": cls,
            "name": name or a.get("name") or "",
            "hidden": int(bool(hidden)),
            "x": num(coords.get("x")),
            "y": num(coords.get("y")),
            "model": a.get("model") or "",
            "dest": num(dest) if dest is not None else dest_id,
        })

    legends = {}   # значение тайла -> номер в словаре; в комнатах хранятся номера

    def legend_index(value):
        return legends.setdefault(value, len(legends))

    rooms, bad = [], []
    for room_id, name, zone, world, wx, wy, cemetery, attrs in db.execute(
            "select room_id, name, zone_id, world_id, world_x, world_y, cemetery, attributes from rooms order by room_id"):
        a = json.loads(attrs)
        try:
            cell_types = to_grid(decode_rle(a["map"]))
            floor = to_grid(decode_rle(a["tiles"]))
            under = to_grid(decode_rle(a["subtiles"]))
        except (KeyError, ValueError) as e:
            bad.append((room_id, str(e)))
            continue
        rooms.append({
            "id": room_id, "name": name, "zone": zone, "world": world, "wx": wx, "wy": wy,
            "cemetery": cemetery, "test": a.get("test"),
            "map": ["".join(row) for row in cell_types],
            "tiles": [legend_index(v) for row in floor for v in row],
            "subtiles": [legend_index(v) for row in under for v in row],
            "objects": objects.get(room_id, []),
        })

    tile_files = {legend: assets.first(tile_candidates(legend)) for legend in legends}
    models = {o["model"] for r in rooms for o in r["objects"] if o["model"]}
    model_files = {m: assets.first([model_candidate(m)]) for m in models}

    data = {
        "grid": GRID,
        "rooms": rooms,
        "legends": list(legends),
        "tileFiles": {k: v for k, v in tile_files.items() if v},
        "modelFiles": {k: v for k, v in model_files.items() if v},
        "bounds": assets.bounds,
    }
    out = ROOT / "viewer" / "data" / "world.js"
    out.parent.mkdir(parents=True, exist_ok=True)
    # .js вместо .json: страница открывается двойным кликом, fetch() по file:// браузер блокирует
    out.write_text("window.WORLD=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";", encoding="utf-8")

    size = sum(f.stat().st_size for f in assets.dest.rglob("*") if f.is_file()) // 1024
    print(f"комнат: {len(rooms)}, объектов: {sum(len(r['objects']) for r in rooms)}, данные: {out.stat().st_size // 1024} КБ")
    print(f"тайлов: {len(data['tileFiles'])} из {len(legends)}, моделей: {len(data['modelFiles'])} из {len(models)}, "
          f"картинок: {len(assets.bounds)}, {size} КБ")
    if bad:
        print("не разобраны:", bad)
        sys.exit(1)


if __name__ == "__main__":
    main()
