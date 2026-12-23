function openAudio({ emit }) {
  let track, ms, heard, started, duration, timer, cue
  function pause() {
    if (!timer) return
    clearInterval(timer)
    timer = 0
    const elapsed = performance.now() - started
    ms += elapsed
    heard += elapsed
  }
  function play() {
    if (!track || timer) return
    started = performance.now()
    timer = setInterval(() => {
      const now = performance.now()
      ms += now - started
      heard += now - started
      started = now
      emit({ type: 'Position', track, ms: Math.round(ms), heard: Math.round(heard) })
      if (duration && ms >= duration) {
        pause()
        if (!cue) emit({ type: 'Ended', track })
        else {
          const next = cue
          load({ ...next, at: 0, play: true })
          emit({ type: 'Advanced', track })
        }
      }
    }, 200)
  }
  function load(command) {
    pause()
    cue = null
    track = command.track
    ms = command.at
    heard = 0
    duration = command.duration
    emit({ type: 'Loaded', track, duration })
    if (command.play) play()
  }
  return {
    load, play, pause,
    halt() { pause(); track = null; cue = null },
    cue(command) { cue = command },
    seek(at) { ms = at; started = performance.now() },
    volume() {}, equalize() {}, copyHeard(out) { out.fill(0) },
  }
}

export function playback({ wasm, resolve, notify, video }) {
  let epoch = 0, queued = 0, current, deferred, level = 1, playing = false, at = 0
  const emit = event => {
    if (event.type === 'Ended' && deferred) {
      event = deferred
      deferred = null
    }
    if (event.type === 'Advanced') current = event.track
    notify(event)
  }
  const audio = openAudio({ wasm, emit })
  let elapsed = 0, last = 0, loading
  function time() {
    if (!video.src || !current) return
    const ms = Math.round(video.currentTime * 1000)
    if (!video.seeking) elapsed += Math.max(0, ms - last)
    last = ms
    emit({ type: 'Position', track: current, ms, heard: elapsed })
  }
  video.ontimeupdate = time
  video.onseeked = () => { last = Math.round(video.currentTime * 1000) }
  video.onended = () => emit({ type: 'Ended', track: current })
  video.onerror = () => {
    if (video.src) emit({ type: 'Failed', track: current, missing: false })
  }
  function startVideo() {
    const token = epoch
    video.play().catch(error => {
      if (epoch === token && error.name !== 'AbortError') emit({ type: 'Failed', track: current, missing: false })
    })
  }
  function halt() {
    epoch++
    queued++
    current = deferred = loading = null
    audio.halt()
    if (video.src) {
      video.pause()
      URL.revokeObjectURL(video.src)
      video.removeAttribute('src')
      video.load()
    }
  }
  async function open(command) {
    const cue = command.type === 'Cue'
    if (!cue) {
      halt()
      current = command.track
      playing = command.play
      at = command.at
    } else {
      queued++
      deferred = null
      audio.cue(null)
    }
    const token = epoch, request = queued
    const live = () => token === epoch && (!cue || request === queued)
    let file
    if (cue && (command.video || video.src)) return
    try {
      file = await resolve(command, !cue)
      if (!live()) return
      if (cue) {
        await loading
        if (live() && !video.src) await audio.cue({ ...command, file })
      }
      else if (!command.video) await audio.load({ ...command, file, at, play: playing })
      else {
        elapsed = 0
        last = at
        video.volume = level
        video.onloadedmetadata = () => {
          if (!live()) return
          video.currentTime = at / 1000
          emit({ type: 'Loaded', track: current, duration: Math.round(video.duration * 1000) })
          if (playing) startVideo()
        }
        video.src = URL.createObjectURL(file)
      }
    } catch {
      if (!live()) return
      const event = { type: 'Failed', track: command.track, missing: !file }
      if (cue && command.track === current) deferred = event
      else emit(event)
    }
  }
  function run(command) {
    switch (command.type) {
      case 'Load': return loading = open(command)
      case 'Cue': return open(command)
      case 'Uncue': queued++; deferred = null; return audio.cue(null)
      case 'Play': playing = true; return video.src ? startVideo() : audio.play()
      case 'Pause': playing = false; return video.src ? video.pause() : audio.pause()
      case 'Halt': return halt()
      case 'Seek':
        at = command.ms
        if (video.src) video.currentTime = at / 1000
        else audio.seek(at)
        return
      case 'Volume': level = video.volume = command.value; return audio.volume(level)
      case 'Equalize': return audio.equalize(command)
    }
  }
  return { run, copyHeard: out => audio.copyHeard(out) }
}
