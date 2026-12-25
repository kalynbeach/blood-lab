# Unison in a browser

From the repository root run `bun unison/web/build.ts`, then `bun unison/web/serve.ts`. The server binds loopback and uses `PORT` or 4180. Set `BLOOD_WASM_LD` if wasm-ld is outside the Homebrew LLVM 22 install.

`dist/` is a static site. Serve it over HTTPS, because browsers only open the microphone on a secure page. Loopback counts as secure. No cross-origin isolation headers are needed. `offline.js` holds a hash of every file and refuses files from another release, so do not let a host rewrite them. A new release takes over after the last tab closes.

`dist/Unison.html` is the whole tuner in one file. It hears the microphone from `file:` in Chromium's headless shell, where permission is granted by a flag. It has not been tried in other browsers. A `file:` page has no service worker and cannot be installed.

## How it runs

- `site/tap.js` runs in an AudioWorklet and posts 512-frame interleaved blocks with every channel the track offers. The page hands them to `panel.hear` before the next step. Blocks that arrive while the page is hidden are dropped, and the listener starts fresh when it returns.
- Audio is resampled by the browser, so the pitch reader always gets the rate of the `AudioContext`.
- Rest stops the tracks, lets the screen sleep and suspends audio. When nothing moves, nothing is drawn.
- A refusal that takes longer than 400 ms while the browser would still ask counts as a dismissal and returns to Off. Any other refusal is Denied. Denied returns to Off when the person allows the microphone in the browser.
- `Cmd.Privacy` does nothing here, because a page cannot open browser settings. On `Platform.Web` the panel says it in words.
- `build.ts` changes named lines of the toolchain's `ui.web` and stops if one is missing or appears twice.
- `ui.web` paints boxes and text only. `site/vectors.js` adds lines, curves, arcs, dashes and flat triangles above the boxes and below the text of the same layer. It joins neighbouring curves with the same ink into one path, so a ring has no seams. It ignores the tail feather of a pulse and uses the first color of a shaded triangle. Icons, glyph atlases and images are not drawn and log an error.
- The panel exports changes to its spoken reading to the polite live region already mounted by `ui.web`. The browser mirrors selected choices as pressed buttons.
- Tunings and Settings each provide a surface the size of their list. A transparent browser scroller covers the visible part. The browser handles touch momentum and cancels a pending press on a drag. Scroll events move the panel through the same path as wheel input.
- `site/text.js` uses the Blood text run’s cap trim and height to distinguish single lines from paragraphs. It wraps paragraphs at measured word boundaries and shortens overflowing labels with an ellipsis.
- `#demo=NAME` shows one state from `panel.demo`. `#demo=play` runs a scripted session. Neither opens the microphone.

## Verification

Run `bun unison/web/check.ts` after a build. Add part of a case name to run only those. It uses the Playwright 1208 headless shell, or `CHROMIUM_HEADLESS_SHELL`. Set `UNISON_SHOTS` to a folder to keep screenshots. Buttons are found by the names at the top of the file.

Sound reaches the page through the real `getUserMedia` and worklet from generated WAV files. Missing, busy, dismissed and unplugged microphones are injected, as are the hidden page and the wake lock. Frame time is the script time of each animation frame while listening. It leaves out rasterizing and compositing.

Check by hand on a phone: Safari's prompt, a call or Siri interrupting, locking and unlocking, the silent switch, safe areas, and adding to the Home Screen.
