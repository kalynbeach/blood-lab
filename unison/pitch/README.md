# Pitch

Unison combines the first two partials, each weighted by its power and the square of its number, because a phase measured on a higher partial fixes the pitch more tightly. The fundamental alone is a poor guide on a real guitar. It can bend while the string's other partials hold still, probably because the body resonates near it. When both are too weak to measure, the listener divides the lowest strong partial by its harmonic number. A stiff string's upper partials run sharp, so the reading can sit under a cent above the first partial. A signal containing only even harmonics is indistinguishable from a note an octave higher without other evidence.

## Streaming

Create one `Listener` per input rate. Feed complete interleaved frames at 16–192 kHz with any number of channels. The listener hears the first 32, measures channel power after removing DC, switches when another input has twice the smoothed power, and reports a peak level with a falling envelope. All timing follows the sample count. The tests put a zero-allocation and zero-buffer-copy budget around streaming, including the first block.

Every 20 ms, the listener searches a Hann-windowed spectrum for harmonic peaks. It uses up to 160 ms of history, ignores the preceding string's first three partials after a new attack, and waits for consistent candidates. A 24 Hz high-pass filter reduces handling rumble. The gate closes below 0.0005 RMS. Clarity measures how much of the window's energy the matched peaks explain. Two overlapping projections measure the phase advance of each partial for fine tuning.

`aim` starts the reference at the current sample. Repeating the target preserves phase. The strobe independently demodulates harmonics 1 through 6. It advances by the partials the reading chose, and unwraps each one around its measured frequency, so the figure and the number agree. Each partial keeps its own previous phase so changing sources preserves the rotation. A sharp note rotates forward. Amplitudes use an 80 ms exponential smoother and the strongest band reads 1. A partial above the input Nyquist frequency has no measurement and reads 0.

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
| E.E2B2 | 80.298 | 66 | 0 | 0 | 1.09 to 2.51 | 0.36 |
| A.A2B2 | 108.620 | 104 | 0 | 0 | −9.00 to −7.83 | 0.28 |
| D.D3B3 | 144.660 | 49 | 0 | 0 | 0.89 to 2.40 | 0.48 |
| G.G3B3 | 192.978 | 67 | 0 | 0 | 5.18 to 8.19 | 0.48 |
| B.B3 | 244.000 | 67 | 0 | 0 | −2.22 to 1.69 | 0.47 |
| _E.E4B4 | 325.171 | 62 | 0 | 0 | −1.28 to 0.14 | 0.51 |

The reference follows the first partial, so a constant offset in the range column shows how far that partial sits from the rest of the string. On the A string a separate 300 ms analysis put the second and fourth partials within 2.5 cents of steady from 0.35 to 1.8 s while the first fell 20 cents. A listener that followed the first partial alone had an SD of 5.29 cents on that clip. These six clips informed development and cover one dynamic and one recording setup.

### Plucking again while the string rings

A new attack might be a new string or the same one. The listener first ignores the old string's low partials. It takes them back if the old string gains a fifth of the sound's power for 60 ms, or if it still reads as the old string after 200 ms.

I mixed the six clips above, scaled to equal peaks, so that a second pluck lands 0.2 to 1.5 s into a string that is never muted. A clip counts as wrong if any reading more than 250 ms after the second pluck is over 60 cents from the string just plucked.

| Second pluck | Clips | Wrong clips | Missing readings |
| --- | ---: | ---: | ---: |
| Same string, at half, equal and double level | 252 | 2 | 467 of about 14,500 |
| Another string, at equal and double level | 840 | 63 | 2,138 of about 48,300 |

The rule was chosen on these same mixes, so expect somewhat worse on other guitars. The errors that remain with another string mostly show the old one, still ringing about as loudly.

### Reference tone and cost

The four-second pluck uses four harmonics with successively faster decays and raised-cosine edges. At 48 kHz the independent peak estimates for 27.5, 82.407, 110, 329.628 and 1400 Hz were all within 0.001 cents. The Blood test checks the listener within 0.1 cents, both endpoints at zero and every sample at or below 0.5 in magnitude. I did not audition the tone.

On an Apple M1 Max with Blood 0.0.22, stereo took **1.38% of one core** at 48 kHz. Five warm runs took 411–415 ms per 30 seconds of audio. Each run feeds 11,250 blocks of 128 frames with an 82 Hz harmonic stack on the last input, reads the level, pitch and six-band strobe every block, and checks the pitch within 0.01 Hz. All measured runs had zero errors. Run 0 includes acquisition and is excluded.

The percentages divide elapsed time by audio duration. The measurement excludes capture, rendering, and the host UI.
