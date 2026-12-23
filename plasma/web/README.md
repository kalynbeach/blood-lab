# Plasma in a browser

From the workspace root run `bun plasma/web/build.ts`, then `bun plasma/web/serve.ts`. The server binds loopback and uses `PORT` or 4173. Set `BLOOD_WASM_LD` if wasm-ld is outside the Homebrew LLVM 22 install.

Serve `plasma/web/dist/` over HTTPS with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, and serve wasm as `application/wasm`.

The worker caches only the built shell. A new release activates after the last tab using the previous version closes. Keep the origin and port stable to retain the library and directory handles. Music plays through `plasma/web_audio`. Local video keeps the media element's clock and sends its sound through the same equalizer and limiter. Without cross-origin isolation the media element plays everything, with no equalizer, gapless joins or visualizer input.

## Verification

Run `bun plasma/web/check.js` after building with the shared panel and player. Set `CHROMIUM_HEADLESS_SHELL` to a Chromium headless shell with WebGPU support if the Playwright 1208 binary is unavailable. The check launches a muted temporary profile and two loopback origins. It uses the origin private file system and an invented tagged WAV. The quota and permission states are injected. The stale writer check advances the saved revision from another transaction. `--shell` runs just graphics, keyboard modes, browser shortcuts, idle and offline checks when the panel is a stub.

In Safari and Firefox, check folder input and drag and drop with nested directories, then reload and re-open the folder. Verify that ratings and playlist membership follow relative paths. Check real playback after a gesture, supported codecs, video sync, media keys, full screen, IME editing, keyboard focus and spoken names with a screen reader. Verify offline launch after closing every tab.
