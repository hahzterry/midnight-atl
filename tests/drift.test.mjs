import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createDriftScore} from '../src/drift.js'

const turning = {kmh:72, speed:19, lateral:5, slip:.68, impact:0}
const straight = {...turning, lateral:0, slip:0}

test('only sideways driving in free roam earns points, and impacts cancel the chain', ()=>{
  const score=createDriftScore()
  score.update(.2,turning,false)
  score.update(.2,{...turning,lateral:0},true)
  score.update(.2,{...turning,speed:-8},true)
  assert.equal(score.current.points,0)
  score.update(.2,turning,true)
  assert.ok(score.current.points>0)
  score.update(.1,{...turning,impact:.54},true)
  score.update(1,straight,true)
  assert.equal(score.current.points,0)
  assert.equal(score.best,0)
})

test('linked slides bank a personal best only after a clean exit', ()=>{
  const score=createDriftScore()
  score.update(.2,turning,true)
  const first=score.current.points
  score.update(.6,straight,true)
  score.update(.2,turning,true)
  assert.equal(score.current.points,first*2)
  assert.equal(score.best,0)
  score.update(.9,straight,true)
  assert.equal(score.best,Math.floor(2*first))
  assert.equal(score.current.title,'NEW DRIFT BEST')
  score.update(.2,turning,true)
  assert.equal(score.current.points,first)
  score.clear()
  assert.equal(score.current.points,0)
  assert.equal(score.best,Math.floor(first*2))
})
