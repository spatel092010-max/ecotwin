import * as T from 'three'

const MAX_POPS = 64

// Scales a vertex toward a ground point, in world space, for plain and instanced meshes.
const SCALE_ABOUT = `
  #ifdef USE_INSTANCING
    transformed = transformed * k + inverse(mat3(instanceMatrix)) * ((1. - k) * (pivot - instanceMatrix[3].xyz));
  #else
    transformed = pivot + (transformed - pivot) * k;
  #endif
`

function inject(material, uniforms, key, head, body) {
  if (!material.isMeshLambertMaterial && !material.isMeshDepthMaterial) return material
  const previous = material.onBeforeCompile
  const chained = Object.hasOwn(material, 'onBeforeCompile')
  material.onBeforeCompile = function (shader, renderer) {
    if (chained) previous.call(this, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${head}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${body}`)
  }
  material.customProgramCacheKey = () => key
  return material
}

const WAVE_HEAD = 'uniform float uWave;'
const WAVE_BODY = `
  #ifdef USE_INSTANCING
    vec3 pivot = vec3(instanceMatrix[3].x, 0., instanceMatrix[3].z);
  #else
    vec3 pivot = vec3(transformed.x, 0., transformed.z);
  #endif
  float p = clamp((uWave - length(pivot.xz)) / 210., 0., 1.);
  if (p < 1.) {
    float q = p - 1.;
    float k = max(.001, 1. + 2.4 * q * q * q + 1.4 * q * q);
    ${SCALE_ABOUT}
  }
`

// Each placed item falls, squashes on landing and springs back, matched by its own index.
const POP_HEAD = `attribute float aItem; uniform vec3 uPop[${MAX_POPS}]; uniform vec4 uPopState[${MAX_POPS}]; uniform int uPopCount;`
const POP_BODY = `
  for (int i = 0; i < ${MAX_POPS}; i++) {
    if (i >= uPopCount) break;
    if (abs(aItem - uPopState[i].w) < .5) {
      transformed = uPop[i] + (transformed - uPop[i]) * uPopState[i].xyx;
      transformed.y += uPopState[i].z;
      break;
    }
  }
`

function applyTo(meshes, uniforms, key, head, body) {
  for (const mesh of meshes) {
    if (!mesh?.isMesh || !mesh.material?.isMeshLambertMaterial) continue
    inject(mesh.material, uniforms, key, head, body)
    if (mesh.castShadow) {
      mesh.customDepthMaterial = inject(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), uniforms, key + '-depth', head, body)
    }
  }
}

export const growWithWave = (meshes, uniforms) => applyTo(meshes, uniforms, 'eco-wave', WAVE_HEAD, WAVE_BODY)
export const popWithItem = (meshes, uniforms) => applyTo(meshes, uniforms, 'eco-pop', POP_HEAD, POP_BODY)

const DONE = 1e6

export function createWave(scene) {
  const uniforms = { uWave: { value: DONE } }
  const ring = new T.Mesh(
    new T.RingGeometry(0.955, 1, 96),
    new T.MeshBasicMaterial({ color: '#1f9d74', transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.5
  ring.visible = false
  ring.renderOrder = 3
  scene.add(ring)
  let start = 0, reach = 0, running = false
  return {
    uniforms,
    get active() { return running },
    start(radius) { reach = radius; start = 0; running = true; uniforms.uWave.value = 0 },
    step(now) {
      if (!running) return
      start ||= now
      const t = Math.min(1, (now - start) / 2900)
      // Linger over the center, where the camera is, then race to the edge.
      const r = (reach + 220) * (0.36 * t + 0.64 * t ** 3)
      uniforms.uWave.value = r
      ring.visible = t < 1
      ring.scale.setScalar(Math.max(1, r))
      ring.material.opacity = 0.55 * (1 - t)
      if (t === 1) { running = false; uniforms.uWave.value = DONE }
    },
    dispose() { scene.remove(ring); ring.geometry.dispose(); ring.material.dispose() },
  }
}

const FALL = 0.42
const LIFE = FALL + 1.05
const PUFFS = 9
export const LANDING = FALL * 1000

export function createPops(scene) {
  const uniforms = {
    uPop: { value: Array.from({ length: MAX_POPS }, () => new T.Vector3()) },
    uPopState: { value: Array.from({ length: MAX_POPS }, () => new T.Vector4(1, 1, 0, -1)) },
    uPopCount: { value: 0 },
  }
  const dust = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshLambertMaterial({ color: '#fbf3df', flatShading: true }),
    MAX_POPS * PUFFS,
  )
  dust.frustumCulled = false
  dust.visible = false
  scene.add(dust)
  const o = new T.Object3D()
  let live = [], start = 0
  const finish = () => {
    live = []
    dust.visible = false
    uniforms.uPopCount.value = 0
  }
  return {
    uniforms,
    get active() { return live.length > 0 },
    // Returns when each item lands, in milliseconds from now.
    start(list) {
      start = 0
      const gap = Math.min(0.1, 1.8 / Math.min(list.length, MAX_POPS))
      live = list.slice(0, MAX_POPS).map((p, i) => ({ ...p, delay: i * gap }))
      live.forEach((p, i) => {
        uniforms.uPop.value[i].set(p.x, p.y, p.z)
        uniforms.uPopState.value[i].set(1, 1, 900, p.index)
      })
      uniforms.uPopCount.value = live.length
      dust.count = live.length * PUFFS
      dust.visible = true
      return list.map((_, i) => (i * gap + FALL) * 1000)
    },
    step(now) {
      if (!live.length) return
      start ||= now
      const t = (now - start) / 1000
      for (let i = 0; i < live.length; i++) {
        const p = live[i], state = uniforms.uPopState.value[i]
        const fall = (t - p.delay) / FALL
        const after = t - p.delay - FALL
        if (fall < 0) { state.x = state.y = 1; state.z = 900 }
        else if (after < 0) { state.x = 0.92; state.y = 1.12; state.z = 62 * (1 - fall * fall) }
        else {
          const squash = 0.42 * Math.exp(-6.2 * after) * Math.cos(15 * after)
          state.x = 1 + squash * 0.55
          state.y = 1 - squash
          state.z = 0
        }
        // Dust rolls outward along the ground and shrinks away. It never overlaps the model's walls.
        const q = Math.min(1, Math.max(0, after / 0.75))
        const out = p.r * (0.75 + 0.6 * (1 - (1 - q) ** 3))
        const size = after > 0 ? p.r * 0.17 * Math.sin(Math.PI * Math.min(1, 0.22 + q * 0.78)) : 0
        for (let n = 0; n < PUFFS; n++) {
          const ang = (n / PUFFS) * Math.PI * 2 + i
          o.position.set(p.x + Math.cos(ang) * out, p.y + size * 0.6 + q * 0.8, p.z + Math.sin(ang) * out)
          o.scale.setScalar(Math.max(0.0001, size * (n % 2 ? 1 : 0.7)))
          o.rotation.set(n, ang + q, 0)
          o.updateMatrix()
          dust.setMatrixAt(i * PUFFS + n, o.matrix)
        }
      }
      dust.instanceMatrix.needsUpdate = true
      if (t > live.at(-1).delay + LIFE) finish()
    },
    dispose() { finish(); scene.remove(dust); dust.geometry.dispose(); dust.material.dispose() },
  }
}

const AMBER = '#ffab1a', AMBER_SIDE = '#d97f00'

// Steps a footprint outward. Corners are capped so narrow notches cannot shoot out spikes.
function outset(points, by) {
  const n = points.length
  let area = 0
  for (let i = 0; i < n; i++) {
    const [ax, az] = points[i], [bx, bz] = points[(i + 1) % n]
    area += ax * bz - bx * az
  }
  const sign = area > 0 ? 1 : -1
  return points.map((p, i) => {
    const before = points[(i - 1 + n) % n], after = points[(i + 1) % n]
    const normal = (a, b) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1
      return [(dz / l) * sign, (-dx / l) * sign]
    }
    const [ax, az] = normal(before, p), [bx, bz] = normal(p, after)
    const k = by / Math.max(0.55, 1 + ax * bx + az * bz)
    return [p[0] + (ax + bx) * k, p[1] + (az + bz) * k]
  })
}

function tidy(points) {
  const kept = points.filter((p, i) => {
    const q = points[(i - 1 + points.length) % points.length]
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.6
  })
  return kept.length > 2 ? kept : points
}

// Marks a selection with a solid curb drawn on the ground, clear of the walls, and a pin above.
// Everything is opaque and stands off the model, so there is nothing for it to flicker against.
export function selectionMark(scene, points, top, { gap = 3, pin = true, base = 0, still = false } = {}) {
  const inner = outset(tidy(points), gap), outer = outset(tidy(points), gap + 1.3)
  const n = inner.length, position = [], color = []
  const face = new T.Color(AMBER), side = new T.Color(AMBER_SIDE)
  const y0 = base + 0.2, y1 = base + 0.85
  const quad = (a, b, c, d, col) => {
    for (const p of [a, b, c, a, c, d]) { position.push(...p); color.push(col.r, col.g, col.b) }
  }
  for (let i = 0; i <= n; i++) {
    const p = inner[i % n], q = inner[(i + 1) % n], r = outer[(i + 1) % n], t = outer[i % n]
    if (i === n) break
    const at = (v, y) => [v[0], y, v[1]]
    quad(at(p, y1), at(q, y1), at(r, y1), at(t, y1), face)
    quad(at(t, y0), at(t, y1), at(r, y1), at(r, y0), side)
    quad(at(p, y0), at(q, y0), at(q, y1), at(p, y1), side)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  const curb = new T.Mesh(geometry, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
  const group = new T.Group()
  group.add(curb)

  const marker = new T.Group()
  if (pin) {
    const head = new T.Mesh(new T.OctahedronGeometry(1, 0), new T.MeshLambertMaterial({ color: AMBER, emissive: AMBER_SIDE, emissiveIntensity: 0.45, flatShading: true }))
    head.scale.set(1, 1.45, 1)
    head.position.y = 1.45
    marker.add(head)
    const x = points.reduce((v, p) => v + p[0], 0) / points.length
    const z = points.reduce((v, p) => v + p[1], 0) / points.length
    marker.position.set(x, top, z)
    group.add(marker)
  }
  scene.add(group)

  let start = 0
  const count = geometry.attributes.position.count
  geometry.setDrawRange(0, still ? count : 0)
  return {
    get active() { return !still },
    step(now, metersPerPixel) {
      start ||= now
      const t = still ? 9 : (now - start) / 1000
      // The line runs once around the building.
      const e = 1 - (1 - Math.min(1, t / 0.75)) ** 3
      geometry.setDrawRange(0, Math.ceil((count / 18) * e) * 18)
      const arrive = Math.max(0, t - 0.2)
      const drop = still ? 0 : Math.exp(-5.5 * arrive) * Math.abs(Math.cos(9 * arrive))
      marker.visible = t > 0.2
      marker.scale.setScalar(13 * metersPerPixel)
      marker.position.y = top + 2 + (drop * 90 + (still ? 0 : 5 + Math.sin(t * 2.6) * 4)) * metersPerPixel
      marker.rotation.y = still ? 0 : t * 1.4
    },
    dispose() {
      scene.remove(group)
      group.traverse(o => { o.geometry?.dispose(); o.material?.dispose() })
    },
  }
}
