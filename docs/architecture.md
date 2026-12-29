# Plasma architecture

How the code is divided, what each part owns, and the contracts between them. `docs/plasma.md` holds the product decisions and spike results. `docs/experience.md` holds the behavior.

## Packages

| Package | Owns | May use |
|---|---|---|
| `plasma/player` | Library, queue, playlists, smart rules, search, sort, settings, saved data. One reducer, `player.on`. | Nothing. No capabilities. |
| `plasma/sound` | `Mixer`: two decks, gapless and crossfade, EQ, limiter. `Scope`: spectrum, history and waveform for the light. | `audio` |
| `plasma/media` | Reads tags, duration and artwork position from file bytes. Splits compressed audio into packets for WebCodecs. | `player` |
| `plasma/light` | The one WGSL shader: backdrop, glass, dials, icons, seek beam and seven visualizers. Packs its uniforms. | `sound`, `shader` |
| `plasma/panel` | Everything the user sees and touches. View state, layout, `draw`, `on`, and `scene`, which places the light. | `player`, `sound`, `light`, `ui` |
| `plasma/web_audio` | Browser audio engine: WAV, AIFF and FLAC decoding, the Worker around `Mixer`, the ring, the worklet. Reports what the listener has heard. | `sound`, `media`, `audio`, `flac` |
| `plasma/mac_audio` | Mac audio engine: decoding, the producer thread around `Mixer`, the ring, the output device. Reports what the listener has heard. | `player`, `sound` |
| `plasma/mac` | macOS host: window, Metal, files, saved data, menus, media keys, video. | all of the above |
| `plasma/web` | Browser host: page, WebGPU, files, saved data, media session, video. | all of the above |

The first five packages are pure Blood and run the same on both hosts. A host owns only what a platform must.

## The loop

`panel.App` holds the whole state. Everything that happens is a message.

1. Input makes a `panel.Msg`. Anything about music is wrapped as `panel.Msg.Player(player.Msg)`.
2. `panel.on` updates the state and appends `player.Cmd` values.
3. The host runs each command, then reports what happened as `player.Msg.Host(player.Event)`.
4. `panel.draw` and `panel.scene` read the state. They never change it.

`player.on` is deterministic. Time comes from `Event.Clock` and shuffles from `Queue.seed`. It never reads a clock, a file or a random source.

## Playing

The host runs one producer: a Blood thread on macOS, a Worker on the web. Both wrap the same `sound.Mixer`.

- `Cmd.Load` starts a track now. The producer resets the mixer, opens the file at `at_ms` and reports `Loaded`. A 30 ms ramp hides the cut.
- `Cmd.Cue` names what follows, or nothing. It never names a video, and nothing is cued while one plays. A video always arrives as a `Load`, because only a load opens the picture. The producer opens it early and feeds `Slot.Next`. `Cue` may change at any time before the join. The reducer sends a new one whenever the answer changes.
- `Mixer.feed` takes 48 kHz interleaved stereo and returns the frames it accepted. `Mixer.finish` marks the end of a file. `Mixer.join(fade_frames)` sets the overlap, zero for gapless. The fade starts when a finished deck has `fade_frames` left, so a wrong duration in a header cannot break it.
- `Mixer.render` fills a block and says where the next track took over. With a fade, that is where the overlap starts. The host turns that produced frame into `Advanced` when the listener reaches it, never when it is produced.
- `Ended` means the last frame was heard and nothing was cued.
- `Advanced` names the incoming track.
- `Failed` for a cued track arrives as soon as the host knows, while the current track plays on. The reducer cues another, so playback stays gapless. When the bad cue is the current track itself, the host sends `RepeatFailed` after the current track finishes naturally. A decoder failure on the current pass remains `Failed` and never earns completion credit.
- `heard_ms` counts played time since the track loaded. Seeking does not add to it.
- Every event about a track names the track. The reducer ignores an event for a track that is no longer current.
- Volume and mute are applied after the ring, at the output, with a short ramp. They must not wait behind buffered audio.

The ring holds 16,384 frames and the producer keeps at most 8,192 unread. The played half stays intact, so the interface can copy the last 2,048 heard frames. `Scope.observe` turns those into everything the visualizers use. The picture follows what is heard, after EQ, on both hosts.

`Scope` layout: `bands` is 32 rows of 16. Row 0 is now. Rows 1 to 31 sit on a fixed 15 Hz grid, and `step` is how far now is past row 1, from 0 to 1. Bands run from 20 Hz to 20 kHz on a log scale. `level`, `bass`, `mid` and `high` are smoothed. When paused, `clock` stops, levels settle to zero, and `still` becomes true so the host can stop drawing.

## Light and interface

The shader draws the backdrop, glass, dials, control icons, the seek beam and visualizers. `pkg/ui` draws text, lists, hairlines and thin sliders over it, and owns all input. `panel` gives both the same rectangles through `panel.layout`, so they cannot drift.

Glass tint belongs in the shader. Metal blends in linear light and the browser in sRGB, so a translucent box in the interface looks different on each.

## Files

- `player.Root` is a folder the user opened. `Root.key` is the host's own handle: a bookmark on macOS, an IndexedDB key on the web.
- `Place` is a root and a relative path. It identifies a file. A second scan of the same place updates the file facts and keeps ratings, counts and edits.
- User files are opened for reading only.
- `player.save` and `player.load` turn the whole model into one text and back. macOS writes it to a temporary file and renames it. The web adds it to IndexedDB as a new numbered copy, in pieces small enough to survive a closing page.
- `player.load` rejects damaged text. The host then keeps the damaged copy under another name, starts empty and says so. It never overwrites the only copy.
- A cover is a `media.Cover`. Read its span from the file, then pass the bytes through `Cover.image`, which undoes the byte stuffing some ID3 tags use.
- One copy of the Mac app holds the library folder at a time, through a file lock. A change counts as unsaved until its write succeeds.
- `Save` can arrive many times a second during a scan. The host writes at most once a second, and once more when it quits.

## Code rules

- No comments, except a link to an external source.
- Types say what is possible. A new state is a new variant, never a second boolean.
- Tests live beside the code in `*_tests.blood` and assert what a caller can see.
- Example tracks in tests and pictures are invented. Never use names from anyone's real library.
- Run `blood check`, `blood lint` and `blood test` before you hand work back.

## Between `panel` and the hosts

- `panel.LIGHT`, `panel.ART` and `panel.VIDEO` are texture slots 1, 2 and 3, used as `ui.ExternalSlot { raw }`. On macOS `draw` puts `LIGHT` first, across the whole window. On the web the light is its own canvas under the page, so `draw` leaves it out.
- On the web the video element also sits under the page. `draw` must leave that area clear, and the host hides the light while `panel.screening(a)` is true.
- A host opens saved data with `panel.install(mut app, model)`, never by assigning `App.player`. The rows and counts on screen are worked out from the model there.
- The host sets `App.art` and `App.picture` to the pixel size of the bound cover and video frame, or `.None`.
- The host sets `App.now`, an `f64` count of seconds since launch, before every `on`, `draw` and `scene`. Easing is worked out from `now` and a stored start time.
- `panel.moving(a)` is true while the light must be redrawn for something other than sound. The host stops drawing the light when it is false and `Scope.still` is true.
- The panel asks for full screen with `cmds.fullscreen()` and never assumes it happened. The host reports every change, however it came about, as `Msg.Filled(on)`. In the browser these are the `FullScreen` command and the `Filled` event.
- The host feeds `Scope` sound only while `panel.stirring(a)` is true. With reduced motion it is false, so the light rests and the playhead steps once a second. A video keeps playing.
- Native menu items for things `panel` owns arrive as their Mac key chord. Player actions arrive as `Msg.Player`.
- A right click arrives as `Msg.Menu { x, y }` in window points. Before a pointer press the web host sets `App.mods`, with `cmd` for Command on a Mac and Control elsewhere.
- While `panel.listening(a)` is true, the host calls `panel.hear` each frame with the `Scope` and whether the limiter has held a peak in the last tenth of a second, then draws the interface again.
- On the web `plasma_hear` takes in the sound and says what moves, and `plasma_light` packs the light for WebGPU. A browser without WebGPU still runs the first.
- Every list and pane in `panel` has a name. The web host reads it out with the visible rows, so a list without a name is silent to a screen reader.
- The host registers Departure Mono as `ui.FACE_USER`. The font and its license are in `plasma/panel/fonts`.

## Inside `player`

`api.blood` routes a message to one of two halves.

- `play.blood` and its neighbors own transport, queue, shuffle, repeat, counts, EQ, presets, settings and every `Load` and `Cue`.
- `library.blood` and its neighbors own tracks, folders, scans, playlists, smart rules, search and sort.

After a change that could affect what plays next, the library half calls `queue_changed`. It compares the queue with the library and playlists, applies section 1.6 of the experience spec, and cues again. Counting a play or skip refreshes the queue the same way, so smart playlists that depend on counts stay right.

The panel compares the play and skip tallies across each call to `player.on`. On a rating, play, skip or track change it counts affected smart lists from scratch, including any live list with a date or playlist rule. Item counts can stop at the limit, but a time budget depends on which tracks come first. A pending scan or mixed change triggers the full refresh.

A smart playlist limited at random keeps its own seed, so its choice holds still until the matching tracks change.
