# Blood lab

Things written in [Blood](https://github.com/anomalyco/blood).

## Plasma

A media player for macOS and the browser, from one codebase. It takes the best of iTunes 4, Winamp 2 and Windows Media Player 9 and gives them one original design.

![Library mode: sources on the left, a column browser and a track list](docs/images/library.png)

![Stage mode: a blue veil of light moving with the music](docs/images/stage.png)

![Compact mode: the player, equalizer and queue stacked](docs/images/compact.png)

- **Library** has a source list, column browser, search, smart playlists, ratings and play counts.
- **Compact** is a small player with a ten-band equalizer and the queue.
- **Stage** fills the window with one of seven visualizers, the album art or a video.

Playback is gapless or crossfaded, with a limiter. Your files are only ever read.

### Run it

You need macOS 15 or later with the Xcode command-line tools, Blood 0.0.26 and [Bun](https://bun.sh). The web build also needs LLVM 22's `wasm-ld`, from `brew install lld@22`. If yours is somewhere else, set `BLOOD_WASM_LD` to its path.

```sh
bun plasma/mac/bundle.ts && open plasma/mac/build/Plasma.app
bun plasma/web/build.ts && bun plasma/web/serve.ts
```

The web app opens at http://127.0.0.1:4173.

Pull requests that change Plasma's files run its checks on GitHub, and only the ones the change can affect: [code and tests](.github/workflows/plasma-blood.yml), [the web app](.github/workflows/plasma-web.yml) and [its sound](.github/workflows/plasma-sound.yml) on Linux, and [the Mac app](.github/workflows/plasma-mac.yml) on a Mac. GitHub is often short of Macs, so [another workflow](.github/workflows/ask-again-for-a-mac.yml) restarts any waiting Mac check about once a minute, up to twenty times. A new project needs a workflow of its own, limited to its own folder in the same way. If it needs a Mac, add its name to that workflow's list too.

### Read more

- [What Plasma is and what was decided](docs/plasma.md)
- [How it behaves](docs/experience.md)
- [How the code is divided](docs/architecture.md)
- [The Mac app](plasma/mac/README.md) and [the web app](plasma/web/README.md)

## Unison

A guitar tuner for macOS and the browser. It draws the string you play as a closed figure that winds left when flat, right when sharp, and stands still in color when it is in tune.

![Unison: a still green figure around the letter A, reading in tune](docs/images/unison-tuned.png)

```sh
bun unison/mac/bundle.ts && open unison/mac/build/Unison.app
bun unison/web/build.ts && bun unison/web/serve.ts
```

[How Unison works](unison/README.md)
