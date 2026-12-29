import { openAudio, unavailable } from './audio/audio.js'

export function playback({ resolve, notify, warning, video }) {
  let epoch = 0, queued = 0, current, deferred, level = 1, playing = false, at = 0
  const emit = event => {
    if (event.type === 'Ended' && deferred) {
      event = { ...deferred, type: 'RepeatFailed' }
      deferred = null
    }
    if (event.type === 'Advanced') current = event.track
    notify(event)
  }
  const audio = unavailable() ? null : openAudio({ emit, video })
  let elapsed = 0, last = 0, jumping = false, loading
  function time() {
    if (!video.src || !current) return
    const ms = Math.round(video.currentTime * 1000)
    if (!jumping && !video.seeking) elapsed += Math.max(0, ms - last)
    last = ms
    emit({ type: 'Position', track: current, ms, heard: elapsed })
  }
  video.ontimeupdate = time
  video.onseeking = () => { jumping = true }
  video.onseeked = () => {
    jumping = video.seeking
    last = Math.round(video.currentTime * 1000)
  }
  video.onended = () => emit({ type: 'Ended', track: current })
  video.onerror = () => {
    if (video.src) emit({ type: 'Failed', track: current, missing: false })
  }
  function startVideo() {
    const token = epoch
    const started = audio ? audio.playVideo() : video.play()
    started.catch(error => {
      if (epoch === token && error.name !== 'AbortError') emit({ type: 'Failed', track: current, missing: false })
    })
  }
  function halt() {
    epoch++
    queued++
    current = deferred = loading = null
    audio?.halt()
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
      audio?.cue(null)
    }
    const token = epoch, request = queued
    const live = () => token === epoch && (!cue || request === queued)
    let file
    if (cue && !audio) return
    try {
      file = await resolve(command, !cue)
      if (!live()) return
      if (cue) {
        await loading
        if (live()) await audio.cue({ ...command, file })
      }
      else if (audio && !command.video) await audio.load({ ...command, file, at, play: playing })
      else {
        elapsed = 0
        jumping = false
        last = at
        if (!audio) video.volume = level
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
      case 'Uncue': queued++; deferred = null; return audio?.cue(null)
      case 'Play': playing = true; return video.src ? startVideo() : audio?.play()
      case 'Pause':
        playing = false
        if (!audio) return video.pause()
        return video.src ? audio.pauseVideo() : audio.pause()
      case 'Halt': return halt()
      case 'Seek':
        at = command.ms
        if (video.src) video.currentTime = at / 1000
        else audio?.seek(at)
        return
      case 'Volume':
        level = command.value
        if (audio) audio.volume(level)
        else video.volume = level
        return
      case 'Equalize':
        if (audio) audio.equalize(command)
        else if (command.on) warning('The equalizer and gapless playback need a cross-origin isolated page.')
        return
    }
  }
  return { run, copyHeard: out => audio ? audio.copyHeard(out) : out.fill(0), limiting: () => !!audio?.limiting }
}
