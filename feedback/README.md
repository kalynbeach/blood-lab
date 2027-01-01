# Feedback

A silent video synthesizer for macOS and the browser. Open either build and Tidal Glass starts drawing into its own previous frame. With Reduce Motion on, the first frame waits for Space.

## Play

1. Drag the image slightly off center and watch the loop bend. Double-click to center it. The arrow keys steer when the image has focus.
2. Shift-drag a streak of light across the image. Turn **Feed** down to zero to see only the returning trail. Raise **Decay** to shorten it. Tap **Pulse** to send half a second of new light through the loop.
3. Set route A to **Spin**, Depth to +0.300 and Rate to 0.10 Hz. Assign B to **Hue**. Each scope shows its oscillator. The little A and B flags show the effective values while the faders keep their original positions. Negative depth reverses the movement. Both routes can drive one fader.
4. Try **Carbon Press** with Peak for a coarse moiré print, or **Sun Cage** with Difference to cut holes in overlapping trails. Pause, step to a frame you like and export PNG.

| Key | Action |
| --- | --- |
| Space / `.` | Pause or resume / pause and step one tick |
| D / B | Toggle drawing / pulse |
| C | Clear both history buffers. A live source fills them again on the next tick |
| S | Reseed with current settings, even when Feed is zero |
| R | Restore the selected preset or recalled patch |
| F / Escape | Toggle focus view / show controls |
| P | Export the displayed image without the controls |

**File** replaces the generator with a center-cropped local image or looping, muted video. Pick Aperture, Raster or Orbit to disconnect the file. Density adjusts the strength of file input and the thickness of pen strokes. Codec support depends on the host. Video frames can repeat when stepping at 60 Hz.

**Save** writes a version 1 JSON patch containing the generator, seed, blend, ten faders and two modulation routes. **Recall** accepts files up to 4096 bytes and restarts the loop. It leaves any attached media in place. Reopen media separately in a new session. Frames, file paths, playback position, pause, gestures, oscillator phase and resolution stay out of patches.

Output starts at 1920 × 1080. Window resizing preserves history. Choosing 720p, 1080p or 4K restarts it at the new pixel size. Choose resolution before performing if you want a 4K still. Lower the resolution if the device struggles.

## Build

From the repository root, use Bun and Blood 0.0.30. The native target needs Apple silicon, macOS 15 or newer, Metal and the Xcode command-line tools (Apple Clang 17 or newer). The web target needs WebGL 2, WebAssembly and a build-time LLVM 22 linker. Set `BLOOD_WASM_LD` if `wasm-ld` lives outside `/opt/homebrew/opt/lld@22/bin`.

```sh
cd feedback
bun build.ts
open build/Feedback.app
open build/Feedback.html
```

Either artifact runs locally on its own. The Mac app is ad hoc signed. Use `bun build.ts mac` or `bun build.ts web` for a single target. For web development, rebuild after edits and run `bun serve.ts` at http://127.0.0.1:4197. Override the port with `PORT`.

## Signal flow

The Blood package in [engine](engine) owns presets, validation, the 60 Hz clock, modulation and [one pixel program](engine/optics.blood) with Metal and GLSL entry points. [bridge](bridge) exposes it as a static library and WebAssembly. AppKit and the browser handle controls, file decoding, GPU resources and presentation.

Each tick samples a transformed, warped copy of the last texture, rotates its color, attenuates the edges and subtracts a small floor so faint trails can fade to black. Screen, Peak or Difference combines that return with fresh input. A pen stroke joins the result before it is clamped and written into the other texture. Ordered dithering runs on the display copy only. Slow callbacks catch up by at most two live ticks to keep controls responsive.

The delayed image and geometric controls draw on [Crutchfield’s video feedback experiments](https://csc.ucdavis.edu/~cmg/papers/Crutchfield.PhysicaD1984.pdf). The patchable oscillators take cues from [LZX Vidiot](https://community.lzxindustries.net/t/all-about-vidiot/1344). The [p5.js framebuffer tutorial](https://p5js.org/tutorials/layered-rendering-with-framebuffers/) illustrates how a drawing can become input to the next frame.

## Verify

Run these inside this directory. The host suite also needs FFmpeg with libx264 and libvpx-vp9, and the Playwright Chromium headless shell. Set `CHROMIUM_HEADLESS_SHELL` to an existing executable or install the matching shell with `bunx playwright-core install chromium --only-shell`.

```sh
blood check && blood test && blood lint
bun install --frozen-lockfile --ignore-scripts
bun run proof --pace
```

The proof rebuilds both apps, generates silent movies, drives Chromium and an offscreen AppKit window, checks known frame sequences, exchanges patches and exports PNGs under `.evidence/`. It also opens the standalone HTML offline. Omit `--pace` to skip the 1080p and 4K callback measurements and 10,000 small renders per host.

Add `--window` to check the composed Mac and browser windows. The Mac app opens a nonactivating window behind the desktop and captures only its own window through ScreenCaptureKit. Both checks sample the four quadrants of the [test card](proof/card.png) and compare a pen mark with its vertically mirrored position. Inspect the captures under `.evidence/mac/` and `.evidence/web/`.

CI runs each window check independently. After building the corresponding target, run `build/Feedback.app/Contents/MacOS/Feedback --proof --window-only` or `bun proof/window.js` from this directory. These checks use the bundled card and need no FFmpeg. The Linux web job runs the shared Blood checks and uses Chromium with SwiftShader. To exercise that rendering path on Mac, set `FEEDBACK_SOFTWARE_GL=1`.

The default offscreen checks cannot establish window orientation. Pacing measures synthesis work scheduled by callbacks. Physical display refresh, global event delivery and system file panels still need a manual pass.
