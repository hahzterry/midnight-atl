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

// Follow the checkpoints through the public input API including a wet two-lap event.
function raceDriver(game) {
  const race = game.race, p = game.player
  const gate = race.route[race.checkpoint], count = race.route.length
  const previous = race.route[(race.checkpoint + count - 1) % count]
  const next = race.route[(race.checkpoint + 1) % count]
  const bearing = Math.atan2(p.x - gate.x, p.z - gate.z) - p.heading
  const angle = Math.atan2(Math.sin(bearing), Math.cos(bearing))
  const distance = Math.hypot(gate.x - p.x, gate.z - p.z)
  const straight = (gate.x - previous.x) * (next.z - gate.z) === (gate.z - previous.z) * (next.x - gate.x)
  const target = Math.max(4, Math.min(18, 17 / (1 + 1.3 * Math.abs(angle)),
    straight ? 22 : Math.sqrt(30 + Math.max(0, distance - 10) * 8)))
  return {throttle: p.speed < target ? 0.56 : 0, brake: p.speed > target + 0.4 ? 0.5 : 0,
    steer: Math.max(-1, Math.min(1, -angle * 2.3 - p.yawRate * 0.7))}
}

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


test('Neon Switchback alternates turns, completes in heavy rain, and preserves separate bests', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const historic = 'midnight-shift/shinjuku-circuit/v1'
  const records = new Map([[historic, '87.25']])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: {getItem: key => records.get(key), setItem: (key, time) => records.set(key, time)},
  })
  try {
    const game = createDrive()
    game.setTuning('fastback')
    game.startRace('neon')
    assert.equal(game.race.name, 'Neon Switchback')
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
