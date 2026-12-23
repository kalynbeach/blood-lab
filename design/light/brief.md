# Plasma, light direction

Kalyn approved the chrome direction in `design/chrome/` ("looking really good and heading in the right direction") and asked for the next step, verbatim: "i do want the overall design to be a bit more minimal, more sharp, and slightly more modern and glass-based overall; and then push the design even further, like a futuristic ethereal/prismatic plasma orb/UAP light/chrome/glass aesthetic."

## The idea

A living light sits inside a precise machine. The light is a plasma orb: the sound made visible. It is the only light source in the window. Everything else is thin glass and a little sharp chrome that shows the light by bending it. Color comes from the light, and prismatic color appears only where glass splits it: on edges, rims and caustics.

- **Kept from the chrome direction.** The blue, the silver and navy, the three layouts, light and dark chassis, six colors, Departure Mono display text, round transport buttons.
- **Gone.** Dot grids, decorative rails, thick bezels, heavy gradients on every part, double outlines.
- **Sharp.** Hairlines one device pixel wide, crisp speculars, tight radii, black that is black. Soft falloff belongs to the light, never to the hardware.
- **Early 2000s, seen from further ahead.** Think of the optimism of that era's chrome and glass, machined today. It must not read as generic dark glassmorphism, a purple gradient, a lens-flare stock image, or a siri-style blob.

## What it must run on

The real app is written in Blood for macOS and the web. One WGSL file compiles to Metal and WebGPU. So a shader here must port to that subset line for line:

- No textures, samplers, arrays, matrices or structs. Scalars, vectors, functions and bounded loops only.
- At most 256 loop iterations per pixel in total, all loops counted. Aim for far fewer.
- Hash with integers (pcg style), never `fract(sin(x) * 43758.5)`.
- No derivatives (`dFdx`, `fwidth`). Antialias from the pixel size argument.

## Orb contract

`parts/<name>/orb.glsl` defines `vec4 orb(vec2 p, float e)` and any helpers, prefixed to avoid clashes.

- `p` is the position in orb radii, centered, y up. The solid body ends at length 1. `e` is one device pixel in the same units.
- It returns premultiplied color and coverage, drawn as `background * (1 - a) + rgb`. Color with no coverage is emitted light.
- It can read `TIME` in seconds, `LEVEL`, `BASS`, `MID`, `HIGH` from 0 to 1, `DARK` (1 dark, 0 light) and `INK`, the theme color as sRGB.
- Nothing outside three radii.

`bun tools/study.ts parts/<name>/orb.glsl` writes a page beside it that shows the orb at eight sizes and colors. `?theme=light&t=3&level=.8&bass=.8&color=flame&size=300&bench=1` are its controls. `bun tools/shoot.ts "OUT.png|PAGE.html?t=3|1200|800"` captures pages on the GPU without a window. It accepts several quoted jobs and runs them together.

## Rules

- Write only in your own folder. Do not commit, push, open a visible window, play sound or touch the user's browsers.
- No code comments unless they link to an external upstream URL.
- Everything is original. Do not copy shaders or artwork.
- Look at every capture yourself before you finish, at full size, and fix what looks wrong. Judge it as a designer with high standards, not as a compiler.
