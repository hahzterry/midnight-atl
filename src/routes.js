// Every circuit starts northbound at the same grid on Peachtree Street.
// Gates mark intersections. The last gate is always a finish-line crossing.
export const FINISH = {x: 3, z: 22}
export const FINISH_HALF_WIDTH = 9

const courses = [
  {
    id: 'shinjuku', name: 'Peachtree Circuit', laps: 2,
    bestKey: 'midnight-atl/shinjuku-circuit/v1',
    gates: [
      [3, -24], [3, -96], [3, -165], [72, -165], [141, -165],
      [141, -96], [141, -24], [141, 45], [72, 45], [3, 45],
    ],
  },
  {
    id: 'neon', name: 'Midtown After Dark', laps: 1,
    bestKey: 'midnight-atl/neon-switchback/v1',
    gates: [
      [3, -24], [3, -96], [-72, -96], [-72, -168], [-144, -168],
      [-144, -96], [-144, -24], [-72, -24], [-72, 48], [-144, 48],
      [-144, 120], [-72, 120], [3, 120], [3, 48],
    ],
  },
  {
    id: 'bayside', name: 'Atlanta Downtown Loop', laps: 1,
    bestKey: 'midnight-atl/bayside-grand-tour/v1',
    gates: [
      [3,-24],[3,-96],[3,-168],[3,-240],[3,-312],
      [72,-312],[144,-312],[216,-312],[285,-312],
      [285,-240],[285,-168],[285,-96],[285,-24],[285,48],[285,120],[285,192],
      [216,192],[144,192],[144,261],[72,261],[0,261],[-72,261],[-144,261],
      [-216,261],[-285,261],[-285,192],[-285,120],[-285,48],[-285,-24],
      [-216,-24],[-144,-24],[-144,48],[-144,120],[-72,120],[3,120],[3,48],
    ],
  },
]

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const lerp = (a, b, t) => a + (b - a) * t
const mixPoint = (a, b, t) => ({x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t)})

// Build one rounded line for the rivals and the player's race position. Intermediate
// straight gates do not change the line. A quadratic arc keeps the turn inside the road.
function buildLine(route) {
  const line = [{...FINISH, s: 0}]
  const gateDistances = []

  function add(point) {
    const last = line.at(-1)
    line.push({...point, s: last.s + distance(last, point)})
  }
  function straight(point) {
    const last = line.at(-1)
    const steps = Math.ceil(distance(last, point) / 2.5)
    for (let i = 1; i <= steps; i++) add(mixPoint(last, point, i / steps))
  }

  for (let i = 0; i < route.length; i++) {
    const prev = route[i - 1] || FINISH
    const vertex = route[i], next = route[i + 1]
    if (!next || (prev.x === next.x || prev.z === next.z)) {
      straight(vertex)
      gateDistances.push(line.at(-1).s)
      continue
    }
    const a = mixPoint(vertex, prev, 8 / distance(vertex, prev))
    const b = mixPoint(vertex, next, 8 / distance(vertex, next))
    straight(a)
    for (let j = 1; j <= 12; j++) {
      const t = j / 12
      add(mixPoint(mixPoint(a, vertex, t), mixPoint(vertex, b, t), t))
      if (j === 6) gateDistances.push(line.at(-1).s)
    }
  }
  return {line, gateDistances}
}

function prepareCourse({id, name, laps, bestKey, gates}) {
  const route = gates.map(([x, z]) => ({x, z})).concat({...FINISH})
  const {line, gateDistances} = buildLine(route)
  const length = line.at(-1).s

  function sample(s, values) {
    const distance = (s % length + length) % length
    let low = 0, high = line.length - 1
    while (low + 1 < high) {
      const mid = (low + high) >> 1
      if (line[mid].s <= distance) low = mid
      else high = mid
    }
    const a = line[low], b = line[low + 1]
    const t = (distance - a.s) / (b.s - a.s)
    return values ? lerp(values[low], values[low + 1], t) : mixPoint(a, b, t)
  }

  function tangent(s) {
    const a = sample(s - 1.7), b = sample(s + 1.7)
    return Math.atan2(a.x - b.x, a.z - b.z)
  }

  // Work backward from each bend's grip-limited apex speed through the previous straight.
  const speedProfile = line.map(pt => {
    const angle = tangent(pt.s + 1.5) - tangent(pt.s - 1.5)
    const curvature = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) / 3
    return Math.min(35, Math.sqrt(8.7 / Math.max(0.001, curvature * (1 + 3.2 * curvature))))
  })
  for (let pass = 0; pass < 2; pass++) {
    speedProfile[speedProfile.length - 1] = speedProfile[0]
    for (let i = line.length - 2; i >= 0; i--) {
      const brakingDistance = line[i + 1].s - line[i].s
      speedProfile[i] = Math.min(speedProfile[i], Math.sqrt(speedProfile[i + 1] ** 2 + 2 * 7.4 * brakingDistance))
    }
  }

  function progress(race, player) {
    const i = race.checkpoint, prev = route[i - 1] || FINISH, next = route[i]
    const dx = next.x - prev.x, dz = next.z - prev.z
    const along = ((player.x - prev.x) * dx + (player.z - prev.z) * dz) / (dx * dx + dz * dz)
    const betweenGates = lerp(gateDistances[i - 1] || 0, gateDistances[i], Math.max(0, Math.min(1, along)))
    return (race.lap - 1) * length + betweenGates
  }

  return {
    meta: {id, name, laps, length, route}, bestKey, progress, tangent,
    linePoint: s => sample(s), cornerSpeed: s => sample(s, speedProfile),
  }
}

const prepared = courses.map(prepareCourse)
export const circuits = prepared.map(course => course.meta)
export function findCourse(id) {
  return prepared.find(course => course.meta.id === id) || prepared[0]
}
