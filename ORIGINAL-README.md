# Midnight Shift

[Play Midnight Shift](https://zhenzhenliu-propel.github.io/midnight-shift/)

Take the Akari GT-R past the hotels of Kabukichō, over a canal bridge or into a night race against two rivals. Midnight Shift is a single-player browser game set in a fictional version of Shinjuku with 11.6 km of streets, 90 junctions, 48 traffic vehicles and animated pedestrians.

![Akari GT-R at 68 km/h on Hotel Row in the low tracking camera at Cinematic quality](media/gameplay.png)

## Getting started

Open the game in a hardware-accelerated browser. Choose **Garage** to rotate the car and try six paint finishes. The Akari GT has softer road suspension, the Akari GT-R has more boost, and the mid-engine Hikari RS turns in fastest.

Select **Back to drive**, then choose **Free roam** or **Circuit race** and press **Start engine**. Free roam starts on Hotel Row in Kabukichō. The low camera blends into chase view when you accelerate. Press **C** three times from the default camera to keep a rear-quarter view while driving.

![The opening view rendered by the game in Kabukichō](media/kabukicho.png)

Click the course name to change routes. Each race has two computer-controlled rivals and its own personal best.

| Circuit | Length per lap | Laps | Gates per lap |
| --- | ---: | ---: | ---: |
| Shinjuku Circuit | 684 m | 2 | 11 |
| Neon Switchback | 984 m | 1 | 15 |
| Bayside Grand Tour | 2,544 m | 1 | 37 |

![Live Bayside Grand Tour race with two rivals](media/bayside.png)

Cyan arrows mark the racing line. Amber marks tighter corners. Red prompts you to brake. The minimap rotates with the car, and the turn indicator gives advance warning and directions after a missed turn. Cross the chequered line heading north.

Press **G** or tap the minimap for a city overview. Free roam lets you travel to Shinjuku Station, Eastern Canal, West Wheel, Radio Tower and Kabukichō. In a race the same map shows your route and next gate.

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
- Three.js r169 is vendored under the [MIT licence](vendor/THREE-LICENSE). A small local change keeps instanced draw counts, shader cache keys and matrix buffer sizes correct as individual cars and pedestrians come into view. Models, textures, sound synthesis and scripts all load locally.

## Graphics and testing

WebGPU is preferred. Cinematic quality uses a planar wet-road reflection, surface distortion, a local reflection cubemap for the car, clearcoat, bloom and anti-aliasing. The cloud sky integrates a three-dimensional noise field into a sky texture at startup. Adaptive mode uses a lighter highlight filter and reduces resolution and effects on slower hardware. Nearby city geometry is selected in spatial cells. WebGL 2 uses a lighter rendering path by default.

The first launch prepares the graphics pipelines for spray, tyre marks, traffic and race gates before handing over control. During a drive, the car blends between two cubemaps of nearby buildings, lights and glass. Each refresh draws at most one face per frame on Cinematic or one every other frame on Adaptive. The wet road has a separate mirror pass. Rain, spray and surface markings are drawn only in the main view. Adaptive also skips distant vehicles and fine pedestrian details in the mirror.

Run `node --test tests/*.test.mjs` with Node 22 or newer for 26 tests. The suite covers driving physics, navigation, drift scores, street connectivity, district geometry and a complete Bayside race with traffic. For browser checks, install Playwright with Chromium separately, start the local server and run the following commands. The desktop, touch and instance checks also accept a hosted URL as an argument. The longer driving benchmark runs against localhost only.

```sh
node tests/browser.mjs
node tests/touch.mjs
node tests/instances.mjs
node tests/sustained.mjs
node tests/sustained.mjs --full
```

The desktop check drives both models, switches between all three races and verifies the five fast-travel destinations. It samples 360 animation frames at 1280 × 800. The touch check forces WebGL 2, emulates multi-touch steering and drifting, and samples 180 frames in heavy rain at 852 × 393. Phone emulation uses the host GPU. The instance test checks actual pixels for a single vehicle, multiple vehicles and an empty traffic batch on both backends.

The sustained check supplies steering, throttle and brakes from the simulation test driver and records browser animation frame intervals over 45 seconds of Bayside Grand Tour. Use `--full` to continue through the finish. Both start sampling after the first 1.35 seconds of racing. They exclude city preparation and the countdown.

### Measured performance

The local test used Chrome on a Mac in Adaptive mode. The WebGPU runs used a 1280 × 800 viewport at 1.00× resolution. The test driver reached 62 km/h. These results measure animation frame timing in that setup. They exclude loading and do not predict the frame rate on a physical phone, on other hardware or in Cinematic mode.

| Bayside Grand Tour sample | Average FPS | 99th percentile | Slowest frame | Intervals over 33 ms |
| --- | ---: | ---: | ---: | ---: |
| Previous release, 45 s | 59.1 | 16.8 ms | 216.6 ms | 6 |
| Updated opening, 45 s | 60.0 | 16.8 ms | 16.8 ms | 0 |
| Updated race through all 37 gates, 185.9 s | 60.0 | 16.8 ms | 16.8 ms | 0 |

The longer race yielded 11,156 frame intervals at full render scale. The emulated WebGL 2 storm sample averaged 60.0 FPS with a 95th-percentile frame interval of 16.8 ms.

## Built with

Built with OpenAI Codex using **GPT-6.2 Astra** and **GPT-6.3 Astra**.
