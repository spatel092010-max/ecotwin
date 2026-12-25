import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Batch, SURFACE, buildArchitecture, initRoof, random } from './architecture.js'
import { terrain, forest, applyForestSeason } from './terrain.js'
import * as Model from './model.js'
import { createTrail } from './trail.js'
import { DECLINATION, solarHour } from './walk.js'
import { growWithWave, popWithItem, createWave, createPops, selectionMark } from './growth.js'
import { buildModels, baseHeight, modelHeight, createMarkers } from './models.js'

const DEFAULT_COOLING_CFG = {
  tree: { delta: 0.95, radius: 18 },
  canopy: { delta: 1.35, radius: 28 },
  garden: { delta: 0.48, radius: 18 },
  paving: { delta: 0.62, radius: 20 },
  greenroof: { delta: 0.78, radius: 22 },
  solar: { delta: 0.14, radius: 14 },
}

const REACH = { tree: 4, sail: 5, canopy: 10.5, paving: 7, solar: 6, greenroof: 6.4, garden: 6 }

const LANDMARK_RE = /Indiana Memorial Union|Wells Library|Dunn|Sample Gates|Beck Chapel|Kirkwood Hall|Wylie Hall|Memorial Stadium|Lilly Library|Simon Skjodt|Student Building|Auditorium|Fine Arts|Bryan Hall|Jacobs School|Chemistry$|Franklin Hall|Hutton Honors|Ernie Pyle|McNutt|Ballantine|Maxwell Hall|Assembly Hall|School of Business/

const WEATHER_CFG = {
  summer: {
    bg: '#d9dfc5',
    fogColor: '#dce2ca',
    fogNear: 1750,
    fogFar: 4400,
    sunColor: '#fff3dd',
    sunIntensity: 2.05,
    sunShade: 3.3,
    hemiTop: '#fffefa',
    hemiBottom: '#e6e1cf',
    hemiIntensity: 1.82,
    hemiShade: 0.93,
    heatShift: 0.0,
    rain: false,
  },
  heatwave: {
    bg: '#ece2c4',
    fogColor: '#ece2c4',
    fogNear: 2250,
    fogFar: 5600,
    sunColor: '#ffe3b0',
    sunIntensity: 2.38,
    sunShade: 3.45,
    hemiTop: '#fff9e6',
    hemiBottom: '#dfd0ad',
    hemiIntensity: 1.72,
    hemiShade: 0.94,
    heatShift: 0.17,
    rain: false,
  },
  storm: {
    bg: '#b8c6c9',
    fogColor: '#b8c6c9',
    fogNear: 1650,
    fogFar: 4400,
    sunColor: '#d3dfe3',
    sunIntensity: 1.08,
    sunShade: 1.65,
    hemiTop: '#d9e5e7',
    hemiBottom: '#92a2a6',
    hemiIntensity: 1.58,
    hemiShade: 1.04,
    heatShift: -0.25,
    rain: true,
  },
  autumn: {
    bg: '#d7dfe6',
    fogColor: '#dce3e7',
    fogNear: 1950,
    fogFar: 4800,
    sunColor: '#ffd4a0',
    sunIntensity: 1.98,
    sunShade: 3.05,
    hemiTop: '#eef4fa',
    hemiBottom: '#dfd0b8',
    hemiIntensity: 1.56,
    hemiShade: 0.91,
    heatShift: -0.11,
    rain: false,
  },
}

const HEAT_STOPS_T = [0.00, 0.22, 0.42, 0.62, 0.80, 1.00]
const HEAT_STOPS_RGB = ['#39939e', '#69b69a', '#c2d27d', '#e5b963', '#df824e', '#c44e39'].map(hex => {
  const c = new T.Color(hex)
  return [c.r, c.g, c.b]
})

const SURFACE_HEAT = new Float32Array(16)
SURFACE_HEAT[SURFACE.GROUND] = 0.40
SURFACE_HEAT[SURFACE.GRASS] = 0.35
SURFACE_HEAT[SURFACE.WOOD] = 0.23
SURFACE_HEAT[SURFACE.WATER] = 0.06
SURFACE_HEAT[SURFACE.PARKING] = 0.94
SURFACE_HEAT[SURFACE.ROAD] = 0.84
SURFACE_HEAT[SURFACE.PATH] = 0.58
SURFACE_HEAT[SURFACE.STREAM] = 0.10
SURFACE_HEAT[SURFACE.CURB] = 0.63
SURFACE_HEAT[SURFACE.ROOF_SLOPED] = 0.76
SURFACE_HEAT[SURFACE.ROOF_FLAT] = 0.86
SURFACE_HEAT[SURFACE.WALL] = 0.60
SURFACE_HEAT[SURFACE.FACADE] = 0.52
SURFACE_HEAT[SURFACE.STRIPE] = 0.72

function writeHeatRGB(t, outArr, offset) {
  const v = t < 0 ? 0 : t > 1 ? 1 : t
  for (let i = 1; i < 6; i++) {
    const t1 = HEAT_STOPS_T[i]
    if (v <= t1) {
      const t0 = HEAT_STOPS_T[i - 1]
      const f = (v - t0) / (t1 - t0)
      const a = HEAT_STOPS_RGB[i - 1], b = HEAT_STOPS_RGB[i]
      outArr[offset] = a[0] + (b[0] - a[0]) * f
      outArr[offset + 1] = a[1] + (b[1] - a[1]) * f
      outArr[offset + 2] = a[2] + (b[2] - a[2]) * f
      return
    }
  }
  const last = HEAT_STOPS_RGB[5]
  outArr[offset] = last[0]; outArr[offset + 1] = last[1]; outArr[offset + 2] = last[2]
}

function localCoolingAt(x, z, items = [], year = 5, weather = 'summer') {
  if (!Array.isArray(items) || !items.length) return 0
  const y = Math.max(0, Math.min(20, year || 0))
  const wScale = weather === 'heatwave' ? 1.28 : weather === 'storm' ? 0.75 : weather === 'autumn' ? 0.65 : 1
  let raw = 0
  for (const item of items) {
    if (!item || !Number.isFinite(item.x) || !Number.isFinite(item.z)) continue
    const cfg = DEFAULT_COOLING_CFG[item.type]
    if (!cfg) continue
    const radius = item.type === 'tree' ? (2 + y * 0.15) * 4.5 + 8 : cfg.radius
    const d = Math.hypot(x - item.x, z - item.z)
    if (d >= radius) continue
    const sigma = radius / 2.2
    raw += cfg.delta * wScale * Math.exp(-(d * d) / (2 * sigma * sigma))
  }
  return raw > 0 ? 11 * (1 - Math.exp(-raw / 11)) : 0
}

function getCooling(x, z, items, year, weather) {
  if (typeof Model.coolingAt === 'function') {
    const val = Model.coolingAt(x, z, items, year, weather)
    if (Number.isFinite(val)) return Math.abs(val)
  }
  return localCoolingAt(x, z, items, year, weather)
}

function itemCoolingRadius(item, year = 5) {
  const y = Math.max(0, Math.min(20, year || 0))
  if (item.type === 'tree') {
    const growth = /maple/i.test(item.variant || '') ? 0.19 : /oak/i.test(item.variant || '') ? 0.14 : 0.15
    return (2 + growth * y) * 4.5 + 8
  }
  return DEFAULT_COOLING_CFG[item.type]?.radius ?? 14
}

function disposeObject(obj) {
  if (!obj) return
  obj.traverse(o => {
    if (o.userData?.attrs) {
      for (const attr of Object.values(o.userData.attrs)) {
        // Attributes are cleaned cleanly when geometries dispose; null references.
        if (attr) o.geometry?.setAttribute?.('color', attr)
      }
      o.userData.attrs = null
    }
    o.geometry?.dispose?.()
    const mat = o.material
    if (Array.isArray(mat)) {
      for (const m of mat) {
        m.map?.dispose?.()
        m.dispose?.()
      }
    } else if (mat) {
      mat.map?.dispose?.()
      mat.dispose?.()
    }
    if (o.isInstancedMesh) o.dispose?.()
  })
}

function clear(group) {
  if (!group) return
  disposeObject(group)
  group.clear()
}

function makeRadialDiscTexture(innerHex, outerHex, maxAlpha = 0.56) {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2)
  const c0 = new T.Color(innerHex)
  const c1 = new T.Color(outerHex)
  const rgb0 = `${Math.round(c0.r * 255)},${Math.round(c0.g * 255)},${Math.round(c0.b * 255)}`
  const rgb1 = `${Math.round(c1.r * 255)},${Math.round(c1.g * 255)},${Math.round(c1.b * 255)}`
  g.addColorStop(0.0, `rgba(${rgb0},${maxAlpha})`)
  g.addColorStop(0.45, `rgba(${rgb1},${maxAlpha * 0.62})`)
  g.addColorStop(0.78, `rgba(${rgb1},${maxAlpha * 0.22})`)
  g.addColorStop(1.0, `rgba(${rgb1},0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

const ROOF_PLUME = { solar: [10.5, 0.42], greenroof: [14.5, 0.72] }

function buildAdditions(parent, roofPlumes, items, year, weather, roofAt, roofPlumeTex) {
  clear(parent)
  clear(roofPlumes)
  if (!items?.length) return
  const yVal = Math.max(0, Math.min(20, year || 0))
  parent.add(buildModels(items, yVal, weather, roofAt))
  for (const item of items) {
    const spec = ROOF_PLUME[item.type]
    if (!spec) continue
    const plume = new T.Mesh(
      new T.CircleGeometry(spec[0], 28),
      new T.MeshBasicMaterial({ map: roofPlumeTex, transparent: true, opacity: spec[1], depthWrite: false, side: T.DoubleSide, forceSinglePass: true }),
    )
    plume.rotation.x = -Math.PI / 2
    plume.position.set(item.x, baseHeight(item, roofAt) + 0.18, item.z)
    roofPlumes.add(plume)
  }
}

function buildPreview(group, items, year, weather, roofAt) {
  clear(group)
  if (!Array.isArray(items) || !items.length) return
  const mesh = buildModels(items, Math.max(0, Math.min(20, year || 0)), weather, roofAt)
  mesh.castShadow = false
  Object.assign(mesh.material, { transparent: true, opacity: 0.7, forceSinglePass: true })
  mesh.material.emissive.set('#0d9488')
  mesh.material.emissiveIntensity = 0.3
  group.add(mesh)
  group.userData.fillMat = mesh.material
}

function buildRoutes(roads, kind, minLen = 14) {
  const routes = []
  for (const r of roads || []) {
    if (r.kind !== kind || !Array.isArray(r.points) || r.points.length < 2) continue
    const segs = []
    let total = 0
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i]
      if (!a || !b) continue
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz)
      if (len < 0.5) continue
      segs.push({ x0: a[0], z0: a[1], dx, dz, len, start: total })
      total += len
    }
    if (total >= minLen) routes.push({ segs, total, width: r.width || (kind === 'road' ? 6 : 2) })
  }
  return routes
}

function sampleRoute(route, dist, laneOffset = 0) {
  const d = Math.max(0, Math.min(route.total, dist))
  let seg = route.segs[route.segs.length - 1]
  for (let i = 0; i < route.segs.length; i++) {
    const s = route.segs[i]
    if (d <= s.start + s.len) { seg = s; break }
  }
  const t = (d - seg.start) / (seg.len || 1)
  const nx = -seg.dz / seg.len, nz = seg.dx / seg.len
  return {
    x: seg.x0 + seg.dx * t + nx * laneOffset,
    z: seg.z0 + seg.dz * t + nz * laneOffset,
    ang: Math.atan2(seg.dx, seg.dz),
  }
}

function createMovers(data) {
  const group = new T.Group()
  const rng = random(4049)
  const pathRoutes = buildRoutes(data?.roads, 'path', 12)
  const roadRoutes = buildRoutes(data?.roads, 'road', 24)
  const pedPool = pathRoutes.length ? pathRoutes : roadRoutes
  const pedCount = pedPool.length ? 120 : 0
  const shuttleCount = roadRoutes.length ? 8 : 0
  const cyclistCount = roadRoutes.length ? 16 : 0

  const peds = []
  let pedBody = null, pedHead = null
  if (pedCount > 0) {
    pedBody = new T.InstancedMesh(new T.CylinderGeometry(0.24, 0.34, 1.35, 6), new T.MeshLambertMaterial(), pedCount)
    pedHead = new T.InstancedMesh(new T.SphereGeometry(0.24, 6, 5), new T.MeshLambertMaterial({ color: '#e6c9aa' }), pedCount)
    const clothes = ['#133d31', '#3e5363', '#b55b42', '#708469', '#d2a24c', '#5b5652', '#d7d1c3', '#7f4c46']
    const c = new T.Color()
    for (let i = 0; i < pedCount; i++) {
      const route = pedPool[Math.floor(rng() * pedPool.length)]
      const dir = rng() > 0.5 ? 1 : -1
      const lane = (pathRoutes.length ? 0.42 : route.width * 0.48) * dir
      peds.push({
        route,
        dist: rng() * route.total,
        speed: 1.55 + rng() * 1.15,
        dir,
        lane,
        phase: rng() * Math.PI * 2,
      })
      pedBody.setColorAt(i, c.set(clothes[Math.floor(rng() * clothes.length)]))
    }
    group.add(pedBody, pedHead)
  }

  const vehicles = []
  let shuttleMesh = null, stripeMesh = null, cyclistMesh = null
  if (shuttleCount > 0) {
    shuttleMesh = new T.InstancedMesh(new T.BoxGeometry(2.35, 2.05, 5.4), new T.MeshLambertMaterial(), shuttleCount)
    stripeMesh = new T.InstancedMesh(new T.BoxGeometry(2.42, 0.42, 5.05), new T.MeshLambertMaterial({ color: '#133d31' }), shuttleCount)
    const c = new T.Color()
    const bodyCols = ['#f3efe4', '#e8e2d4', '#f6f3ec']
    for (let i = 0; i < shuttleCount; i++) {
      const route = roadRoutes[Math.floor(rng() * roadRoutes.length)]
      const dir = rng() > 0.5 ? 1 : -1
      vehicles.push({ kind: 'shuttle', idx: i, route, dist: rng() * route.total, speed: 6.2 + rng() * 3.0, dir, lane: Math.min(2.2, route.width * 0.25) * dir })
      shuttleMesh.setColorAt(i, c.set(bodyCols[i % bodyCols.length]))
    }
    shuttleMesh.castShadow = true; shuttleMesh.receiveShadow = true
    group.add(shuttleMesh, stripeMesh)
  }
  if (cyclistCount > 0) {
    cyclistMesh = new T.InstancedMesh(new T.BoxGeometry(0.75, 1.15, 1.95), new T.MeshLambertMaterial(), cyclistCount)
    const c = new T.Color()
    const bikeCols = ['#0e6e58', '#c96f43', '#435e78', '#d4a644', '#5b6b59', '#994c4c']
    for (let i = 0; i < cyclistCount; i++) {
      const route = roadRoutes[Math.floor(rng() * roadRoutes.length)]
      const dir = rng() > 0.5 ? 1 : -1
      vehicles.push({ kind: 'cyclist', idx: i, route, dist: rng() * route.total, speed: 3.6 + rng() * 2.1, dir, lane: Math.min(2.5, route.width * 0.34) * dir })
      cyclistMesh.setColorAt(i, c.set(bikeCols[i % bikeCols.length]))
    }
    cyclistMesh.castShadow = true
    group.add(cyclistMesh)
  }

  const dummy = new T.Object3D()
  function step(dt, elapsed = 0) {
    if (pedBody && pedHead) {
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i]
        p.dist += p.speed * p.dir * dt
        if (p.dist >= p.route.total) { p.dist = p.route.total; p.dir = -1; p.lane = -Math.abs(p.lane) }
        else if (p.dist <= 0) { p.dist = 0; p.dir = 1; p.lane = Math.abs(p.lane) }
        const s = sampleRoute(p.route, p.dist, p.lane)
        const bob = Math.abs(Math.sin(elapsed * 5.2 + p.phase)) * 0.08
        dummy.position.set(s.x, 0.78 + bob, s.z); dummy.rotation.set(0, s.ang, 0); dummy.scale.setScalar(1); dummy.updateMatrix()
        pedBody.setMatrixAt(i, dummy.matrix)
        dummy.position.set(s.x, 1.7 + bob, s.z); dummy.updateMatrix()
        pedHead.setMatrixAt(i, dummy.matrix)
      }
      pedBody.instanceMatrix.needsUpdate = true
      pedHead.instanceMatrix.needsUpdate = true
    }
    for (const v of vehicles) {
      v.dist += v.speed * v.dir * dt
      if (v.dist >= v.route.total) { v.dist = v.route.total; v.dir = -1; v.lane = -Math.abs(v.lane) }
      else if (v.dist <= 0) { v.dist = 0; v.dir = 1; v.lane = Math.abs(v.lane) }
      const s = sampleRoute(v.route, v.dist, v.lane)
      const yaw = v.dir < 0 ? s.ang + Math.PI : s.ang
      if (v.kind === 'shuttle' && shuttleMesh && stripeMesh) {
        dummy.position.set(s.x, 1.18, s.z); dummy.rotation.set(0, yaw, 0); dummy.scale.setScalar(1); dummy.updateMatrix()
        shuttleMesh.setMatrixAt(v.idx, dummy.matrix)
        dummy.position.y = 1.04; dummy.updateMatrix()
        stripeMesh.setMatrixAt(v.idx, dummy.matrix)
      } else if (v.kind === 'cyclist' && cyclistMesh) {
        dummy.position.set(s.x, 0.72, s.z); dummy.rotation.set(0, yaw, 0); dummy.scale.setScalar(1); dummy.updateMatrix()
        cyclistMesh.setMatrixAt(v.idx, dummy.matrix)
      }
    }
    if (shuttleMesh) shuttleMesh.instanceMatrix.needsUpdate = true
    if (stripeMesh) stripeMesh.instanceMatrix.needsUpdate = true
    if (cyclistMesh) cyclistMesh.instanceMatrix.needsUpdate = true
  }
  step(0, 0)
  return { group, step }
}

function createRainSystem() {
  const count = 900
  const spanX = 950, spanZ = 950, height = 380
  const pos = new Float32Array(count * 6)
  const drops = []
  const rng = random(7711)
  for (let i = 0; i < count; i++) {
    drops.push({
      x: (rng() - 0.5) * spanX,
      y: rng() * height,
      z: (rng() - 0.5) * spanZ,
      len: 14 + rng() * 14,
      speed: 220 + rng() * 110,
    })
  }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.BufferAttribute(pos, 3))
  const mat = new T.LineBasicMaterial({ color: '#edf6f9', transparent: true, opacity: 0.44, depthWrite: false })
  const lines = new T.LineSegments(geom, mat)
  lines.visible = false
  lines.frustumCulled = false
  lines.renderOrder = 10

  function update(dt, cx = 0, cz = 0) {
    const slant = 0.24
    for (let i = 0; i < count; i++) {
      const d = drops[i]
      if (dt > 0) {
        d.y -= d.speed * dt
        d.x -= d.speed * slant * dt
        if (d.y < 0) { d.y += height; d.x = ((d.x + spanX * 1.5) % spanX) - spanX * 0.5 }
        if (d.x < -spanX * 0.5) d.x += spanX
      }
      const n = i * 6
      const wx = cx + d.x, wz = cz + d.z
      pos[n] = wx
      pos[n + 1] = d.y + d.len
      pos[n + 2] = wz
      pos[n + 3] = wx - d.len * slant
      pos[n + 4] = d.y
      pos[n + 5] = wz
    }
    geom.attributes.position.needsUpdate = true
  }
  update(0, 0, 0)
  return { lines, update }
}

function buildLandmarkLabels(container, data, tops) {
  const nodes = []
  const buildings = data?.buildings || []
  const matched = []
  buildings.forEach((b, i) => {
    if (b?.name && LANDMARK_RE.test(b.name)) matched.push([b, i])
  })
  // For loaded campuses outside IU, select the largest notable named buildings.
  let chosen = matched
  if (!chosen.length) {
    const seen = new Set()
    chosen = buildings
      .map((b, i) => {
        if (!b?.name || !Array.isArray(b.points) || b.points.length < 3) return null
        const clean = b.name.trim()
        if (!clean || seen.has(clean)) return null
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
        for (const [px, pz] of b.points) {
          if (px < minX) minX = px; if (px > maxX) maxX = px
          if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz
        }
        const area = (maxX - minX) * (maxZ - minZ)
        return { b, i, score: area + (b.height || 10) * 60, clean }
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .filter(item => {
        if (seen.has(item.clean)) return false
        seen.add(item.clean)
        return true
      })
      .slice(0, 26)
      .map(({ b, i }) => [b, i])
  }

  for (const [b, i] of chosen) {
    const p = b.points
    if (!Array.isArray(p) || !p.length) continue
    const mean = d => p.reduce((s, v) => s + v[d], 0) / p.length
    const node = document.createElement('span')
    node.style.cssText = 'position:absolute;top:0;left:0;z-index:2;pointer-events:none;user-select:none;white-space:nowrap;padding:4px 9px;background:#fffffff2;color:#273b31;border:1px solid #133d3118;border-radius:6px;box-shadow:0 2px 8px #172e2624;font:600 11px "Manrope Variable",system-ui,sans-serif;letter-spacing:-.12px;'
    node.textContent = b.name.replace('Herman B ', '').replace('Herman B. ', '')
    container.append(node)
    nodes.push({ i, name: b.name, x: mean(0), z: mean(1), y: (tops[i] ?? b.height ?? 12) + 12, node })
  }
  return nodes
}

export async function createCampus(container, { onPick, onHover, onView, onGrab, initialCampus } = {}) {
  const [initialData, roofReady] = await Promise.all([
    initialCampus ? Promise.resolve(initialCampus) : fetch(import.meta.env.BASE_URL + 'campus.json').then(r => r.json()),
    initRoof(),
  ])

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.65))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap

  const scene = new T.Scene()
  const fog = new T.Fog('#dce2ca', 1750, 4400)
  scene.fog = fog
  scene.background = new T.Color('#d9dfc5')

  const canvas = renderer.domElement
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', touchAction: 'none' })
  canvas.setAttribute('aria-label', 'Interactive campus model. Drag to pan, right drag to orbit, scroll to zoom.')
  container.append(canvas)

  const camera = new T.OrthographicCamera(-100, 100, 100, -100, 1, 6500)
  const controls = new OrbitControls(camera, canvas)
  controls.screenSpacePanning = false
  controls.mouseButtons = { LEFT: T.MOUSE.PAN, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.ROTATE }
  controls.touches = { ONE: T.TOUCH.PAN, TWO: T.TOUCH.DOLLY_ROTATE }
  controls.minZoom = 0.37
  controls.maxZoom = 6
  controls.zoomToCursor = true
  controls.minPolarAngle = 0.05
  controls.maxPolarAngle = 1.22

  const sun = new T.DirectionalLight('#fff3dd', 2.05)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.26
  sun.shadow.bias = -0.00013
  sun.shadow.radius = 1.7
  Object.assign(sun.shadow.camera, { near: 1, far: 2400 })
  const sky = new T.HemisphereLight('#fffefa', '#e6e1cf', 1.82)
  scene.add(sun, sun.target, sky)

  const campusRoot = new T.Group()
  const planned = new T.Group()
  const extras = new T.Group()
  const markers = createMarkers(() => queue())
  planned.add(extras, markers.group)
  // The model you are about to place travels with the cursor.
  const carried = new T.Group()
  let carriedSig = ''
  const roofPlumes = new T.Group()
  const previewGroup = new T.Group()
  const moversRoot = new T.Group()
  const rain = createRainSystem()
  scene.add(campusRoot, moversRoot, planned, carried, roofPlumes, previewGroup, rain.lines)

  const roofPlumeTex = makeRadialDiscTexture('#2f9e9e', '#5cb8a4', 0.56)

  const wave = createWave(scene)
  const pops = createPops(scene)
  const trail = createTrail(scene)
  let follow = null
  let glow = null

  // Active campus state
  let data = initialData
  let campusBounds = 1580
  let ground = null, streets = null, buildings = null, facade = null, vegetation = null
  let colorTargets = []
  let treeData = []
  let tops = []
  let roofAt = () => 0
  let labels = []
  let movers = null
  let heatOverlay = null
  let heatTex = null
  let heatPixels = null
  const HEAT_SIZE = 256

  // Runtime render & UI state
  let W = 0, H = 0, left = 0
  let frame = 0, dead = false, lastTick = 0, elapsed = 0
  let params = {
    items: [],
    previewItems: [],
    tool: null,
    variant: null,
    layer: 'normal',
    year: 0,
    hour: 14,
    weather: 'summer',
    labels: true,
    living: true,
    sunPlay: false,
    splitRatio: null,
  }
  let splitRatio = null
  let animHour = params.hour
  let sunDir = 1
  let itemsSig = ''
  let previewSig = ''
  let heatBaseWeather = ''
  let heatPlanSig = ''
  let heatOverlaySig = ''
  let hoverValid = true

  // Camera smooth animation state
  let camTween = null
  let flight = null
  let orbitSpeed = 0
  let clock = 1, clockAt = 0
  let insetWanted = null
  const drive = { x: 0, y: 0, turn: 0 }
  const velocity = { x: 0, y: 0, turn: 0 }
  const UP = new T.Vector3(0, 1, 0)
  const scratch = new T.Vector3()
  const pose = new T.Spherical()

  const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  let reducedMotion = !!motionQuery?.matches

  function isContinuous() {
    if (dead || document.hidden) return false
    if (camTween || flight || wave.active || pops.active || glow?.active || markers.active || trail.active || follow || insetWanted !== null || isDriving()) return true
    if (reducedMotion) return false
    if (orbitSpeed) return true
    return !!(params.living || params.sunPlay || params.weather === 'storm')
  }

  function isDriving() {
    return !!(drive.x || drive.y || drive.turn) || Math.abs(velocity.x) + Math.abs(velocity.y) + Math.abs(velocity.turn) > 0.01
  }

  function applyAtmosphere() {
    const cfg = WEATHER_CFG[params.weather] || WEATHER_CFG.summer
    scene.background.set(cfg.bg)
    fog.color.set(cfg.fogColor)
    const heatSoft = params.layer === 'heat' ? 1.25 : 1
    fog.near = cfg.fogNear * heatSoft
    fog.far = cfg.fogFar * heatSoft
    sun.color.set(cfg.sunColor)
    sun.intensity = params.layer === 'shade' ? cfg.sunShade : cfg.sunIntensity
    sky.color.set(cfg.hemiTop)
    sky.groundColor.set(cfg.hemiBottom)
    sky.intensity = params.layer === 'shade' ? cfg.hemiShade : cfg.hemiIntensity
    rain.lines.visible = !!cfg.rain
    if (vegetation) applyForestSeason(vegetation, params.weather)
  }

  function ensureColorAttrs() {
    const tmp = new T.Color()
    const wCfg = WEATHER_CFG[params.weather] || WEATHER_CFG.summer

    if (params.layer === 'shade') {
      for (const [mesh, key] of colorTargets) {
        const attrs = mesh.userData.attrs
        if (!attrs.shade) {
          const count = mesh.geometry.attributes.position.count
          const arr = new Float32Array(count * 3)
          const col = tmp.set(key === 'ground' ? '#ebf1e0' : key === 'streets' ? '#cbd1c7' : '#deddd6')
          for (let i = 0; i < count; i++) {
            arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b
          }
          attrs.shade = new T.Float32BufferAttribute(arr, 3)
        }
      }
      return
    }

    if (params.layer !== 'heat') return

    const needBase = heatBaseWeather !== params.weather
    const planKey = `${itemsSig}|${params.weather}`
    const needPlan = heatPlanSig !== planKey

    if (needBase || needPlan) {
      const shift = wCfg.heatShift
      const activeBoxes = []
      let allMinX = Infinity, allMaxX = -Infinity, allMinZ = Infinity, allMaxZ = -Infinity
      if (needPlan && params.items.length) {
        for (const item of params.items) {
          if (!item || !Number.isFinite(item.x) || !Number.isFinite(item.z)) continue
          const r = itemCoolingRadius(item, params.year)
          activeBoxes.push({ x: item.x, z: item.z, r2: r * r })
          if (item.x - r < allMinX) allMinX = item.x - r
          if (item.x + r > allMaxX) allMaxX = item.x + r
          if (item.z - r < allMinZ) allMinZ = item.z - r
          if (item.z + r > allMaxZ) allMaxZ = item.z + r
        }
      }
      const boxLen = activeBoxes.length

      for (const [mesh] of colorTargets) {
        const geom = mesh.geometry
        const pos = geom.attributes.position
        const posArr = pos.array
        const tags = mesh.userData.tags
        const attrs = mesh.userData.attrs
        const count = pos.count
        const triCount = Math.floor(count / 3)
        if (needBase) {
          const arr = attrs.heatBase?.array ?? new Float32Array(count * 3)
          for (let t = 0; t < triCount; t++) {
            const tag = tags ? tags[t] : SURFACE.GROUND
            const baseT = SURFACE_HEAT[tag] + shift
            const v0 = t * 9
            for (let k = 0; k < 3; k++) {
              const o = v0 + k * 3
              const wave = Math.sin(posArr[o] * 0.017) * Math.cos(posArr[o + 2] * 0.019) * 0.028
              writeHeatRGB(baseT + wave, arr, o)
            }
          }
          if (!attrs.heatBase) attrs.heatBase = new T.Float32BufferAttribute(arr, 3)
          else attrs.heatBase.needsUpdate = true
        }
        if (needPlan) {
          const arr = attrs.heatPlan?.array ?? new Float32Array(count * 3)
          const baseArr = attrs.heatBase.array
          arr.set(baseArr)
          if (boxLen > 0) {
            for (let i = 0; i < count; i++) {
              const o = i * 3
              const px = posArr[o], pz = posArr[o + 2]
              if (px < allMinX || px > allMaxX || pz < allMinZ || pz > allMaxZ) continue
              let near = false
              for (let b = 0; b < boxLen; b++) {
                const bx = activeBoxes[b]
                const dx = px - bx.x, dz = pz - bx.z
                if (dx * dx + dz * dz < bx.r2) { near = true; break }
              }
              if (!near) continue
              const cool = getCooling(px, pz, params.items, params.year, params.weather)
              if (cool > 0.01) {
                const tag = tags ? tags[Math.floor(i / 3)] : SURFACE.GROUND
                const wave = Math.sin(px * 0.017) * Math.cos(pz * 0.019) * 0.028
                writeHeatRGB(SURFACE_HEAT[tag] + shift + wave - cool * 0.145, arr, o)
              }
            }
          }
          if (!attrs.heatPlan) attrs.heatPlan = new T.Float32BufferAttribute(arr, 3)
          else attrs.heatPlan.needsUpdate = true
        }
      }
      if (needBase) heatBaseWeather = params.weather
      if (needPlan) heatPlanSig = planKey
    }

    // Update 256x256 RGBA ground cooling plume texture only when heat signature changes
    const overlayKey = `${planKey}|${campusBounds}`
    if (heatOverlaySig !== overlayKey && heatPixels && heatTex) {
      heatPixels.fill(0)
      const items = params.items
      if (items?.length) {
        const span = campusBounds * 2
        // Collect bounding box of each item so we only evaluate pixels inside cooling plumes
        const visited = new Uint8Array(HEAT_SIZE * HEAT_SIZE)
        for (const item of items) {
          if (!item || !Number.isFinite(item.x) || !Number.isFinite(item.z)) continue
          const r = itemCoolingRadius(item, params.year)
          const minI = Math.max(0, Math.floor(((item.x - r + campusBounds) / span) * HEAT_SIZE))
          const maxI = Math.min(HEAT_SIZE - 1, Math.ceil(((item.x + r + campusBounds) / span) * HEAT_SIZE))
          const minJ = Math.max(0, Math.floor(((campusBounds - (item.z + r)) / span) * HEAT_SIZE))
          const maxJ = Math.min(HEAT_SIZE - 1, Math.ceil(((campusBounds - (item.z - r)) / span) * HEAT_SIZE))
          for (let j = minJ; j <= maxJ; j++) {
            const wz = (1 - ((j + 0.5) / HEAT_SIZE) * 2) * campusBounds
            for (let i = minI; i <= maxI; i++) {
              const pIdx = j * HEAT_SIZE + i
              if (visited[pIdx]) continue
              visited[pIdx] = 1
              const wx = (((i + 0.5) / HEAT_SIZE) * 2 - 1) * campusBounds
              const cool = getCooling(wx, wz, items, params.year, params.weather)
              if (cool <= 0.04) continue
              const strength = Math.min(1, cool / 2.5)
              const o = pIdx * 4
              // Studio architectural cool teal-emerald glaze
              heatPixels[o] = Math.round(32 + (1 - strength) * 34)
              heatPixels[o + 1] = Math.round(162 + (1 - strength) * 30)
              heatPixels[o + 2] = Math.round(148 + strength * 16)
              heatPixels[o + 3] = Math.round(strength * 198)
            }
          }
        }
      }
      heatTex.needsUpdate = true
      heatOverlaySig = overlayKey
    }
  }

  function applyColorMode(mode) {
    for (const [mesh] of colorTargets) {
      const attrs = mesh.userData.attrs
      if (!attrs) continue
      const target = attrs[mode] || attrs.normal
      if (mesh.geometry.attributes.color !== target) {
        mesh.geometry.setAttribute('color', target)
      }
    }
  }

  function disposeCurrentCampus() {
    highlight(null)
    clear(campusRoot)
    clear(moversRoot)
    clear(extras)
    clear(roofPlumes)
    labels.forEach(l => l.node.remove())
    labels = []
    if (heatTex) { heatTex.dispose(); heatTex = null }
    heatOverlay = null
    heatPixels = null
    ground = streets = buildings = facade = vegetation = movers = null
    colorTargets = []
    heatBaseWeather = ''
    heatPlanSig = ''
    heatOverlaySig = ''
  }

  function buildCampusScene(nextData, shouldReset = false) {
    disposeCurrentCampus()
    data = nextData || { buildings: [], roads: [], areas: [], trees: [] }
    campusBounds = Math.max(400, Number(data.bounds) || 1580)
    const builtTerrain = terrain(data)
    const builtArch = buildArchitecture(data, roofReady)
    ground = builtTerrain.ground
    streets = builtTerrain.streets
    treeData = builtTerrain.treeData
    buildings = builtArch.buildings
    facade = builtArch.facade
    tops = builtArch.tops
    roofAt = builtArch.roofAt
    vegetation = forest(treeData)
    growWithWave([buildings, facade, ...vegetation.children], wave.uniforms)

    colorTargets = [
      [ground, 'ground'],
      [streets, 'streets'],
      [buildings, 'buildings'],
      [facade, 'facade'],
    ]
    for (const [mesh] of colorTargets) {
      mesh.userData.attrs = { normal: mesh.geometry.attributes.color, shade: null, heatBase: null, heatPlan: null }
    }

    // Dynamic cooling plume overlay plane (ground/parking/streets)
    heatPixels = new Uint8Array(HEAT_SIZE * HEAT_SIZE * 4)
    heatTex = new T.DataTexture(heatPixels, HEAT_SIZE, HEAT_SIZE, T.RGBAFormat)
    heatTex.flipY = false
    heatTex.magFilter = T.LinearFilter
    heatTex.minFilter = T.LinearFilter
    heatTex.colorSpace = T.SRGBColorSpace
    heatTex.needsUpdate = true
    heatOverlay = new T.Mesh(
      new T.PlaneGeometry(campusBounds * 2, campusBounds * 2),
      new T.MeshBasicMaterial({
        map: heatTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    )
    heatOverlay.rotation.x = -Math.PI / 2
    heatOverlay.position.y = 0.148
    heatOverlay.visible = false
    heatOverlay.renderOrder = 2

    campusRoot.add(ground, streets, buildings, facade, vegetation, heatOverlay)

    movers = createMovers(data)
    moversRoot.add(movers.group)

    labels = buildLandmarkLabels(container, data, tops)

    controls.minZoom = Math.max(0.16, Math.min(0.37, 400 / campusBounds))
    sun.shadow.camera.far = Math.max(2400, campusBounds * 1.9)

    itemsSig = ''
    previewSig = ''
    applyAtmosphere()
    syncContent()
    if (shouldReset) reset(true)
    queue()
  }

  function syncContent() {
    const nextSig = JSON.stringify([params.items, params.year, params.weather])
    if (nextSig !== itemsSig) {
      itemsSig = nextSig
      buildAdditions(extras, roofPlumes, params.items, params.year, params.weather, roofAt, roofPlumeTex)
      popWithItem(extras.children, pops.uniforms)
      markers.set(params.items, params.year, roofAt)
    }
    const nextPrevSig = JSON.stringify([params.previewItems, params.year])
    if (nextPrevSig !== previewSig) {
      previewSig = nextPrevSig
      buildPreview(previewGroup, params.previewItems, params.year, params.weather, roofAt)
    }
    ensureColorAttrs()
    const mode = params.layer === 'heat' ? 'heatPlan' : params.layer === 'shade' ? 'shade' : 'normal'
    applyColorMode(mode)
    if (heatOverlay) heatOverlay.visible = params.layer === 'heat'
    roofPlumes.visible = params.layer === 'heat'
  }

  function project(x, z, height = 0) {
    if (!W || !H) return { x: 0, y: 0, visible: false }
    const p = new T.Vector3(x, height, z).project(camera)
    const sx = (1 + p.x) * W * 0.5
    const sy = (1 - p.y) * H * 0.5
    const visible = p.z >= -1 && p.z <= 1 && sx >= 0 && sx <= W && sy >= 0 && sy <= H
    return { x: sx, y: sy, visible }
  }

  function updateSun(hourVal) {
    const t = controls.target
    const sc = sun.shadow.camera
    const extent = Math.min(Math.max(1100, campusBounds * 0.72), ((camera.right - camera.left) * 0.77) / camera.zoom)
    sc.left = sc.bottom = -extent
    sc.right = sc.top = extent
    sc.updateProjectionMatrix()
    const a = ((solarHour(hourVal, data) - 12) * Math.PI) / 12
    const L = ((data?.center?.[1] ?? 39.17) * Math.PI) / 180
    const D = DECLINATION
    sun.target.position.copy(t)
    sun.position
      .set(
        -Math.sin(a) * Math.cos(D),
        Math.sin(L) * Math.sin(D) + Math.cos(L) * Math.cos(D) * Math.cos(a),
        Math.sin(L) * Math.cos(D) * Math.cos(a) - Math.cos(L) * Math.sin(D),
      )
      .multiplyScalar(Math.max(900, campusBounds * 0.6))
      .add(t)
  }

  function updateLabels() {
    const placed = []
    const maxLabels = W < 680 ? 2 : 6
    const tips = splitRatio === null && camera.zoom < 2.6
      ? params.items.map(i => project(i.x, i.z, baseHeight(i, roofAt) + modelHeight(i, params.year) + 1)).sort((a, b) => b.y - a.y)
      : []
    for (const { x, z, y, node } of labels) {
      const p = project(x, z, y)
      // Lift a name clear of any icon marker it would cover.
      for (const m of tips) if (Math.abs(m.x - p.x) < 88 && p.y > m.y - 42 && p.y - 30 < m.y) p.y = m.y - 46
      const ok =
        params.labels &&
        !wave.active &&
        p.visible &&
        p.x > left + 70 &&
        p.x < W - 78 &&
        p.y > 55 &&
        p.y < H - 100 &&
        placed.length < maxLabels &&
        !placed.some(q => Math.abs(q.x - p.x) < 166 && Math.abs(q.y - p.y) < 85)
      node.hidden = !ok
      if (ok) {
        placed.push(p)
        node.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px) translate(-50%,-100%)`
      }
    }
  }

  function drawFrame() {
    if (dead || !W || !H) return
    const t = controls.target
    const limit = Math.max(1220, campusBounds * 0.85)
    const dx = T.MathUtils.clamp(t.x, -limit, limit) - t.x
    const dz = T.MathUtils.clamp(t.z, -limit, limit) - t.z
    t.x += dx; t.z += dz
    camera.position.x += dx; camera.position.z += dz
    updateSun(params.sunPlay && !reducedMotion ? animHour : params.hour)

    if (splitRatio !== null) {
      const splitX = Math.round(W * splitRatio)
      const prevAuto = renderer.shadowMap.autoUpdate
      renderer.setViewport(0, 0, W, H)
      renderer.setScissorTest(true)
      renderer.shadowMap.autoUpdate = false
      try {
        // Pass 1 (Left): Baseline — hide placed items, ghost previews & cooling plumes
        if (splitX > 0) {
          planned.visible = false
          trail.side(true)
          previewGroup.visible = false
          if (heatOverlay) heatOverlay.visible = false
          roofPlumes.visible = false
          applyColorMode(params.layer === 'heat' ? 'heatBase' : params.layer === 'shade' ? 'shade' : 'normal')
          renderer.shadowMap.needsUpdate = true
          renderer.setScissor(0, 0, splitX, H)
          renderer.render(scene, camera)
        }
        // Pass 2 (Right): Planned — show placed items, previews & cooled heat plumes
        if (W - splitX > 0) {
          planned.visible = true
          trail.side(false)
          previewGroup.visible = true
          if (heatOverlay) heatOverlay.visible = params.layer === 'heat'
          roofPlumes.visible = params.layer === 'heat'
          applyColorMode(params.layer === 'heat' ? 'heatPlan' : params.layer === 'shade' ? 'shade' : 'normal')
          renderer.shadowMap.needsUpdate = true
          renderer.setScissor(splitX, 0, W - splitX, H)
          renderer.render(scene, camera)
        }
      } finally {
        renderer.setScissorTest(false)
        renderer.shadowMap.autoUpdate = prevAuto
        planned.visible = true
        previewGroup.visible = true
        if (heatOverlay) heatOverlay.visible = params.layer === 'heat'
        roofPlumes.visible = params.layer === 'heat'
        applyColorMode(params.layer === 'heat' ? 'heatPlan' : params.layer === 'shade' ? 'shade' : 'normal')
      }
    } else {
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, W, H)
      renderer.render(scene, camera)
    }

    updateLabels()
    onView?.()
  }

  function readPose() {
    pose.setFromVector3(scratch.copy(camera.position).sub(controls.target))
    return { x: controls.target.x, z: controls.target.z, theta: pose.theta, phi: pose.phi, r: pose.radius, zoom: camera.zoom }
  }

  function writePose(p) {
    controls.target.set(p.x, 0, p.z)
    camera.position.setFromSphericalCoords(p.r, p.phi, p.theta).add(controls.target)
    camera.zoom = p.zoom
    camera.updateProjectionMatrix()
    controls.update()
  }

  // One camera move: eases position, heading and tilt together, and lifts the
  // camera on long trips so the visitor sees where they came from and are going.
  function fly(to, { duration, lift = true } = {}) {
    const from = readPose()
    const end = { ...from, ...to }
    end.zoom = T.MathUtils.clamp(end.zoom, controls.minZoom, controls.maxZoom)
    end.theta = from.theta + Math.atan2(Math.sin(end.theta - from.theta), Math.cos(end.theta - from.theta))
    camTween = null
    if (reducedMotion) {
      flight = null
      writePose(end)
    } else {
      const dist = Math.hypot(end.x - from.x, end.z - from.z)
      const screens = (dist * Math.min(from.zoom, end.zoom)) / 306
      flight = {
        from, end, start: 0,
        dur: duration ?? T.MathUtils.clamp(620 + screens * 330, 620, 2100),
        dip: lift ? T.MathUtils.clamp((screens - 0.7) * 0.34, 0, 0.95) : 0,
      }
    }
    queue()
  }

  // Walks behind the student, turning gently so corners do not jolt the view.
  function stepFollow(dt) {
    const p = readPose(), k = 1 - Math.exp(-4.5 * dt), slow = 1 - Math.exp(-1.3 * dt)
    const turn = Math.atan2(Math.sin(follow.theta - p.theta), Math.cos(follow.theta - p.theta))
    writePose({
      x: p.x + (follow.x - p.x) * k, z: p.z + (follow.z - p.z) * k, r: p.r,
      theta: p.theta + turn * slow, phi: p.phi + (0.82 - p.phi) * slow,
      zoom: p.zoom + (4.2 - p.zoom) * slow,
    })
  }

  function stepCamera(dt, now) {
    if (follow && dt > 0) return stepFollow(dt)
    if (flight) {
      flight.start ||= now
      const t = Math.min(1, (now - flight.start) / flight.dur)
      const e = t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2
      const { from, end, dip } = flight
      const mix = k => from[k] + (end[k] - from[k]) * e
      const zoom = Math.exp(Math.log(from.zoom) + (Math.log(end.zoom) - Math.log(from.zoom)) * e - Math.sin(Math.PI * e) * dip)
      writePose({ x: mix('x'), z: mix('z'), theta: mix('theta'), phi: mix('phi'), r: mix('r'), zoom: Math.max(controls.minZoom, zoom) })
      if (t === 1) flight = null
    } else if (orbitSpeed && !reducedMotion && dt > 0) {
      scratch.copy(camera.position).sub(controls.target).applyAxisAngle(UP, orbitSpeed * dt)
      camera.position.copy(controls.target).add(scratch)
      controls.update()
    }

    if (isDriving() && dt > 0) {
      const k = 1 - Math.exp(-(reducedMotion ? 60 : 9) * dt)
      for (const axis of ['x', 'y', 'turn']) {
        velocity[axis] += (drive[axis] - velocity[axis]) * k
        if (!drive[axis] && Math.abs(velocity[axis]) < 0.01) velocity[axis] = 0
      }
      const speed = (190 / camera.zoom) * dt
      const th = readPose().theta
      const mx = (velocity.x * Math.cos(th) - velocity.y * Math.sin(th)) * speed
      const mz = (-velocity.x * Math.sin(th) - velocity.y * Math.cos(th)) * speed
      controls.target.x += mx; controls.target.z += mz
      camera.position.x += mx; camera.position.z += mz
      if (velocity.turn) {
        scratch.copy(camera.position).sub(controls.target).applyAxisAngle(UP, velocity.turn * 1.5 * dt)
        camera.position.copy(controls.target).add(scratch)
      }
      controls.update()
    }

    if (insetWanted !== null) {
      left += (insetWanted - left) * (reducedMotion ? 1 : 1 - Math.exp(-11 * Math.max(dt, 0.016)))
      if (Math.abs(insetWanted - left) < 0.5) { left = insetWanted; insetWanted = null }
      camera.setViewOffset(W, H, -left / 2, 0, W, H)
      camera.updateProjectionMatrix()
    }
  }

  function tick(now = performance.now()) {
    frame = 0
    if (dead || !W || !H) return
    const dt = lastTick ? Math.min(0.08, (now - lastTick) / 1000) : 0
    lastTick = now
    elapsed += dt

    // Animation time advances at most 50 ms per frame, so a loading stall cannot skip the show.
    clock += Math.min(50, now - (clockAt || now) || 16)
    clockAt = now
    stepCamera(dt, clock)
    wave.step(clock)
    pops.step(clock)
    const metersPerPixel = (camera.top - camera.bottom) / camera.zoom / H
    glow?.step(clock, metersPerPixel)
    markers.step(clock, metersPerPixel, camera.zoom)
    trail.step(clock, metersPerPixel, reducedMotion)

    if (camTween) {
      const k = reducedMotion ? 1 : 1 - Math.exp(-8.5 * Math.max(dt, 0.016))
      controls.target.lerp(camTween.target, k)
      camera.position.lerp(camTween.pos, k)
      if (camTween.zoom !== null) {
        camera.zoom = T.MathUtils.lerp(camera.zoom, camTween.zoom, k)
        camera.updateProjectionMatrix()
      }
      controls.update()
      const donePos = controls.target.distanceTo(camTween.target) < 0.5 && camera.position.distanceTo(camTween.pos) < 0.5
      const doneZoom = camTween.zoom === null || Math.abs(camera.zoom - camTween.zoom) < 0.005
      if (donePos && doneZoom) {
        controls.target.copy(camTween.target)
        camera.position.copy(camTween.pos)
        if (camTween.zoom !== null) {
          camera.zoom = camTween.zoom
          camera.updateProjectionMatrix()
        }
        controls.update()
        camTween = null
      }
    }

    if (!reducedMotion && !document.hidden) {
      if (params.living && movers && dt > 0) movers.step(dt, elapsed)
      if (params.sunPlay && dt > 0) {
        animHour += dt * 1.65 * sunDir
        if (animHour >= 18) { animHour = 18; sunDir = -1 }
        else if (animHour <= 8) { animHour = 8; sunDir = 1 }
      }
      if (params.weather === 'storm' && rain.lines.visible && dt > 0) {
        rain.update(dt, controls.target.x, controls.target.z)
      }
      if (previewGroup.userData.fillMat && previewGroup.children.length) {
        previewGroup.userData.fillMat.opacity = 0.7 + Math.sin(elapsed * 2.6) * 0.14
      }
    }

    drawFrame()
    if (isContinuous()) {
      // A camera move may already have queued the next frame. Never run two loops.
      queue()
    } else {
      lastTick = 0
    }
  }

  function queue() {
    if (!frame && !dead) {
      frame = requestAnimationFrame(tick)
    }
  }

  let railClosed = false
  function setRail(open) {
    railClosed = !open
    insetWanted = W > 960 && open ? 320 : 0
    queue()
  }

  function resize() {
    W = container.clientWidth
    H = container.clientHeight
    left = W > 960 && !railClosed ? 320 : 0
    insetWanted = null
    if (!W || !H) return
    renderer.setSize(W, H, false)
    const span = W < 700 ? 315 : 306
    camera.left = (-span * W) / H / 2
    camera.right = -camera.left
    camera.top = span / 2
    camera.bottom = -camera.top
    camera.setViewOffset(W, H, -left / 2, 0, W, H)
    camera.updateProjectionMatrix()
    queue()
  }

  function reset(instant = false) {
    const scale = campusBounds / 1580
    const nextPos = new T.Vector3(870 * scale, 1690 * scale, 1660 * scale)
    const nextTarget = new T.Vector3(0, 0, 0)
    if (instant || reducedMotion || !W) {
      camTween = flight = null
      camera.zoom = 1
      camera.position.copy(nextPos)
      controls.target.copy(nextTarget)
      camera.updateProjectionMatrix()
      controls.update()
      queue()
    } else {
      const s = new T.Spherical().setFromVector3(nextPos)
      fly({ x: 0, z: 0, theta: s.theta, phi: s.phi, r: s.radius, zoom: 1 })
    }
  }

  function setHoverValidity(validBool) {
    hoverValid = validBool !== false
    tintCarried()
    queue()
  }

  function setPreview(itemsArray) {
    params = { ...params, previewItems: Array.isArray(itemsArray) ? itemsArray : [] }
    const sig = JSON.stringify([params.previewItems, params.year])
    if (sig !== previewSig) {
      previewSig = sig
      buildPreview(previewGroup, params.previewItems, params.year, params.weather, roofAt)
    }
    queue()
  }

  function setSplit(ratioOrNull) {
    splitRatio = ratioOrNull === null || ratioOrNull === undefined || !Number.isFinite(ratioOrNull)
      ? null
      : T.MathUtils.clamp(ratioOrNull, 0, 1)
    params = { ...params, splitRatio }
    queue()
  }

  function update(next = {}) {
    const prev = params
    params = { ...params, ...next }
    if (next.hour !== undefined && next.hour !== prev.hour) {
      animHour = params.hour
    }
    if (next.splitRatio !== undefined) {
      splitRatio = next.splitRatio === null || !Number.isFinite(next.splitRatio)
        ? null
        : T.MathUtils.clamp(next.splitRatio, 0, 1)
      params.splitRatio = splitRatio
    }
    if (prev.weather !== params.weather || prev.layer !== params.layer) {
      applyAtmosphere()
    }
    syncContent()
    if (!params.tool) {
        carry(null)
    }
    canvas.style.cursor = params.tool ? 'crosshair' : 'grab'
    queue()
  }

  function focus(x, z, targetZoom, turn) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return
    fly({ x, z, ...(Number.isFinite(targetZoom) ? { zoom: targetZoom } : {}), ...(Number.isFinite(turn) ? { theta: readPose().theta + turn } : {}) })
  }

  function zoom(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return
    const base = flight ? flight.end : readPose()
    fly({ ...base, zoom: base.zoom * factor }, { duration: 340, lift: false })
  }

  function rotate(angle = Math.PI / 4) {
    const delta = Number.isFinite(angle) ? angle : Math.PI / 4
    const base = flight ? flight.end : readPose()
    fly({ ...base, theta: base.theta + delta }, { duration: 620, lift: false })
  }

  // Arrival: a survey ring sweeps outward and the campus stands up behind it.
  function grow() {
    if (reducedMotion) return
    const s = campusBounds / 1580
    const home = new T.Spherical().setFromVector3(new T.Vector3(870 * s, 1690 * s, 1660 * s))
    writePose({ x: 0, z: 0, theta: home.theta - 1.15, phi: 0.32, r: home.radius, zoom: 0.62 })
    fly({ theta: home.theta, phi: home.phi, zoom: 1 }, { duration: 3000, lift: false })
    wave.start(campusBounds * 1.42)
    queue()
  }

  function pop(list) {
    if (reducedMotion || !list?.length) return
    const landings = pops.start(list.map(it => ({
      x: it.x, z: it.z, y: baseHeight(it, roofAt),
      index: params.items.findIndex(p => p.id === it.id),
      r: REACH[it.type] ?? 6,
    })))
    list.forEach((it, i) => markers.announce(it.id, clock + landings[i] + 140))
    queue()
  }

  function setRoute(points, now, original) {
    trail.set(points, now, original)
    queue()
  }

  function frameRoute(points, instant = false) {
    // Measure the route in screen directions, so long diagonal walks still fit.
    const base = flight ? flight.end : readPose()
    const sin = Math.sin(base.theta), cos = Math.cos(base.theta)
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity
    for (const p of points) {
      const a = p.x * cos - p.z * sin, b = -p.x * sin - p.z * cos
      a0 = Math.min(a0, a); a1 = Math.max(a1, a)
      b0 = Math.min(b0, b); b1 = Math.max(b1, b)
    }
    const a = (a0 + a1) / 2, b = (b0 + b1) / 2
    const wide = (camera.right - camera.left) * (1 - Math.max(left, insetWanted ?? left) / W) * 0.8
    const tall = (camera.top - camera.bottom) * 0.62
    fly({
      ...base, x: a * cos - b * sin, z: -a * sin - b * cos,
      zoom: Math.min(2.4, wide / Math.max(30, a1 - a0), tall / Math.max(30, (b1 - b0) * Math.cos(base.phi))),
    }, instant ? { duration: 1, lift: false } : {})
  }

  function stroll(p) {
    trail.place(p)
    if (p && !follow) camTween = flight = null
    follow = p ? { x: p.x, z: p.z, theta: Math.atan2(-p.dx, -p.dz) } : null
    queue()
  }

  function photo() {
    drawFrame()
    return canvas.toDataURL('image/jpeg', 0.86)
  }

  function mark(points, top, options) {
    if (glow) { glow.dispose(); glow = null }
    if (points) glow = selectionMark(scene, points, top, { still: reducedMotion, ...options })
    queue()
  }

  function highlight(index) {
    const b = index == null ? null : data?.buildings?.[index]
    if (b?.points?.length > 2) mark(b.points, tops[index] ?? b.height ?? 12)
    else mark(null)
  }

  function highlightItem(id) {
    const it = params.items.find(i => i.id === id)
    if (!it) return mark(null)
    const [w, d] = { tree: [2.7, 2.7], sail: [3.6, 3.6], solar: [5, 3.1], canopy: [8.8, 5.8], garden: [4.2, 4.2], paving: [5, 5], greenroof: [4.9, 3.9] }[it.type] ?? [4, 4]
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [it.x + x * w, it.z + z * d])
    const base = baseHeight(it, roofAt)
    mark(corners, base + modelHeight(it, params.year), { gap: 0.9, base, pin: false })
  }

  function carry(v) {
    const sig = v && params.tool ? JSON.stringify([params.tool, params.variant, params.year, params.weather]) : ''
    if (sig !== carriedSig) {
      carriedSig = sig
      clear(carried)
      if (sig) {
        const mesh = buildModels([{ id: 'carried', type: params.tool, variant: params.variant, x: 0, z: 0 }], params.year, params.weather, () => 0)
        mesh.castShadow = false
        Object.assign(mesh.material, { transparent: true, opacity: 0.82, forceSinglePass: true })
        carried.add(mesh)
      }
    }
    if (!sig) return
    // Stay out of the way of something already standing here.
    const reach = REACH[params.tool] ?? 6
    carried.visible = !params.items.some(i => Math.hypot(i.x - v.x, i.z - v.z) < Math.min(reach, REACH[i.type] ?? 6))
    const it = { type: params.tool, x: v.x, z: v.z, building: v.building }
    carried.position.set(v.x, v.building != null ? baseHeight({ ...it, type: 'solar' }, roofAt) : 0, v.z)
    tintCarried()
  }

  function tintCarried() {
    const mat = carried.children[0]?.material
    if (!mat) return
    mat.color.set(hoverValid ? '#ffffff' : '#ff8d7d')
    mat.emissive.set(hoverValid ? '#000000' : '#7a1408')
  }

  const corner = new T.Vector3()
  const facing = new T.Vector3()
  function groundAt(nx, ny) {
    corner.set(nx, ny, -1).unproject(camera)
    camera.getWorldDirection(facing)
    const t = -corner.y / facing.y
    return [corner.x + facing.x * t, corner.z + facing.z * t]
  }
  function view() {
    const l = W ? (left / W) * 2 - 1 : -1
    return {
      x: controls.target.x, z: controls.target.z, zoom: camera.zoom, bounds: campusBounds,
      theta: Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z),
      quad: [groundAt(l, 1), groundAt(1, 1), groundAt(1, -1), groundAt(l, -1)],
    }
  }

  function loadCampus(campusData) {
    if (!campusData || typeof campusData !== 'object') return
    camTween = flight = null
    orbitSpeed = 0
    buildCampusScene(campusData, true)
  }

  const watcher = new ResizeObserver(resize)
  watcher.observe(container)
  resize()

  buildCampusScene(initialData, true)

  controls.addEventListener('start', () => {
    camTween = flight = null
    orbitSpeed = 0
    onGrab?.()
  })
  controls.addEventListener('change', queue)

  const rc = new T.Raycaster()
  const floor = new T.Plane(new T.Vector3(0, 1, 0), 0)
  function pick(e) {
    if (!buildings) return null
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    rc.setFromCamera({ x: (x / W) * 2 - 1, y: 1 - (y / H) * 2 }, camera)
    const hit = rc.intersectObject(buildings, false)[0]
    const p = hit ? hit.point : rc.ray.intersectPlane(floor, new T.Vector3())
    if (!p) return null
    let itemId = null, dist = Infinity
    for (const item of params.items) {
      const hItem = item.type === 'solar' || item.type === 'greenroof'
        ? roofAt(item.building, item.x, item.z)
        : item.type === 'tree'
          ? 4 + params.year * 0.25
          : item.type === 'canopy'
            ? 2.8
            : 0
      const center = project(item.x, item.z, hItem)
      let d = Math.hypot(center.x - x, center.y - y)
      if (camera.zoom < 2.5) {
        const tip = project(item.x, item.z, baseHeight(item, roofAt) + modelHeight(item, params.year) + 1)
        if (Math.hypot(tip.x - x, tip.y - 23 - y) < 18) d = Math.min(d, 1)
      }
      if (d < Math.max(12, (H * camera.zoom) / 306 * 7) && d < dist) {
        dist = d
        itemId = item.id
      }
    }
    return { x: p.x, z: p.z, building: hit ? buildings.userData.ids[hit.faceIndex] : null, itemId }
  }

  let drag = null, hoverFrame = 0
  const ac = new AbortController()
  const listen = (target, ev, fn) => target.addEventListener(ev, fn, { signal: ac.signal })

  function leave() {
    cancelAnimationFrame(hoverFrame)
    carry(null)
    onHover?.(null)
    queue()
  }

  listen(canvas, 'pointerdown', e => {
    drag = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null
    leave()
  })
  listen(canvas, 'pointerup', e => {
    if (drag && Math.hypot(drag[0] - e.clientX, drag[1] - e.clientY) < 5) {
      const v = pick(e)
      if (v) onPick?.(v)
    }
    drag = null
  })
  listen(canvas, 'pointercancel', () => { drag = null; leave() })
  listen(canvas, 'pointerleave', leave)
  listen(canvas, 'pointermove', e => {
    if (e.buttons || e.pointerType === 'touch') return
    cancelAnimationFrame(hoverFrame)
    hoverFrame = requestAnimationFrame(() => {
      const v = pick(e)
      onHover?.(v)
      carry(v)
      queue()
    })
  })

  listen(document, 'visibilitychange', () => {
    lastTick = 0
    if (!document.hidden) queue()
  })
  if (motionQuery) {
    listen(motionQuery, 'change', e => {
      reducedMotion = e.matches
      queue()
    })
  }

  function destroy() {
    dead = true
    cancelAnimationFrame(frame)
    cancelAnimationFrame(hoverFrame)
    ac.abort()
    watcher.disconnect()
    controls.dispose()
    disposeCurrentCampus()
    clear(previewGroup)
    wave.dispose()
    pops.dispose()
    trail.dispose()
    markers.dispose()
    clear(carried)
    disposeObject(rain.lines)
    roofPlumeTex.dispose()
    sun.shadow.dispose()
    renderer.dispose()
    canvas.remove()
  }

  drawFrame()
  if (isContinuous()) queue()

  return {
    update,
    loadCampus,
    setSplit,
    setPreview,
    setHoverValidity,
    zoom,
    focus,
    reset,
    rotate,
    project,
    destroy,
    grow,
    pop,
    highlight,
    highlightItem,
    setRoute,
    frameRoute,
    stroll,
    photo,
    view,
    setRail,
    pose: readPose,
    fly,
    drive(next) { Object.assign(drive, next); if (next.x || next.y || next.turn) camTween = flight = null; queue() },
    orbit(speed) { orbitSpeed = speed; queue() },
    get landmarks() { return labels.map(({ i, name, x, z }) => ({ i, name, x, z })) },
    get trees() { return treeData },
  }
}
