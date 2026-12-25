import { parseBrief } from '../src/advisor.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createReviewer, matchPlan, reviewPrompt, reviewQuestion} from '../src/review.js'

test('semantic match ranks feasible strategies by the modeled priority and handles ties', () => {
  const plans = [{name:'A',deltaMetrics:{water:58,energy:6}}, {name:'B',deltaMetrics:{water:62,energy:6}}]
  assert.match(matchPlan([0,0,0.7,0], plans), /B has/)
  assert.match(matchPlan([0,0.6,0,0], plans), /A and B tie/)
  assert.match(matchPlan([0,0,0,0], plans), /No close match/)
  assert.match(matchPlan([0.4,0,0,0], plans), /None/)
  assert.equal(plans[0].name, 'A')
})
test('generated questions use existing interventions and exclude made-up quantities', () => {
  const prompt = reviewPrompt({additions:[{type:'tree'}, {type:'tree'}, {type:'garden'}]}, 'cooling')
  assert.match(prompt, /shade trees and building rain gardens/)
  assert.doesNotMatch(prompt, /solar/)
  assert.equal(reviewQuestion('How will the university maintain the trees? Extra.'), 'How will the university maintain the trees?')
  assert.equal(reviewQuestion('Will this cost $400?'), '')
  assert.equal(reviewQuestion('Not a question.'), '')
})
test('an unavailable worker preserves rule based planning and can retry', () => {
  const worker = { postMessage(){}, terminate(){} }
  const reviewer = createReviewer(() => worker)
  let last
  reviewer.ask('test', (msg, done) => { last = {msg,done} })
  worker.onerror()
  assert.equal(last.done, true)
  assert.match(last.msg,/plans are still available/)
  reviewer.ask('test', (msg, done) => { last = {msg,done} })
  worker.onmessage({data:{text:'How will students get to class?'}})
  assert.match(last.msg,/AI discussion draft/)
  assert.equal(last.done, true)
  reviewer.stop()
})

test('small explicit budgets do not silently reset to the default cap', () => {
  assert.equal(parseBrief('Shade with $1.').budget, 1)
  assert.equal(parseBrief('Spend $0 today').budget, 0)
})
