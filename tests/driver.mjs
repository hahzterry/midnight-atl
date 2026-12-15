// Follow the checkpoints through the public input API including a wet two-lap event.
export function raceDriver(game) {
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
