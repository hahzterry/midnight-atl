// The engine, turbo, tyres, weather and collision sounds are synthesized at runtime.
export function createAudio() {
  let ctx, master, low, motor, exhaust, highMotor, transmission, turbo, tyres, rain, impactFilter
  let volume = 0.62, muted = false, lastCrash = 0
  let vehicle = 'track', lastGear = 0, lastCue = '', lastLoad = 0
  let wind, overrun, blowoff
  function setVehicle(trim) {
    vehicle = trim
    lastGear = 0
    lastLoad = 0
    lastCue = ''
  }

  function gain(value, parent) {
    const g = ctx.createGain()
    g.gain.value = value
    g.connect(parent)
    return g
  }
  function filter(type, freq, q, parent) {
    const node = ctx.createBiquadFilter()
    node.type = type
    node.frequency.value = freq
    node.Q.value = q
    node.connect(parent)
    return node
  }
  function waveform(harmonics) {
    return ctx.createPeriodicWave(new Float32Array(harmonics.length), new Float32Array(harmonics))
  }
  function voice(wave, base, level, destination) {
    const output = gain(level, destination), osc = ctx.createOscillator()
    osc.setPeriodicWave(wave)
    osc.frequency.value = base
    osc.connect(output)
    osc.start()
    return {osc, output}
  }
  function build() {
    const context = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!context) return false
    ctx = new context({latencyHint: 'interactive'})
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -12
    limiter.ratio.value = 4
    limiter.connect(ctx.destination)
    master = gain(muted ? 0 : volume, limiter)
    low = filter('lowpass', 690, 0.75, master)
    const throb = waveform([0, 1.0, 0.35, 0.42, 0.13, 0.16, 0.1, 0.06, 0.03])
    const firing = waveform([0, 0.82, 0.52, 0.63, 0.26, 0.19, 0.32, 0.14, 0.11, 0.15, 0.07, 0.055, 0.02, 0.045, 0.023])
    motor = voice(firing, 49, 0.10, low)
    exhaust = voice(throb, 24.5, 0.06, low)
    highMotor = voice(firing, 98, 0.015, filter('bandpass', 870, 0.58, master))
    transmission = voice(waveform([0, 1, 0.12, 0.08]), 200, 0, master)
    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
    const arr = noise.getChannelData(0)
    let seed = 0x5a10
    for (let i = 0; i < arr.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      arr[i] = seed / 2147483648 - 1
    }
    const noiseSource = ctx.createBufferSource()
    noiseSource.buffer = noise
    noiseSource.loop = true
    noiseSource.start()
    function noiseLayer(type, freq, q) {
      const output = gain(0, master), eq = filter(type, freq, q, output)
      noiseSource.connect(eq)
      return {output, eq}
    }
    turbo = noiseLayer('bandpass', 2200, 1.1)
    tyres = noiseLayer('bandpass', 1200, 2.1)
    rain = noiseLayer('highpass', 2800, 0.6)
    impactFilter = noiseLayer('lowpass', 390, 0.8)
    wind = noiseLayer('bandpass', 420, 0.72)
    overrun = noiseLayer('bandpass', 158, 1.7)
    blowoff = noiseLayer('bandpass', 2400, 1.05)
    return true
  }
  async function unlock() {
    try {
      if (!ctx && !build()) return false
      if (ctx.state !== 'running') await ctx.resume()
      return true
    } catch { return false }
  }
  function masterLevel() {
    if (ctx) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.035)
  }
  function setMuted(v) { muted = Boolean(v); masterLevel() }
  function setVolume(v) { volume = Math.max(0, Math.min(1, Number(v) || 0)); masterLevel() }
  function pulse(node, time, level, decay) {
    const value = node.output.gain
    value.cancelScheduledValues(time)
    value.setValueAtTime(.001, time)
    value.linearRampToValueAtTime(level, time+.008)
    value.exponentialRampToValueAtTime(.0001,time+decay)
  }
  function timingCue(race, time) {
    const cue = race?.phase === 'countdown' ? Math.ceil(race.countdown) :
      race?.phase === 'racing' && race.time < .65 ? 'go' : ''
    if (cue && cue !== lastCue) {
      const note = ctx.createOscillator()
      const level = gain(.001,master)
      note.type = 'sine'
      note.frequency.value = cue==='go' ? 1050 : 660
      note.connect(level)
      level.gain.linearRampToValueAtTime(.085,time+.01)
      level.gain.exponentialRampToValueAtTime(.0001,time+(cue==='go'?.41:.19))
      note.start(time)
      note.stop(time+.44)
      note.onended=()=>{note.disconnect();level.disconnect()}
    }
    lastCue = cue
  }
  function update(dt, player, wetness = 0, race) {
    if (!ctx || ctx.state !== 'running' || !player) return
    const time = ctx.currentTime
    const load = (player.throttle || 0) * (player.shiftTimer>0 ? .36 : 1)
    timingCue(race,time)
    const rpm = Math.max(850, player.rpm || 980)
    const base = rpm / (vehicle === 'fastback' ? 15 : 20)
    const speed = Math.abs(player.speed), slip = player.slip || 0
    function set(param, v) { param.setTargetAtTime(v, time, 0.035) }
    if ((player.gear>lastGear && lastGear>0) || lastLoad-load>.5 && rpm>3500) {
      pulse(overrun,time,.15+.13*lastLoad,.17)
      if(vehicle!=='fastback')pulse(blowoff,time,.055*lastLoad,.26)
    }
    lastGear=player.gear
    lastLoad=load
    set(wind.eq.frequency, 270 + speed*15)
    set(wind.output.gain, Math.min(.068, speed*speed*.000045))
    set(motor.osc.frequency, base+Math.sin(time*23)*.47)
    set(exhaust.osc.frequency, base * 0.5)
    set(highMotor.osc.frequency, base * 2.015)
    set(transmission.osc.frequency, 185 + speed * 17)
    set(motor.output.gain, 0.06 + load * 0.085 + rpm / 160000)
    set(exhaust.output.gain, 0.065 + load * 0.035)
    set(highMotor.output.gain, 0.008 + load * rpm / (vehicle==='fastback'?76000:115000))
    set(transmission.output.gain, Math.min(speed / 4200, 0.012))
    set(low.frequency, 280 + rpm * (0.10 + load * 0.27))
    set(turbo.eq.frequency, 1500 + rpm * 0.29)
    set(turbo.output.gain, vehicle==='fastback'?0:Math.max(0, (rpm - 2100) / 8200) * load * (vehicle==='track'?.085:.055))
    set(tyres.eq.frequency, 800 + slip * 1150)
    set(tyres.output.gain, Math.min(1, speed / 7) * (slip * 0.28 + 0.015 + wetness * speed * 0.0008))
    set(rain.output.gain, Math.max(0, wetness) * 0.04)
    if (player.impactCount !== lastCrash && player.impact > 0.18) {
      const param = impactFilter.output.gain
      param.cancelScheduledValues(time)
      param.setValueAtTime(0.01, time)
      param.linearRampToValueAtTime(0.22 + player.impact * 0.61, time + 0.006)
      param.exponentialRampToValueAtTime(0.001, time + 0.23)
      // A short, pitched chassis resonance cuts through the road noise.
      const body = ctx.createOscillator()
      const level = gain(.001,master)
      body.frequency.setValueAtTime(126, time)
      body.frequency.exponentialRampToValueAtTime(47, time+.11)
      level.gain.linearRampToValueAtTime(.28*player.impact, time+.004)
      level.gain.exponentialRampToValueAtTime(.0001, time+.28)
      body.connect(level)
      body.start(time)
      body.stop(time+.3)
      body.onended=()=>{body.disconnect();level.disconnect()}
    }
    lastCrash = player.impactCount
  }
  function suspend() {
    if (ctx?.state === 'running') ctx.suspend().catch(() => {})
  }
  return {unlock, suspend, setMuted, setVolume, setVehicle, update, get muted() { return muted }}
}
