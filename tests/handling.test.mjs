import {raceDriver} from './driver.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {circuits, createDrive} from '../src/drive.js'

function advance(drive, seconds, input, wetness = 0, hz = 60) {
  for (let frame = 0; frame < Math.round(seconds * hz); frame++) drive.update(1 / hz, input, wetness)
}

test('street and track accelerate, shift, and integrate equally at different render rates', () => {
  const street = createDrive(), track = createDrive(), lowerFPS = createDrive()
  track.setTuning('track')
  advance(street, 4, {throttle: 1})
  advance(track, 4, {throttle: 1})
  advance(lowerFPS, 4, {throttle: 1}, 0, 30)
  assert.ok(street.player.kmh > 90 && street.player.kmh < 120)
  assert.ok(track.player.kmh > street.player.kmh + 5)
  assert.ok(street.player.gear >= 2 && street.player.rpm < 7600)
  assert.ok(Math.abs(street.player.z - lowerFPS.player.z) < 0.001)
})

test('braking engages reverse after stopping, then drive can be reselected', () => {
  const game = createDrive()
  advance(game, 2.5, {throttle: 1})
  const initialSpeed = game.player.speed
  advance(game, 1.1, {brake: 1})
  assert.ok(game.player.speed > 0 && game.player.speed < initialSpeed - 7)
  assert.ok(game.player.pitch < -0.01)
  advance(game, 3, {brake: 1})
  assert.equal(game.player.gear, -1)
  assert.ok(game.player.speed < -2)
  advance(game, 4, {throttle: 1})
  assert.ok(game.player.gear > 0 && game.player.speed > 3)
})

test('handbrake brings the rear tyres into slip and releasing it recovers grip', () => {
  const game = createDrive()
  advance(game, 4, {throttle: 1}, 0.7)
  advance(game, 0.7, {handbrake: true, steer: 0.7}, 0.7)
  assert.ok(game.player.slip > 0.5 && game.player.roll > 0.014)
  assert.ok(game.player.heading < -0.1 && game.player.x > 3)
  advance(game, 4, {}, 0.7)
  assert.ok(game.player.slip < 0.08)
})

test('front bumper resolves solid walls and traffic', () => {
  for (const city of [
    {colliders: [{minX: -14, maxX: 14, minZ: -20, maxZ: -16}]},
    {traffic: [{x: 3, z: -17, heading: 0, radius: 1.42}]},
  ]) {
    const game = createDrive(city)
    advance(game, 5, {throttle: 1})
    assert.ok(game.player.z > -16 && game.player.kmh < 4 && game.player.impactCount >= 1)
  }
})

test('two AI drivers, two timed laps, finish result, retry, and free roam', () => {
  const game = createDrive()
  game.startRace()
  const grid = game.player.z
  advance(game, 2, {throttle: 1})
  assert.equal(game.race.phase, 'countdown')
  assert.equal(game.player.z, grid)
  for (let frame = 0; frame < 120 * 60 && !game.race.result; frame++)
    game.update(1 / 60, raceDriver(game), 0.35)
  assert.equal(game.race.phase, 'finished')
  assert.equal(game.race.lap, 2)
  assert.equal(game.rivals.length, 2)
  assert.ok(game.rivals.every(ai => ai.distance >= game.race.length * 2))
  assert.equal(game.race.result.position, 3)
  assert.ok(game.race.result.time > 60 && game.race.result.time < 120)
  assert.equal(game.race.best, game.race.result.time)
  assert.ok(Math.abs(game.player.z - 22) < 0.4)
  game.startRace()
  assert.equal(game.race.phase, 'countdown')
  assert.equal(game.race.time, 0)
  game.freeRoam()
  assert.equal(game.rivals.length, 0)
  assert.equal(game.race.phase, 'roam')
})

test('recovering in either mode restarts clear of occupied road space and preserves race progress', () => {
  const city = {roads: [{x1: 0, z1: -96, x2: 0, z2: 48}], traffic: []}
  const game = createDrive(city)
  game.startRace()
  advance(game, 3, {})
  advance(game, 4.1, {throttle: 0.55})
  assert.ok(game.race.checkpoint > 0)
  const index = game.race.checkpoint, elapsed = game.race.time
  const last = game.race.route[index - 1]
  city.traffic.push({...last, type: 1, heading: 0, radius: 1.55, speed: 0})
  game.resetCar()
  assert.equal(game.race.checkpoint, index)
  assert.equal(game.race.time, elapsed)
  assert.equal(game.player.speed, 0)
  assert.ok(Math.hypot(game.player.x - last.x, game.player.z - last.z) >= 5)
  game.freeRoam()
  Object.assign(game.player, {x: last.x, z: last.z})
  game.resetCar()
  assert.ok(Math.hypot(game.player.x - last.x, game.player.z - last.z) >= 5)
  assert.equal(game.race.phase, 'roam')
})

test('opponents brake for bends, stay within road grip and pull off after finishing', () => {
  const game = createDrive()
  game.startRace()
  const headings = game.rivals.map(car => car.heading)
  let peakCornerAcceleration = 0
  for (let frame = 0; frame < 120 * 60; frame++) {
    game.update(1 / 60, {}, 0.5)
    game.rivals.forEach((car, i) => {
      const diff = car.heading - headings[i]
      const yawPerSecond = Math.atan2(Math.sin(diff), Math.cos(diff)) * 60
      peakCornerAcceleration = Math.max(peakCornerAcceleration, Math.abs(yawPerSecond * car.speed))
      headings[i] = car.heading
    })
  }
  assert.ok(peakCornerAcceleration > 3 && peakCornerAcceleration < 10.8)
  assert.ok(game.rivals.every(car => car.distance >= 2 * game.race.length && car.speed < 0.1))
  const [one, two] = game.rivals
  assert.ok(Math.hypot(one.x - two.x, one.z - two.z) > 5)
})


test('Midtown After Dark alternates turns, completes in heavy rain, and preserves separate bests', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const historic = 'midnight-atl/shinjuku-circuit/v1'
  const records = new Map([[historic, '87.25']])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: {getItem: key => records.get(key), setItem: (key, time) => records.set(key, time)},
  })
  try {
    const game = createDrive()
    game.setTuning('fastback')
    game.startRace('neon')
    assert.equal(game.race.name, 'Midtown After Dark')
    assert.equal(game.race.best, null)
    assert.equal(game.race.length, circuits.find(c => c.id === 'neon').length)
    const passed = new Set()
    let maxBrake = 0, left = 0, right = 0
    for (let i = 0; i < 120 * 60 && !game.race.result; i++) {
      passed.add(game.race.checkpoint)
      game.update(1 / 60, raceDriver(game), 1)
      for (const rival of game.rivals) {
        maxBrake = Math.max(maxBrake, rival.brake)
        left = Math.min(left, rival.steer)
        right = Math.max(right, rival.steer)
      }
    }
    assert.equal(passed.size, game.race.route.length)
    assert.equal(game.race.phase, 'finished')
    assert.equal(game.race.lap, 1)
    assert.ok(left < -0.2 && right > 0.2 && maxBrake > 0.5)
    const record = game.race.result.time
    assert.equal(game.race.result.isBest, true)
    game.startRace()
    assert.equal(game.race.id, 'shinjuku')
    assert.equal(game.race.best, 87.25)
    assert.equal(records.get(historic), '87.25')
    const newSession = createDrive()
    newSession.startRace('neon')
    assert.equal(newSession.race.best, record)
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else delete globalThis.localStorage
  }
})

test('a retry keeps grid slots clear of traffic through countdown', () => {
  const city = {traffic: [{x: 3, z: 12, heading: Math.PI, speed: 8}]}
  const game = createDrive(city)
  game.startRace('neon')
  game.resetCar()
  for (const car of [game.player, ...game.rivals]) assert.ok(Math.abs(car.x - 3) > 2.2)
  advance(game, 3, {})
  assert.equal(game.race.phase, 'racing')
})

test('the fastback and both coupe trims recover from a wet handbrake slide', () => {
  const speeds = []
  for (const trim of ['street', 'fastback', 'track']) {
    const game = createDrive()
    game.setTuning(trim)
    advance(game, 4, {throttle: 1}, 0.35)
    speeds.push(game.player.kmh)
    advance(game, 2 / 3, {handbrake: true, steer: 0.72}, 0.5)
    assert.ok(game.player.slip > 0.7)
    advance(game, 5 / 3, {}, 0.5)
    assert.ok(game.player.slip < 0.03 && Math.abs(game.player.yawRate) < 0.05)
    assert.ok(game.player.kmh > 65)
  }
  assert.ok(speeds[0] < speeds[1] && speeds[1] < speeds[2])
})

test('the four tyres carry the car through acceleration, brake dive and a right turn', () => {
  const game = createDrive(), p = game.player
  const checkLoads = () => {
    assert.ok(p.wheelLoads.every(load => load > 0))
    assert.ok(Math.abs(p.wheelLoads.reduce((sum, load) => sum + load, 0) - 1420 * 9.81) < 1e-6)
    assert.ok(p.wheelTravel.every(travel => Math.abs(travel) <= 0.105))
  }
  checkLoads()
  advance(game, 1.5, {throttle: 1})
  checkLoads()
  assert.ok(p.wheelLoads[2] > p.wheelLoads[0])
  assert.ok(p.wheelTravel[0] < 0 && p.wheelTravel[2] > 0)
  advance(game, 0.5, {brake: 1})
  checkLoads()
  assert.ok(p.wheelLoads[0] > p.wheelLoads[2] * 2)
  assert.ok(p.wheelTravel[0] > 0 && p.wheelTravel[2] < 0)
  game.resetCar()
  p.vz = -18
  advance(game, 0.8, {steer: 0.65})
  checkLoads()
  assert.ok(p.wheelLoads[0] > p.wheelLoads[1] && p.wheelLoads[2] > p.wheelLoads[3])
  assert.ok(p.wheelTravel[0] > 0 && p.wheelTravel[1] < 0)
  assert.ok(p.wheelAngles[1] > p.wheelAngles[0] && p.wheelAngles[0] > 0)
  assert.ok(p.wheelSpins[0] > p.wheelSpins[1])
  const before = [...p.wheelSpins]
  advance(game, 0.25, {handbrake: true})
  assert.ok(p.wheelSpins[0] > before[0])
  assert.deepEqual(p.wheelSpins.slice(2), before.slice(2))
})

test('wet roads increase stopping distance and turning uses part of the traction budget', () => {
  const stop = wet => {
    const game = createDrive(), p = game.player
    p.vz = -100 / 3.6
    const start = p.z
    for (let i = 0; i < 600 && (!i || p.kmh > 0.25); i++)
      game.update(1 / 120, {throttle: 1, brake: 1}, wet)
    assert.ok(p.kmh < 0.25 && p.gear > 0)
    return start - p.z
  }
  const dry = stop(0), damp = stop(0.35), rain = stop(1)
  assert.ok(dry > 30 && dry < 39 && dry < damp && damp < rain && rain > dry * 1.2)
  const powered = (steer, wet) => {
    const game = createDrive()
    game.player.vz = -20
    advance(game, 0.8, {throttle: 1, steer}, wet)
    return game.player
  }
  const straight = powered(0, 0), turn = powered(1, 0), wetTurn = powered(1, 1)
  assert.ok(turn.kmh < straight.kmh - 3)
  assert.ok(wetTurn.x < turn.x && wetTurn.slip > turn.slip)
})

test('wet launch stays straight and steering, slide and recovery agree at 30 and 120 Hz', () => {
  const sequence = hz => {
    const game = createDrive()
    game.setTuning('fastback')
    const p = game.player, start = p.x
    advance(game, 6, {throttle: 1}, 1, hz)
    assert.ok(Math.abs(p.x - start) < 0.001)
    advance(game, 0.5, {steer: 0.6, handbrake: true}, 1, hz)
    advance(game, 0.4, {steer: -0.2}, 1, hz)
    advance(game, 2, {}, 1, hz)
    return p
  }
  assert.deepEqual(sequence(30), sequence(120))
})

test('a glancing impact turns the nose away, preserves forward momentum and reports current speed', () => {
  const game = createDrive({colliders: [{minX: 4, maxX: 5, minZ: -100, maxZ: 100}]})
  const p = game.player
  Object.assign(p, {heading: -0.3, vx: 6, vz: -19})
  game.update(1 / 120)
  assert.equal(p.impactCount, 1)
  assert.ok(p.yawRate < 0 && p.speed > 14)
  assert.equal(p.kmh, Math.hypot(p.vx, p.vz) * 3.6)
  advance(game, 1, {})
  assert.ok(p.x < 3.1 && Math.abs(p.yawRate) < 0.05 && p.speed > 12)
})

test('map travel uses a clear nearby spot in free roam and never interrupts a race', () => {
  const city = {
    bounds: {minX: -100, maxX: 100, minZ: -100, maxZ: 100},
    traffic: [{x: 30, z: 0}], colliders: [],
  }
  const game = createDrive(city), p = game.player
  advance(game, 1, {throttle: 1})
  assert.equal(game.travelTo(30, 0, Math.PI / 2), true)
  assert.ok(Math.abs(p.x - 30) >= 5 && Math.abs(p.z) < 1e-6)
  assert.equal(p.heading, Math.PI / 2)
  assert.equal(p.kmh, 0)
  const destination = p.x
  city.colliders.push({minX: -80, maxX: -40, minZ: -80, maxZ: -40})
  assert.equal(game.travelTo(-60, -60), false)
  assert.equal(game.travelTo(500, 500), false)
  assert.equal(game.travelTo(NaN, 0), false)
  assert.equal(p.x, destination)
  game.startRace()
  const grid = p.z
  assert.equal(game.travelTo(0, 0), false)
  assert.equal(p.z, grid)
  advance(game, 3, {})
  assert.equal(game.travelTo(0, 0), false)
  assert.equal(p.z, grid)
})
