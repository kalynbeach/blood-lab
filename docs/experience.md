# Plasma Experience Specification

Behavioral contract for Plasma across native macOS and the web. Visual styling, materials, and layout measurements are specified separately and intentionally omitted here.

Each rule group is marked **Decided** (settled by `docs/plasma.md`) or **Proposed** (chosen while building the first version, and open to change).

---

## Five Approved Choices

1. **One shared Play Queue across all three modes (including Compact's playlist panel).** Compact's playlist panel edits the active Play Queue (`Up Next` + active playback `Context`) rather than maintaining a separate Winamp scratch list. Switching between Library, Compact, and Stage never desyncs what is playing or what plays next.
2. **Manual Next under Repeat One advances instead of looping.** Natural end of track repeats the current track; manual Next advances to the next track (respecting `Up Next` and `Shuffle`) and keeps Repeat One armed on the new track.
3. **ISO 10-band EQ centers + default-on soft peak limiter.** Bands use standard 1-octave ISO centers (`32, 64, 125, 250, 500, 1K, 2K, 4K, 8K, 16K` Hz, ±12 dB) instead of Winamp 2's non-ISO table, with a post-EQ soft limiter (`-0.3 dBFS` ceiling) on by default so boosting bands never hard-clips.
4. **Play / Skip count thresholds and album-aware crossfade.** A play increments once per load at `≥ 80%` active playback time or natural end; a skip increments on manual advance between `2 s` and `20 s` played (before the play threshold). Crossfade defaults to `0 s` (pure gapless) and automatically falls back to gapless between sequential tracks of the same album when Shuffle is off.
5. **Web file persistence without duplicating audio files.** Chromium persists read-only `FileSystemDirectoryHandle`s in IndexedDB and re-prompts for permission on reload; Safari and Firefox keep library metadata, playlists, and ratings in IndexedDB and ask the user to re-open the folder per session rather than copying media into browser storage.

---

## Lineage: What Plasma Keeps and Drops

Grounded in manuals, SDK docs, archived forums, and contemporary reviews of iTunes 4, Winamp 2, and Windows Media Player 9.

| Reference | Kept in Plasma | Dropped (broken for modern users) |
|---|---|---|
| **iTunes 4** | Master Library separate from Playlists; 3-column cascading Column Browser (Genre → Artist → Album); instant live search; rule-based live Smart Playlists; 0–5 star ratings; play counts; 10-band octave EQ (`32 Hz–16 kHz`, ±12 dB) + preamp; 3-state Repeat (Off/All/One); crossfade (`0–12 s`). | Per-row playback checkboxes that silently skipped unchecked tracks; auto-moving/renaming/retagging files on disk; lack of gapless playback; lack of an explicit `Up Next` queue. |
| **Winamp 2** | Compact stacked Player + EQ + Playlist deck; keyboard-first transport (`Z/X/C/V/B`, `S`, `R`, `J`); `Stop after current`; direct queue reordering and duplicate/dead-entry cleanup; live spectrum; post-EQ limiter (Winamp 5 default). | Double-clicking a track wiping the entire active playlist; no Repeat One (Winamp 2 only repeated the whole list); focus-trapped sub-window hotkeys; non-ISO EQ bands mislabeled on skins (`60/170/310` vs. actual `70/180/320 Hz`). |
| **WMP 9** | Dedicated Stage ("Now Playing") surface filling the window with visualizers, album art, or local video; auto-hiding full-screen controls; 10-band EQ instant reset. | Auto Ratings silently assigning stars from play counts; rewriting tags and dropping hidden cover-art files in user folders; Auto Playlists refreshing only on reopen; Enter-to-search; shortcuts colliding with OS/browser keys (`Ctrl+P` Play, `Ctrl+F` Next). |

---

## 1. Playback Model

**Status:** Gapless, crossfade, shuffle, repeat, queue, media keys, and read-only media files are **Decided**. The queue structure, transition algebra, and edge-case rules below are **Proposed**.

### 1.1 Entities

- **Library:** The master catalog of all imported audio and video tracks in Plasma's own storage. Media files on disk are strictly read-only. Library has no fixed playback order; its displayed order is defined by the active Column Browser filter, Search query, and Sort.
- **Manual Playlist:** An ordered list of track entries (`entry_id`, `track_id`). The same `track_id` may appear more than once with distinct `entry_id`s.
- **Smart Playlist:** A saved query (rules + optional limit + sort) evaluated live against the Library into an ordered list of tracks. Cannot be manually reordered.
- **Play Queue (Active Playback State):** One global engine state shared by all three modes:
  - `transport_state`: `stopped | playing | paused`
  - `current`: active `QueueItem` or `null`, plus `position_ms`
  - `history`: LIFO stack of played `QueueItem`s in the current session (max 500)
  - `up_next`: explicit user-queued FIFO list of `QueueItem`s; always drains before `context`
  - `context`: snapshot of the source list where playback started:
    - `source_id`: Library view, Manual Playlist ID, Smart Playlist ID, or ad-hoc drop
    - `base_order`: ordered list of `QueueItem`s captured at playback start
    - `play_order`: equals `base_order` when `shuffle = off`, or a Fisher-Yates permutation of `base_order` with `current` pinned at index `0` when `shuffle = on`
    - `context_cursor`: index in `play_order` of the last context item played (`-1` if none yet)
  - `shuffle`: `off | on`
  - `repeat`: `off | all | one`
  - `stop_after_current`: `bool` (one-shot; clears after stopping or on manual track change)

### 1.2 Playback Actions

| Action | Rule |
|---|---|
| **Double-click / Enter on a row in Library or Playlist** | Push old `current` (if any) to `history`. Load clicked track at `position_ms = 0`, `transport_state = playing`. Replace `context.base_order` with the visible, filtered, sorted rows of that view. If `shuffle = on`, build `play_order` with clicked track at index `0` and remaining tracks shuffled in `1..n-1`, `context_cursor = 0`. If `shuffle = off`, `play_order = base_order`, `context_cursor = clicked_index`. **Preserves `up_next`.** Clears `stop_after_current`. |
| **Double-click / Enter on an item in `up_next` (Queue / Compact panel)** | Push old `current` to `history`. Remove that item from `up_next` (leaving all other `up_next` items in order), load it as `current` at `0:00`, `transport_state = playing`. Leave `context_cursor` unchanged. Clears `stop_after_current`. |
| **Double-click / Enter on an item in `context` (Queue / Compact panel)** | Push old `current` to `history`. Load `play_order[j]` at `0:00`, `transport_state = playing`, set `context_cursor = j`. Preserves `up_next`. Clears `stop_after_current`. |
| **Play / Pause (`Space`, `C`, Play button, Media Play/Pause)** | `playing` → `paused` (keep `position_ms`). `paused` → `playing` (resume at `position_ms`). `stopped` + `current != null` → `playing` from `0:00`. `stopped` + `current == null`: play first selected track in active view (same as double-click); else if active view non-empty, start track `0` (or random track if `shuffle = on`); else if `up_next` non-empty, pop `up_next[0]` and play; else no-op. |
| **Play / Restart (`X`)** | If `current != null`, seek to `0:00` and set `transport_state = playing`. If `current == null`, same as Play from `stopped`. |
| **Stop (`V`, `Cmd+.`)** | Stop audio immediately, `transport_state = stopped`, `position_ms = 0`, clear `stop_after_current`. Keep `current`, `up_next`, and `context` loaded. |
| **Stop After Current (`Shift+V`)** | Toggles `stop_after_current`. When `true`, natural end of `current` stops at `0:00` and clears the flag (overrides `repeat = one`, `repeat = all`, and `up_next`). Any manual track change clears the flag. |
| **Play Next** | Insert selected track(s) (in current view order) at index `0` of `up_next`. Does not interrupt `current` and does not auto-start playback if stopped. |
| **Add to Queue (Enqueue)** | Append selected track(s) (in current view order) to the end of `up_next`. Does not interrupt `current` and does not auto-start playback if stopped. |
| **Clear Queue** | Empties `up_next`. Does not stop `current` or clear `context`. |

### 1.3 Next, Previous, Natural End, Shuffle, and Repeat

**Shuffle toggle mid-playback (never interrupts `current`):**
- `off → on`: Build new `play_order` with `current` at index `0` (if `current` belongs to `base_order`) and the remaining items of `base_order` Fisher-Yates shuffled at `1..n-1`; set `context_cursor = 0`. If `current` came from `up_next` and is not in `base_order`, shuffle all of `base_order` and set `context_cursor = -1`. **`up_next` is never shuffled.**
- `on → off`: Set `play_order = base_order`. Set `context_cursor` to the index of `current` in `base_order` (or `-1` if `current` is not in `base_order`).

**Previous (`Z`, `Shift+Left`, Prev button, Media Previous):**
1. If `current == null`: no-op.
2. If `position_ms >= 3000`: seek `current` to `0:00`, preserve `playing`/`paused` state. Do not alter `history`, `context_cursor`, play count, or skip count.
3. If `position_ms < 3000` (or `stopped`):
   - Clear `stop_after_current`.
   - If `history` is non-empty: pop `prev = history.pop()`.
     - If `context_cursor > 0` and `prev` matches `play_order[context_cursor - 1]`, decrement `context_cursor`.
     - Otherwise, insert old `current` at `up_next[0]` so pressing Next returns to it.
     - Load `prev` at `0:00` (preserve `playing`/`paused`; if `stopped`, stay `stopped`).
   - Else (`history` is empty):
     - If `repeat == all` and `play_order` is non-empty: set `context_cursor = len(play_order) - 1`, load `play_order[context_cursor]` at `0:00`.
     - Else (`repeat == off` or `repeat == one`): seek `current` to `0:00`.
   - `repeat` state is never altered by Previous (Repeat One stays armed on the newly loaded track).

**Forward Transition Truth Table (Natural End vs. Manual Next):**

| Trigger | `stop_after_current` | `repeat` | `up_next` | At end of `play_order`? | Result |
|---|---|---|---|---|---|
| Natural end | `true` | any | any | any | Stop (`position_ms = 0`, `transport_state = stopped`), clear `stop_after_current`. |
| Natural end | `false` | `one` | any | any | Loop `current` from `0:00` gaplessly (no crossfade). Do not consume `up_next` or push to `history`. |
| Manual Next | any | `one` | non-empty | any | Clear `stop_after_current`. Push `current` to `history`. Pop `up_next[0]` and play. **Keep `repeat = one`.** |
| Manual Next | any | `one` | empty | no | Clear `stop_after_current`. Push `current` to `history`. `context_cursor += 1`, play `play_order[context_cursor]`. **Keep `repeat = one`.** |
| Manual Next | any | `one` | empty | yes | Clear `stop_after_current`. Push `current` to `history`. Wrap to index `0` (if `shuffle = on`, reshuffle `base_order` avoiding `play_order[0].track_id == current.track_id` when `len > 1`), `context_cursor = 0`, play. **Keep `repeat = one`.** |
| Natural end or Manual Next | `false` (or cleared on Manual) | `off` | non-empty | any | Push `current` to `history`. Pop `up_next[0]` and play (`context_cursor` unchanged). |
| Natural end or Manual Next | `false` (or cleared on Manual) | `off` | empty | no | Push `current` to `history`. `context_cursor += 1`, play `play_order[context_cursor]`. |
| Natural end or Manual Next | `false` (or cleared on Manual) | `off` | empty | yes | Stop (`transport_state = stopped`, `position_ms = 0`, `current = null`, `context_cursor = -1`). |
| Natural end or Manual Next | `false` (or cleared on Manual) | `all` | non-empty | any | Push `current` to `history`. Pop `up_next[0]` and play (`context_cursor` unchanged). |
| Natural end or Manual Next | `false` (or cleared on Manual) | `all` | empty | no | Push `current` to `history`. `context_cursor += 1`, play `play_order[context_cursor]`. |
| Natural end or Manual Next | `false` (or cleared on Manual) | `all` | empty | yes | Push `current` to `history`. If `shuffle = on`, reshuffle `base_order` (avoiding immediate repeat of `current` when `len(base_order) > 1`). Set `context_cursor = 0`, play `play_order[0]`. |

*Single-track list edge case:* When `len(base_order) == 1` and `up_next` is empty: under `repeat = all` or `repeat = one`, both Natural End and Manual Next restart that track from `0:00`. Under `repeat = off`, both stop.

### 1.4 Gapless and Crossfade

- **Gapless:** Always active. The audio engine pre-opens and pre-buffers the next track in `up_next` / `play_order` before `current` ends and trims codec encoder delay/padding when container metadata provides it.
- **Crossfade:** Setting from `0 s` (off, default) to `12 s` in `1 s` steps. Uses equal-power (`cos` fade-out, `sin` fade-in) curves in 48 kHz `f32`.
- **Automatic crossfade bypass (falls back to gapless):**
  - `crossfade_sec == 0`.
  - Repeat One looping the same track.
  - Consecutive tracks from `context` (not `up_next`) with `shuffle = off` that share the same non-empty `Album` (and `Album Artist`, or `Artist` when `Album Artist` is empty) in ascending track order.
  - Either track is a video file.
  - Either track is `< 4 s` long (if `>= 4 s` and `< 3 × crossfade_sec`, clamp overlap to `min(dur_a, dur_b) / 3`).
- Manual Next, Previous, Seek, and Stop use a 30 ms click-free ramp, never the full crossfade duration.

### 1.5 Missing or Undecodable Files During Playback

- **Manual selection** (double-click / Enter on an unplayable track): Mark the track with an unavailable badge (`missing` or `decode_error`), show a non-blocking error banner, and do **not** start or auto-skip. If another track was playing, pause it at its current position.
- **Auto-advance or Next/Previous** hitting an unplayable track: Mark the track unavailable, increment `consecutive_failures`, and immediately advance (or step back on Previous) to the next playable item.
- **Loop guard:** If `consecutive_failures` reaches `10` or every remaining item in the queue fails (whichever comes first), stop playback (`transport_state = stopped`), reset `consecutive_failures = 0`, and show one error banner.
- Any successful track decode resets `consecutive_failures = 0` and clears a previously set unavailable badge on that track.

### 1.6 Library and Playlist Changes During Playback

| Change during playback | Rule |
|---|---|
| Edit metadata or rating of `current` | Update LCD / Stage / table immediately. Never interrupt audio. |
| Change Library sort, Search query, or Column Browser filter | Affects the visible Library view only. **Does not alter the running `context`** until the user starts playback from the new view. |
| Remove `current` from Library or active Manual Playlist | `current` finishes playing uninterrupted. Remove it from `base_order` and `play_order` (and from `up_next` if removed from Library). When `current` ends, advance to the next remaining item. |
| Remove an upcoming track from active Manual Playlist | Remove matching `entry_id` from `base_order` and `play_order`. Keep it in `up_next` unless it was removed from the entire Library. |
| Reorder or append tracks in active Manual Playlist | Update `base_order` live. If `shuffle = off`, update upcoming `play_order` while keeping `current` anchored. If `shuffle = on`, insert newly appended tracks at random positions after `context_cursor`. |
| Smart Playlist live update drops `current` | `current` finishes uninterrupted; drop it from `base_order` / `play_order` for subsequent advances. |

---

## 2. The Three Modes

**Status:** The three modes and their core features are **Decided**. Carrying state, mode-local persistence, and video auto-stage are **Proposed**.

| Mode | Purpose | Primary controls |
|---|---|---|
| **Library** | Browse, search, filter, sort, rate, edit Plasma metadata, and build manual or smart playlists. | Source list, Column Browser, Search, Track Table, LCD display, Transport, Seek, Volume, Queue drawer, EQ drawer. |
| **Compact** | Low-footprint desk player and sound-shaping deck; keyboard-first. | Stacked Player + Spectrum + Transport + Seek + Volume, collapsible 10-band EQ (with Preamp), collapsible Playlist/Queue panel. |
| **Stage** | Lean-back full-window listening and local video playback. | Full-window Visualizer, Album Art (or untitled fallback), or Local Video; Transport, Seek, Volume, and Track details; auto-hiding HUD in full screen. |

### 2.1 Mode-Switch Guarantees

- **Zero audio interruption (Decided):** Switching modes swaps the active UI view over the same Blood engine state. Audio buffers, playback position, crossfade/gapless pre-buffering, EQ DSP state, and `transport_state` are never reset or glitched.
- **Always carried over across all modes:** `current`, `position_ms`, `transport_state`, volume, mute, `up_next`, `context`, `play_order`, `context_cursor`, `history`, `shuffle`, `repeat`, `stop_after_current`, crossfade setting, EQ state (on/off, preamp, 10 bands, preset, limiter), and all library/playlist/rating data.
- **Video auto-stage (Proposed):** Starting playback of a local video track from Library or Compact automatically switches to **Stage** and remembers the previous mode for a one-click Back / `Esc` return. Manually switching from Stage to Library or Compact while a video plays continues its audio track uninterrupted.

### 2.2 What Each Mode Must Never Lose

Switching away and returning must restore every item below (persisted across sessions in Plasma's storage where applicable):

- **Library:** Active source (Library, Manual Playlist, or Smart Playlist), Column Browser open/closed state and active Genre/Artist/Album selections, Search query, Sort column and direction, table scroll position, and selected row(s).
- **Compact:** Expanded/collapsed state of the EQ panel and Playlist/Queue panel, time display toggle (elapsed vs. remaining), Playlist/Queue scroll position, and (on macOS native) Compact's independent window position and height.
- **Stage:** Selected visualizer, audio display choice (`Visualizer` vs. `Album Art`), full-screen HUD auto-hide preference, and queue overlay open/closed state.

---

## 3. Library Behaviour

**Status:** Source list, column browser, search, smart playlists, ratings, play counts, and read-only disk files are **Decided**. Filtering, collation, smart playlist schema, play/skip formulas, untagged fallbacks, and deduplication are **Proposed**.

### 3.1 Column Browser

- Three cascading columns left to right: **Genre → Artist → Album**. Hidden or shown via View menu, toolbar button, or shortcut (`G` / `Cmd+B`).
- Row `0` of every column is `All (N <items>)` (e.g., `All (14 Artists)`). Clicking `All` clears that column's selection.
- Selecting value(s) in a column narrows all columns to its right and the track table below.
- Multi-select within one column (`Cmd-click` on Mac, `Ctrl-click` on non-Mac web) uses **OR** within that column; selections across different columns use **AND**.
- Changing a parent column resets a child column to `All` only if none of the child column's selected values remain in the narrowed set.
- Tracks missing Genre, Artist, or Album appear under sentinel rows (`Unknown Genre`, `Unknown Artist`, `Untitled Album`) sorted last so they are always reachable.

### 3.2 Search Matching

- Live incremental filtering on every keystroke (max 50 ms debounce on libraries > 5,000 tracks), scoped to the active source and intersected (**AND**) with any active Column Browser selection.
- Case-insensitive and diacritic-insensitive (Unicode NFD fold: `bjork` matches `Björk`).
- Whitespace-tokenized **AND**: every space-separated term must match as a substring in at least one searchable field of the track.
- Searchable fields: `Title` (or display filename stem when untagged), `Artist`, `Album`, `Album Artist`, `Genre`, `Filename`, `Year`, `Kind`.

### 3.3 Sorting

- Clicking a column header sorts ascending; clicking the active sort header flips ascending/descending.
- **Defaults:**
  - Library: `Artist ↑ → Album ↑ → Disc # ↑ → Track # ↑ → Title ↑`.
  - Manual Playlist: `#` (manual playlist order) ↑. Drag-reordering rows is enabled only when sorted by `# ↑`. Clicking another column temporarily re-sorts the view without mutating stored manual order; clicking `#` restores manual order.
  - Smart Playlist: Persisted per playlist (defaults to the Smart Playlist's limit ordering if set, otherwise Library default).
- **Collation:** Case-insensitive natural sort (`2` before `10`). Leading English articles (`A `, `An `, `The `) are ignored when sorting `Artist`, `Album`, and `Title`. Empty/missing values always sort **last** in both ascending and descending directions. Deterministic tie-breaker: `Album → Disc # → Track # → Title → Track ID`.

### 3.4 Multi-Select and Bulk Operations

- Click selects one row and sets anchor; `Shift+Click` / `Shift+Up/Down` selects contiguous range; `Cmd+Click` (`Ctrl+Click` on non-Mac web) toggles individual rows; `Cmd+A` / `Ctrl+A` selects all visible rows in the focused list.
- Bulk actions apply to all selected rows in visible order: `Play Next`, `Add to Queue`, `Add to Playlist`, `Set Rating (0–5)`, `Edit Info…` (fields that differ across selected tracks show `Mixed`; only modified fields are saved to Plasma's DB), `Remove from Playlist`, `Remove from Library`.

### 3.5 Smart Playlists

- Match mode: `All` (AND) or `Any` (OR) of 1 or more rules (single flat level in v1, matching iTunes 4).
- Supported fields and operators:
  - **Text** (`Title`, `Artist`, `Album`, `Genre`, `Kind`): `contains`, `does not contain`, `is`, `is not`, `starts with`, `ends with`, `is empty`.
  - **Number** (`Rating` 0–5, `Play Count`, `Skip Count`, `Year`, `Duration`): `is`, `is not`, `greater than`, `less than`, `in the range`.
  - **Date** (`Date Added`, `Last Played`, `Last Skipped`): `in the last N days`, `not in the last N days`, `before`, `after`, `never`.
  - **Playlist** (`Playlist`): `is`, `is not` (cycle-rejected so a Smart Playlist cannot reference itself directly or transitively).
- Optional **Limit:** `Limit to N [items | minutes | hours]` selected by `random`, `most recently added`, `most often played`, `least often played`, `highest rated`, `most recently played`, `artist`, or `album`.
- **Live updating:** On by default (toggleable per Smart Playlist). Re-evaluates immediately when tracks are imported, removed, edited, rated, played, or skipped.
- **Starter Smart Playlists** (created once on first non-empty import; user-editable/deletable): `Recently Added` (Date Added in last 30 days), `Top Rated` (Rating ≥ 4), `Most Played` (Play Count > 0, limit 25 by most often played), `Never Played` (Play Count = 0).

### 3.6 Ratings

- Integer `0` to `5` whole stars (`0` = unrated). No half-stars and no WMP-style Auto Ratings.
- Clicking star `N` sets rating to `N`; clicking the already-active star `N` again (or pressing `0`) clears the rating back to `0`.
- Stored strictly in Plasma's database; never written to media files.

### 3.7 Play Count and Skip Count

Each loaded track maintains a per-load `played_ms` accumulator (wall-clock playback time while `transport_state == playing`; seeking forward or backward does not add to `played_ms`) and a `play_counted` boolean.

- **Play Count (`play_count += 1`, `last_played = now`):** Fires once per track load (`play_counted` flips `false → true`) when **either**:
  1. `played_ms >= 0.80 * duration_ms` (and `played_ms >= 1000` ms, or `duration_ms < 1000` ms), **or**
  2. The track reaches its natural end (with `played_ms >= 1000` ms, or `duration_ms < 1000` ms).
  - Under Repeat One, each completed loop resets `played_ms = 0` and `play_counted = false` for the new pass.
- **Skip Count (`skip_count += 1`, `last_skipped = now`):** Fires when the user manually leaves a track (Next, Previous when `< 3 s`, or selecting another track) while:
  - `played_ms >= 2000` ms **and**
  - `played_ms < 20000` ms **and**
  - `play_counted == false`.
- Leaving before `2 s` is a grace period (neither play nor skip). Leaving at `≥ 20 s` and `< 80%` logs neither. Pause, Stop, and Seek never log a skip.

### 3.8 Tracks With No Tags

User files are never modified; users may optionally override display metadata inside Plasma's storage (`Edit Info…`). When embedded tags are absent:

| Field | Table cell | Column Browser | LCD / Stage |
|---|---|---|---|
| **Title** | Filename stem (extension stripped; original spacing, dates, and underscores preserved, e.g., `0_initializer`, `E Dorian upright vibe 06-07-2025`) | — | Filename stem |
| **Artist** | `—` | `Unknown Artist` | `Unknown Artist` (or omitted on secondary line if Album is also empty) |
| **Album** | `—` | `Untitled Album` | Untitled-album fallback visual (never a broken image) |
| **Genre** | `—` | `Unknown Genre` | — |
| **Track # / Year** | blank | — | — |
| **Kind** | Container/codec uppercase (`WAV`, `MP3`, `FLAC`, `AAC`, `MP4`) | — | — |
| **Duration** | Measured from stream header (`M:SS` or `H:MM:SS`); `--:--` if undecodable | — | Same |

### 3.9 Duplicates

- **Library import deduplication:**
  - *Native macOS:* Deduplicate by canonical resolved path / security-scoped bookmark identity. Re-importing an existing file refreshes its availability flag and file-modified timestamp without creating a duplicate row or overwriting user ratings/edits.
  - *Web:* Deduplicate by `(root_folder_id, relative_path)` for folder imports, or `(filename, byte_size, last_modified)` for dropped standalone files.
  - Distinct files at different paths (e.g., a `.wav` and `.mp3` bounce of the same song) remain separate Library tracks.
- **Manual Playlists:** Duplicate `track_id`s are allowed with distinct `entry_id`s. Adding tracks already present in a target Manual Playlist shows a confirmation (`Skip Duplicates` / `Add Anyway`). Playlist and Compact menus include `Remove Duplicates` (keeps the first occurrence of each `track_id`).

---

## 4. EQ Behaviour

**Status:** 10-band EQ with preamp running in portable 48 kHz `f32` Blood DSP is **Decided**. Band frequencies, ranges, presets, limiter, and bypass behavior are **Proposed**.

- **Shared DSP state:** One EQ instance sits in the Blood audio pipeline and applies identically in Library, Compact, and Stage.
- **10 Frequency Bands (ISO 1-octave):**
  - Center frequencies: `32`, `64`, `125`, `250`, `500`, `1000` (`1K`), `2000` (`2K`), `4000` (`4K`), `8000` (`8K`), `16000` (`16K`) Hz.
  - Filter topology: 10 cascaded peaking biquads at `Q = 1.414` (1-octave bandwidth) at 48 kHz `f32`.
  - Range: `-12.0 dB` to `+12.0 dB`, default `0.0 dB`. Keyboard step: `0.5 dB` (`2.0 dB` with `Shift`). Double-click any band resets it to `0.0 dB`.
- **Preamp:**
  - Applied immediately before the 10-band filter bank.
  - Range: `-12.0 dB` to `+12.0 dB`, default `0.0 dB`, same keyboard step and double-click reset.
- **Presets:**
  - 12 built-in read-only presets: `Flat`, `Acoustic`, `Bass Booster`, `Bass Reducer`, `Classical`, `Dance`, `Electronic`, `Jazz`, `Loudness`, `Pop`, `Rock`, `Vocal Booster`.
  - Switching presets ramps gain parameters smoothly over `20 ms` to avoid clicks.
  - Moving any slider while a built-in preset is active switches the selector label to `Custom` without modifying the built-in preset.
  - Users can `Save Preset…`, `Rename Preset…`, and `Delete Preset` (stored in Plasma's DB). `Reset` loads `Flat` (all bands and preamp to `0.0 dB`).
  - Per-track EQ presets are excluded from v1.
- **Clipping Protection:**
  - Internal processing is `f32` (no intermediate clipping).
  - A post-EQ soft peak limiter (`-0.3 dBFS` ceiling, ~1 ms attack, ~80 ms release) runs before output, **On by default**, with a `Limiter` toggle in EQ controls.
  - When the limiter actively attenuates peaks above `-0.3 dBFS`, a clip/limiter indicator lights while limiting occurs.
- **On and Off (Bypass):**
  - Default on first run: **`Off`**.
  - When `Off`, both Preamp and all 10 EQ bands are bypassed via a `20 ms` click-free wet/dry crossfade; current slider values and selected preset remain visible and preserved.
  - Dragging or adjusting any band or preamp slider while EQ is `Off` **automatically switches EQ `On`**.

---

## 5. Unified Keyboard Map

**Status:** Keyboard-first control and media keys are **Decided**. Specific bindings and web collision rules are **Proposed**.

All web shortcuts below have been audited against Chrome, Safari, and Firefox on macOS, Windows, and Linux. Browser-reserved chords (`Cmd/Ctrl + W, T, N, Q, H, M, R, L, P, B, 1–9`, `Cmd+,`, `Alt+Left/Right`, `F1`, `F3`, `F12`) are **never** required on the web. Every web shortcut also works on native macOS; native macOS adds standard Mac `Cmd` aliases.

| Action | All platforms (Native + Web) | Native macOS alias | Notes & Browser Collision Check |
|---|---|---|---|
| **Play / Pause** | `Space` or `C` | — | Calls `preventDefault()` on `Space` outside inputs/buttons/sliders so browser never scrolls. `C` always toggles Play/Pause outside inputs. |
| **Play / Restart track** | `X` | — | Starts or restarts `current` from `0:00` (Winamp). |
| **Stop** | `V` | `Cmd+.` | Stops and resets to `0:00`. |
| **Stop after current** | `Shift+V` | — | Replaces Winamp `Ctrl+V` (avoids Paste collision). |
| **Previous track** | `Z` or `Shift+Left` | — | Honors 3-second restart rule. |
| **Next track** | `B` or `Shift+Right` | — | Advances per Section 1.3. |
| **Seek -5 s / +5 s** | `Left` / `Right` | `Cmd+Option+Left` / `Right` | When a slider has focus, arrows adjust that slider. |
| **Volume +5% / -5%** | `=` / `-` | `Cmd+Up` / `Cmd+Down` | `Shift+Up`/`Shift+Down` stays free for range selection (Section 3.4). Unmodified `Up`/`Down` moves list selection when a list has focus, or adjusts volume when transport/Stage/Compact player has focus. |
| **Mute / Unmute** | `M` | — | Restores prior volume on unmute. |
| **Toggle Shuffle** | `S` | — | Never interrupts playback. |
| **Cycle Repeat** | `R` | — | Cycles `Off → All → One → Off`. |
| **Switch to Library** | `Shift+1` | `Cmd+1` | Uses `e.code === 'Digit1'` + Shift on web; avoids browser tab switch `Cmd/Ctrl+1`. |
| **Switch to Compact** | `Shift+2` | `Cmd+2` | Same (`Digit2` + Shift); zero collision. |
| **Switch to Stage** | `Shift+3` | `Cmd+3` | Same (`Digit3` + Shift); zero collision. |
| **Focus Search** | `/` | `Cmd+F` | Calls `preventDefault()` on web to suppress Firefox Quick Find (`/`). |
| **Jump to playing track** | `J` | `Cmd+L` | Avoids browser address bar `Cmd/Ctrl+L` on web. |
| **Toggle Column Browser** | `G` | `Cmd+B` | Library mode. Avoids browser bookmarks bar `Cmd/Ctrl+B` on web. |
| **Toggle Equalizer** | `E` | `Cmd+Option+E` | Opens/closes EQ drawer in Library or EQ panel in Compact. |
| **Toggle Queue** | `Q` | `Cmd+Option+U` | Opens/closes Queue drawer in Library/Stage or Playlist panel in Compact. |
| **Toggle Full Screen** | `F` | `Ctrl+Cmd+F` | Stage mode; `Esc` exits full screen. |
| **Prev / Next Visualizer** | `[` / `]` | — | Stage mode when showing visualizer. |
| **Rate selected track(s)** | `0`–`5` | — | Track list focus only (`0` clears rating). |
| **Play selected track** | `Enter` | — | Plays selected row in track list or queue. |
| **Remove from Playlist / Queue** | `Delete` or `Backspace` | — | Never deletes files on disk; prompts in Library. |
| **Select all rows** | `Cmd+A` / `Ctrl+A` | `Cmd+A` | Scoped to focused list (never selects page chrome on web). |
| **Import Folder / Files** | Menu / button | `Cmd+O` | Native `Cmd+O`; web avoids hijacking browser Open File. |
| **New Playlist / Smart Playlist** | Menu / button | `Cmd+N` / `Cmd+Option+N` | Web avoids browser New Window `Cmd/Ctrl+N`. |
| **Hardware Media Keys** | Play/Pause, Next, Prev, Stop | `MPRemoteCommandCenter` | Web uses `navigator.mediaSession` when audio session is active. |

### 5.1 Focus Rules While Typing in Search (or Any Text Input)

- Whenever focus is inside Search, Smart Playlist rule fields, Playlist rename, or Metadata editor:
  - **All single-key and `Shift+key` shortcuts are suppressed** so typing works normally.
  - Hardware media keys remain active.
  - Standard text editing chords (`Cmd/Ctrl + A, C, V, X, Z`) target the text field.
  - Native macOS `Cmd` transport/mode chords (`Cmd+1/2/3`, `Cmd+Up/Down`, `Cmd+.`) remain active.
- Inside Search specifically:
  - `Down Arrow` or `Enter` moves focus to the first matching row in the track table (a second `Enter` plays it).
  - First `Esc` clears the search query while keeping focus in Search; second `Esc` (when query is already empty) returns focus to the track table.

---

## 6. Application States

**Status:** All state behaviors below are **Proposed** (grounded in `docs/plasma.md`'s read-only and dual-host rules).

| State | Trigger | Behavior & Recovery |
|---|---|---|
| **First run** | Empty Plasma database and no folder ever imported. | Opens in **Library**. Transport disabled. Shows welcome prompt reassuring that Plasma never modifies or moves files, with `Choose Music Folder…`, `Add Files…`, and full-window drag-and-drop. |
| **Empty library** | All tracks removed, or imported folder had 0 supported files. | Library, Compact playlist panel, and Stage show empty states with `Choose Music Folder…`. Transport disabled; Play is a no-op. |
| **Importing** | Scanning folders and reading headers/tags. | Runs asynchronously; tracks appear in Library progressively and are immediately playable. Status bar shows scanned count, current folder, and `Cancel` (keeps already-indexed tracks). Non-media files are skipped silently; unreadable audio/video files produce a non-blocking summary link at completion. |
| **No results** | Active Search, Column Browser filter, empty Manual Playlist, or Smart Playlist with 0 matches. | Keep Search and Column Browser visible. Distinguish filter zero-state (`Clear Search` / `Reset Filters`), empty Manual Playlist (drag/add hint), and empty Smart Playlist (`Edit Rules…`). |
| **Permission lost (Web)** | Page reload on Chromium (`queryPermission() === 'prompt'`), user revoked access (`'denied'`), or Safari/Firefox session ended. | Library metadata, ratings, play counts, and playlists remain fully visible from IndexedDB. Show persistent non-blocking top banner with `Reconnect Folder`. Clicking Play on any track while state is `'prompt'` calls `requestPermission({ mode: 'read' })` inside that click gesture and starts playback immediately on grant. If `'denied'` or session-expired, prompt to pick the folder again and relink by relative path. |
| **Offline** | Network unavailable or lost while open. | No interruption and no blocking dialog. Local playback, library, EQ, playlists, and ratings work identically offline (web shell cached via service worker once loaded). |
| **Decode failure** | Missing file, corrupt stream, or unsupported codec (e.g., DRM file or browser-unsupported container). | Distinguish `Missing` vs. `Unsupported / Corrupt`. Badge the track row; keep its ratings and stats intact. Follow Section 1.5 (pause & show banner on manual play; skip with 10-failure loop guard on auto-advance). Output clean silence on failure. |
| **Storage full** | Disk full on macOS or `QuotaExceededError` in IndexedDB on Web. | Playback continues uninterrupted. Show persistent warning banner that new edits/counts cannot be saved. Offer `Retry Save` and (Web) `Clear Cached Artwork` to free quota while keeping metadata/ratings. |
| **Autoplay blocked (Web)** | First audio start attempted without a valid browser user gesture (e.g., restored session). | Never auto-start sound on page load; load `current` in `paused` state at saved position so the user's first Play click unlocks `AudioContext` cleanly. |

---

## 7. Interface Copy

**Status:** **Proposed**. Plain, short, specific, warm without jokes. Sentence case everywhere except macOS menu bar items (Title Case).

### 7.1 Menus and Context Menus

- **File:** `Add Folder to Library…`, `Add Files to Library…`, `New Playlist`, `New Smart Playlist…`, `Close Window` (native)
- **Edit:** `Undo`, `Redo`, `Cut`, `Copy`, `Paste`, `Select All`, `Track Info…`, `Find`
- **Controls:** `Play` / `Pause`, `Stop`, `Stop After Current`, `Next Track`, `Previous Track`, `Shuffle`, `Repeat Off` / `Repeat All` / `Repeat One`, `Crossfade`, `Increase Volume`, `Decrease Volume`, `Mute`
- **View:** `Library`, `Compact`, `Stage`, `Show/Hide Column Browser`, `Show/Hide Queue`, `Show/Hide Equalizer`, `Show Playing Track`, `Enter/Exit Full Screen`
- **Track context menu:** `Play`, `Play Next`, `Add to Queue`, `Add to Playlist ▸`, `Rating ▸`, `Track Info…`, `Reveal in Finder` *(native macOS only)*, `Remove from Playlist` *(in playlists)*, `Remove from Library`
- **Playlist / Queue context menu:** `Play`, `Rename…`, `Edit Rules…` *(Smart)*, `Remove Duplicates`, `Remove Unavailable Tracks`, `Clear Queue` *(Queue)*, `Delete Playlist`

### 7.2 Labels and Tooltips

- **Modes:** `Library`, `Compact`, `Stage`
- **Transport:** `Play`, `Pause`, `Stop`, `Previous`, `Next`, `Shuffle: Off` / `Shuffle: On`, `Repeat: Off` / `Repeat: All` / `Repeat: One`, `Stop after current track`, `Mute` / `Unmute`
- **Search placeholder:** `Filter tracks, artists, albums…`
- **Column Browser all-rows:** `All (<N> Genres)`, `All (<N> Artists)`, `All (<N> Albums)`
- **EQ:** `Equalizer`, `On` / `Off`, `Preamp`, `Preset`, `Limiter`, `Reset`, `Save Preset…`
- **Queue / Compact panels:** `Up Next`, `Playing From: <Source Name>`, `Clear`, `EQ`, `Playlist`
- **Status bar:** `<N> tracks · <Duration>` (filtered: `<M> of <N> tracks · <Duration>`)

### 7.3 Empty States

- **First run:** Headline: `Your music, untouched.` / Body: `Add a folder to get started. Plasma reads your files in place and never moves, renames, or retags them.` / Primary: `Choose Music Folder…` / Secondary: `Add Files…`
- **Empty library:** Headline: `Nothing in your library yet.` / Body: `Drop audio or video files anywhere, or choose a folder to import.` / Primary: `Choose Music Folder…`
- **No search/filter results:** Headline: `No matching tracks.` / Body: `Nothing matches "<query>" in <Source Name>.` / Action: `Clear Search` (or `Reset Filters`)
- **Empty Manual Playlist:** Headline: `This playlist is empty.` / Body: `Drag tracks here from your Library, or right-click any track and choose Add to Playlist.`
- **Empty Smart Playlist:** Headline: `No tracks match these rules.` / Body: `Tracks will appear here automatically as your library updates.` / Action: `Edit Rules…`
- **Empty Queue (`Up Next`):** `Nothing queued next. Right-click any track and choose Play Next or Add to Queue.`
- **Stage idle (nothing loaded):** `Pick a track in Library or Compact to start listening.`

### 7.4 Errors and Status Banners

- **Missing file (manual play):** `Can't find "<Track Title>". The file may have been moved or its drive disconnected.` / Actions: `Locate Folder…`, `Dismiss`
- **Decode failure (manual play):** `Can't play "<Track Title>". The file may be damaged or in an unsupported format.` / Action: `Dismiss`
- **Consecutive auto-skip halt:** `Playback stopped — 10 tracks in a row couldn't be played.` / Action: `View Unavailable`
- **Web permission prompt:** `Your browser paused access to "<Folder Name>". Reconnect to keep playing.` / Action: `Reconnect Folder`
- **Web session expired (Safari/Firefox):** `Your library is saved, but this browser requires re-opening "<Folder Name>" each session to play files.` / Action: `Re-open Folder…`
- **Import completion with skips:** `Added <N> tracks. <K> files couldn't be read.` / Action: `Show Details`
- **Storage full (native):** `Disk full — Plasma can't save new ratings or playlist changes right now. Playback will continue.` / Actions: `Retry Save`
- **Storage full (web):** `Browser storage is full — new changes can't be saved until space is freed.` / Actions: `Clear Cached Artwork`, `Retry Save`

### 7.5 Confirmations

- **Remove from Library:** Title: `Remove <N> track(s) from Plasma?` / Body: `Your original files on disk will not be touched. Ratings and play counts for these tracks will be removed from Plasma.` / Buttons: `Cancel`, `Remove`
- **Delete Playlist:** Title: `Delete "<Playlist Name>"?` / Body: `The playlist will be deleted. Tracks inside it stay in your library.` / Buttons: `Cancel`, `Delete Playlist`
- **Duplicate in Manual Playlist:** Title: `Already in "<Playlist Name>"` / Body: `"<Track Title>" is already in this playlist.` *(multi: `<K> of <N> tracks are already in "<Playlist Name>".`)* / Buttons: `Skip` (`Skip Duplicates`), `Add Anyway`
- **Clear Queue:** Only confirm when `up_next` has `> 10` items: Title: `Clear <N> queued tracks?` / Body: `The current track will keep playing.` / Buttons: `Cancel`, `Clear Queue`

---

## 8. Native macOS vs. Web Differences

**Status:** Core dual-host parity is **Decided**; platform-bound exceptions below are **Proposed** (flagged for `docs/plasma.md` where web cannot match native).

| Behaviour | Native macOS | Web | Reason |
|---|---|---|---|
| **Folder persistence** | Persistent read-only security-scoped bookmarks across launches. | Chromium: persists `FileSystemDirectoryHandle` in IndexedDB, requires one-click `requestPermission()` after reload. Safari/Firefox: session-only via folder input; must re-open folder on next visit. | Browser security model; `showDirectoryPicker` is not supported in Safari or Firefox. |
| **Compressed audio decoding** | AudioToolbox `ExtAudioFile` for every sound file. `AVAssetReader` for the sound of a video. | WebCodecs with chunked demuxing, `decodeAudioData` for short files only + Blood `pkg/flac` & `pkg/audio` (WAV). ALAC/AIFF support varies by browser. | Blood decodes WAV and FLAC only, so other formats come from the host. |
| **Local video rendering** | A muted `AVPlayer` supplies each frame as a `CVPixelBuffer`, shown as a Metal texture. | A `<video>` element under the interface, placed by `View.surface`. | Platform video decode and GPU surface APIs. |
| **Hardware media keys** | `MPRemoteCommandCenter` + Now Playing Center work even when backgrounded/hidden. | `navigator.mediaSession` works while tab holds active audio focus; varies by browser. | Browser sandboxing limits global OS key capture. |
| **Initial audio start** | Plays immediately on any action. | `AudioContext` stays suspended until a user click/key gesture. | Browser autoplay blocking policy. |
| **Keyboard shortcuts** | Full unified map **plus** Mac `Cmd` aliases (`Cmd+1/2/3`, `Cmd+F`, `Cmd+B`, `Cmd+L`, `Cmd+N`, `Cmd+O`, `Cmd+.`). | Unified map only (`Shift+1/2/3`, `/`, `G`, `J`); yields browser-reserved `Cmd/Ctrl` chords. | Browsers reserve tab, window, find, bookmark, and address-bar shortcuts. |
| **Compact window geometry** | Resizes window to Compact footprint and remembers Compact frame separately from Library/Stage. | Renders Compact inside the browser viewport without resizing the browser window. | Web pages cannot resize top-level browser windows. |
| **Reveal in Finder** | Supported (`NSWorkspace.activateFileViewerSelecting`). | Hidden / not available. | Browsers do not expose host file paths or Finder reveal APIs. |
| **Storage & quotas** | Local app-support database; bounded only by free disk space. | IndexedDB per-origin quota; subject to `QuotaExceededError` and browser eviction unless persistent storage is granted. | Browser storage quota and eviction policies. |
| **Background visualizer rate** | Full frame rate while visible. | Browser throttles `requestAnimationFrame` in background tabs while audio continues in `AudioWorklet`. | Browser power throttling for inactive tabs. |

---

## Sources

- **iTunes 4 / Apple Music**
  - Macworld, *iTunes 4 review* (Simon Jary, June 3, 2003): https://www.macworld.com/article/666264/itunes-4-review.html
  - CNET, *Apple releases iTunes 4.5* (Party Shuffle): https://www.cnet.com/tech/computing/apple-releases-itunes-4-5/
  - CNET, *Apple iTunes 4.9 review*: https://www.cnet.com/reviews/apple-itunes-4-9-review/
  - Wikipedia, *History of iTunes* (iTunes 4.x release notes and feature timeline): https://en.wikipedia.org/wiki/History_of_iTunes
  - Apple Support, *Keyboard shortcuts in Music on Mac*: https://support.apple.com/guide/music/keyboard-shortcuts-mus1019/mac
  - Apple Support, *Create, edit, and delete Smart Playlists in Music on Mac*: https://support.apple.com/guide/music/create-edit-and-delete-smart-playlists-mus1712973f4/mac
  - Apple Support, *Adjust the sound quality in Music on Mac*: https://support.apple.com/guide/music/adjust-the-sound-quality-museb684a3de/mac
  - Gigazine, *Generic iTunes Equalizer settings* (10-band 32 Hz–16 kHz captions): https://gigazine.net/gsc_news/en/20070902_itunes_equalizer/
  - Stefan Langer, *Scripts für iTunes* (community-documented 2–20 s skip window and end-of-track play count): https://www.langer.ws/2014/04/scripts-fuer-itunes/
- **Winamp 2**
  - Official Winamp Support, *Winamp Desktop Player for Windows* (Playlist Editor operations, EQ Winamp vs. ISO frequency tables, skin label discrepancy, Use Limiter default, Manual Playlist Advance): https://support.winamp.com/winamp-desktop-player-for-windows
  - Winamp Forums (Aug 24, 2002), *Complete Winamp 2 Keyboard Shortcuts*: https://forums.winamp.com/forum/winamp/winamp-technical-support/77608-pause
  - Winamp Forums (Oct 2, 2005), *Repeat of a single Track?* (confirming Winamp 2.8 lacked Repeat One): https://forums.winamp.com/forum/winamp/winamp-technical-support/204378-repeat-of-a-single-track
- **Windows Media Player 9 Series**
  - Microsoft Learn (Archived WMP SDK), *EQUALIZERSETTINGS Element*: https://learn.microsoft.com/en-us/previous-versions/windows/desktop/wmp/equalizersettings-element
  - Microsoft Learn (Archived WMP SDK), *EQUALIZERSETTINGS.gainLevels*: https://learn.microsoft.com/en-us/previous-versions/windows/desktop/wmp/equalizersettings-gainlevels
  - Microsoft Learn (Archived WMP SDK), *EQUALIZERSETTINGS.enableSplineTension*: https://learn.microsoft.com/en-us/previous-versions/windows/desktop/wmp/equalizersettings-enablesplinetension
  - Wikipedia, *Windows Media Player* (WMP 9 Series Quick Access Panel, Auto Ratings, Auto Playlists refresh behavior, incremental search timeline): https://en.wikipedia.org/wiki/Windows_Media_Player
  - ShortcutMania, *Windows Media Player 9 Keyboard Shortcuts*: http://shortcutmania.com/Windows-Media-Player-9-Keyboard-Shortcuts.htm
- **Web APIs & Browser Shortcuts**
  - MDN Web Docs, *Window: showDirectoryPicker()*: https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker
  - MDN Web Docs, *FileSystemHandle: queryPermission()*: https://developer.mozilla.org/en-US/docs/Web/API/FileSystemHandle/queryPermission
  - MDN Web Docs, *Media Session API*: https://developer.mozilla.org/en-US/docs/Web/API/Media_Session_API
  - MDN Web Docs, *Storage quotas and eviction criteria*: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
  - MDN Web Docs, *Autoplay guide for media and Web Audio APIs*: https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay
  - Google Chrome Help, *Chrome keyboard shortcuts*: https://support.google.com/chrome/answer/157179
  - Apple Support, *Keyboard shortcuts and gestures in Safari on Mac*: https://support.apple.com/guide/safari/keyboard-shortcuts-and-gestures-cpsh003/mac
  - Mozilla Support, *Keyboard shortcuts — Perform common Firefox tasks quickly*: https://support.mozilla.org/en-US/kb/keyboard-shortcuts-perform-firefox-tasks-quickly
