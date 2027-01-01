# Archive

Find the sets and tracks that reference a sample, inspect a saved arrangement, or compare two versions without opening Live. Archive works locally on macOS. It reads set files and sample paths. It never needs audio content.

## Try the fixture

Use an Apple silicon Mac, the Xcode command-line tools (Apple Clang 17 or newer), Blood 0.0.30 and system Ruby. Run these commands from this directory. The first build fetches Blood's pinned XML package.

```sh
./build.sh
export ARCHIVE_HOME="$(mktemp -d /private/tmp/archive-index.XXXXXX)"
ROOT="$(ruby fixtures/create.rb)"
build/archive scan "$ROOT"
build/archive sample 'Library/Felt Kick.wav'
build/archive uses 'Felt Kick.wav'
build/archive compare 'Glasshouse Project/Tide 01.als' 'Glasshouse Project/Tide 02.als'
open -n --env ARCHIVE_HOME="$ARCHIVE_HOME" build/Archive.app
```

1. In **Samples**, search for **Felt Kick**. The file in Library has three uses on Pulse. Two come from Simpler and one from a clip. The copy under Relay has one use on Counterpoint. The CLI's filename search returns all four.
2. Select **Tide 02** in the results to open its track. Choose **Haze** to see the Echo device and the first clip at beat 8.5. Click a sample reference to find its other uses.
3. Compare against **Tide 01**. Check the change from 114 to 118 BPM, the earlier clip start, and Sketch becoming Keys. The overview strips fit each set's own duration. The detail rows give beat positions.
4. In **Issues**, inspect the two candidates for Dust.wav, the missing Torn.wav, and the external Outside.wav. A path match identifies a reference in the saved set. It cannot tell you whether the sample was audible or safe to delete.

The fixture contains three synthetic XML sets and five empty files. The generator prints a new temporary folder. The index is separate. Keep the terminal's `ARCHIVE_HOME` for the rest of this demo.

## Use a folder of projects

In a fresh shell, open `build/Archive.app` and choose a folder. The app and `build/archive` use the same index under `~/Library/Application Support/Archive` by default. Keep this directory private. Its JSON includes original absolute references, clip and track names, and other project metadata.

Choose one folder containing your projects and shared samples. **Choose folder** replaces the current snapshot. **Rescan** refreshes the same folder. Select a moved folder again to rebuild from its new location. Use a different absolute `ARCHIVE_HOME` outside the source tree for a separate collection. Use physical paths without symbolic links, including `/private/tmp` on macOS.

| Action | Shortcut |
| --- | --- |
| Choose a folder or rescan | ⌘O or ⌘R |
| Find a sample by selecting its file | ⌘P |
| Switch to Sets, Samples, or Issues | ⌘1, ⌘2, ⌘3 |
| Filter sets by path, track or device, or filter samples by path | ⌘F |
| Select the first match, then move through the list | Return, then ↑ or ↓ |
| Leave comparison | Esc |

## Ask the CLI

```sh
build/archive scan
build/archive sets Echo
build/archive samples Kick
build/archive inspect 'Glasshouse Project/Tide 02.als'
build/archive --json sample 'Library/Felt Kick.wav'
build/archive possible 'Library/Dust.wav'
build/archive issues
build/archive catalog
```

Use root-relative set paths from `sets`. For a sample, pass the inventoried path or its absolute spelling. The human-readable `sample` command shows verified uses and possible uses separately. With `--json`, use `sample` for matches and `possible` for candidates. An absent path returns an empty JSON list. Check `samples` for inventory membership. `xml` accepts decompressed Live XML on standard input and emits the reader's JSON without indexing.

Exit 0 means success. Exit 1 means I/O failed. Exit 2 means invalid input, a failed root scan or a damaged index. Exit 3 means the command returned data from a partial scan. Run `issues` to check omissions. Unresolved sample references alone do not mean the scan failed.

## What the evidence covers

- **Live 11** was checked against saved sets. Independent XML queries agreed on creator, track count, sample reference count, arrangement clip count, and tempo. This checks those fields only.
- **Live 12** has synthetic coverage for MainTrack, devices, session and arrangement clips, and sample references. Real Live 12 projects remain unverified.
- Legacy directory steps have a reader test. Full compatibility with Live 9, 10, or other versions is unverified. The parser recognizes structure rather than trusting the version string.

See [the index model](MODEL.md) and [the Blood reader](reader/README.md) for boundaries and known gaps.

## Verify locally

```sh
blood check
blood test
blood lint
./build.sh
ruby fixtures/verify.rb
```

Run verification in a logged-in macOS desktop session. The script creates isolated stores and projects. It tests changes, moves, damaged inputs, skipped links, restart and source integrity. It compares the signed app's results with the CLI, including a partial index.

The app orders a nonactivating test window behind the desktop and uses ScreenCaptureKit to capture only that window. The [pixel checks](fixtures/pixels.swift) verify the selected set, arrangement orientation and track highlight after keyboard navigation and a rescan. The script does not exercise the visible folder picker, mouse input, VoiceOver or system preferences.

The [Archive workflow](../.github/workflows/archive-mac.yml) runs these checks on macOS for changes to Archive's code, fixtures, build or toolchain. If verification fails, the job uploads only the synthetic window images for seven days. To keep the images and fixture results locally, pass a new directory to `ruby fixtures/verify.rb`.
