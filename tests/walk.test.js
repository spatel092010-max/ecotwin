import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setPrice, tools, validate } from '../src/model.js'
import { createWalks, feelsLike, heatClass, heatIndex, itemBlocks, solarHour, sunAt, toLatLon } from '../src/walk.js'

const iu = { ...JSON.parse(readFileSync(new URL('../public/campus.json', import.meta.url))), id: 'iu-bloomington' }
const box = (x, z, w, d, height, name) => ({ name, height, points: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]] })

// A straight east-west path between two buildings, 400 m apart.
const strip = {
  center: [-90, 40], bounds: 400, trees: [], areas: [],
  buildings: [box(-220, -30, 20, 20, 8, 'West'), box(200, -30, 20, 20, 8, 'East')],
  roads: [{ kind: 'path', width: 3, points: [[-200, 0], [-50, 0], [50, 0], [200, 0]] }],
}

test('sun is due south at solar noon and in the west in the afternoon', () => {
  const noonClock = 12 + 12 - solarHour(12, iu)
  const noon = sunAt(noonClock, iu)
  assert.ok(Math.abs(noon.x) < 0.01 && noon.z > 0.99)
  assert.ok(sunAt(17, iu).x < -0.5)
  // Bloomington daylight time runs about 1 h 46 min ahead of the sun.
  assert.ok(Math.abs(noonClock - 13.77) < 0.02)
})

test('heat index matches the NWS table and sun adds at most 15 degrees', () => {
  assert.equal(Math.round(heatIndex(90, 60)), 100)
  assert.equal(Math.round(heatIndex(96, 50)), 108)
  assert.equal(feelsLike('heatwave', 1) - feelsLike('heatwave', 0), 15)
  assert.equal(heatClass(110), 'Danger')
  assert.equal(heatClass(70), '')
})

test('route follows the path and an open path is all sun', () => {
  const w = createWalks(strip)
  const walk = w.route(0, 1)
  assert.equal(walk.meters, 400)
  assert.equal(walk.minutes, 5)
  assert.ok(Math.abs(w.exposure(walk, 14).minutes - 5) < 0.01)
  assert.equal(w.route(0, 0), null)
})

test('a building south of the path shades it and one to the north does not', () => {
  const wall = z => createWalks({ ...strip, buildings: [...strip.buildings, box(-20, z, 40, 10, 12, 'Wall')] })
  const south = wall(3), north = wall(-13)
  const a = south.exposure(south.route(0, 1), 14), b = north.exposure(north.route(0, 1), 14)
  assert.ok(a.minutes < 4.75 && a.minutes > 4.2, String(a.minutes))
  assert.ok(Math.abs(b.minutes - 5) < 0.01)
})

test('a tree only shades points on the side away from the sun', () => {
  const sun = sunAt(14, strip)
  const tree = { type: 'tree', variant: 'red-maple', x: 0, z: 0 }
  assert.ok(itemBlocks(-sun.x * 3, -sun.z * 3, sun, tree, 10) > 0)
  assert.equal(itemBlocks(sun.x * 8, sun.z * 8, sun, tree, 10), 0)
})

test('best spots obey placement rules and budget, and never add sun', () => {
  const w = createWalks(strip)
  const walk = w.route(0, 1)
  const allow = (list, item) => validate(list, item, strip, 20000)
  const plan = w.bestSpots(walk, { budget: 20000, year: 5, allow })
  assert.ok(plan.length > 5)
  assert.ok(plan.reduce((s, i) => s + tools.find(t => t.id === i.type).cost, 0) <= 20000)
  plan.forEach((item, i) => assert.equal(allow(plan.slice(0, i), item), null))
  const before = w.dayMinutes(walk, [], 5), after = w.dayMinutes(walk, plan, 5)
  assert.ok(after < before * 0.75, `${before} -> ${after}`)
  assert.ok(w.dayMinutes(walk, plan, 15) < after, 'trees should shade more as they grow')
})

test('sails belong on paths and edited prices change the budget check', () => {
  assert.equal(validate([], { type: 'sail', x: 0, z: 0 }, strip, 9000), null)
  assert.match(validate([], { type: 'sail', x: 0, z: 40 }, strip, 9000), /walking path/)
  assert.ok(setPrice('sail', 9500))
  assert.match(validate([], { type: 'sail', x: 0, z: 0 }, strip, 9000), /budget/)
  assert.equal(setPrice('sail', -1), false)
  setPrice('sail', 8000)
})

test('Indiana University has walkable routes and coordinates convert back', () => {
  const w = createWalks(iu)
  const at = name => iu.buildings.findIndex(b => b.name === name)
  const walk = w.route(at('Carl H. Eigenmann Hall'), at('Ballantine Hall'))
  assert.ok(walk.meters > 1200 && walk.meters < 1900, String(walk.meters))
  const sun = w.exposure(walk, 14).minutes
  assert.ok(sun > 1 && sun <= walk.minutes)
  const list = w.hottest(4)
  assert.equal(list.length, 4)
  assert.ok(list[0].sun >= list[3].sun)
  const [lat, lon] = toLatLon(iu, 100, -100)
  assert.ok(lat > iu.center[1] && lon > iu.center[0])
})

test('ways that touch or cross without a shared point are still connected', () => {
  const gap = { ...strip, roads: [
    { kind: 'path', width: 3, points: [[-200, 0], [-1, 0]] },
    { kind: 'path', width: 3, points: [[0, -60], [0, 60]] },
    { kind: 'path', width: 3, points: [[-20, 30], [200, 30], [200, 0]] },
  ] }
  const walk = createWalks(gap).route(0, 1)
  assert.ok(walk && Math.abs(walk.meters - 460) < 3, String(walk?.meters))
})