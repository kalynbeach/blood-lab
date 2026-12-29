function place(element, slot) {
  element.hidden = !slot?.visible
  if (element.hidden) return
  const [x, y, w, h] = slot.rect
  const [cx, cy, cw, ch] = slot.clip
  Object.assign(element.style, {
    transform: `translate(${x}px, ${y}px)`, width: w + 'px', height: h + 'px',
    borderRadius: slot.radii.map(r => r + 'px').join(' '),
    clipPath: !cw && !ch ? 'none' : `inset(${Math.max(0, cy-y)}px ${Math.max(0, x+w-cx-cw)}px ${Math.max(0, y+h-cy-ch)}px ${Math.max(0, cx-x)}px)`,
  })
}

export function media({ module, video, size, resolve, notify }) {
  const cover = document.querySelector('#cover')
  const session = navigator.mediaSession
  let current, worker, url
  function publish() {
    if (session && window.MediaMetadata) {
      session.metadata = current ? new MediaMetadata({
        title: current.title, artist: current.artist, album: current.album,
        artwork: url ? [{ src: url, type: 'image/png' }] : [],
      }) : null
    }
  }
  if (session) {
    const actions = {
      play: () => notify({ type: 'Play' }), pause: () => notify({ type: 'Pause' }),
      nexttrack: () => notify({ type: 'Next' }), previoustrack: () => notify({ type: 'Previous' }),
      stop: () => notify({ type: 'Stop' }),
      seekto: e => notify({ type: 'Seek', ms: Math.round(e.seekTime * 1000) }),
      seekbackward: e => notify({ type: 'Nudge', ms: -Math.round((e.seekOffset ?? 5) * 1000) }),
      seekforward: e => notify({ type: 'Nudge', ms: Math.round((e.seekOffset ?? 5) * 1000) }),
    }
    for (const [action, run] of Object.entries(actions)) {
      try { session.setActionHandler(action, run) } catch {}
    }
  }
  async function metadata(command) {
    current = command
    worker?.terminate()
    if (url) URL.revokeObjectURL(url)
    url = null
    cover.hidden = true
    size(2, 0, 0)
    publish()
    if (!command || command.video) return
    const art = await resolve(command).catch(() => null)
    if (!art || current !== command) return
    worker = new Worker('./scan.js', { type: 'module' })
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (!data || current !== command) return
      const { image, preview } = data
      cover.width = image.width
      cover.height = image.height
      cover.getContext('2d').drawImage(image, 0, 0)
      image.close()
      url = URL.createObjectURL(preview)
      publish()
      size(2, cover.width, cover.height)
    }
    worker.postMessage({ module, art })
  }
  video.onresize = () => size(3, video.videoWidth, video.videoHeight)
  video.onemptied = () => size(3, 0, 0)
  function paint(slots, flags) {
    place(cover, slots.find(s => s.slotId === 2))
    place(video, flags & 8 && slots.find(s => s.slotId === 3))
    if (session) {
      const state = flags & 1 ? 'playing' : current ? 'paused' : 'none'
      if (session.playbackState !== state) session.playbackState = state
    }
  }
  return { metadata, paint }
}
