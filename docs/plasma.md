# Plasma

Plasma is a media player written in Blood. It runs as a native macOS app and in the browser from one codebase. It takes the best of iTunes 4, Winamp 2 and Windows Media Player 9 and gives them one original design.

## Settled

- One product with three modes. **Library** comes from iTunes: source list, column browser, search, smart playlists, ratings, play counts and an LCD-style display. **Compact** comes from Winamp: small stacked player, 10-band EQ and playlist panels, spectrum, keyboard-first. **Stage** comes from Windows Media Player: full-window visualizers, album art and local video.
- The look is a tasteful hybrid of modern design and early-2000s material that leans early-2000s overall. It is original. Do not copy trade dress, logos or skins from the three references. Kevelle informs control behavior only.
- Native and web are both first-class. A feature is done when it works on both, or when this file records why it cannot.
- Playback covers gapless, crossfade, shuffle, repeat, queue and media keys.
- User media files are read-only. Never write, move, rename or retag them. Ratings, playlists and edits belong to Plasma's own storage.
- Out of the first version: Winamp `.wsz` skins (next after it), CD ripping, a store, device sync, streaming, Windows and Linux.

## Architecture

Portable Blood owns the domain model, library, queue, DSP, analysis, visualizers and UI. Hosts are thin and own only what a platform must: decoding compressed audio, the output device, file access, storage, video frames and media keys.

- **Audio.** The engine works on 48 kHz stereo `f32`. EQ, crossfade, gain and analysis are the same Blood functions on both hosts.
- **Visualizers and album art.** Blood produces RGBA pixel buffers. The native host uploads them to an external texture slot. The web host paints them into a canvas placed by `View.surface`.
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

## Working rules

- Read `AGENTS.md`, then `blood guide` and the topics your task needs. Blood is newer than your training data, so check signatures with `blood map --sig` and `blood show` before you write a call.
- No code comments unless they link to an external upstream URL.
- Never play sound through the speakers, open a visible window or touch the user's browsers. Use offline rendering, headless surfaces and a headless Chromium you start and stop yourself.
- Report what you ran and its real output. Mark anything you did not run as unverified.
