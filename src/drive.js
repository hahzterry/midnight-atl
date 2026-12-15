// Metres, seconds and radians. The render model faces -Z. Positive steering turns right.
import {FINISH, FINISH_HALF_WIDTH, findCourse} from './routes.js'
export {circuits} from './routes.js'

const STEP = 1 / 120
const G = 9.81
const MASS = 1420
const FRONT = 1.2
const REAR = 1.47
const WHEELBASE = FRONT + REAR
const TRACK = 1.706
const CG_HEIGHT = 0.46
const WEIGHT = MASS * G
const STATIC_FRONT = WEIGHT * REAR / WHEELBASE
const FORE = [FRONT, FRONT, -REAR, -REAR]
const SIDE = [-TRACK / 2, TRACK / 2, -TRACK / 2, TRACK / 2]
const TYRE_RADIUS = 0.34
const RATIOS = [0, 3.36, 2.19, 1.57, 1.23, 1.0, 0.80]
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const approach = (a, b, rate, t) => a + (b - a) * (1 - Math.exp(-rate * t))
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const lerp = (a, b, t) => a + (b - a) * t
const SPAWN = {x: 3, z: 38}
const tunes = {
  street: {boost: 1, shift: 0.16, spring: 1, mu: 1.15, inertia: 2410, steering: 9.4, frontDrive: 0.40, response: 13},
  track: {boost: 1.20, shift: 0.095, spring: 1.22, mu: 1.22, inertia: 2410, steering: 10.2, frontDrive: 0.36, response: 19},
  fastback: {boost: 1.13, shift: 0.082, spring: 1.17, mu: 1.25, inertia: 2050, steering: 11.4, frontDrive: 0.33, response: 22},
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
    wheelLoads: [STATIC_FRONT / 2, STATIC_FRONT / 2, (WEIGHT - STATIC_FRONT) / 2, (WEIGHT - STATIC_FRONT) / 2],
    wheelTravel: [0, 0, 0, 0], wheelAngles: [0, 0, 0, 0], wheelSpins: [0, 0, 0, 0],
    verticalVelocity: 0, shiftTimer: 0, reverseTimer: 0, impactCount: 0,
  }
}

function powertrain(p, u, input, dt, tune) {
  const throttle = clamp(Number(input.throttle) || 0, 0, 1)
  const brakeInput = clamp(Number(input.brake) || 0, 0, 1)
  if (Math.abs(u) < 0.65 && brakeInput > 0.1 && throttle < 0.1) p.reverseTimer += dt
  else p.reverseTimer = 0

  if (p.reverseTimer > 0.36) p.gear = -1
  if (p.gear < 0 && throttle > 0.1 && u > -0.8) p.gear = 1
  const reverse = p.gear < 0
  const braking = reverse ? throttle : brakeInput
  // Give analogue pedals extra authority at mid travel. The brakes override
  // residual engine torque immediately, even while the throttle is closing.
  const pedal = reverse ? brakeInput : throttle * (1.12 - 0.12 * throttle)
  p.brake = approach(p.brake, braking, braking ? 36 : 49, dt)
  p.throttle = approach(p.throttle, pedal * (1 - braking), pedal > p.throttle ? tune.response : 33, dt)
  const accelerator = Math.min(p.throttle, 1 - braking)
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
  const limiter = reverse ? 1 - clamp((Math.abs(u) - 6) / 2, 0, 1) : 1 - clamp((engineRPM - 7200) / 350, 0, 1)
  return torque * tune.boost * ratio * 3.91 * 0.89 / TYRE_RADIUS * accelerator *
    (p.shiftTimer > 0 ? 0.28 : 1) * limiter * (reverse ? -1 : 1)
}

function suspension(p, ax, ay, dt, tune) {
  // Four contact patches sample the same spatial road profile on every lap.
  // Front-left, front-right, rear-left, rear-right throughout, in car coordinates.
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading)
  const travel = p.wheelTravel, loads = p.wheelLoads
  const rolling = Math.min(1, Math.abs(p.speed) / 4)
  for (let i = 0; i < 4; i++) {
    const x = p.x + SIDE[i] * cos - FORE[i] * sin
    const z = p.z - SIDE[i] * sin - FORE[i] * cos
    travel[i] = rolling * (0.006 * Math.sin(z * 0.94 + x * 0.15) + 0.004 * Math.sin(x * 1.7 + z * 0.44))
  }
  const front = (travel[0] + travel[1]) / 2, rear = (travel[2] + travel[3]) / 2
  const heave = (REAR * front + FRONT * rear) / WHEELBASE
  const roadPitch = (front - rear) / WHEELBASE
  const roadRoll = (travel[1] - travel[0] + travel[3] - travel[2]) / (2 * TRACK)
  const warp = (travel[0] - travel[1] - travel[2] + travel[3]) / 4

  // Firmer springs reduce settled body angles. Mass and centre-of-gravity
  // height determine the equilibrium load transfer across the tyres.
  const spring = tune.spring
  const pitchGain = 0.0042 / spring, rollGain = 0.0056 / spring
  const pitchTarget = roadPitch + clamp(ax * pitchGain, -0.067, 0.060)
  const rollTarget = roadRoll + clamp(ay * rollGain, -0.080, 0.080)
  p.pitchVelocity += ((pitchTarget - p.pitch) * 119 * spring - p.pitchVelocity * 15) * dt
  p.rollVelocity += ((rollTarget - p.roll) * 140 * spring - p.rollVelocity * 17) * dt
  p.verticalVelocity += ((heave - p.y) * 163 * spring - p.verticalVelocity * 16) * dt
  p.pitch += p.pitchVelocity * dt
  p.roll += p.rollVelocity * dt
  p.y += p.verticalVelocity * dt
  p.suspension = clamp(0.5 - p.y * 4 + p.pitch * 1.35, 0, 1)
  for (let i = 0; i < 4; i++)
    travel[i] = clamp(travel[i] - p.y - FORE[i] * p.pitch - SIDE[i] * p.roll, -0.105, 0.105)

  // The chassis transmits part of a weight shift directly and the rest through
  // the dampers and springs. A positive turn loads the outside (left) tyres.
  const longitudinal = 0.35 * ax + 0.65 * (p.pitch + 0.065 * p.pitchVelocity - roadPitch) / pitchGain
  const lateral = 0.35 * ay + 0.65 * (p.roll + 0.065 * p.rollVelocity - roadRoll) / rollGain
  const frontLoad = clamp(STATIC_FRONT - MASS * CG_HEIGHT * longitudinal / WHEELBASE, WEIGHT * 0.25, WEIGHT * 0.82)
  const rearLoad = WEIGHT - frontLoad
  const transfer = MASS * CG_HEIGHT * lateral / TRACK
  const diagonal = warp * 36000 * spring
  const frontShift = clamp(transfer * 0.57 + diagonal, -0.47 * frontLoad, 0.47 * frontLoad)
  const rearShift = clamp(transfer * 0.43 - diagonal, -0.47 * rearLoad, 0.47 * rearLoad)
  loads[0] = frontLoad * 0.5 + frontShift
  loads[1] = frontLoad * 0.5 - frontShift
  loads[2] = rearLoad * 0.5 + rearShift
  loads[3] = rearLoad * 0.5 - rearShift
}

function tyreGrip(load, mu) {
  return mu * load * (1 - 0.095 * (load / (WEIGHT / 4) - 1))
}

function integrate(p, input, wetness, dt, tune) {
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading)
  const u = -sin * p.vx - cos * p.vz
  const v = cos * p.vx - sin * p.vz
  const speed = Math.abs(u)
  const handbrake = input.handbrake ? 1 : 0
  const steerInput = clamp(Number(input.steer) || 0, -1, 1)
  // Short steering taps stay precise at speed, with faster self-centring and
  // counter-steer. Tight turns use different inside and outside steering angles.
  const maxAngle = 0.62 / (1 + speed * (u < 0 ? 0.066 : 0.035) + speed * speed * 0.0011)
  const steerTarget = steerInput * (0.7 + 0.3 * Math.abs(steerInput)) * maxAngle
  const steerRate = steerInput * p.steer > 0 ? tune.steering : 15
  p.steer = approach(p.steer, steerTarget, steerRate, dt)
  const curvature = Math.tan(p.steer) / WHEELBASE
  const wet = clamp(wetness, 0, 1)
  const mu = tune.mu * (1 - wet * (0.18 + 0.16 * clamp(speed / 40, 0, 1)))
  const engine = powertrain(p, u, input, dt, tune)
  const brake = p.brake * 1.32 * WEIGHT
  const engineDrag = (1 - p.throttle) * (110 + p.rpm * 0.035) * Math.tanh(u * 0.4)
  let forward = -0.44 * u * speed - 195 * Math.tanh(u * 2.5) - engineDrag
  let right = 0, moment = 0, rearSlip = 0
  for (let i = 0; i < 4; i++) {
    const front = i < 2, load = p.wheelLoads[i]
    const steer = front ? Math.atan2(WHEELBASE * curvature, 1 - SIDE[i] * curvature) : 0
    p.wheelAngles[i] = steer
    const c = Math.cos(steer), s = Math.sin(steer)
    const along = u - SIDE[i] * p.yawRate, across = v + FORE[i] * p.yawRate
    const wheelSpeed = c * along + s * across
    const slip = Math.atan2(s * along - c * across, Math.max(3.8, Math.abs(wheelSpeed)))
    if (!front) rearSlip += 0.5 * slip
    // Load sensitivity makes an overloaded outer tyre less efficient. The
    // friction ellipse apportions one contact patch to cornering and drive/ABS.
    const grip = tyreGrip(load, mu)
    const sideDemand = Math.tanh(slip * (front ? 9.4 : 10.8))
    const sideReserve = sideDemand * (front ? 0.86 : 0.8)
    // Match torque across each axle on straights to avoid pulling the steering
    // over road ripples. Allow more torque at the loaded wheel in a turn.
    const sharedLoad = Math.min(load, p.wheelLoads[i ^ 1] + 2 * Math.abs(sideDemand) * load)
    const traction = tyreGrip(sharedLoad, mu) * Math.sqrt(0.97 - sideReserve * sideReserve)
    const driveShare = (front ? tune.frontDrive : 1 - tune.frontDrive) / 2
    const locked = !front && handbrake
    const request = locked ? -grip * 0.72 * Math.tanh(wheelSpeed * 2)
      : engine * driveShare - brake * (sharedLoad / WEIGHT) * Math.tanh(wheelSpeed * 2.8)
    const fx = clamp(request, -traction, traction)
    const fy = sideDemand * Math.sqrt(grip * grip - fx * fx) * (locked ? 0.31 : 1)
    const x = c * fx - s * fy, y = s * fx + c * fy
    forward += x
    right += y
    moment += FORE[i] * y - SIDE[i] * x
    if (!locked) p.wheelSpins[i] += wheelSpeed * (1 + Math.sign(wheelSpeed) * 0.055 * fx / grip) * dt / TYRE_RADIUS
  }
  const ax = forward / MASS, ay = right / MASS
  p.vx += (-sin * ax + cos * ay) * dt
  p.vz += (-cos * ax - sin * ay) * dt
  // Stability assistance lets the driver rotate the car on the handbrake and
  // gently restores alignment when both the handbrake and steering are released.
  const slide = clamp((Math.abs(rearSlip) - 0.095) * 4, 0, 1)
  const recovery = slide * (1 - Math.abs(steerInput)) * (1 - handbrake)
  const yawDamping = (1 - handbrake * 0.78) * (1.15 + speed * 0.038) + recovery * 1.6
  p.yawRate += (moment / tune.inertia - yawDamping * p.yawRate) * dt
  const sideslip = Math.atan2(v, Math.max(speed, 4))
  p.yawRate += recovery * sideslip * 4.1 * dt
  // A powered handbrake slide gets a progressive counter-steer assist past
  // about 20 degrees. Lifting the throttle leaves rotation to the driver.
  const assistance = handbrake * p.throttle * clamp((Math.abs(sideslip) - 0.35) * 3.4, 0, 1)
  p.yawRate += assistance * (sideslip * 6 - p.yawRate * 8) * dt
  p.yawRate = clamp(p.yawRate, -3.15, 3.15)
  p.heading -= p.yawRate * dt
  p.x += p.vx * dt
  p.z += p.vz * dt
  p.wheelSpin += u / TYRE_RADIUS * dt
  p.slip = approach(p.slip, clamp((Math.abs(rearSlip) - 0.055) * 2.8 + handbrake * Math.min(speed / 23, 0.45), 0, 1), 7, dt)
  p.impact = Math.max(0, p.impact - dt * 1.9)
  suspension(p, ax, ay, dt, tune)
}

function resolveContact(p, offset, inertia, nx, nz, depth, vx = 0, vz = 0) {
  p.x += nx * (depth + 0.003)
  p.z += nz * (depth + 0.003)
  // A bumper glancing off a wall rotates the car away from the wall. Include
  // point velocity so sustained wall contact does not keep injecting spin.
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading)
  const normalRight = cos * nx - sin * nz
  const lever = offset * normalRight
  const closing = (p.vx - vx) * nx + (p.vz - vz) * nz + p.yawRate * lever
  if (closing >= 0) return
  const impact = Math.min(1, -closing / 16)
  if (impact > 0.22 && impact > p.impact + 0.11) p.impactCount++
  p.impact = Math.max(p.impact, impact)
  const rebound = -closing * (1 + 0.13 * impact)
  const spin = clamp(rebound * lever / (inertia / MASS + lever * lever), -1.6, 1.6)
  const normalImpulse = rebound - spin * lever
  const tangent = (p.vz - vz) * nx - (p.vx - vx) * nz
  const friction = clamp(tangent, -0.13 * normalImpulse, 0.13 * normalImpulse)
  p.vx += nx * normalImpulse + nz * friction
  p.vz += nz * normalImpulse - nx * friction
  p.yawRate = clamp(p.yawRate + spin, -3.15, 3.15)
  p.pitchVelocity += impact * 0.35 * (-sin * nx - cos * nz)
  p.rollVelocity += impact * 0.33 * normalRight
}

function boxContact(p, box, cx, cz, r, offset, inertia) {
  const qx = clamp(cx, box.minX, box.maxX), qz = clamp(cz, box.minZ, box.maxZ)
  const dx = cx - qx, dz = cz - qz, d2 = dx * dx + dz * dz
  if (d2 >= r * r) return
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2)
    resolveContact(p, offset, inertia, dx / d, dz / d, r - d)
    return
  }
  const left = cx - box.minX, right = box.maxX - cx, top = cz - box.minZ, bottom = box.maxZ - cz
  const edge = Math.min(left, right, top, bottom)
  // Choose one separating axis even at equal-depth corners.
  if (edge === left || edge === right) resolveContact(p, offset, inertia, edge === left ? -1 : 1, 0, r + edge)
  else resolveContact(p, offset, inertia, 0, edge === top ? -1 : 1, r + edge)
}

function contacts(p, city, rivals, inertia) {
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading), radius = 0.9
  for (const offset of [-1.14, 0, 1.14]) {
    let cx = p.x - sin * offset, cz = p.z - cos * offset
    for (const wall of city.colliders || []) {
      if (cx < wall.minX - radius || cx > wall.maxX + radius || cz < wall.minZ - radius || cz > wall.maxZ + radius) continue
      boxContact(p, wall, cx, cz, radius, offset, inertia)
      cx = p.x - sin * offset
      cz = p.z - cos * offset
    }
    const b = city.bounds
    if (b) {
      if (cx < b.minX + radius) resolveContact(p, offset, inertia, 1, 0, b.minX + radius - cx)
      if (cx > b.maxX - radius) resolveContact(p, offset, inertia, -1, 0, cx - b.maxX + radius)
      if (cz < b.minZ + radius) resolveContact(p, offset, inertia, 0, 1, b.minZ + radius - cz)
      if (cz > b.maxZ - radius) resolveContact(p, offset, inertia, 0, -1, cz - b.maxZ + radius)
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
      resolveContact(p, offset, inertia, d > 0.001 ? gapX / d : -fz, d > 0.001 ? gapZ / d : fx,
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
  function recoverAt(x, z, heading, requireClear = false) {
    const fx = -Math.sin(heading), fz = -Math.cos(heading)
    const clearance = 2.1 // Covers the full bumper at any heading.
    const blocked = (cx, cz) => {
      const b = city.bounds
      if (b && (cx < b.minX + clearance || cx > b.maxX - clearance ||
        cz < b.minZ + clearance || cz > b.maxZ - clearance)) return true
      if ((city.colliders || []).some(wall => cx > wall.minX - clearance && cx < wall.maxX + clearance &&
        cz > wall.minZ - clearance && cz < wall.maxZ + clearance)) return true
      return (city.traffic || []).some(car => Math.hypot(car.x - cx, car.z - cz) < 5) ||
        rivals.some(car => Math.hypot(car.x - cx, car.z - cz) < 5)
    }
    for (const side of [0, -3, 3]) {
      for (const along of [0, 6, -6, 12, -12]) {
        const cx = x + fx * along - fz * side, cz = z + fz * along + fx * side
        if (!blocked(cx, cz)) { parked(player, cx, cz, heading); return true }
      }
    }
    if (requireClear) return false
    parked(player, x, z, heading)
    return true
  }
  function travelTo(x, z, heading = 0) {
    if (race.phase !== 'roam' || ![x, z, heading].every(Number.isFinite)) return false
    return recoverAt(x, z, heading, true)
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
    contacts(player, city, rivals, tune.inertia)
    const sin = Math.sin(player.heading), cos = Math.cos(player.heading)
    player.speed = -sin * player.vx - cos * player.vz
    player.lateral = cos * player.vx - sin * player.vz
    player.kmh = Math.hypot(player.vx, player.vz) * 3.6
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
  return {player, race, rivals, update, resetCar, travelTo, startRace, freeRoam, setTuning}
}
