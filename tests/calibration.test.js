import test from 'node:test'
import assert from 'node:assert/strict'
import { assumptionsFor, coolingAt, simulate, trajectory } from '../src/model.js'

test('regional electricity and precipitation inputs follow preset IDs', () => {
  const plan = [{ type: 'solar' }, { type: 'garden' }]
  for (const [id, water, savings, carbon] of [
    ['iu-bloomington', 16119, 1422.5, 7898.2],
    ['purdue', 12711, 1422.5, 7898.2],
    ['stanford', 6184, 3380, 2307.7],
  ]) {
    const result = simulate(plan, 0, 12, { id })
    assert.deepEqual([result.water, result.savings, result.carbon], [water, savings, carbon])
    assert.match(assumptionsFor({ id })[0], /EIA 2024/)
  }
  assert.match(assumptionsFor({ id: 'osm-1234' })[0], /Generic scenario/)
})

test('installation has zero accrued benefits and year 20 has exactly 20 operating periods', () => {
  const points = trajectory([{ type: 'solar' }])
  assert.equal(points[0].netValue, -24000)
  assert.equal(points[0].netCarbon, -7200)
  assert.equal(points[1].cumulativeSavings, 1500)
  const multiplier = (1 - 0.995 ** 20) / 0.005
  assert.ok(Math.abs(points[20].cumulativeSavings - 1500 * multiplier) < 1)
  assert.ok(Math.abs(points[20].cumulativeCarbon - 5000 * multiplier) < 1)
})

test('distant cooling does not stack and peak agrees with heat layer', () => {
  const tree = { type: 'tree', x: 0, z: 0 }
  const near = [tree, { ...tree, x: 6 }]
  assert.equal(simulate([tree, { ...tree, x: 200 }]).coolingF, simulate([tree]).coolingF)
  assert.equal(simulate(near).coolingF, coolingAt(0, 0, near))
  assert.ok(simulate(near).coolingF > simulate([tree]).coolingF)
  assert.equal(simulate([tree, { type: 'canopy' }], 10, 0).shade, 0)
})
