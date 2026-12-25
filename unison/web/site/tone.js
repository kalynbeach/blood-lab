const FADE = 0.008

export function tone({ output, pluck, ended }) {
  let current = null

  function hush() {
    if (!current) return
    const { context, gain, source } = current
    current = null
    gain.gain.setTargetAtTime(0, context.currentTime, FADE)
    source.stop(context.currentTime + FADE * 8)
  }

  return {
    hush,
    sound(id, hz) {
      hush()
      const voice = {}
      const context = output.use(voice)
      const samples = pluck(hz, context.sampleRate)
      const buffer = context.createBuffer(1, samples.length, context.sampleRate)
      buffer.copyToChannel(samples, 0)
      const source = new AudioBufferSourceNode(context, { buffer }), gain = new GainNode(context)
      source.connect(gain).connect(context.destination)
      Object.assign(voice, { context, source, gain })
      source.onended = () => {
        gain.disconnect()
        output.release(voice)
        if (current !== voice) return
        current = null
        ended(id)
      }
      current = voice
      source.start()
    },
  }
}
