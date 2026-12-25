"""Estimate representative roof heights from free USGS 3DEP EPT tiles.
Run after both build scripts. Only fills OSM buildings without height or levels.
"""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import io
import json
import math
from pathlib import Path
import tempfile

import laspy
import numpy as np
import requests
from shapely import contains_xy
from shapely.geometry import Polygon
from build_presets import meters_per_degree

PUBLIC = Path(__file__).resolve().parents[1] / "public"
CACHE = Path(tempfile.gettempdir()) / "ecotwin-3dep"
R = 6378137
# Dataset, scene radius, ground-to-rooftop elevation envelope in metres
SITES = {
    "campus.json": ("IN_Statewide_Opt2_B4_2017", 1580, 155, 330),
    "campuses/purdue.json": ("IN_Statewide_Opt2_B2_2017", 900, 120, 310),
    "campuses/stanford.json": ("CA_SantaClaraCounty_2020", 900, -10, 150),
}


def get(dataset, key):
    path = CACHE / dataset / key
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        url = f"https://usgs-lidar-public.s3.amazonaws.com/{dataset}/{key}"
        response = requests.get(url, timeout=40)
        response.raise_for_status()
        path.write_bytes(response.content)
    return path.read_bytes()


def samples(dataset, center, extent, lo, hi):
    lon, lat = center
    m_lon, m_lat = (86433, 111019) if extent == 1580 else meters_per_degree(lat)
    x = math.radians(lon) * R
    y = R * math.asinh(math.tan(math.radians(lat)))
    margin = (extent + 50) * 1.02 / math.cos(math.radians(lat))
    meta = json.loads(get(dataset, "ept.json"))
    assert meta["srs"]["horizontal"] == "3857" and meta["dataType"] == "laszip"
    a, b, c, d, _, _ = meta["bounds"]
    target = math.ceil(math.log2((d - a) / 680))
    keys = []

    def collect(key):
        for name, count in json.loads(get(dataset, f"ept-hierarchy/{key}.json")).items():
            dep, ix, iy, iz = map(int, name.split("-"))
            width = (d - a) / 2**dep
            if dep > target or not (
                a + ix * width - margin <= x <= a + (ix + 1) * width + margin
                and b + iy * width - margin <= y <= b + (iy + 1) * width + margin
                and c + iz * width <= hi and c + (iz + 1) * width >= lo
            ):
                continue
            if count == -1 and name != key:
                collect(name)
            elif count > 0 and dep >= target - 1:
                keys.append(name)

    collect("0-0-0-0")
    print(dataset, "tiles", len(keys), flush=True)

    def read_tile(key):
        cloud = laspy.read(io.BytesIO(get(dataset, f"ept-data/{key}.laz")))
        east = (np.degrees(np.array(cloud.x) / R) - lon) * m_lon
        south = (lat - np.degrees(np.arctan(np.sinh(np.array(cloud.y) / R)))) * m_lat
        cls = np.asarray(cloud.classification)
        mask = (abs(east) <= extent + 50) & (abs(south) <= extent + 50)
        mask &= np.isin(cls, [1, 2, 6])
        return np.column_stack((east, south, np.asarray(cloud.z), cls))[mask]

    with ThreadPoolExecutor(max_workers=5) as pool:
        points = np.concatenate(list(pool.map(read_tile, keys)))
    print("sample points", len(points), flush=True)
    return points[points[:, 0].argsort()]


def estimate(points, polygon):
    # Crop tightly to limit memory, remove walls by insetting the footprint.
    xmin, ymin, xmax, ymax = polygon.bounds
    start, end = points[:, 0].searchsorted([xmin - 20, xmax + 20])
    nearby = points[start:end]
    nearby = nearby[(nearby[:, 1] >= ymin - 20) & (nearby[:, 1] <= ymax + 20)]
    x, y, z, cls = nearby.T
    roof = z[(cls != 2) & contains_xy(polygon.buffer(-1.25), x, y)]
    ground = z[(cls == 2) & contains_xy(polygon.buffer(20), x, y)
               & ~contains_xy(polygon, x, y)]
    if len(roof) < max(10, polygon.area * 0.035) or len(ground) < 15:
        return None
    floor = np.median(ground)
    low, mid, high = np.percentile(roof, [25, 50, 75])
    # Reject slopes, sparse returns and highly variable vegetation/roof mixtures.
    if np.std(ground) > 3 or high - low > 5 or not 2.5 <= mid - floor <= 85:
        return None
    return round(float(mid - floor), 1)


if __name__ == "__main__":
    for filename, params in SITES.items():
        path = PUBLIC / filename
        scene = json.loads(path.read_text(encoding="utf8"))
        points = samples(params[0], scene["center"], *params[1:])
        for item in scene["buildings"]:
            if item["heightSource"] != "estimated":
                continue
            height = estimate(points, Polygon(item["points"]))
            if height is not None:
                item.update(height=height, heightSource="lidar")
        print(filename, Counter(b["heightSource"] for b in scene["buildings"]), flush=True)
        path.write_text(json.dumps(scene, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
