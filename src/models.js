import * as T from 'three'
import { Batch, random } from './architecture.js'

// Models are drawn in local space around the item's center, then moved into place.
// They favor height, big shapes and strong color: at the default zoom 10 m is about 27 px.

const ICO = new T.IcosahedronGeometry(1, 1).attributes.position.array
const mixed = new Map()
const a = new T.Color(), b = new T.Color()
function mix(from, to, t) {
  const key = `${from}${to}${t.toFixed(1)}`
  if (!mixed.has(key)) mixed.set(key, `#${a.set(from).lerp(b.set(to), +t.toFixed(1)).getHexString()}`)
  return mixed.get(key)
}

class Sculptor extends Batch {
  owner = -1
  owners = []
  ox = 0; oy = 0; oz = 0
  tri(p, q, r, col) {
    const { ox, oy, oz } = this
    super.tri([p[0] + ox, p[1] + oy, p[2] + oz], [q[0] + ox, q[1] + oy, q[2] + oz], [r[0] + ox, r[1] + oy, r[2] + oz], col)
    this.owners.push(this.owner, this.owner, this.owner)
  }
  // Tapered column between two heights.
  post(x, y, z, r0, r1, h, col, n = 7) {
    for (let i = 0; i < n; i++) {
      const s = (i / n) * Math.PI * 2, e = ((i + 1) / n) * Math.PI * 2
      const p = (ang, r, yy) => [x + Math.cos(ang) * r, yy, z + Math.sin(ang) * r]
      this.quad(p(s, r0, y), p(s, r1, y + h), p(e, r1, y + h), p(e, r0, y), col)
      this.tri([x, y + h, z], p(e, r1, y + h), p(s, r1, y + h), col)
    }
  }
  // Square beam between any two points.
  beam(p, q, w, col) {
    const d = new T.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize()
    const u = new T.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)).normalize().multiplyScalar(w / 2)
    const v = new T.Vector3().crossVectors(d, u).normalize().multiplyScalar(w / 2)
    const c = (o, s, t) => [o[0] + u.x * s + v.x * t, o[1] + u.y * s + v.y * t, o[2] + u.z * s + v.z * t]
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    ring.forEach(([s, t], i) => {
      const [s2, t2] = ring[(i + 1) % 4]
      this.quad(c(p, s, t), c(q, s, t), c(q, s2, t2), c(p, s2, t2), col)
    })
  }
  // Faceted foliage: lit from above, darker underneath, slightly irregular.
  puff(x, y, z, rx, ry, rz, low, high, rnd) {
    const turn = rnd() * 6.28, c = Math.cos(turn), s = Math.sin(turn)
    const bump = new Map()
    const at = i => {
      const px = ICO[i], py = ICO[i + 1], pz = ICO[i + 2]
      const key = `${px.toFixed(2)},${py.toFixed(2)},${pz.toFixed(2)}`
      if (!bump.has(key)) bump.set(key, 0.9 + rnd() * 0.2)
      const k = bump.get(key)
      return [x + (px * c - pz * s) * rx * k, y + py * ry * k, z + (px * s + pz * c) * rz * k]
    }
    for (let i = 0; i < ICO.length; i += 9) {
      const lift = (ICO[i + 1] + ICO[i + 4] + ICO[i + 7]) / 3
      this.tri(at(i), at(i + 3), at(i + 6), mix(low, high, Math.min(1, Math.max(0, lift * 0.55 + 0.45 + (rnd() - 0.5) * 0.16))))
    }
  }
  flower(x, y, z, r, petal, heart, h) {
    this.post(x, y, z, 0.05, 0.05, h, '#4c7f3a', 3)
    for (let i = 0; i < 6; i++) {
      const s = (i / 6) * 6.283, e = s + 0.75
      const p = (ang, k, up) => [x + Math.cos(ang) * r * k, y + h + up, z + Math.sin(ang) * r * k]
      this.tri([x, y + h, z], p(e, 1, 0.12), p(s, 1, 0.12), petal)
    }
    this.post(x, y + h, z, r * 0.34, r * 0.24, 0.16, heart, 6)
  }
  spike(x, y, z, h, w, low, high) {
    this.post(x, y, z, 0.06, 0.06, h * 0.45, '#4c7f3a', 3)
    this.post(x, y + h * 0.4, z, w, w * 0.8, h * 0.3, low, 5)
    this.post(x, y + h * 0.7, z, w * 0.8, 0.02, h * 0.36, high, 5)
  }
  // One glazed solar module: white frame, blue cells, and a pale reflection across the glass.
  panel(p00, p10, p11, p01, tone) {
    const at = (u, v, up = 0) => [0, 1, 2].map(i =>
      (p00[i] * (1 - u) + p10[i] * u) * (1 - v) + (p01[i] * (1 - u) + p11[i] * u) * v + (i === 1 ? up : 0))
    this.quad(at(0, 0), at(0, 1), at(1, 1), at(1, 0), '#f4f8fb')
    const cells = 3
    for (let i = 0; i < 2; i++) for (let j = 0; j < cells; j++) {
      const u0 = 0.05 + i * 0.46, u1 = u0 + 0.43, v0 = 0.05 + j * 0.305, v1 = v0 + 0.285
      this.quad(at(u0, v0, 0.05), at(u0, v1, 0.05), at(u1, v1, 0.05), at(u1, v0, 0.05), mix('#123f9c', '#2f7be0', tone + j * 0.2))
    }
    this.quad(at(0.3, 0.05, 0.08), at(0.14, 0.95, 0.08), at(0.22, 0.95, 0.08), at(0.38, 0.05, 0.08), '#6aa9f2')
  }
}

const FOLIAGE = {
  poplar: { summer: ['#3b7d3c', '#8ccf55'], heatwave: ['#5f8b35', '#b3cf55'], storm: ['#2f6a40', '#6aa858'], autumn: ['#c48a1f', '#ffd552'] },
  oak: { summer: ['#1f5f42', '#57ab62'], heatwave: ['#3d7039', '#84ad50'], storm: ['#1b4f38', '#478758'], autumn: ['#7c4421', '#d98a43'] },
  maple: { summer: ['#357f41', '#7cc65b'], heatwave: ['#4f883c', '#c79a48'], storm: ['#2a6540', '#58985a'], autumn: ['#a52a1f', '#ff7a3c'] },
}
const STONE = '#efe7d6', STONE_DARK = '#cbbfa6', WOOD = '#b9793f', WOOD_LIGHT = '#dba262', SOIL = '#6b472c'

function tree(m, item, year, weather, rnd) {
  const v = String(item.variant || '')
  const kind = v.includes('maple') ? 'maple' : v.includes('oak') ? 'oak' : 'poplar'
  const [low, high] = FOLIAGE[kind][weather] ?? FOLIAGE[kind].summer
  const r = 2 + year * { maple: 0.19, oak: 0.14, poplar: 0.15 }[kind]
  const h = r * { maple: 1.7, oak: 1.45, poplar: 2 }[kind] + 1.4

  // Stone ring, mulch and a circle of flowers mark it as a new planting.
  m.post(0, 0, 0, 2.7, 2.7, 0.55, STONE, 12)
  m.post(0, 0.55, 0, 2.3, 2.3, 0.06, SOIL, 12)
  for (let i = 0; i < 11; i++) {
    const t = (i / 11) * 6.283
    m.flower(Math.cos(t) * 1.95, 0.6, Math.sin(t) * 1.95, 0.42, ['#ffffff', '#ffc93d', '#ff7d6b'][i % 3], '#8a4b12', 0.35)
  }
  const bark = kind === 'oak' ? '#6a4a33' : '#87613f'
  const w = r * (kind === 'oak' ? 0.2 : 0.15)
  m.post(0, 0.5, 0, w * 1.5, w, h * 0.55, bark, 7)
  for (const t of [0.4, 2.6, 4.6]) {
    m.beam([0, h * 0.42, 0], [Math.cos(t) * r * 0.62, h * 0.78, Math.sin(t) * r * 0.62], w * 0.75, bark)
  }
  const crown = {
    poplar: [[0, 0.78, 0, 0.86, 0.8, 0.86], [0.34, 1.02, 0.2, 0.68, 0.76, 0.68], [-0.3, 1.1, -0.18, 0.66, 0.76, 0.66], [0, 1.4, 0, 0.62, 0.8, 0.62], [0.05, 1.68, 0, 0.34, 0.56, 0.34]],
    oak: [[0, 0.95, 0, 1.06, 0.74, 1.04], [0.82, 0.88, 0.2, 0.74, 0.58, 0.72], [-0.8, 0.92, -0.16, 0.76, 0.6, 0.74], [0.16, 0.86, -0.8, 0.74, 0.56, 0.72], [-0.2, 0.88, 0.8, 0.74, 0.56, 0.72], [0.1, 1.3, 0.05, 0.76, 0.56, 0.74]],
    maple: [[0, 0.95, 0, 1, 0.86, 0.98], [0.56, 0.9, 0.36, 0.68, 0.62, 0.68], [-0.56, 0.96, -0.3, 0.68, 0.62, 0.68], [0.1, 0.9, -0.62, 0.62, 0.56, 0.62], [0, 1.36, 0, 0.68, 0.6, 0.66]],
  }[kind]
  for (const [cx, cy, cz, sx, sy, sz] of crown) m.puff(cx * r, cy * h, cz * r, sx * r, sy * r, sz * r, low, high, rnd)
}

function solar(m) {
  // Level steel deck, then two steep banks that read as a sawtooth from any side.
  m.box(0, 0.35, 0, 10, 0.3, 6.2, '#dfe5e8')
  for (const x of [-4.5, 0, 4.5]) for (const z of [-2.7, 2.7]) m.box(x, -0.9, z, 0.3, 2.4, 0.3, '#78868f')
  for (const back of [-2.9, 0.15]) {
    const front = back + 2.55, hi = 2.75, lo = 0.75
    for (let i = 0; i < 4; i++) {
      const x0 = -4.8 + i * 2.42, x1 = x0 + 2.28
      m.panel([x0, hi, back], [x1, hi, back], [x1, lo, front], [x0, lo, front], i % 2 ? 0.35 : 0.15)
    }
    for (const x of [-4.4, -1.4, 1.4, 4.4]) {
      m.beam([x, 0.5, back + 0.12], [x, hi - 0.08, back + 0.12], 0.2, '#9aa7ae')
      m.beam([x, 0.5, front - 0.4], [x, hi - 0.2, back + 0.2], 0.16, '#b9c4ca')
    }
  }
  m.box(4.5, 1.05, 2.85, 0.9, 1.3, 0.5, '#ffb81f')
}

function sail(m) {
  const corners = [[-3.4, 4.5, -3.4], [3.4, 3.1, -3.4], [3.4, 4.5, 3.4], [-3.4, 3.1, 3.4]]
  for (const [x, y, z] of corners) {
    m.post(x, 0, z, 0.42, 0.42, 0.35, STONE, 8)
    m.beam([x * 1.06, 0.2, z * 1.06], [x, y + 0.2, z], 0.26, '#ffffff')
  }
  // Saddle-shaped cloth: high on one diagonal and low on the other.
  const n = 6
  const at = (u, v) => {
    const pull = 0.5 * Math.sin(Math.PI * u) + 0.5 * Math.sin(Math.PI * v)
    const x = (-3.4 + 6.8 * u) * (1 - 0.13 * Math.sin(Math.PI * v)), z = (-3.4 + 6.8 * v) * (1 - 0.13 * Math.sin(Math.PI * u))
    const y = corners[0][1] * (1 - u) * (1 - v) + corners[1][1] * u * (1 - v) + corners[2][1] * u * v + corners[3][1] * (1 - u) * v
    return [x, y - pull * 0.25, z]
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const u = i / n, v = j / n, d = 1 / n
    m.quad(at(u, v), at(u, v + d), at(u + d, v + d), at(u + d, v), Math.floor((i + j) / 2) % 2 ? '#fff1d6' : '#ff7a52')
  }
}

function car(m, x, z, body) {
  for (const wx of [-0.86, 0.86]) for (const wz of [-1.35, 1.35]) m.box(x + wx, 0.42, z + wz, 0.3, 0.78, 0.78, '#23292d')
  m.box(x, 0.85, z, 1.9, 0.75, 4.3, body)
  m.box(x, 1.5, z + 0.15, 1.6, 0.62, 2.2, '#294452')
  m.box(x, 1.85, z + 0.15, 1.5, 0.12, 1.9, body)
}

function canopy(m) {
  // White gull-wing carport over charging cars.
  m.box(0, 0.12, 0, 17.4, 0.2, 11.4, '#56616a')
  for (const x of [-6.4, -3.2, 0, 3.2, 6.4]) m.box(x, 0.25, 0, 0.16, 0.06, 10.6, '#ffffff')
  const wing = (x, side) => 5 + Math.abs(x) * 0.02 + side
  for (const x of [-6.4, 0, 6.4]) {
    m.box(x, 0.45, 0, 1, 0.7, 1, STONE)
    m.beam([x, 0.4, 0], [x, 4.2, 0], 0.55, '#ffffff')
    for (const s of [-1, 1]) m.beam([x, 3.3, 0], [x, 6.1, s * 4.6], 0.38, '#ffffff')
  }
  for (const s of [-1, 1]) {
    const inner = 0.25 * s, outer = 5.8 * s
    const y0 = wing(0, -0.15), y1 = 6.7
    for (let i = 0; i < 6; i++) {
      const x0 = -8.7 + i * 2.92, x1 = x0 + 2.78
      if (s < 0) m.panel([x0, y1, outer], [x1, y1, outer], [x1, y0, inner], [x0, y0, inner], i % 2 ? 0.4 : 0.15)
      else m.panel([x0, y0, inner], [x1, y0, inner], [x1, y1, outer], [x0, y1, outer], i % 2 ? 0.4 : 0.15)
    }
    m.beam([-8.8, y1 - 0.1, outer], [8.8, y1 - 0.1, outer], 0.32, '#ffffff')
  }
  m.beam([-8.8, 4.75, 0], [8.8, 4.75, 0], 0.5, '#ffffff')
  car(m, -4.8, 2.9, '#ff7043')
  car(m, 1.6, 2.9, '#19b5a5')
  car(m, 4.8, -2.9, '#f4c534')
  for (const [x, z] of [[-3.2, 0.9], [3.2, 0.9], [3.2, -0.9]]) {
    m.box(x, 1, z, 0.5, 1.7, 0.4, '#2fbf71')
    m.box(x, 1.55, z, 0.54, 0.4, 0.44, '#d9ffe6')
  }
}

function meadow(m, rnd, autumn) {
  // Four timber beds around a crossing path, with a flower arch over the middle.
  m.box(0, 0.1, 0, 8.4, 0.2, 8.4, '#ead9b6')
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * 2.35, cz = sz * 2.35
    m.box(cx, 0.45, cz, 3.5, 0.75, 3.5, WOOD)
    m.box(cx, 0.8, cz, 3.1, 0.12, 3.1, SOIL)
    m.puff(cx, 0.95, cz, 1.5, 0.45, 1.5, autumn ? '#8c7a35' : '#3f8339', autumn ? '#c9a94a' : '#83c44f', rnd)
    for (let i = 0; i < 9; i++) {
      const x = cx + (rnd() - 0.5) * 2.7, z = cz + (rnd() - 0.5) * 2.7
      if (sx === sz) m.spike(x, 0.9, z, 1.7 + rnd() * 1.1, 0.24, '#8f35a8', '#e07bea')
      else m.flower(x, 0.9, z, 0.5, i % 2 ? '#ffc21f' : '#ff6f61', '#6b3410', 0.7 + rnd() * 0.7)
    }
  }
  for (const z of [-0.55, 0.55]) {
    m.beam([-1.05, 0, z], [-1.05, 2.9, z], 0.2, WOOD_LIGHT)
    m.beam([1.05, 0, z], [1.05, 2.9, z], 0.2, WOOD_LIGHT)
    m.beam([-1.05, 2.9, z], [0, 3.7, z], 0.2, WOOD_LIGHT)
    m.beam([1.05, 2.9, z], [0, 3.7, z], 0.2, WOOD_LIGHT)
  }
  for (const [x, y, c] of [[-1.05, 2.5, 0], [-0.7, 3.25, 1], [0, 3.8, 0], [0.7, 3.25, 1], [1.05, 2.5, 0]]) {
    m.puff(x, y, 0, 0.55, 0.45, 0.85, c ? '#e0559a' : '#3f8f45', c ? '#ffa9cf' : '#8fd05c', rnd)
  }
}

function swale(m, rnd, autumn) {
  // A pond with cattails and an arched footbridge.
  const n = 14
  const edge = (k, y) => Array.from({ length: n }, (_, i) => {
    const t = (i / n) * 6.283, w = 1 + 0.1 * Math.sin(t * 3 + 1)
    return [Math.cos(t) * 4.1 * k * w, y, Math.sin(t) * 3.9 * k * w]
  })
  const bank = edge(1, 0.05), lip = edge(0.9, 0.5), shore = edge(0.72, 0.3), deep = edge(0.42, 0.33)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    m.quad(bank[i], lip[i], lip[j], bank[j], autumn ? '#a08c46' : '#5f9d45')
    m.quad(lip[i], shore[i], shore[j], lip[j], '#cdb98e')
    m.quad(shore[i], deep[i], deep[j], shore[j], '#4fc3d9')
    m.tri([0, 0.33, 0], deep[j], deep[i], '#2491bd')
    const [x, , z] = edge(0.8, 0)[i]
    if (i % 2) m.puff(x, 0.5, z, 0.42, 0.32, 0.42, '#8d958f', '#dfe3dc', rnd)
    else for (let k = 0; k < 4; k++) {
      const rx = x * 1.05 + (rnd() - 0.5) * 0.9, rz = z * 1.05 + (rnd() - 0.5) * 0.9, h = 1.7 + rnd() * 1.2
      m.beam([rx, 0.3, rz], [rx + (rnd() - 0.5) * 0.5, h, rz + (rnd() - 0.5) * 0.5], 0.13, autumn ? '#b59a45' : '#3f9a62')
      m.post(rx, h * 0.8, rz, 0.15, 0.15, 0.62, '#7a4521', 5)
    }
  }
  for (const [x, z] of [[-1, 1.5], [1.3, -1.5], [1.5, 1.3]]) {
    m.post(x, 0.34, z, 0.55, 0.55, 0.06, '#4fae58', 8)
    m.flower(x, 0.38, z, 0.36, '#ffb3d6', '#ffd84a', 0.12)
  }
  const arch = t => 0.6 + Math.sin(t * Math.PI) * 1.15
  for (let i = 0; i < 9; i++) m.box(-3.75 + i * 0.94, arch(i / 8), 0, 0.82, 0.16, 1.5, i % 2 ? WOOD : WOOD_LIGHT)
  for (const z of [-0.75, 0.75]) for (let i = 0; i < 4; i++) {
    const x0 = -3.75 + i * 1.88, y0 = arch(i / 4), y1 = arch((i + 1) / 4)
    m.beam([x0, y0, z], [x0, y0 + 0.95, z], 0.14, '#ffffff')
    m.beam([x0, y0 + 0.95, z], [x0 + 1.88, y1 + 0.95, z], 0.14, '#ffffff')
  }
}

function paving(m, item, rnd, low, high) {
  // A small plaza. The surface pattern shows the material; the furniture gives it height.
  const v = String(item.variant || '')
  const turf = v.includes('turf'), recycled = v.includes('recycled')
  m.box(0, 0.14, 0, 9.9, 0.28, 9.9, recycled ? '#7f8b92' : STONE_DARK)
  const tones = turf ? ['#74bf4b', '#f3efe4'] : recycled ? ['#a9b6bd', '#5d7f95', '#cfd8dc'] : ['#fff3d9', '#e9b987', '#f5d9ae']
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    const ring = Math.max(Math.abs(i - 3), Math.abs(j - 3))
    const tone = turf ? tones[(i + j) % 2] : recycled ? tones[(i * 2 + j) % 3] : tones[ring % 3]
    m.box((i - 3) * 1.34, 0.32, (j - 3) * 1.34, 1.24, turf && (i + j) % 2 === 0 ? 0.24 : 0.14, 1.24, tone)
  }
  // Inlaid raindrop: this surface drinks water.
  m.post(0, 0.36, 0.25, 1.25, 1.25, 0.12, '#1f94c4', 14)
  m.tri([-1.08, 0.49, -0.35], [1.08, 0.49, -0.35], [0, 0.49, -1.9], '#1f94c4')
  m.post(0, 0.48, 0.25, 0.62, 0.62, 0.05, '#86dcf5', 12)
  for (const [x, z] of [[-3.9, -3.9], [3.9, 3.9]]) {
    m.post(x, 0.3, z, 0.7, 0.95, 1, STONE, 8)
    m.puff(x, 1.9, z, 1.05, 0.95, 1.05, low, high, rnd)
  }
  m.beam([3.9, 0.3, -3.9], [3.9, 5, -3.9], 0.2, '#29413a')
  m.beam([3.9, 5, -3.9], [2.7, 5, -3.9], 0.18, '#29413a')
  m.post(2.75, 4.35, -3.9, 0.42, 0.24, 0.6, '#ffe28a', 6)
  m.box(-3.7, 0.85, 2.4, 0.9, 0.18, 3, WOOD_LIGHT)
  m.box(-4.1, 1.35, 2.4, 0.16, 0.8, 3, WOOD_LIGHT)
  for (const z of [1.2, 3.6]) m.box(-3.8, 0.55, z, 0.7, 0.5, 0.2, '#29413a')
}

function greenroof(m, rnd, autumn, low, high) {
  // A roof garden people could sit in: mounded planting, small trees and a pergola.
  m.box(0, -0.4, 0, 9.8, 1.9, 7.8, STONE)
  m.box(0, 0.6, 0, 9.2, 0.12, 7.2, autumn ? '#a99a4c' : '#79b54c')
  const mounds = autumn
    ? [['#a5522b', '#ea9350'], ['#8a7a33', '#d2b84f'], ['#8c3b45', '#d9757c']]
    : [['#4a9040', '#9bd75e'], ['#c04f86', '#ff9cc6'], ['#d99a1d', '#ffe066'], ['#2f7f5a', '#66c78c']]
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
    const x = -3.7 + i * 1.85, z = -2.8 + j * 1.85
    if (x > 0.6 && z > -0.2) continue
    const [lo, hi] = mounds[(i * 3 + j) % mounds.length]
    m.puff(x, 0.75, z, 0.98, 0.5 + rnd() * 0.4, 0.98, lo, hi, rnd)
  }
  for (const [x, z, s] of [[-3.5, -2.4, 1.15], [-3.4, 2.2, 0.95], [1.1, -2.6, 0.9]]) {
    m.post(x, 0.6, z, 0.17, 0.12, 1.5 * s, '#7a5637', 5)
    m.puff(x, 2.5 * s + 0.5, z, 1.15 * s, 1.2 * s, 1.15 * s, low, high, rnd)
  }
  m.box(2.9, 0.72, 1.7, 3.4, 0.16, 3.4, WOOD_LIGHT)
  for (const x of [1.4, 4.4]) for (const z of [0.2, 3.2]) m.beam([x, 0.7, z], [x, 3.2, z], 0.22, '#ffffff')
  for (const z of [0.2, 3.2]) m.beam([1.1, 3.2, z], [4.7, 3.2, z], 0.24, '#ffffff')
  for (let i = 0; i < 5; i++) m.beam([1.4 + i * 0.75, 3.42, -0.2], [1.4 + i * 0.75, 3.42, 3.6], 0.18, WOOD)
  m.box(2.2, 1.05, 1.7, 0.8, 0.5, 1.7, '#ff7a59')
  m.box(3.7, 1.05, 1.7, 0.8, 0.5, 1.7, '#ff7a59')
}

function hash(text) {
  let h = 2166136261
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}

const HALF = { solar: [4.6, 2.8], greenroof: [4.6, 3.6] }
export function baseHeight(item, roofAt) {
  const half = HALF[item.type]
  if (!half || item.building == null) return 0
  // Rest on the highest corner so sloped roofs never poke through the deck.
  let top = roofAt(item.building, item.x, item.z)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const y = roofAt(item.building, item.x + sx * half[0], item.z + sz * half[1])
    if (Number.isFinite(y)) top = Math.max(top, Math.min(y, top + 4))
  }
  return top
}

export function modelHeight(item, year) {
  if (item.type === 'tree') {
    const v = String(item.variant || '')
    return v.includes('oak') ? 5.6 + year * 0.33 : v.includes('maple') ? 6.6 + year * 0.45 : 9.4 + year * 0.6
  }
  return { sail: 4.8, solar: 3.2, canopy: 7.2, garden: 4.4, paving: 5.4, greenroof: 4 }[item.type] ?? 4
}

export function buildModels(items, year, weather, roofAt) {
  const m = new Sculptor()
  const autumn = weather === 'autumn'
  const [low, high] = FOLIAGE.maple[weather] ?? FOLIAGE.maple.summer
  items.forEach((item, i) => {
    if (!Number.isFinite(item?.x) || !Number.isFinite(item?.z)) return
    const rnd = random(hash(item.id ?? `${item.type}${item.x}${item.z}`))
    m.owner = i
    m.ox = item.x; m.oy = baseHeight(item, roofAt); m.oz = item.z
    if (item.type === 'tree') tree(m, item, year, weather, rnd)
    else if (item.type === 'sail') sail(m)
    else if (item.type === 'solar') solar(m)
    else if (item.type === 'canopy') canopy(m)
    else if (item.type === 'greenroof') greenroof(m, rnd, autumn, low, high)
    else if (item.type === 'paving') paving(m, item, rnd, low, high)
    else if (item.type === 'garden') {
      if (/sedge|swale/.test(item.variant || '')) swale(m, rnd, autumn)
      else meadow(m, rnd, autumn)
    }
  })
  const owners = new Float32Array(m.owners)
  const mesh = m.mesh(true)
  mesh.geometry.setAttribute('aItem', new T.BufferAttribute(owners, 1))
  return mesh
}

// ---- Icon markers: keep every placement findable when the campus is small on screen ----
const RIM = { sail: '#e2502c', tree: '#2e8b47', solar: '#2468cf', canopy: '#e2631f', garden: '#a63bb8', paving: '#b8742a', greenroof: '#17907b' }
const textures = new Map()

function markerTexture(type, ready) {
  if (textures.has(type)) return textures.get(type)
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 152
  const c = canvas.getContext('2d')
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  const paint = image => {
    c.clearRect(0, 0, 128, 152)
    c.fillStyle = RIM[type] ?? '#133d31'
    c.beginPath(); c.moveTo(42, 108); c.lineTo(64, 148); c.lineTo(86, 108); c.fill()
    c.beginPath(); c.arc(64, 62, 58, 0, 7); c.fill()
    c.fillStyle = '#fff'
    c.beginPath(); c.arc(64, 62, 48, 0, 7); c.fill()
    if (image) c.drawImage(image, 28, 26, 72, 72)
    texture.needsUpdate = true
  }
  paint()
  const image = new Image()
  image.onload = () => { paint(image); ready() }
  image.src = `${import.meta.env.BASE_URL}${type}.svg`
  textures.set(type, texture)
  return texture
}

export function createMarkers(ready) {
  const group = new T.Group()
  const born = new Map()
  let pins = []
  return {
    group,
    get active() { return born.size > 0 },
    set(items, year, roofAt) {
      for (const p of pins) p.sprite.material.dispose()
      group.clear()
      // A long planted row reads better without a badge on every tree.
      const crowded = items.filter(i => i.type === 'tree').length > 10
      pins = items.filter(i => !(crowded && i.type === 'tree')).map(item => {
        const sprite = new T.Sprite(new T.SpriteMaterial({ map: markerTexture(item.type, ready), transparent: true, depthTest: false, depthWrite: false, fog: false }))
        sprite.center.set(0.5, 0)
        sprite.renderOrder = 20
        sprite.position.set(item.x, baseHeight(item, roofAt) + modelHeight(item, year) + 1, item.z)
        group.add(sprite)
        return { id: item.id, sprite }
      })
    },
    announce(id, at) { born.set(id, at) },
    step(now, metersPerPixel, zoom) {
      // Full size on the overview, gone once the model itself fills the view.
      const fade = 1 - T.MathUtils.smoothstep(zoom, 2, 3)
      for (const { id, sprite } of pins) {
        let k = 1
        if (born.has(id)) {
          const t = (now - born.get(id)) / 1000
          k = t <= 0 ? 0 : 1 - Math.exp(-7 * t) * Math.cos(11 * t)
          if (t > 0.9) born.delete(id)
        }
        const size = Math.max(0.001, 34 * metersPerPixel * k)
        sprite.scale.set(size, size * 1.1875, 1)
        sprite.material.opacity = fade
        sprite.visible = fade > 0.01 && k > 0
      }
      for (const id of born.keys()) if (!pins.some(p => p.id === id)) born.delete(id)
    },
    dispose() { for (const p of pins) p.sprite.material.dispose(); group.clear() },
  }
}
