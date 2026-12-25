// A scenario calculator for campus sustainability interventions.
// All site-independent coefficients are illustrative engineering proxies, not official IU records.

export const budget = 100000

export const variantsByTool = {
  tree: [
    {
      id: 'tulip-poplar',
      name: 'Tulip Poplar',
      shortName: 'Tulip Poplar',
      note: 'Indiana state tree. Balanced 15 cm/yr crown growth and broad summer shade.',
      swatch: '#4e8a48',
      autumnSwatch: '#e6b83f',
      startRadius: 2,
      growth: 0.15,
      carbonFactor: 1,
      rainFactor: 1,
      coolFactor: 1,
      biodiversity: 6,
      embodiedCarbon: 80,
    },
    {
      id: 'swamp-white-oak',
      name: 'Swamp White Oak',
      shortName: 'White Oak',
      note: 'Hardy urban oak built for wet soils, deeper carbon storage, and wildlife habitat.',
      swatch: '#3a6f41',
      autumnSwatch: '#b97b38',
      startRadius: 2,
      growth: 0.14,
      carbonFactor: 1.18,
      rainFactor: 1.12,
      coolFactor: 1.15,
      biodiversity: 9,
      embodiedCarbon: 90,
    },
    {
      id: 'red-maple',
      name: 'Red Maple',
      shortName: 'Red Maple',
      note: 'Fast 19 cm/yr spreading crown with vivid crimson autumn foliage.',
      swatch: '#578742',
      autumnSwatch: '#c4402f',
      startRadius: 2,
      growth: 0.19,
      carbonFactor: 0.96,
      rainFactor: 1.05,
      coolFactor: 1.22,
      biodiversity: 6.5,
      embodiedCarbon: 75,
    },
  ],
  sail: [],
  solar: [],
  canopy: [],
  garden: [
    {
      id: 'prairie-blazing-star',
      name: 'Prairie Blazing Star',
      shortName: 'Blazing Star',
      note: 'Pollinator-rich native perennial basin capturing 80% of rainfall over 64 m².',
      swatch: '#b86ab6',
      rainCapture: 0.8,
      coolBoost: 0.45,
      biodiversity: 12,
      carbonPerYear: 0,
      embodiedCarbon: 420,
    },
    {
      id: 'native-sedge-bioswale',
      name: 'Native Sedge Bioswale',
      shortName: 'Sedge Swale',
      note: 'Deep-rooted sedge trench capturing 92% of storm surges with light biomass uptake.',
      swatch: '#4e8a67',
      rainCapture: 0.92,
      coolBoost: 0.52,
      biodiversity: 13.5,
      carbonPerYear: 18,
      embodiedCarbon: 480,
    },
  ],
  paving: [
    {
      id: 'indiana-limestone',
      name: 'Indiana Porous Limestone',
      shortName: 'Limestone',
      note: 'High-albedo regional stone blocks soaking 60% of runoff across 100 m².',
      swatch: '#dfd6c2',
      rainCapture: 0.6,
      albedoCool: 0.55,
      biodiversity: 2,
      embodiedCarbon: 1800,
    },
    {
      id: 'grass-grid-turfstone',
      name: 'Grass-Grid Turfstone',
      shortName: 'Turfstone',
      note: 'Cellular pavers inlaid with living turf for cooler footing and extra habitat.',
      swatch: '#7d9e64',
      rainCapture: 0.68,
      albedoCool: 0.95,
      biodiversity: 6,
      embodiedCarbon: 1550,
    },
    {
      id: 'recycled-pervious',
      name: 'Recycled Pervious Concrete',
      shortName: 'Recycled',
      note: 'Crushed-aggregate permeable mix trimming embodied carbon by ~38%.',
      swatch: '#aeb3ad',
      rainCapture: 0.64,
      albedoCool: 0.45,
      biodiversity: 2.5,
      embodiedCarbon: 1120,
    },
  ],
  greenroof: [],
}

export const tools = [
  {
    id: 'tree',
    type: 'tree',
    label: 'Shade tree',
    name: 'Shade tree',
    shortLabel: 'Tree',
    cost: 750,
    radius: 2,
    icon: '/tree.svg',
    placement: 'ground',
    summary: 'Grow a leafy canopy to shade walkways, cool air, and intercept rain.',
    description: 'Grow a leafy canopy and intercept rain.',
    unit: 'tree',
    defaultVariant: 'tulip-poplar',
    variants: variantsByTool.tree,
  },
  {
    id: 'sail',
    type: 'sail',
    label: 'Shade sail',
    name: 'Shade sail',
    shortLabel: 'Sail',
    cost: 8000,
    radius: 3.5,
    icon: '/sail.svg',
    placement: 'path',
    summary: 'Stretch a 7 m canopy over a path. Works the day it goes up, where trees cannot grow.',
    description: 'Cover 7 m of path with immediate shade.',
    unit: '7 × 7 m sail',
    defaultVariant: null,
    variants: variantsByTool.sail,
  },
  {
    id: 'solar',
    type: 'solar',
    label: 'Rooftop solar',
    name: 'Rooftop solar',
    shortLabel: 'Solar',
    cost: 24000,
    radius: Math.hypot(5, 3),
    icon: '/solar.svg',
    placement: 'roof',
    summary: 'Add a 10 kW photovoltaic array to an open mapped building roof.',
    description: 'Add a 10 kW array to an open roof.',
    unit: '10 kW array',
    defaultVariant: null,
    variants: variantsByTool.solar,
  },
  {
    id: 'canopy',
    type: 'canopy',
    label: 'Solar canopy',
    name: 'Solar canopy',
    shortLabel: 'Canopy',
    cost: 32000,
    radius: Math.hypot(9, 6),
    icon: '/canopy.svg',
    placement: 'parking',
    summary: 'Shade asphalt parking with an 18 kW solar carport without losing spaces.',
    description: 'Cover parking with an 18 kW shaded solar canopy.',
    unit: '18 kW carport',
    defaultVariant: null,
    variants: variantsByTool.canopy,
  },
  {
    id: 'garden',
    type: 'garden',
    label: 'Rain garden',
    name: 'Rain garden',
    shortLabel: 'Garden',
    cost: 6400,
    radius: Math.hypot(4, 4),
    icon: '/garden.svg',
    placement: 'ground',
    summary: 'Collect runoff and shelter pollinators in a 64 m² native planted basin.',
    description: 'Collect runoff in a 64 m² planted basin.',
    unit: '64 m² basin',
    defaultVariant: 'prairie-blazing-star',
    variants: variantsByTool.garden,
  },
  {
    id: 'paving',
    type: 'paving',
    label: 'Permeable paving',
    name: 'Permeable paving',
    shortLabel: 'Paving',
    cost: 12000,
    radius: Math.hypot(5, 5),
    icon: '/paving.svg',
    placement: 'ground',
    summary: 'Let storm rain soak through a 100 m² high-albedo porous surface.',
    description: 'Let rain soak through a 100 m² paved surface.',
    unit: '100 m² bay',
    defaultVariant: 'indiana-limestone',
    variants: variantsByTool.paving,
  },
  {
    id: 'greenroof',
    type: 'greenroof',
    label: 'Green roof',
    name: 'Green roof',
    shortLabel: 'Green Roof',
    cost: 15000,
    radius: Math.hypot(5, 4),
    icon: '/greenroof.svg',
    placement: 'roof',
    summary: 'Plant an 80 m² sedum roof tray to detain rain and cut HVAC demand.',
    description: 'Add an 80 m² vegetated roof mat for rain and cooling.',
    unit: '80 m² roof tray',
    defaultVariant: null,
    variants: variantsByTool.greenroof,
  },
]

export const weatherModes = {
  summer: {
    id: 'summer',
    label: 'Peak Summer',
    ambientF: 86,
    solarFactor: 1,
    rainFactor: 1,
    windLabel: 'SW 7 mph',
    description: 'Baseline Bloomington summer solstice conditions used for core comparison.',
  },
  heatwave: {
    id: 'heatwave',
    label: 'Heatwave',
    ambientF: 102,
    solarFactor: 1.08,
    rainFactor: 0.72,
    windLabel: 'SW 3 mph',
    description: 'Extreme 102°F urban heat dome amplifying canopy cooling value and dry runoff stress.',
  },
  storm: {
    id: 'storm',
    label: 'Cloudburst',
    ambientF: 74,
    solarFactor: 0.58,
    rainFactor: 1.65,
    windLabel: 'W 19 mph',
    description: 'Intense Midwest storm cycle stressing bioswales, green roofs, and porous stone.',
  },
  autumn: {
    id: 'autumn',
    label: 'Autumn',
    ambientF: 61,
    solarFactor: 0.82,
    rainFactor: 0.94,
    windLabel: 'NW 11 mph',
    description: 'Lower sun angles and crisp foliage turnover highlighting seasonal balance.',
  },
}

// Source links and reproducible units are shipped with the app in public/model.md.
const indiana = { rate: 0.1138, kgPerKWh: 1393 * 0.45359237 / 1000 }
const profiles = new Map([
  ['iu-bloomington', { label: 'Bloomington, IN', rainMM: 46.92 * 25.4, ...indiana }],
  ['purdue', { label: 'Lafayette, IN', rainMM: 37 * 25.4, ...indiana }],
  ['stanford', { label: 'Stanford, CA', rainMM: 18 * 25.4, rate: 0.2704, kgPerKWh: 407 * 0.45359237 / 1000 }],
])
const generic = { label: 'Generic scenario', rainMM: 1100, rate: 0.12, kgPerKWh: 0.4 }

function profileFor(campus) {
  // The raw Bloomington map predates the preset ID field.
  const id = campus?.id ?? (campus?.center?.join(',') === '-86.52355,39.16749' ? 'iu-bloomington' : '')
  return profiles.get(id) ?? generic
}

const roofKWh = 80 * 601502 / (734826 * 0.3048 ** 2)
export function assumptionsFor(campus) {
  const profile = profileFor(campus)
  const source = profile === generic ? 'No local data applied.' :
    'EIA 2024 state retail prices and generation emissions. Rain uses NWS 1991–2020 normals in Indiana or the midpoint of Stanford’s 16–20 inch range.'
  return [
    `${profile.label} · ${Math.round(profile.rainMM)} mm/yr of precipitation, $${profile.rate}/kWh and ${profile.kgPerKWh.toFixed(3)} kg CO₂/kWh. ${source}`,
    'Use these estimates to compare designs. No campus utility bills, metered savings, structural assessments or field measurements enter the model. Costs exclude maintenance, incentives, wiring and permitting.',
    'Rooftop solar (10 kW) and parking canopies (18 kW) assume 1,250 kWh per kW in year one and 0.5% annual degradation. The chart starts at installation with no savings and counts 20 operating years.',
    'Weather presets model hypothetical years. Summer, heatwave, storm and autumn multiply solar yield by 1, 1.08, 0.58 and 0.82, and precipitation by 1, 0.72, 1.65 and 0.94. These are stress tests, not forecasts.',
    'Tree radii start at 2 m and grow 14–19 cm/yr. A 5 m tulip poplar crown radius models 20 kg CO₂/yr. Gross summer shade can overlap. Tree projection is capped at a 10° sun angle. Each carport adds 216 m² during daylight.',
    'Trees intercept about 15% of crown precipitation. Gardens retain 80–92% over 64 m² and paving retains 60–68% over 100 m². These proxies exclude upstream runoff, soil saturation and storm timing.',
    `An 80 m² green roof retains 50% of annual precipitation and saves about ${Math.round(roofKWh)} kWh/yr in cooling. Both are EPA study proxies. CO₂ and dollar savings use the same electricity factors as solar.`,
    'Cooling is the highest modeled drop sampled at improvement centers, using the heat layer’s distance decay. Cooling, biodiversity, embodied carbon and resilience scores are illustrative. The chart shows gross CO₂ before construction emissions.',
    'OpenStreetMap contributors (ODbL 1.0) supply map features. Heights can be estimated. Verify clearances, ownership and feasibility on site. Sources and formulas are in model.md.',
  ]
}

export const assumptions = assumptionsFor(null)

const toolById = new Map(tools.map(t => [t.id, t]))
const prices = new Map(tools.map(t => [t.id, t.cost]))

// Prices are planning estimates. A campus can replace them with its own quotes.
export function setPrice(id, dollars) {
  const tool = toolById.get(id)
  if (!tool || !Number.isFinite(dollars) || dollars < 0) return false
  tool.cost = Math.round(dollars)
  prices.set(id, tool.cost)
  return true
}
const radius = Object.fromEntries(tools.map(t => [t.id, t.radius]))
const DEFAULT_BOUNDS = 1580
const embodiedByType = {
  solar: 7200,
  canopy: 14500,
  greenroof: 1900,
  sail: 900,
}

const sumCost = items => items.reduce((sum, item) => sum + (prices.get(item?.type) ?? 0), 0)
const round = n => Math.round(n * 10) / 10
const round2 = n => Math.round(n * 100) / 100
const rad = Math.PI / 180

function getWeather(weather = 'summer') {
  return weatherModes[weather] ?? weatherModes.summer
}

function weatherCoolScale(weatherId) {
  if (weatherId === 'heatwave') return 1.28
  if (weatherId === 'storm') return 0.75
  if (weatherId === 'autumn') return 0.65
  return 1
}

function getVariant(type, variantId) {
  const list = variantsByTool[type] ?? []
  if (!list.length) return null
  return list.find(v => v.id === variantId) ?? list[0]
}

function countByType(items) {
  const counts = { tree: 0, solar: 0, canopy: 0, garden: 0, paving: 0, greenroof: 0, sail: 0 }
  for (const item of items) {
    if (item && Object.hasOwn(counts, item.type)) counts[item.type]++
  }
  return counts
}

function itemCoolingProfile(item, y) {
  const v = getVariant(item.type, item.variant)
  switch (item.type) {
    case 'tree': {
      const r = (v?.startRadius ?? 2) + (v?.growth ?? 0.15) * y
      return {
        plumeRadius: r * 4.5 + 8,
        peakF: (0.32 + 0.08 * r) * (v?.coolFactor ?? 1),
      }
    }
    case 'canopy':
      return { plumeRadius: 28, peakF: 1.35 }
    case 'garden':
      return { plumeRadius: 18, peakF: v?.coolBoost ?? 0.45 }
    case 'paving':
      return { plumeRadius: 20, peakF: v?.albedoCool ?? 0.55 }
    case 'greenroof':
      return { plumeRadius: 22, peakF: 0.75 }
    case 'solar':
      return { plumeRadius: 14, peakF: 0.12 }
    default:
      return null
  }
}

export function coolingAt(x, z, items, year = 5, weather = 'summer') {
  if (!Array.isArray(items) || !items.length || !Number.isFinite(x) || !Number.isFinite(z)) return 0
  const y = Math.max(0, Math.min(20, year))
  const w = getWeather(weather)
  const scale = weatherCoolScale(w.id)
  let raw = 0
  for (const item of items) {
    if (!item || !Number.isFinite(item.x) || !Number.isFinite(item.z)) continue
    const dx = x - item.x, dz = z - item.z
    // Largest plume is a 20-year red maple at 34.1 m. Skip distant sites
    // before allocating a profile for every heat-map sample.
    const distanceSquared = dx * dx + dz * dz
    if (distanceSquared > 35 ** 2) continue
    const profile = itemCoolingProfile(item, y)
    if (!profile || distanceSquared >= profile.plumeRadius ** 2) continue
    const sigma = profile.plumeRadius / 2.2
    raw += profile.peakF * scale * Math.exp(-distanceSquared / (2 * sigma * sigma))
  }
  if (raw <= 0) return 0
  return round2(11 * (1 - Math.exp(-raw / 11)))
}

export function simulate(items = [], year = 5, hour = 14, campus = null, opts = {}) {
  const safeItems = Array.isArray(items) ? items.filter(item => prices.has(item?.type)) : []
  const y = Math.max(0, Math.min(20, Number.isFinite(year) ? year : 5))
  const h = Number.isFinite(hour) ? hour : 14
  const w = getWeather(opts?.weather ?? 'summer')
  const profile = profileFor(campus)
  const lat = (campus?.center?.[1] ?? 39.17) * rad
  const dec = 23.44 * rad
  const angle = (h - 12) * 15 * rad
  const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(angle)

  const counts = countByType(safeItems)
  const decay = 0.995 ** y
  const solarEnergy = counts.solar * 12500 * decay * w.solarFactor
  const canopyEnergy = counts.canopy * 22500 * decay * w.solarFactor
  const energy = solarEnergy + canopyEnergy
  const hvacKWh = counts.greenroof * roofKWh

  let treeCanopy = 0
  let treeCarbon = 0
  let treeCapture = 0
  let gardenCapture = 0
  let gardenCarbon = 0
  let pavingCapture = 0
  let rawBio = 0
  let embodiedCarbon = 0

  for (const item of safeItems) {
    if (!item || !prices.has(item.type)) continue
    const v = getVariant(item.type, item.variant)

    if (item.type === 'tree') {
      const r = (v?.startRadius ?? 2) + (v?.growth ?? 0.15) * y
      const crownArea = Math.PI * r * r
      treeCanopy += crownArea
      treeCarbon += (crownArea / (25 * Math.PI)) * 20 * (v?.carbonFactor ?? 1)
      treeCapture += crownArea * 0.15 * (v?.rainFactor ?? 1)
      rawBio += (v?.biodiversity ?? 6) * (0.85 + 0.025 * y)
      embodiedCarbon += v?.embodiedCarbon ?? 80
    } else if (item.type === 'garden') {
      gardenCapture += 64 * (v?.rainCapture ?? 0.8)
      gardenCarbon += v?.carbonPerYear ?? 0
      rawBio += v?.biodiversity ?? 12
      embodiedCarbon += v?.embodiedCarbon ?? 420
    } else if (item.type === 'paving') {
      pavingCapture += 100 * (v?.rainCapture ?? 0.6)
      rawBio += v?.biodiversity ?? 2
      embodiedCarbon += v?.embodiedCarbon ?? 1800
    } else if (item.type === 'greenroof') {
      rawBio += 14
      embodiedCarbon += embodiedByType.greenroof
    } else if (item.type === 'solar') {
      embodiedCarbon += embodiedByType.solar
    } else if (item.type === 'canopy') {
      embodiedCarbon += embodiedByType.canopy
    } else if (item.type === 'sail') {
      embodiedCarbon += embodiedByType.sail
    }
  }

  const greenRoofCapture = counts.greenroof * 80 * 0.5
  const canopyFixedShade = counts.canopy * 216
  const shade = sinAlt > 0 ? treeCanopy / Math.max(sinAlt, Math.sin(10 * rad)) + canopyFixedShade + counts.sail * 49 : 0

  const carbon = (energy + hvacKWh) * profile.kgPerKWh + treeCarbon + gardenCarbon
  const captureArea = (treeCapture + gardenCapture + pavingCapture + greenRoofCapture) * w.rainFactor
  const water = Math.round((captureArea * profile.rainMM) / 3.785411784)
  const spent = sumCost(safeItems)
  const savings = round((energy + hvacKWh) * profile.rate)
  // Reuse heat-map physics. Distant projects cannot amplify each other.
  let coolingF = 0
  for (const item of safeItems) {
    const { x, z } = item
    if (Number.isFinite(x) && Number.isFinite(z)) {
      coolingF = Math.max(coolingF, coolingAt(x, z, safeItems, y, w.id))
    } else {
      // Tool previews without coordinates represent isolated installations.
      coolingF = Math.max(coolingF, coolingAt(0, 0, [{ ...item, x: 0, z: 0 }], y, w.id))
    }
  }
  const biodiversity = round(Math.max(0, Math.min(100, rawBio)))
  const paybackYears = spent > 0 && savings > 0 ? round(spent / savings) : null

  const energyScore = Math.min(25, (energy / 45000) * 25)
  const waterScore = Math.min(25, (water / 75000) * 25)
  const coolScore = Math.min(25, (coolingF / 5.5) * 20 + (shade / 800) * 5)
  const bioCarbonScore = Math.min(25, (biodiversity / 50) * 13 + (carbon / 18000) * 12)
  const score = round(Math.max(0, Math.min(100, energyScore + waterScore + coolScore + bioCarbonScore)))

  return {
    spent,
    savings,
    energy: round(energy),
    carbon: round(carbon),
    shade: round(shade),
    water,
    coolingF,
    biodiversity,
    paybackYears,
    score,
    embodiedCarbon: Math.round(embodiedCarbon),
    counts,
    weather: w.id,
    year: y,
    hour: h,
  }
}

export function trajectory(items = [], hour = 14, campus = null, opts = {}) {
  const investment = sumCost(Array.isArray(items) ? items : [])
  let cumulativeSavings = 0
  let cumulativeCarbon = 0
  const points = []
  for (let year = 0; year <= 20; year++) {
    const sim = simulate(items, year, hour, campus, opts)

    points.push({
      year,
      annualSavings: sim.savings,
      cumulativeSavings: round(cumulativeSavings),
      investment,
      netValue: round(cumulativeSavings - investment),
      annualCarbon: sim.carbon,
      cumulativeCarbon: round(cumulativeCarbon),
      netCarbon: round(cumulativeCarbon - sim.embodiedCarbon),
      shade: sim.shade,
      coolingF: sim.coolingF,
      biodiversity: sim.biodiversity,
      score: sim.score,
    })
    // The rate at installation applies over [0, 1), and so on.
    cumulativeSavings += sim.savings
    cumulativeCarbon += sim.carbon
  }
  return points
}

// Segment and polygon checks use meters. Circumscribed disks are conservative
// for rectangular objects, so the checks are independent of map rotation.
function nearLine(x, z, [u, v], [w, h], r) {
  const a = w - u, b = h - v
  const t = Math.max(0, Math.min(1, ((x - u) * a + (z - v) * b) / (a * a + b * b || 1)))
  return (x - u - a * t) ** 2 + (z - v - b * t) ** 2 < r * r
}

// -1 outside, 0 within the required edge clearance, 1 safely inside
function polygon(x, z, points, r) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [u, v] = points[j], [w, h] = points[i]
    if (nearLine(x, z, points[i], points[j], r)) return 0
    if ((v > z) !== (h > z) && x < u + ((z - v) * (w - u)) / (h - v)) inside = !inside
  }
  return inside ? 1 : -1
}

function pointInPolygon(x, z, points) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [u, v] = points[j], [w, h] = points[i]
    if ((v > z) !== (h > z) && x < u + ((z - v) * (w - u)) / (h - v)) inside = !inside
  }
  return inside
}

// Map data stays fixed within a session. Index once so pointer previews and
// candidate searches do not repeatedly walk the entire campus.
const indices = new WeakMap()
function getIndex(campus) {
  if (indices.has(campus)) return indices.get(campus)
  const buckets = new Map()
  const cell = v => Math.floor(v / 50)
  function insert(kind, points, extra = 0) {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
    for (const [x, z] of points) {
      l = Math.min(x, l); t = Math.min(z, t); r = Math.max(x, r); b = Math.max(z, b)
    }
    const pad = extra + 12
    const object = { kind, points, extra }
    for (let i = cell(l - pad); i <= cell(r + pad); i++) {
      for (let j = cell(t - pad); j <= cell(b + pad); j++) {
        const key = i + ',' + j
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push(object)
      }
    }
  }
  for (const b of campus.buildings ?? []) insert('roof', b.points)
  for (const a of campus.areas ?? []) {
    if (a.kind === 'water') insert('water', a.points)
    else if (a.kind === 'parking') insert('parking', a.points)
  }
  for (const road of campus.roads ?? []) {
    for (let i = 1; i < road.points.length; i++) {
      insert(road.kind, [road.points[i - 1], road.points[i]], (road.width ?? 3) / 2)
    }
  }
  for (const p of campus.trees ?? []) insert('tree', [p], 1)
  const parkingCount = (campus.areas ?? []).reduce((n, a) => n + (a.kind === 'parking' ? 1 : 0), 0)
  const api = {
    lookup: (x, z) => buckets.get(cell(x) + ',' + cell(z)) ?? [],
    hasParking: parkingCount > 0,
  }
  indices.set(campus, api)
  return api
}

function isRoofTool(type) {
  return type === 'solar' || type === 'greenroof'
}

export function validate(items, item, campus, maxBudget = budget) {
  if (!item || !campus || !prices.has(item.type)) return 'Select a tool first.'
  const { x, z, building, type } = item
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 'Pick a location on the campus.'
  if (sumCost(items) + prices.get(type) > maxBudget) return 'This exceeds the remaining budget.'
  const r = radius[type]
  const bounds = campus.bounds ?? DEFAULT_BOUNDS
  if (Math.max(Math.abs(x), Math.abs(z)) + r > bounds) return 'Choose a site inside the campus map.'

  if (isRoofTool(type)) {
    const roof = campus.buildings?.[building]
    if (!Number.isInteger(building) || !roof) {
      return type === 'solar'
        ? 'Select a building roof for solar.'
        : 'Select a building roof for a green roof.'
    }
    const existingOnRoof = items.find(i => isRoofTool(i.type) && i.building === building)
    if (existingOnRoof) {
      if (existingOnRoof.type === type) {
        return type === 'solar' ? 'This roof already has solar.' : 'This roof already has a green roof.'
      }
      return type === 'greenroof'
        ? 'Remove rooftop solar before adding a green roof.'
        : 'Remove the green roof before adding solar.'
    }
    if (items.some(i => isRoofTool(i.type) && Math.hypot(i.x - x, i.z - z) < radius[i.type] + r)) {
      return 'Leave space between arrays.'
    }
    if (polygon(x, z, roof.points, r) !== 1) return 'Try nearer the middle of a larger roof.'
    return null
  }

  if (building != null && building !== -1) return 'Choose open ground away from buildings.'
  if (items.some(i => !isRoofTool(i.type) && Math.hypot(i.x - x, i.z - z) < radius[i.type] + r)) {
    return 'Leave space between improvements.'
  }

  const index = getIndex(campus)
  const nearby = index.lookup(x, z)

  if (type === 'sail') {
    if (!nearby.some(o => o.kind === 'path' && nearLine(x, z, o.points[0], o.points[1], 3))) return 'Hang a shade sail over a walking path.'
    if (nearby.some(o => o.kind === 'roof' && polygon(x, z, o.points, 3.6) !== -1)) return 'Move away from the building.'
    if (nearby.some(o => o.kind === 'road' && nearLine(x, z, o.points[0], o.points[1], o.extra + 3.5))) return 'Keep posts clear of the street.'
    return null
  }

  let canopyInParking = false
  if (type === 'canopy' && index.hasParking) {
    canopyInParking = nearby.some(obj => obj.kind === 'parking' && pointInPolygon(x, z, obj.points) && polygon(x, z, obj.points, r) === 1)
    if (!canopyInParking) return 'Place solar canopies inside a mapped parking lot.'
  }

  for (const { kind, points, extra } of nearby) {
    if (kind === 'parking') continue
    if (kind === 'tree') {
      if (Math.hypot(points[0][0] - x, points[0][1] - z) < extra + r) return 'Leave space around existing trees.'
    } else if (kind === 'water' || kind === 'roof') {
      if (polygon(x, z, points, r) !== -1) return kind === 'roof' ? 'Move away from the building.' : 'Choose dry ground.'
    } else if (nearLine(x, z, points[0], points[1], r + extra)) {
      if (kind === 'stream') return 'Move away from the stream.'
      // Elevated solar carports span internal parking drive aisles inside a verified parking polygon.
      if (canopyInParking) continue
      return 'Leave streets and paths clear.'
    }
  }
  return null
}

const plans = {
  shade: Array(12).fill('tree'),
  energy: Array(3).fill('solar'),
  water: ['garden', 'paving', 'garden', 'garden', 'paving'],
  balanced: ['solar', 'garden', 'paving', 'tree', 'tree', 'tree', 'tree'],
  cooling: ['canopy', 'tree', 'tree', 'tree', 'greenroof', 'paving', 'garden'],
  biodiversity: ['greenroof', 'garden', 'garden', 'tree', 'tree', 'tree', 'tree', 'tree', 'paving'],
}

function defaultVariantFor(type, goal = 'balanced') {
  if (goal === 'cooling') {
    if (type === 'tree') return 'red-maple'
    if (type === 'paving') return 'grass-grid-turfstone'
    if (type === 'garden') return 'prairie-blazing-star'
  }
  if (goal === 'water') {
    if (type === 'garden') return 'native-sedge-bioswale'
    if (type === 'paving') return 'grass-grid-turfstone'
  }
  if (goal === 'biodiversity') {
    if (type === 'tree') return 'swamp-white-oak'
    if (type === 'paving') return 'grass-grid-turfstone'
    if (type === 'garden') return 'native-sedge-bioswale'
  }
  return toolById.get(type)?.defaultVariant ?? undefined
}

function roofCandidates(campus, anchorX = 0, anchorZ = 0) {
  const roofs = (campus?.buildings ?? []).map(({ points }, building) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const [px, pz] of points) {
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (pz < minZ) minZ = pz
      if (pz > maxZ) maxZ = pz
    }
    const x = (minX + maxX) / 2
    const z = (minZ + maxZ) / 2
    return { x, z, building, dist: Math.hypot(x - anchorX, z - anchorZ) }
  }).sort((a, b) => a.dist - b.dist)
  return function* gen() {
    for (const roof of roofs) {
      for (const dx of [0, -12, 12, -24, 24]) {
        for (const dz of [0, -12, 12, -24, 24]) {
          yield { building: roof.building, x: roof.x + dx, z: roof.z + dz }
        }
      }
    }
  }()
}

function parkingCandidates(campus, anchorX = 0, anchorZ = 0) {
  const lots = (campus?.areas ?? [])
    .filter(a => a.kind === 'parking' && Array.isArray(a.points) && a.points.length >= 3)
    .map(a => {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
      for (const [px, pz] of a.points) {
        if (px < minX) minX = px
        if (px > maxX) maxX = px
        if (pz < minZ) minZ = pz
        if (pz > maxZ) maxZ = pz
      }
      const x = (minX + maxX) / 2
      const z = (minZ + maxZ) / 2
      const w = maxX - minX
      const h = maxZ - minZ
      return { x, z, minX, maxX, minZ, maxZ, w, h, dist: Math.hypot(x - anchorX, z - anchorZ) }
    })
    .filter(lot => lot.w >= 18 && lot.h >= 18)
    .sort((a, b) => a.dist - b.dist)

  return function* gen() {
    for (const lot of lots) {
      yield { x: Math.round(lot.x), z: Math.round(lot.z), building: null }
      const step = 8
      for (let ox = -Math.floor(lot.w / 2); ox <= Math.floor(lot.w / 2); ox += step) {
        for (let oz = -Math.floor(lot.h / 2); oz <= Math.floor(lot.h / 2); oz += step) {
          if (ox === 0 && oz === 0) continue
          yield { x: Math.round(lot.x + ox), z: Math.round(lot.z + oz), building: null }
        }
      }
    }
  }()
}

export function recommend(items, campus, goal = 'balanced', maxBudget = budget) {
  const proposed = []
  const plan = [...items]
  const roofs = roofCandidates(campus, 0, 0)
  const parking = parkingCandidates(campus, 0, 0)
  const hasParking = getIndex(campus).hasParking
  let serial = items.length
  let site = 0

  for (const type of plans[goal] ?? plans.balanced) {
    if (sumCost(plan) + prices.get(type) > maxBudget) continue
    while (plan.some(item => item.id === 'plan-' + serial)) serial++
    const id = 'plan-' + serial
    const variant = defaultVariantFor(type, goal)
    const maxAttempts = type === 'canopy' && hasParking ? 800 : 1500
    for (let i = 0; i < maxAttempts; i++) {
      let point = null
      if (isRoofTool(type)) {
        point = roofs.next().value
      } else if (type === 'canopy' && hasParking) {
        point = parking.next().value
      } else {
        const distance = 4 * Math.sqrt(site), a = site * 2.399963
        point = { x: Math.round(distance * Math.cos(a)), z: Math.round(distance * Math.sin(a)), building: null }
        site++
      }
      if (!point) break
      const item = variant ? { id, type, variant, ...point } : { id, type, ...point }
      if (!validate(plan, item, campus, maxBudget)) {
        plan.push(item)
        proposed.push(item)
        break
      }
    }
  }
  return proposed
}

export { isRoofTool, roofCandidates, parkingCandidates }
