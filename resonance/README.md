# Resonance

Tune a vibrating plate, scatter 48,000 grains and watch them collect along quiet lines. Freeze a pattern, tilt it into space and reopen the same frame on another host. Resonance is silent.

![The square plate at the shared resonance of modes (5,7) and (7,5)](images/clover.png)

## Run it

Use Blood 0.0.30 and Bun. The Mac build targets Apple silicon, macOS 15 or later and the Xcode command-line tools (Apple Clang 17 or newer). The web build needs LLVM 22's `wasm-ld`. Set `BLOOD_WASM_LD` if it's outside `/opt/homebrew/opt/lld@22/bin/`.

From the repository root, build and open either app.

```sh
bun resonance/build.ts mac
open resonance/build/Resonance.app
```

```sh
bun resonance/build.ts web
open resonance/build/Resonance.html
```

The HTML file works offline in a desktop browser with WebGL 2. To serve the same build on loopback, run `bun resonance/web/serve.ts` and visit [127.0.0.1:48271](http://127.0.0.1:48271). Set `PORT` to change the port. Both layouts use at least 960 × 680 points.

## Try a study

1. Press **1** for Clover. Click **Sweep** and stop near 1163 Hz. The central square gives way to separate loops. Drag the number for fine tuning or the graph to cover more ground.
2. Press **3** for Split. Move **B phase** between 0° and 180°. The two drivers change which modes survive. Drag either marker to break the symmetry.
3. Press **V** and **G** to see the displacement in space. Drag to rotate. Drag **φ** below the plate to move through one cycle without moving the grains.
4. Click **Save** to keep a portable `.resonance.json` experiment. **Open** restores it paused. The browser also accepts a dropped file. **Export PNG** renders the current plate without controls at 3200 × 3200 pixels.

![Spatial view with contour lines showing equal displacement](images/field.png)

## Read the instrument

The four edges of the 400 mm wide aluminum plate are simply supported. Changing the aspect ratio shortens the plate. **Damping** is the fraction of critical damping for each mode. A is the reference force. B's strength is relative to A and its phase is a lead at the same frequency.

The graph shows the spatial RMS response on a relative decibel scale. Its marker follows the drive. The chevrons jump to neighboring natural frequencies, including modes that the chosen drivers cannot excite. The strongest three contributions appear under **Modes**. Their bars are relative to the strongest coefficient. **Peak** is the largest sampled response amplitude per newton at A.

Sweep advances 0.2 Hz per tick and stops at 1800 Hz. Start it again to wrap to 25 Hz. A narrow resonance can fall between steps, especially at low damping. Click a mode row or use the chevrons to tune to the unrounded natural frequency. Try the first mode at 0.10% damping and compare its peak with the response at 30.4 Hz.

The [Blood solver](waves/README.md) sums 196 complex plate modes at steady state. Each sweep step solves a new equilibrium. The model omits ring-down, support compliance and the mass of the grains. It cannot predict a free-edged, center-clamped plate.

Blue rises and copper falls. The field is normalized to the peak for each experiment. **Height** sets the exaggerated vertical scale as a fraction of the width. Field contours are spaced by one eighth of the normalized peak. Both views use the same 161 × 161 grid.

The grains are a visualization. Each seed gives a repeatable scatter. A bounded descent on squared vibration amplitude finds a quiet site near each grain. The animation eases toward those sites over 144 display ticks. Tuning recomputes the sites from the same seed, so a saved frame needs no history of earlier drags. Real grains can also [move toward antinodes](https://doi.org/10.1103/PhysRevE.82.012301).

## Controls

| Action | Input |
| --- | --- |
| Play or pause, step once | Space, period |
| Scatter, change the seed | R, N |
| Toggle plan and spatial views, switch grains and field | V, G |
| Load Clover, Weave, Split or Echo | 1 to 4 |
| Select a control, activate it | Tab or Shift-Tab, Enter |
| Tune, or adjust the focused control | Arrow keys |
| Tune in 10 Hz or 0.1 Hz increments | Shift or Option/Alt with arrows |
| Save, open, export | Command or Control with S, O, E |
| Show the guide, dismiss it or leave a control | ?, Escape |

At 1×, 240 display ticks take four seconds and the sweep advances 12 Hz per second. The visual clock slows during long stalls. It never drives an audio device. Reduced motion starts at a settled frame, leaves scattering paused and switches views immediately.

## Check both hosts

Run `bun resonance/check.ts` on an Apple silicon Mac. Set `CHROMIUM_HEADLESS_SHELL` to a Chromium headless shell if the Playwright 1208 binary is unavailable. The script runs the nested Blood workspace's checks, builds both apps, drives a hidden AppKit window and exercises the served site and standalone file in isolated headless profiles.

Both hosts must save the same experiment after a 40 Hz sweep and reproduce their own exports after reopening it. The script compares every decoded RGBA channel of the two 3200 × 3200 stills. The mean absolute difference must stay below one 8-bit level. See `resonance/build/proof/web/comparison.json` for the mean and maximum and `resonance/build/proof/` for captures.

CI builds each affected host once. A change to the shared model runs both jobs. The Linux job also runs the Blood checks. Documentation and example screenshots alone trigger neither job. After building the corresponding host, run its interaction check from the repository root.

```sh
(cd resonance && build/Resonance.app/Contents/MacOS/Resonance --window-proof)
bun resonance/web/check.js --smoke
```

The Mac check needs a logged-in desktop session. It sends synthetic mouse events to the view under the pointer in a background window. ScreenCaptureKit captures only that window. The check looks for bright grains and the gold ring at the expected position before and after a drag and resize. It writes captures to `resonance/build/proof/window`. The hidden window in `check.ts` tests export and replay separately.

Chromium checks the same landmarks in screenshots, tunes the frequency with the keyboard, saves the experiment and reopens it in the standalone file. CI retains screenshots only on failure. These checks do not cover physical input devices or system file panels.

For just the model and controls, run `cd resonance && blood check && blood test && blood lint`. To render a saved file without opening a window, use the built binary.

```sh
resonance/build/Resonance.app/Contents/MacOS/Resonance --render study.resonance.json still.png
```

The [waves](waves/) package is independent of the app. [lab](lab/) owns time, input, validated experiments, grain placement, projection and the control layout. The [bridge](bridge/) exposes that same state through a native static library and WebAssembly. AppKit with Metal and the browser with WebGL 2 draw its vertices and handle platform events and files. Rasterization can differ slightly between GPUs.
