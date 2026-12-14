import test from 'node:test'
import assert from 'node:assert/strict'
import {createDrive} from '../src/drive.js'
import {nextTurn} from '../src/navigation.js'

function raceAt(id, checkpoint, player) {
  const drive = createDrive()
  drive.startRace(id)
  Object.assign(drive.race, {phase: 'racing', checkpoint})
  Object.assign(drive.player, player)
  return drive
}

for (const [id, direction, index, z, advance] of [
  ['shinjuku', 'right', 2, -165, 191.5],
  ['neon', 'left', 1, -96, 122.5],
]) {
  test(id + ' warns in advance, keeps the turn through gate credit and guides an overshoot back', () => {
    const drive = raceAt(id, 0, {})
    const {race, player} = drive
    const guide = () => nextTurn(race, player)
    assert.equal(guide().direction, direction)
    assert.equal(guide().metres, advance)

    race.checkpoint = index
    Object.assign(player, {z: z + 8.61, vz: -6})
    assert.equal(guide().direction, direction)
    drive.update(1 / 60)
    assert.equal(race.checkpoint, index + 1)
    assert.equal(guide().direction, direction)
    assert.ok(guide().metres > 8 && guide().metres < 8.6)

    player.z = z - 2
    assert.equal(guide().direction, direction)
    assert.equal(guide().metres, 0)
    player.z = z - 16
    assert.equal(guide().direction, 'uturn')
    assert.equal(guide().metres, 16)
    player.heading = Math.PI
    assert.equal(guide().direction, direction === 'right' ? 'left' : 'right')
    assert.equal(guide().metres, 16)

    drive.resetCar()
    assert.equal(race.checkpoint, index + 1)
    assert.equal(guide().direction, 'right')
    assert.equal(guide().metres, id === 'neon' ? 75 : 138)
  })
}

test('a driver heading back down the opening straight gets a U-turn', () => {
  const {race, player} = raceAt('neon', 0, {heading: Math.PI})
  assert.equal(nextTurn(race, player).direction, 'uturn')
})

test('lap one looks through the line to the next corner and the final lap shows the flag', () => {
  const {race, player} = raceAt('shinjuku', 10, {z: 35})
  assert.deepEqual(nextTurn(race, player), {direction:'right', metres:200, title:'Right turn'})
  race.lap = race.laps
  assert.deepEqual(nextTurn(race, player), {direction:'flag', metres:13, title:'Finish'})
})

test('after missing the line, rejoin from the correct side and cross north to finish', () => {
  const drive = raceAt('neon', 14, {x:-7, z:22.02, vz:-8})
  const {race, player} = drive
  drive.update(1 / 60)
  assert.equal(race.phase, 'racing')
  assert.equal(nextTurn(race, player).direction, 'uturn')
  Object.assign(player, {x:3, z:21.97, heading:Math.PI, vz:8})
  assert.equal(nextTurn(race, player).title, 'Rejoin course')
  drive.update(1 / 60)
  assert.equal(race.phase, 'racing')
  assert.equal(nextTurn(race, player).direction, 'uturn')
  Object.assign(player, {heading:0, vz:-8})
  assert.equal(nextTurn(race, player).direction, 'flag')
  drive.update(1 / 60)
  assert.equal(race.phase, 'finished')
  assert.deepEqual(nextTurn(race, player), {direction:'flag', metres:0, title:'Finish'})
})
