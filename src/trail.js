import * as T from 'three'

const SUN = new T.Color('#ff4d14'), SHADE = new T.Color('#12a5b5')
const mix = new T.Color()

function ribbon(points, y, colorAt) {
  const position = [], color = [], across = [], half = 1
  const n = points.length
  const side = points.map((p, i) => {
    const q = points[Math.max(0, i - 1)]
    const x = p.dx + q.dx, z = p.dz + q.dz, l = Math.hypot(x, z) || 1
    return [-z / l * half, x / l * half]
  })
  for (let i = 1; i < n; i++) {
    const a = points[i - 1], b = points[i], s = side[i - 1], t = side[i]
    const v = [
      [a.x - s[0], y, a.z - s[1]], [a.x + s[0], y, a.z + s[1]], [b.x + t[0], y, b.z + t[1]],
      [a.x - s[0], y, a.z - s[1]], [b.x + t[0], y, b.z + t[1]], [b.x - t[0], y, b.z - t[1]],
    ]
    const c = colorAt(i)
    const w = [[-s[0], -s[1]], s, t, [-s[0], -s[1]], t, [-t[0], -t[1]]]
    v.forEach((p, k) => { position.push(...p); across.push(...w[k]); color.push(c.r, c.g, c.b) })
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  g.setAttribute('aSide', new T.Float32BufferAttribute(across, 2))
  const material = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  // Width follows the zoom, so the route stays readable from far away.
  const width = { value: 1 }
  material.onBeforeCompile = shader => {
    shader.uniforms.uWidth = width
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSide; uniform float uWidth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xz += aSide * (uWidth - 1.);')
  }
  const mesh = new T.Mesh(g, material)
  mesh.userData.width = width
  return mesh
}

function sign(text, fill) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 112
  const c = canvas.getContext('2d')
  c.fillStyle = fill
  c.beginPath(); c.roundRect(8, 4, 240, 74, 37); c.fill()
  c.beginPath(); c.moveTo(108, 74); c.lineTo(128, 108); c.lineTo(148, 74); c.fill()
  c.fillStyle = '#fff'
  c.font = '800 42px "Manrope Variable", sans-serif'
  c.textAlign = 'center'
  c.fillText(text, 128, 56)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const s = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false, depthWrite: false, transparent: true, fog: false }))
  s.center.set(0.5, 0)
  s.renderOrder = 21
  return s
}

function student() {
  const g = new T.Group()
  const part = (geometry, color, x, y, z) => {
    const m = new T.Mesh(geometry, new T.MeshLambertMaterial({ color, flatShading: true }))
    m.position.set(x, y, z)
    m.castShadow = true
    g.add(m)
    return m
  }
  const legs = [-0.2, 0.2].map(x => part(new T.BoxGeometry(0.26, 0.85, 0.3), '#2b3f63', x, 0.42, 0))
  part(new T.CylinderGeometry(0.34, 0.42, 0.95, 7), '#ffffff', 0, 1.3, 0)
  part(new T.IcosahedronGeometry(0.34, 1), '#d9a47c', 0, 2.1, 0)
  part(new T.SphereGeometry(0.36, 7, 4, 0, 6.3, 0, 1.5), '#3a2a20', 0, 2.16, -0.04)
  part(new T.BoxGeometry(0.62, 0.72, 0.36), '#c81e3a', 0, 1.36, -0.46)
  g.scale.setScalar(1.75)
  g.visible = false
  g.userData.legs = legs
  return g
}

// The chosen walk, painted by how much sun reaches it. "Before" and "after" are separate
// meshes so the comparison view can show each on its own side.
export function createTrail(scene) {
  const group = new T.Group()
  const walker = student()
  scene.add(group, walker)
  let before = null, after = null, edge = null, signs = [], started = 0, drawing = false, key = ''

  const free = m => { if (m) { group.remove(m); m.geometry.dispose(); m.material.dispose() } }
  const paint = left => i => mix.copy(SHADE).lerp(SUN, left[i])

  return {
    walker,
    get active() { return drawing },
    set(points, now, original) {
      if (!points?.length) {
        for (const m of [before, after, edge]) free(m)
        before = after = edge = null
        for (const s of signs) { group.remove(s); s.material.map.dispose(); s.material.dispose() }
        signs = []
        key = ''
        return
      }
      const end = points.at(-1)
      const nextKey = `${points.length},${points[0].x},${points[0].z},${end.x},${end.z}`
      const fresh = nextKey !== key
      for (const m of [before, after]) free(m)
      before = ribbon(points, 0.62, paint(original))
      after = ribbon(points, 0.62, paint(now))
      before.visible = false
      group.add(before, after)
      if (fresh) {
        key = nextKey
        free(edge)
        edge = ribbon(points, 0.5, () => mix.set('#ffffff'))
        group.add(edge)
        for (const s of signs) { group.remove(s); s.material.map.dispose(); s.material.dispose() }
        signs = [sign('Start', '#133d31'), sign('Class', '#133d31')]
        signs[0].position.set(points[0].x, 3, points[0].z)
        signs[1].position.set(end.x, 3, end.z)
        group.add(...signs)
        started = 0
        drawing = true
      }
    },
    side(original) {
      if (!before) return
      before.visible = original
      after.visible = !original
    },
    step(now, metersPerPixel, still) {
      for (const s of signs) s.scale.set(74 * metersPerPixel, 32 * metersPerPixel, 1)
      if (edge) {
        const w = Math.max(1.7, 3.4 * metersPerPixel)
        before.userData.width.value = after.userData.width.value = w
        edge.userData.width.value = w + Math.max(0.8, 1.7 * metersPerPixel)
      }
      if (!drawing || !edge) return
      started ||= now
      const t = still ? 1 : Math.min(1, (now - started) / 1400)
      const e = 1 - (1 - t) ** 3
      for (const m of [before, after, edge]) {
        const count = m.geometry.attributes.position.count
        m.geometry.setDrawRange(0, Math.ceil((count / 6) * e) * 6)
      }
      signs[1].visible = t === 1
      if (t === 1) drawing = false
    },
    place(p) {
      walker.visible = Boolean(p)
      if (!p) return
      walker.position.set(p.x, 0.62 + Math.abs(Math.sin(p.beat)) * 0.14, p.z)
      walker.rotation.y = Math.atan2(p.dx, p.dz)
      walker.userData.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(p.beat + i * Math.PI) * 0.6 })
    },
    dispose() {
      this.set(null)
      scene.remove(group, walker)
      walker.traverse(o => { o.geometry?.dispose(); o.material?.dispose() })
    },
  }
}
