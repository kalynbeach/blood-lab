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

`design/light/` is the working direction, pending Kalyn's lock. Its `brief.md` holds the idea and Kalyn's words, `states.md` holds the states, and `index.html` is the live prototype. It grew from `design/chrome/`, which stays as the record of the step before it.

- Layouts: Library from Anodized and Vessel, Compact from Rack, Stage from Vessel.
- Thin glass and a little sharp chrome, with plasma light inside the glass. The playhead is the light source, and glass edges near it split its light into color.
- Every mode has a real play button with a visible symbol. The Orb is one visualizer among several, never a control.
- One shader draws the backdrop, glass, play button, seek beam and visualizers. The interface toolkit draws text, lists, symbols and thin sliders over it.
- Light and dark are two themes. Color is separate. Chrome blue is the default. Astral, Phosphor, Flame, Magenta and Gold use the hues of the signal colors in Kevelle, at `/Users/kalynbeach/dev/kb/kkb/apps/registry/registry/kevelle`.
- Departure Mono at 11 and 22 px for display text and labels.
- Interaction reference: https://github.com/rauchg/winamp-ui-sdk. Artwork, name and logo are original. Copy no skin bitmaps.

## Architecture

Portable Blood owns the domain model, library, queue, DSP, analysis, visualizers and UI. Hosts are thin and own only what a platform must: decoding compressed audio, the output device, file access, storage, video frames and media keys.

- **Audio.** The engine works on 48 kHz stereo `f32`. EQ, crossfade, gain and analysis are the same Blood functions on both hosts.
- **Light, glass and visualizers.** One WGSL shader through `pkg/shader`, on Metal and WebGPU, behind the interface. See the GPU light spike.
- **Sound for the visualizers.** A shader's `Params` holds up to 4,096 bytes, about 1,000 numbers a frame. Use it for the spectrum, the waveform and about two seconds of history, so visualizers follow the real sound. `design/light/sound.glsl` holds the layout: 32 rows of 16 bands, where row 0 is now and the rest sit on a fixed 15 Hz grid, so history scrolls without shimmer. Bands run 20 Hz to 20 kHz on a log scale.
- **Paused is still.** The visualizer clock stops with the sound, so the app can stop drawing.
- **Stage visualizers for the first version.** Veil, Ripple, Phase, Lattice, Trace, Filament and Orb. Smooth `LEVEL` over about 100 ms, because Phase opens with it.
- **Album art.** Blood produces RGBA pixel buffers. The native host uploads them to an external texture slot. The web host paints them into a canvas placed by `View.surface`.
- **UI.** `pkg/ui` on both hosts.

These are hypotheses until the spikes settle them: how audio reaches the device on each host, whether one view renders acceptably on both hosts, and how video frames reach the window.

## Verified facts

- Blood is `0.0.19` on macOS 27.2.1, arm64, with command-line tools and no full Xcode.
- A native Blood program linked an Objective-C file and ran AVAudioEngine offline.
- `BLOOD_WASM_LD=/opt/homebrew/opt/lld@22/bin/wasm-ld blood build PKG --target wasm32-unknown-unknown --emit cdylib -o OUT.wasm` produces a module with zero imports. Node called an exported `[f32]` function through `blood_alloc` with correct results.
- Exports need `ffi: Ffi { symbols: ["plasma_*"] }` in the manifest.
- `blood pkg add NAME --dry-run` prints the exact `caps`, `allow_ffi` and `Grant` lines a package needs.
- `pkg/ui`'s browser renderer draws quads, gradients, shadows, borders and text. It does not draw images, strokes, triangles or icons.
- `pkg/ui/canvas` caps one canvas at 256 strokes and 128 triangles.
- `Window.upload_external` takes CPU pixels. `Window.bind_external` takes a Metal texture, `CVPixelBuffer` or `IOSurface` and needs `ui.MacUnsafeHost`.
- `pkg/flac` decodes FLAC and `pkg/audio` decodes WAV, both in Blood. Blood has no MP3 or AAC decoder.

## Spike results

### Web audio, accepted

Branch `feat/web-audio-engine-spike`, commit `6c453f9`. The lead reran its proof and got the same results.

- Blood runs as wasm in a Worker and fills a `SharedArrayBuffer` ring. A small AudioWorklet only drains it. This needs a cross-origin isolated page.
- WAV is decoded in bounded slices by Blood. Compressed audio is demuxed in chunks and decoded by WebCodecs, which needs Chromium 94, Firefox 130 or Safari 26. `decodeAudioData` is a fallback for short files only, because the 13:46 MP3 peaked near 920 MiB that way and 54 MiB when streamed.
- Never flush the WebCodecs decoder before the end of a file. Seek MP3 with ten packets of preroll.

The product must fix these before it reuses the spike:

- Ring positions are `Int32`. After 12.4 hours without a seek they overflow, which corrupts audio and stops the Worker. Use wrapping cursor arithmetic with a power-of-two capacity.
- `configure` clears filter history. A 0.5 dB slider move made a step 21 times larger than the signal's own. Change coefficients without clearing history, and smooth them.
- EQ and volume changes sit behind up to 683 ms of buffered audio. Shorten the buffer or apply volume in the callback.
- MP3 support covers only untagged 320 kbps CBR at 48 kHz. Tags, VBR, other rates, encoder delay trimming and AAC are missing.
- `spectrum` allocates on every call.

Unproven: Safari, Firefox, background tabs, real speakers.

### Shared UI, accepted

Branch `spike/plasma-cross-platform-ui`, commit `e03d6e3`. The lead reran `blood check` and its four tests, inspected both captures and measured text positions separately.

- One package owns the model, messages, `on`, `draw` and RGBA generators. `native/` and `web/` are thin hosts. The only branch in the view is the media leaf: `ImageId.external` on native, `View.surface` on the web.
- `ui.app.Runner` stays. `Runner.with_window` reaches external texture uploads.
- Draw small icons from integer-width quads. Rasterize complex art into a pixel buffer.
- The published browser host needs small patches to expose wasm exports and mount canvases. Recheck them on every Blood upgrade.
- Finder drops, a Playback menu and media keys attach through a small Objective-C bridge.

Rules for the product:

- Keep a single-line text box no taller than 2.2 times its font size, or set `text_trim: .Cap`. Taller boxes switch to multi-line layout, which top-aligns on native but not on the web. The spike's row numbers, `#`, `1 kHz` and `+3 dB` sat 6 to 7 pixels high because of this. The spike's own comparison missed it. The lead's copy with 24-point boxes moved them into place.
- Render visualizers at no more than 1x window size and scale up. One thread needs these times to generate the spike's simple plasma pattern, before upload:

| Pixels | Native | Wasm in Node |
|---|---:|---:|
| 320 by 200 | 0.7 ms | 1.0 ms |
| 590 by 304 | 1.6 ms | 2.6 ms |
| 1180 by 608 | 6.6 ms | 10.5 ms |
| 2360 by 1216 | 25.3 ms | 42.0 ms |

A 60 Hz frame is 16.7 ms, so Retina size does not fit on one thread. More complex visualizers cost more.

Unproven: Retina capture, Safari and Firefox rendering, real Finder drops, hardware media keys, visible windows.

### Native audio, accepted

Branch `feat/native-audio-spike`, commit `fc34812`. The lead reran the checks and the unpaced measurements and got the same results. The five 30-second real-time trials are the agent's own.

- Blood's producer thread owns decoding, mixing, EQ, spectrum and the queue. C owns an 8,192-frame ring with 64-bit cursors and a callback that only drains it. No Blood runs in the callback.
- `ExtAudioFile` decodes to 48 kHz stereo `f32`. Files with more than two channels need the explicit downmix.
- Use this spike's `dsp.blood` on both hosts. It keeps filter history through gain changes, allocates its spectrum buffers once and gave byte-identical output as wasm.
- Never subtract a fixed MP3 delay. Files with Xing metadata start at the right sample. Files without it can start 576 frames late.

Still to build: real crossfade curves, since `mix` only averages two sources; smoothing for large EQ moves; a limiter; volume that does not wait behind the 171 ms ring; output device changes.

Unproven: real speakers, hardware deadlines, true latency.

### Video, accepted

Branch `spike/video-rendering-audio-sync`, commit `538da72`. The lead reran the frame, seek, playback, audio and format probes on both hosts and got the same results. The binding timings and WebKit format claims are the agent's own.

- Native: a muted `AVPlayer` supplies BGRA `CVPixelBuffer`s that `Window.bind_external` shows. `AVAssetReader` decodes the sound separately into the audio engine, which owns the clock. Seek with zero tolerance.
- Web: a `<video>` element sits under the Blood canvases at the rect `View.surface` reports and owns the clock. Its sound goes through `createMediaElementSource` into the Blood DSP worklet.
- An all-zero surface `clip` means unclipped.
- Use the native audio spike's `dsp.blood` here too. This spike's EQ was only a probe.
- H.264 with AAC in MP4 or MOV is the format both hosts play. Native cannot open MKV, WebM or AVI. The tested Chromium shows no picture for HEVC, ProRes or MPEG-4 Part 2.
- `plasma_video_audio_open` blocks its caller while the file loads. Call it from the producer thread, never the UI thread.

Unproven: drift against a real audio device, sync on real speakers, Safari and Firefox, HDR, rotated and long files.

### GPU light, accepted

Branch `spike/gpu-light`, commit `6b8eb6d`, folder `spikes/gpu-light`. The timings are the spike's own and have not been repeated by a second agent.

- One WGSL file renders behind `pkg/ui` on both hosts. The web renderer needs no patch. The native host binds a Metal texture with `Window.bind_external`.
- At 1180 × 780 at 2x the shader's median GPU time was 1.49 ms on Metal and 1.63 ms on WebGPU.
- Shader pixels match across hosts within 1/255. Translucent interface boxes do not, because Metal blends in linear light and the browser in sRGB. Draw every glass tint in the shader.
- Render to `RGBA8Unorm` with an `_sRGB` view. Give the shader and the interface the same rectangles.
- The web can leave the interface undrawn between changes. The native host must resubmit its retained draw data each frame.
- The CPU fallback took 1,788 ms for one 320 × 200 frame. Without WebGPU, show a cached still.
- Untested: a visible desktop window, Safari and Firefox.

### Platform exceptions

- Safari and Firefox cannot keep access to a music folder between visits. The library, ratings and playlists stay. The user opens the folder again.
- A web page cannot resize its browser window, so Compact renders inside the page.
- Reveal in Finder is native only.
- Compressed formats vary by browser. ALAC and AIFF are the main gaps.

## Working rules

- Read `AGENTS.md`, then `blood guide` and the topics your task needs. Blood is newer than your training data, so check signatures with `blood map --sig` and `blood show` before you write a call.
- No code comments unless they link to an external upstream URL.
- Never play sound through the speakers, open a visible window or touch the user's browsers. Use offline rendering, headless surfaces and a headless Chromium you start and stop yourself.
- Report what you ran and its real output. Mark anything you did not run as unverified.
