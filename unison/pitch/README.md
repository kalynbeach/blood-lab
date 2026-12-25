# Pitch

Unison reports the first partial, the frequency that stops the fundamental band on a strobe tuner. A stiff string's upper partials run sharp. When the first partial is too weak to measure, the listener divides a strong low partial by its harmonic number. That estimate can run slightly sharp too. A signal containing only even harmonics is indistinguishable from a note an octave higher without other evidence.

## Streaming

Create one `Listener` per input rate. Feed complete interleaved frames at 16–192 kHz with 1–32 channels. The listener measures channel power after removing DC, switches when another input has twice the smoothed power, and reports a peak level with a falling envelope. All timing follows the sample count. The tests put a zero-allocation and zero-buffer-copy budget around streaming, including the first block.

Every 20 ms, the listener searches a Hann-windowed spectrum for harmonic peaks. It uses up to 160 ms of history, discounts the preceding string after a new attack, and waits for consistent candidates. A 24 Hz high-pass filter reduces handling rumble. The gate closes below 0.0005 RMS. Clarity measures how much of the window's energy the matched peaks explain. Two overlapping projections measure the phase advance of the lowest usable partial for fine tuning.

`aim` starts the reference at the current sample. Repeating the target preserves phase. The strobe independently demodulates harmonics 1 through 6. It advances by the change in a strong partial's measured phase divided by that partial's number. Each partial keeps its own previous phase so changing sources preserves the rotation. A sharp note rotates forward. Amplitudes use an 80 ms exponential smoother and the strongest band reads 1. A partial above the input Nyquist frequency has no measurement and reads 0.

## Reproduce the measurements

Run these commands from `unison/pitch`. The local workspace confines the WAV decoder dependency to the probe. The listener and pluck generator have no package dependencies.

```sh
blood build --release probe.main -o /tmp/unison-probe
/tmp/unison-probe /path/to/note.wav 82.407
/tmp/unison-probe --pluck 82.407
/tmp/unison-probe --bench 2
```

The probe prints each 20 ms observation and a summary to stderr. Supply the expected nominal frequency in Hz. Only the independent reference uses that hint. It searches ±5% around the nominal note with a Goertzel power scan on the first channel from 200 ms to 1 s after onset, then narrows the peak by interval search. The listener receives both channels and no target.

### Six open strings

I used the first three seconds of each [University of Iowa guitar sample](https://theremin.music.uiowa.edu/MISguitar.html) below. The files are named `Guitar.mf.sul<Suffix>.stereo.aif`. I converted the first note in each to signed 16-bit stereo WAV at the original 96 kHz with `ffmpeg -i input.aif -t 3 -c:a pcm_s16le output.wav`.

Onset is the first left-channel sample above 8% of the clip peak. First reading times have 20 ms resolution. The octave column counts all frames off by at least 600 cents across each entire clip. Missing frames and the 5th to 95th percentile range cover 200 ms to 2 s. The range is in cents relative to the independent reference. SD is the population standard deviation of valid raw readings from 500 ms to 2 s, including string drift.

| Suffix | Reference Hz | First ms | Octave frames | Missing / 90 | 5th to 95th cents | SD cents |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| E.E2B2 | 80.298 | 66 | 0 | 0 | −3.47 to 3.71 | 2.16 |
| A.A2B2 | 108.620 | 104 | 0 | 0 | −16.42 to 5.83 | 5.29 |
| D.D3B3 | 144.660 | 49 | 0 | 0 | −0.29 to 0.28 | 0.15 |
| G.G3B3 | 192.978 | 67 | 0 | 0 | −1.53 to 3.81 | 1.31 |
| B.B3 | 244.000 | 67 | 0 | 0 | −2.08 to 2.90 | 0.85 |
| _E.E4B4 | 325.171 | 62 | 0 | 4 | −1.08 to 0.29 | 0.49 |

The high E lost four consecutive readings at 1.86–1.92 s. The A reading slid down during the decay. A single reference over the early sustain cannot separate string motion from estimator error. These six clips informed development and cover one dynamic and one recording setup.

### Reference tone and cost

The four-second pluck uses four harmonics with successively faster decays and raised-cosine edges. At 48 kHz the independent peak estimates for 27.5, 82.407, 110, 329.628 and 1400 Hz were all within 0.001 cents. The Blood test checks the listener within 0.1 cents, both endpoints at zero and every sample at or below 0.5 in magnitude. I did not audition the tone.

On an Apple M1 Max with Blood 0.0.22, stereo took **1.33% of one core** at 48 kHz. Five warm runs took 387–433 ms per 30 seconds of audio. Mono took 1.35% at the median and 32 channels took 1.39%. Each run feeds 11,250 blocks of 128 frames with an 82 Hz harmonic stack on the last input, reads the level, pitch and six-band strobe every block, and checks the pitch within 0.01 Hz. All measured runs had zero errors. Run 0 includes acquisition and is excluded.

The percentages divide elapsed time by audio duration. On stereo, `/usr/bin/time -p` reported 2.39 s of user CPU and 2.42 s elapsed including warmup. A separate one-second macOS `sample` profile of a release build with symbols put 491 top-of-stack samples in the windowed phase projection and 145 in `Listener.feed`. Querying the strobe on every block dominates this workload. The measurement excludes capture, rendering, and the host UI.
