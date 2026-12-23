# Plasma audio in a browser

`js/audio.js` plays files through `plasma/sound` in a browser. `plasma/web/site/playback.js` is its only caller.

```js
import { openAudio, unavailable } from './audio/audio.js'

const reason = unavailable()  // null, 'isolation', 'worklet' or 'wasm'
const audio = openAudio({ emit, video })
audio.load({ track, file, at, play })
audio.cue({ track, file, fade })
```

`openAudio` returns at once and queues commands until its Worker is ready. The other commands are `play`, `pause`, `halt`, `seek(ms)`, `volume(0..1)`, `equalize({ on, preamp, bands, limiter })` and `copyHeard(out)`. `cue(null)` clears the cue. `emit` receives `Loaded`, `Position`, `Advanced`, `Ended` and `Failed` as `plasma/web/events.blood` declares them. `docs/architecture.md` says when each is sent.

The page owns the `<video>` element and its clock. `playVideo` and `pauseVideo` send its sound through the same equalizer, limiter and volume.

## Parts

- `worker.js` runs one `sound.Mixer` and up to two open files for the life of the page. A seek or a new track resets the mixer and cuts the ring. Decoder output from before the cut is dropped.
- `ring.js` is the shared ring: 16,384 frames, at most 8,192 unread, with wrapping 32-bit counters.
- `worklet.js` drains the ring and applies volume, pause and the fade at a cut. It never decodes.
- `sources.js` opens files. WAV, AIFF and 16 or 24-bit mono and stereo FLAC decode in Blood. MP3 and AAC go through `media.Demux` and `AudioDecoder`. Anything else the browser can decode is decoded whole, up to 64 MiB and 10 minutes.
- `speaker.js` owns an `AudioContext`. It starts one only after a gesture, resumes it after an interruption and replaces it when its clock stops. The video context cannot be replaced, because a media element binds to one context for life, so it is suspended and resumed instead.

The resampler is the polyphase Blackman-windowed sinc in `pkg/audio`. From 44.1 kHz it is flat within 0.001 dB to 20 kHz, with error at -120 dB at 10 kHz and -78 dB at 20 kHz. One resampler runs across a gapless join between files at the same rate.

## Verification

`bun plasma/web_audio/build.ts OUT_DIR` builds the module and copies the scripts. `plasma/web/build.ts` runs it.

`bun plasma/web_audio/proof/run.ts [NAME...]` plays invented files through `playback.js` in a muted headless Chromium and records what the worklet sent to the output. It needs `ffmpeg`, `flac`, `lame` and `afconvert`. Names select scenarios by prefix. The whole set takes about five minutes, so run groups side by side, with no other `blood` build going:

```sh
bun plasma/web_audio/proof/run.ts gapless render late cue &
bun plasma/web_audio/proof/run.ts mp3 aac storm seek busy &
wait
```

Safari and Firefox still need a person. Check that the first click starts both music and video, that MP3, AAC and Apple Lossless files play, that sound returns after a phone call or an unplugged output, and that an hour in a background tab has no gaps. Listen to a gapless album, a crossfade and a fast scrub on real speakers.
