// Metres, seconds and radians. The render model faces -Z. Positive steering turns right.
import {FINISH, FINISH_HALF_WIDTH, findCourse} from './routes.js'
export {circuits} from './routes.js'

const STEP = 1 / 120
const G = 9.81
const MASS = 1420
const FRONT = 1.2
const REAR = 1.47
const TYRE_RADIUS = 0.34
const RATIOS = [0, 3.36, 2.19, 1.57, 1.23, 1.0, 0.80]
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const approach = (a, b, rate, t) => a + (b - a) * (1 - Math.exp(-rate * t))
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const lerp = (a, b, t) => a + (b - a) * t
const SPAWN = {x: 3, z: 38}
const tunes = {
  street: {boost: 1, shift: 0.16, spring: 1, mu: 1.15, inertia: 2410, steering: 8.8},
  track: {boost: 1.20, shift: 0.095, spring: 1.22, mu: 1.22, inertia: 2410, steering: 9.8},
  fastback: {boost: 1.13, shift: 0.082, spring: 1.17, mu: 1.25, inertia: 2050, steering: 11.4},
}

function readBest(key) {
  try {
    const seconds = Number(globalThis.localStorage?.getItem(key))
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null
  } catch { return null }
}

function newPlayer() {
  return {
    ...SPAWN, y: 0, heading: 0, vx: 0, vz: 0, speed: 0, kmh: 0, rpm: 980, gear: 1,
    steer: 0, roll: 0, pitch: 0, wheelSpin: 0, brake: 0, throttle: 0, suspension: 0.5,
    slip: 0, impact: 0, yawRate: 0, lateral: 0, rollVelocity: 0, pitchVelocity: 0,
    verticalVelocity: 0, shiftTimer: 0, reverseTimer: 0, impactCount: 0,
  }
}

function powertrain(p, u, input, dt, tune) {
  const throttle = clamp(Number(input.throttle) || 0, 0, 1)
  const brakeInput = clamp(Number(input.brake) || 0, 0, 1)
  if (Math.abs(u) < 0.65 && brakeInput > 0.1 && throttle < 0.1) p.reverseTimer += dt
  else if (u > 0.65 || throttle > 0.1) p.reverseTimer = 0

  if (p.reverseTimer > 0.36) p.gear = -1
  if (p.gear < 0 && throttle > 0.1 && u > -0.8) p.gear = 1
  const reverse = p.gear < 0
  const accelerator = reverse ? brakeInput : throttle
  p.brake = reverse ? throttle : brakeInput
  p.throttle = accelerator
  const wheelRPM = Math.abs(u) * 60 / (2 * Math.PI * TYRE_RADIUS)
  let ratio = reverse ? 3.3 : RATIOS[p.gear]
  let engineRPM = wheelRPM * ratio * 3.91
  p.shiftTimer = Math.max(0, p.shiftTimer - dt)
  if (!reverse && p.shiftTimer === 0) {
    let gear = p.gear
    if (engineRPM > 6980 && gear < 6) gear++
    else if (engineRPM < 2600 && gear > 1) gear--
    if (gear !== p.gear) {
      p.gear = gear
      p.shiftTimer = tune.shift
      ratio = RATIOS[gear]
      engineRPM = wheelRPM * ratio * 3.91
    }
  }
  const clutchRPM = 980 + accelerator * 1900 * Math.max(0, 1 - Math.abs(u) / 10)
  p.rpm = approach(p.rpm, clamp(Math.max(clutchRPM, engineRPM), 900, 7560), 12, dt)
  const torque = 346 + 89 * Math.exp(-Math.pow((p.rpm - 4300) / 2400, 2))
  const limiter = reverse ? 1 - clamp((Math.abs(u) - 10) / 2, 0, 1) : 1 - clamp((engineRPM - 7200) / 350, 0, 1)
  return torque * tune.boost * ratio * 3.91 * 0.89 / TYRE_RADIUS * accelerator *
    (p.shiftTimer > 0 ? 0.28 : 1) * limiter * (reverse ? -1 : 1)
}

function suspension(p, ax, ay, dt, tune) {
  // Body rotation and heave are damped springs. Road ripples are spatial so parked wheels rest.
  const pitchTarget = clamp(ax * 0.0052, -0.076, 0.068)
  const rollTarget = clamp(ay * 0.0062, -0.086, 0.086)
  const spring = tune.spring
  p.pitchVelocity += ((pitchTarget - p.pitch) * 99 * spring - p.pitchVelocity * 14) * dt
  p.rollVelocity += ((rollTarget - p.roll) * 112 * spring - p.rollVelocity * 15) * dt
  p.pitch += p.pitchVelocity * dt
  p.roll += p.rollVelocity * dt
  const ripple = (Math.sin(p.z * 0.94 + p.x * 0.15) * 0.007 + Math.sin(p.x * 1.7 + p.z * 0.44) * 0.004)
    * Math.min(1, Math.abs(p.speed) / 5)
  p.verticalVelocity += ((ripple - p.y) * 140 - p.verticalVelocity * 15) * dt
  p.y += p.verticalVelocity * dt
  p.suspension = clamp(0.5 - p.y * 4 + p.pitch * 1.35, 0, 1)
}

function integrate(p, input, wetness, dt, tune) {
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading)
  const u = -sin * p.vx - cos * p.vz
  const v = cos * p.vx - sin * p.vz
  const speed = Math.abs(u)
  const handbrake = input.handbrake ? 1 : 0
  const steerInput = clamp(Number(input.steer) || 0, -1, 1)
  // A progressive rack gives analogue sticks a fine centre and keeps keyboard
  // corrections small at speed. Faster return permits quick changes of direction.
  const maxAngle = 0.61 / (1 + speed * 0.034 + speed * speed * 0.00098)
  const steerTarget = steerInput * (0.72 + 0.28 * Math.abs(steerInput)) * maxAngle
  const steerRate = steerInput * p.steer > 0 ? tune.steering : 14
  p.steer = approach(p.steer, steerTarget, steerRate, dt)
  const mu = tune.mu - 0.25 * clamp(wetness, 0, 1)
  const engine = powertrain(p, u, input, dt, tune)
  const drag = 0.44 * u * speed + 195 * Math.tanh(u * 2.5)
  const brakeForce = (p.brake * 14800 + handbrake * 3300) * Math.tanh(u * 2.8)
  const longitudinal = clamp(engine - brakeForce, -mu * MASS * G, mu * MASS * G) - drag
  const frontLoad = MASS * G * REAR / (FRONT + REAR) - longitudinal * 0.43 / (FRONT + REAR)
  const rearLoad = MASS * G - frontLoad
  // ABS retains steering under braking. Rear drive and braking share the
  // available tyre grip with cornering, while the handbrake can lock the rear.
  const brakeUse = Math.min(0.87, Math.abs(brakeForce) / (mu * MASS * G))
  const frontLimit = frontLoad * mu * Math.sqrt(1 - brakeUse * brakeUse)
  const rearUse = Math.min(0.9, Math.max(brakeUse * 0.83, Math.abs(engine) * 0.68 / (rearLoad * mu)))
  const rearLimit = rearLoad * mu * Math.sqrt(1 - rearUse * rearUse) * (1 - handbrake * 0.69)
  const denom = Math.max(3.4, speed)
  const frontSlip = Math.atan((u * Math.tan(p.steer) - v - FRONT * p.yawRate) / denom)
  const rearSlip = Math.atan((-v + REAR * p.yawRate) / denom)
  const frontForce = frontLimit * Math.tanh(frontSlip * 8.3)
  const rearForce = rearLimit * Math.tanh(rearSlip * 9.3)
  // Resolve the turned front wheel's force into the chassis frame so a
  // coasting turn scrubs speed rather than introducing kinetic energy.
  const ay = (frontForce * Math.cos(p.steer) + rearForce) / MASS
  const ax = (longitudinal - frontForce * Math.sin(p.steer)) / MASS
  p.vx += (-sin * ax + cos * ay) * dt
  p.vz += (-cos * ax - sin * ay) * dt
  // Modest stability assistance allows sustained slides, especially on the handbrake.
  const slide = clamp((Math.abs(rearSlip) - 0.095) * 4, 0, 1)
  const recovery = slide * (1 - Math.abs(steerInput)) * (1 - handbrake)
  const yawDamping = (1 - handbrake * 0.78) * (1.15 + speed * 0.038) + recovery * 1.6
  p.yawRate += ((FRONT * frontForce - REAR * rearForce) / tune.inertia - yawDamping * p.yawRate) * dt
  // Restore alignment when a slide is released, without fighting counter-steer.
  p.yawRate += recovery * Math.atan2(v, Math.max(speed, 4)) * 4.1 * dt
  p.yawRate = clamp(p.yawRate, -3.15, 3.15)
  p.heading -= p.yawRate * dt
  p.x += p.vx * dt
  p.z += p.vz * dt
  p.speed = u
  p.lateral = v
  p.kmh = Math.hypot(p.vx, p.vz) * 3.6
  p.wheelSpin += u / TYRE_RADIUS * dt
  p.slip = approach(p.slip, clamp((Math.abs(rearSlip) - 0.055) * 2.8 + handbrake * Math.min(speed / 23, 0.45), 0, 1), 7, dt)
  p.impact = Math.max(0, p.impact - dt * 1.9)
  suspension(p, ax, ay, dt, tune)
}

function resolveContact(p, nx, nz, depth, vx = 0, vz = 0) {
  p.x += nx * (depth + 0.003)
  p.z += nz * (depth + 0.003)
  const closing = (p.vx - vx) * nx + (p.vz - vz) * nz
  if (closing >= 0) return
  const impact = Math.min(1, -closing / 16)
  if (impact > 0.22 && impact > p.impact + 0.11) p.impactCount++
  p.impact = Math.max(p.impact, impact)
  p.vx -= nx * closing * 1.15
  p.vz -= nz * closing * 1.15
  p.yawRate *= 0.72
  p.pitchVelocity += impact * 0.35 * (-Math.sin(p.heading) * nx - Math.cos(p.heading) * nz)
}

function boxContact(p, box, cx, cz, r) {
  const qx = clamp(cx, box.minX, box.maxX), qz = clamp(cz, box.minZ, box.maxZ)
  const dx = cx - qx, dz = cz - qz, d2 = dx * dx + dz * dz
  if (d2 >= r * r) return
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2)
    resolveContact(p, dx / d, dz / d, r - d)
    return
  }
  const left = cx - box.minX, right = box.maxX - cx, top = cz - box.minZ, bottom = box.maxZ - cz
  const edge = Math.min(left, right, top, bottom)
  resolveContact(p, edge === left ? -1 : edge === right ? 1 : 0,
    edge === top ? -1 : edge === bottom ? 1 : 0, r + edge)
}

function contacts(p, city, rivals) {
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading), radius = 0.9
  for (const offset of [-1.14, 1.14]) {
    let cx = p.x - sin * offset, cz = p.z - cos * offset
    for (const wall of city.colliders || []) {
      if (cx < wall.minX - radius || cx > wall.maxX + radius || cz < wall.minZ - radius || cz > wall.maxZ + radius) continue
      boxContact(p, wall, cx, cz, radius)
      cx = p.x - sin * offset
      cz = p.z - cos * offset
    }
    const b = city.bounds
    if (b) {
      if (cx < b.minX + radius) resolveContact(p, 1, 0, b.minX + radius - cx)
      if (cx > b.maxX - radius) resolveContact(p, -1, 0, cx - b.maxX + radius)
      if (cz < b.minZ + radius) resolveContact(p, 0, 1, b.minZ + radius - cz)
      if (cz > b.maxZ - radius) resolveContact(p, 0, -1, cz - b.maxZ + radius)
    }
    const vehicleContact = other => {
      const dx = (p.x - sin * offset) - other.x, dz = (p.z - cos * offset) - other.z
      if (dx * dx + dz * dz > 17) return
      // City sedans and vans, and the two racing coupés, have distinct footprints.
      const isModel = other.type !== undefined || other.homeLane !== undefined
      const halfSpine = isModel ? (other.type === 1 ? 1.48 : 1.22) : 0
      const otherRadius = isModel ? (other.type === 1 ? 0.95 : 0.92) : (other.radius || 1.42)
      const fx = -Math.sin(other.heading || 0), fz = -Math.cos(other.heading || 0)
      const along = clamp(dx * fx + dz * fz, -halfSpine, halfSpine)
      const gapX = dx - fx * along, gapZ = dz - fz * along
      const limit = radius + otherRadius, d2 = gapX * gapX + gapZ * gapZ
      if (d2 >= limit * limit) return
      const d = Math.sqrt(d2), speed = other.speed || 0
      resolveContact(p, d > 0.001 ? gapX / d : -fz, d > 0.001 ? gapZ / d : fx,
        limit - d, fx * speed, fz * speed)
    }
    for (const car of city.traffic || []) vehicleContact(car)
    for (const car of rivals) vehicleContact(car)
  }
}

function positionOnLine(course, car) {
  const p = course.linePoint(car.distance), angle = course.tangent(car.distance)
  car.x = p.x + Math.cos(angle) * car.lane
  car.z = p.z - Math.sin(angle) * car.lane
  return angle
}

function placeRival(course, car, dt) {
  const angle = positionOnLine(course, car)
  const previous = car.heading
  const desired = angle - Math.atan2(car.laneRate, Math.max(1, car.speed))
  const delta = Math.atan2(Math.sin(desired - previous), Math.cos(desired - previous))
  const maxYaw = dt * 10.2 / Math.max(3, car.speed)
  car.heading = dt ? previous + clamp(delta, -maxYaw, maxYaw) : desired
  const steer = dt ? Math.atan((previous - car.heading) * (FRONT + REAR) / (dt * Math.max(2, car.speed))) : 0
  car.steer = approach(car.steer, steer, 12, dt)
  car.wheelSpin += car.speed / TYRE_RADIUS * dt
}

function updateRival(course, car, rivals, player, city, dt, wetness, raceLength) {
  const roadGrip = 1 - 0.12 * wetness
  let targetSpeed = Math.min(car.cruise, course.cornerSpeed(car.distance)) * roadGrip
  let targetLane = car.homeLane + 0.29 * Math.sin(car.distance * 0.029 + car.homeLane)
  const roadHeading = course.tangent(car.distance)
  const fx = -Math.sin(roadHeading), fz = -Math.cos(roadHeading)
  let nearestHazard = Infinity
  const avoid = other => {
    if (other === car) return
    const dx = other.x - car.x, dz = other.z - car.z
    const forward = dx * fx + dz * fz, across = dx * -fz + dz * fx
    if (forward < -4 || forward > 80 || Math.abs(across) > 34) return
    const ox = -Math.sin(other.heading || 0), oz = -Math.cos(other.heading || 0)
    const alignment = fx * ox + fz * oz, crossing = fx * oz - fz * ox
    if (Math.abs(crossing) > 0.54 && other.speed > 1) {
      // Yield before an intersecting trajectory if both cars would arrive together.
      const ours = (dx * oz - dz * ox) / crossing
      const theirs = (dx * fz - dz * fx) / crossing
      const eta = theirs / other.speed
      if (ours > 0 && eta > -0.35 && eta < 4.8 && Math.abs(ours / Math.max(4, car.speed) - eta) < 1.15)
        targetSpeed = Math.min(targetSpeed, Math.sqrt(2 * 7.2 * Math.max(0, ours - 4.5)))
      return
    }
    const closure = car.speed - (other.speed || 0) * alignment
    const horizon = clamp(closure * 2.4 + 6, 10, 75)
    if (forward > horizon || Math.abs(across) > 3.35 || forward >= nearestHazard) return
    const otherLane = car.lane + across
    const left = otherLane - 3, right = otherLane + 3
    const preferLeft = right > 3.5 || (left >= -3.5 && Math.abs(left - car.homeLane) < Math.abs(right - car.homeLane))
    targetLane = clamp(preferLeft ? left : right, -3.5, 3.5)
    nearestHazard = Math.max(0, forward)
    if (alignment > 0 && forward > 0 && forward < 8 && Math.abs(across) < 1.8)
      targetSpeed = Math.min(targetSpeed, Math.max(2, (other.speed || 0) * 0.9))
  }
  avoid(player)
  for (const other of rivals) avoid(other)
  for (const traffic of city.traffic || []) avoid(traffic)
  const finished = car.distance >= raceLength
  if (finished) {
    // Separate pull-off positions keep the two finishers clear of one another
    // and the next junction. The centre lane stays open for the player.
    targetLane = car.homeLane < 0 ? -8.5 : 2.5
    const pullOff = car.homeLane < 0 ? 69 : 59
    targetSpeed = Math.min(targetSpeed, Math.sqrt(8 * Math.max(0, raceLength + pullOff - car.distance)))
  }
  const laneTargetRate = clamp((targetLane - car.lane) * 1.5, -1.7, 1.7) * clamp(car.speed / 3, 0, 1)
  car.laneRate += clamp(laneTargetRate - car.laneRate, -2.4 * dt, 2.4 * dt)
  car.lane += car.laneRate * dt
  const acceleration = clamp((targetSpeed - car.speed) / dt, -11, car.accel)
  car.brake = approach(car.brake, clamp(-acceleration / 7.4, 0, 1), 12, dt)
  car.speed += acceleration * dt
  car.distance += car.speed * dt
  placeRival(course, car, dt)
  // A crossing vehicle can emerge from behind a corner inside the prediction horizon.
  // Resolve a side contact in track coordinates so the rival remains on its racing line.
  let yaw = course.tangent(car.distance)
  function separate(other) {
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw)
    const dx = car.x - other.x, dz = car.z - other.z
    if (dx * dx + dz * dz >= 21) return
    const along = -dx * Math.sin(yaw) - dz * Math.cos(yaw), side = dx * rightX + dz * rightZ
    const alignment = Math.abs(Math.cos((other.heading || 0) - yaw))
    const sideRadius = 0.96 + lerp(2.2, 0.96, alignment)
    const endRadius = 2.25 + lerp(0.96, 2.2, alignment)
    const required = sideRadius * Math.sqrt(Math.max(0, 1 - (along / endRadius) ** 2))
    if (Math.abs(side) >= required) return
    const push = (side < 0 ? -1 : 1) * (required - Math.abs(side))
    // Side contacts must not push the racer beyond a curb. If the available
    // outside lane is blocked, brake to fall behind the crossing car.
    const offset = finished ? push : clamp(car.lane + push, -3.8, 3.8) - car.lane
    car.lane += offset
    if (Math.abs(offset) < Math.abs(push) - 0.001) {
      const gap = (side + offset) / sideRadius
      const clearance = endRadius * Math.sqrt(Math.max(0, 1 - gap * gap))
      car.distance += Math.sign(along || -1) * Math.max(0, clearance - Math.abs(along))
      car.speed = Math.max(0, car.speed - 10 * dt)
      car.brake = 1
    }
    yaw = positionOnLine(course, car)
    car.speed = Math.max(0, car.speed - Math.min(0.25, Math.abs(offset)) * 0.8)
  }
  for (const other of city.traffic || []) separate(other)
  for (const other of rivals) if (other !== car) separate(other)
}

function parked(p, x, z, heading) {
  Object.assign(p, newPlayer(), {x, z, heading})
}

export function createDrive(city = {}) {
  const player = newPlayer(), rivals = []
  let course = findCourse()
  const bests = new Map()
  const race = {
    ...course.meta, phase: 'roam',
    checkpoint: 0, lap: 1, position: 1, countdown: 0, time: 0, best: readBest(course.bestKey),
    result: null, distance: 0, opponents: 0,
  }
  let accumulator = 0
  let tune = tunes.street
  let gridX = FINISH.x
  function setTuning(trim) { tune = Object.hasOwn(tunes, trim) ? tunes[trim] : tunes.street }
  // Retrying mid-session may put a traffic car directly on a grid slot. Look
  // ahead through the countdown, then stagger the affected slot on the wide avenue.
  function clearGridLane(x, z) {
    const occupied = lane => (city.traffic || []).some(other => {
      const dx = other.x - lane, dz = other.z - z
      const vx = -Math.sin(other.heading || 0) * (other.speed || 0)
      const vz = -Math.cos(other.heading || 0) * (other.speed || 0)
      const arrival = clamp(-(dx * vx + dz * vz) / Math.max(.01, vx * vx + vz * vz), 0, 3.2)
      return Math.abs(dx + vx * arrival) < 2.2 && Math.abs(dz + vz * arrival) < 5
    })
    return [x, 6.5, -6.5, 0].find(lane => !occupied(lane)) ?? x
  }
  function startRace(routeId) {
    course = findCourse(routeId)
    const best = readBest(course.bestKey) || bests.get(course.bestKey) || null
    gridX = clearGridLane(FINISH.x, FINISH.z + 4.5)
    parked(player, gridX, FINISH.z + 4.5, 0)
    Object.assign(race, {...course.meta, best, phase: 'countdown', checkpoint: 0, lap: 1, position: 3, countdown: 3, time: 0,
      distance: 0, opponents: 2, result: null})
    rivals.length = 0
    const colors = [0x94372d, 0x4367a6]
    for (let i = 0; i < 2; i++) {
      const lane = i === 0 ? -3.0 : 1.2
      const car = {distance: i === 0 ? 0 : 4.8, homeLane: lane, lane, laneRate: 0, speed: 0, wheelSpin: 0, steer: 0, brake: 0,
        heading: 0, y: 0, radius: 1.42, color: colors[i], cruise: 24.6 + i * 2.5, accel: 5.8 + i * 0.37}
      car.lane = clearGridLane(FINISH.x + lane, FINISH.z - car.distance) - FINISH.x
      placeRival(course, car, 0)
      rivals.push(car)
    }
    accumulator = 0
  }
  function freeRoam() {
    rivals.length = 0
    Object.assign(race, {phase: 'roam', countdown: 0, time: 0, checkpoint: 0, lap: 1, position: 1,
      distance: 0, opponents: 0, result: null})
  }
  function recoverAt(x, z, heading) {
    const fx = -Math.sin(heading), fz = -Math.cos(heading)
    const blocked = (cx, cz) => {
      const b = city.bounds
      if (b && (cx < b.minX + 2 || cx > b.maxX - 2 || cz < b.minZ + 2 || cz > b.maxZ - 2)) return true
      if ((city.colliders || []).some(wall => cx > wall.minX - 2 && cx < wall.maxX + 2 &&
        cz > wall.minZ - 2 && cz < wall.maxZ + 2)) return true
      return (city.traffic || []).some(car => Math.hypot(car.x - cx, car.z - cz) < 5) ||
        rivals.some(car => Math.hypot(car.x - cx, car.z - cz) < 5)
    }
    for (const side of [0, -3, 3]) {
      for (const along of [0, 6, -6, 12, -12]) {
        const cx = x + fx * along - fz * side, cz = z + fz * along + fx * side
        if (!blocked(cx, cz)) { parked(player, cx, cz, heading); return }
      }
    }
    parked(player, x, z, heading)
  }
  function resetCar() {
    if (race.phase === 'countdown') { parked(player, gridX, FINISH.z + 4.5, 0); return }
    if (race.phase === 'racing') {
      const base = race.checkpoint ? race.route[race.checkpoint - 1] : FINISH, target = race.route[race.checkpoint]
      recoverAt(base.x, base.z, Math.atan2(base.x - target.x, base.z - target.z))
      return
    }
    let best = null, nearest = Infinity
    for (const road of city.roads || []) {
      const dx = road.x2 - road.x1, dz = road.z2 - road.z1
      const len2 = dx * dx + dz * dz
      if (!len2) continue
      const t = clamp(((player.x - road.x1) * dx + (player.z - road.z1) * dz) / len2, 0, 1)
      const x = road.x1 + t * dx, z = road.z1 + t * dz
      const d = Math.hypot(x - player.x, z - player.z)
      if (d >= nearest) continue
      let h = Math.atan2(-dx, -dz)
      if (Math.cos(h - player.heading) < 0) h += Math.PI
      best = {x: x + Math.cos(h) * 3, z: z - Math.sin(h) * 3, h}
      nearest = d
    }
    if (best) recoverAt(best.x, best.z, best.h)
    else recoverAt(SPAWN.x, SPAWN.z, 0)
  }
  function step(dt, input, wetness) {
    if (race.phase === 'countdown') {
      race.countdown = Math.max(0, race.countdown - dt)
      player.rpm = approach(player.rpm, 980 + (input.throttle || 0) * 3200, 7, dt)
      if (race.countdown < 0.00001) { race.phase = 'racing'; race.countdown = 0 }
      return
    }
    const previousZ = player.z
    integrate(player, input, wetness, dt, tune)
    if (race.phase === 'racing' || race.phase === 'finished')
      for (const car of rivals) updateRival(course, car, rivals, player, city, dt, wetness, race.laps * race.length)
    contacts(player, city, rivals)
    if (race.phase !== 'racing') return
    race.time += dt
    const gate = race.route[race.checkpoint]
    const atFinish = race.checkpoint === race.route.length - 1
    const passed = atFinish
      ? previousZ > gate.z && player.z <= gate.z && Math.abs(player.x - gate.x) < FINISH_HALF_WIDTH
      : dist(player, gate) < 8.6
    if (passed) {
      race.checkpoint++
      if (race.checkpoint === race.route.length) {
        race.checkpoint = 0
        if (race.lap < race.laps) race.lap++
        else {
          race.distance = race.laps * race.length
          race.position = 1 + rivals.filter(car => car.distance >= race.distance).length
          const isBest = !race.best || race.time < race.best
          if (isBest) {
            race.best = race.time
            bests.set(course.bestKey, race.time)
            try { globalThis.localStorage?.setItem(course.bestKey, String(race.time)) } catch {}
          }
          race.phase = 'finished'
          race.result = {position: race.position, time: race.time, best: race.best, isBest}
          return
        }
      }
    }
    race.distance = course.progress(race, player)
    race.position = 1 + rivals.filter(car => car.distance > race.distance).length
  }
  function update(dt, input = {}, wetness = 0) {
    accumulator += clamp(Number(dt) || 0, 0, 0.12)
    while (accumulator >= STEP - 1e-9) {
      step(STEP, input, wetness)
      accumulator -= STEP
    }
  }
  return {player, race, rivals, update, resetCar, startRace, freeRoam, setTuning}
}
