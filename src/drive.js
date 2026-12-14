// Metres, seconds and radians. The render model faces -Z. Positive steering turns right.
const STEP = 1 / 120
const G = 9.81
const MASS = 1420
const FRONT = 1.2
const REAR = 1.47
const TYRE_RADIUS = 0.34
const RATIOS = [0, 3.36, 2.19, 1.57, 1.23, 1.0, 0.80]
const BEST_KEY = 'midnight-shift/shinjuku-circuit/v1'
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const approach = (a, b, rate, t) => a + (b - a) * (1 - Math.exp(-rate * t))
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const lerp = (a, b, t) => a + (b - a) * t
const mixPoint = (a, b, t) => ({x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t)})
const SPAWN = {x: 3, z: 38}
const FINISH = {x: 3, z: 22}
const ROUTE = [
  [3, -24], [3, -96], [3, -165], [72, -165], [141, -165],
  [141, -96], [141, -24], [141, 45], [72, 45], [3, 45], [3, 22],
].map(([x, z]) => ({x, z}))

function readBest() {
  try { return Number(globalThis.localStorage?.getItem(BEST_KEY)) || null }
  catch { return null }
}

function newPlayer() {
  return {
    ...SPAWN, y: 0, heading: 0, vx: 0, vz: 0, speed: 0, kmh: 0, rpm: 980, gear: 1,
    steer: 0, roll: 0, pitch: 0, wheelSpin: 0, brake: 0, throttle: 0, suspension: 0.5,
    slip: 0, impact: 0, yawRate: 0, lateral: 0, rollVelocity: 0, pitchVelocity: 0,
    verticalVelocity: 0, shiftTimer: 0, reverseTimer: 0, impactCount: 0,
  }
}

function powertrain(p, u, input, dt, track) {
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
      p.shiftTimer = track ? 0.095 : 0.16
      ratio = RATIOS[gear]
      engineRPM = wheelRPM * ratio * 3.91
    }
  }
  const clutchRPM = 980 + accelerator * 1900 * Math.max(0, 1 - Math.abs(u) / 10)
  p.rpm = approach(p.rpm, clamp(Math.max(clutchRPM, engineRPM), 900, 7560), 12, dt)
  const torque = 346 + 89 * Math.exp(-Math.pow((p.rpm - 4300) / 2400, 2))
  const limiter = reverse ? 1 - clamp((Math.abs(u) - 10) / 2, 0, 1) : 1 - clamp((engineRPM - 7200) / 350, 0, 1)
  return torque * (track ? 1.20 : 1) * ratio * 3.91 * 0.89 / TYRE_RADIUS * accelerator *
    (p.shiftTimer > 0 ? 0.28 : 1) * limiter * (reverse ? -1 : 1)
}

function suspension(p, ax, ay, dt, track) {
  // Body rotation and heave are damped springs. Road ripples are spatial so parked wheels rest.
  const pitchTarget = clamp(ax * 0.0052, -0.076, 0.068)
  const rollTarget = clamp(ay * 0.0062, -0.086, 0.086)
  const spring = track ? 1.22 : 1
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

function integrate(p, input, wetness, dt, track) {
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading)
  const u = -sin * p.vx - cos * p.vz
  const v = cos * p.vx - sin * p.vz
  const speed = Math.abs(u)
  const handbrake = input.handbrake ? 1 : 0
  const steerInput = clamp(Number(input.steer) || 0, -1, 1)
  const maxAngle = 0.54 / (1 + speed * 0.037)
  p.steer = approach(p.steer, steerInput * maxAngle, steerInput ? 7.3 : 10.5, dt)
  const mu = (track ? 1.22 : 1.15) - 0.25 * clamp(wetness, 0, 1)
  const engine = powertrain(p, u, input, dt, track)
  const drag = 0.44 * u * speed + 195 * Math.tanh(u * 2.5)
  const brakeForce = (p.brake * 14800 + handbrake * 3300) * Math.tanh(u * 2.8)
  const longitudinal = clamp(engine - brakeForce, -mu * MASS * G, mu * MASS * G) - drag
  const frontLoad = MASS * G * REAR / (FRONT + REAR) - longitudinal * 0.43 / (FRONT + REAR)
  const rearLoad = MASS * G - frontLoad
  const frontLimit = frontLoad * mu
  // Rear torque and longitudinal braking consume part of the available tyre force.
  const rearUse = Math.min(0.9, Math.abs(engine) * 0.68 / Math.max(1, rearLoad * mu))
  const rearLimit = rearLoad * mu * Math.sqrt(1 - rearUse * rearUse) * (1 - handbrake * 0.69)
  const denom = Math.max(3.4, speed)
  const frontSlip = Math.atan((u * Math.tan(p.steer) - v - FRONT * p.yawRate) / denom)
  const rearSlip = Math.atan((-v + REAR * p.yawRate) / denom)
  const frontForce = frontLimit * Math.tanh(frontSlip * 8.3)
  const rearForce = rearLimit * Math.tanh(rearSlip * 9.3)
  const ay = (frontForce + rearForce) / MASS
  const ax = longitudinal / MASS
  p.vx += (-sin * ax + cos * ay) * dt
  p.vz += (-cos * ax - sin * ay) * dt
  // Modest stability assistance allows sustained slides, especially on the handbrake.
  const yawDamping = (1 - handbrake * 0.78) * (1.15 + speed * 0.038)
  p.yawRate += ((FRONT * frontForce - REAR * rearForce) / 2410 - yawDamping * p.yawRate) * dt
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
  suspension(p, ax, ay, dt, track)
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

// Sample a rounded racing line once. Its distance coordinate powers lookahead braking and ranking.
function makeLine() {
  const vertices = [FINISH, {x: 3, z: -165}, {x: 141, z: -165}, {x: 141, z: 45}, {x: 3, z: 45}]
  const line = []
  function add(p) {
    const last = line.at(-1)
    line.push({...p, s: last ? last.s + dist(last, p) : 0})
  }
  function straight(p) {
    const last = line.at(-1), n = Math.ceil(dist(last, p) / 2.5)
    for (let i = 1; i <= n; i++) add(mixPoint(last, p, i / n))
  }
  add(FINISH)
  for (let i = 1; i < vertices.length; i++) {
    const prev = vertices[i - 1], vertex = vertices[i], next = vertices[(i + 1) % vertices.length]
    const a = mixPoint(vertex, prev, 8 / dist(vertex, prev))
    const b = mixPoint(vertex, next, 8 / dist(vertex, next))
    straight(a)
    for (let j = 1; j <= 12; j++) {
      const t = j / 12
      add(mixPoint(mixPoint(a, vertex, t), mixPoint(vertex, b, t), t))
    }
  }
  straight(FINISH)
  return line
}
const LINE = makeLine()
const LENGTH = LINE.at(-1).s

function lineIndex(distance) {
  let low = 0, high = LINE.length - 1
  while (low + 1 < high) {
    const mid = (low + high) >> 1
    if (LINE[mid].s <= distance) low = mid
    else high = mid
  }
  return low
}

const loopDistance = s => (s % LENGTH + LENGTH) % LENGTH
function linePoint(s) {
  const distance = loopDistance(s), low = lineIndex(distance)
  const a = LINE[low], b = LINE[low + 1]
  return mixPoint(a, b, (distance - a.s) / (b.s - a.s))
}
function tangent(s) {
  const a = linePoint(s - 1.7), b = linePoint(s + 1.7)
  return Math.atan2(a.x - b.x, a.z - b.z)
}

// Work backward from each bend's grip-limited apex speed to establish braking zones.
const SPEED_PROFILE = LINE.map(pt => {
  const angle = tangent(pt.s + 1.5) - tangent(pt.s - 1.5)
  const curvature = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) / 3
  return Math.min(35, Math.sqrt(8.7 / Math.max(0.001, curvature * (1 + 3.2 * curvature))))
})
for (let pass = 0; pass < 2; pass++) {
  SPEED_PROFILE[SPEED_PROFILE.length - 1] = SPEED_PROFILE[0]
  for (let i = LINE.length - 2; i >= 0; i--)
    SPEED_PROFILE[i] = Math.min(SPEED_PROFILE[i],
      Math.sqrt(SPEED_PROFILE[i + 1] ** 2 + 2 * 7.4 * (LINE[i + 1].s - LINE[i].s)))
}
function cornerSpeed(s) {
  const distance = loopDistance(s), i = lineIndex(distance)
  return lerp(SPEED_PROFILE[i], SPEED_PROFILE[i + 1], (distance - LINE[i].s) / (LINE[i + 1].s - LINE[i].s))
}
const CHECK_DISTANCE = ROUTE.map((gate, i) => i === ROUTE.length - 1 ? LENGTH :
  LINE.reduce((nearest, pt) => dist(pt, gate) < dist(nearest, gate) ? pt : nearest, LINE[0]).s)

function routeProgress(race, p) {
  const i = race.checkpoint, prev = i ? ROUTE[i - 1] : FINISH, next = ROUTE[i]
  const dx = next.x - prev.x, dz = next.z - prev.z
  const t = clamp(((p.x - prev.x) * dx + (p.z - prev.z) * dz) / (dx * dx + dz * dz), 0, 1)
  return (race.lap - 1) * LENGTH + lerp(i ? CHECK_DISTANCE[i - 1] : 0, CHECK_DISTANCE[i], t)
}

function placeRival(car, dt) {
  const p = linePoint(car.distance), angle = tangent(car.distance)
  const lane = car.lane
  car.x = p.x + Math.cos(angle) * lane
  car.z = p.z - Math.sin(angle) * lane
  car.heading = angle - Math.atan2(car.laneRate || 0, Math.max(1, car.speed))
  car.wheelSpin += car.speed / TYRE_RADIUS * dt
}

function updateRival(car, rivals, player, city, dt, wetness, raceLength) {
  const roadGrip = 1 - 0.12 * wetness
  let targetSpeed = Math.min(car.cruise, cornerSpeed(car.distance)) * roadGrip
  let targetLane = car.homeLane + 0.29 * Math.sin(car.distance * 0.029 + car.homeLane)
  const roadHeading = tangent(car.distance)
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
  if (car.distance >= raceLength) {
    targetLane = -4.4
    targetSpeed = Math.min(targetSpeed, Math.sqrt(8 * Math.max(0, raceLength + 58 - car.distance)))
  }
  const laneTargetRate = clamp((targetLane - car.lane) * 1.5, -1.7, 1.7) * clamp(car.speed / 3, 0, 1)
  car.laneRate += clamp(laneTargetRate - car.laneRate, -2.4 * dt, 2.4 * dt)
  car.lane += car.laneRate * dt
  car.speed += clamp(targetSpeed - car.speed, -11 * dt, car.accel * dt)
  car.distance += car.speed * dt
  placeRival(car, dt)
  // A crossing vehicle can emerge from behind a corner inside the prediction horizon.
  // Resolve a side contact in track coordinates so the rival remains on its racing line.
  const yaw = tangent(car.distance), rightX = Math.cos(yaw), rightZ = -Math.sin(yaw)
  for (const other of city.traffic || []) {
    const dx = car.x - other.x, dz = car.z - other.z
    if (dx * dx + dz * dz >= 21) continue
    const along = -dx * Math.sin(yaw) - dz * Math.cos(yaw), side = dx * rightX + dz * rightZ
    const alignment = Math.abs(Math.cos((other.heading || 0) - yaw))
    const sideRadius = 0.96 + lerp(2.2, 0.96, alignment)
    const endRadius = 2.25 + lerp(0.96, 2.2, alignment)
    const required = sideRadius * Math.sqrt(Math.max(0, 1 - (along / endRadius) ** 2))
    if (Math.abs(side) >= required) continue
    const offset = (side < 0 ? -1 : 1) * (required - Math.abs(side))
    car.lane += offset
    car.x += rightX * offset
    car.z += rightZ * offset
    if (car.laneRate * offset < 0) car.laneRate *= 0.3
    car.speed = Math.max(0, car.speed - Math.min(0.25, Math.abs(offset)) * 0.8)
  }
}

function parked(p, x, z, heading) {
  Object.assign(p, newPlayer(), {x, z, heading})
}

export function createDrive(city = {}) {
  const player = newPlayer(), rivals = []
  const race = {
    name: 'Shinjuku Circuit', phase: 'roam', route: ROUTE.map(p => ({...p})),
    checkpoint: 0, lap: 1, laps: 2, position: 1, countdown: 0, time: 0, best: readBest(),
    result: null, distance: 0, length: LENGTH, opponents: 0,
  }
  let accumulator = 0
  let track = false
  function setTuning(trim) { track = trim === 'track' }
  function startRace() {
    parked(player, FINISH.x, FINISH.z + 4.5, 0)
    Object.assign(race, {phase: 'countdown', checkpoint: 0, lap: 1, position: 3, countdown: 3, time: 0,
      distance: 0, opponents: 2, result: null})
    rivals.length = 0
    const colors = [0x94372d, 0x4367a6]
    for (let i = 0; i < 2; i++) {
      const lane = i === 0 ? -3.0 : 1.2
      const car = {distance: i === 0 ? 0 : 4.8, homeLane: lane, lane, laneRate: 0, speed: 0, wheelSpin: 0,
        heading: 0, y: 0, radius: 1.42, color: colors[i], cruise: 24.6 + i * 2.5, accel: 5.8 + i * 0.37}
      placeRival(car, 0)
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
    if (race.phase === 'countdown') { parked(player, FINISH.x, FINISH.z + 4.5, 0); return }
    if (race.phase === 'racing') {
      const base = race.checkpoint ? ROUTE[race.checkpoint - 1] : FINISH, target = ROUTE[race.checkpoint]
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
    integrate(player, input, wetness, dt, track)
    if (race.phase === 'racing' || race.phase === 'finished')
      for (const car of rivals) updateRival(car, rivals, player, city, dt, wetness, race.laps * LENGTH)
    contacts(player, city, rivals)
    if (race.phase !== 'racing') return
    race.time += dt
    const gate = ROUTE[race.checkpoint]
    const atFinish = race.checkpoint === ROUTE.length - 1
    const passed = atFinish
      ? previousZ > gate.z && player.z <= gate.z && Math.abs(player.x - gate.x) < 9
      : dist(player, gate) < 8.6
    if (passed) {
      race.checkpoint++
      if (race.checkpoint === ROUTE.length) {
        race.checkpoint = 0
        if (race.lap < race.laps) race.lap++
        else {
          race.distance = race.laps * LENGTH
          race.position = 1 + rivals.filter(car => car.distance >= race.distance).length
          const isBest = !race.best || race.time < race.best
          if (isBest) {
            race.best = race.time
            try { globalThis.localStorage?.setItem(BEST_KEY, String(race.time)) } catch {}
          }
          race.phase = 'finished'
          race.result = {position: race.position, time: race.time, best: race.best, isBest}
          return
        }
      }
    }
    race.distance = routeProgress(race, player)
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
