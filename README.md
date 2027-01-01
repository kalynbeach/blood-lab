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

You need macOS 15 or later, the Xcode command-line tools (Apple Clang 17 or newer), Blood 0.0.30 and [Bun](https://bun.sh). The web build also needs LLVM 22's `wasm-ld`, from `brew install lld@22`. If yours is somewhere else, set `BLOOD_WASM_LD` to its path.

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

## Upgrading Blood

Use the two manual T3 project scripts, or run their commands from the repository root.

- **Check Blood** (`bun tools/blood/action.ts check`) compares GitHub's main branch with the stable Blood CLI and summarizes intervening releases. It leaves the checkout and compiler alone. If main has moved beyond your local history, fetch it first.
- **Upgrade Blood** (`bun tools/blood/action.ts upgrade`) authorizes a full-send upgrade, including a PR, merge after verification and changing the Mac's default compiler after merge. It fetches main and starts a new Codex thread in a dedicated T3 worktree using the [upgrade instructions](tools/blood/upgrade.md) from that commit. If the target branch already exists, resume its thread. Other PRs stay untouched.

The launcher needs Git, Bun, a running T3 Code project with the `t3` CLI and Codex, and the full-send, file-pr and babysit-pr skills. It uses the stable channel after full rollout. Neither action runs on a schedule.

On an Apple silicon Mac, run `bun tools/blood/verify.ts` to check, lint and test every workspace and exercise the signed apps, CLI and browser builds. Install the locked compiler with `blood toolchain install X.Y.Z` first. The verifier selects it for its subprocesses and disables test verdict caching. Use a workspace directory to rerun one app, for example `bun tools/blood/verify.ts archive` or `bun tools/blood/verify.ts .` for Plasma.

Verification needs a logged-in desktop session, the build tools above, FFmpeg and the Playwright Chromium shell (`bunx playwright@1.58.2 install --only-shell chromium`). Local browser audio checks measure the equalizer and limiter. CI runs the full sound suite. When adding an app, register its builds and runtime checks in [the verifier](tools/blood/verify.ts).
