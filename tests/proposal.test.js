import assert from 'node:assert/strict'
import test from 'node:test'
import { buildProposal, fundFor, planGeoJSON, proposalText } from '../src/proposal.js'
import { tools } from '../src/model.js'

const items = [{ type: 'tree', variant: 'red-maple', x: 5, z: 5 }, { type: 'tree', variant: 'red-maple', x: 15, z: 5 }, { type: 'sail', x: 0, z: 0 }]
const input = {
  campusName: 'IU Bloomington', fund: fundFor('iu-bloomington'), from: 'Dorm', to: 'Library', minutes: 10, meters: 800,
  hourLabel: '2 PM', sun: { before: 9, after: 6 }, feels: { tempF: 88, humidity: 55, shade: 93, sun: 108, label: 'danger' },
  years: [{ year: 0, sun: 8 }, { year: 20, sun: 4 }], day: { before: 8, after: 5 }, items, tools,
}

test('proposal adds up, reads cleanly and leaves gaps visible', () => {
  const p = buildProposal(input), text = proposalText(p)
  assert.equal(p.total, 2 * 750 + 8000)
  assert.match(text, /On an 88°F day/)
  assert.match(text, /2 shade trees and 1 shade sail /)
  assert.match(text, /\[Your name\]/)
  assert.doesNotMatch(text, /undefined|NaN|\$\{|[{}]/)
})

test('student measurements replace the gaps and are never invented', () => {
  const blank = proposalText(buildProposal(input))
  assert.doesNotMatch(blank, /We counted|We measured/)
  const text = proposalText(buildProposal({ ...input, answers: { name: 'A', supporter: 'B', count: '84', sunF: '96', shadeF: '83.5' } }))
  assert.match(text, /We counted 84 people/)
  assert.match(text, /a difference of 12.5°F/)
})

test('planting map uses longitude then latitude', () => {
  const g = planGeoJSON({ center: [-86.5, 39.2] }, { line: [[0, 0], [100, 0]] }, items, tools)
  assert.equal(g.features.length, 4)
  const [lon, lat] = g.features[1].geometry.coordinates
  assert.ok(lon > -86.5 && lon < -86.49 && lat < 39.2 && lat > 39.19)
})
