"""Build the local IU scene. Requires Python 3.10+ and shapely 2."""

from pathlib import Path
import tempfile
import urllib.request
import json
from shapely.geometry import Polygon, LineString, box
from collections import Counter

d = Path(tempfile.gettempdir())
nodes, ways, rels = {}, {}, {}
for i in range(4):
    x = -86.543 + i % 2 * 0.0195
    y = 39.152 + i // 2 * 0.0155
    u = f"https://api.openstreetmap.org/api/0.6/map.json?bbox={x:.5f},{y:.5f},{x+.0195:.5f},{y+.0155:.5f}"
    p = d / f"eco-{i}.json"
    if not p.exists():
        with urllib.request.urlopen(
            urllib.request.Request(u, headers={"User-Agent": "EcoTwinStudentMap/1.0"}),
            timeout=40,
        ) as r:
            p.write_bytes(r.read())
    a = json.loads(p.read_bytes())
    for e in a["elements"]:
        {"way": ways, "node": nodes, "relation": rels}[e["type"]][e["id"]] = e
print(len(nodes), len(ways), len(rels))
center = [-86.52355, 39.16749]


def loc(n):
    return (
        round((n["lon"] - center[0]) * 86433, 1),
        round((center[1] - n["lat"]) * 111019, 1),
    )


points = {i: loc(n) for i, n in nodes.items()}
trees = [
    points[i] for i, n in nodes.items() if n.get("tags", {}).get("natural") == "tree"
]
buildings = []
roads = []
areas = []
bounds = box(-1580, -1580, 1580, 1580)
seen = set()
for r in rels.values():
    for m in r["members"]:
        if (
            m["type"] == "way"
            and m["role"] == "outer"
            and m["ref"] in ways
            and "building" in r["tags"]
        ):
            w = ways[m["ref"]]
            w["tags"] = {**r["tags"], **w.get("tags", {})}


def number(v, default):
    try:
        return float(str(v).replace(" m", "").strip("m"))
    except ValueError:
        return default


def coords(g):
    return [[round(x, 1), round(z, 1)] for x, z in g.coords]


cnt = Counter()
for w in ways.values():
    t = w.get("tags", {})
    p = [points[i] for i in w["nodes"] if i in points]
    if len(p) < 2:
        continue
    h = t.get("highway")
    if (
        (h or t.get("waterway") in ("stream", "river", "ditch", "drain"))
        and t.get("area") != "yes"
        and t.get("tunnel") != "culvert"
    ):
        typ = (
            "stream"
            if not h
            else (
                "path"
                if h
                in (
                    "footway",
                    "steps",
                    "path",
                    "cycleway",
                    "pedestrian",
                    "bridleway",
                    "track",
                )
                else "road"
            )
        )
        width = number(
            t.get("width"),
            {
                "primary": 15,
                "secondary": 13,
                "tertiary": 11,
                "residential": 7,
                "service": 4,
                "footway": 2.2,
                "cycleway": 3,
                "pedestrian": 4,
            }.get(h, {"path": 2, "road": 8, "stream": 4.5}[typ]),
        )
        ls = LineString(p).intersection(bounds)
        for line in getattr(ls, "geoms", [ls]):
            if line.length > 0.5:
                roads.append(
                    dict(kind=typ, width=width, points=coords(line.simplify(0.3)))
                )
    if len(p) < 4 or p[0] != p[-1]:
        continue
    poly = Polygon(p)
    if not poly.is_valid:
        poly = poly.buffer(0)
    if not poly.intersects(bounds):
        continue
    if t.get("building") and t.get("building") not in (
        "roof",
        "no",
        "construction",
        "demolished",
    ):
        if poly.area < 12 or poly.geom_type != "Polygon":
            continue
        name = t.get("name", "")
        levels = number(t.get("building:levels"), 0)
        height = number(t.get("height"), 0)
        if not height:
            if levels:
                height = levels * 3.5
                source = "levels"
                cnt["levels"] += 1
            else:
                height = (
                    5
                    if poly.area < 120
                    else (
                        8
                        if poly.area < 400
                        else 12 if poly.area < 900 else 16 if poly.area < 2400 else 20
                    )
                )
                source = "estimated"
                cnt["estimated"] += 1
        else:
            source = "tagged"
            cnt["tagged"] += 1
        shape = poly.simplify(0.35)
        if shape.wkb in seen:
            continue
        seen.add(shape.wkb)
        buildings.append(
            dict(
                name=name,
                heightSource=source,
                points=coords(shape.exterior)[:-1],
                height=round(min(max(height, 2), 85), 1),
            )
        )
        if name in (
            "Indiana Memorial Union",
            "Herman B Wells Library",
            "Sample Gates",
            "Lilly Library",
            "Student Building",
            "Memorial Stadium",
        ):
            print(name, poly.centroid, poly.area)
        continue
    land = t.get("landuse")
    nat = t.get("natural")
    leisure = t.get("leisure")
    k = (
        "parking"
        if t.get("amenity") == "parking"
        else (
            "wood"
            if nat in ("wood", "scrub") or land == "forest"
            else (
                "water"
                if nat == "water" or leisure == "swimming_pool"
                else (
                    "grass"
                    if land
                    in (
                        "meadow",
                        "grass",
                        "recreation_ground",
                        "village_green",
                        "flowerbed",
                    )
                    or leisure
                    in ("park", "garden", "pitch", "golf_course", "recreation_ground")
                    or nat == "grassland"
                    else None
                )
            )
        )
    )
    if k:
        geom = poly.intersection(bounds)
        for g in getattr(geom, "geoms", [geom]):
            if g.area > 10 and g.geom_type == "Polygon":
                areas.append(dict(kind=k, points=coords(g.simplify(0.4).exterior)[:-1]))
out = dict(center=center, buildings=buildings, roads=roads, areas=areas, trees=trees)
print(
    cnt,
    len(buildings),
    len(trees),
    Counter(r["kind"] for r in roads),
    Counter(a["kind"] for a in areas),
)
if len(buildings) < 500 or not any(b["name"] == "Indiana Memorial Union" for b in buildings):
    raise ValueError("Incomplete extract")
for layer, geometry in ((buildings, Polygon), (areas, Polygon), (roads, LineString)):
    for feature in layer:
        shape = geometry(feature["points"])
        if not shape.is_valid or shape.is_empty:
            raise ValueError(f"Invalid geometry after rounding: {feature}")
(Path(__file__).resolve().parents[1] / "public" / "campus.json").write_text(
    json.dumps(out, separators=(",", ":")), encoding="utf8"
)
