# Plasma, light direction

Kalyn approved the chrome direction in `design/chrome/` ("looking really good and heading in the right direction") and asked for the next step, verbatim: "i do want the overall design to be a bit more minimal, more sharp, and slightly more modern and glass-based overall; and then push the design even further, like a futuristic ethereal/prismatic plasma orb/UAP light/chrome/glass aesthetic."

Kalyn then saw a version with a glass orb as the play button and centerpiece, and corrected it, verbatim: "the literal emphasis of the orb there is way too much; i was just saying orb as part of the design aesthetic here. there should also always be an actual play button and clean, well-designed (while expressive) controls."

Kalyn then saw the version with real controls and set the orb's place, verbatim: "orb stuff should just be one of many visual inspirations, visualizers, and themes here. otherwise, this is starting to look really good for the first version."

## The idea

A precise instrument made of thin glass and a little sharp chrome, with plasma light moving inside the glass. In the interface the light is a material, never an object. No orb, ball, globe or emblem is a control or a fixture. The Orb is one Stage visualizer beside Veil, Trace and Filament. The sound shows as thin folded sheets of light inside the display. The playhead is the light source: glass edges near it catch its light and split it into color, so the window changes slowly as a track plays and responds when you seek.

The controls come first. Every mode has a real play button with a visible play or pause symbol, and controls you can read at a glance. They are clean at rest and expressive in how they take light, move and respond.

- **Kept from the chrome direction.** The blue, the silver and navy, the three layouts, light and dark chassis, six colors, Departure Mono display text, round transport buttons.
- **Gone.** Dot grids, decorative rails, thick bezels, heavy gradients on every part, double outlines.
- **Sharp.** Hairlines one device pixel wide, crisp speculars, tight radii, black that is black. Soft falloff belongs to the light, never to the hardware.
- **Early 2000s, seen from further ahead.** Think of the optimism of that era's chrome and glass, machined today. It must not read as generic dark glassmorphism, a purple gradient, a lens-flare stock image, or a siri-style blob.

## From Kalyn's Paper files

Kalyn pointed to the `Inspirations` page of the `Kevelle` file and the `Concepts` page of `Kahakai` for mood and visualizers. What Plasma takes from them:

- Light made of grain. Veil's soft light breaks into fine dust while its bright folds stay sharp.
- One companion hue for each color, only in the faint light above the crest. Chrome blue pairs with amber.
- Dense ruled lines, symmetric fields with dark holes, and a few instrument marks. `parts/visualizers.md` briefs three visualizers built on these: Ripple, Phase and Lattice.
- Flat hardware. The material interest belongs to the light.

The images on those pages are references. None of them goes in this repo.

## Controls

`parts/controls/` is the control study, with every state. The window takes its round buttons and leaves its tiled toggles, square handles and mode plate, which are heavier than this direction wants.

- Unlit metal or clear glass is off. Lit glass is on. Play is the only round button with a colored face, so it reads as primary even when paused.
- While playing, a glint on the inner rim of Play points at the playhead and splits into color.
- Round buttons are flat discs with one lit hairline. Kalyn, on a version with a chrome ring: "the chrome around the buttons is a bit too much for me".
- Hover splits that hairline into a spectrum that follows the pointer. Press sinks the face and drops the symbol 0.75 pt.
- Shuffle, repeat, equalizer, queue and browser stay bare symbols that light up when on. Slider handles stay small and round.
- Reduced motion holds the light still. The playhead steps once a second.

## What it must run on

The real app is written in Blood for macOS and the web. One WGSL file compiles to Metal and WebGPU. So a shader here must port to that subset line for line:

- No textures, samplers, arrays, matrices or structs. Scalars, vectors, functions and bounded loops only.
- At most 256 loop iterations per pixel in total, all loops counted. Aim for far fewer.
- Hash with integers (pcg style), never `fract(sin(x) * 43758.5)`.
- No derivatives (`dFdx`, `fwidth`). Antialias from the pixel size argument.

## Tools

`bun tools/shoot.ts "OUT.png|PAGE.html?t=3|1200|800"` captures pages on the GPU without a window. It accepts several quoted jobs and runs them together. `bun build.ts` builds `index.html` from `src.html` and `window.glsl`. Only the lead edits those two.

## Rules

- Write only in your own folder. Do not commit, push, open a visible window, play sound or touch the user's browsers.
- No code comments unless they link to an external upstream URL.
- Everything is original. Do not copy shaders or artwork.
- Look at every capture yourself before you finish, at full size, and fix what looks wrong. Judge it as a designer with high standards, not as a compiler.
