# Plasma in a browser

From the workspace root run `bun plasma/web/build.ts`, then `bun plasma/web/serve.ts`. The server binds loopback and uses `PORT` or 4173. Set `BLOOD_WASM_LD` if wasm-ld is outside the Homebrew LLVM 22 install.

Serve `plasma/web/dist/` over HTTPS with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, and serve wasm as `application/wasm`.

The worker caches only the built shell. The build writes a hash of every file into `offline.js`, and an install that meets a file from another release is refused whole. A file missing from the cache is fetched only if it still matches its hash, so a page never mixes two releases. Do not let a host rewrite the files. A new release activates after the last tab using the previous version closes. Keep the origin and port stable to retain the library and directory handles. Music plays through `plasma/web_audio`.

Each save adds a new numbered copy of the library to IndexedDB and removes the copies before the last good one. Chromium drops the last write of a closing page if it holds a value over 64 KiB or a folder handle, so a copy is stored in small pieces and the handles have their own store. Adding fails if another tab already wrote that number, so a stale tab cannot replace newer work. When the newest copy cannot be read, the next older one is tried. Choosing a new folder for an entry stores its handle under a new key, so a library always opens the folder it was saved with. A change made just before the page closes is queued before it goes. If it lands in the few milliseconds while another save is finishing, Chromium can still drop it.

Files dropped or picked on their own share one folder entry and are told apart by size, modification time and name. Browsers keep no handle to them, so after a reload they need to be added again. Cancelling keeps only the files that were already listed.

Rescanning a directory opens each file and reuses its original tags and duration when the folder handle, relative path, size and nonzero modification time still match. Edits that preserve both size and modification time can go undetected. Missing and failed tracks are probed again. A replacement directory gets a fresh `reopen:` key because a cancelled scan can leave the previous directory's tracks under that key. After each page load, a replacement needs one complete scan before its metadata can be reused.

`site/rows.js` gives screen readers the visible rows of each list, never the whole library.

Local video keeps the media element's clock and sends its sound through the same equalizer and limiter. Without cross-origin isolation the media element plays everything, with no equalizer, gapless joins or visualizer input.

## Verification

Run `bun plasma/web/check.js` after building with the shared panel and player. Set `CHROMIUM_HEADLESS_SHELL` to a Chromium headless shell with WebGPU support if the Playwright 1208 binary is unavailable. The check launches a muted temporary profile and three loopback origins, one with a file from another release. It uses the origin private file system and invented WAVs. The quota and permission states are injected. The stale writer check adds the next copy from another transaction and closes the page before the refused save has ended. `--shell` runs just graphics, keyboard modes, browser shortcuts, idle and offline checks when the panel is a stub.

In Safari and Firefox, check folder input and drag and drop with nested directories, then reload and re-open the folder. Verify that ratings and playlist membership follow relative paths. Check real playback after a gesture, supported codecs, video sync, media keys, full screen, IME editing, keyboard focus and spoken names with a screen reader. Verify offline launch after closing every tab.
