import test from 'node:test'
import assert from 'node:assert/strict'
import { waterBalance } from '../src/storm.js'

test('25 mm on 100 square metres, 60% capture and a 750 L tank', () => {
  assert.deepEqual(waterBalance(100, 25, .6, 750),
    { rainfall: 2500, retained: 1500, stored: 750, overflow: 250 })
})
test('all water accounted for at both storage and infiltration limits', () => {
  for (const depth of [0, 1, 100]) for (const rate of [0, .68, 1])
    for (const capacity of [0, 500, 10000]) {
      const b = waterBalance(100, depth, rate, capacity)
      assert.equal(b.rainfall, b.stored + b.retained + b.overflow)
      assert.ok(b.stored <= capacity && b.overflow >= 0)
    }
  assert.throws(() => waterBalance(1, 1, 2, 0), RangeError)
})
