# Unison

A guitar tuner for macOS and the browser, written in Blood. It draws the string you play as a closed figure. A flat string winds the figure left and a sharp string winds it right. When the string is in tune the figure stands still, the outer ring closes, and color appears for the first time.

![A flat A string: white petals wound to the left inside an open ring, reading minus 12.4 cents](../docs/images/unison-flat.png)

![The same string in tune: a still green figure with a filled center](../docs/images/unison-tuned.png)

- **Shape.** The petals follow the measured strength of the string's first six harmonics, so each string looks different. Each tuned string keeps a small portrait.
- **Motion.** The figure turns at the real difference between your string and the target. Half a hertz sharp turns it half a turn a second.
- **In tune** means within 2 cents for half a second. A string loses its mark after half a second more than 3 cents out. In automatic, a note more than 100 cents from every string asks which one it is and leaves the marks alone.
- **Tunings.** Ten are built in, with 4, 6 or 7 strings. Raise or lower any string by a semitone to make your own.
- **Any note** follows the nearest semitone and shows it on a moving scale.
- **Sound stays on the device.** Nothing is recorded or sent.

## Run it

You need macOS 15 or later with the Xcode command-line tools, Blood 0.0.27 and [Bun](https://bun.sh). The web build also needs LLVM 22's `wasm-ld`, from `brew install lld@22`. If yours is somewhere else, set `BLOOD_WASM_LD` to its path.

```sh
bun unison/mac/bundle.ts && open unison/mac/build/Unison.app
bun unison/web/build.ts && bun unison/web/serve.ts
```

The web app opens at http://127.0.0.1:4180. Add `#demo=play` to watch a scripted session without a microphone.

## Keys

| Key | Does |
| --- | --- |
| Space | Starts or stops listening |
| 1 to 7 | Holds a string, from the lowest |
| A | Returns to automatic |
| N | Any note |
| T | Plays or stops the reference tone |
| [ and ] | Moves A4 by 1 Hz, or by 0.1 Hz with Shift |
| Escape | Stops the tone or closes a list |

## How the code is divided

| Package | Holds |
| --- | --- |
| `pitch` | Samples in, frequency and harmonics out. [How it listens and how it was measured](pitch/README.md) |
| `tuner` | Notes, tunings, settings and the one state machine that decides what is in tune |
| `panel` | The whole interface, drawn with `pkg/ui` |
| `mac` | The AppKit window, Core Audio input and output, and the settings file |
| `web` | The page, microphone, sound and offline copy. [How the web app runs](web/README.md) |
| `brand` | The script that draws the icons |

`pitch`, `tuner` and `panel` are pure Blood and are the same in both apps. A host moves samples in, runs the commands that come out, and reports what happened.

## Check it

From `unison/`:

```sh
blood check && blood test
bun web/build.ts && bun web/check.ts
bun mac/bundle.ts && bun mac/check.ts
APP=mac/build/Unison.app/Contents/MacOS/Unison
$APP --hear FILE.wav --trace
$APP --render tuned OUT.png --size 960x640 --scale 2
blood run shoot.main
```

`--hear` plays a file through the same path as the microphone and prints what the tuner would show. `--render` draws one named state without a window. `shoot` prints its options and draws every state at any size. `web/check.ts` plays generated tones into headless Chromium's microphone. `mac/check.ts` checks the signed app's readings, drawing and reference tones without making a sound. Add `--window` to open its window too.

Pull requests that change Unison run [the tests and the web app](../.github/workflows/unison-web.yml) on Linux and [the Mac app](../.github/workflows/unison-mac.yml) on a Mac.
