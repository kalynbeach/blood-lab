# New Stage visualizers

Kalyn asked for more visualizers drawn from two of their own Paper files: the `Inspirations` page of `Kevelle` and the `Concepts` page of `Kahakai`. The captures are in the folder your task names. Look at every one your task lists, at full size, before you design. They set the taste. They are references, never sources: copy no image, trace no image, and put none in this repo.

## What the references share

- **Light made of grain.** Kahakai's waves are fine dust that piles up into brightness. The grain is photons, never film noise laid over a smooth glow.
- **Dense ruled lines.** Many hairlines at even spacing. The form comes from where they bunch, cross and interfere.
- **A second hue.** One main color, and one companion that appears only where the form earns it. Never a rainbow across everything.
- **Symmetry with a hole in it.** Bright fields with dark, exact voids and a dark center line.
- **Instrument marks.** A cross, a tick, a rule. Few, thin, and only when they measure something true.
- **Black that is black**, with the form alone on it.

## The contract

Deliver one GLSL function with this signature, plus helpers that share its prefix:

```glsl
vec3 NAME(vec2 p, vec2 s, float e, vec3 b)
```

`p` is the pixel in points from the top left, y down. `s` is the window size in points. `e` is one device pixel in points. `b` is the backdrop color to draw on, and the color to return where there is no light.

Uniforms you may read: `float TIME, LEVEL, BASS, MID, HIGH, DARK` and `vec3 INK, INK2`. `DARK` is 1 in the dark theme and 0 in the light theme. `INK` is the theme color and `INK2` its companion. `LEVEL` is 0 when paused.

Sound comes from three functions that the app will back with real data. Define them in your study page with believable music, never in your shader file:

- `float a_now(float f)`: the spectrum now. `f` runs 0 to 1 from low to high, on a log scale. Returns 0 to 1.
- `float a_past(float f, float age)`: the same, `age` 0 to 1 back over about two seconds.
- `float a_wave(float x)`: the waveform now, `x` 0 to 1. Returns -1 to 1.

Each call costs a few branches in the app. Stay under 48 calls per pixel in total.

## Rules

- It must port line for line to one WGSL file that runs on Metal and WebGPU. No textures, samplers, arrays, matrices, structs or function overloads. Scalars, vectors, functions and bounded loops only. At most 160 loop iterations per pixel, and far fewer is better.
- Hash with integers, pcg style. No derivatives. Antialias from `e`. Lines must not shimmer or show moire that comes from sampling. Interference that comes from the geometry is welcome.
- Keep `smoothstep` bounds ascending. Never raise a negative number to a power.
- Keep the top 44 points, the box from (28, 44) to (300, 110) and the bottom 100 points quiet enough for text and glass to sit on. Let the light fade out before them. Do not clip it.
- Both themes must be beautiful. In the light theme the light becomes ink on pale silver.
- When `LEVEL` is 0 it rests: dim, still and still handsome. Loud and quiet passages must look clearly different, and the sound must drive the form, not only its brightness.
- Target under 3 ms median at 2360 x 1520 on this Mac, measured with a pixel readback.
- No comments in code unless they link to an external upstream URL.

## Deliver

Write only in `parts/NAME/`: `NAME.glsl`, and `NAME.html`, a study page with no dependencies that takes `?theme=light|dark&color=blue|phosphor|flame&t=4&level=0..1`. Match the `INK` colors in `src.html`. Capture with `bun tools/shoot.ts`. Look at captures at several times, levels, colors and both themes, and at a 3x crop. Fix what looks wrong and repeat until you would put it on a wall. Put captures in the scratch folder your task names, not in the repo. Report the function name, the timing you measured, the two or three best captures by absolute path, and honest weaknesses.
