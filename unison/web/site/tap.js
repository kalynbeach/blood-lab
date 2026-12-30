const FRAMES = 512

class Tap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.open = true
    this.port.onmessage = () => { this.open = false }
    this.start(1)
  }

  start(channels) {
    this.channels = channels
    this.block = new Float32Array(FRAMES * channels)
    this.at = 0
  }

  process([input], [output]) {
    const channels = input.length || 1, frames = output[0].length
    if (channels !== this.channels) this.start(channels)
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < channels; c++) this.block[this.at++] = input[c]?.[i] ?? 0
      if (this.at === this.block.length) {
        this.port.postMessage({ channels, block: this.block }, [this.block.buffer])
        this.start(channels)
      }
    }
    return this.open
  }
}

registerProcessor('unison-tap', Tap)
