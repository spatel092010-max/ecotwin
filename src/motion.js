const query = matchMedia('(prefers-reduced-motion: reduce)')
export const calm = () => query.matches

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'

// ---- Sliding selection: one shape travels between options in a group ----
const watched = new WeakSet()
const resized = new ResizeObserver(entries => entries.forEach(e => glide(e.target, true)))

export function glide(box, instant = false) {
  const glider = box.querySelector(':scope > .glider')
  const active = box.querySelector(':scope > .on')
  if (!glider) return
  if (!watched.has(box)) { watched.add(box); resized.observe(box) }
  if (!active || !active.offsetWidth) { glider.style.opacity = '0'; return }
  const first = glider.style.opacity !== '1'
  glider.classList.toggle('still', first || instant)
  glider.style.width = `${active.offsetWidth}px`
  glider.style.height = `${active.offsetHeight}px`
  glider.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`
  glider.style.opacity = '1'
}

// ---- Rolling figures ----
export function roll(el, value) {
  const text = String(value)
  if (el.dataset.value === text) return
  const old = el.dataset.value ?? ''
  el.dataset.value = text
  const shape = text.replace(/\d/g, '0')
  if (el.dataset.shape !== shape) {
    el.dataset.shape = shape
    const oldDigits = old.replace(/\D/g, '')
    let seen = 0
    const total = text.replace(/\D/g, '').length
    const chars = [...text].map(ch => {
      if (!/\d/.test(ch)) return `<span>${ch === ' ' ? '&nbsp;' : ch}</span>`
      const from = oldDigits[oldDigits.length - total + seen++] ?? 0
      return `<span class="digit"><i style="--n:${from}">0<br>1<br>2<br>3<br>4<br>5<br>6<br>7<br>8<br>9</i></span>`
    }).join('')
    el.innerHTML = `<span class="sr"></span><span class="roll" aria-hidden="true">${chars}</span>`
    el.offsetWidth
  }
  el.querySelector('.sr').textContent = text
  const digits = text.replace(/\D/g, '')
  el.querySelectorAll('.digit > i').forEach((d, i) => d.style.setProperty('--n', digits[i]))
}

// ---- Map change spreads outward from the control that caused it ----
let revealing = null
export function reveal(host, origin, change) {
  const source = host.querySelector('canvas')
  if (calm() || !source?.width) return change()
  revealing?.remove()
  const copy = document.createElement('canvas')
  const scale = Math.min(1, 1400 / source.width)
  copy.width = source.width * scale
  copy.height = source.height * scale
  copy.className = 'reveal'
  copy.getContext('2d').drawImage(source, 0, 0, copy.width, copy.height)
  const box = host.getBoundingClientRect()
  const x = origin ? origin.left + origin.width / 2 - box.left : box.width / 2
  const y = origin ? origin.top + origin.height / 2 - box.top : box.height / 2
  copy.style.setProperty('--x', `${x}px`)
  copy.style.setProperty('--y', `${y}px`)
  host.after(copy)
  revealing = copy
  change()
  const reach = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) + 160
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const run = copy.animate([{ '--r': '0px' }, { '--r': `${reach}px` }], { duration: 950, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'forwards' })
    run.onfinish = run.oncancel = () => copy.remove()
  }))
}

// ---- Leaves and seeds, drawn on one shared canvas that sleeps when idle ----
let sheet, ctx, bits = [], running = 0, before = 0

function wake() {
  if (!sheet) {
    sheet = document.createElement('canvas')
    sheet.className = 'fx'
    sheet.setAttribute('aria-hidden', 'true')
    document.body.append(sheet)
    ctx = sheet.getContext('2d')
  }
  const d = Math.min(devicePixelRatio || 1, 2)
  if (sheet.width !== innerWidth * d || sheet.height !== innerHeight * d) {
    sheet.width = innerWidth * d
    sheet.height = innerHeight * d
  }
  ctx.setTransform(d, 0, 0, d, 0, 0)
  if (!running) { before = 0; running = requestAnimationFrame(draw) }
}

function leaf(x, y, size, angle, color, alpha) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(-size, 0)
  ctx.quadraticCurveTo(0, -size * 0.85, size, 0)
  ctx.quadraticCurveTo(0, size * 0.85, -size, 0)
  ctx.fill()
  ctx.restore()
}

function draw(now) {
  const dt = before ? Math.min(0.05, (now - before) / 1000) : 0
  before = now
  ctx.clearRect(0, 0, innerWidth, innerHeight)
  for (const b of bits) {
    b.age += dt
    if (b.age < 0) continue
    if (b.to) {
      const t = Math.min(1, b.age / b.life)
      const e = t * t * (3 - 2 * t)
      const u = 1 - e
      const x = u * u * b.x + 2 * u * e * b.cx + e * e * b.to.x
      const y = u * u * b.y + 2 * u * e * b.cy + e * e * b.to.y
      const angle = Math.atan2(y - (b.py ?? b.y), x - (b.px ?? b.x))
      b.px = x; b.py = y
      leaf(x, y, b.size * (1 - 0.45 * e), angle, b.color, Math.min(1, t * 6))
      if (t === 1) { b.dead = true; b.land?.() }
    } else {
      b.vy += 620 * dt
      b.vx *= 1 - 1.5 * dt
      b.vy *= 1 - 2.1 * dt
      b.x += (b.vx + Math.sin(b.age * 4 + b.phase) * 46) * dt
      b.y += b.vy * dt
      b.spin += b.turn * dt
      leaf(b.x, b.y, b.size, b.spin, b.color, Math.min(1, (b.life - b.age) * 1.8))
      if (b.age > b.life) b.dead = true
    }
  }
  bits = bits.filter(b => !b.dead)
  running = bits.length ? requestAnimationFrame(draw) : 0
  if (!running) ctx.clearRect(0, 0, innerWidth, innerHeight)
}

function pulse(el) {
  el.animate([{ scale: 1 }, { scale: 1.09, offset: 0.3 }, { scale: 1 }], { duration: 480, easing: EASE })
}

// Each placed item sends seeds from its spot on the campus to every figure it changed.
export function sendSeeds(sources, targets) {
  if (calm() || document.hidden || !sources.length) return
  const spots = targets
    .map(t => ({ ...t, box: t.el.getBoundingClientRect() }))
    .filter(t => t.box.width && t.box.bottom > 0 && t.box.top < innerHeight)
  if (!spots.length) return
  const per = Math.max(1, Math.round(5 / Math.sqrt(sources.length)))
  for (const t of spots) {
    let first = true
    sources.slice(0, 14).forEach((s, n) => {
      for (let i = 0; i < per; i++) {
        const to = { x: t.box.left + Math.min(t.box.width / 2, 60), y: t.box.top + t.box.height / 2 }
        bits.push({
          x: s.x, y: s.y, to,
          cx: (s.x + to.x) / 2 + (Math.random() - 0.5) * 180,
          cy: Math.min(s.y, to.y) - 60 - Math.random() * 150,
          size: 4 + Math.random() * 4, color: t.color,
          age: -(0.42 + n * 0.05 + i * 0.045), life: 0.62 + Math.random() * 0.22,
          land: first ? () => pulse(t.el) : null,
        })
        first = false
      }
    })
  }
  wake()
}

export function leafBurst(el) {
  if (calm()) return
  const box = el.getBoundingClientRect()
  const colors = ['#2e8b67', '#88bf57', '#c8d96f', '#e0a63a', '#1f5745']
  const launch = (x, y, count, aim) => {
    for (let i = 0; i < count; i++) {
      const a = aim + (Math.random() - 0.5) * 1.5
      const v = 420 + Math.random() * 980
      bits.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: 6 + Math.random() * 9,
        spin: Math.random() * 6, turn: (Math.random() - 0.5) * 9, phase: Math.random() * 6,
        color: colors[i % colors.length], age: -Math.random() * 0.12, life: 2.2 + Math.random() * 1.2,
      })
    }
  }
  if (box.width) launch(box.left + box.width / 2, box.top + box.height / 2, 34, -0.5)
  launch(innerWidth * 0.62, innerHeight + 10, 80, -Math.PI / 2)
  wake()
}

export function tween(from, to, duration, step, done) {
  if (calm()) { step(to); done?.(); return () => {} }
  let start = 0, id = 0
  const run = now => {
    start ||= now
    const t = Math.min(1, (now - start) / duration)
    step(from + (to - from) * (1 - (1 - t) ** 4))
    if (t < 1) id = requestAnimationFrame(run)
    else done?.()
  }
  id = requestAnimationFrame(run)
  return () => cancelAnimationFrame(id)
}

// Swaps two panels, moving in the direction of the tab that was chosen.
export function slideIn(el, direction) {
  if (calm()) return
  el.animate(
    [{ opacity: 0, transform: `translateX(${direction * 36}px)` }, { opacity: 1, transform: 'none' }],
    { duration: 320, easing: EASE },
  )
}
