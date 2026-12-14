# Midnight Shift

[Play Midnight Shift](https://zhenzhenliu-propel.github.io/midnight-shift/)

Take the Hikari RS through Neon Switchback or find a side street and practise linking drifts. This single-player browser game is set in a compact, fictional version of Shinjuku with 49 connected street segments, animated pedestrians, moving traffic and changing rain.

![The Hikari RS leads Neon Switchback on Chūō Avenue in the running game](media/gameplay.jpg)

## Getting started

Open the game in a hardware-accelerated browser. Choose **Garage** to rotate the car and try six paint finishes. The Akari GT has softer road suspension, the Akari GT-R has more boost, and the mid-engine Hikari RS turns in fastest.

Select **Back to drive**, then choose **Free roam** or **Circuit race** and press **Start engine**. Click the course name to change routes. Each race has two computer-controlled rivals and its own personal best.

| Circuit | Length per lap | Laps | Gates per lap |
| --- | ---: | ---: | ---: |
| Shinjuku Circuit | 684 m | 2 | 11 |
| Neon Switchback | 984 m | 1 | 15 |

Cyan arrows mark the racing line. Amber marks tighter corners. Red prompts you to brake. The minimap rotates with the car, and the turn indicator gives advance warning and directions after a missed turn. Cross the chequered line heading north.

In free roam, steer and briefly apply the handbrake to start a slide. Straighten up to bank the score, or link another slide before the score settles. A hard collision breaks the chain. The browser saves your best drift, race times and settings locally.

| Action | Keyboard |
| --- | --- |
| Accelerate | W or ↑ |
| Brake, then reverse | S or ↓ |
| Steer | A/D or ←/→ |
| Handbrake | Space |
| Cycle three chase views | C |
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
- `src/drive.js` simulates tyres, shifting, load transfer, suspension, collisions and AI at 120 Hz. It uses a simplified two-axle model with steering assistance. `src/routes.js` defines the gates, rounded driving lines and braking profiles.
- `src/audio.js` synthesizes the engines, gear changes, tyre noise, weather and impacts with Web Audio.
- Three.js r169 is vendored under the [MIT licence](vendor/THREE-LICENSE). Models, textures, sound synthesis and scripts all load locally.

## Graphics and testing

WebGPU is preferred. Cinematic quality uses a planar wet-road reflection, surface distortion, a local reflection cubemap for the car, clearcoat, bloom and anti-aliasing. The cloud sky integrates a three-dimensional noise field into a sky texture at startup. Adaptive mode reduces resolution and effects on slower hardware. WebGL 2 uses a lighter rendering path by default. Frame rate varies with the GPU, browser and scene.

Run `node --test tests/*.test.mjs` for 17 simulation, navigation and drift tests. For browser checks, install Playwright with Chromium separately, start the local server and run the following commands. Both tests also accept a hosted URL as an argument.

```sh
node tests/browser.mjs
node tests/touch.mjs
```

The desktop check drives both cars and starts both races. It samples 360 animation frames at 1280 × 800. The touch check forces WebGL 2, emulates multi-touch steering and drifting, and samples 180 frames in heavy rain at 852 × 393. Phone emulation uses the host GPU.

On the development Mac, the final local Chrome runs averaged 59.2 FPS with WebGPU and 41.5 FPS in the WebGL 2 storm test. The respective 95th-percentile frame times were 16.8 ms and 50 ms. These are short samples from different scenes and do not predict performance on a physical phone.

## Built with

Built with OpenAI Codex using **GPT-6.2 Astra** and **GPT-6.3 Astra**.
