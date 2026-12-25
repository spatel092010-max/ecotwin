import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import {
  assumptions,
  budget,
  coolingAt,
  recommend,
  simulate,
  tools,
  trajectory,
  validate,
  variantsByTool,
  weatherModes,
} from '../src/model.js'
import {
  enhanceWithOptionalLLM,
  generateStrategies,
  parseBrief,
  quickPrompts,
} from '../src/advisor.js'

const square = (x, z, h) => [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h], [x - h, z - h]]
const campus = {
  center: [-86.5, 39.17],
  buildings: [0, 60, 120, 180, 240].map((x, idx) => ({ name: idx === 0 ? 'Union Hall' : `Hall ${idx}`, points: square(x, 0, 18), height: 14 })),
  areas: [
    { kind: 'water', points: square(0, 70, 10) },
    { kind: 'parking', points: square(120, 90, 25) },
  ],
  roads: [
    { kind: 'stream', width: 10, points: [[-70, 0], [-70, 100]] },
    { kind: 'road', width: 6, points: [[-55, 0], [-55, 100]] },
    { kind: 'path', width: 2, points: [[0, -40], [60, -40]] },
  ],
  trees: [[42, 42]],
}
const campusNoParking = {
  ...campus,
  areas: campus.areas.filter(a => a.kind !== 'parking'),
}
const pickCore = sim => ({
  spent: sim.spent,
  savings: sim.savings,
  energy: sim.energy,
  carbon: sim.carbon,
  shade: sim.shade,
  water: sim.water,
})

const tree = { type: 'tree', x: -25, z: 0, building: null, id: 'seed' }
const solar = { type: 'solar', x: 0, z: 0, building: 0, id: 'one' }
const canopy = { type: 'canopy', x: 120, z: 90, building: null, id: 'lot-canopy' }
const greenroof = { type: 'greenroof', x: 60, z: 0, building: 1, id: 'roof-green' }

// ---- Original 5 baseline tests preserved (default variants & summer weather) ----

test('empty plan returns zero changes and year zero solar matches the stated assumptions', () => {
  assert.deepEqual(pickCore(simulate([])), { spent: 0, savings: 0, energy: 0, carbon: 0, shade: 0, water: 0 })
  assert.equal(simulate([]).coolingF, 0)
  assert.equal(simulate([]).biodiversity, 0)
  assert.equal(simulate([]).paybackYears, null)
  assert.equal(simulate([]).score, 0)
  assert.equal(simulate([]).embodiedCarbon, 0)
  assert.deepEqual(pickCore(simulate([solar], 0, 12)), { spent: 24000, savings: 1500, energy: 12500, carbon: 5000, shade: 0, water: 0 })
  assert.equal(simulate([solar], 1).energy, 12437.5)
  assert.equal(simulate([solar], 20, 18).energy, simulate([solar], 20, 8).energy)
})

test('gross annual runoff, shade and carbon use different units and time scales', () => {
  const a = simulate([tree], 0, 12, campus), b = simulate([tree], 20, 12, campus)
  assert.ok(b.shade > a.shade && b.water > a.water)
  assert.ok(b.shade > 78 && b.shade < 83)
  assert.equal(b.carbon, 20)
  assert.ok(simulate([tree], 20, 17, campus).shade > b.shade)
  const garden = simulate([{ type: 'garden' }])
  assert.ok(Math.abs(garden.water * 3.785411784 - 56320) < 2)
  assert.equal(garden.shade, 0)
  assert.equal(garden.energy, 0)
  assert.equal(simulate([{ type: 'paving' }]).water, 17435)
})

test('placement checks full footprint, roof ownership, stacked upgrades and terrain', () => {
  assert.equal(validate([], tree, campus), null)
  assert.equal(validate([], solar, campus), null)
  for (const item of [
    { ...solar, x: 15 }, { ...solar, building: 1 }, { ...solar, building: null },
    { ...tree, x: 0 }, { ...tree, x: 19 }, { ...tree, x: 0, z: 59 }, { ...tree, x: -64, z: 20 },
    { ...tree, x: -52, z: 40 }, { ...tree, x: 30, z: -38 }, { ...tree, x: 41, z: 43 },
    { ...tree, x: NaN }, { ...tree, x: 1579 }, { ...tree, z: -1581 }, { ...tree, type: 'invalid' },
  ]) {
    assert.ok(validate([], item, campus), JSON.stringify(item))
  }
  assert.ok(validate([tree], { ...tree, type: 'garden', z: 7 }, campus))
  assert.ok(validate([solar], { ...solar, x: 8 }, campus))
})

test('budget cap and sequential recommendations honor prior placements', () => {
  const full = Array(4).fill(solar)
  assert.ok(validate(full, { ...tree, type: 'garden' }, campus))
  assert.deepEqual(recommend(full, campus, 'energy'), [])
  const input = [tree, solar], snapshot = structuredClone(input)
  for (const goal of ['balanced', 'energy', 'water', 'shade']) {
    const additions = recommend(input, campus, goal)
    assert.ok(additions.length)
    assert.deepEqual(recommend(input, campus, goal), additions)
    const plan = [...input]
    for (const item of additions) {
      assert.equal(validate(plan, item, campus), null)
      plan.push(item)
    }
    assert.equal(plan.length, new Set(plan.map(p => p.id)).size)
    assert.ok(simulate(plan).spent <= budget)
    assert.deepEqual(input, snapshot)
  }
})

const mapURL = new URL('../public/campus.json', import.meta.url)
test('each strategy has valid real campus sites', { skip: !existsSync(mapURL) }, () => {
  const map = JSON.parse(readFileSync(mapURL, 'utf8'))
  for (const goal of ['balanced', 'energy', 'water', 'shade']) {
    const placements = recommend([], map, goal)
    assert.ok(placements.length, goal)
    if (goal === 'balanced') assert.equal(new Set(placements.map(p => p.type)).size, 4)
    const plan = []
    for (const item of placements) {
      assert.equal(validate(plan, item, map), null)
      plan.push(item)
    }
  }
})

// ---- New contracts: tools, canopy, greenroof, variants, weather, cooling, trajectory, missions ----

test('tools, icons, variants, weatherModes, and assumptions match contract', () => {
  assert.deepEqual(tools.map(t => t.id), ['tree', 'sail', 'solar', 'canopy', 'garden', 'paving', 'greenroof'])
  assert.deepEqual(tools.map(t => t.icon), ['/tree.svg', '/sail.svg', '/solar.svg', '/canopy.svg', '/garden.svg', '/paving.svg', '/greenroof.svg'])
  assert.equal(tools.find(t => t.id === 'canopy').placement, 'parking')
  assert.equal(tools.find(t => t.id === 'greenroof').placement, 'roof')
  assert.deepEqual(Object.keys(variantsByTool), ['tree', 'sail', 'solar', 'canopy', 'garden', 'paving', 'greenroof'])
  assert.equal(variantsByTool.tree.length, 3)
  assert.equal(variantsByTool.paving.length, 3)
  assert.equal(variantsByTool.garden.length, 2)
  assert.deepEqual(Object.keys(weatherModes), ['summer', 'heatwave', 'storm', 'autumn'])
  assert.ok(assumptions.length >= 6)
})

test('canopy enforces parking polygons when mapped and falls back gracefully when absent', () => {
  assert.equal(validate([], canopy, campus), null)
  assert.ok(validate([], { ...canopy, x: -25, z: 0 }, campus))
  assert.ok(validate([], { ...canopy, x: 140, z: 90 }, campus))
  assert.ok(validate([canopy], { ...canopy, id: 'c2', x: 125, z: 90 }, campus))
  assert.equal(validate([], { ...canopy, x: -35, z: -35 }, campusNoParking), null)
  assert.ok(validate([], { ...canopy, x: 0, z: 0 }, campusNoParking))

  const sim0 = simulate([canopy], 0, 14, campus)
  assert.equal(sim0.spent, 32000)
  assert.equal(sim0.energy, 22500)
  assert.equal(sim0.shade, 216)
  assert.equal(sim0.savings, 2700)
  assert.equal(sim0.carbon, 9000)
})

test('greenroof models rain/HVAC/carbon/biodiversity and is mutually exclusive with solar', () => {
  assert.equal(validate([], greenroof, campus), null)
  assert.ok(validate([], { ...greenroof, building: null }, campus))
  assert.ok(validate([solar], { ...greenroof, x: 0, z: 0, building: 0 }, campus))
  assert.ok(validate([greenroof], { ...solar, x: 60, z: 0, building: 1 }, campus))
  assert.ok(validate([greenroof], { ...greenroof, id: 'gr2' }, campus))

  const gr = simulate([greenroof], 0, 14, campus)
  assert.equal(gr.spent, 15000)
  assert.equal(gr.savings, 84.6)
  assert.equal(gr.carbon, 282)
  assert.equal(gr.biodiversity, 14)
  assert.equal(gr.water, Math.round(80 * 0.50 * 1100 / 3.785411784))
  assert.ok(gr.coolingF > 0)
})

test('variants produce distinct measurable outcomes for trees, paving, and gardens', () => {
  const poplar = simulate([{ ...tree, variant: 'tulip-poplar' }], 12, 14, campus)
  const oak = simulate([{ ...tree, variant: 'swamp-white-oak' }], 12, 14, campus)
  const maple = simulate([{ ...tree, variant: 'red-maple' }], 12, 14, campus)
  assert.ok(maple.shade > poplar.shade)
  assert.ok(oak.biodiversity > poplar.biodiversity)
  assert.ok(oak.carbon > poplar.carbon)

  const limestone = simulate([{ type: 'paving', variant: 'indiana-limestone', x: 0, z: -25, building: null }], 5, 14, campus)
  const turfstone = simulate([{ type: 'paving', variant: 'grass-grid-turfstone', x: 0, z: -25, building: null }], 5, 14, campus)
  const recycled = simulate([{ type: 'paving', variant: 'recycled-pervious', x: 0, z: -25, building: null }], 5, 14, campus)
  assert.ok(turfstone.biodiversity > limestone.biodiversity)
  assert.ok(turfstone.coolingF > limestone.coolingF)
  assert.ok(recycled.embodiedCarbon < limestone.embodiedCarbon)

  const prairie = simulate([{ type: 'garden', variant: 'prairie-blazing-star', x: 0, z: -25, building: null }], 5, 14, campus)
  const sedge = simulate([{ type: 'garden', variant: 'native-sedge-bioswale', x: 0, z: -25, building: null }], 5, 14, campus)
  assert.ok(sedge.water > prairie.water)
  assert.ok(sedge.carbon > prairie.carbon)
})

test('weatherModes and coolingAt respond sensibly to conditions and distance', () => {
  const items = [tree, solar, canopy, greenroof]
  const summer = simulate(items, 5, 14, campus, { weather: 'summer' })
  const heatwave = simulate(items, 5, 14, campus, { weather: 'heatwave' })
  const storm = simulate(items, 5, 14, campus, { weather: 'storm' })
  const autumn = simulate(items, 5, 14, campus, { weather: 'autumn' })

  assert.ok(heatwave.energy > summer.energy)
  assert.ok(heatwave.coolingF > summer.coolingF)
  assert.ok(storm.water > summer.water)
  assert.ok(storm.energy < summer.energy)
  assert.ok(autumn.energy < summer.energy)

  const atCanopy = coolingAt(canopy.x, canopy.z, [canopy], 5, 'summer')
  const nearby = coolingAt(canopy.x + 12, canopy.z, [canopy], 5, 'summer')
  const far = coolingAt(canopy.x + 120, canopy.z, [canopy], 5, 'summer')
  assert.ok(atCanopy > nearby && nearby > far && far === 0)
  assert.ok(coolingAt(canopy.x, canopy.z, [canopy], 5, 'heatwave') > atCanopy)
  assert.equal(coolingAt(0, 0, [], 5, 'summer'), 0)
})

test('trajectory spans 21 years with monotonic cumulative curves and accurate break-even', () => {
  const items = [canopy, solar]
  const pts = trajectory(items, 14, campus, { weather: 'summer' })
  assert.equal(pts.length, 21)
  assert.equal(pts[0].year, 0)
  assert.equal(pts[20].year, 20)
  assert.equal(pts[0].investment, 56000)

  for (let i = 1; i < pts.length; i++) {
    assert.ok(pts[i].cumulativeSavings >= pts[i - 1].cumulativeSavings)
    assert.ok(pts[i].cumulativeCarbon >= pts[i - 1].cumulativeCarbon)
    assert.equal(pts[i].netValue, Math.round((pts[i].cumulativeSavings - pts[i].investment) * 10) / 10)
  }
  assert.ok(pts[0].netValue < 0)
  assert.ok(pts[20].netValue > 0)
})

test('advisor parseBrief handles budgets, weather, goals, parking preservation, and landmarks', () => {
  assert.equal(quickPrompts.length, 4)

  const p1 = parseBrief('Cool Wells Library walkways for a 102°F heatwave with $120k, keep parking!')
  assert.equal(p1.budget, 120000)
  assert.equal(p1.weatherOverride, 'heatwave')
  assert.equal(p1.goal, 'cooling')
  assert.equal(p1.preserveParking, true)
  assert.match(p1.landmarkQuery, /wells/i)

  const p2 = parseBrief('Hold cloudburst runoff near IMU with $1.2m')
  assert.equal(p2.budget, 1200000)
  assert.equal(p2.weatherOverride, 'storm')
  assert.equal(p2.goal, 'water')
  assert.match(p2.landmarkQuery, /indiana memorial union/i)

  const p3 = parseBrief('Plant an autumn pollinator corridor on 80,000 dollars')
  assert.equal(p3.budget, 80000)
  assert.equal(p3.weatherOverride, 'autumn')
  assert.equal(p3.goal, 'biodiversity')

  const p4 = parseBrief('Add balanced improvements near campus center')
  assert.equal(p4.budget, 100000)
  assert.equal(p4.weatherOverride, null)
})

test('advisor generateStrategies anchors near real landmarks and passes sequential validate()', { skip: !existsSync(mapURL) }, () => {
  const map = JSON.parse(readFileSync(mapURL, 'utf8'))
  const out = generateStrategies(
    'Cool the walkways and parking near Wells Library for a 102°F heatwave with $120k, keep parking.',
    [],
    map,
    { year: 5, hour: 14, maxBudget: 100000, weather: 'summer' },
  )
  assert.equal(out.weatherOverride, 'heatwave')
  assert.equal(out.effectiveBudget, 120000)
  assert.ok(out.landmark && /Wells Library/i.test(out.landmark.name))
  assert.equal(out.strategies.length, 3)
  assert.deepEqual(out.strategies.map(s => s.id), ['cool-canopy', 'solar-powerhouse', 'sponge-campus'])
  assert.deepEqual(out.strategies.map(s => s.previewColor), ['#0e8f6d', '#c87a19', '#1f6f8b'])
  assert.ok(out.strategies[0].additions.some(a => a.type === 'canopy'), 'cool-canopy should place a real parking canopy near Wells')
  assert.ok(out.strategies[1].additions.some(a => a.type === 'canopy'), 'solar-powerhouse should place a real parking canopy near Wells')

  for (const s of out.strategies) {
    assert.ok(s.additions.length > 0, s.id)
    assert.ok(s.deltaMetrics.spent <= 120000, s.id)
    assert.ok(s.deltaMetrics.score > 0, s.id)
    const plan = []
    for (const item of s.additions) {
      assert.equal(validate(plan, item, map, 120000), null, `${s.id} invalid item ${JSON.stringify(item)}`)
      plan.push(item)
    }
    // At least half the proposed additions should sit near Wells Library (within 320 m).
    const nearCount = s.additions.filter(a => Math.hypot(a.x - out.landmark.x, a.z - out.landmark.z) <= 320).length
    assert.ok(nearCount >= Math.ceil(s.additions.length / 2), `${s.id} not anchored near Wells: ${nearCount}/${s.additions.length}`)
  }

  // Deterministic across repeated runs.
  const again = generateStrategies(
    'Cool the walkways and parking near Wells Library for a 102°F heatwave with $120k, keep parking.',
    [],
    map,
    { year: 5, hour: 14, maxBudget: 100000, weather: 'summer' },
  )
  assert.deepEqual(again, out)

  // Quick prompts all produce valid, non-empty strategy sets.
  for (const qp of quickPrompts) {
    const res = generateStrategies(qp.prompt, [], map)
    assert.equal(res.strategies.length, 3, qp.label)
    for (const s of res.strategies) {
      const plan = []
      for (const item of s.additions) {
        assert.equal(validate(plan, item, map, res.effectiveBudget), null, `${qp.label}/${s.id}`)
        plan.push(item)
      }
    }
  }
})

test('enhanceWithOptionalLLM safely returns original strategies when unconfigured or failing', async () => {
  const sample = [{ id: 'cool-canopy', name: 'Plan A', summary: 'Base', rationale: 'Why', additions: [], deltaMetrics: {} }]
  const untouched = await enhanceWithOptionalLLM('test', sample, campus, null)
  assert.deepEqual(untouched, sample)
  const untouched2 = await enhanceWithOptionalLLM('test', sample, campus, { url: '', apiKey: '' })
  assert.deepEqual(untouched2, sample)
})
