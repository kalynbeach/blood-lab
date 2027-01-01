# Plasma

Plasma is a media player written in Blood. It runs as a native macOS app and in the browser from one codebase. It takes the best of iTunes 4, Winamp 2 and Windows Media Player 9 and gives them one original design.

## Settled

- One product with three modes. **Library** comes from iTunes: source list, column browser, search, smart playlists, ratings, play counts and an LCD-style display. **Compact** comes from Winamp: small stacked player, 10-band EQ and playlist panels, spectrum, keyboard-first. **Stage** comes from Windows Media Player: full-window visualizers, album art and local video.
- The look is a tasteful hybrid of modern design and early-2000s material that leans early-2000s overall. It is original. Do not copy trade dress, logos or skins from the three references. Kevelle informs control behavior only.
- Native and web are both first-class. A feature is done when it works on both, or when this file records why it cannot.
- Behavior, shortcuts and interface copy live in `docs/experience.md`.
- Playback covers gapless, crossfade, shuffle, repeat, queue and media keys.
- Kalyn approved five behaviors for the first version. The three modes share one queue. Next moves on even under repeat-one. A play counts at 80% of a track, and a skip counts between 2 and 20 seconds. The limiter is on by default. Safari and Firefox reopen the music folder on each visit.
- User media files are read-only. Never write, move, rename or retag them. Ratings, playlists and edits belong to Plasma's own storage.
- Out of the first version: Winamp `.wsz` skins (next after it), CD ripping, a store, device sync, streaming, Windows and Linux.

## Visual direction

`design/light/` is the approved direction. Its `brief.md` holds the idea and Kalyn's words, `states.md` holds the states, and `index.html` is the live prototype. It grew from `design/chrome/`, which stays as the record of the step before it.

- Layouts: Library from Anodized and Vessel, Compact from Rack, Stage from Vessel.
- Thin glass and a little sharp chrome, with plasma light inside the glass. The playhead is the light source, and glass edges near it split its light into color.
- Every mode has a real play button with a visible symbol. The Orb is one visualizer among several, never a control.
- One shader draws the backdrop, glass, buttons and their symbols, the seek beam and visualizers. The interface toolkit draws text, lists and thin sliders over it.
- Light and dark are two themes. Color is separate. Chrome blue is the default. Astral, Phosphor, Flame, Magenta and Gold use the hues of the signal colors in Kevelle.
- The app icon is a glass play triangle. Its sources are in `plasma/brand/`.
- Departure Mono at 11 and 22 px for display text and labels.
- Interaction reference: https://github.com/rauchg/winamp-ui-sdk. Artwork, name and logo are original. Copy no skin bitmaps.

## Architecture

Portable Blood owns the domain model, library, queue, DSP, analysis, visualizers and UI. Hosts are thin and own only what a platform must: decoding compressed audio, the output device, file access, storage, video frames and media keys.

- **Audio.** The engine works on 48 kHz stereo `f32`. EQ, crossfade, gain and analysis are the same Blood functions on both hosts.
- **Light, glass and visualizers.** One WGSL shader through `pkg/shader`, on Metal and WebGPU, behind the interface.
- **Sound for the visualizers.** A shader's `Params` holds up to 4,096 bytes, about 1,000 numbers a frame. Use it for the spectrum, the waveform and about two seconds of history, so visualizers follow the real sound. `design/light/sound.glsl` holds the layout: 32 rows of 16 bands, where row 0 is now and the rest sit on a fixed 15 Hz grid, so history scrolls without shimmer. Bands run 20 Hz to 20 kHz on a log scale.
- **Paused is still.** The visualizer clock stops with the sound, so the app can stop drawing.
- **Stage visualizers for the first version.** Veil, Ripple, Phase, Lattice, Trace, Filament and Orb. Smooth `LEVEL` over about 100 ms, because Phase opens with it.
- **Album art.** Blood finds the picture inside the file. Each host decodes it. The Mac uploads it to an external texture slot, and the web paints it into a canvas placed by `View.surface`.
- **UI.** `pkg/ui` on both hosts.

`docs/architecture.md` holds the packages, the contracts between them and the threads.

## What the spikes taught

Five spikes tested the risky parts first. Their branches stay local. These findings still bind the code.

- **Blood.** Version `0.0.30` on macOS 27.2, arm64, with Apple Clang 17 or later from the Xcode command-line tools. Web builds need `BLOOD_WASM_LD` to point at LLVM 22's `wasm-ld`. Never run two `blood` builds in one checkout at the same time.
- **Text.** Keep a single-line text box no taller than 2.2 times its font size, or set `text_trim: .Cap`. Taller boxes switch to multi-line layout, which aligns differently on each host.
- **Painting.** Paint text and shapes into a box before you add children to it. Blood drops whatever is painted after a child, and no test sees it, so look at the picture.
- **Light.** Metal blends translucent boxes in linear light and the browser blends them in sRGB, so every glass tint belongs in the shader. The shader's output is already encoded for the screen. Its source is close to the 64 KiB limit.
- **MP3.** Never subtract a fixed encoder delay. Trust Xing or Info data when it is there.
- **WebCodecs.** Never flush a decoder before the end of a file. Give an MP3 seek ten packets of preroll. `decodeAudioData` holds the whole file in memory, so it is a fallback for short files only.
- **Video on the Mac.** A muted `AVPlayer` supplies the picture and the audio engine owns the clock. The frames arrive unrotated, so the host turns them.
- **Video on the web.** The `<video>` element sits under the interface and owns the clock. Anything opaque the panel paints there hides it.

## Known limits

- The Mac visualizer pauses while a window edge or a menu is held.
- Column widths and the sort of each list are not saved.
- With a large library, rating or finishing a track can still pause the interface when a smart playlist is open or supplies the queue, or when the table is sorted by rating, play count or last play.
- Files opened from Finder by a second copy of the Mac app are not passed to the first.
- A home folder on a disk without file locks cannot hold the Mac library. Plasma says so and closes.
- On the Mac, stopping a scan or quitting during one leaves out loose files it had not reached. Add them again.
- On the Mac, a song first found through a link can be listed twice if its size changes before its own folder or file is added.
- On the Mac, a loose song opened from Finder while its first import is still running may not start playing. It is still listed once.
- Artwork comes from tags. A `cover.jpg` beside the music is not read.
- An equalizer change is heard up to 170 ms late.
- On the web, a file that needs `decodeAudioData` can be at most 64 MiB or 10 minutes.
- On the web, files added on their own must be added again after a reload. Adding only some of them marks the rest as missing until they return.
- On the web, if the browser cannot read the stored folder handles, every folder asks to be opened again. The library itself still opens.
- On the web, if the browser cannot read a saved copy at all, the message says a copy was kept, but that copy is empty.
- On the web, a change made in the few milliseconds while an earlier save finishes can be lost if the page closes at that moment.
- Show Details and Clear Cached Artwork from the experience spec are not built.

## Platform exceptions

- Safari and Firefox cannot keep access to a music folder between visits. The library, ratings and playlists stay. The user opens the folder again.
- A web page cannot resize its browser window, so Compact renders inside the page.
- Reveal in Finder is native only.
- Formats vary by browser. ALAC is the main gap in sound. H.264 with AAC in MP4 or MOV is the video both hosts play. The Mac cannot open MKV, WebM or AVI.
- Without the two cross-origin isolation headers, a page has no equalizer, gapless joins or visualizer input.

## Working rules

- Read `AGENTS.md`, then `blood guide` and the topics your task needs. Blood is newer than your training data, so check signatures with `blood map --sig` and `blood show` before you write a call.
- No code comments unless they link to an external upstream URL.
- Never play sound through the speakers, open a visible window or touch the user's browsers. Use offline rendering, headless surfaces and a headless Chromium you start and stop yourself.
- Report what you ran and its real output. Mark anything you did not run as unverified.
