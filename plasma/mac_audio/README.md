# Plasma audio on macOS

The window borrows one engine for the lifetime of its event loop. Its dependency on `mac_audio` needs `caps: [.Fs, .Scheduler]` and `allow_ffi: true`.

```blood
provide { mac_audio.Native, std.tasks.PoolTasks } {
    let e = mac_audio.Engine.new(.Silent)
    defer mac_audio.Engine.close(move e)
    scope {
        let worker = fork { mac_audio.Engine.run(e) }
        defer std.tasks.Task.join_ok(move worker)
        defer e.shutdown()
        run_window(e)
    }
}
```

Use `.Silent` for real-time tests and `.Fast` for accelerated tests. Both render into memory. Only the shipped app should select `.Device`. A paused load leaves the device closed. Play, including a playing load, enables the first device open.

- `e.send(cmd, path)` borrows a `player.Cmd` and a resolved path for Load and Cue. Pass `""` for other commands. Volume takes effect at the next pull, with zero for mute. It ramps while sound is playing and is exact from the first frame when sound starts. The producer reads the other commands from an unbounded Blood channel. Disk access and decoder setup happen on that thread.
- Drain `e.poll()` each tick and route its events to the reducer. If `e.unplugged()` returns true, send the reducer `Msg.Pause`. Output has already paused. Send, copy and unplug detection need `mac_audio.Native`.
- `e.copy_heard(mut lr)` takes 4,096 floats. On success, pass them to `Scope.observe`. On failure the previous snapshot is unchanged. The signal includes EQ and limiting, before output volume.
- `e.limiting()` is true while the limiter has held a peak in the last tenth of a second.
- Shutdown closes the command channel. The scope joins the worker before disposal stops the unit and frees the ring. A decoder still opening a file can delay shutdown.

## Playback clock

Only the output advances the played cursor. Silence inserted during starvation does not move it. A seek retains the accumulated heard frames and assigns a new media offset. At a join the first consumed incoming frame starts a fresh clock. The final position precedes Advanced or Ended. The clock measures frames handed to Core Audio and excludes hardware latency.

The producer reads at most the free space reported for each mixer slot. It alone changes that slot between checking room and feeding the block. It keeps decoding while the ring is full so that the mixer can see EOF in time for a long fade. An unread join can be withdrawn. When that happens the producer keeps the rendered prefix and rebuilds the outgoing tail if it had already entered an overlap.

ExtAudioFile handles ordinary audio and labelled multichannel downmixing. For unlabelled channels, the first two carry left and right and each remaining channel contributes equally to both. MP3 timing comes from Core Audio or validated Xing or Info metadata. Files with no timing metadata can retain encoder delay or padding. AVAssetReader aligns movie audio to presentation time and fills a short tail with silence up to the asset duration.

For indexed native FLAC, a seek can start Core Audio near the target. The decoder checks fixed 4,096-sample blocks, 44.1 or 48 kHz, one or two channels, and 16 or 24 bits. It validates the frame sequence and checksums from a nearby seek point through the requested block, plus the final frame.

The new start must fall on a whole output frame. At 44.1 kHz, every 147 source frames become 160 output frames. Starting on a multiple of 147 blocks keeps rounding at EOF consistent with the original file. Core Audio must report the expected length and position in source frames and fill the first request. Otherwise playback starts from the ordinary decoder, already positioned at the same target. This includes short first reads near the end of a resampled file.

## Snapshot safety

The ring stores 16,384 stereo frames. Its producer may write at most 8,192 frames ahead of the played cursor. Each stereo pair is a single lock-free atomic 64-bit word. The producer publishes complete frames before advancing the head. The callback reads a published head, drains up to it, and publishes the tail. Cuts rewind only the unread head. The tail never goes backward.

A reader snapshots the tail, copies its preceding 2,048 frames into private storage, then checks the tail again. Advancing by at most 6,144 frames leaves the entire requested interval outside the writable half. A longer delay discards the snapshot. Release stores and acquire loads on the slots ensure that a reader observing any overwritten word also observes the tail movement that allowed it. This protects even a window thread suspended across several wraps.

## Offline checks

Run `blood test plasma/mac_audio` from the workspace. To exercise concurrent wraparound and simulated route changes with Clang, run these commands from this package with a private temporary directory in `TMPDIR`.

```sh
for sanitizer in address thread; do
    clang -O2 -g -Wall -Wextra -Werror -fsanitize="$sanitizer" tests/output.c \
        -framework AudioToolbox -framework CoreAudio -o "$TMPDIR/output-$sanitizer"
    "$TMPDIR/output-$sanitizer"
done
```

From the same directory, compare indexed FLAC reads against Core Audio through EOF and exercise fallback after an invalid seek point, a mismatched decoder position or a short first read.

```sh
clang -O2 -g -Wall -Wextra -Werror -fobjc-arc -fsanitize=address,undefined tests/flac.m \
    -framework AudioToolbox -framework AVFoundation -framework CoreMedia -framework Foundation \
    -o "$TMPDIR/flac"
"$TMPDIR/flac"
```

The hardware path pins the output unit to the selected default device and checks the route, nominal rate and callback heartbeat on the producer. A change or a stalled unit causes a restart at the same ring cursor. Two seconds after a pause or halt the unit closes, so a paused player never keeps the Mac awake, and Play opens it again. Losing a headphone route pauses playback. Bluetooth audio is treated as a headphone route, which can also pause on disconnecting a Bluetooth speaker. These checks simulate route changes. Hardware behavior and audible quality require separate listening tests.
