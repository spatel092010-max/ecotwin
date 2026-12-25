import { calm } from './motion.js'

const $ = s => document.querySelector(s)

// ---- Minimap ----
export function createMinimap(canvas, { onFly }) {
  const size = 156
  const d = Math.min(devicePixelRatio || 1, 2)
  canvas.width = canvas.height = size * d
  const ctx = canvas.getContext('2d')
  const base = document.createElement('canvas')
  base.width = base.height = size * d
  let bounds = 1580, last = '', items = [], latest = null
  const at = v => ((v + bounds) / (bounds * 2)) * size

  function setCampus(data) {
    bounds = Math.max(400, Number(data.bounds) || 1580)
    const c = base.getContext('2d')
    c.setTransform(d, 0, 0, d, 0, 0)
    c.fillStyle = '#dfe9cf'
    c.fillRect(0, 0, size, size)
    c.strokeStyle = '#ffffff'
    c.lineWidth = 0.8
    c.beginPath()
    for (const r of data.roads ?? []) r.points?.forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo'](at(x), at(z)))
    c.stroke()
    c.fillStyle = '#4f6f5e'
    c.beginPath()
    for (const b of data.buildings ?? []) {
      b.points?.forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo'](at(x), at(z)))
      c.closePath()
    }
    c.fill()
    last = ''
    if (latest) draw(latest)
  }

  function draw(v) {
    latest = v
    const key = v.quad.flat().map(n => Math.round(n)).join() + items.length
    if (key === last) return
    last = key
    ctx.setTransform(d, 0, 0, d, 0, 0)
    ctx.drawImage(base, 0, 0, size, size)
    ctx.fillStyle = '#c8780f'
    for (const it of items) {
      ctx.beginPath()
      ctx.arc(at(it.x), at(it.z), 1.9, 0, 7)
      ctx.fill()
    }
    ctx.beginPath()
    v.quad.forEach(([x, z], i) => ctx[i ? 'lineTo' : 'moveTo'](at(x), at(z)))
    ctx.closePath()
    ctx.fillStyle = 'rgba(19, 61, 49, 0.16)'
    ctx.fill()
    ctx.strokeStyle = '#133d31'
    ctx.lineWidth = 1.8
    ctx.stroke()
  }

  const go = (e, instant) => {
    const box = canvas.getBoundingClientRect()
    const to = (p, s) => (p / s) * bounds * 2 - bounds
    onFly(to(e.clientX - box.left, box.width), to(e.clientY - box.top, box.height), instant)
  }
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); go(e, false) })
  canvas.addEventListener('pointermove', e => { if (e.buttons && Math.hypot(e.movementX, e.movementY) > 0) go(e, true) })

  return {
    setCampus,
    draw,
    setItems(list) { items = list; last = ''; if (latest) draw(latest) },
  }
}

// ---- Search everything (Ctrl+K). Highlighting a building flies the camera there. ----
export function createPalette({ entries, icon, icons, esc, getMap, onGo }) {
  const box = $('#palette')
  let input, list, all = [], hits = [], index = 0, origin = null, timer = 0, chosen = false

  const rank = (entry, words) => {
    let total = 0
    for (const w of words) {
      const i = entry.find.indexOf(w)
      if (i < 0) return 0
      total += i === 0 ? 6 : entry.find[i - 1] === ' ' ? 4 : 1
    }
    return total + (entry.boost ?? 0)
  }

  function render() {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    hits = words.length
      ? all.map(e => [rank(e, words), e]).filter(([r]) => r).sort((a, b) => b[0] - a[0]).slice(0, 9).map(([, e]) => e)
      : all.filter(e => e.suggest).slice(0, 9)
    index = 0
    list.innerHTML = hits.map((e, i) => `
      <button type="button" role="option" id="hit${i}" tabindex="-1" data-hit="${i}" aria-selected="${i === 0}">
        ${icon(e.icon)}<span>${esc(e.label)}</span><small>${esc(e.kind)}</small>
      </button>`).join('') || '<p>Nothing matches. Try part of a building name, or an action such as “heat” or “tree”.</p>'
    icons()
    mark(0, words.length > 0)
  }

  function mark(i, look = true) {
    index = i
    list.querySelectorAll('[role=option]').forEach((el, n) => {
      el.setAttribute('aria-selected', String(n === i))
      if (n === i) el.scrollIntoView({ block: 'nearest' })
    })
    input.setAttribute('aria-activedescendant', hits.length ? `hit${i}` : '')
    clearTimeout(timer)
    const e = hits[i]
    if (look && e?.building != null) {
      timer = setTimeout(() => {
        getMap()?.focus(e.x, e.z, 1.9)
        getMap()?.highlight(e.building)
      }, 220)
    }
  }

  function run(i) {
    const e = hits[i]
    if (!e) return
    chosen = true
    box.close()
    onGo?.()
    e.run()
  }

  box.addEventListener('close', () => {
    clearTimeout(timer)
    if (!chosen && origin) {
      getMap()?.highlight(null)
      getMap()?.fly(origin)
    }
    origin = null
  })
  box.addEventListener('click', e => {
    const hit = e.target.closest('[data-hit]')
    if (hit) run(Number(hit.dataset.hit))
    else if (e.target === box) box.close()
  })
  box.addEventListener('pointermove', e => {
    const hit = e.target.closest('[data-hit]')
    if (hit && (e.movementX || e.movementY) && Number(hit.dataset.hit) !== index) mark(Number(hit.dataset.hit), false)
  })

  return {
    get open() { return box.open },
    show(list0, ask = 'Find a building or action') {
      if (box.open) return
      all = list0 ?? entries()
      for (const e of all) e.find = `${e.label} ${e.also ?? ''}`.toLowerCase()
      chosen = false
      origin = getMap()?.pose() ?? null
      box.innerHTML = `
        <div class="palette-card">
          <div class="palette-field">${icon('search')}
            <input type="text" role="combobox" aria-expanded="true" aria-controls="palList" aria-label="${esc(ask)}" placeholder="${esc(ask)}" autocomplete="off" spellcheck="false">
            <kbd>Esc</kbd>
          </div>
          <div id="palList" role="listbox" aria-label="Results"></div>
        </div>`
      input = box.querySelector('input')
      list = box.querySelector('#palList')
      input.oninput = render
      input.onkeydown = e => {
        const n = hits.length
        if (e.key === 'ArrowDown' && n) { e.preventDefault(); mark((index + 1) % n) }
        else if (e.key === 'ArrowUp' && n) { e.preventDefault(); mark((index - 1 + n) % n) }
        else if (e.key === 'Enter') { e.preventDefault(); run(index) }
      }
      box.showModal()
      render()
      input.focus()
    },
  }
}

// ---- Guided walkthrough: one spotlight travels across the real interface ----
export function createCoach({ esc }) {
  const box = $('#coach')
  let steps = [], at = 0, finish = null

  function place() {
    const step = steps[at]
    const target = $(step.target)
    const r = target.getBoundingClientRect()
    const pad = 8
    const spot = box.querySelector('.spot')
    const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad)
    const w = Math.min(innerWidth - x - 4, r.width + pad * 2), h = Math.min(innerHeight - y - 4, r.height + pad * 2)
    Object.assign(spot.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` })

    const card = box.querySelector('.coach-card')
    const cw = card.offsetWidth, ch = card.offsetHeight, gap = 16
    let cx = x + w / 2 - cw / 2, cy
    if (y + h + gap + ch < innerHeight) cy = y + h + gap
    else if (y - gap - ch > 0) cy = y - gap - ch
    else { cy = innerHeight / 2 - ch / 2; cx = x + w + gap + cw < innerWidth ? x + w + gap : x - gap - cw }
    card.style.transform = `translate(${Math.round(Math.max(12, Math.min(innerWidth - cw - 12, cx)))}px, ${Math.round(Math.max(12, cy))}px)`
  }

  function show(i) {
    at = i
    const step = steps[i]
    step.before?.()
    const last = i === steps.length - 1
    box.querySelector('.coach-text').innerHTML = `<h2>${esc(step.title)}</h2><p>${esc(step.text)}</p>`
    box.querySelector('.coach-count').textContent = `${i + 1} of ${steps.length}`
    box.querySelector('[data-next]').textContent = last ? 'Start exploring' : 'Next'
    box.querySelector('[data-back]').disabled = i === 0
    // Wait for the interface change this step triggered to settle.
    requestAnimationFrame(place)
    if (!calm()) setTimeout(() => box.open && at === i && place(), 420)
  }

  box.addEventListener('click', e => {
    if (e.target.closest('[data-next]')) at === steps.length - 1 ? box.close() : show(at + 1)
    else if (e.target.closest('[data-back]')) show(at - 1)
    else if (e.target.closest('[data-skip]')) box.close()
  })
  box.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' && at < steps.length - 1) show(at + 1)
    if (e.key === 'ArrowLeft' && at > 0) show(at - 1)
  })
  box.addEventListener('close', () => finish?.())
  addEventListener('resize', () => { if (box.open) place() })

  return {
    get open() { return box.open },
    start(list, done) {
      steps = list.filter(s => { s.before?.(); return $(s.target)?.getClientRects().length })
      if (!steps.length) return
      finish = done
      box.innerHTML = `
        <div class="spot"></div>
        <div class="coach-card">
          <div class="coach-text" aria-live="polite"></div>
          <div class="row"><span class="coach-count"></span>
            <span class="coach-actions">
              <button type="button" class="ghost" data-skip>Skip</button>
              <button type="button" class="outline" data-back>Back</button>
              <button type="button" class="primary" data-next>Next</button>
            </span>
          </div>
        </div>`
      box.showModal()
      show(0)
      box.querySelector('[data-next]').focus()
    },
  }
}

// ---- Fly with the keyboard ----
export function createKeyFlight(getMap, blocked) {
  const held = new Set()
  const keys = {
    w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down',
    a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right', q: 'ccw', e: 'cw',
  }
  const push = () => getMap()?.drive({
    x: held.has('right') - held.has('left'),
    y: held.has('up') - held.has('down'),
    turn: held.has('cw') - held.has('ccw'),
  })
  const stop = () => { if (held.size) { held.clear(); push() } }
  addEventListener('keydown', e => {
    const way = keys[e.key.toLowerCase()]
    if (!way || e.ctrlKey || e.metaKey || e.altKey || blocked(e)) return
    e.preventDefault()
    if (held.has(way)) return
    held.add(way)
    push()
  })
  addEventListener('keyup', e => {
    const way = keys[e.key.toLowerCase()]
    if (way && held.delete(way)) push()
  })
  addEventListener('blur', stop)
  return { stop }
}
