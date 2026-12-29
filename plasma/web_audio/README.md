# Plasma audio in a browser

`js/audio.js` plays files through `plasma/sound` in a browser. `plasma/web/site/playback.js` is its only caller.

```js
import { openAudio, unavailable } from './audio/audio.js'

const reason = unavailable()  // null, 'isolation', 'worklet' or 'wasm'
const audio = openAudio({ emit, video })
audio.load({ track, file, at, play })
audio.cue({ track, file, fade })
```

`openAudio` returns at once and queues commands until its Worker is ready. The other commands are `play`, `pause`, `halt`, `seek(ms)`, `volume(0..1)`, `equalize({ on, preamp, bands, limiter })` and `copyHeard(out)`. `cue(null)` clears the cue. `limiting` is true while the sound being heard was held down by the limiter within the last tenth of a second. `emit` receives `Loaded`, `Position`, `Advanced`, `Ended`, `RepeatFailed` and `Failed` as `plasma/web/events.blood` declares them. `docs/architecture.md` says when each is sent.

The page owns the `<video>` element and its clock. `playVideo` and `pauseVideo` send its sound through the same equalizer, limiter and volume.

## Parts

- `worker.js` runs one `sound.Mixer` and up to two open files for the life of the page. A seek or a new track resets the mixer and cuts the ring. Decoder output from before the cut is dropped. At most two files open at once, and a file that is superseded while it waits never starts. A cue fails before it joins if its file has no sound, and a join that has not been heard is withdrawn when the cue changes. While sound is running the join must be at least 256 frames away. While it is paused any distance will do. A file whose sound cannot be decoded fails even when a cue is waiting.
- `ring.js` is the shared ring: 16,384 frames, at most 8,192 unread, with wrapping 32-bit counters. Beside the samples it keeps which 128 frames the limiter touched, so `limiting` follows what is heard. The worklet says whether it is still before it looks at how much is written, so a withdrawal knows no block is being read.
- `worklet.js` drains the ring and applies volume, pause and the fade at a cut. It never decodes.
- `sources.js` opens files. WAV, AIFF and 16 or 24-bit mono and stereo FLAC decode in Blood. MP3 and AAC go through `media.Demux` and `AudioDecoder`. Anything else the browser can decode is decoded whole, up to 64 MiB and 10 minutes.
- `speaker.js` owns an `AudioContext`. Each gesture starts both the music context and the video context, so a song can run into a video. It starts them only after a gesture, resumes them after an interruption and replaces the music context when its clock stops. The video context cannot be replaced, because a media element binds to one context for life, so it is suspended and resumed instead.

The resampler is the polyphase Blackman-windowed sinc in `pkg/audio`. From 44.1 kHz it is flat within 0.001 dB to 20 kHz, with error at -120 dB at 10 kHz and -78 dB at 20 kHz. One resampler runs across a gapless join between files at the same rate.

## Verification

`bun plasma/web_audio/build.ts OUT_DIR` builds the module and copies the scripts. `plasma/web/build.ts` runs it.

`bun plasma/web_audio/proof/run.ts [--built=DIR] [--shard=N/5] [--tries=N] [NAME...]` plays invented files through `playback.js` in a muted headless Chromium and records what the worklet sent to the output. On a Mac it needs `ffmpeg`, `flac`, `lame` and `afconvert`. On Linux it needs only an `ffmpeg` with LAME, VP8 and Opus, and uses the AAC and 8-bit FLAC files kept beside it, because FFmpeg cannot make equivalent ones. Set `CHROMIUM_HEADLESS_SHELL` if the Playwright 1208 binary is unavailable. Names select scenarios by prefix. `--tries` repeats a scenario that failed while the sound dropped out, up to N runs in all, and prints every failure. Any other failure is final. `--shard` runs one of the five groups of scenarios. The GitHub checks run each group on its own Linux machine and allow 2 tries.

Run `bun plasma/web_audio/proof/run.ts` for the full suite in one browser. This builds the audio module once, generates one set of fixtures and exits with a failure if any check fails. Allow about five minutes. Keep other Blood commands out of the same checkout while the module builds.

If you just ran `bun plasma/web/build.ts` from the workspace root, reuse its audio output for the same sources.

```sh
bun plasma/web_audio/proof/run.ts --built=plasma/web/dist/audio
```

Append a prefix such as `"seek wav"` for a focused run. Rebuild before reusing the output if the audio module, its dependencies or the scripts in `plasma/web_audio/js` have changed.

Safari and Firefox still need a person. Check that the first click starts both music and video, that MP3, AAC and Apple Lossless files play, that sound returns after a phone call or an unplugged output, and that an hour in a background tab has no gaps. Listen to a gapless album, a crossfade and a fast scrub on real speakers.
