# Midnight Shift

[Play Midnight Shift](https://zhenzhenliu-propel.github.io/midnight-shift/)

Drive the Akari GT-R across a canal bridge or race two rivals through the rain. Midnight Shift is a single-player browser game set in a fictional version of Shinjuku with 11.6 km of streets, 90 junctions, 48 traffic vehicles and animated pedestrians.

![Akari GT-R driving through Shinjuku, captured in the game at Cinematic quality](media/gameplay.jpg)

## Getting started

Open the game in a hardware-accelerated browser. Choose **Garage** to rotate the car and try six paint finishes. The Akari GT has softer road suspension, the Akari GT-R has more boost, and the mid-engine Hikari RS turns in fastest.

Select **Back to drive**, then choose **Free roam** or **Circuit race** and press **Start engine**. Click the course name to change routes. Each race has two computer-controlled rivals and its own personal best.

| Circuit | Length per lap | Laps | Gates per lap |
| --- | ---: | ---: | ---: |
| Shinjuku Circuit | 684 m | 2 | 11 |
| Neon Switchback | 984 m | 1 | 15 |
| Bayside Grand Tour | 2,544 m | 1 | 37 |

![Live Bayside Grand Tour race with two rivals](media/bayside.jpg)

Cyan arrows mark the racing line. Amber marks tighter corners. Red prompts you to brake. The minimap rotates with the car, and the turn indicator gives advance warning and directions after a missed turn. Cross the chequered line heading north.

Press **G** or tap the minimap for a city overview. Free roam lets you travel to Shinjuku Station, Eastern Canal, West Wheel and Radio Tower. In a race the same map shows your route and next gate.

In free roam, steer and briefly apply the handbrake to start a slide. Straighten up to bank the score, or link another slide before the score settles. A hard collision breaks the chain. The browser saves your best drift, race times and settings locally.

| Action | Keyboard |
| --- | --- |
| Accelerate | W or ↑ |
| Brake, then reverse | S or ↓ |
| Steer | A/D or ←/→ |
| Handbrake | Space |
| Cycle four views, including low rear-quarter tracking | C |
| City map and free-roam travel | G |
| Look back | Hold Q |
| Recover car | R |
| Pause | Esc |
| Mute | M |

Touch controls appear on touch devices. A standard gamepad uses the left stick, triggers, A for handbrake and Y to look back. The pause menu lets you switch circuits, return to free roam, change weather or adjust graphics quality.

## Run locally

Serve the repository root over HTTP. The runtime ships with the game and requires no build step.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open [localhost:4173](http://localhost:4173). Append `?diagnostics=1` to display the rendering backend, measured frame rate and render scale while driving on desktop.

## Models and simulation

- The original Blender models are [Akari GT](art/akari-gt.blend) and [Hikari RS](art/hikari-rs.blend). Running `blender -b -P art/model_coupe.py` or `blender -b -P art/model_fastback.py` regenerates the corresponding scene and browser geometry. Plain Python regenerates the browser mesh alone.
- `src/city*.js` creates the architecture, shopfronts, road markings, train station, signs, pedestrians and traffic. [Artwork notes](art/ARTWORK.md) document the original generated title image and two facade sheets. The city and garage render in real time.
- `src/drive.js` simulates tyres, shifting, load transfer, suspension, collisions and AI at 120 Hz. It computes wheel loads, steering angles, travel and rotation for each tyre. Acceleration, braking and cornering share the available grip. Wet surfaces reduce traction. `src/routes.js` defines the gates, rounded driving lines and braking profiles.
- `src/audio.js` synthesizes the engines, gear changes, tyre noise, weather and impacts with Web Audio.
- Three.js r169 is vendored under the [MIT licence](vendor/THREE-LICENSE). Models, textures, sound synthesis and scripts all load locally.

## Graphics and testing

WebGPU is preferred. Cinematic quality uses a planar wet-road reflection, surface distortion, a local reflection cubemap for the car, clearcoat, bloom and anti-aliasing. The cloud sky integrates a three-dimensional noise field into a sky texture at startup. Adaptive mode uses a lighter highlight filter and reduces resolution and effects on slower hardware. Nearby city geometry is selected in spatial cells. The cubemap refreshes one face per frame while moving. WebGL 2 uses a lighter rendering path by default. Frame rate varies with the GPU, browser and scene.

Run `node --test tests/*.test.mjs` with Node 22 or newer for 24 tests. The suite covers driving physics, navigation, drift scores, street connectivity, district geometry and a complete Bayside race with traffic. For browser checks, install Playwright with Chromium separately, start the local server and run the following commands. The desktop and touch checks also accept a hosted URL as an argument. The longer driving benchmark runs against localhost only.

```sh
node tests/browser.mjs
node tests/touch.mjs
node tests/sustained.mjs
```

The desktop check drives both models, switches between all three races and verifies the four fast-travel destinations. It samples 360 animation frames at 1280 × 800. The touch check forces WebGL 2, emulates multi-touch steering and drifting, and samples 180 frames in heavy rain at 852 × 393. Phone emulation uses the host GPU. The sustained check supplies steering, throttle and brakes from the simulation test driver and records frame times over 45 seconds of Bayside Grand Tour.

On the development Mac, local Chrome averaged 60.0 FPS in the 360-frame WebGPU race sample and 60.0 FPS in the 180-frame WebGL 2 storm sample. The respective 95th-percentile frame times were 16.7 ms and 16.8 ms. These are short samples from different scenes and do not predict performance on a physical phone. Cinematic quality prioritises image quality, while Adaptive targets smoother play.

The 45-second local WebGPU benchmark crossed ten gates at full render scale and averaged 59.1 FPS. Of 2,662 frame intervals, six took longer than 33 ms and the slowest was 216.6 ms. The 99th percentile was 16.8 ms. Brief hitches can still occur during an extended drive.

## Built with

Built with OpenAI Codex using **GPT-6.2 Astra** and **GPT-6.3 Astra**.
