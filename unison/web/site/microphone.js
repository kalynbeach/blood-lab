const HUMAN = 400
const PSEUDO = ['', 'default', 'communications']

const permission = async () => {
  try {
    return await navigator.permissions.query({ name: 'microphone' })
  } catch {
    return null
  }
}

async function inputs() {
  const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? []
  return all.filter(d => d.kind === 'audioinput' && !PSEUDO.includes(d.deviceId)).map((d, i) => ({
    id: d.deviceId, name: d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || `Microphone ${i + 1}`,
  }))
}

export function microphone({ input, tap, tune, heard, report }) {
  let serial = 0, open = null, loaded = null, lock = null, watched = null, status = 'Off'

  function say(next, why = '') {
    status = next
    report({ type: 'Mic', status, why })
  }

  async function list() {
    const all = await inputs()
    report({ type: 'Devices', all })
    return all
  }

  async function allowed() {
    const now = await permission()
    if (now && !watched) {
      watched = now
      now.onchange = () => { if (status === 'Denied' && now.state !== 'denied') say('Off') }
    }
    return now?.state
  }

  async function bright() {
    if (!open || lock || document.hidden || !navigator.wakeLock) return
    try {
      const held = await navigator.wakeLock.request('screen')
      if (!open || lock) return void held.release()
      lock = held
      held.onrelease = () => { if (lock === held) lock = null }
    } catch {}
  }

  function release() {
    serial++
    if (open) {
      for (const track of open.stream.getTracks()) track.stop()
      open.source.disconnect()
      open.node.port.onmessage = null
      open.node.port.postMessage('stop')
      open.node.disconnect()
      open = null
    }
    lock?.release()
    lock = null
    input.release('microphone')
  }

  async function refuse(error, waited) {
    const turn = serial
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      const state = await allowed()
      if (turn === serial) say(state === 'prompt' && waited > HUMAN ? 'Off' : 'Denied')
    } else if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      say('Missing')
    } else if (error.name === 'NotReadableError') {
      say('Failed', 'The microphone is busy. Close other apps that use it and try again.')
    } else {
      console.warn(error)
      say('Failed', 'The microphone could not start.')
    }
  }

  async function lost() {
    release()
    const turn = serial
    const [state, all] = await Promise.all([allowed(), list()])
    if (turn !== serial) return
    if (state === 'denied') say('Denied')
    else if (!all.length) say('Missing')
    else say('Failed', 'The microphone stopped. It may have been unplugged.')
  }

  async function listen(device) {
    release()
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
      return say('Failed', window.isSecureContext ? 'This browser cannot use the microphone.' : 'The microphone needs a secure page. Open Unison over HTTPS.')
    }
    const turn = serial, asked = performance.now()
    status = 'Asking'
    let stream
    try {
      const context = input.use('microphone')
      loaded ??= context.audioWorklet.addModule(tap)
      loaded.catch(() => { loaded = null })
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false, noiseSuppression: false, autoGainControl: false,
          channelCount: { ideal: 32 }, ...device && { deviceId: { exact: device } },
        },
      })
      await loaded
      if (turn !== serial) return stream.getTracks().forEach(track => track.stop())
      const source = context.createMediaStreamSource(stream)
      const node = new AudioWorkletNode(context, 'unison-tap', { channelCountMode: 'max', channelInterpretation: 'discrete' })
      node.port.onmessage = ({ data }) => { if (!document.hidden) heard(data) }
      source.connect(node).connect(context.destination)
      open = { stream, source, node, rate: context.sampleRate }
      stream.getAudioTracks()[0].onended = lost
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop())
      if (turn !== serial) return
      release()
      return refuse(error, performance.now() - asked)
    }
    tune(open.rate)
    say('Live')
    bright()
    allowed()
    list()
  }

  navigator.mediaDevices?.addEventListener?.('devicechange', list)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !open) return
    tune(open.rate)
    bright()
  })
  window.addEventListener('pagehide', () => {
    if (!open && status !== 'Asking') return
    release()
    say('Off')
  })
  allowed().then(state => { if (state === 'granted') list() })

  return { listen, rest: release }
}
