// Walking routes, shade along them, and where new shade does the most good.
// Coordinates are meters: x east, z south. Hours are clock time on campus.

import { tools, variantsByTool } from './model.js'

export const PACE = 80 // meters per minute, an easy walk
export const CLASS_HOURS = [10, 12, 14, 16]
export const DECLINATION = 0.16 // about August 30, the first full week of fall classes
const STEP = 3
const RAD = Math.PI / 180

// How much direct sun each kind of cover blocks. Planning assumptions, listed in model.md.
const BLOCKS = { building: 1, tree: 0.85, sail: 0.9, canopy: 1 }
const SAIL = { half: 3.5, height: 3.6 }
const CANOPY = { halfX: 8.7, halfZ: 5.8, height: 5.6 }

export const hotDays = {
  summer: { tempF: 88, humidity: 55 },
  heatwave: { tempF: 97, humidity: 45 },
  storm: { tempF: 74, humidity: 85 },
  autumn: { tempF: 61, humidity: 60 },
}

// ---- Sun ----
const UTC = { 'iu-bloomington': -4, purdue: -4, stanford: -7 }
export function solarHour(clock, campus) {
  const lon = campus?.center?.[0]
  if (!Number.isFinite(lon)) return clock
  const utc = UTC[campus.id] ?? (campus.center.join() === '-86.52355,39.16749' ? -4 : Math.round(lon / 15) + 1)
  return clock - utc + lon / 15
}

export function sunAt(clock, campus) {
  const a = (solarHour(clock, campus) - 12) * 15 * RAD
  const L = (campus?.center?.[1] ?? 39.17) * RAD, D = DECLINATION
  const x = -Math.sin(a) * Math.cos(D)
  const y = Math.sin(L) * Math.sin(D) + Math.cos(L) * Math.cos(D) * Math.cos(a)
  const z = Math.sin(L) * Math.cos(D) * Math.cos(a) - Math.cos(L) * Math.sin(D)
  const flat = Math.hypot(x, z) || 1e-6
  return { up: y > 0.02, x: x / flat, z: z / flat, tan: y / flat, sin: y }
}

// ---- Heat ----
// NWS heat index (Rothfusz regression). It is defined for shade; NWS says full sun can add up to 15°F.
export function heatIndex(tempF, rh) {
  if (tempF < 80) return tempF
  const t = tempF, r = rh
  return -42.379 + 2.04901523 * t + 10.14333127 * r - 0.22475541 * t * r - 0.00683783 * t * t - 0.05481717 * r * r +
    0.00122874 * t * t * r + 0.00085282 * t * r * r - 0.00000199 * t * t * r * r
}
export function feelsLike(weather, sunShare = 1) {
  const day = hotDays[weather] ?? hotDays.summer
  return Math.round(heatIndex(day.tempF, day.humidity) + 15 * sunShare)
}
export function heatClass(f) {
  if (f >= 125) return 'Extreme danger'
  if (f >= 103) return 'Danger'
  if (f >= 90) return 'Extreme caution'
  if (f >= 80) return 'Caution'
  return ''
}

// ---- Geometry helpers ----
function inside(x, z, points) {
  let yes = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[i], [bx, bz] = points[j]
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) yes = !yes
  }
  return yes
}
export function middle(points) {
  let x = 0, z = 0
  for (const p of points) { x += p[0]; z += p[1] }
  return [x / points.length, z / points.length]
}
function area(points) {
  let s = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) s += points[j][0] * points[i][1] - points[i][0] * points[j][1]
  return Math.abs(s / 2)
}
function grid(size) {
  const cells = new Map()
  const key = (i, j) => i * 100003 + j
  return {
    put(x0, z0, x1, z1, v) {
      for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) {
        for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) {
          const k = key(i, j)
          if (!cells.has(k)) cells.set(k, [])
          cells.get(k).push(v)
        }
      }
    },
    at: (x, z) => cells.get(key(Math.floor(x / size), Math.floor(z / size))) ?? [],
  }
}

const growth = new Map(variantsByTool.tree.map(v => [v.id, v]))
function crownOf(item, year) {
  const v = growth.get(item.variant) ?? variantsByTool.tree[0]
  const r = v.startRadius + v.growth * year
  const tall = r * { 'red-maple': 1.7, 'swamp-white-oak': 1.45 }[v.id] || r * 2
  return { r, lo: tall * 0.55, hi: tall * 1.4 + 1.4 }
}

// Does the line from a pedestrian to the sun pass through this crown?
function crownBlocks(px, pz, sun, x, z, r, lo, hi) {
  const dx = x - px, dz = z - pz
  const along = dx * sun.x + dz * sun.z
  const off = Math.abs(dx * sun.z - dz * sun.x)
  if (off >= r) return false
  const half = Math.sqrt(r * r - off * off)
  const far = along + half
  if (far <= 0) return false
  return far * sun.tan > lo && Math.max(0, along - half) * sun.tan < hi
}
function roofBlocks(px, pz, sun, x, z, hx, hz, h) {
  const s = h / sun.tan
  return Math.abs(px + sun.x * s - x) < hx && Math.abs(pz + sun.z * s - z) < hz
}

export function itemBlocks(px, pz, sun, item, year) {
  if (item.type === 'tree') {
    const c = crownOf(item, year)
    return crownBlocks(px, pz, sun, item.x, item.z, c.r, c.lo, c.hi) ? BLOCKS.tree : 0
  }
  if (item.type === 'sail') return roofBlocks(px, pz, sun, item.x, item.z, SAIL.half, SAIL.half, SAIL.height) ? BLOCKS.sail : 0
  if (item.type === 'canopy') return roofBlocks(px, pz, sun, item.x, item.z, CANOPY.halfX, CANOPY.halfZ, CANOPY.height) ? BLOCKS.canopy : 0
  return 0
}

// Where students actually live and go, so the first suggestions are real walks to class.
const HOMES = {
  'iu-bloomington': /^(Carl H\. Eigenmann Hall|Read Hall|Teter Quadrangle|Forest Quadrangle|Wright Quadrangle|Willkie \(A\)|Spruce Hall|McNutt.*|Foster.*|Briscoe.*|Ashton.*|Collins.*)$/,
  purdue: /^(Windsor Halls|Meredith Hall|Shreve Hall|Earhart Hall|Owen \(Richard\).*|Tarkington.*|Wiley \(Harvey.*|Hawkins Hall|Hillenbrand.*|Harrison.*|McCutcheon.*|Cary.*|Honors.*)$/,
  stanford: /^(Roble Hall|Florence Moore Hall|Lucie Stern Hall|Toyon Hall|Branner Hall|Wilbur.*|Schwab Residential Center|Lagunita.*|Escondido.*)$/,
}
const CLASSES = {
  'iu-bloomington': /^(Ballantine Hall|Herman B Wells Library|Kelley School of Business|Luddy Hall|Woodburn Hall|Chemistry|Biology Building|Wylie Hall|Lindley Hall|Swain West|Musical Arts Center|Global and International Studies Building|Wendell W\. Wright Education Building|School of Public Health|Franklin Hall)$/,
  purdue: /\((WALC|ARMS|LWSN|STEW|PHYS|BRNG|KRAN|ME|UNIV|MATH|WTHR|LILY|HIKS|DSAI|CHAS|SC|HAMP|FRNY|BHEE|KNOY)\)$/,
  stanford: /^(Main Quad|Huang Engineering Center|Hewlett Teaching Center|Sequoia Hall|Cantor Arts Center|School of Law|Braun Music Center|Bing Wing|Paul G\. Allen|Sapp Center.*|Mudd Hall|Gates.*|Tresidder Memorial Union)$/,
}

// ---- Campus index ----
export function createWalks(campus, trees = campus.trees ?? []) {
  const nodes = [], ids = new Map(), edges = [], pieces = []
  const node = p => {
    const k = `${p[0]},${p[1]}`
    if (!ids.has(k)) { ids.set(k, nodes.length); nodes.push(p); edges.push([]) }
    return ids.get(k)
  }
  for (const road of campus.roads ?? []) {
    if (road.kind === 'stream') continue
    // Sidewalks are rarely mapped along streets, so streets stay walkable but are less preferred.
    const cost = road.kind === 'road' ? 1.3 : 1
    const last = road.points.length - 1
    for (let i = 1; i <= last; i++) {
      const a = road.points[i - 1], b = road.points[i]
      if (a[0] === b[0] && a[1] === b[1]) continue
      pieces.push({ a, b, cost, cuts: [[0, a], [1, b]], ends: [i === 1 ? a : null, i === last ? b : null] })
    }
  }
  // Simplified map data often drops the shared point where ways meet. Join ways that cross,
  // and way ends that stop within two meters of another way.
  const lanes = grid(30)
  for (const s of pieces) lanes.put(Math.min(s.a[0], s.b[0]) - 2, Math.min(s.a[1], s.b[1]) - 2, Math.max(s.a[0], s.b[0]) + 2, Math.max(s.a[1], s.b[1]) + 2, s)
  const tested = new Set()
  pieces.forEach((s, n) => { s.n = n })
  for (const s of pieces) {
    const ux = s.b[0] - s.a[0], uz = s.b[1] - s.a[1]
    for (const end of s.ends) {
      if (!end) continue
      for (const o of lanes.at(end[0], end[1])) {
        if (o === s) continue
        const vx = o.b[0] - o.a[0], vz = o.b[1] - o.a[1]
        const t = ((end[0] - o.a[0]) * vx + (end[1] - o.a[1]) * vz) / (vx * vx + vz * vz)
        if (t <= 0 || t >= 1) continue
        if (Math.hypot(o.a[0] + vx * t - end[0], o.a[1] + vz * t - end[1]) < 2) o.cuts.push([t, end])
      }
    }
    const steps = Math.ceil(Math.hypot(ux, uz) / 15)
    for (let k = 0; k <= steps; k++) {
      for (const o of lanes.at(s.a[0] + (ux * k) / steps, s.a[1] + (uz * k) / steps)) {
        if (o.n <= s.n) continue
        const pair = s.n * 1e6 + o.n
        if (tested.has(pair)) continue
        tested.add(pair)
        const vx = o.b[0] - o.a[0], vz = o.b[1] - o.a[1], d = ux * vz - uz * vx
        if (!d) continue
        const wx = o.a[0] - s.a[0], wz = o.a[1] - s.a[1]
        const t = (wx * vz - wz * vx) / d, u = (wx * uz - wz * ux) / d
        if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue
        const p = [Math.round((s.a[0] + ux * t) * 100) / 100, Math.round((s.a[1] + uz * t) * 100) / 100]
        s.cuts.push([t, p])
        o.cuts.push([u, p])
      }
    }
  }
  for (const s of pieces) {
    s.cuts.sort((p, q) => p[0] - q[0])
    for (let i = 1; i < s.cuts.length; i++) {
      const a = node(s.cuts[i - 1][1]), b = node(s.cuts[i][1])
      const len = Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1])
      if (len) { edges[a].push([b, len, s.cost]); edges[b].push([a, len, s.cost]) }
    }
  }
  // Keep only the largest connected network.
  const group = new Int32Array(nodes.length).fill(-1)
  let main = -1, best = 0
  for (let s = 0, g = 0; s < nodes.length; s++) {
    if (group[s] >= 0) continue
    const stack = [s]
    group[s] = g
    let n = 0
    while (stack.length) {
      const a = stack.pop()
      n++
      for (const [b] of edges[a]) if (group[b] < 0) { group[b] = g; stack.push(b) }
    }
    if (n > best) { best = n; main = g }
    g++
  }
  const near = grid(40)
  nodes.forEach((p, i) => { if (group[i] === main) near.put(p[0], p[1], p[0], p[1], i) })

  const walls = grid(20), crowns = grid(20)
  let tallest = 10
  for (const b of campus.buildings ?? []) {
    const xs = b.points.map(p => p[0]), zs = b.points.map(p => p[1])
    const h = b.height ?? 10
    tallest = Math.max(tallest, h)
    walls.put(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), { points: b.points, h })
  }
  for (const [x, z, r = 4] of trees) crowns.put(x - r, z - r, x + r, z + r, { x, z, r, lo: r * 0.75, hi: r * 2.7 })

  // The door is unknown, so use the walkable point nearest to the building's edge.
  function doorOf(index) {
    const pts = campus.buildings[index].points
    const [cx, cz] = middle(pts)
    let found = -1, dist = Infinity
    for (let ring = 0; ring < 6 && found < 0; ring++) {
      for (let i = -ring - 1; i <= ring + 1; i++) for (let j = -ring - 1; j <= ring + 1; j++) {
        for (const n of near.at(cx + i * 40, cz + j * 40)) {
          for (const p of pts) {
            const d = Math.hypot(p[0] - nodes[n][0], p[1] - nodes[n][1])
            if (d < dist) { dist = d; found = n }
          }
        }
      }
    }
    return found
  }

  function search(start, goal = -1) {
    const cost = new Float64Array(nodes.length).fill(Infinity), from = new Int32Array(nodes.length).fill(-1)
    const heap = [[0, start]]
    cost[start] = 0
    while (heap.length) {
      const [c, a] = heap[0]
      const last = heap.pop()
      if (heap.length) {
        let i = 0
        for (;;) {
          let k = i * 2 + 1
          if (k >= heap.length) break
          if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++
          if (last[0] <= heap[k][0]) break
          heap[i] = heap[k]
          i = k
        }
        heap[i] = last
      }
      if (c > cost[a]) continue
      if (a === goal) break
      for (const [b, len, w] of edges[a]) {
        const next = c + len * w
        if (next >= cost[b]) continue
        cost[b] = next
        from[b] = a
        let i = heap.push(null) - 1
        while (i) {
          const up = (i - 1) >> 1
          if (heap[up][0] <= next) break
          heap[i] = heap[up]
          i = up
        }
        heap[i] = [next, b]
      }
    }
    return from
  }

  function trace(from, start, goal) {
    if (goal < 0 || (from[goal] < 0 && goal !== start)) return null
    const line = [nodes[goal]]
    for (let a = goal; a !== start; ) { a = from[a]; line.push(nodes[a]) }
    return line.reverse()
  }

  // Evenly spaced points along the route, each worth the same walking time.
  function samples(line) {
    const out = []
    let carry = 0, walked = 0
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i]
      const len = Math.hypot(bx - ax, bz - az)
      for (let d = carry; d < len; d += STEP) {
        out.push({ x: ax + ((bx - ax) * d) / len, z: az + ((bz - az) * d) / len, at: walked + d, dx: (bx - ax) / len, dz: (bz - az) / len })
      }
      carry = (carry - len) % STEP
      if (carry < 0) carry += STEP
      walked += len
    }
    return { points: out, meters: walked, minutes: walked / PACE }
  }

  function route(a, b) {
    if (a === b || !campus.buildings?.[a] || !campus.buildings?.[b]) return null
    const start = doorOf(a), goal = doorOf(b)
    if (start < 0 || goal < 0) return null
    const line = trace(search(start, goal), start, goal)
    return line && line.length > 1 ? { from: a, to: b, line, ...samples(line) } : null
  }

  // Share of direct sun already blocked by buildings and existing trees.
  function shadeAt(x, z, sun) {
    if (!sun.up) return 1
    const reach = Math.min(160, tallest / sun.tan)
    for (let s = 1; s < reach; s += 3) {
      const px = x + sun.x * s, pz = z + sun.z * s
      for (const w of walls.at(px, pz)) if (w.h > s * sun.tan && inside(px, pz, w.points)) return BLOCKS.building
    }
    const treeReach = Math.min(60, 19 / sun.tan)
    for (let s = 0; s <= treeReach; s += 5) {
      for (const t of crowns.at(x + sun.x * s, z + sun.z * s)) {
        if (crownBlocks(x, z, sun, t.x, t.z, t.r, t.lo, t.hi)) return BLOCKS.tree
      }
    }
    return 0
  }

  // Sun left at every point (0 shaded, 1 full sun) for one hour.
  function exposure(walk, hour, items = [], year = 5) {
    const sun = sunAt(hour, campus)
    walk.base ??= new Map()
    if (!walk.base.has(hour)) walk.base.set(hour, Float32Array.from(walk.points, p => 1 - shadeAt(p.x, p.z, sun)))
    const base = walk.base.get(hour)
    const cover = items.filter(i => BLOCKS[i.type] && i.type !== 'building')
    const left = Float32Array.from(base)
    if (sun.up) for (const item of cover) {
      for (let i = 0; i < left.length; i++) {
        const p = walk.points[i]
        if (Math.abs(p.x - item.x) + Math.abs(p.z - item.z) > 60) continue
        const block = itemBlocks(p.x, p.z, sun, item, year)
        if (block) left[i] = Math.min(left[i], base[i] * (1 - block))
      }
    }
    let total = 0
    for (const v of left) total += v
    return { left, minutes: left.length ? (total / left.length) * walk.minutes : 0 }
  }

  // Averages the whole class day so a plan is not tuned to one moment.
  const dayMinutes = (walk, items, year) =>
    CLASS_HOURS.reduce((s, h) => s + exposure(walk, h, items, year).minutes, 0) / CLASS_HOURS.length

  // Compares walks from housing to class (or between the biggest buildings elsewhere) and returns the sunniest.
  function hottest(count = 5, hour = 14) {
    const skip = /parking|garage|chiller|plant|warehouse|church|bank|hotel|hospital|convention|stadium|elementary|police|fire|water|tennis|field|store|apartments/i
    const seen = new Set()
    const places = (campus.buildings ?? [])
      .map((b, i) => ({ i, name: b.name, size: b.name ? area(b.points) : 0, at: middle(b.points) }))
      .filter(p => p.name && !skip.test(p.name) && Math.hypot(...p.at) < 1100 && !seen.has(p.name) && seen.add(p.name))
      .sort((a, b) => b.size - a.size)
    const id = campus.id ?? (campus.center?.join() === '-86.52355,39.16749' ? 'iu-bloomington' : '')
    const live = HOMES[id] ? places.filter(p => HOMES[id].test(p.name)) : places.slice(0, 22)
    const learn = CLASSES[id] ? places.filter(p => CLASSES[id].test(p.name)) : live
    for (const p of new Set([...live, ...learn])) p.door = doorOf(p.i)
    const found = []
    for (const start of live) {
      if (start.door < 0) continue
      const from = search(start.door)
      for (const end of learn) {
        if (end === start || end.door < 0) continue
        const gap = Math.hypot(start.at[0] - end.at[0], start.at[1] - end.at[1])
        if (gap < 250 || gap > 950) continue
        const line = trace(from, start.door, end.door)
        if (!line || line.length < 2) continue
        const walk = { from: start.i, to: end.i, line, ...samples(line) }
        if (walk.minutes < 5 || walk.minutes > 12) continue
        found.push({ walk, sun: exposure(walk, hour).minutes })
      }
    }
    found.sort((a, b) => b.sun - a.sun)
    const used = new Map(), out = []
    for (const f of found) {
      if ((used.get(f.walk.from) ?? 0) + (used.get(f.walk.to) ?? 0) > 0) continue
      used.set(f.walk.from, 1)
      used.set(f.walk.to, 1)
      out.push(f)
      if (out.length === count) break
    }
    return out
  }

  // Greedy search: keep adding whichever tree or sail removes the most sun-minutes per dollar.
  function bestSpots(walk, { items = [], year = 5, budget = 50000, allow, variant = 'red-maple', hours = CLASS_HOURS, types = ['tree', 'sail'] } = {}) {
    const price = Object.fromEntries(tools.map(t => [t.id, t.cost]))
    const suns = hours.map(h => sunAt(h, campus))
    const left = hours.map(h => exposure(walk, h, items, year).left)
    const plan = [...items], added = []
    let money = budget - items.reduce((s, i) => s + (price[i.type] ?? 0), 0)

    const spots = []
    walk.points.forEach((p, i) => {
      if (i % 2) return
      for (const side of [-1, 1]) for (const out of [3.5, 5, 7]) {
        spots.push({ type: 'tree', variant, x: p.x - p.dz * side * out, z: p.z + p.dx * side * out, near: i })
      }
      spots.push({ type: 'sail', x: p.x, z: p.z, near: i })
    })
    const usable = spots
      .map(s => ({ ...s, x: Math.round(s.x * 10) / 10, z: Math.round(s.z * 10) / 10, building: null }))
      .filter(s => types.includes(s.type) && !allow(plan, s))
    for (const s of usable) {
      s.hits = []
      const lo = Math.max(0, s.near - 14), hi = Math.min(walk.points.length, s.near + 15)
      suns.forEach((sun, h) => {
        if (!sun.up) return
        for (let i = lo; i < hi; i++) {
          const block = itemBlocks(walk.points[i].x, walk.points[i].z, sun, s, year)
          if (block) s.hits.push([h, i, walk.base.get(hours[h])[i] * (1 - block)])
        }
      })
    }
    const worth = s => s.hits.reduce((sum, [h, i, v]) => sum + Math.max(0, left[h][i] - v), 0)
    const perPoint = walk.minutes / walk.points.length / hours.length
    while (added.length < 160) {
      let pick = null, top = 0
      for (const s of usable) {
        if (s.gone || price[s.type] > money) continue
        const gain = worth(s)
        // Ignore spots that would barely matter: under one second of sun per walk.
        if (gain * perPoint < 1 / 60) { s.gone = true; continue }
        if (gain / price[s.type] > top) { top = gain / price[s.type]; pick = s }
      }
      if (!pick) break
      pick.gone = true
      if (allow(plan, pick)) continue
      const { type, x, z } = pick
      const item = { id: crypto.randomUUID(), type, x, z, building: null, ...(type === 'tree' ? { variant } : {}) }
      plan.push(item)
      added.push({ ...item, near: pick.near })
      money -= price[type]
      for (const [h, i, v] of pick.hits) left[h][i] = Math.min(left[h][i], v)
    }
    // Walk order, so they appear one after another along the path.
    return added.sort((a, b) => a.near - b.near).map(({ near: _, ...item }) => item)
  }

  return { route, exposure, dayMinutes, hottest, bestSpots, shadeAt }
}

export function toLatLon(campus, x, z) {
  const [lon, lat] = campus.center
  return [lat - z / 110574, lon + x / (111320 * Math.cos(lat * RAD))]
}
