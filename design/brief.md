# Visual direction study

This study exists to make one decision: what Plasma looks and feels like. Kalyn will compare three directions and choose one, or combine parts. The prototypes are throwaway HTML. The product will be built in Blood's `pkg/ui`.

## What each direction delivers

One self-contained `index.html` in your own folder, with no network requests, showing the same three scenes at desktop size:

1. **Library**, 1180 by 760. Source list, column browser, track table, transport, seek, volume, LCD-style display, search. One track is playing and another row is selected.
2. **Compact**, at its natural size. Player, 10-band EQ with preamp, playlist panel and spectrum, shown together as a stack.
3. **Stage**, 1180 by 760. A visualizer fills the window with transport and track details over or around it.

A visible control switches scenes. `#library`, `#compact` and `#stage` open each scene directly. Make the parts that sell the feel work: press states on transport buttons, play and pause, a dragging seek bar and volume, EQ sliders, row selection, an animated spectrum and a running visualizer. No sound. Honor `prefers-reduced-motion`. Every control needs a visible keyboard focus state.

## Look

A tasteful hybrid that leans early-2000s. The material is of that time: metal, glass, gel, glowing displays, bevels with a real light source, dense and confident controls. The discipline is modern: clear hierarchy, consistent spacing, sharp type, legible contrast, no clutter. It should look like something a great studio would have shipped in 2003 if it had today's screens. It must be original. Do not reproduce the trade dress, icons or logos of iTunes, Winamp or Windows Media Player.

The name is Plasma. It refers to blood plasma and to the classic plasma visualizer effect. Let that inform color or motion if it helps, without gore or literal drops.

## Must be buildable

Build the interface chrome only from what `pkg/ui` can draw on both native and web:

- rounded rectangles with per-corner radii, two-stop linear gradients, borders and soft drop shadows, layered as needed
- system UI text and system monospace, in regular, medium, semibold and bold. No bitmap or downloaded fonts
- rectangular pixel buffers, for album art, spectrum, visualizers and small baked textures such as brushed metal or a glowing display

In HTML, use plain boxes for the first group and `<canvas>` for the third. Avoid `backdrop-filter`, `mask`, `clip-path`, blend modes, SVG filters and radial or conic gradients in the chrome. Draw icons from simple shapes on canvas, since the browser host has no icon support yet.

## Content

Use these tracks. They are the user's own test library, so do not send them to any outside service.

| Title | Artist | Kind | Time |
|---|---|---|---|
| death forms 10-02-25 | Kalyn Beach | MP3 | 13:46 |
| death forms - sword saint vibe 05-15-25 | Kalyn Beach | MP3 | 3:16 |
| E Dorian upright vibe 06-07-2025 | Kalyn Beach | WAV | 2:49 |
| haunted by 11-20 | Kalyn Beach | WAV | 6:47 |
| kb drums + mano 80s vibe - 01-20-22 | Kalyn Beach | WAV | 1:02 |
| OT 01-23 strat beat 04-30-25 | Kalyn Beach | MP3 | 1:27 |
| 0_initializer | Kalyn Beach | WAV | 0:13 |
| Star Treatment - ACL 2018 | Arctic Monkeys | WAV | 5:35 |

Most of these files have no tags and no artwork, so a good untitled-album state matters. You may add up to 30 plausible fictional tracks to show density. Do not invent metrics or features.

## Check before you finish

Screenshot each scene with a headless browser and look at the images. Fix clipping, misalignment, weak contrast and anything that looks generic. Save the final screenshots beside your HTML as `library.png`, `compact.png` and `stage.png`.
