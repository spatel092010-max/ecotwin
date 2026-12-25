import './style.css'
import { waterBalance } from './storm.js'
import {
  createIcons,
  MapPin, ChevronDown, Undo2, Redo2, Download, Columns2, Ellipsis, Info,
  Sparkles, ArrowUpRight, Sun, Compass, Scan, ChartNoAxesColumn, MousePointer2,
  Layers, CloudCheck, Thermometer, TreeDeciduous, Leaf, Zap, Droplets, Wallet,
  ChevronRight, X, Trash2, RefreshCw, Check, Circle, MapPinned, FileDown, Upload,
  Eye, Search, Pencil, Plus, Play, Pause, Wind, GripVertical, CloudRain, Flame,
  Globe, LoaderCircle, RotateCcw, Map as MapIcon, Shovel, ChevronLeft, CircleQuestionMark, Plane, Keyboard,
  Footprints, FilePenLine, ArrowUpDown, Tent, Copy, MapPinPlus,
} from 'lucide'
import {
  tools,
  variantsByTool,
  weatherModes,
  assumptionsFor,
  simulate,
  trajectory,
  validate,
  setPrice,
} from './model.js'
import { CLASS_HOURS, createWalks, feelsLike, heatClass, hotDays, solarHour } from './walk.js'
import { buildProposal, fundFor, planGeoJSON, proposalText } from './proposal.js'
import {
  quickPrompts,
  generateStrategies,
} from './advisor.js'
import { createReviewer, reviewPrompt, goals, matchPlan } from './review.js'
import {
  PRESET_CAMPUSES,
  loadPresetCampus,
  searchSchools,
  loadSchoolFromOSM,
} from './geocoder.js'
import { createCampus } from './campus.js'
import { renderTrajectoryChart } from './charts.js'
import { calm, glide, roll, reveal, sendSeeds, leafBurst, tween, slideIn } from './motion.js'
import { createMinimap, createPalette, createCoach, createKeyFlight } from './navigate.js'

const $ = s => document.querySelector(s)
const on = (sel, fn) => {
  const el = typeof sel === 'string' ? $(sel) : sel
  if (el) el.onclick = fn
}

const iconSet = {
  MapPin, ChevronDown, Undo2, Redo2, Download, Columns2, Ellipsis, Info,
  Sparkles, ArrowUpRight, Sun, Compass, Scan, ChartNoAxesColumn, MousePointer2,
  Layers, CloudCheck, Thermometer, TreeDeciduous, Leaf, Zap, Droplets, Wallet,
  ChevronRight, X, Trash2, RefreshCw, Check, Circle, MapPinned, FileDown, Upload,
  Eye, Search, Pencil, Plus, Play, Pause, Wind, GripVertical, CloudRain, Flame,
  Globe, LoaderCircle, RotateCcw, Map: MapIcon, Shovel, ChevronLeft, CircleQuestionMark, Plane, Keyboard,
  Footprints, FilePenLine, ArrowUpDown, Tent, Copy, MapPinPlus,
}
const icons = () => createIcons({ icons: iconSet })
const icon = n => `<i data-lucide="${n}"></i>`

const fmt = n => Math.round(Number(n) || 0).toLocaleString('en-US')
const money = n => '$' + fmt(n)
const shortMoney = n => (n >= 1000 ? `$${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k` : money(n))
const esc = s => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
const img = (t, src) => `<img alt="" src="${esc(src || '/' + t + '.svg')}">`

const getTool = id => tools.find(t => (t.id ?? t.type) === id)
const weatherList = Array.isArray(weatherModes) ? weatherModes : Object.values(weatherModes)
const getWeather = id => weatherList.find(w => w.id === id) ?? weatherList[0]
const getVariant = (toolId, variantId) => {
  const list = variantsByTool[toolId] ?? []
  if (!list.length) return null
  return list.find(v => v.id === variantId) ?? list[0]
}

const weatherShortLabels = {
  summer: `Hot day ${hotDays.summer.tempF}°`,
  heatwave: `Heat wave ${hotDays.heatwave.tempF}°`,
  storm: 'Storm',
  autumn: 'Autumn',
}

const secondaryMetrics = [
  ['energy', 'Solar energy', 'zap', 'gold', ' kWh'],
  ['carbon', 'CO₂ avoided', 'leaf', '', ' kg'],
  ['water', 'Runoff captured', 'droplets', 'blue', ' gal'],
]

const formatCooling = val => {
  const v = Number(val ?? 0)
  return v < 0.05 ? '0.0°F' : `−${v.toFixed(1)}°F`
}

function formatMetric(m, k, unit = '') {
  if (k === 'savings') return money(m.savings)
  if (k === 'coolingF') return formatCooling(m.coolingF).replace('°F', ' °F')
  if (k === 'biodiversity' || k === 'score') return `${Math.round(m[k] ?? 0)} / 100`
  return `${fmt(m[k])}${unit}`
}

function formatHour(h) {
  const totalMin = Math.round(h * 60)
  const hr24 = Math.floor(totalMin / 60) % 24
  const min = totalMin % 60
  const suffix = hr24 < 12 ? 'AM' : 'PM'
  const hr12 = hr24 % 12 || 12
  return min === 0 ? `${hr12} ${suffix}` : `${hr12}:${String(min).padStart(2, '0')} ${suffix}`
}

function parseValidateResult(res) {
  if (!res) return null
  if (typeof res === 'string') return res
  if (typeof res === 'object') {
    if (res.ok === true) return null
    return res.reason || res.message || 'Cannot place here.'
  }
  return null
}

function centroid(points) {
  if (!points?.length) return [0, 0]
  return [
    points.reduce((s, p) => s + p[0], 0) / points.length,
    points.reduce((s, p) => s + p[1], 0) / points.length,
  ]
}

// ---- App State ----
const storageKey = id => `ecotwin-walk-${id}`

let campus = null
let campusId = 'iu-bloomington'
let map = null
let items = []
let history = []
let future = []
let activeTool = ''
let selectedVariant = {
  tree: 'tulip-poplar',
  garden: 'prairie-blazing-star',
  paving: 'indiana-limestone',
}
let layer = 'normal'
let weather = 'summer'
let customBudget = null
let year = 5
let hour = 14
let labels = true
let living = true
let sunPlay = false
let sunDir = 1
let splitRatio = null
let previewState = null
let planName = 'My shade plan'
let walks = null
let walk = null
let hot = []
let stroll = null
let plans = {} // one plan per walk, so a proposal never pays for shade somewhere else
let promptTimer = 0
let sunRaf = 0
let sunLastTs = 0
let sunMetricTick = 0
let lastHoverValid = null
let mode = 'explore'
let railOpen = true
let tour = null
let minimap = null
let palette = null
let coach = null
let stopSplit = () => {}

const modal = $('#modal')
const detail = $('#detail')
const sidebar = $('#sidebar')
const splitCurtain = $('#splitCurtain')

const railPx = () => (innerWidth > 960 && railOpen ? 326 : 0)
const splitMin = () => (railPx() ? railPx() / innerWidth + 0.04 : 0.08)
const splitMid = () => (railPx() / innerWidth + 1) / 2
const uiMode = () => (splitRatio !== null ? 'compare' : mode)

function closeDetail() {
  detail.hidden = true
  map?.highlight?.(null)
}

// Builds a set of options once, then only moves the selection, so changes can animate.
function setGroup(box, list, render, isOn, isDisabled = () => false) {
  const sig = JSON.stringify(list.map(x => [x.id, x.cost]))
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig
    box.innerHTML = '<span class="glider"></span>' + list.map(render).join('')
  }
  box.querySelectorAll(':scope > button').forEach((btn, i) => {
    const active = isOn(list[i])
    btn.classList.toggle('on', active)
    btn.setAttribute('aria-pressed', String(active))
    btn.disabled = isDisabled(list[i])
    if (active) box.dataset.on = list[i].id
  })
  glide(box)
}

const activeBudget = () => customBudget ?? fundFor(campusId).amount
const simOpts = () => ({ weather, maxBudget: activeBudget() })
const calc = (list = items) => simulate(list, year, solarHour(hour, campus), campus, simOpts())

function say(text = '', { persist = false, error = false } = {}) {
  clearTimeout(promptTimer)
  const el = $('#prompt')
  el.textContent = text
  el.classList.toggle('is-error', Boolean(error && text))
  if (!persist && text) promptTimer = setTimeout(showIdleHint, 3200)
}

function showIdleHint() {
  if (previewState) return say('', { persist: true })
  if (splitRatio !== null) return say('', { persist: true })
  if (!activeTool) return say('', { persist: true })
  const t = getTool(activeTool)
  if (!t) return say('', { persist: true })
  const placeText = t.placement === 'roof'
    ? 'Click an open building roof'
    : t.placement === 'parking'
      ? 'Click inside a mapped parking lot'
      : t.placement === 'path'
        ? 'Click a walking path'
        : 'Click open ground'
  const v = getVariant(activeTool, selectedVariant[activeTool])
  say(`${t.label}${v ? ' · ' + v.shortName : ''} · ${money(t.cost)} · ${placeText}`, { persist: true })
}

function save() {
  try {
    localStorage.setItem(storageKey(campusId), JSON.stringify({
      items,
      year,
      hour,
      name: planName,
      labels,
      weather,
      customBudget,
      living,
      from: walk?.from,
      to: walk?.to,
      plans: walk ? { ...plans, [walkKey(walk)]: items } : plans,
      selectedVariant,
      mode,
    }))
    $('#saved').innerHTML = `${icon('cloud-check')}Saved locally`
    icons()
  } catch {
    $('#saved').textContent = 'Session only'
  }
}

function loadSavedForCampus(id, campusData) {
  let saved = null
  try {
    saved = JSON.parse(localStorage.getItem(storageKey(id)) || 'null')
  } catch {}
  if (saved && Array.isArray(saved.items)) {
    const targetBudget = saved.customBudget ?? fundFor(id).amount
    const validItems = []
    for (const raw of saved.items) {
      if (!raw || typeof raw !== 'object') continue
      const candidate = {
        id: raw.id || crypto.randomUUID(),
        type: raw.type,
        variant: raw.variant ?? getTool(raw.type)?.defaultVariant ?? undefined,
        x: raw.x,
        z: raw.z,
        building: raw.building ?? null,
      }
      if (!parseValidateResult(validate(validItems, candidate, campusData, targetBudget))) {
        validItems.push(candidate)
      }
    }
    items = validItems
    if (Number.isFinite(saved.year)) year = Math.max(0, Math.min(20, saved.year))
    if (Number.isFinite(saved.hour)) hour = Math.max(8, Math.min(18, saved.hour))
    if (saved.name) planName = String(saved.name)
    if (typeof saved.labels === 'boolean') labels = saved.labels
    if (typeof saved.living === 'boolean') living = saved.living
    if (saved.weather && weatherList.some(w => w.id === saved.weather)) weather = saved.weather
    if (saved.mode === 'build' || saved.mode === 'explore') mode = saved.mode
    customBudget = Number.isFinite(saved.customBudget) ? saved.customBudget : null
    if (saved.selectedVariant && typeof saved.selectedVariant === 'object') {
      selectedVariant = { ...selectedVariant, ...saved.selectedVariant }
    }
    walk = walks.route(saved.from, saved.to)
    if (saved.plans && typeof saved.plans === 'object') plans = saved.plans
    return Boolean(walk)
  }
  return false
}

// ---- The walk ----
const placeName = i => (campus?.buildings?.[i]?.name ?? 'Unnamed building').replace(/^Herman B\.? /, '').replace(/ \([A-Z0-9]+\)$/, '')
const mins = n => (Math.round(n * 10) / 10).toFixed(1)
const sunNow = (list = items, y = year, h = hour) => walks.exposure(walk, h, list, y)

const walkKey = w => [w.from, w.to].sort((a, b) => a - b).join('-')

function indexWalks(data) {
  walk = null
  plans = {}
  walks = createWalks(data, map.trees)
  hot = walks.hottest(5, 14)
}

function setWalk(from, to, { frame = true } = {}) {
  const next = walks.route(from, to)
  if (!next) {
    say(from === to ? 'Pick two different buildings.' : 'No mapped path connects those buildings. Try another one.', { error: true })
    return false
  }
  if (walk && walkKey(walk) !== walkKey(next)) {
    plans[walkKey(walk)] = items
    clearPreview()
    items = plans[walkKey(next)] ?? []
    history = []
    future = []
    closeDetail()
  }
  walk = next
  sync()
  if (frame) map.frameRoute(walk.points)
  return true
}

// A listed walk shows its own plan's result, so progress is visible across the campus.
function planned(w) {
  const mine = walkKey(w) === walkKey(walk) ? items : plans[walkKey(w)] ?? []
  return walks.exposure(w, hour, mine, year).minutes
}

function renderWalk() {
  if (!walk) return
  const now = sunNow(), base = sunNow([])
  const day = hotDays[weather]
  map?.setRoute(walk.points, now.left, base.left)

  $('#fromBtn span').textContent = placeName(walk.from)
  $('#toBtn span').textContent = placeName(walk.to)
  roll($('#sunMin'), mins(now.minutes))
  const saved = base.minutes - now.minutes
  $('#sunUnit').textContent = saved > 0.05
    ? `min in full sun, down from ${mins(base.minutes)}`
    : `of ${mins(walk.minutes)} min in full sun`
  $('#mobileSun').textContent = `${mins(now.minutes)} min in sun`

  // Forty slices along the route, start to class.
  const cells = 40, n = now.left.length
  let bar = ''
  for (let i = 0; i < cells; i++) {
    const a = Math.floor((i * n) / cells), b = Math.max(a + 1, Math.floor(((i + 1) * n) / cells))
    let sum = 0
    for (let k = a; k < b; k++) sum += now.left[k]
    bar += `<i style="--sun:${Math.round((sum / (b - a)) * 100)}%"></i>`
  }
  const strip = $('#strip')
  strip.innerHTML = bar
  strip.setAttribute('aria-label', `Route from start to class: ${Math.round((now.minutes / walk.minutes) * 100)}% in full sun`)

  const inSun = feelsLike(weather, 1), label = day.tempF >= 80 ? heatClass(inSun) : ''
  $('#feels').innerHTML = day.tempF >= 80
    ? `On ${String(day.tempF)[0] === '8' ? 'an' : 'a'} ${day.tempF}° day, sun can make it feel like <b>${inSun}°F</b>. The Weather Service calls that <b>${esc(label.toLowerCase())}</b>.`
    : `It is only ${day.tempF}°F today. Switch to a hot day to see the problem.`

  setGroup($('#hours'), CLASS_HOURS.map(h => ({ id: String(h), h })),
    x => `<button type="button" data-hour="${x.h}"><span>${formatHour(x.h)}</span><small></small></button>`,
    x => x.h === hour)
  $('#hours').querySelectorAll('[data-hour]').forEach(b => {
    b.querySelector('small').textContent = `${mins(sunNow(items, year, Number(b.dataset.hour)).minutes)} min`
  })

  const shading = items.some(i => ['tree', 'sail', 'canopy'].includes(i.type))
  $('#growing').hidden = !shading
  if (shading) {
    setGroup($('#years'), [0, 1, 5, 10, 20].map(y => ({ id: String(y), y })),
      x => `<button type="button" data-year="${x.y}"><span>${x.y ? `Year ${x.y}` : 'Day one'}</span><small></small></button>`,
      x => x.y === year)
    $('#years').querySelectorAll('[data-year]').forEach(b => {
      b.querySelector('small').textContent = mins(sunNow(items, Number(b.dataset.year)).minutes)
    })
  }

  $('#hotList').innerHTML = hot.map((h, i) => `
    <button type="button" class="hot ${h.walk.from === walk.from && h.walk.to === walk.to ? 'on' : ''}" data-hot="${i}">
      <span>${esc(placeName(h.walk.from))}<br>to ${esc(placeName(h.walk.to))}</span>
      <b>${mins(planned(h.walk))}<small> of ${mins(h.walk.minutes)} min</small></b>
    </button>`).join('') || '<p class="empty-note">No named buildings are close enough to compare. Pick your own start and class above.</p>'

  const f = fundFor(campusId)
  $('#fundNote').textContent = customBudget === null || customBudget === f.amount ? f.summary : f.url && activeBudget() > f.amount ? `This is more than the ${money(f.amount)} IU's fund gives in a year. You would need a second source.` : 'You set this amount.'
}

function autoFix(types) {
  if (!walk) return
  const spent = calc().spent
  const budget = activeBudget()
  const before = sunNow().minutes
  const found = walks.bestSpots(walk, {
    items, year, budget, types,
    allow: (list, item) => parseValidateResult(validate(list, item, campus, budget)),
  })
  if (!found.length) {
    const cheapest = Math.min(...types.map(t => getTool(t).cost))
    say(budget - spent < cheapest
      ? 'Your money is spent. Raise the amount, or remove something first.'
      : types[0] === 'tree' ? 'No open ground left where a tree would shade this walk. Try sails.' : 'No spot left where a sail would help.', { error: true })
    return
  }
  mode = 'build'
  activeTool = ''
  map.frameRoute(walk.points)
  commit([...items, ...found])
  setPane('placed')
  say(`${found.length} ${getTool(types[0]).label.toLowerCase()}${found.length === 1 ? '' : 's'}: ${mins(before)} → ${mins(sunNow().minutes)} min in sun`)
}

// Walks the route in first person speed-up, so the heat is felt and not only read.
function startStroll() {
  if (!walk || stroll) return
  stopTour()
  closeDetail()
  if (splitRatio !== null) { stopSplit(); setSplit(null) }
  activeTool = ''
  sync()
  const now = sunNow(), { points } = walk
  const wasOpen = railOpen
  setRail(false)
  const main = $('main')
  main.classList.add('cinema', 'strolling')
  $('#captionBars').innerHTML = `<div class="trek"><b></b></div>`
  $('#captionGo').hidden = true
  $('#tourStop').textContent = 'Skip'
  $('#caption').hidden = false
  const span = calm() ? 1 : Math.max(9, Math.min(18, walk.minutes * 1.35)) * 1000
  stroll = { raf: 0, wasOpen }
  let start = 0, heat = now.left[0], soaked = 0, last = 0
  const tick = ts => {
    if (!stroll) return
    start ||= ts
    const t = Math.min(1, (ts - start) / span)
    const at = t * (points.length - 1), i = Math.floor(at), f = at - i
    const a = points[i], b = points[Math.min(points.length - 1, i + 1)]
    for (; last <= i; last++) soaked += (now.left[last] / points.length) * walk.minutes
    heat += (now.left[i] - heat) * 0.12
    map.stroll({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, dx: a.dx, dz: a.dz, beat: ts / 95 })
    main.style.setProperty('--heat', heat.toFixed(2))
    $('#captionName').textContent = `${feelsLike(weather, heat)}°F`
    $('#captionMeta').textContent = `${now.left[i] > 0.5 ? 'Full sun' : 'Shade'}. ${mins(soaked)} min of sun so far.`
    $('#captionBars b').style.transform = `scaleX(${t})`
    if (t < 1) stroll.raf = requestAnimationFrame(tick)
    else endStroll()
  }
  stroll.raf = requestAnimationFrame(tick)
  $('#tourStop').focus({ preventScroll: true })
}

function endStroll() {
  if (!stroll) return
  cancelAnimationFrame(stroll.raf)
  stroll.done = true
  const now = sunNow(), base = sunNow([])
  $('main').style.setProperty('--heat', '0')
  map.stroll(null)
  map.frameRoute(walk.points)
  $('#captionBars').innerHTML = ''
  const better = base.minutes - now.minutes > 0.05
  $('#captionName').textContent = `${mins(now.minutes)} min in the sun`
  $('#captionMeta').textContent = better
    ? `It was ${mins(base.minutes)} before your plan, on a ${Math.round(walk.minutes)} minute walk.`
    : `That is ${Math.round((now.minutes / walk.minutes) * 100)}% of the ${mins(walk.minutes)} minute walk to ${placeName(walk.to)}.`
  $('#captionGo').hidden = false
  $('#captionGo').textContent = better ? 'Write the proposal' : 'Fix this walk'
  $('#tourStop').textContent = 'Look around'
  $('#captionGo').focus({ preventScroll: true })
}

function stopStroll() {
  if (!stroll) return
  cancelAnimationFrame(stroll.raf)
  const { wasOpen } = stroll
  stroll = null
  map?.stroll(null)
  $('main').classList.remove('cinema', 'strolling')
  $('main').style.removeProperty('--heat')
  $('#captionGo').hidden = true
  $('#caption').hidden = true
  setRail(wasOpen)
}

function pickPlace(end) {
  stopTour()
  sidebar.classList.remove('open')
  const seen = new Set()
  const list = []
  campus.buildings.forEach((b, i) => {
    if (!b.name || seen.has(b.name)) return
    seen.add(b.name)
    const [x, z] = centroid(b.points)
    list.push({
      label: b.name, kind: 'Building', icon: 'map-pin', building: i, x, z, suggest: hot.some(h => h.walk.from === i || h.walk.to === i),
      run: () => {
        map.highlight(null)
        setWalk(end === 'from' ? i : walk.from, end === 'from' ? walk.to : i)
      },
    })
  })
  palette.show(list, end === 'from' ? 'Where do you start?' : 'Where is your class?')
}

// ---- Money ----
const PRICE_KEY = 'ecotwin-prices'
const listPrice = Object.fromEntries(tools.map(t => [t.id, t.cost]))
try {
  for (const [id, n] of Object.entries(JSON.parse(localStorage.getItem(PRICE_KEY) || '{}'))) setPrice(id, n)
} catch {}
const pricesEdited = () => tools.some(t => t.cost !== listPrice[t.id])

function openMoney() {
  const f = fundFor(campusId)
  openDialog('Money', `
    <p>This is the amount you would ask for. ${esc(f.summary)}</p>
    ${f.url ? `<p>Applications close <b>${esc(f.due)}</b>. ${esc(f.needs)} <a href="${f.url}" target="_blank" rel="noopener">Read the fund page</a> (checked ${esc(f.checked)}).</p>` : ''}
    <label>Amount to ask for
      <span class="money-field">$<input type="number" id="askAmount" min="0" max="5000000" step="500" value="${activeBudget()}"></span>
    </label>
    <h3>What each thing costs</h3>
    <p>These are rough planning prices, not quotes. Replace them when your grounds staff give you real ones.</p>
    <div class="price-list">${tools.map(t => `
      <label>${img(t.id, t.icon)}<span>${esc(t.label)}<small>${esc(t.unit)}</small></span>
        <span class="money-field">$<input type="number" data-price="${t.id}" min="0" max="1000000" step="50" value="${t.cost}"></span>
      </label>`).join('')}</div>
    <p id="moneyError" class="status-msg error" role="alert" hidden></p>
    <footer>
      <button type="button" id="moneyReset" class="ghost">Reset prices</button>
      <button type="button" id="moneySave" class="primary">Save</button>
    </footer>`)
  on('#moneyReset', () => modal.querySelectorAll('[data-price]').forEach(i => { i.value = listPrice[i.dataset.price] }))
  on('#moneySave', () => {
    const ask = Number($('#askAmount').value)
    const inputs = [...modal.querySelectorAll('[data-price]')]
    const bad = !(ask >= 0) || $('#askAmount').value === '' || inputs.some(i => i.value === '' || !(Number(i.value) >= 0))
    if (bad) {
      $('#moneyError').hidden = false
      $('#moneyError').textContent = 'Every amount needs a number of zero or more.'
      return
    }
    for (const i of inputs) setPrice(i.dataset.price, Number(i.value))
    try { localStorage.setItem(PRICE_KEY, JSON.stringify(Object.fromEntries(tools.map(t => [t.id, t.cost])))) } catch {}
    customBudget = ask === fundFor(campusId).amount ? null : ask
    modal.close()
    sync()
  })
}

// ---- Proposal ----
const ANSWERS_KEY = id => `ecotwin-answers-${id}`

function proposalData(answers) {
  const at = h => ({ before: walks.exposure(walk, h, [], year).minutes, after: walks.exposure(walk, h, items, year).minutes })
  const day = hotDays[weather].tempF >= 80 ? weather : 'summer'
  return buildProposal({
    campus, campusName: campus.name || 'our campus', fund: fundFor(campusId),
    from: placeName(walk.from), to: placeName(walk.to), minutes: walk.minutes, meters: walk.meters,
    hourLabel: formatHour(hour), sun: at(hour),
    feels: { ...hotDays[day], shade: feelsLike(day, 0), sun: feelsLike(day, 1), label: heatClass(feelsLike(day, 1)).toLowerCase() },
    years: [0, 5, 10, 20].map(y => ({ year: y, sun: sunNow(items, y).minutes })),
    day: { before: walks.dayMinutes(walk, [], year), after: walks.dayMinutes(walk, items, year) },
    items, tools, answers: { ...answers, quoted: pricesEdited() },
  })
}

const markBlanks = text => esc(text).replace(/\[([^\]]+)\]/g, '<mark>$1</mark>')
const proposalHTML = p => `
  <h1>${esc(p.title)}</h1>
  <p class="doc-meta">To ${esc(p.to)}<br>From ${markBlanks(p.by)}, supported by ${markBlanks(p.supporter)}<br>Request: <b>${money(p.total)}</b></p>
  <img id="docPhoto" alt="Map of the route with the planned shade" hidden>
  ${p.sections.map(s => `<h2>${esc(s.title)}</h2>${s.rows ? `<table>${s.rows.map((r, i) => `<tr>${r.map(c => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</table>` : ''}${(s.text ?? []).map(t => `<p>${markBlanks(t)}</p>`).join('')}`).join('')}
  <p class="doc-meta">Prepared with EcoTwin. Map data © OpenStreetMap contributors (ODbL). Heat index: National Weather Service.</p>`

function openProposal() {
  if (!walk) return
  stopTour()
  if (splitRatio !== null) { stopSplit(); setSplit(null) }
  let answers = {}
  try { answers = JSON.parse(localStorage.getItem(ANSWERS_KEY(campusId)) || '{}') } catch {}
  const f = fundFor(campusId)
  const field = (id, label, type = 'text', extra = '') => `<label>${label}<input type="${type}" data-answer="${id}" value="${esc(answers[id] ?? '')}" ${extra}></label>`
  openDialog('Write the proposal', `
    <div class="doc-grid">
      <form class="doc-form" onsubmit="return false">
        <p>${f.url ? `For the <a href="${f.url}" target="_blank" rel="noopener">${esc(f.name)}</a>, due <b>${esc(f.due)}</b>.` : 'Take this to your sustainability office or student government.'} Fill these in and the highlighted gaps disappear.</p>
        ${f.url && calc().spent > f.amount ? `<p class="status-msg error">This plan costs ${money(calc().spent)}. The fund gives up to ${money(f.amount)} a year.</p>` : ''}
        ${field('name', 'Your name')}
        ${field('supporter', 'Faculty or staff supporter')}
        <label>Why this walk matters<textarea data-answer="why" maxlength="900">${esc(answers.why ?? '')}</textarea></label>
        <h3>Go outside and check</h3>
        <p>Fifteen minutes on the route turns this from a guess into evidence.</p>
        ${field('count', 'People who passed in 15 minutes', 'number', 'min="0" max="20000" inputmode="numeric"')}
        <div class="pair">
          ${field('sunF', '°F in the sun', 'number', 'min="0" max="160" step="0.1"')}
          ${field('shadeF', '°F in the shade', 'number', 'min="0" max="160" step="0.1"')}
        </div>
        <details class="field-guide">
          <summary>5-minute field check guide</summary>
          <ol>
            <li>Stand on the route for 15 minutes at a class change.</li>
            <li>Count everyone who walks past you.</li>
            <li>Take one thermometer reading in full sun.</li>
            <li>Step into nearby shade a few steps away and take a second reading with the same thermometer.</li>
            <li>Enter those values above to replace the highlighted gaps in the draft.</li>
          </ol>
        </details>
      </form>
      <article id="doc" class="doc"></article>
    </div>
    <div class="export-actions">
      <button type="button" id="docPrint" class="primary">${icon('file-down')}<span>Print or save PDF</span></button>
      <button type="button" id="docCopy" class="outline">${icon('copy')}<span>Copy the text</span></button>
      <button type="button" id="docMap" class="outline">${icon('map-pin-plus')}<span>Planting map file</span></button>
      <button type="button" id="docMore" class="ghost">All numbers and plan files</button>
    </div>
    <p id="docStatus" class="status-msg ok" role="status" hidden></p>`, { wide: true })
  modal.classList.add('doc-dialog')
  let photo = ''
  const draw = () => {
    $('#doc').innerHTML = proposalHTML(proposalData(answers))
    if (photo) { $('#docPhoto').src = photo; $('#docPhoto').hidden = false }
  }
  draw()
  map.frameRoute(walk.points)
  setTimeout(() => {
    photo = map.photo()
    if ($('#doc')) draw()
  }, calm() ? 60 : 2300)
  modal.querySelectorAll('[data-answer]').forEach(el => {
    el.oninput = () => {
      answers[el.dataset.answer] = el.value
      try { localStorage.setItem(ANSWERS_KEY(campusId), JSON.stringify(answers)) } catch {}
      draw()
    }
  })
  const tell = text => { $('#docStatus').hidden = false; $('#docStatus').textContent = text }
  on('#docPrint', () => {
    $('#printSheet').innerHTML = `<div class="doc">${proposalHTML(proposalData(answers)).replaceAll('id="docPhoto"', 'class="doc-photo"')}</div>`
    const shot = $('#printSheet .doc-photo')
    if (photo) { shot.src = photo; shot.hidden = false }
    window.print()
  })
  on('#docCopy', async () => {
    try {
      await navigator.clipboard.writeText(proposalText(proposalData(answers)))
      tell('Copied. Paste it into the application form or a document.')
    } catch {
      tell('The browser blocked copying. Use Print or save PDF instead.')
    }
  })
  on('#docMap', () => {
    saveFile(`EcoTwin-${campusId}.geojson`, JSON.stringify(planGeoJSON(campus, walk, items, tools), null, 1), 'application/geo+json')
    tell('Saved. Grounds staff can open it in Google Earth, QGIS or ArcGIS.')
  })
  on('#docMore', openExportModal)
}

function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function pushMapState() {
  if (!map) return
  const previewItems = previewState ? (previewState.strategies[previewState.index]?.additions ?? []) : []
  map.update({
    items,
    previewItems,
    tool: previewState || splitRatio !== null ? '' : activeTool,
    variant: selectedVariant[activeTool] ?? null,
    layer,
    year,
    hour,
    weather,
    labels,
    living,
    sunPlay,
    splitRatio,
  })
}

function renderVariantStrip() {
  const box = $('#variants')
  const list = activeTool ? (variantsByTool[activeTool] ?? []) : []
  if (!activeTool || list.length <= 1 || previewState || splitRatio !== null) {
    box.hidden = true
    delete box.dataset.sig
    return
  }
  const curId = selectedVariant[activeTool] ?? getTool(activeTool)?.defaultVariant ?? list[0]?.id
  box.hidden = false
  setGroup(box, list, v => `
    <button type="button" class="variant-pill" data-variant="${esc(v.id)}" title="${esc(v.note || v.name)}">
      <span class="variant-swatch" style="background:${esc(v.swatch || '#2e8b67')}"></span>
      ${esc(v.shortName || v.name)}
    </button>
  `, v => v.id === curId)
}

function renderSplitUI() {
  const active = splitRatio !== null
  splitCurtain.hidden = !active
  if (!active) return

  const clamped = Math.max(0.05, Math.min(0.98, splitRatio))
  const pct = Math.round(clamped * 100)
  splitCurtain.style.setProperty('--split-px', `${clamped * 100}%`)
  const handle = $('#splitHandle')
  handle.setAttribute('aria-valuenow', String(pct))
  handle.setAttribute('aria-valuetext', `${pct}% original campus`)

  if (walk) $('#splitDelta').textContent = `${formatHour(hour)}, year ${year}: ${mins(sunNow([]).minutes)} → ${mins(sunNow().minutes)} min in sun`
}

function renderPreviewBanner() {
  const banner = $('#previewBanner')
  if (!previewState) {
    banner.hidden = true
    return
  }
  const strat = previewState.strategies[previewState.index]
  if (!strat) {
    banner.hidden = true
    return
  }
  const d = strat.deltaMetrics ?? {}
  banner.hidden = false
  $('#previewTitle').textContent = `${strat.name} (${previewState.index + 1}/${previewState.strategies.length})`
  $('#previewMeta').textContent = `${formatCooling(d.coolingF)} · +${money(d.savings ?? 0)}/yr · +${money(d.spent ?? 0)} · ${strat.additions.length} items`
}

function renderGroupedPlaced() {
  if (!items.length) {
    return '<p class="empty-note">Nothing yet. Let EcoTwin plant trees for you, or choose Fix and place them yourself.</p>'
  }
  return tools.map(t => {
    const id = t.id ?? t.type
    const matches = items.filter(i => i.type === id)
    if (!matches.length) return ''
    const vars = variantsByTool[id] ?? []
    let sub = ''
    if (vars.length > 1) {
      const counts = new Map()
      for (const it of matches) {
        const v = getVariant(id, it.variant)
        const key = v?.shortName || v?.name || 'Standard'
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      sub = [...counts.entries()].map(([k, n]) => `${k} ×${n}`).join(', ')
    }
    return `
      <button type="button" class="item" data-id="${esc(id)}">
        ${img(id, t.icon)}
        <span class="item-meta">
          <span>${esc(t.label)} × ${matches.length}</span>
          ${sub ? `<small>${esc(sub)}</small>` : ''}
        </span>
        <span class="item-cost">${money(matches.length * t.cost)}</span>
        ${icon('chevron-right')}
      </button>`
  }).join('')
}

function renderReadouts(m) {
  const box = $('#metrics')
  if (!box.children.length) {
    box.innerHTML = `<h2>It also does this each year</h2>` + secondaryMetrics.map(([k, label, ic, cls]) => `
      <div class="metric"><span class="chip ${cls}">${icon(ic)}</span><span>${esc(label)}</span><b data-kpi="${k}"></b></div>`).join('')
  }
  for (const [k, , , , unit] of secondaryMetrics) {
    const el = box.querySelector(`[data-kpi="${k}"]`)
    el.parentElement.hidden = !(m[k] > 0)
    roll(el, formatMetric(m, k, unit))
  }
  box.hidden = !items.length
}

function sync() {
  const m = calc(items)
  const cap = activeBudget()
  const remaining = cap - m.spent
  const pctSpent = cap > 0 ? Math.round((m.spent / cap) * 100) : 0
  const meterW = Math.max(0, Math.min(100, (m.spent / cap) * 100))

  $('#campusLabel').textContent = campus?.name || 'IU Bloomington'
  if (!$('#budgetNow')) $('#budget').innerHTML = '<b id="budgetNow"></b> <span id="budgetCap"></span>'
  roll($('#budgetNow'), money(Math.max(0, remaining)))
  $('#budgetCap').textContent = remaining < 0 ? `over by ${money(-remaining)}` : `left of ${money(cap)}`
  const meter = $('#meter')
  meter.style.transform = `scaleX(${meterW / 100})`
  meter.classList.toggle('warn', false)
  meter.classList.toggle('full', remaining < 0)

  renderReadouts(m)

  const now = uiMode()
  $('main').dataset.mode = now
  document.querySelectorAll('#modes [data-mode]').forEach(b => {
    b.classList.toggle('on', b.dataset.mode === now)
    b.setAttribute('aria-pressed', String(b.dataset.mode === now))
  })
  glide($('#modes'))
  glide($('#paneTabs'))
  minimap?.setItems(items)

  $('#count').textContent = String(items.length)
  $('#placed').innerHTML = renderGroupedPlaced()

  renderWalk()

  $('#undo').disabled = !history.length || Boolean(previewState)
  $('#redo').disabled = !future.length || Boolean(previewState)

  $('#hour').value = String(hour)
  $('#clock').textContent = formatHour(hour)
  $('#year').textContent = `Year ${year}`

  const playBtn = $('#sunPlay')
  playBtn.setAttribute('aria-pressed', String(sunPlay))
  playBtn.setAttribute('aria-label', sunPlay ? 'Pause sun sweep' : 'Play sun sweep')
  playBtn.title = sunPlay ? 'Pause sun sweep' : 'Play sun sweep'
  playBtn.innerHTML = icon(sunPlay ? 'pause' : 'play')

  const livBtn = $('#livingToggle')
  livBtn.setAttribute('aria-pressed', String(living))
  livBtn.title = living ? 'Pause living campus motion' : 'Enable living campus motion'

  setGroup($('#layers'), [
    { id: 'normal', label: 'Campus', ic: 'layers' },
    { id: 'heat', label: 'Heat', ic: 'thermometer' },
    { id: 'shade', label: 'Shade', ic: 'tree-deciduous' },
  ], l => `<button type="button" data-id="${l.id}">${icon(l.ic)}<span>${l.label}</span></button>`, l => l.id === layer)

  setGroup($('#weather'), weatherList,
    w => `<button type="button" data-id="${esc(w.id)}" title="${esc(w.description || w.label)}">${esc(weatherShortLabels[w.id] || w.label)}</button>`,
    w => w.id === weather)

  const legend = $('#legend')
  if (layer === 'normal') {
    legend.hidden = true
  } else if (layer === 'heat') {
    legend.hidden = false
    legend.innerHTML = `<span class="legend-bar" aria-hidden="true"></span><span>Which surfaces run hotter, as an estimate</span>`
  } else {
    legend.hidden = false
    legend.textContent = `Shadows at ${formatHour(hour)}, year ${year}`
  }

  const toolsDisabled = Boolean(previewState) || splitRatio !== null
  setGroup($('#tools'), [
    { id: '', shortLabel: 'Inspect', label: 'Select a building or placed improvement', kbd: 'I' },
    ...tools.map((t, idx) => ({ ...t, id: t.id ?? t.type, kbd: String(idx + 1) })),
  ], t => `
      <button type="button" data-id="${esc(t.id)}" title="${esc(t.summary || t.label)}${t.id ? ' (' + money(t.cost) + ')' : ''}">
        <span class="tool-kbd" aria-hidden="true">${t.kbd}</span>
        ${t.id ? img(t.id, t.icon) : icon('mouse-pointer-2')}
        <span class="tool-name">${esc(t.shortLabel || t.label)}</span>
        <span class="tool-cost">${t.id ? shortMoney(t.cost) : '&nbsp;'}</span>
      </button>`, t => t.id === activeTool, t => toolsDisabled && Boolean(t.id))

  renderVariantStrip()
  renderSplitUI()
  renderPreviewBanner()
  pushMapState()
  save()
  icons()
  showIdleHint()
}

function commit(nextList, { nextBudget } = {}) {
  history.push({ items, customBudget })
  if (history.length > 40) history.shift()
  future = []
  const known = new Set(items.map(i => i.id))
  const added = nextList.filter(i => !known.has(i.id))
  const was = items
  items = nextList
  if (nextBudget !== undefined) customBudget = nextBudget
  closeDetail()
  const flying = added.length > 0 && !calm()
  sidebar.style.setProperty('--roll-delay', flying ? '1050ms' : '0ms')
  sync()
  if (added.length) celebratePlacement(added, was)
  setTimeout(() => sidebar.style.setProperty('--roll-delay', '0ms'), 60)
}

function celebratePlacement(added, was) {
  map?.pop?.(added)
  const box = $('#map').getBoundingClientRect()
  const sources = added
    .map(i => map.project(i.x, i.z, 4))
    .filter(p => p.visible)
    .map(p => ({ x: p.x + box.left, y: p.y + box.top }))
  const phoneButton = $('#mobile')
  const changed = phoneButton.offsetWidth
    ? [{ el: phoneButton, color: '#12a5b5' }]
    : railOpen ? [{ el: $('#budgetNow'), color: '#c87a19' }, { el: $('#sunMin'), color: '#12a5b5' }] : []
  sendSeeds(sources, changed)
  if (walk) {
    const open = sunNow([]).minutes, half = open / 2
    if (sunNow(was).minutes > half && sunNow().minutes <= half) {
      setTimeout(() => { leafBurst($('#sunMin')); say('You cut the sun on this walk in half') }, calm() ? 0 : 900)
    }
  }
}

function applyUndoRedo(from, to) {
  if (!from.length || previewState) return
  to.push({ items, customBudget })
  const prev = from.pop()
  items = prev.items
  customBudget = prev.customBudget
  closeDetail()
  sync()
}

function choose(toolId) {
  if (previewState && toolId) clearPreview()
  if (toolId) {
    stopTour()
    mode = 'build'
    if (splitRatio !== null) { stopSplit(); splitRatio = null; map?.setSplit?.(null) }
  }
  // Step in close enough to see the models when building starts.
  if (toolId && !activeTool && map && map.pose().zoom < 2) map.fly({ zoom: 2.3 }, { duration: 900, lift: false })
  activeTool = toolId
  if (!toolId) {
    map?.setHoverValidity?.(true, 0)
    lastHoverValid = null
  }
  sidebar.classList.remove('open')
  $('#mobile').setAttribute('aria-expanded', 'false')
  closeDetail()
  sync()
}

// The curtain is drawn across the campus instead of appearing halfway.
function openSplit() {
  stopSplit()
  setSplit(0.92)
  stopSplit = tween(0.98, splitMid(), 1100, moveSplit)
}

function closeSplit(next) {
  stopSplit()
  const end = () => { if (next) mode = next; setSplit(null) }
  if (splitRatio === null) return end()
  stopSplit = tween(splitRatio, 1, 420, moveSplit, end)
}

function moveSplit(r) {
  splitRatio = r
  map?.setSplit?.(r)
  splitCurtain.style.setProperty('--split-px', `${r * 100}%`)
}

function setSplit(ratio) {
  if (ratio === null) {
    splitRatio = null
    map?.setSplit?.(null)
  } else {
    clearPreview()
    activeTool = ''
    closeDetail()
    splitRatio = Math.max(splitMin(), Math.min(0.92, ratio))
    map?.setSplit?.(splitRatio)
  }
  sync()
}

function clearPreview() {
  previewState = null
  map?.setPreview?.([])
}

function startPreview(strategies, index = 0, weatherOverride = null, effectiveBudget = null) {
  if (!strategies?.length) return
  if (splitRatio !== null) {
    splitRatio = null
    map?.setSplit?.(null)
  }
  if (weatherOverride && weatherList.some(w => w.id === weatherOverride)) {
    weather = weatherOverride
  }
  activeTool = ''
  closeDetail()
  previewState = { strategies, index, weatherOverride, effectiveBudget }
  const strat = strategies[index]
  map?.setPreview?.(strat?.additions ?? [])
  if (strat?.additions?.length) {
    let sx = 0, sz = 0, n = 0
    for (const a of strat.additions) {
      if (Number.isFinite(a?.x) && Number.isFinite(a?.z)) {
        sx += a.x
        sz += a.z
        n++
      }
    }
    if (n > 0) map?.focus?.(sx / n, sz / n, 1.45)
  }
  if (modal.open) modal.close()
  sync()
}

function handleHover(p) {
  const name = !activeTool && !tour && p?.building != null ? campus?.buildings?.[p.building]?.name : ''
  const tip = $('#hoverName')
  tip.classList.toggle('show', Boolean(name))
  if (name) tip.textContent = name
  if (!activeTool || !p || previewState || splitRatio !== null) {
    if (lastHoverValid !== null) {
      map?.setHoverValidity?.(true, 0)
      lastHoverValid = null
    }
    return
  }
  const spec = getTool(activeTool)
  if (!spec) return
  const candidate = {
    type: activeTool,
    variant: selectedVariant[activeTool] ?? spec.defaultVariant ?? undefined,
    x: p.x,
    z: p.z,
    building: p.building ?? null,
  }
  const err = parseValidateResult(validate(items, candidate, campus, activeBudget()))
  const valid = !err
  map?.setHoverValidity?.(valid, spec.radius)
  if (!valid) {
    lastHoverValid = false
    say(err, { persist: true, error: true })
  } else if (lastHoverValid !== true) {
    lastHoverValid = true
    showIdleHint()
  }
}

function handlePick(p) {
  sidebar.classList.remove('open')
  $('#mobile').setAttribute('aria-expanded', 'false')
  if (!p || previewState || splitRatio !== null) return

  if (activeTool) {
    const spec = getTool(activeTool)
    const item = {
      id: crypto.randomUUID(),
      type: activeTool,
      variant: selectedVariant[activeTool] ?? spec?.defaultVariant ?? undefined,
      x: p.x,
      z: p.z,
      building: p.building ?? null,
    }
    const err = parseValidateResult(validate(items, item, campus, activeBudget()))
    if (err) {
      map?.setHoverValidity?.(false, spec?.radius ?? 2)
      say(err, { error: true })
      return
    }
    commit([...items, item])
    say(`Placed ${spec.label}${item.variant ? ' · ' + (getVariant(activeTool, item.variant)?.shortName || '') : ''}`)
    return
  }

  const it = items.find(i => i.id === p.itemId)
  const b = p.building != null ? campus?.buildings?.[p.building] : null
  if (!it && !b) {
    closeDetail()
    return
  }
  if (it) map?.highlightItem?.(it.id)
  else map?.highlight?.(p.building)
  detail.hidden = false
  if (it) {
    const t = getTool(it.type)
    const v = getVariant(it.type, it.variant)
    detail.innerHTML = `
      <div class="row">
        <h2>${esc(t?.label || it.type)}</h2>
        <button type="button" aria-label="Close details" id="dismiss">${icon('x')}</button>
      </div>
      <p>${v ? `<strong>${esc(v.name)}</strong><br>` : ''}${esc(t?.summary || '')} · ${money(t?.cost ?? 0)}</p>
      <div class="detail-actions">
        <button type="button" class="danger" id="remove">${icon('trash-2')}Remove</button>
      </div>`
    on('#remove', () => commit(items.filter(x => x.id !== it.id)))
  } else {
    detail.innerHTML = `
      <div class="row">
        <h2>${esc(b.name || 'Campus building')}</h2>
        <button type="button" aria-label="Close details" id="dismiss">${icon('x')}</button>
      </div>
      <p>Height ≈ ${Math.round(b.height ?? 10)} m · ${({lidar:'USGS lidar estimate', tagged:'Mapped height', levels:'Estimated from floors'})[b.heightSource] || 'Illustrative estimate'}. OpenStreetMap footprint.</p>
      <div class="detail-actions">
        <button type="button" class="outline" id="roofSolar">${img('solar')}Solar</button>
        <button type="button" class="outline" id="roofGreen">${img('greenroof')}Green roof</button>
      </div>`
    on('#roofSolar', () => choose('solar'))
    on('#roofGreen', () => choose('greenroof'))
  }
  on('#dismiss', closeDetail)
  icons()
}

function openDialog(title, content, { wide = false } = {}) {
  closeDetail()
  sidebar.classList.remove('open')
  $('#mobile').setAttribute('aria-expanded', 'false')
  modal.classList.toggle('wide', wide)
  modal.classList.remove('doc-dialog')
  modal.innerHTML = `
    <div class="row">
      <h2>${esc(title)}</h2>
      <button type="button" id="close" aria-label="Close dialog">${icon('x')}</button>
    </div>
    ${content}`
  on('#close', () => modal.close())
  icons()
  if (!modal.open) modal.showModal()
}

function optionRow(id, label, ic) {
  return `<button type="button" class="option" id="${id}">${icon(ic)}<span>${label}</span>${icon('chevron-right')}</button>`
}

function compareTable(a, b, labelA = 'Original', labelB = 'Planned') {
  const rows = [
    ['spent', 'Budget used', ''],
    ['coolingF', 'Peak cooling', ''],
    ['score', 'Campus score', ''],
    ['biodiversity', 'Biodiversity', ''],
    ['savings', 'Power savings / yr', ''],
    ['energy', 'Solar energy / yr', ' kWh'],
    ['carbon', 'CO₂ avoided / yr', ' kg'],
    ['water', 'Runoff captured / yr', ' gal'],
    ['shade', 'Projected shade', ' m²'],
  ]
  return `<table><thead><tr><th>Metric</th><th>${esc(labelA)}</th><th>${esc(labelB)}</th></tr></thead><tbody>${rows.map(([k, l, u]) => `<tr><td>${esc(l)}</td><td>${k === 'spent' ? money(a.spent) : formatMetric(a, k, u)}</td><td>${k === 'spent' ? money(b.spent) : formatMetric(b, k, u)}</td></tr>`).join('')}</tbody></table>`
}

function buildBoqRows() {
  const groups = new Map()
  for (const it of items) {
    const t = getTool(it.type)
    const v = getVariant(it.type, it.variant)
    const key = `${it.type}|${it.variant ?? ''}`
    if (!groups.has(key)) {
      groups.set(key, {
        label: t?.label || it.type,
        variant: v?.name || 'Standard',
        unitCost: t?.cost ?? 0,
        qty: 0,
      })
    }
    groups.get(key).qty++
  }
  return [...groups.values()]
}

// ---- Campus Switching ----
async function switchToCampus(data, id) {
  $('#loading').hidden = false
  $('#loadingText').textContent = `Loading ${data.name || 'campus'}…`
  stopTour()
  await new Promise(r => setTimeout(r, 60))
  try {
    campus = data
    campusId = id || data.id || 'custom-campus'
    history = []
    future = []
    clearPreview()
    if (splitRatio !== null) {
      splitRatio = null
      map?.setSplit?.(null)
    }

    if (typeof map?.loadCampus === 'function') {
      await map.loadCampus(data)
    } else if (map) {
      map.destroy()
      map = await createCampus($('#map'), {
        onPick: handlePick,
        onHover: handleHover,
        onView: handleView,
        onGrab: stopTour,
        initialCampus: data,
      })
    }

    items = []
    customBudget = null
    indexWalks(data)
    if (!loadSavedForCampus(campusId, data)) {
      items = []
      walk = hot[0]?.walk ?? null
      mode = 'explore'
      weather = 'summer'
      year = 5
      hour = 14
    }
    if (!walk) map.setRoute(null)
    minimap?.setCampus(data)
    sync()
    map?.grow?.()
    if (walk) setTimeout(() => map.frameRoute(walk.points), calm() ? 0 : 3100)
  } finally {
    $('#loading').hidden = true
  }
}

// ---- Unified #search: Campus Switcher + Live OSM Search + Landmark Jump ----
function openSearchModal() {
  const presetCards = PRESET_CAMPUSES.map(p => `
    <button type="button" class="preset-card ${p.id === campusId ? 'active' : ''}" data-preset="${esc(p.id)}">
      <strong>${esc(p.name)}</strong>
      <span>${esc(p.subtitle)}</span>
    </button>`).join('')

  openDialog('Campus & landmarks', `
    <h3>Bundled campuses</h3>
    <div class="preset-grid" id="presetGrid">${presetCards}</div>

    <h3>Find a school on OpenStreetMap</h3>
    <p>Search sends the school name to Nominatim. Import requests the surrounding map from Overpass. Coverage varies.</p>
    <div class="osm-row">
      <input type="search" id="osmQuery" placeholder="Search university or high school…" aria-label="Search any school on Earth">
      <button type="button" id="osmGo" class="outline">${icon('globe')}<span>Search</span></button>
    </div>
    <div id="osmStatus" class="status-msg" role="status" hidden></div>
    <div id="osmResults"></div>

    <h3>Jump to landmark · ${esc(campus?.name || '')}</h3>
    <input type="search" id="query" placeholder="Filter buildings…" aria-label="Filter campus buildings">
    <div id="results"></div>
    <p>Building footprints © OpenStreetMap contributors (ODbL). Heights and landscaping include illustrative estimates.</p>
  `, { wide: true })

  let busy = false
  let request = 0
  let osmResultsCache = []
  const active = () => modal.open && osmInput.isConnected
  function lockCampus(value) {
    busy = value
    request++
    modal.querySelectorAll('[data-preset], [data-osm], #osmGo, #osmQuery').forEach(el => { el.disabled = value })
  }
  // Presets
  on('#presetGrid', async e => {
    const btn = e.target.closest('[data-preset]')
    if (!btn) return
    if (busy) return
    lockCampus(true)
    const id = btn.dataset.preset
    const status = $('#osmStatus')
    status.hidden = false
    status.className = 'status-msg'
    status.textContent = `Loading ${btn.querySelector('strong').textContent}…`
    try {
      const data = await loadPresetCampus(id)
      if (!active()) return
      modal.close()
      await switchToCampus(data, id)
      say(`Switched to ${data.name}`)
    } catch (err) {
      status.className = 'status-msg error'
      status.textContent = err?.message || 'Could not load preset campus. Please retry.'
    } finally {
      if (active()) lockCampus(false)
    }
  })

  // Live OSM School search
  const osmInput = $('#osmQuery')
  const osmStatus = $('#osmStatus')
  const osmList = $('#osmResults')

  async function runOsmSearch() {
    if (busy) return
    const token = ++request
    const q = osmInput.value.trim()
    if (q.length < 3) {
      osmList.innerHTML = ''
      osmStatus.hidden = false
      osmStatus.textContent = 'Enter at least three characters.'
      return
    }
    osmStatus.hidden = false
    osmStatus.className = 'status-msg'
    osmStatus.textContent = `Searching OpenStreetMap for “${q}”…`
    try {
      const results = await searchSchools(q)
      if (!active() || token !== request) return
      osmResultsCache = results
      if (!results.length) {
        osmStatus.textContent = 'No schools matched that query. Try a full university name or city.'
        osmList.innerHTML = ''
        return
      }
      osmStatus.hidden = true
      osmList.innerHTML = results.map((r, idx) => `
        <button type="button" class="search-hit" data-osm="${idx}">
          ${icon('globe')}
          <span>${esc(r.name)}</span>
          <small>${esc(r.subtitle || '')}</small>
        </button>`).join('')
      icons()
    } catch (err) {
      if (!active() || token !== request) return
      osmStatus.className = 'status-msg error'
      osmStatus.textContent = err?.message || 'School search failed. Check network access or choose a bundled campus.'
      osmList.innerHTML = ''
    }
  }

  osmInput.oninput = () => {
    request++
    osmList.replaceChildren()
    osmResultsCache = []
    osmStatus.hidden = true
  }
  osmInput.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault()
      runOsmSearch()
    }
  }
  on('#osmGo', () => {
    runOsmSearch()
  })

  on('#osmResults', async e => {
    const btn = e.target.closest('[data-osm]')
    if (!btn) return
    const place = osmResultsCache[Number(btn.dataset.osm)]
    if (!place || busy) return
    lockCampus(true)
    osmStatus.hidden = false
    osmStatus.className = 'status-msg'
    osmStatus.textContent = `Fetching ${place.name}…`
    try {
      const data = await loadSchoolFromOSM(place, msg => {
        osmStatus.textContent = msg
      })
      if (!active()) return
      modal.close()
      await switchToCampus(data, data.id)
      say(`Loaded ${data.name} from OpenStreetMap`)
    } catch (err) {
      osmStatus.className = 'status-msg error'
      osmStatus.textContent = err?.message || 'Failed to load campus from OpenStreetMap.'
    } finally {
      if (active()) lockCampus(false)
    }
  })

  // Landmark jump
  const q = $('#query')
  const named = (campus?.buildings ?? [])
    .map((b, i) => ({ ...b, i }))
    .filter(b => b.name)
    .sort((a, b) => Math.hypot(...a.points[0]) - Math.hypot(...b.points[0]))

  const renderBuildings = () => {
    const needle = q.value.trim().toLowerCase()
    const hits = named.filter(b => b.name.toLowerCase().includes(needle)).slice(0, 35)
    $('#results').innerHTML = hits.map(b => `
      <button type="button" class="search-hit" data-building="${b.i}">
        ${icon('map-pin')}
        <span>${esc(b.name)}</span>
        <small>${Math.round(b.height ?? 10)} m</small>
      </button>`).join('') || '<p>No mapped building matches. Try a shorter name.</p>'
    icons()
  }
  q.oninput = renderBuildings
  renderBuildings()

  on('#results', e => {
    const btn = e.target.closest('[data-building]')
    if (!btn) return
    const i = Number(btn.dataset.building)
    const b = campus.buildings[i]
    if (!b) return
    modal.close()
    choose('')
    goToBuilding(i)
  })
}

// ---- AI Campus Advisor (#suggest) ----
function openAdvisorModal() {
  const prompts = campusId === 'iu-bloomington' ? quickPrompts : [
    { label: 'Cool walkways', prompt: 'Shade campus walkways during a heatwave with $120k.' },
    { label: 'Manage runoff', prompt: 'Reduce storm runoff with $110k.' },
    { label: 'Generate power', prompt: 'Maximize solar energy with $160k and keep parking.' },
    { label: 'Protect pollinators', prompt: 'Create native pollinator habitat with $100k.' },
  ]
  const chips = prompts.map((qp, i) => `
    <button type="button" class="chip-btn" data-prompt="${i}">${esc(qp.label)}</button>`).join('')

  openDialog('AI Campus Advisor', `
    <p>Describe your goal and budget. Local rules check sites. Match your goal to a plan with MiniLM or draft a discussion question with SmolLM2.</p>
    <div class="prompt-chips" id="advisorChips">${chips}</div>
    <textarea id="advisorBrief" placeholder="Example: Shade campus walkways during a heatwave with $120k." aria-label="Sustainability design brief"></textarea>
    <small id="advisorNote">Free local AI · First download uses 22 MB for the runtime, plus 23 MB for matching or 185 MB for questions.</small>
    <details class="ai-ethics">
      <summary>Model transparency &amp; limits</summary>
      <ul>
        <li><strong>Deterministic math:</strong> Site selection, budget totals, and shade minutes come from deterministic solar-geometry and Dijkstra routing math, never generated or hallucinated numbers.</li>
        <li><strong>Local on-device AI:</strong> Xenova/all-MiniLM-L6-v2 (goal matching) and HuggingFaceTB/SmolLM2-135M-Instruct (discussion questions) execute 100% locally in WebAssembly/ONNX in the browser; no prompts are sent to external AI servers. Static model files download once from Hugging Face.</li>
        <li><strong>Question guardrails:</strong> Drafted discussion questions receive only the plan’s intervention types and goal category, never your raw brief or campus location, and strip digits, dollar figures, and links.</li>
        <li><strong>Limitations:</strong> Building heights and unmapped trees are proxy estimates, and utilities, soil, and accessibility are unchecked. Physical route checks are required before spending grant money.</li>
      </ul>
    </details>
    <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:8px">
      <button type="button" class="outline" id="aiMatch">${icon('sparkles')}<span>Match my goal</span></button>
      <button type="button" id="advisorRun" class="primary">Generate plans</button>
    </div>
    <p role="status" id="matchResult" hidden></p>
    <div id="advisorWeatherNotice" class="status-msg ok" hidden></div>
    <div id="advisorResults" class="strategy-grid"></div>
  `, { wide: true })

  const briefEl = $('#advisorBrief')
  const outEl = $('#advisorResults')
  const wNotice = $('#advisorWeatherNotice')

  const reviewer = createReviewer()
  modal.addEventListener('close', reviewer.stop, { once: true })
  let goal
  let currentStrategies = []
  let currentWeatherOverride = null
  let currentEffectiveBudget = activeBudget()

  function renderStrategies(list) {
    outEl.innerHTML = list.map((s, idx) => {
      const d = s.deltaMetrics ?? {}
      const totalIfApplied = calc(items).spent + (d.spent ?? 0)
      const needsBudgetRaise = totalIfApplied > activeBudget()
      return `
        <article class="strategy-card" data-strat="${idx}">
          <div class="strategy-top">
            <span class="strategy-badge" style="border:1px solid ${esc(s.previewColor || '#2e8b67')}33">${esc(s.badge)}</span>
            <strong class="strategy-name">${esc(s.name)}</strong>
            <small style="margin-left:auto">${s.additions.length} sites · ${money(d.spent ?? 0)}</small>
          </div>
          ${!s.additions.length ? '<p>No sites fit the remaining budget and placement rules. Raise the budget or remove existing improvements.</p>' : `
          <p style="margin:0;color:var(--ink);font-weight:560">${esc(s.summary)}</p>
          <p class="strategy-rationale">${esc(s.rationale)}</p>
          <div class="strategy-delta">
            <span>${Number(d.coolingF ?? 0) >= 0.05 ? `${formatCooling(d.coolingF)} cool` : `+${fmt(d.shade ?? 0)} m² shade`}</span>
            <span>+${money(d.savings ?? 0)}/yr</span>
            <span>+${fmt(d.energy ?? 0)} kWh</span>
            <span>+${fmt(d.water ?? 0)} gal</span>
            <span>+${Math.round(d.score ?? 0)} score</span>
          </div>
          ${needsBudgetRaise ? `<small style="color:var(--amber-ink)">Raises plan budget cap to ${money(Math.max(currentEffectiveBudget, totalIfApplied))} to fit this brief.</small>` : ''}
          <small data-review-result="${idx}" role="status" hidden></small>
          <div class="strategy-actions" style="flex-wrap:wrap">
            <button type="button" class="outline" data-review="${idx}" style="margin-right:auto">${icon('sparkles')}<span>Draft question</span></button>
            <button type="button" class="outline" data-preview="${idx}">${icon('eye')}<span>Preview on 3D Map</span></button>
            <button type="button" class="primary" data-apply="${idx}">Apply</button>
          </div>
          `}
        </article>`
    }).join('')
    icons()
  }

  function runAdvisor() {
    reviewer.stop()
    $('#matchResult').hidden = true
    $('#aiMatch').disabled = false
    const text = briefEl.value.trim() || prompts[0].prompt
    const res = generateStrategies(text, items, campus, {
      year,
      hour,
      weather,
      maxBudget: activeBudget(),
    })
    goal = res.parsed.goal
    currentStrategies = res.strategies
    currentWeatherOverride = res.weatherOverride
    currentEffectiveBudget = res.effectiveBudget ?? activeBudget()

    if (res.weatherOverride && res.weatherOverride !== weather) {
      wNotice.hidden = false
      wNotice.textContent = `Previewing or applying a plan changes the weather to ${getWeather(res.weatherOverride).label}.`
    } else {
      wNotice.hidden = true
    }

    renderStrategies(currentStrategies)
  }

  on('#advisorChips', e => {
    const btn = e.target.closest('[data-prompt]')
    if (!btn) return
    briefEl.value = prompts[Number(btn.dataset.prompt)].prompt
    runAdvisor()
  })

  on('#advisorRun', runAdvisor)

  function setBusy(busy) {
    $('#aiMatch').disabled = busy
    outEl.querySelectorAll('[data-review]').forEach(btn => { btn.disabled = busy })
  }
  on('#aiMatch', () => {
    runAdvisor()
    const output = $('#matchResult')
    output.hidden = false
    const brief = briefEl.value.trim() || prompts[0].prompt
    reviewer.ask([brief.slice(0, 600), ...goals.map(g => g[2])], (message, done = false) => {
      output.textContent = Array.isArray(message) ? matchPlan(message, currentStrategies) : message
      setBusy(!done)
    })
  })
  briefEl.onkeydown = e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      runAdvisor()
    }
  }

  on('#advisorResults', e => {
    const review = e.target.closest('[data-review]')
    if (review) {
      const idx = Number(review.dataset.review)
      const output = outEl.querySelector(`[data-review-result="${idx}"]`)
      output.hidden = false
      reviewer.ask(reviewPrompt(currentStrategies[idx], goal), (message, done = false) => {
        output.textContent = message
        setBusy(!done)
      })
      return
    }
    const pBtn = e.target.closest('[data-preview]')
    if (pBtn) {
      const idx = Number(pBtn.dataset.preview)
      startPreview(currentStrategies, idx, currentWeatherOverride, currentEffectiveBudget)
      return
    }
    const aBtn = e.target.closest('[data-apply]')
    if (aBtn) {
      const strat = currentStrategies[Number(aBtn.dataset.apply)]
      if (!strat) return
      if (currentWeatherOverride && weatherList.some(w => w.id === currentWeatherOverride)) {
        weather = currentWeatherOverride
      }
      const needed = calc(items).spent + (strat.deltaMetrics?.spent ?? 0)
      const nextBudget = needed > activeBudget() ? Math.max(currentEffectiveBudget, needed) : undefined
      modal.close()
      clearPreview()
      commit([...items, ...strat.additions], { nextBudget })
      say(`Applied ${strat.name} · Undo to revert`)
    }
  })

  briefEl.value = prompts[0].prompt
  runAdvisor()
}

function stormStudy(depth, tank) {
  const options = [{ shortName: 'Sealed', rainCapture: 0 }, ...variantsByTool.paving]
  return `<p>One 100 m² path · ${depth} mm of rain · ${fmt(tank)} L empty tank</p>
    <table><thead><tr><th>Surface</th><th>Retained</th><th>Stored</th><th>Overflow</th></tr></thead>
    <tbody>${options.map(v => {
      const b = waterBalance(100, depth, v.rainCapture, tank)
      return `<tr><td>${esc(v.shortName)} (${Math.round(v.rainCapture * 100)}%)</td>${[b.retained,b.stored,b.overflow].map(n => `<td>${fmt(n)} L</td>`).join('')}</tr>`
    }).join('')}</tbody></table>
    <p>1 mm over 1 m² gives 1 litre. Each surface retains the assumed fraction shown. The rest drains to the tank. This separate experiment excludes soil saturation and pipe limits and does not change the plan totals.</p>`
}

// ---- Export / Board Proposal (#export) ----
function openExportModal() {
  const base = calc([])
  const cur = calc(items)
  const traj = trajectory(items, hour, campus, simOpts())
  const chartSvg = renderTrajectoryChart(traj, { id: 'modal-traj' })
  const boq = buildBoqRows()
  const boqTable = boq.length
    ? `<table><thead><tr><th>Intervention</th><th>Variant</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>${boq.map(r => `<tr><td>${esc(r.label)}</td><td>${esc(r.variant)}</td><td>${r.qty}</td><td>${money(r.unitCost)}</td><td>${money(r.qty * r.unitCost)}</td></tr>`).join('')}</tbody></table>`
    : '<p>No interventions placed yet.</p>'

  openDialog('All numbers and plan files', `
    <p>${esc(planName)} · ${esc(campus?.name || '')} · Year ${year} · ${formatHour(hour)}. Values are planning estimates.</p>
    <div class="chart-frame">${chartSvg}</div>
    <h3>Comparison vs. original campus</h3>
    ${compareTable(base, cur)}
    <h3>Bill of quantities</h3>
    ${boqTable}
    <div class="export-actions">
      <button type="button" id="printPdf" class="primary">${icon('file-down')}<span>Print these numbers</span></button>
      <button type="button" id="downloadJson" class="outline">${icon('download')}<span>Download JSON</span></button>
      <button type="button" id="importJsonBtn" class="outline">${icon('upload')}<span>Import JSON</span></button>
      <input type="file" id="importJsonFile" accept=".json,application/json" hidden>
    </div>
    <div id="importStatus" class="status-msg" hidden></div>
    <h3>Stormwater experiment</h3>
    <label for="depthMM">Storm depth (mm)</label>
    <input id="depthMM" type="range" min="0" max="100" step="5" value="25">
    <label for="tankL">Tank capacity (litres)</label>
    <input id="tankL" type="range" min="0" max="5000" step="250" value="750">
    <div id="stormTable" aria-live="polite">${stormStudy(25, 750)}</div>
    <p style="font-size:11px;margin-top:12px">Campus footprints © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL 1.0).</p>
  `, { wide: true })

  $('#depthMM').oninput = $('#tankL').oninput = () => {
    $('#stormTable').innerHTML = stormStudy(+$('#depthMM').value, +$('#tankL').value)
  }
  on('#printPdf', () => {
    const printSvg = renderTrajectoryChart(traj, { id: 'print-traj' })
    $('#printSheet').innerHTML = `
      <h1>EcoTwin numbers · ${esc(planName)}</h1>
      <div class="print-meta">${esc(campus?.name || '')} · Year ${year} · ${formatHour(hour)} · Amount requested up to ${money(activeBudget())}</div>
      <div class="print-kpis">
        <div class="print-kpi"><small>Peak cooling</small><strong>${formatCooling(cur.coolingF).replace('°F', ' °F')}</strong></div>
        <div class="print-kpi"><small>Campus score</small><strong>${Math.round(cur.score)} / 100</strong></div>
        <div class="print-kpi"><small>Annual savings</small><strong>${money(cur.savings)}/yr</strong></div>
        <div class="print-kpi"><small>CO₂ avoided</small><strong>${fmt(cur.carbon)} kg/yr</strong></div>
      </div>
      <h2>20-year savings, investment &amp; CO₂ trajectory</h2>
      <div class="chart-frame">${printSvg}</div>
      <h2>Impact vs. original campus</h2>
      ${compareTable(base, cur)}
      <h2>Bill of quantities</h2>
      ${boqTable}
      <h2>Stormwater experiment</h2>
      ${stormStudy(+$('#depthMM').value, +$('#tankL').value)}
      <h2>Documented assumptions</h2>
      <ul>${assumptionsFor(campus).map(a => `<li>${esc(a)}</li>`).join('')}</ul>
      <p style="font-size:10.5px;color:#4c6258;margin-top:16px">Illustrative proxy estimates; field verification required. Campus geometry © OpenStreetMap contributors (ODbL 1.0) · openstreetmap.org/copyright</p>
    `
    window.print()
  })

  on('#downloadJson', () => {
    const payload = {
      schema: 'ecotwin-plan-v2',
      name: planName,
      campusId,
      campusName: campus?.name,
      center: campus?.center,
      from: walk?.from,
      to: walk?.to,
      budget: activeBudget(),
      year,
      hour,
      weather,
      items,
      estimates: cur,
      trajectory: traj,
      assumptions: assumptionsFor(campus),
      source: '© OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright',
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `EcoTwin-${campusId}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  })

  const fileInput = $('#importJsonFile')
  const importStatus = $('#importStatus')
  on('#importJsonBtn', () => fileInput.click())
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0]
    if (!file) return
    importStatus.hidden = false
    try {
      const parsed = JSON.parse(await file.text())
      if (!parsed || !Array.isArray(parsed.items)) {
        throw new Error('File does not contain a valid EcoTwin "items" array.')
      }
      const nextCap = Number.isFinite(parsed.budget) ? parsed.budget : activeBudget()
      const accepted = []
      let rejected = 0
      for (const raw of parsed.items) {
        if (!raw || !getTool(raw.type) || !Number.isFinite(raw.x) || !Number.isFinite(raw.z)) {
          rejected++
          continue
        }
        const cand = {
          id: raw.id || crypto.randomUUID(),
          type: raw.type,
          variant: raw.variant ?? getTool(raw.type)?.defaultVariant ?? undefined,
          x: raw.x,
          z: raw.z,
          building: raw.building ?? null,
        }
        if (!parseValidateResult(validate(accepted, cand, campus, nextCap))) {
          accepted.push(cand)
        } else {
          rejected++
        }
      }
      if (!accepted.length && parsed.items.length > 0) {
        throw new Error('None of the imported items fit the currently loaded campus map or budget.')
      }
      if (parsed.name) planName = String(parsed.name).slice(0, 48)
      if (Number.isFinite(parsed.year)) year = Math.max(0, Math.min(20, parsed.year))
      if (Number.isFinite(parsed.hour)) hour = Math.max(8, Math.min(18, parsed.hour))
      if (parsed.weather && weatherList.some(w => w.id === parsed.weather)) weather = parsed.weather
      customBudget = Number.isFinite(parsed.budget) ? parsed.budget : null
      commit(accepted)
      importStatus.className = 'status-msg ok'
      importStatus.textContent = `Imported ${accepted.length} placement${accepted.length === 1 ? '' : 's'}${rejected ? ` (${rejected} skipped)` : ''}.`
    } catch (err) {
      importStatus.className = 'status-msg error'
      importStatus.textContent = `Import failed: ${err?.message || 'Invalid JSON file.'}`
    } finally {
      fileInput.value = ''
    }
  }
}

// ---- Plan Options (#options) + Optional BYOK AI Endpoint ----
function openOptionsModal() {
  openDialog('Plan options', `
    <label>Plan name
      <input type="text" id="newName" maxlength="40" value="${esc(planName)}">
    </label>
    ${optionRow('optRename', 'Save name', 'pencil')}
    ${optionRow('optLabels', labels ? 'Hide landmark labels' : 'Show landmark labels', 'eye')}
    ${optionRow('optLiving', living ? 'Pause living campus motion' : 'Enable living campus motion', 'wind')}
    ${optionRow('optClear', 'Remove everything I placed', 'trash-2')}

    <div class="byok-box">
      <h3>On-device AI</h3>
      <p>MiniLM reads your brief to identify a goal. EcoTwin then ranks plans by that measurement. SmolLM2 drafts discussion questions using the selected improvements. Your browser downloads the models from Hugging Face on first use. Your brief stays on this device. Check AI drafts before use.</p>
    </div>
  `)

  on('#optRename', () => {
    planName = $('#newName').value.trim() || planName
    modal.close()
    sync()
  })
  on('#optLabels', () => { labels = !labels; modal.close(); sync() })
  on('#optLiving', () => { living = !living; modal.close(); sync() })
  on('#optClear', () => {
    commit([])
    modal.close()
    say('Plan cleared. Undo brings it back.')
  })
}

// ---- Simulation Time Modal (#year) ----
function openTimeModal() {
  openDialog('Year, time and weather', `
    <p>Trees grow, so shade changes with the year. Shadows move with the clock.</p>
    <label>Years after planting: <strong id="yrOut">${year}</strong>
      <input type="range" id="yearsRange" min="0" max="20" step="1" value="${year}">
    </label>
    <label>Time of day: <strong id="hrOut">${formatHour(hour)}</strong>
      <input type="range" id="hoursRange" min="8" max="18" step="0.5" value="${hour}">
    </label>
    <label>Weather
      <select id="timeWeather">${weatherList.map(w => `<option value="${esc(w.id)}" ${w.id === weather ? 'selected' : ''}>${esc(weatherShortLabels[w.id])} (${hotDays[w.id].tempF}°F)</option>`).join('')}</select>
    </label>
    <footer>
      <button type="button" id="timePlay" class="outline">${icon(sunPlay ? 'pause' : 'play')}<span>${sunPlay ? 'Pause sweep' : 'Play sun sweep'}</span></button>
      <button type="button" id="timeDone" class="primary">Done</button>
    </footer>
  `)
  $('#yearsRange').oninput = e => {
    year = Number(e.target.value)
    $('#yrOut').textContent = String(year)
    sync()
  }
  $('#hoursRange').oninput = e => {
    hour = Number(e.target.value)
    $('#hrOut').textContent = formatHour(hour)
    sync()
  }
  $('#timeWeather').onchange = e => {
    weather = e.target.value
    sync()
  }
  on('#timePlay', () => {
    toggleSunPlay()
    $('#timePlay').innerHTML = `${icon(sunPlay ? 'pause' : 'play')}<span>${sunPlay ? 'Pause sweep' : 'Play sun sweep'}</span>`
    icons()
  })
  on('#timeDone', () => modal.close())
}

// ---- Getting Around ----
function setMode(next) {
  stopTour()
  if (next === 'compare') return openSplit()
  if (next === 'explore') activeTool = ''
  if (splitRatio !== null) return closeSplit(next)
  mode = next
  sync()
}

function setLayer(id, from) {
  reveal($('#map'), from?.getBoundingClientRect(), () => { layer = id; sync() })
}

function setRail(open) {
  railOpen = open
  document.documentElement.classList.toggle('rail-closed', !open)
  map?.setRail?.(open)
  const btn = $('#railToggle')
  btn.setAttribute('aria-expanded', String(open))
  btn.title = open ? 'Hide plan panel' : 'Show plan panel'
  btn.setAttribute('aria-label', btn.title)
  sidebar.inert = !open && innerWidth > 960
}

function setPane(id) {
  const placed = id === 'placed'
  if ($('#panePlaced').hidden === !placed) return
  $('#panePlaced').hidden = !placed
  $('#paneImpact').hidden = placed
  for (const b of $('#paneTabs').querySelectorAll('[data-pane]')) {
    const active = b.dataset.pane === id
    b.classList.toggle('on', active)
    b.setAttribute('aria-selected', String(active))
    b.tabIndex = active ? 0 : -1
  }
  glide($('#paneTabs'))
  slideIn($(placed ? '#panePlaced' : '#paneImpact'), placed ? 1 : -1)
}

let seenTheta = null
function handleView() {
  const v = map?.view?.()
  if (!v) return
  minimap?.draw(v)
  if (v.theta !== seenTheta) {
    seenTheta = v.theta
    $('#rotate').style.setProperty('--heading', `${v.theta}rad`)
  }
}

function goToBuilding(i, turn = 0.35) {
  const b = campus?.buildings?.[i]
  if (!b) return
  const [cx, cz] = centroid(b.points)
  if (splitRatio !== null) { stopSplit(); setSplit(null) }
  choose('')
  map?.focus?.(cx, cz, 1.9, turn)
  handlePick({ building: i, x: cx, z: cz })
}

function landmarkStops() {
  const seen = new Set()
  return (map?.landmarks ?? [])
    .filter(l => !seen.has(l.name) && seen.add(l.name))
    .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
    .slice(0, 9)
}

function startTour() {
  const stops = landmarkStops().slice(0, 6)
  if (!stops.length || tour) return
  closeDetail()
  $('#tourStop').textContent = 'Stop tour'
  const wasOpen = railOpen
  setRail(false)
  $('main').classList.add('cinema')
  $('#captionBars').innerHTML = stops.map(() => '<i></i>').join('')
  $('#caption').hidden = false
  tour = { timer: 0, wasOpen }
  const visit = n => {
    if (!tour) return
    if (n === stops.length) return stopTour()
    const s = stops[n]
    const b = campus.buildings[s.i]
    const name = $('#captionName')
    name.textContent = s.name
    if (!calm()) name.animate([
      { clipPath: 'inset(0 100% 0 0)', transform: 'translateX(-14px)' },
      { clipPath: 'inset(0 -2% 0 0)', transform: 'none' },
    ], { duration: 900, delay: n ? 500 : 900, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' })
    $('#captionMeta').textContent = `About ${Math.round(b.height ?? 10)} m tall`
    ;[...$('#captionBars').children].forEach((el, i) => { el.className = i < n ? 'done' : i === n ? 'now' : '' })
    map.focus(s.x, s.z, 2.1, 0.7)
    map.highlight(s.i)
    map.orbit(0.11)
    tour.timer = setTimeout(() => visit(n + 1), 5600)
  }
  visit(0)
  $('#tourStop').focus({ preventScroll: true })
}

function stopTour() {
  stopStroll()
  closeHello()
  if (!tour) return
  const { timer, wasOpen } = tour
  clearTimeout(timer)
  tour = null
  map?.orbit(0)
  map?.highlight(null)
  $('main').classList.remove('cinema')
  $('#caption').hidden = true
  setRail(wasOpen)
}

// First visit: say what this is for before showing any controls.
function openHello() {
  if (!walk) return
  setRail(false)
  $('main').classList.add('cinema')
  $('#hello').hidden = false
}
function closeHello() {
  if ($('#hello').hidden) return
  $('#hello').hidden = true
  $('main').classList.remove('cinema')
  setRail(true)
  try { localStorage.setItem('ecotwin-welcomed', '1') } catch {}
}

function startCoach() {
  stopTour()
  if (modal.open) modal.close()
  if (splitRatio !== null) { stopSplit(); setSplit(null) }
  if (!railOpen) setRail(true)
  const look = m => () => { if (mode !== m) { mode = m; activeTool = ''; sync() } }
  coach.start([
    { target: '.ends', before: look('explore'), title: 'Choose your walk', text: 'Set where you start and where class is. EcoTwin finds the real walking route on mapped paths.' },
    { target: '#verdict', title: 'See how much sun you get', text: 'Orange stretches are in full sun and teal stretches are shaded, worked out from building heights, trees and the sun.' },
    { target: '#places', before: look('explore'), title: 'Feel it', text: 'Walk it follows a student along the route. Pick a class time to see how the shade moves.' },
    { target: '#fixes', title: 'Fix it', text: 'EcoTwin tests spots along the whole walk and picks the ones that block the most sun for the money. You can also place things yourself in Fix.' },
    { target: '.budget-block', title: 'Spend a real grant', text: 'The amount comes from a real fund when we know one. Edit it, and the price of each item, at any time.' },
    { target: '#export', title: 'Take it to your school', text: 'Your plan becomes a grant request with a map, a budget and the gaps you still need to fill in.' },
  ], () => { mode = 'explore'; sync() })
}

function openHelp() {
  const keys = [
    ['Ctrl K', 'Find a building or action'], ['W A S D', 'Fly across campus'], ['Q E', 'Turn the view'],
    ['+ −', 'Zoom'], ['0', 'Reset the camera'], ['1–7', 'Pick a tool'], ['I', 'Inspect'], ['Esc', 'Step back'],
  ]
  openDialog('Getting around', `
    <dl class="keys">${keys.map(([k, t]) => `<div><dt>${k.split(' ').map(x => `<kbd>${x}</kbd>`).join('')}</dt><dd>${t}</dd></div>`).join('')}</dl>
    <p>With a mouse, drag to pan, scroll to zoom and right-drag to turn. On a touchscreen, use two fingers to zoom and turn.</p>
    <footer>
      <button type="button" id="helpCoach" class="outline">Replay walkthrough</button>
      <button type="button" id="helpTour" class="primary">Fly the tour</button>
    </footer>`)
  on('#helpCoach', startCoach)
  on('#helpTour', () => { modal.close(); startTour() })
}

function paletteEntries() {
  const list = [
    { label: 'Walk my route', also: 'student play', kind: 'Walk', icon: 'footprints', suggest: true, run: startStroll },
    { label: 'Change where I start', also: 'from dorm home', kind: 'Walk', icon: 'circle', suggest: true, run: () => pickPlace('from') },
    { label: 'Change where class is', also: 'to destination', kind: 'Walk', icon: 'map-pin', suggest: true, run: () => pickPlace('to') },
    { label: 'Plant trees for me', also: 'best spots optimize fix', kind: 'Fix', icon: 'tree-deciduous', suggest: true, run: () => autoFix(['tree']) },
    { label: 'Hang shade sails for me', also: 'best spots optimize fix', kind: 'Fix', icon: 'tent', run: () => autoFix(['sail']) },
    { label: 'Edit money and prices', also: 'budget cost fund grant', kind: 'Money', icon: 'wallet', suggest: true, run: openMoney },
    { label: 'Write the proposal', also: 'grant export pdf print share', kind: 'Proposal', icon: 'file-pen-line', suggest: true, run: openProposal },
    { label: 'Fly the landmark tour', kind: 'Tour', icon: 'plane', run: startTour },
    { label: 'Show the heat map', also: 'layer temperature hot', kind: 'Layer', icon: 'thermometer', run: () => setLayer('heat') },
    { label: 'Show shade', also: 'layer shadow', kind: 'Layer', icon: 'tree-deciduous', run: () => setLayer('shade') },
    { label: 'Show the plain campus', also: 'layer normal', kind: 'Layer', icon: 'layers', run: () => setLayer('normal') },
    { label: 'Compare before and after', also: 'split curtain', kind: 'Mode', icon: 'columns-2', suggest: true, run: openSplit },
    { label: 'Plan the whole campus with the advisor', also: 'ai suggest strategy solar water', kind: 'Plan', icon: 'sparkles', run: openAdvisorModal },
    { label: 'All numbers and plan files', also: 'json report import export storm', kind: 'Plan', icon: 'download', run: openExportModal },
    { label: 'Change year or time', also: 'simulation sun', kind: 'Time', icon: 'sun', run: openTimeModal },
    { label: 'Switch campus', also: 'school university import', kind: 'Campus', icon: 'globe', suggest: true, run: openSearchModal },
    { label: 'Plan options', also: 'rename reset clear labels', kind: 'Plan', icon: 'pencil', run: openOptionsModal },
    { label: 'Reset the camera', also: 'home view', kind: 'View', icon: 'scan', run: () => $('#home').click() },
    { label: 'Show or hide the plan panel', also: 'sidebar', kind: 'View', icon: 'chevron-left', run: () => (innerWidth > 960 ? setRail(!railOpen) : $('#mobile').click()) },
    { label: 'Shortcuts and walkthrough', also: 'help keyboard', kind: 'Help', icon: 'keyboard', suggest: true, run: openHelp },
    ...tools.map(t => ({ label: `Place ${t.label.toLowerCase()}`, also: t.shortLabel, kind: shortMoney(t.cost), icon: 'plus', boost: 1, run: () => choose(t.id ?? t.type) })),
    ...weatherList.map(w => ({ label: `Weather: ${weatherShortLabels[w.id]}`, kind: `${hotDays[w.id].tempF}°F`, icon: 'cloud-rain', run: () => reveal($('#map'), null, () => { weather = w.id; sync() }) })),
  ]
  const seen = new Set()
  const known = new Set((map?.landmarks ?? []).map(l => l.name))
  campus?.buildings?.forEach((b, i) => {
    if (!b.name || seen.has(b.name)) return
    seen.add(b.name)
    const [x, z] = centroid(b.points)
    list.push({ label: b.name, kind: 'Building', icon: 'map-pin', boost: known.has(b.name) ? 3 : 0, building: i, x, z, run: () => { mode = 'explore'; goToBuilding(i, 0) } })
  })
  return list
}

// ---- Sun Sweep Loop ----
function stepSun(ts) {
  if (!sunPlay) return
  if (!sunLastTs) sunLastTs = ts
  const dt = Math.min(0.1, (ts - sunLastTs) / 1000)
  sunLastTs = ts
  hour += dt * 1.65 * sunDir
  if (hour >= 18) { hour = 18; sunDir = -1 }
  else if (hour <= 8) { hour = 8; sunDir = 1 }
  $('#hour').value = String(hour)
  $('#clock').textContent = formatHour(hour)
  map?.update({ hour, sunPlay: true })
  if (Math.abs(hour - sunMetricTick) >= 0.5) {
    sunMetricTick = hour
    renderReadouts(calc(items))
    if (layer === 'shade') {
      $('#legend').textContent = `Shadows at ${formatHour(hour)}, year ${year}`
    }
  }
  sunRaf = requestAnimationFrame(stepSun)
}

function toggleSunPlay() {
  sunPlay = !sunPlay
  cancelAnimationFrame(sunRaf)
  sunLastTs = 0
  sunMetricTick = hour
  sync()
  if (sunPlay) sunRaf = requestAnimationFrame(stepSun)
}

// ---- Split-Screen Curtain Pointer + Keyboard Controls ----
function bindSplitCurtain() {
  const handle = $('#splitHandle')
  let dragging = false

  function ratioFromClientX(clientX) {
    const rect = splitCurtain.getBoundingClientRect()
    if (!rect.width) return 0.5
    return (clientX - rect.left) / rect.width
  }

  handle.addEventListener('pointerdown', e => {
    dragging = true
    stopSplit()
    handle.setPointerCapture(e.pointerId)
    e.stopPropagation()
  })
  handle.addEventListener('pointermove', e => {
    if (!dragging) return
    e.stopPropagation()
    const raw = ratioFromClientX(e.clientX)
    splitRatio = Math.max(splitMin(), Math.min(0.92, raw))
    map?.setSplit?.(splitRatio)
    renderSplitUI()
  })
  const stopDrag = e => {
    if (!dragging) return
    dragging = false
    try { handle.releasePointerCapture(e.pointerId) } catch {}
    e.stopPropagation()
  }
  handle.addEventListener('pointerup', stopDrag)
  handle.addEventListener('pointercancel', stopDrag)

  handle.addEventListener('keydown', e => {
    if (splitRatio === null) return
    const step = e.shiftKey ? 0.1 : 0.05
    const minR = splitMin()
    if (e.key === 'ArrowLeft') { e.preventDefault(); setSplit(Math.max(minR, splitRatio - step)) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setSplit(Math.min(0.92, splitRatio + step)) }
    else if (e.key === 'Home') { e.preventDefault(); setSplit(minR) }
    else if (e.key === 'End') { e.preventDefault(); setSplit(0.92) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSplit() }
  })

  handle.addEventListener('dblclick', () => {
    setSplit(splitMid())
  })

  on('#splitReport', openProposal)
  on('#splitClose', () => closeSplit())
}

// ---- Wire Events ----
function bindEvents() {
  on('#tools', e => {
    const btn = e.target.closest('button[data-id]')
    if (!btn || btn.disabled) return
    const id = btn.dataset.id
    choose(activeTool === id ? '' : id)
  })

  on('#variants', e => {
    const btn = e.target.closest('button[data-variant]')
    if (!btn || !activeTool) return
    selectedVariant[activeTool] = btn.dataset.variant
    sync()
  })

  on('#layers', e => {
    const btn = e.target.closest('button[data-id]')
    if (!btn) return
    if (btn.dataset.id !== layer) setLayer(btn.dataset.id, btn)
  })

  on('#weather', e => {
    const btn = e.target.closest('button[data-id]')
    if (!btn) return
    if (btn.dataset.id === weather) return
    reveal($('#map'), btn.getBoundingClientRect(), () => { weather = btn.dataset.id; sync() })
  })

  on('#mobile', () => {
    const open = sidebar.classList.toggle('open')
    $('#mobile').setAttribute('aria-expanded', String(open))
  })

  on('#undo', () => applyUndoRedo(history, future))
  on('#redo', () => applyUndoRedo(future, history))
  on('#plus', () => map?.zoom?.(1.35))
  on('#minus', () => map?.zoom?.(1 / 1.35))
  on('#rotate', () => map?.rotate?.())
  on('#home', () => { closeDetail(); map?.reset?.() })
  on('#livingToggle', () => {
    living = !living
    sync()
    say(living ? 'Living campus motion on' : 'Living campus motion paused')
  })

  on('#sunPlay', toggleSunPlay)
  $('#hour').oninput = e => {
    hour = Number(e.target.value)
    if (sunPlay) toggleSunPlay()
    else sync()
  }
  on('#year', openTimeModal)

  on('#placed', e => {
    const btn = e.target.closest('button[data-id]')
    if (!btn) return
    const type = btn.dataset.id
    const list = items.filter(x => x.type === type)
    const t = getTool(type)
    openDialog(t?.label || type, `
      <p>Select a placement to inspect or remove it.</p>
      ${list.map((x, i) => {
        const bName = x.building != null ? campus?.buildings?.[x.building]?.name : ''
        const vName = getVariant(type, x.variant)?.shortName
        const label = `${bName || `${t?.label || type} ${i + 1}`}${vName ? ` · ${vName}` : ''}`
        return optionRow(`loc${i}`, esc(label), 'map-pinned')
      }).join('')}
    `)
    list.forEach((x, i) => on(`#loc${i}`, () => {
      modal.close()
      choose('')
      map?.focus?.(x.x, x.z, 1.8)
      handlePick({ ...x, itemId: x.id })
    }))
  })

  on('#info', () => openDialog('How this is worked out', `
    <p><b>Your route</b> is the shortest walk on mapped paths and streets, at 80 meters a minute. <b>Sun minutes</b> check every 3 meters of it. If a building or tree stands between you and the sun at that hour, that spot is shaded. The sun is placed for August 30, clock time on your campus.</p>
    <p><b>Feels like</b> uses the National Weather Service heat index. The Weather Service says full sun can add up to 15°F, so the number shown is an upper estimate.</p>
    <p><b>Plant trees for me</b> tests spots along the whole walk at four class times. It keeps adding the one that blocks the most sun per dollar until the money or the useful spots run out.</p>
    <p>Building heights and many existing trees on the map are estimates. Walk the route and check before you submit anything.</p>
    <h3>Other numbers</h3>
    <p><a href="/model.md" target="_blank" rel="noopener">Read the calculations and source data ↗</a></p>
    ${assumptionsFor(campus).map(a => `<p>${esc(a)}</p>`).join('')}
    <p>All metrics are illustrative scenario proxies relative to the original campus. Heights and landscaping include approximations. Verify engineering conditions in the field.</p>
    <h3>Data &amp; model attribution</h3>
    <ul class="info-list">
      <li><strong>Campus geometry:</strong> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors (ODbL 1.0)</a>.</li>
      <li><strong>Building heights:</strong> USGS 3DEP height estimates where available, plus level-based approximations.</li>
      <li><strong>Heat index:</strong> National Weather Service Heat Index.</li>
      <li><strong>On-device AI models:</strong> <a href="https://huggingface.co/Xenova/all-MiniLM-L6-v2" target="_blank" rel="noopener">Xenova/all-MiniLM-L6-v2</a> (goal matching) and <a href="https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct" target="_blank" rel="noopener">HuggingFaceTB/SmolLM2-135M-Instruct</a> (discussion questions), run locally in WebAssembly/ONNX.</li>
    </ul>
    <h3>AI-assisted development disclosure</h3>
    <p>Significant AI assistance was used to build EcoTwin. Coding agents generated and revised application code, visual design, data processing, tests, documentation, and the walkthrough. Disclosed here for transparency; anyone entering a competition should describe their own contributions and check the event’s permitted build period.</p>
  `))

  on('#fromBtn', () => pickPlace('from'))
  on('#toBtn', () => pickPlace('to'))
  on('#swapBtn', () => walk && setWalk(walk.to, walk.from, { frame: false }))
  on('#fixTrees', () => autoFix(['tree']))
  on('#fixSails', () => autoFix(['sail']))
  on('#aiAdvisorBtn', openAdvisorModal)
  on('#moneyBtn', openMoney)
  on('#walkGo', startStroll)
  on('#captionGo', () => {
    const write = $('#captionGo').textContent.startsWith('Write')
    stopStroll()
    if (write) openProposal()
    else autoFix(['tree'])
  })
  on('#hotList', e => {
    const b = e.target.closest('[data-hot]')
    if (!b) return
    const h = hot[Number(b.dataset.hot)].walk
    setWalk(h.from, h.to)
  })
  on('#hours', e => { const b = e.target.closest('[data-hour]'); if (b) { if (sunPlay) toggleSunPlay(); hour = Number(b.dataset.hour); sync() } })
  on('#years', e => { const b = e.target.closest('[data-year]'); if (b) { year = Number(b.dataset.year); sync() } })
  on('#helloWorst', () => { closeHello(); startStroll() })
  on('#helloMine', () => { closeHello(); pickPlace('from') })

  on('#modes', e => {
    const btn = e.target.closest('[data-mode]')
    if (btn) setMode(btn.dataset.mode === uiMode() && splitRatio !== null ? mode : btn.dataset.mode)
  })

  on('#previewCommit', () => {
    if (!previewState) return
    const strat = previewState.strategies[previewState.index]
    const wOver = previewState.weatherOverride
    const effBud = previewState.effectiveBudget
    clearPreview()
    if (wOver && weatherList.some(w => w.id === wOver)) weather = wOver
    const needed = calc(items).spent + (strat.deltaMetrics?.spent ?? 0)
    const nextBudget = needed > activeBudget() ? Math.max(effBud ?? needed, needed) : undefined
    commit([...items, ...strat.additions], { nextBudget })
    say(`Committed ${strat.name} · Undo to revert`)
  })
  on('#previewNext', () => {
    if (!previewState) return
    const nextIdx = (previewState.index + 1) % previewState.strategies.length
    startPreview(previewState.strategies, nextIdx, previewState.weatherOverride, previewState.effectiveBudget)
  })
  on('#previewCancel', () => {
    clearPreview()
    sync()
  })

  on('#omni', () => palette.show())
  on('#help', openHelp)
  on('#railToggle', () => setRail(!railOpen))
  on('#tourStop', () => { if (stroll && !stroll.done) endStroll(); else stopTour() })
  on('#paneTabs', e => { const b = e.target.closest('[data-pane]'); if (b) setPane(b.dataset.pane) })
  $('#paneTabs').onkeydown = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    const next = $('#tabImpact').classList.contains('on') ? 'placed' : 'impact'
    setPane(next)
    $(next === 'placed' ? '#tabPlaced' : '#tabImpact').focus()
  }
  $('#map').addEventListener('pointermove', e => {
    const box = $('main').getBoundingClientRect()
    $('#hoverName').style.translate = `${e.clientX - box.left + 14}px ${e.clientY - box.top + 16}px`
  })
  createKeyFlight(() => map, e => {
    if (modal.open || palette.open || coach.open || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.id === 'splitHandle') return true
    stopTour()
    return false
  })
  on('#search', openSearchModal)
  on('#export', openProposal)
  on('#options', openOptionsModal)

  bindSplitCurtain()

  // Close modal when clicking backdrop
  modal.addEventListener('click', e => {
    if (e.target === modal) {
      const b = modal.getBoundingClientRect()
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) {
        modal.close()
      }
    }
  })

  window.addEventListener('keydown', e => {
    const tag = e.target?.tagName
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      if (!modal.open && !coach.open) { stopTour(); palette.show() }
      return
    }
    if (palette.open || coach.open) return
    if (modal.open || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.key === 'Escape') {
      if (tour || stroll) { stopTour(); return }
      if (previewState) { clearPreview(); sync(); return }
      if (splitRatio !== null) { closeSplit(); return }
      choose('')
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      $(e.shiftKey ? '#redo' : '#undo').click()
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      $('#redo').click()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key.toLowerCase() === 'i') {
      choose('')
      return
    }
    if (e.key === '+' || e.key === '=') return map?.zoom(1.35)
    if (e.key === '-') return map?.zoom(1 / 1.35)
    if (e.key === '0') return $('#home').click()
    if (e.key === '/') { e.preventDefault(); return palette.show() }
    if (e.key === '?') return openHelp()
    const num = Number(e.key)
    if (num >= 1 && num <= tools.length && !previewState && splitRatio === null) {
      const id = tools[num - 1].id ?? tools[num - 1].type
      choose(activeTool === id ? '' : id)
    }
  })
}

async function start() {
  icons()
  try {
    campus = await loadPresetCampus('iu-bloomington')
  } catch {
    campus = await fetch(import.meta.env.BASE_URL + 'campus.json').then(r => r.json())
  }
  map = await createCampus($('#map'), {
    onPick: handlePick,
    onHover: handleHover,
    onView: handleView,
    onGrab: stopTour,
    initialCampus: campus,
  })
  indexWalks(campus)
  if (!loadSavedForCampus('iu-bloomington', campus)) {
    items = []
    walk = hot[0]?.walk ?? null
  }
  minimap = createMinimap($('#minimap'), {
    onFly: (x, z, dragging) => {
      stopTour()
      map.fly({ x, z }, dragging ? { duration: 1, lift: false } : {})
    },
  })
  minimap.setCampus(campus)
  palette = createPalette({ entries: paletteEntries, icon, icons, esc, getMap: () => map })
  coach = createCoach({ esc })
  bindEvents()
  sync()
  map.grow()
  $('#loading').hidden = true
  let welcomed = true
  try { welcomed = Boolean(localStorage.getItem('ecotwin-welcomed')) } catch {}
  if (!welcomed) openHello()
  setTimeout(() => { if (!tour && !stroll && !activeTool && walk) map.frameRoute(walk.points) }, calm() ? 0 : 3100)
}

start().catch(err => {
  console.error(err)
  $('#loading').innerHTML = '<p>Could not initialize the 3D campus. Enable WebGL and <a href="./">reload</a>.</p>'
})
