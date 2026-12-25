// Multi-campus preset loader, Nominatim school search, and live Overpass OSM loader.
// Geographic data © OpenStreetMap contributors (ODbL 1.0).

export const PRESET_CAMPUSES = [
  {
    id: 'iu-bloomington',
    name: 'IU Bloomington',
    subtitle: 'Bloomington, IN',
    url: '/campus.json',
    center: [-86.52355, 39.16749],
    bounds: 1580,
  },
  {
    id: 'purdue',
    name: 'Purdue University',
    subtitle: 'West Lafayette, IN',
    url: '/campuses/purdue.json',
    center: [-86.9144, 40.4275],
    bounds: 900,
  },
  {
    id: 'stanford',
    name: 'Stanford University',
    subtitle: 'Stanford, CA',
    url: '/campuses/stanford.json',
    center: [-122.1697, 37.4275],
    bounds: 900,
  },
];

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const LIVE_BOUNDS_METERS = 650;
const OVERPASS_TIMEOUT_MS = 28000;
const CACHE_DB_NAME = 'ecotwin-campus-cache-v1';
const CACHE_DB_VERSION = 1;
const CACHE_STORE_NAME = 'campuses';

const ROAD_WIDTH_BY_HIGHWAY = {
  primary: 15,
  secondary: 13,
  tertiary: 11,
  residential: 7,
  service: 4,
  footway: 2.2,
  cycleway: 3,
  pedestrian: 4,
};
const ROAD_WIDTH_BY_TYPE = { path: 2, road: 8, stream: 4.5 };
const PATH_HIGHWAYS = new Set([
  'footway',
  'steps',
  'path',
  'cycleway',
  'pedestrian',
  'bridleway',
  'track',
]);
const STREAM_WATERWAYS = new Set(['stream', 'river', 'ditch', 'drain']);
const EXCLUDED_BUILDINGS = new Set(['roof', 'no', 'construction', 'demolished']);
const GRASS_LANDUSE = new Set([
  'meadow',
  'grass',
  'recreation_ground',
  'village_green',
  'flowerbed',
]);
const GRASS_LEISURE = new Set([
  'park',
  'garden',
  'pitch',
  'golf_course',
  'recreation_ground',
]);

const presetMemoryCache = new Map();
const schoolCache = new Map();
let nextSearch = 0;

function validLocation(lat, lon) {
  return Number.isFinite(lat) && Math.abs(lat) < 89.9 &&
    Number.isFinite(lon) && Math.abs(lon) <= 180;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function metersPerDegree(latDeg) {
  const phi = (latDeg * Math.PI) / 180;
  const mLat =
    111132.92 -
    559.82 * Math.cos(2 * phi) +
    1.175 * Math.cos(4 * phi) -
    0.0023 * Math.cos(6 * phi);
  const mLon =
    111412.84 * Math.cos(phi) -
    93.5 * Math.cos(3 * phi) +
    0.118 * Math.cos(5 * phi);
  return { mLon, mLat };
}

function parseNumber(value, fallback) {
  if (value === undefined || value === null) return fallback;
  const raw = String(value).trim().toLowerCase();
  if (!raw) return fallback;
  const first = raw.split(';')[0].trim();
  const imperial = /^(\d+)\s*'\s*(\d+(?:\.\d+)?)\s*(?:"|in)?$/.exec(first);
  if (imperial && Number(imperial[2]) < 12) {
    return (Number(imperial[1]) * 12 + Number(imperial[2])) * 0.0254;
  }
  const match = /^(-?\d+(?:\.\d+)?)\s*(ft|feet|'|m|meters|metres)?$/.exec(first);
  if (!match) {
    return fallback;
  }
  let num = Number.parseFloat(match[1]);
  const unit = match[2];
  if (unit === 'ft' || unit === 'feet' || unit === "'") {
    num *= 0.3048;
  }
  return Number.isFinite(num) ? num : fallback;
}

function areaKind(tags) {
  if (tags.amenity === 'parking') return 'parking';
  const land = tags.landuse;
  const nat = tags.natural;
  const leisure = tags.leisure;
  if (nat === 'wood' || nat === 'scrub' || land === 'forest') return 'wood';
  if (nat === 'water' || leisure === 'swimming_pool') return 'water';
  if (GRASS_LANDUSE.has(land) || GRASS_LEISURE.has(leisure) || nat === 'grassland') {
    return 'grass';
  }
  return null;
}

function normalizeCampus(raw, meta) {
  return {
    id: meta.id || raw.id || 'campus',
    name: meta.name || raw.name || 'Campus',
    subtitle: meta.subtitle ?? raw.subtitle ?? '',
    center: Array.isArray(raw.center) ? raw.center : meta.center,
    bounds: Number.isFinite(raw.bounds) ? raw.bounds : meta.bounds,
    source: meta.source || raw.source || 'bundled',
    buildings: Array.isArray(raw.buildings) ? raw.buildings : [],
    roads: Array.isArray(raw.roads) ? raw.roads : [],
    areas: Array.isArray(raw.areas) ? raw.areas : [],
    trees: Array.isArray(raw.trees) ? raw.trees : [],
  };
}

/**
 * Load a bundled campus preset by ID with in-memory caching.
 */
export async function loadPresetCampus(id) {
  const preset = PRESET_CAMPUSES.find((item) => item.id === id);
  if (!preset) {
    throw new Error(`Unknown campus preset: ${id}`);
  }
  if (presetMemoryCache.has(id)) {
    return presetMemoryCache.get(id);
  }
  const response = await fetch(preset.url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Failed to load ${preset.name} campus data (HTTP ${response.status}).`);
  }
  const raw = await response.json();
  const normalized = normalizeCampus(raw, {
    id: preset.id,
    name: preset.name,
    subtitle: preset.subtitle,
    center: preset.center,
    bounds: preset.bounds,
    source: 'bundled',
  });
  presetMemoryCache.set(id, normalized);
  return normalized;
}

function buildPlaceSubtitle(item) {
  const addr = item.address || {};
  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.hamlet ||
    addr.county ||
    '';
  const region = addr.state || addr.province || addr.region || addr.country || '';
  const nameLower = (item.name || '').toLowerCase();
  const parts = [];
  if (city && city.toLowerCase() !== nameLower) parts.push(city);
  if (region && region.toLowerCase() !== nameLower && region !== city) {
    parts.push(addr.country_code === 'us' && addr.state ? addr.state : region);
  }
  if (parts.length > 0) return parts.join(', ');
  const segs = String(item.display_name || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return segs.slice(1, 3).join(', ');
}

/**
 * Search schools, universities, and places via OpenStreetMap Nominatim.
 */
export async function searchSchools(query) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 3) return [];
  const key = trimmed.toLowerCase();
  if (schoolCache.has(key)) return schoolCache.get(key);
  if (Date.now() < nextSearch) throw new Error('Wait one second before searching again.');
  nextSearch = Date.now() + 1100;
  const pending = requestSchools(trimmed);
  if (schoolCache.size >= 32) schoolCache.delete(schoolCache.keys().next().value);
  schoolCache.set(key, pending);
  try {
    return await pending;
  } catch (error) {
    schoolCache.delete(key);
    if (error.name === 'TimeoutError' || error instanceof TypeError) {
      throw new Error('Online school search is unavailable. Try again or choose a bundled campus.');
    }
    throw error;
  }
}

async function requestSchools(trimmed) {
  const params = new URLSearchParams({
    format: 'jsonv2',
    limit: '6',
    addressdetails: '1',
    q: trimmed,
  });
  const endpoint = globalThis.document?.querySelector('meta[name="ecotwin-geocoder"]')?.content ||
    'https://nominatim.openstreetmap.org/search';
  const url = `${endpoint}?${params.toString()}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    throw new Error(`School search failed (HTTP ${response.status}). Please try again.`);
  }
  const items = await response.json();
  if (!Array.isArray(items)) throw new Error('Unexpected map search response. Try a bundled campus.');

  return items
    .map((item) => {
      if (!item || item.lat == null || item.lon == null) return null;
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      if (!validLocation(lat, lon)) return null;
      const displayName = String(item.display_name || '').trim();
      const name = String(item.name || displayName.split(',')[0] || trimmed).trim();
      const osmPrefix = item.osm_type ? item.osm_type[0] : 'p';
      const id = item.osm_id ? `osm-${osmPrefix}${item.osm_id}` : `place-${item.place_id}`;
      return {
        id,
        name,
        subtitle: buildPlaceSubtitle(item),
        lat,
        lon,
        displayName,
      };
    })
    .filter(Boolean);
}

// ---------- IndexedDB cache helpers ----------

function openCampusCacheDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    let settled = false;
    try {
      const req = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
          db.createObjectStore(CACHE_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          resolve(req.result);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          reject(req.error);
        }
      };
    } catch (err) {
      resolve(null);
    }
  });
}

async function readCampusCache(key) {
  try {
    const db = await openCampusCacheDB();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const store = tx.objectStore(CACHE_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });
  } catch {
    return null;
  }
}

async function writeCampusCache(key, campus) {
  try {
    const db = await openCampusCacheDB();
    if (!db) return;
    await new Promise((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CACHE_STORE_NAME);
      store.put({ ...campus, cachedAt: Date.now() }, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Non-fatal: continue without persistent caching.
  }
}

// ---------- Pure-JS geometry helpers ----------

function polygonSignedArea(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function lineLength(pts) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dz = pts[i][1] - pts[i - 1][1];
    total += Math.hypot(dx, dz);
  }
  return total;
}

function clipSegmentToBox(p0, p1, limit) {
  // Liang-Barsky parametric clipping to [-limit, limit]^2
  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  let t0 = 0;
  let t1 = 1;
  const checks = [
    [-dx, p0[0] + limit],
    [dx, limit - p0[0]],
    [-dz, p0[1] + limit],
    [dz, limit - p0[1]],
  ];
  for (let i = 0; i < 4; i++) {
    const [p, q] = checks[i];
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  return [
    [p0[0] + t0 * dx, p0[1] + t0 * dz],
    [p0[0] + t1 * dx, p0[1] + t1 * dz],
  ];
}

function clipPolylineToBox(pts, limit) {
  const segments = [];
  let current = null;
  for (let i = 1; i < pts.length; i++) {
    const clipped = clipSegmentToBox(pts[i - 1], pts[i], limit);
    if (!clipped) {
      if (current && current.length >= 2) segments.push(current);
      current = null;
      continue;
    }
    const [a, b] = clipped;
    if (!current) {
      current = [a, b];
    } else {
      const prev = current[current.length - 1];
      if (Math.hypot(a[0] - prev[0], a[1] - prev[1]) <= 0.05) {
        current.push(b);
      } else {
        segments.push(current);
        current = [a, b];
      }
    }
  }
  if (current && current.length >= 2) segments.push(current);
  return segments;
}

function clipEdge(pts, inside, intersect) {
  if (pts.length === 0) return [];
  const out = [];
  let prev = pts[pts.length - 1];
  let prevIn = inside(prev);
  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    const currIn = inside(curr);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
    prev = curr;
    prevIn = currIn;
  }
  return out;
}

function clipPolygonToBox(ring, limit) {
  // Sutherland-Hodgman clip against [-limit, limit]^2
  let out = ring;
  const intersectX = (a, b, xVal) => {
    const t = (xVal - a[0]) / (b[0] - a[0] || 1e-12);
    return [xVal, a[1] + t * (b[1] - a[1])];
  };
  const intersectZ = (a, b, zVal) => {
    const t = (zVal - a[1]) / (b[1] - a[1] || 1e-12);
    return [a[0] + t * (b[0] - a[0]), zVal];
  };
  out = clipEdge(out, (p) => p[0] >= -limit, (a, b) => intersectX(a, b, -limit));
  out = clipEdge(out, (p) => p[0] <= limit, (a, b) => intersectX(a, b, limit));
  out = clipEdge(out, (p) => p[1] >= -limit, (a, b) => intersectZ(a, b, -limit));
  out = clipEdge(out, (p) => p[1] <= limit, (a, b) => intersectZ(a, b, limit));
  return out;
}

function perpendicularDistance(pt, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  if (dx === 0 && dz === 0) return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
  const t = ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / (dx * dx + dz * dz);
  const clamped = Math.max(0, Math.min(1, t));
  return Math.hypot(pt[0] - (a[0] + clamped * dx), pt[1] - (a[1] + clamped * dz));
}

function simplifyPolyline(pts, tolerance) {
  if (pts.length <= 2 || tolerance <= 0) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop();
    let maxDist = 0;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const dist = perpendicularDistance(pts[i], pts[start], pts[end]);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }
    if (maxDist > tolerance && index !== -1) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function dedupeRoundedPoints(pts, closed) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = [round1(pts[i][0]), round1(pts[i][1])];
    if (out.length === 0 || p[0] !== out[out.length - 1][0] || p[1] !== out[out.length - 1][1]) {
      out.push(p);
    }
  }
  if (
    closed &&
    out.length > 1 &&
    out[0][0] === out[out.length - 1][0] &&
    out[0][1] === out[out.length - 1][1]
  ) {
    out.pop();
  }
  return out;
}

function parseOverpassElements(elements, place, boundsLimit) {
  const nodes = new Map();
  const ways = new Map();
  const rels = new Map();
  for (const el of elements) {
    // Recursive Overpass output can repeat a tagged element as a skeleton.
    if (el.type === 'node' && (!nodes.has(el.id) || el.tags)) nodes.set(el.id, el);
    else if (el.type === 'way' && (!ways.has(el.id) || el.tags)) ways.set(el.id, el);
    else if (el.type === 'relation') rels.set(el.id, el);
  }

  const centerLon = place.lon;
  const centerLat = place.lat;
  const { mLon, mLat } = metersPerDegree(centerLat);

  // Project nodes to local meters: +x = east, +z = south (matches data/build.py)
  const points = new Map();
  for (const [id, node] of nodes) {
    if (Number.isFinite(node.lon) && Number.isFinite(node.lat)) {
      points.set(id, [
        round1((node.lon - centerLon) * mLon),
        round1((centerLat - node.lat) * mLat),
      ]);
    }
  }

  // Propagate multipolygon outer tags to member ways
  for (const rel of rels.values()) {
    const rtags = rel.tags || {};
    const isBldg = Boolean(rtags.building);
    const isLand = Boolean(areaKind(rtags));
    if (!isBldg && !isLand) continue;
    for (const member of rel.members || []) {
      if (member.type === 'way' && member.role === 'outer' && ways.has(member.ref)) {
        const way = ways.get(member.ref);
        const wtags = way.tags || {};
        if (isBldg || !wtags.building) {
          way.tags = { ...rtags, ...wtags };
        }
      }
    }
  }

  const trees = [];
  const treeKeys = new Set();
  for (const [id, node] of nodes) {
    if (node.tags && node.tags.natural === 'tree') {
      const pt = points.get(id);
      if (pt && Math.abs(pt[0]) <= boundsLimit && Math.abs(pt[1]) <= boundsLimit) {
        const key = `${pt[0]},${pt[1]}`;
        if (!treeKeys.has(key)) {
          treeKeys.add(key);
          trees.push(pt);
        }
      }
    }
  }

  const buildings = [];
  const seenBuildings = new Set();
  const roads = [];
  const areas = [];

  for (const way of ways.values()) {
    const tags = way.tags || {};
    const nodeIds = way.nodes || [];
    const pts = [];
    for (const nid of nodeIds) {
      const pt = points.get(nid);
      if (pt) pts.push(pt);
    }
    if (pts.length < 2 || pts.length !== nodeIds.length) continue;

    // Roads, paths, streams
    const hw = tags.highway;
    const ww = tags.waterway;
    if (
      (hw || STREAM_WATERWAYS.has(ww)) &&
      tags.area !== 'yes' &&
      tags.tunnel !== 'culvert'
    ) {
      const kind = !hw ? 'stream' : PATH_HIGHWAYS.has(hw) ? 'path' : 'road';
      const defaultWidth =
        ROAD_WIDTH_BY_HIGHWAY[hw] !== undefined
          ? ROAD_WIDTH_BY_HIGHWAY[hw]
          : ROAD_WIDTH_BY_TYPE[kind];
      const mappedWidth = parseNumber(tags.width, defaultWidth);
      const width = round1(mappedWidth > 0 && mappedWidth <= 150 ? mappedWidth : defaultWidth);
      const segments = clipPolylineToBox(pts, boundsLimit);
      const tol = kind === 'path' ? 0.5 : 0.4;
      for (const seg of segments) {
        if (lineLength(seg) <= 0.5) continue;
        const clean = dedupeRoundedPoints(simplifyPolyline(seg, tol), false);
        if (clean.length >= 2 && lineLength(clean) > 0.5) {
          roads.push({ kind, width, points: clean });
        }
      }
    }

    // Closed ways: buildings and area polygons
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (pts.length < 4 || first[0] !== last[0] || first[1] !== last[1]) continue;

    const openRing = pts.slice(0, -1);
    const fullArea = Math.abs(polygonSignedArea(openRing));
    if (fullArea <= 10) continue;

    const btag = tags.building;
    if (btag && !EXCLUDED_BUILDINGS.has(btag)) {
      if (fullArea < 12) continue;
      const clipped = clipPolygonToBox(openRing, boundsLimit);
      if (clipped.length < 3) continue;
      if (Math.abs(polygonSignedArea(clipped)) < 12) continue;
      const clean = dedupeRoundedPoints(
        simplifyPolyline([...clipped, clipped[0]], 0.35),
        true
      );
      if (clean.length < 3 || Math.abs(polygonSignedArea(clean)) < 12) continue;

      const sig = clean.map((p) => `${p[0]},${p[1]}`).join('|');
      if (seenBuildings.has(sig)) continue;
      seenBuildings.add(sig);

      let height = parseNumber(tags.height, 0);
      let heightSource = 'tagged';
      if (!(height > 0)) {
        const levels = parseNumber(tags['building:levels'], 0);
        if (levels > 0) {
          heightSource = 'levels';
          height = levels * 3.5;
        } else {
          heightSource = 'estimated';
          height =
            fullArea < 120
              ? 5
              : fullArea < 400
                ? 8
                : fullArea < 900
                  ? 12
                  : fullArea < 2400
                    ? 16
                    : 20;
        }
      }
      buildings.push({
        name: tags.name ? String(tags.name).trim() : '',
        points: clean,
        heightSource,
        height: round1(Math.min(Math.max(height, 2), 85)),
      });
      continue;
    }

    const kind = areaKind(tags);
    if (kind) {
      const clipped = clipPolygonToBox(openRing, boundsLimit);
      if (clipped.length < 3) continue;
      if (Math.abs(polygonSignedArea(clipped)) <= 10) continue;
      const clean = dedupeRoundedPoints(
        simplifyPolyline([...clipped, clipped[0]], 0.45),
        true
      );
      if (clean.length >= 3 && Math.abs(polygonSignedArea(clean)) > 10) {
        areas.push({ kind, points: clean });
      }
    }
  }

  return {
    id: place.id || `osm-${centerLat.toFixed(4)}_${centerLon.toFixed(4)}`,
    name: place.name || 'Custom Campus',
    subtitle: place.subtitle || '',
    center: [centerLon, centerLat],
    bounds: boundsLimit,
    source: 'overpass',
    buildings,
    roads,
    areas,
    trees,
  };
}

function buildOverpassQuery(west, south, east, north) {
  const boxStr = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;
  return [
    '[out:json][timeout:25];',
    '(',
    `way["building"](${boxStr});`,
    `relation["building"](${boxStr});`,
    `way["highway"](${boxStr});`,
    `way["waterway"~"^(stream|river|ditch|drain)$"](${boxStr});`,
    `way["amenity"="parking"](${boxStr});`,
    `way["landuse"~"^(forest|meadow|grass|recreation_ground|village_green|flowerbed)$"](${boxStr});`,
    `way["natural"~"^(wood|scrub|water|grassland)$"](${boxStr});`,
    `way["leisure"~"^(park|garden|pitch|golf_course|recreation_ground|swimming_pool)$"](${boxStr});`,
    `relation["natural"~"^(wood|water)$"](${boxStr});`,
    `relation["landuse"~"^(forest|meadow|grass|recreation_ground)$"](${boxStr});`,
    `node["natural"="tree"](${boxStr});`,
    ');',
    'out body;>;out skel qt;',
  ].join('');
}

async function fetchOverpassMirror(url, query) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: 'application/json',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const json = await response.json();
    if (json?.remark) throw new Error('Incomplete response from map server');
    if (!json || !Array.isArray(json.elements)) {
      throw new Error('Malformed Overpass response');
    }
    return json.elements;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch and cache a live ±650m campus scene from OpenStreetMap Overpass mirrors.
 * @param {{ id?: string, name: string, subtitle?: string, lat: number, lon: number }} place
 * @param {(message: string) => void} [onProgress]
 */
export async function loadSchoolFromOSM(place, onProgress) {
  const progress = (msg) => {
    if (typeof onProgress === 'function') onProgress(msg);
  };

  if (!place || !validLocation(place.lat, place.lon)) {
    throw new Error('Invalid location coordinates for OpenStreetMap lookup.');
  }

  const label = place.name || 'selected campus';
  const cacheKey = `osm-v2:${place.lat.toFixed(6)},${place.lon.toFixed(6)}:${LIVE_BOUNDS_METERS}`;

  progress(`Checking local cache for ${label}…`);
  const cached = await readCampusCache(cacheKey);
  if (cached && Array.isArray(cached.buildings) && cached.buildings.length > 0) {
    progress(`Loaded ${label} from local cache.`);
    return normalizeCampus(cached, {
      id: place.id || cached.id,
      name: place.name || cached.name,
      subtitle: place.subtitle ?? cached.subtitle,
      center: [place.lon, place.lat],
      bounds: LIVE_BOUNDS_METERS,
      source: 'overpass',
    });
  }

  const padM = LIVE_BOUNDS_METERS + 70;
  const { mLon, mLat } = metersPerDegree(place.lat);
  const dLon = padM / mLon;
  const dLat = padM / mLat;
  const query = buildOverpassQuery(
    place.lon - dLon,
    place.lat - dLat,
    place.lon + dLon,
    place.lat + dLat
  );

  let elements = null;
  const mirrorErrors = [];
  for (let i = 0; i < OVERPASS_MIRRORS.length; i++) {
    const mirror = OVERPASS_MIRRORS[i];
    const host = new URL(mirror).hostname;
    progress(
      i === 0
        ? `Querying OpenStreetMap (${host}) for ${label}…`
        : `First mirror unavailable — trying ${host}…`
    );
    try {
      elements = await fetchOverpassMirror(mirror, query);
      break;
    } catch (err) {
      const reason = err?.name === 'AbortError' ? 'timed out' : err?.message || 'network error';
      mirrorErrors.push(`${host}: ${reason}`);
    }
  }

  if (!elements) {
    throw new Error(
      `Could not load OpenStreetMap data for ${label} right now (${mirrorErrors.join('; ')}). Please retry in a moment or choose a bundled campus.`
    );
  }

  progress(`Building 3D campus geometry for ${label}…`);
  const campus = parseOverpassElements(elements, place, LIVE_BOUNDS_METERS);

  if (campus.buildings.length === 0) {
    throw new Error(
      `No mapped buildings were found within ${LIVE_BOUNDS_METERS}m of ${label} on OpenStreetMap. Try searching for the main campus hall or choosing a bundled campus.`
    );
  }

  progress(`Caching ${campus.buildings.length} buildings locally…`);
  await writeCampusCache(cacheKey, campus);
  progress(`Ready: ${label} (${campus.buildings.length} buildings).`);
  return campus;
}
