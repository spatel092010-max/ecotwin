"""Build bundled campus preset JSON files from real OpenStreetMap data.

Generates:
  public/campuses/purdue.json
  public/campuses/stanford.json

Requires Python 3.10+ and shapely 2.
Data © OpenStreetMap contributors (ODbL 1.0).
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path
import json
import math
import re
import tempfile
import urllib.error
import urllib.parse
import urllib.request

from shapely.geometry import LineString, Polygon, box

USER_AGENT = "EcoTwin-Educational-Demo/1.0"
OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

PRESETS = [
    {
        "id": "purdue",
        "name": "Purdue University",
        "subtitle": "West Lafayette, IN",
        "center": [-86.9144, 40.4275],
        "bounds": 900,
        "output": "purdue.json",
        "landmarks": [
            "Purdue Memorial Union",
            "Elliott Hall of Music",
            "Hovde Hall",
            "Wilmeth Active Learning Center",
            "Lawson Computer Science Building",
            "Stewart Center",
            "Ross-Ade Stadium",
            "Mackey Arena",
        ],
    },
    {
        "id": "stanford",
        "name": "Stanford University",
        "subtitle": "Stanford, CA",
        "center": [-122.1697, 37.4275],
        "bounds": 900,
        "output": "stanford.json",
        "landmarks": [
            "Hoover Tower",
            "Memorial Church",
            "Green Library",
            "Tresidder Memorial Union",
            "Gates Computer Science",
            "Cantor Arts Center",
            "Stanford Stadium",
            "Main Quad",
        ],
    },
]

ROAD_WIDTH_BY_HIGHWAY = {
    "primary": 15,
    "secondary": 13,
    "tertiary": 11,
    "residential": 7,
    "service": 4,
    "footway": 2.2,
    "cycleway": 3,
    "pedestrian": 4,
}
ROAD_WIDTH_BY_TYPE = {"path": 2, "road": 8, "stream": 4.5}
PATH_HIGHWAYS = {
    "footway",
    "steps",
    "path",
    "cycleway",
    "pedestrian",
    "bridleway",
    "track",
}
STREAM_WATERWAYS = {"stream", "river", "ditch", "drain"}
EXCLUDED_BUILDINGS = {"roof", "no", "construction", "demolished"}
GRASS_LANDUSE = {
    "meadow",
    "grass",
    "recreation_ground",
    "village_green",
    "flowerbed",
}
GRASS_LEISURE = {
    "park",
    "garden",
    "pitch",
    "golf_course",
    "recreation_ground",
}


def meters_per_degree(lat_deg: float) -> tuple[float, float]:
    """WGS84 meters per degree (lon, lat) at the given latitude."""
    phi = math.radians(lat_deg)
    m_lat = (
        111132.92
        - 559.82 * math.cos(2 * phi)
        + 1.175 * math.cos(4 * phi)
        - 0.0023 * math.cos(6 * phi)
    )
    m_lon = (
        111412.84 * math.cos(phi)
        - 93.5 * math.cos(3 * phi)
        + 0.118 * math.cos(5 * phi)
    )
    return m_lon, m_lat


def parse_number(value, default: float) -> float:
    """Parse OSM numeric tags (e.g. '12', '12.5 m', '40 ft', '3;4')."""
    if value is None:
        return default
    raw = str(value).strip().lower()
    if not raw:
        return default
    raw = raw.split(";")[0].strip()
    m = re.match(r"^(-?\d+(?:\.\d+)?)\s*(ft|feet|'|m|meters|metres)?$", raw)
    if not m:
        try:
            num = float(raw.replace(" m", "").strip("m"))
            return num if math.isfinite(num) else default
        except ValueError:
            return default
    num = float(m.group(1))
    unit = m.group(2)
    if unit in ("ft", "feet", "'"):
        num *= 0.3048
    return num if math.isfinite(num) else default


def fetch_json(url: str, data: bytes | None = None, timeout: int = 45) -> dict:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded;charset=UTF-8"
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_via_osm_map_api(
    preset_id: str,
    west: float,
    south: float,
    east: float,
    north: float,
    cache_dir: Path,
) -> list[dict]:
    """Fetch 2x2 tiled extracts via OSM Map API v0.6."""
    mid_lon = (west + east) / 2
    mid_lat = (south + north) / 2
    tiles = [
        (west, south, mid_lon, mid_lat),
        (mid_lon, south, east, mid_lat),
        (west, mid_lat, mid_lon, north),
        (mid_lon, mid_lat, east, north),
    ]
    elements: list[dict] = []
    for idx, (tw, ts, te, tn) in enumerate(tiles):
        cache_path = cache_dir / f"ecotwin-{preset_id}-map-{idx}.json"
        if cache_path.exists():
            payload = json.loads(cache_path.read_text(encoding="utf-8"))
        else:
            url = (
                "https://api.openstreetmap.org/api/0.6/map.json"
                f"?bbox={tw:.6f},{ts:.6f},{te:.6f},{tn:.6f}"
            )
            print(f"  [OSM Map API] tile {idx + 1}/4: {tw:.4f},{ts:.4f},{te:.4f},{tn:.4f}")
            payload = fetch_json(url, timeout=45)
            cache_path.write_text(json.dumps(payload), encoding="utf-8")
        elements.extend(payload.get("elements", []))
    return elements


def fetch_via_overpass(
    preset_id: str,
    west: float,
    south: float,
    east: float,
    north: float,
    cache_dir: Path,
) -> list[dict]:
    """Fallback across public Overpass mirrors."""
    cache_path = cache_dir / f"ecotwin-{preset_id}-overpass.json"
    if cache_path.exists():
        payload = json.loads(cache_path.read_text(encoding="utf-8"))
        return payload.get("elements", [])

    query = (
        f"[out:json][timeout:60];"
        f"("
        f'way["building"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'relation["building"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'way["highway"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'way["waterway"~"^(stream|river|ditch|drain)$"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'way["amenity"="parking"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'way["landuse"~"^(forest|meadow|grass|recreation_ground|village_green|flowerbed)$"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'way["natural"~"^(wood|scrub|water|grassland)$"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'way["leisure"~"^(park|garden|pitch|golf_course|recreation_ground|swimming_pool)$"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'relation["natural"~"^(wood|water)$"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'relation["landuse"~"^(forest|meadow|grass|recreation_ground)$"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f'node["natural"="tree"]({south:.6f},{west:.6f},{north:.6f},{east:.6f});'
        f");"
        f"out body;>;out skel qt;"
    )
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    errors = []
    for mirror in OVERPASS_MIRRORS:
        try:
            print(f"  [Overpass] querying {mirror} ...")
            payload = fetch_json(mirror, data=body, timeout=75)
            elems = payload.get("elements", [])
            if elems:
                cache_path.write_text(json.dumps(payload), encoding="utf-8")
                return elems
            errors.append(f"{mirror}: returned 0 elements")
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
            errors.append(f"{mirror}: {exc}")
            print(f"  [Overpass] mirror failed: {exc}")
    raise RuntimeError(f"All Overpass mirrors failed for {preset_id}: " + " | ".join(errors))


def fetch_campus_elements(preset: dict, cache_dir: Path) -> tuple[list[dict], str]:
    lon, lat = preset["center"]
    pad_m = preset["bounds"] + 120
    m_lon, m_lat = meters_per_degree(lat)
    d_lon = pad_m / m_lon
    d_lat = pad_m / m_lat
    west, east = lon - d_lon, lon + d_lon
    south, north = lat - d_lat, lat + d_lat

    try:
        elems = fetch_via_osm_map_api(preset["id"], west, south, east, north, cache_dir)
        return elems, "osm-map-api"
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
        print(f"  [OSM Map API] failed ({exc}); falling back to Overpass mirrors...")
        elems = fetch_via_overpass(preset["id"], west, south, east, north, cache_dir)
        return elems, "overpass"


def coords_list(geom) -> list[list[float]]:
    return [[round(x, 1), round(z, 1)] for x, z in geom.coords]


def clean_polygon_after_rounding(pts: list[list[float]]) -> list[list[float]] | None:
    if len(pts) < 3:
        return None
    # Remove consecutive duplicate vertices introduced by rounding
    dedup: list[list[float]] = []
    for p in pts:
        if not dedup or p != dedup[-1]:
            dedup.append(p)
    if len(dedup) > 1 and dedup[0] == dedup[-1]:
        dedup.pop()
    if len(dedup) < 3:
        return None
    poly = Polygon(dedup)
    if not poly.is_valid:
        poly = poly.buffer(0)
    if poly.is_empty or poly.geom_type != "Polygon":
        return None
    ring = coords_list(poly.exterior)[:-1]
    if len(ring) < 3:
        return None
    check = Polygon(ring)
    if not check.is_valid or check.is_empty:
        return None
    return ring


def area_kind(tags: dict) -> str | None:
    if tags.get("amenity") == "parking":
        return "parking"
    land = tags.get("landuse")
    nat = tags.get("natural")
    leisure = tags.get("leisure")
    if nat in ("wood", "scrub") or land == "forest":
        return "wood"
    if nat == "water" or leisure == "swimming_pool":
        return "water"
    if land in GRASS_LANDUSE or leisure in GRASS_LEISURE or nat == "grassland":
        return "grass"
    return None


def build_preset(preset: dict, cache_dir: Path, out_dir: Path) -> dict:
    preset_id = preset["id"]
    center = preset["center"]
    b_limit = preset["bounds"]
    print(f"\n=== Building {preset['name']} ({preset_id}) ===")
    elements, fetch_src = fetch_campus_elements(preset, cache_dir)

    nodes: dict[int, dict] = {}
    ways: dict[int, dict] = {}
    rels: dict[int, dict] = {}
    for el in elements:
        t = el.get("type")
        if t == "node":
            nodes[el["id"]] = el
        elif t == "way":
            ways[el["id"]] = el
        elif t == "relation":
            rels[el["id"]] = el
    print(
        f"  Source: {fetch_src} | nodes={len(nodes)} ways={len(ways)} rels={len(rels)}"
    )

    m_lon, m_lat = meters_per_degree(center[1])
    print(f"  Projection at {center[1]:.5f}°N: m/deg lon={m_lon:.2f}, lat={m_lat:.2f}")

    def project(node: dict) -> tuple[float, float]:
        # Exact sign convention of data/build.py: +x = east, +z = south
        return (
            round((node["lon"] - center[0]) * m_lon, 1),
            round((center[1] - node["lat"]) * m_lat, 1),
        )

    points = {nid: project(n) for nid, n in nodes.items() if "lon" in n and "lat" in n}

    # Propagate multipolygon outer tags to member ways (buildings + land cover)
    for rel in rels.values():
        rtags = rel.get("tags", {})
        if not rtags:
            continue
        is_bldg = "building" in rtags
        is_area = bool(area_kind(rtags))
        if not (is_bldg or is_area):
            continue
        for member in rel.get("members", []):
            if member.get("type") == "way" and member.get("role") == "outer":
                way = ways.get(member["ref"])
                if not way:
                    continue
                wtags = way.get("tags", {})
                if is_bldg or "building" not in wtags:
                    way["tags"] = {**rtags, **wtags}

    bounds_box = box(-b_limit, -b_limit, b_limit, b_limit)

    trees_seen: set[tuple[float, float]] = set()
    trees: list[list[float]] = []
    for nid, n in nodes.items():
        if n.get("tags", {}).get("natural") == "tree" and nid in points:
            x, z = points[nid]
            if abs(x) <= b_limit and abs(z) <= b_limit and (x, z) not in trees_seen:
                trees_seen.add((x, z))
                trees.append([x, z])

    buildings: list[dict] = []
    roads: list[dict] = []
    areas: list[dict] = []
    seen_bldgs: set[tuple[tuple[float, float], ...]] = set()
    height_stats: Counter[str] = Counter()
    landmark_hits: list[str] = []

    for way in ways.values():
        tags = way.get("tags", {})
        pts = [points[nid] for nid in way.get("nodes", []) if nid in points]
        if len(pts) < 2:
            continue

        # Roads, paths, streams
        hw = tags.get("highway")
        ww = tags.get("waterway")
        if (
            (hw or ww in STREAM_WATERWAYS)
            and tags.get("area") != "yes"
            and tags.get("tunnel") != "culvert"
        ):
            typ = "stream" if not hw else ("path" if hw in PATH_HIGHWAYS else "road")
            width = round(
                parse_number(
                    tags.get("width"),
                    ROAD_WIDTH_BY_HIGHWAY.get(hw, ROAD_WIDTH_BY_TYPE[typ]),
                ),
                1,
            )
            ls = LineString(pts).intersection(bounds_box)
            tol = 0.5 if typ == "path" else 0.4
            for geom in getattr(ls, "geoms", [ls]):
                if geom.geom_type == "LineString" and geom.length > 0.5:
                    simp = geom.simplify(tol)
                    rcoords = coords_list(simp)
                    # Drop consecutive duplicates after rounding
                    dedup: list[list[float]] = []
                    for pt in rcoords:
                        if not dedup or pt != dedup[-1]:
                            dedup.append(pt)
                    if len(dedup) >= 2 and LineString(dedup).length > 0.5:
                        roads.append({"kind": typ, "width": width, "points": dedup})

        # Closed polygons: buildings or land cover / parking
        if len(pts) < 4 or pts[0] != pts[-1]:
            continue
        poly = Polygon(pts)
        if not poly.is_valid:
            poly = poly.buffer(0)
        if poly.is_empty or not poly.intersects(bounds_box):
            continue

        btag = tags.get("building")
        if btag and btag not in EXCLUDED_BUILDINGS:
            full_area = poly.area
            if full_area < 12 or poly.geom_type not in ("Polygon", "MultiPolygon"):
                continue
            name = (tags.get("name") or "").strip()
            levels = parse_number(tags.get("building:levels"), 0)
            height = parse_number(tags.get("height"), 0)
            if not height:
                if levels > 0:
                    height = levels * 3.5
                    source = "levels"
                    height_stats["levels"] += 1
                else:
                    height = (
                        5
                        if full_area < 120
                        else 8
                        if full_area < 400
                        else 12
                        if full_area < 900
                        else 16
                        if full_area < 2400
                        else 20
                    )
                    source = "estimated"
                    height_stats["estimated"] += 1
            else:
                source = "tagged"
                height_stats["tagged"] += 1
            height_clamped = round(min(max(height, 2.0), 85.0), 1)

            clipped = poly.intersection(bounds_box)
            for geom in getattr(clipped, "geoms", [clipped]):
                if geom.geom_type != "Polygon" or geom.area < 12:
                    continue
                ring = clean_polygon_after_rounding(
                    coords_list(geom.simplify(0.35).exterior)[:-1]
                )
                if not ring:
                    continue
                sig = tuple((p[0], p[1]) for p in ring)
                if sig in seen_bldgs:
                    continue
                seen_bldgs.add(sig)
                buildings.append({"name": name, "points": ring, "height": height_clamped, "heightSource": source})
                if name and any(lm.lower() in name.lower() for lm in preset["landmarks"]):
                    landmark_hits.append(name)
            continue

        kind = area_kind(tags)
        if kind:
            clipped = poly.intersection(bounds_box)
            for geom in getattr(clipped, "geoms", [clipped]):
                if geom.geom_type != "Polygon" or geom.area <= 10:
                    continue
                ring = clean_polygon_after_rounding(
                    coords_list(geom.simplify(0.45).exterior)[:-1]
                )
                if ring and Polygon(ring).area > 10:
                    areas.append({"kind": kind, "points": ring})

    out = {
        "id": preset_id,
        "name": preset["name"],
        "subtitle": preset["subtitle"],
        "center": center,
        "bounds": b_limit,
        "source": "bundled",
        "buildings": buildings,
        "roads": roads,
        "areas": areas,
        "trees": trees,
    }

    # Validate geometry and bounds strictly
    if len(buildings) <= 150:
        raise ValueError(
            f"{preset_id}: expected > 150 buildings, got {len(buildings)}"
        )
    for b in buildings:
        p = Polygon(b["points"])
        if not p.is_valid or p.is_empty:
            raise ValueError(f"{preset_id}: invalid building {b['name']}")
        for x, z in b["points"]:
            if abs(x) > b_limit + 0.1 or abs(z) > b_limit + 0.1:
                raise ValueError(f"{preset_id}: building out of bounds: {x},{z}")
    for a in areas:
        p = Polygon(a["points"])
        if not p.is_valid or p.is_empty:
            raise ValueError(f"{preset_id}: invalid area {a['kind']}")
        for x, z in a["points"]:
            if abs(x) > b_limit + 0.1 or abs(z) > b_limit + 0.1:
                raise ValueError(f"{preset_id}: area out of bounds: {x},{z}")
    for r in roads:
        ls = LineString(r["points"])
        if not ls.is_valid or ls.is_empty:
            raise ValueError(f"{preset_id}: invalid road {r['kind']}")
        for x, z in r["points"]:
            if abs(x) > b_limit + 0.1 or abs(z) > b_limit + 0.1:
                raise ValueError(f"{preset_id}: road out of bounds: {x},{z}")

    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / preset["output"]
    raw_json = json.dumps(out, separators=(",", ":"), ensure_ascii=False)
    out_path.write_text(raw_json, encoding="utf-8")

    road_counts = Counter(r["kind"] for r in roads)
    area_counts = Counter(a["kind"] for a in areas)
    named_count = sum(1 for b in buildings if b["name"])
    unique_landmarks = sorted(set(landmark_hits))
    size_kb = out_path.stat().st_size / 1024

    print(f"  Saved: {out_path} ({size_kb:.1f} KB / {size_kb / 1024:.2f} MB)")
    print(
        f"  Buildings: {len(buildings)} (named: {named_count}, height src: {dict(height_stats)})"
    )
    print(f"  Landmarks matched: {unique_landmarks}")
    print(
        f"  Roads: {road_counts['road']} | Paths: {road_counts['path']} | Streams: {road_counts['stream']}"
    )
    print(
        f"  Areas: {len(areas)} (grass={area_counts['grass']}, wood={area_counts['wood']}, "
        f"water={area_counts['water']}, parking={area_counts['parking']})"
    )
    print(f"  Trees: {len(trees)}")
    return out


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    out_dir = root / "public" / "campuses"
    cache_dir = Path(tempfile.gettempdir())
    for preset in PRESETS:
        build_preset(preset, cache_dir, out_dir)
    print("\nAll campus presets built and validated.")


if __name__ == "__main__":
    main()
