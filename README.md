# Midnight Shift

[Play the game](https://zhenzhenliu-propel.github.io/midnight-shift/)

A single-player, open-world night-driving game set in a fictional Shinjuku district. Drive the Akari GT or GT-R through a connected grid of Japanese shopping streets, or race two rivals in a two-lap circuit. The garage offers two vehicle trims and four paint finishes.

![In-game chase camera on the Shinjuku boulevard in light rain](media/gameplay.jpg)

## Play

Open the link in a hardware-accelerated browser. Select **Free roam** or **Circuit race** and press **Start engine**. The renderer chooses WebGPU when available and falls back to WebGL 2. Settings include adaptive, cinematic and performance rendering, dynamic or fixed weather, and sound levels. Best race time and preferences are saved locally in the browser.

| Action | Keyboard |
| --- | --- |
| Accelerate | W or ↑ |
| Brake, then reverse | S or ↓ |
| Steer | A/D or ←/→ |
| Handbrake | Space |
| Cycle chase camera | C |
| Recover car | R |
| Pause | Esc |
| Mute | M |

Touch controls appear on touch devices. A standard gamepad uses the left stick, triggers and A button. The pause menu can switch between the circuit and free roam.

## Run locally

Serve the repository root over HTTP. The game ships with its runtime dependencies and requires no build step.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open [localhost:4173](http://localhost:4173). Append `?diagnostics=1` to display the rendering backend, measured frame rate and render scale while driving.

## Source and artwork

- `art/akari-gt.blend` is the editable Blender scene, including the body, wheels, brakes and aero kits. Run `blender -b -P art/model_coupe.py` in the repository to regenerate the scene and packed browser geometry. Plain Python can regenerate the browser mesh alone.
- `src/city*.js` generates architecture, storefronts, street markings, signs, pedestrians and traffic from geometry, seeded textures and two original facade sheets.
- `src/drive.js` runs the tire, drivetrain and suspension model at 120 Hz and handles contacts, race progress and AI.
- `src/audio.js` synthesizes engine, drivetrain, road, rain and contact audio using Web Audio.
- `src/atmosphere.js` provides the cloud field, weather effects, lighting and reflected street surface.
- `media/title.jpg` is original generated title artwork. The playable city and garage render in real time. The [artwork provenance file](art/ARTWORK.md) records the source and prompts for all three generated images.
- Three.js r169 is vendored under the [MIT license](vendor/THREE-LICENSE). The runtime uses local files for every model, texture, sound and script.

## Verification

Run the deterministic simulation suite with `node --test tests/handling.test.mjs`. The seven tests cover acceleration, shifting, braking, reversing, handbrake grip loss and recovery, impacts, AI cornering and race completion.

The optional browser smoke test exercises garage selections, acceleration, recovery, racing and pause. With Playwright and its Chromium browser installed, run the local server, then run `node tests/browser.mjs`. Pass a URL to test a hosted build. The test reports average frame rate and 95th-percentile frame time over 360 animation frames at 1280 × 800.

## Rendering and performance

Cinematic quality uses a planar reflection pass for the wet road, a local cubemap for the vehicle, physically based clearcoat, bloom and anti-aliasing. The cloud sky integrates a three-dimensional noise volume into a sky texture at startup. Adaptive quality reduces effects and resolution as frame time increases. The WebGL 2 default uses a less expensive direct rendering path.

On the development Mac, a 1280 × 800 Chrome WebGPU race sample averaged 60.0 FPS over 360 frames, with a 16.7 ms 95th-percentile frame time. A separate WebGL 2 test on a mobile-emulated viewport averaged 34.4 FPS in heavy rain. This compact browser game uses one interconnected district, two trims of the same original coupe, and one circuit.
