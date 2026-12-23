# Plasma light direction reduction and states

This document defines what stays on screen and how every state behaves across Library, Compact, and Stage. It applies `design/light/brief.md` to the behavior and copy in `docs/experience.md`.

## Part 1 reduction

Global cuts across all three modes remove dot grids, decorative title rails, thick beveled frames, heavy gradients, double outlines, and the orange ribbon logo because the plasma orb is the single light source and emblem. The study theme bar above the chrome captures sits outside the app window. Light and dark chassis selection and the six colors move to the `View` menu.

### Library

Every visible element in `design/chrome/library.png`, ruled on:

- **macOS traffic lights.** Keep on native macOS. Omit on web.
- **Title bar decorative rails.** Remove. Pure ornament that splits the header.
- **Orange ribbon icon.** Remove. Competes with the plasma orb as a second emblem and clashes with non-Flame colors.
- **PLASMA wordmark.** Keep in monochrome type.
- **Mode tabs (`Library`, `Compact`, `Stage`).** Keep as flat hairline segments.
- **Curved dark transport pod.** Remove. Heavy gradient housing violates the sharp glass brief.
- **Previous, Play/Pause, Next buttons.** Keep as round glass-rimmed controls.
- **Stop button.** Remove from Library. Rarely clicked in a catalog browser, and still reachable via `V`, `Cmd+.`, and `Controls > Stop`.
- **Recessed blue dot-grid LCD bezel.** Merge into one hairline glass readout holding the orb, track info, and time.
- **7-segment clock, remaining time, `Playing` label.** Keep in Departure Mono without fake LCD segments, with the status word beside the time.
- **Track title and metadata line.** Keep inside the readout (`Title` on line one, `Artist · Kind · Rate` on line two).
- **LCD spectrum bar graph.** Merge into the plasma orb. The orb reacts to `LEVEL`, `BASS`, `MID`, and `HIGH` without dot-grid clutter.
- **Shuffle button and LED dot.** Merge the LED into the button active state.
- **Repeat button and LED dot.** Merge the LED into the button active state, showing `1` on the glyph for Repeat One.
- **Volume graduated dot row.** Remove. Redundant with the volume slider fill.
- **Volume slider.** Keep, and add a clickable Mute icon on its left (`M`).
- **Full-width seek bar strip.** Merge into the lower edge of the center readout so playback controls form one unit.
- **Sidebar source list.** Keep `Library`, `Smart playlists`, and `Playlists`. Show a quiet `+` button on header hover or keyboard focus (keyboard: Tab to `+`, `Cmd+N`, `Cmd+Option+N`, or `File` menu) to create playlists.
- **Bottom-left album art square and caption.** Remove. Duplicates the readout and puts a second glowing plasma box in the window; Stage owns album art.
- **Column Browser.** Show only when needed. Appears when the user enables Genre, Artist, and Album filtering (persisted across sessions; auto-collapsed below 860 px). Keyboard users reach it with `G`, `Cmd+B`, or Tab to the footer `Browser` button.
- **Track Table.** Keep (`Title`, `Artist`, `Album`, `Kind`, `Time`, `Rating`, `Plays`; `#` shown only in Manual Playlists).
- **Status bar track count.** Keep in the footer using `<N> tracks · <Duration>`.
- **Search field.** Keep in the footer right, reachable by `/` or `Cmd+F`.
- **Spec drawers placed in footer.** Show `Browser` (`G` or `Cmd+B`), `EQ` (`E` or `Cmd+Option+E`), and `Queue` (`Q` or `Cmd+Option+U`) toggles beside Search so every promised drawer is one click and one keystroke away.

Always visible in Library, in reading order:

1. Window controls (native), `PLASMA` wordmark, mode switcher (`Library`, `Compact`, `Stage`).
2. Round `Previous`, `Play/Pause`, and `Next` buttons.
3. Glass readout with the plasma orb, track title, metadata line, status word, elapsed and remaining time, and integrated seek bar.
4. `Shuffle`, `Repeat`, Mute icon, and volume slider.
5. Left source list (`Library`, `Smart playlists`, `Playlists`).
6. Track table (below Column Browser when open).
7. Footer with track count and duration, `Browser`, `EQ`, and `Queue` toggles, and `Search` input.

### Compact

Every visible element in `design/chrome/compact.png`, ruled on:

- **macOS traffic lights, `PLASMA`, mode tabs.** Keep, omitting traffic lights on web.
- **Title bar groove pills and orange ribbon icon.** Remove. Pure ornament competing with the orb.
- **Recessed dot-grid LCD box.** Merge into one hairline glass player display.
- **7-segment clock, `-9:26`, `Playing` label.** Keep in Departure Mono. Clicking the time toggles elapsed and remaining.
- **`Stereo` channel label.** Remove. Adds noise to the small deck; channel layout belongs in `Track Info...`.
- **Track title and metadata line.** Keep beside the plasma orb inside the display.
- **Seek bar.** Keep directly beneath the display.
- **Curved dark transport pod.** Remove. Heavy gradient housing violates the sharp glass brief.
- **Previous, Play/Pause, Stop, Next buttons.** Keep all four. Compact is the Winamp deck where 1-click Stop earns its slot.
- **Shuffle and Repeat LED dots.** Merge both LEDs into their buttons.
- **Volume graduated dot row.** Remove. Redundant with the volume slider fill.
- **Volume slider.** Keep, and add a Mute icon on its left (`M`).
- **Separate 10-band spectrum LCD box.** Merge into the EQ panel as a live frequency backdrop behind the EQ response curve. The orb carries live level when EQ is closed.
- **Equalizer folder tab.** Remove. Thick chrome tab replaced by a hairline drawer header.
- **Equalizer panel.** Show only when needed. Appears when the user toggles EQ open (persisted). Keyboard users reach it with `E`, `Cmd+Option+E`, or Tab to the `EQ` button. Keep `On` and `Off`, response curve, `Pre`, and 10 ISO bands (`32` to `16K`). Merge `Flat` into a `Preset` selector with `Save Preset...` and `Reset`, and add the `Limiter` toggle with its active dot.
- **Per-slider tick marks and dark grey label strip.** Remove. Keep one `+12`, `0`, `-12` scale on the left and a single `0 dB` hairline.
- **Playlist panel.** Show only when needed. Appears when the user toggles Playlist open (persisted). Keyboard users reach it with `Q`, `Cmd+Option+U`, or Tab to the `Playlist` button. Shows the shared Play Queue (`Up Next` above `Playing From: <Source Name>` when queued items exist).

Always visible in Compact, in reading order:

1. Window controls (native), `PLASMA` wordmark, mode switcher (`Library`, `Compact`, `Stage`).
2. Glass player display with the plasma orb, track title, metadata line, status word, and clickable time readout.
3. Seek bar.
4. Round `Previous`, `Play/Pause`, `Stop`, and `Next` buttons, plus `Shuffle`, `Repeat`, Mute icon, and volume slider.
5. Slim drawer strip with `EQ` and `Playlist` toggles.

### Stage

Every visible element in `design/chrome/stage.png` and `stage-dark.png`, ruled on:

- **macOS traffic lights, `PLASMA`, mode tabs.** Keep in windowed mode. Auto-hide in full screen and hidden-HUD states.
- **Title bar rails and orange ribbon icon.** Remove. Pure ornament competing with the hero orb.
- **Thick outer window bezel around viewport.** Remove. Canvas runs edge to edge under a 1px hairline title divider.
- **Visualizer canvas (`Plasma`, `Trace`, `Bars`).** Keep. `Plasma` renders the hero plasma orb. Drop the heavy green grid from `Trace`.
- **Floating track card and thumbnail.** Simplify to a hairline glass pill with track title, metadata, and status word. Show the cover thumbnail only when embedded art exists and Stage is not in `Art` view. Show a small status orb inside the pill only during video or `Art` view so Stage never shows two orbs.
- **Floating visualizer switcher (`Plasma`, `Trace`, `Bars`).** Simplify to a hairline glass bar, add `Art` (Album Art view per spec), and add `Queue` (`Q`) and `Full Screen` (`F`) buttons. Hide visualizer buttons during video playback. Show a `Back` button left of the track pill only when a video auto-staged (keyboard: `Esc`).
- **Floating transport dock.** Keep as one slim glass capsule containing elapsed time, seek bar, remaining time, `Shuffle`, `Repeat`, `Previous`, `Play/Pause`, `Next`, Mute icon, and volume slider. Auto-hides during video playback, full screen idle, or manual HUD hide.
- **Curved dark pod, `Stop` button, Shuffle and Repeat LED dots, volume dots.** Remove pod and volume dots, merge LEDs into buttons, and drop `Stop` from the dock (reachable via `V`, `Cmd+.`, and `Controls > Stop`).

Always visible in Stage windowed audio mode, in reading order:

1. Window controls (native), `PLASMA` wordmark, mode switcher (`Library`, `Compact`, `Stage`).
2. Full-bleed Stage canvas (hero plasma orb by default).
3. Top overlay row with the track glass pill on the left and `Plasma`, `Trace`, `Bars`, `Art`, `Queue`, and `Full Screen` on the right.
4. Bottom glass dock with elapsed time, seek bar, remaining time, `Shuffle`, `Repeat`, `Previous`, `Play/Pause`, `Next`, Mute icon, and volume slider.

## Part 2 states and orb behavior

### Orb state grammar

The orb communicates playback state without words, and a Departure Mono status word states the same state in text.

| State | Orb visual | Status word |
|---|---|---|
| Idle | Dim neutral core at `0.85` radius, slow `0.15 Hz` drift, hairline rim. | `Idle` or `Stopped` |
| Loading | Tight `0.90` core with a `1.2 Hz` orbiting prismatic caustic arc. | `Loading`, `Buffering`, or `Scanning` |
| Playing | Full `INK`-tinted core driven live by `LEVEL`, `BASS`, `MID`, and `HIGH`. | `Playing` |
| Paused | Frozen field at 45% luminance with a `0.25 Hz` slow rim shimmer. | `Paused` |
| Error | Tight `0.72` amber-red core with one sharp split glint and zero audio motion. | `Missing` or `Can't play` |

### States across Library, Compact, and Stage

1. **First run with no library.** Opens in Library with transport and seek disabled; readout shows `No track loaded` and `Idle`. Main pane shows a centered glass card: `Your music, untouched.` / `Add a folder to get started. Plasma reads your files in place and never moves, renames, or retags them.` / primary `Choose Music Folder...`, secondary `Add Files...`, and drop hint `Drop audio or video files anywhere.` Compact opens its Playlist panel with `Nothing in your library yet.` and `Choose Music Folder...`. Stage centers the orb with `Nothing in your library yet.` and `Choose Music Folder...`. Orb stays Idle in all modes.
2. **Scanning a folder with progress.** Runs asynchronously; tracks populate the list and play immediately. Library footer shows a 1px progress bar, `Scanning <Folder Name>... <N> tracks`, and `Cancel`. Compact playlist header and Stage top-left pill show `Scanning... <N> tracks` and `Cancel`. If unreadable files were skipped, completion shows a top banner: `Added <N> tracks. <K> files couldn't be read.` with `Show Details`. Orb shows Loading while idle and switches to Playing as soon as a track plays.
3. **Empty search.** Library keeps Search and Column Browser visible. Track table shows `No matching tracks.` / `Nothing matches "<query>" in <Source Name>.` / `Clear Search` (or `Reset Filters` when Column Browser narrows to zero). Footer reads `0 of <N> tracks`. Compact and Stage have no search input and stay unchanged. Orb keeps its active playback state.
4. **Empty playlist.** Library Manual Playlist shows `This playlist is empty.` / `Drag tracks here from your Library, or right-click any track and choose Add to Playlist.` Library Smart Playlist shows `No tracks match these rules.` / `Tracks will appear here automatically as your library updates.` / `Edit Rules...`. Compact playlist panel and Stage queue show `Nothing queued next. Right-click any track and choose Play Next or Add to Queue.` when empty. Orb keeps its active playback state.
5. **File that cannot be played.** Manual selection badges the row `Unsupported`, pauses any playing track, and shows a non-blocking top glass banner in all three modes: `Can't play "<Track Title>". The file may be damaged or in an unsupported format.` Action `Dismiss`. Auto-advance skips unavailable tracks; 10 consecutive failures stop playback and show `Playback stopped. 10 tracks in a row couldn't be played.` with `View Unavailable`. Orb shows Error with status word `Can't play` until dismissed or a playable track loads.
6. **Missing file.** Manual selection badges the row `Missing`, pauses any playing track, and shows a top banner in all three modes: `Can't find "<Track Title>". The file may have been moved or its drive disconnected.` Actions `Locate Folder...`, `Dismiss`. Auto-advance uses the same 10-failure loop guard. On web permission loss, show `Your browser paused access to "<Folder Name>". Reconnect to keep playing.` (`Reconnect Folder`) or `Your library is saved, but this browser requires re-opening "<Folder Name>" each session to play files.` (`Re-open Folder...`). Orb shows Error with status word `Missing` (and stays Idle or Paused on web permission prompts).
7. **Paused.** All modes swap Pause to Play, hold the seek thumb at current position, and show `Paused` beside the time. Compact EQ spectrum settles to zero. Stage freezes the video frame or holds the visualizer still. Orb shows Paused in all modes.
8. **Stopped.** After `V`, `Cmd+.`, or `Stop after current`, position resets to `0:00`, the loaded track stays named in the readout, and status reads `Stopped`. When nothing is loaded in a populated library, Library and Compact show `No track loaded` and `Idle`, and Stage shows `Pick a track in Library or Compact to start listening.` When `Stop after current` (`Shift+V`) is armed during playback, a badge `Stopping after track` sits next to `Playing`. Orb shows Idle when stopped and Playing while `Stop after current` is armed.
9. **Buffering or loading video.** Starting a local video from Library or Compact auto-switches to Stage with `Back` (`Esc`) in the top-left overlay. Stage shows a pure black frame, centered Loading orb, and `Loading "<Track Title>"...`. Bottom dock shows `Loading` with seek disabled until duration arrives. Switching back to Library or Compact shows `Loading` in the readout. Orb shows Loading in all modes.
10. **Playing video in Stage.** Video fills Stage edge to edge in native aspect ratio on pure black. Visualizer buttons hide; `Back` (if auto-staged), `Queue`, and `Full Screen` stay in the top overlay. Top-left pill carries a small orb, track title, and `Playing`; bottom dock carries seek, transport, and volume. Switching to Library or Compact keeps audio playing uninterrupted and adds a `Show Video` link in the readout. Orb shows Playing in the Stage track pill (hides with HUD) and in Library and Compact.
11. **Controls hidden in Stage and how they return.** Overlays auto-hide after 2.5 s of idle during video playback or full screen, or when clicking empty canvas in windowed audio Stage. Only the pure canvas remains. Moving the pointer more than 8 px, clicking or tapping the canvas, or pressing `Tab`, `Esc`, `Q`, or `F` restores overlays in 180 ms. Transport keys (`Space`, `Left`, `Right`, `=`, `-`, `M`, `Z`, `B`) act immediately and reveal the dock for 2 s with the updated status word. Hero orb stays visible in `Plasma` view; the small pill orb hides with the HUD during video or `Art` view.
12. **Full screen.** Entered with `F`, `Ctrl+Cmd+F`, or the Stage `Full Screen` button. In Stage, the title bar collapses and all overlays (including mode switcher and `Exit Full Screen`) auto-hide after 2.5 s idle; `Esc` exits full screen (a second `Esc` returns to the prior mode if a video auto-staged). Library supports native macOS full screen with an auto-hiding menu bar. Compact enters Stage when switching to full screen. Orb matches Stage state and scales with the viewport.
13. **The queue panel.** Toggled by `Q`, `Cmd+Option+U`, or `Queue` and `Playlist` buttons. Library opens a 300 px right glass drawer (overlays the table below 960 px); Compact expands its bottom Playlist panel; Stage opens a 320 px right translucent drawer and pauses HUD auto-hide while open. Shows `Up Next` with `Clear` (confirms over 10 items: `Clear <N> queued tracks?`) above `Playing From: <Source Name>`. Empty `Up Next` reads `Nothing queued next. Right-click any track and choose Play Next or Add to Queue.` Drag reorders `Up Next`; `Delete` or `Backspace` removes selected rows. Orb stays unchanged in the active mode.
14. **The equalizer opened from Library.** Toggled by `E`, `Cmd+Option+E`, or the footer `EQ` button. Opens a 210 px glass sheet anchored above the footer so tracks stay visible and clickable while auditioning. Focus moves to `On` and `Off`; `Esc` or `E` closes and restores focus. Contains `On` and `Off`, `Preset` menu (`Flat`, 11 built-ins, `Custom`, `Save Preset...`, `Rename Preset...`, `Delete Preset`), `Limiter` toggle with active clipping dot, `Reset`, response curve with live subtle spectrum backdrop, `Pre` slider, and 10 ISO sliders (`32` to `16K` Hz, `-12` to `+12 dB`, `0.5 dB` arrow step, `2.0 dB` with `Shift`, double-click resets to `0.0 dB`). Moving any slider while `Off` turns EQ `On`. Orb stays live in the top readout, reacting to post-EQ frequency balance immediately.
15. **Editing a smart playlist.** Opened from Library via `New Smart Playlist...`, `Cmd+Option+N`, or `Edit Rules...`; Compact and Stage route to Library first. Opens a centered modal glass sheet over dimmed Library chrome while playback continues. Controls include `Name`, `Match [All | Any] of the following rules`, rule rows (`Field`, `Operator`, `Value`, `+`, `-`, with inline error `A smart playlist can't reference itself.` on cycles), optional `Limit to [N] [items | minutes | hours] selected by [criterion]`, `Live updating` checkbox (default on), live count `Matches <N> tracks`, `Cancel`, and `Save`. Single-key shortcuts suspend while typing. Orb keeps running live in the dimmed deck.
16. **Reduced motion.** Follows OS Reduce Motion and web `prefers-reduced-motion: reduce`. The orb stops breathing drift, orbital loading spin, and fast caustic flicker. Idle becomes a static dim core, Loading becomes a stepped progress arc updating at 2 Hz, Playing maps `LEVEL` gently to brightness and radius, Paused is a static 45% core, and Error is a static split glint. Stage `Trace` and `Bars` smooth envelopes to prevent flicker. Drawers and Stage HUD snap immediately or use a 120 ms opacity fade.
17. **Window sizes.**
    - **Smallest supported.** Library `760 x 520` (176 px sidebar, Column Browser auto-collapsed below 860 px, table keeps `Title`, `Artist`, `Time`, `Rating`, Queue and EQ open as overlays, top deck keeps Play, Seek, Volume, and current track in one action). Compact `340 x 172` collapsed (`340 x 410` with EQ, `340 x 540` with EQ and Playlist). Stage `480 x 320` (visualizer buttons collapse into one menu pill `Plasma`, dock tightens padding, orb scales to the short edge).
    - **1180 x 780.** Library shows a 210 px sidebar, 180 px Column Browser when open, all 7 columns, 460 px center readout with a 44 px orb, and a 300 px pushing Queue drawer. Compact uses its own 360 px native window or centers at 360 px inside the web viewport. Stage fills `1180 x 744` with a 340 px hero orb and a 560 px bottom dock.
    - **Very wide (`1600+` px).** Library caps the sidebar at 240 px, readout at 640 px so transport and volume stay within reach, and Queue at 340 px, while `Title`, `Artist`, and `Album` absorb extra width. Compact caps width at 440 px so EQ sliders keep tight geometry. Stage caps the hero orb at 460 px visual diameter and the bottom dock at 640 px centered; visualizers and video stay within the 1x render buffer cap from `docs/plasma.md`.

## Spec contradictions to resolve

1. **EQ low frequencies.** `docs/experience.md` Section 4 specifies ISO `32, 64` Hz, while `design/chrome/compact.png` labels `31, 62` Hz. This document uses ISO `32, 64` Hz.
2. **Starter Smart Playlists and Library label.** `docs/experience.md` 3.5 names `Recently Added`, `Top Rated`, `Most Played`, and `Never Played` under `Library`, while `library.png` shows `Untagged`, `Most played`, `Never played`, and `Four stars and up` under `Music`.
3. **Untagged table cell and Column Browser wording.** `docs/experience.md` 3.8 specifies an em dash in empty table cells and `All (<N> Genres)` in Column Browser, while `library.png` shows `Untitled` and `All genres (4)`.
4. **Glow in light theme.** `docs/plasma.md` limits glow to the dark theme, while `design/light/brief.md` makes the orb the sole light source in both themes. This document uses crisp core luminance and hairline rim caustics in light theme and reserves ambient halo glow for dark theme.
5. **Stage HUD auto-hide scope.** `docs/experience.md` defines HUD auto-hide only for full screen, leaving windowed video playback unspecified. This document auto-hides during both full screen and windowed video.
6. **Stage `Esc` precedence.** `docs/experience.md` binds `Esc` to both Exit Full Screen (Section 5) and Back from video auto-stage (Section 2.1). This document exits full screen first and returns to the prior mode on a second `Esc`.
7. **Theme and color controls.** `docs/plasma.md` and `design/light/brief.md` require light and dark chassis plus six colors, but `docs/experience.md` Section 7.1 omits them from menus. This document places them under `View`.
8. **Equalizer in Stage.** `docs/experience.md` Section 5 defines `E` only for Library and Compact, omitting Stage. Decide whether `E` in Stage opens a floating EQ overlay or is a no-op.
9. **Banner em dashes.** `docs/experience.md` 7.4 uses em dashes in three error banners. This document replaces them with periods.
