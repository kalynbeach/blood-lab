class Recorder extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new Float32Array(4096)
    this.at = 0
  }

  process([input]) {
    for (let i = 0; i < 128; i++) {
      this.block[this.at++] = input[0]?.[i] ?? 0
      this.block[this.at++] = input[1]?.[i] ?? 0
    }
    if (this.at === this.block.length) {
      this.port.postMessage(this.block)
      this.at = 0
    }
    return true
  }
}
registerProcessor("recorder", Recorder)
