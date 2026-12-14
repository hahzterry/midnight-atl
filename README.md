# Midnight Shift

[Play the game](https://zhenzhenliu-propel.github.io/midnight-shift/)

A single-player, open-world night-driving game set in a fictional Shinjuku district. Drive the Akari GT or GT-R through a connected grid of Japanese shopping streets, or race two rivals in a two-lap circuit. The garage offers two vehicle trims and four paint finishes.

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
- `src/city*.js` generates architecture, storefronts, street markings, signs, pedestrians and traffic from geometry and seeded textures.
- `src/drive.js` runs the tire, drivetrain and suspension model at 120 Hz and handles contacts, race progress and AI.
- `src/audio.js` synthesizes engine, drivetrain, road, rain and contact audio using Web Audio.
- `src/atmosphere.js` provides the cloud field, weather effects, lighting and reflected street surface.
- `media/title.jpg` is original generated title artwork. The playable city and garage render in real time.
- Three.js r169 is vendored under the [MIT license](vendor/THREE-LICENSE). The runtime uses local files for every model, texture, sound and script.

## Verification

Run the deterministic simulation suite with `node --test tests/handling.test.mjs`. It covers acceleration, shifting, braking, reversing, handbrake grip loss and recovery, impacts and race completion.
