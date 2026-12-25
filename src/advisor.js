// Deterministic landmark-aware sustainability brief advisor.
// Zero network calls unless the user explicitly supplies an OpenAI-compatible endpoint config.

import {
  budget as defaultBudget,
  parkingCandidates,
  roofCandidates,
  simulate,
  tools,
  validate,
} from './model.js'

// Read live so edited prices apply.
const toolCost = { get: id => tools.find(t => t.id === id)?.cost }

export const quickPrompts = [
  {
    label: 'Cool Wells Library',
    prompt: 'Cool the walkways and parking near Wells Library for a 102°F heatwave with $120k.',
  },
  {
    label: 'Storm-proof IMU',
    prompt: 'Hold cloudburst runoff around Indiana Memorial Union and protect parking with $110k.',
  },
  {
    label: 'Power Kelley Quad',
    prompt: 'Maximize solar energy and shade around Kelley School of Business with $160k, keep parking.',
  },
  {
    label: 'Shade Ballantine',
    prompt: 'Build a cool pollinator corridor near Ballantine Hall for autumn classes on $100k.',
  },
]

const landmarkAliases = [
  { match: /\bimu\b|indiana memorial union|memorial union/i, target: 'indiana memorial union' },
  { match: /\bwells\b|herman b\.?\s*wells/i, target: 'herman b wells library' },
  { match: /\bkelley\b|business school/i, target: 'kelley school of business' },
  { match: /\bluddy\b|informatics/i, target: 'luddy hall' },
  { match: /\bballantine\b/i, target: 'ballantine hall' },
  { match: /\bkirkwood\b/i, target: 'kirkwood hall' },
  { match: /\bwylie\b/i, target: 'wylie hall' },
  { match: /\blilly\b/i, target: 'lilly library' },
  { match: /\bwoodburn\b/i, target: 'woodburn hall' },
  { match: /\bbeck chapel\b|\bbeck\b/i, target: 'beck chapel' },
  { match: /\bbryan hall\b|\bbryan\b/i, target: 'bryan hall' },
  { match: /\bfranklin hall\b|\bfranklin\b/i, target: 'franklin hall' },
  { match: /\bmaxwell hall\b|\bmaxwell\b/i, target: 'maxwell hall' },
  { match: /\bstudent building\b/i, target: 'student building' },
  { match: /\bchemistry\b/i, target: 'chemistry' },
  { match: /\bernie pyle\b/i, target: 'ernie pyle hall' },
  { match: /\bhutton\b/i, target: 'hutton honors college' },
  { match: /\bauditorium\b/i, target: 'iu auditorium' },
  { match: /\bfine arts\b/i, target: 'fine arts building' },
  { match: /\bassembly hall\b|simon skjodt/i, target: 'simon skjodt assembly hall' },
  { match: /\bmemorial stadium\b|\bstadium\b/i, target: 'memorial stadium' },
  { match: /\bmcnutt\b/i, target: 'mcnutt central' },
]

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'to', 'of', 'in', 'on', 'with', 'without',
  'keep', 'preserve', 'protect', 'build', 'make', 'add', 'create', 'cool', 'shade',
  'solar', 'power', 'rain', 'storm', 'water', 'heat', 'heatwave', 'summer', 'autumn',
  'fall', 'campus', 'budget', 'parking', 'lots', 'lot', 'walkways', 'walkway',
  'paths', 'path', 'corridor', 'class', 'classes', 'more', 'most', 'max', 'maximize',
  'under', 'over', 'around', 'near', 'outside', 'by', 'at', 'from', 'into', 'this',
  'that', 'during', 'hold', 'cut', 'save', 'spend', 'grant', 'dollars', 'usd',
])

const round1 = n => Math.round(n * 10) / 10
const round2 = n => Math.round(n * 100) / 100

function parseBudget(text, fallback) {
  // Prefer explicit currency/suffix amounts to avoid confusing years (2035) or temps (102°F).
  const patterns = [
    /\$\s*([\d,]+(?:\.\d+)?)\s*(m|mil|million|k|grand)?\b/i,
    /\b([\d,]+(?:\.\d+)?)\s*(m|mil|million|k|grand)\b/i,
    /(?:budget|spend|grant|fund|cap|limit|with|on|under)\s+(?:of\s+)?\$?\s*(\d{1,3}(?:,\d{3})+|\d{5,7})\b/i,
    /\b(\d{1,3}(?:,\d{3})+)\b/,
  ]
  for (const re of patterns) {
    const match = text.match(re)
    if (!match) continue
    const num = Number(match[1].replace(/,/g, ''))
    if (!Number.isFinite(num) || num < 0) continue
    const suffix = (match[2] ?? '').toLowerCase()
    let amount = num
    if (suffix === 'm' || suffix === 'mil' || suffix === 'million') amount = num * 1_000_000
    else if (suffix === 'k' || suffix === 'grand') amount = num * 1_000
    if ((amount >= 1000 || match[0].startsWith('$')) && amount <= 5_000_000) return Math.round(amount)
  }
  return fallback
}

function parseWeather(text, fallback) {
  if (/heat\s*wave|heat\s*dome|drought|10[0-9]\s*°?\s*f|scorching|blistering|extreme heat/i.test(text)) {
    return { weather: 'heatwave', weatherOverride: 'heatwave' }
  }
  if (/storm|cloudburst|flood|downpour|deluge|monsoon|heavy rain|rainy/i.test(text)) {
    return { weather: 'storm', weatherOverride: 'storm' }
  }
  if (/\bautumn\b|\bfall\b|\boctober\b|\bnovember\b|\bcrimson\b|fall foliage/i.test(text)) {
    return { weather: 'autumn', weatherOverride: 'autumn' }
  }
  if (/\bsummer\b|\bsolstice\b|\bjuly\b|\bjune\b/i.test(text)) {
    return { weather: 'summer', weatherOverride: 'summer' }
  }
  return { weather: fallback, weatherOverride: null }
}

function parseGoal(text) {
  const scores = {
    cooling: 0,
    energy: 0,
    water: 0,
    biodiversity: 0,
  }
  const rules = [
    ['cooling', /\bcool(ing|er)?\b|\bheat(wave| dome)?\b|\bshade\b|\bthermal\b|\bhot\b|\bwalkway/gi],
    ['energy', /\bsolar\b|\bpower\b|\benergy\b|\bnet[- ]?zero\b|\bkwh?\b|\bcarbon\b|\butility\b|\bpayback\b|\broi\b|\belectric/gi],
    ['water', /\brain\b|\bstorm\b|\bflood\b|\brunoff\b|\bwater\b|\bbioswale\b|\bswale\b|\bsponge\b|\bdrain|\bporous\b|\bpermeable\b|\bcloudburst\b/gi],
    ['biodiversity', /\bbio(diversity)?\b|\bpollinator\b|\bhabitat\b|\boak\b|\bwildlife\b|\becology\b|\bcorridor\b|\bprairie\b|\bnative\b|\bgreen\s*roof\b|\bmeadow\b/gi],
  ]
  for (const [key, re] of rules) {
    const matches = text.match(re)
    if (matches) scores[key] += matches.length
  }
  let best = 'balanced'
  let bestScore = 0
  for (const [key, val] of Object.entries(scores)) {
    if (val > bestScore) {
      best = key
      bestScore = val
    }
  }
  return best
}

function extractLandmarkQuery(text) {
  for (const alias of landmarkAliases) {
    if (alias.match.test(text)) return alias.target
  }
  const prep = text.match(/\b(?:near|around|outside|beside|by|at|across from|facing)\s+(?:the\s+)?([A-Za-z][A-Za-z0-9'.-]*(?:\s+[A-Za-z][A-Za-z0-9'.-]*){0,3})/)
  if (!prep) return null
  const cleaned = prep[1]
    .replace(/\b(for|with|on|in|during|using|under|keeping|keep|and|to)\b.*$/i, '')
    .trim()
  return cleaned.length >= 3 ? cleaned : null
}

export function parseBrief(promptText = '', currentBudget = defaultBudget, currentWeather = 'summer') {
  const raw = String(promptText ?? '').trim()
  const budget = parseBudget(raw, currentBudget)
  const { weather, weatherOverride } = parseWeather(raw, currentWeather)
  const goal = parseGoal(raw)
  const preserveParking = /\b(keep|preserve|protect|save|zero lost|no lost|retain)\b.{0,22}\b(parking|lot|lots|spaces|spots|stalls)\b|\bparking\s+(spaces|spots|stalls|preserved|intact)\b|\bno\s+lost\s+parking\b/i.test(raw)
  const landmarkQuery = extractLandmarkQuery(raw)
  return {
    rawPrompt: raw,
    budget,
    weather,
    weatherOverride,
    goal,
    preserveParking,
    landmarkQuery,
  }
}

function normalizeName(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildingCenter(building) {
  const pts = building?.points ?? []
  if (!pts.length) return { x: 0, z: 0 }
  let sx = 0, sz = 0
  for (const [x, z] of pts) {
    sx += x
    sz += z
  }
  return { x: Math.round(sx / pts.length), z: Math.round(sz / pts.length) }
}

function resolveLandmark(parsed, campus) {
  const buildings = campus?.buildings ?? []
  if (!buildings.length) return null
  const query = normalizeName(parsed.landmarkQuery)
  const promptNorm = normalizeName(parsed.rawPrompt)
  const promptTokens = new Set(promptNorm.split(' ').filter(t => t.length >= 3 && !STOP_WORDS.has(t)))

  let bestIdx = -1
  let bestScore = 0
  const queryTokens = query ? query.split(' ').filter(t => t.length >= 3 && !STOP_WORDS.has(t)) : []

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i]
    if (!b?.name) continue
    const bNorm = normalizeName(b.name)
    if (!bNorm) continue

    let score = 0
    if (query) {
      if (bNorm === query) score += 100
      else if (bNorm.includes(query)) score += 65
      else if (query.includes(bNorm) && bNorm.length >= 6) score += 55
      for (const tok of queryTokens) {
        if (bNorm.includes(tok)) score += 14
      }
    }
    if (promptNorm && bNorm.length >= 6 && promptNorm.includes(bNorm)) {
      score += 45
    } else if (promptTokens.size) {
      const bTokens = bNorm.split(' ').filter(t => t.length >= 4 && !STOP_WORDS.has(t))
      let hits = 0
      for (const tok of bTokens) if (promptTokens.has(tok)) hits++
      if (hits >= 2) score += hits * 12
    }

    if (score > bestScore) {
      bestScore = score
      bestIdx = i
    }
  }

  if (bestIdx === -1 || bestScore < 14) return null
  const match = buildings[bestIdx]
  const center = buildingCenter(match)
  return {
    name: match.name,
    shortName: match.name.replace(/^Herman B\.?\s+/i, ''),
    buildingIndex: bestIdx,
    x: center.x,
    z: center.z,
  }
}

function makeUniqueId(plan, prefix, serialRef) {
  while (plan.some(item => item.id === `${prefix}-${serialRef.value}`)) serialRef.value++
  const id = `${prefix}-${serialRef.value}`
  serialRef.value++
  return id
}

function buildPlan({
  strategyId,
  existingItems,
  campus,
  maxBudget,
  anchorX,
  anchorZ,
  sequence,
  variants,
  fillOrder,
}) {
  const plan = [...existingItems]
  const additions = []
  const prefix = `adv-${strategyId}`
  const serial = { value: existingItems.length + 1 }
  const roofs = roofCandidates(campus, anchorX, anchorZ)
  const parkings = parkingCandidates(campus, anchorX, anchorZ)
  const hasParking = (campus?.areas ?? []).some(a => a.kind === 'parking')
  let spiralStep = 0

  const remaining = () => maxBudget - plan.reduce((s, i) => s + (toolCost.get(i.type) ?? 0), 0)

  function tryPlace(type) {
    const cost = toolCost.get(type)
    if (!cost || cost > remaining()) return false
    const id = makeUniqueId(plan, prefix, serial)
    const variant = variants[type]
    const isRoof = type === 'solar' || type === 'greenroof'

    if (isRoof) {
      for (let i = 0; i < 600; i++) {
        const pt = roofs.next().value
        if (!pt) return false
        const candidate = variant ? { id, type, variant, ...pt } : { id, type, ...pt }
        if (validate(plan, candidate, campus, maxBudget) === null) {
          plan.push(candidate)
          additions.push(candidate)
          return true
        }
      }
      return false
    }

    if (type === 'canopy' && hasParking) {
      for (let i = 0; i < 900; i++) {
        const pt = parkings.next().value
        if (!pt) return false
        const candidate = { id, type, ...pt }
        if (validate(plan, candidate, campus, maxBudget) === null) {
          plan.push(candidate)
          additions.push(candidate)
          return true
        }
      }
      return false
    }

    for (let i = 0; i < 2200; i++) {
      const dist = 12 + 5.5 * Math.sqrt(spiralStep)
      const angle = spiralStep * 2.399963
      spiralStep++
      const x = Math.round(anchorX + dist * Math.cos(angle))
      const z = Math.round(anchorZ + dist * Math.sin(angle))
      const candidate = variant
        ? { id, type, variant, x, z, building: null }
        : { id, type, x, z, building: null }
      if (validate(plan, candidate, campus, maxBudget) === null) {
        plan.push(candidate)
        additions.push(candidate)
        return true
      }
    }
    return false
  }

  for (const type of sequence) {
    tryPlace(type)
  }

  // Top up remaining budget constructively using the strategy's fill order.
  for (let round = 0; round < 18; round++) {
    let placedAny = false
    for (const type of fillOrder) {
      if ((toolCost.get(type) ?? Infinity) > remaining()) continue
      if (tryPlace(type)) placedAny = true
    }
    if (!placedAny) break
  }

  return additions
}

function computeDelta(items, additions, year, hour, campus, weather, maxBudget) {
  const before = simulate(items, year, hour, campus, { weather, maxBudget })
  const after = simulate([...items, ...additions], year, hour, campus, { weather, maxBudget })
  return {
    spent: Math.round(after.spent - before.spent),
    savings: round1(after.savings - before.savings),
    energy: round1(after.energy - before.energy),
    carbon: round1(after.carbon - before.carbon),
    shade: round1(after.shade - before.shade),
    water: Math.round(after.water - before.water),
    coolingF: round2(after.coolingF - before.coolingF),
    biodiversity: round1(after.biodiversity - before.biodiversity),
    score: round1(after.score - before.score),
  }
}

export function generateStrategies(promptText = '', items = [], campus = null, opts = {}) {
  const safeItems = Array.isArray(items) ? items : []
  const year = opts?.year ?? 5
  const hour = opts?.hour ?? 14
  const baseBudget = opts?.maxBudget ?? defaultBudget
  const baseWeather = opts?.weather ?? 'summer'

  const parsed = parseBrief(promptText, baseBudget, baseWeather)
  const effectiveBudget = parsed.budget
  const effectiveWeather = parsed.weatherOverride ?? baseWeather
  const existingSpent = safeItems.reduce((s, i) => s + (toolCost.get(i.type) ?? 0), 0)
  const capBudget = Math.max(effectiveBudget, existingSpent)
  const landmark = resolveLandmark(parsed, campus)
  const anchorX = landmark?.x ?? 0
  const anchorZ = landmark?.z ?? 0
  const anchorLabel = landmark ? landmark.shortName : (campus?.name ?? 'IU Bloomington core')
  const parkingNote = parsed.preserveParking
    ? ' Parking spaces stay intact under elevated 18 kW canopies.'
    : ''

  const specs = [
    {
      id: 'cool-canopy',
      name: 'Plan A: Cool Canopy',
      badge: 'SHADE & COOLING',
      previewColor: '#0e8f6d',
      sequence: parsed.preserveParking
        ? ['canopy', 'greenroof', 'paving', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'garden', 'canopy']
        : ['canopy', 'tree', 'tree', 'tree', 'tree', 'paving', 'greenroof', 'tree', 'tree', 'garden', 'canopy'],
      fillOrder: ['tree', 'garden', 'paving'],
      variants: {
        tree: 'red-maple',
        paving: 'grass-grid-turfstone',
        garden: 'prairie-blazing-star',
      },
      summaryFor: (delta, adds) => {
        const canopies = adds.filter(a => a.type === 'canopy').length
        const trees = adds.filter(a => a.type === 'tree').length
        const base = `Shades ${anchorLabel} with ${trees} Red Maples${canopies ? ` and ${canopies} solar ${canopies === 1 ? 'canopy' : 'canopies'}` : ''}`
        return delta.coolingF >= 0.05
          ? `${base} for −${delta.coolingF.toFixed(1)}°F peak relief.`
          : `${base} (+${Math.round(delta.shade).toLocaleString('en-US')} m² new canopy).`
      },
      rationale: `Prioritizes radiant heat relief around ${anchorLabel} using fast-spreading Red Maples, Grass-Grid Turfstone bays, sedum roofing, and shaded parking canopies.${parkingNote}`,
    },
    {
      id: 'solar-powerhouse',
      name: 'Plan B: Solar Powerhouse',
      badge: 'PEAK ENERGY',
      previewColor: '#c87a19',
      sequence: parsed.preserveParking
        ? ['canopy', 'solar', 'canopy', 'solar', 'solar', 'solar', 'tree', 'tree']
        : ['canopy', 'solar', 'solar', 'canopy', 'solar', 'solar', 'paving', 'tree'],
      fillOrder: ['solar', 'greenroof', 'paving', 'tree'],
      variants: {
        tree: 'tulip-poplar',
        paving: 'recycled-pervious',
        garden: 'prairie-blazing-star',
      },
      summaryFor: (delta, adds) => {
        const panels = adds.filter(a => a.type === 'solar').length
        const canopies = adds.filter(a => a.type === 'canopy').length
        return `Installs ${panels} roof ${panels === 1 ? 'array' : 'arrays'}${canopies ? ` + ${canopies} lot ${canopies === 1 ? 'canopy' : 'canopies'}` : ''} near ${anchorLabel}, generating ${Math.round(delta.energy).toLocaleString()} kWh/yr.`
      },
      rationale: `Targets fastest financial payback and utility decarbonization near ${anchorLabel}, pairing 10 kW rooftops with high-yield 18 kW parking canopies and low-carbon pervious fill.${parkingNote}`,
    },
    {
      id: 'sponge-campus',
      name: 'Plan C: Sponge Campus',
      badge: 'STORM & HABITAT',
      previewColor: '#1f6f8b',
      sequence: ['greenroof', 'garden', 'garden', 'paving', 'greenroof', 'garden', 'paving', 'tree', 'tree', 'tree', 'tree'],
      fillOrder: ['garden', 'tree', 'paving'],
      variants: {
        tree: 'swamp-white-oak',
        paving: 'grass-grid-turfstone',
        garden: 'native-sedge-bioswale',
      },
      summaryFor: (delta, adds) => {
        const basins = adds.filter(a => a.type === 'garden').length
        const roofs = adds.filter(a => a.type === 'greenroof').length
        return `Detains ${delta.water.toLocaleString()} gal/yr around ${anchorLabel} with ${basins} sedge bioswales and ${roofs} green ${roofs === 1 ? 'roof' : 'roofs'}.`
      },
      rationale: `Engineered for cloudburst resilience and native ecology near ${anchorLabel} using 92%-capture Native Sedge Bioswales, Swamp White Oaks, sedum roof trays, and cellular turfstone.`,
    },
  ]

  const strategies = specs.map(spec => {
    const additions = campus
      ? buildPlan({
          strategyId: spec.id,
          existingItems: safeItems,
          campus,
          maxBudget: capBudget,
          anchorX,
          anchorZ,
          sequence: spec.sequence,
          variants: spec.variants,
          fillOrder: spec.fillOrder,
        })
      : []
    const deltaMetrics = computeDelta(safeItems, additions, year, hour, campus, effectiveWeather, capBudget)
    return {
      id: spec.id,
      name: spec.name,
      badge: spec.badge,
      summary: spec.summaryFor(deltaMetrics, additions),
      rationale: spec.rationale,
      additions,
      deltaMetrics,
      previewColor: spec.previewColor,
    }
  })

  return {
    parsed,
    weatherOverride: parsed.weatherOverride,
    effectiveBudget,
    effectiveWeather,
    landmark,
    strategies,
  }
}

export async function enhanceWithOptionalLLM(promptText, strategies, campus, endpointConfig) {
  if (
    !endpointConfig ||
    typeof endpointConfig !== 'object' ||
    !endpointConfig.url ||
    !endpointConfig.apiKey ||
    !Array.isArray(strategies) ||
    !strategies.length
  ) {
    return strategies
  }

  const rawUrl = String(endpointConfig.url).trim()
  const url = /\/chat\/completions\/?$/i.test(rawUrl)
    ? rawUrl
    : `${rawUrl.replace(/\/+$/, '')}/chat/completions`

  const payload = {
    model: endpointConfig.model || 'gpt-4o-mini',
    temperature: 0.35,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content:
          'You refine campus sustainability strategy copy ONLY. Return JSON {"strategies":[{"id":"...","summary":"...","rationale":"..."}]}. Never alter numbers, ids, metrics, or additions.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          campus: campus?.name ?? 'IU Bloomington',
          brief: String(promptText ?? ''),
          strategies: strategies.map(s => ({
            id: s.id,
            name: s.name,
            summary: s.summary,
            rationale: s.rationale,
            deltaMetrics: s.deltaMetrics,
          })),
        }),
      },
    ],
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${endpointConfig.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    if (!res.ok) return strategies
    const data = await res.json()
    const content = data?.choices?.[0]?.message?.content
    if (!content) return strategies
    const parsed = JSON.parse(content)
    const edits = new Map(
      (parsed?.strategies ?? [])
        .filter(e => e && typeof e.id === 'string')
        .map(e => [e.id, e]),
    )
    return strategies.map(s => {
      const edit = edits.get(s.id)
      if (!edit) return s
      return {
        ...s,
        summary: typeof edit.summary === 'string' && edit.summary.trim() ? edit.summary.trim() : s.summary,
        rationale: typeof edit.rationale === 'string' && edit.rationale.trim() ? edit.rationale.trim() : s.rationale,
      }
    })
  } catch {
    return strategies
  } finally {
    clearTimeout(timer)
  }
}
