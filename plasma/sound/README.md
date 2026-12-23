# Plasma sound

Both hosts feed interleaved 48 kHz stereo `f32`. Counts, room and offsets are in **frames**. A short feed leaves the suffix with the decoder. Call `finish` only after the last pair has been accepted. Call `reset` on a load or seek to clear both queues and begin a 1,440-frame ramp.

## Joins

The player chooses the overlap policy. Pass the resulting frame count to `join` for each cue. Keep enough decoded audio ahead to see EOF before the fade should start. Each FIFO holds 13 seconds. The mixer bounds the overlap by the actual remaining material and starts it only when the current deck is finished and the incoming deck has samples.

Only `Rendered.frames` pairs were produced. When `advanced` is present, its zero-based offset is the first frame of the new track, including any overlap. Switch the incoming decoder to `Now` immediately, and schedule the listener event at that offset. The old deck's remaining fade occupies a protected part of the `Next` FIFO. Dropping or replacing the following cue leaves that tail playing. A short render without `ended` needs more input. `ended` lands just past the last produced pair.

The limiter previews up to 48 available frames through a copy of the EQ state. It consumes only the output frames, so the host has no delay to subtract or drain. Leave at least 48 extra frames buffered for the full attack. Shorter input still gets peak protection. The ceiling applies to sample peaks, with one gain for both channels.

## Picture time

Pass the most recent 2,048 heard stereo frames and elapsed seconds to `observe`. The two channels share one complex FFT. Adding the powers at opposing bins cancels the cross terms, so even opposite-phase audio drives the spectrum.

The scope accumulates 15 Hz ticks in `f64`. It samples the level envelopes at every crossed grid line and sends only the fractional tick as `step`. Pausing holds the clock and scroll while the amplitudes decay.

The shader gets seconds modulo 94,248 ticks (6,283.2 seconds). This is the nearest whole grid line to 2,000π seconds for the shader's thousandth-radian rates. It preserves exactly 188,496 cycles of the 30 Hz scroll per wrap. Other shader rates can have a small phase change at the seam. The largest `f32` spacing stays below 0.49 ms, or 1/64 cycle after multiplying by 30. The clock tests cover a wrap and 120 consecutive updates after a simulated day.
