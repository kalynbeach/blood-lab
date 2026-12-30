export function audio() {
  let context
  const users = new Set()

  function settle() {
    if (!context) return
    if (!users.size) {
      if (context.state === 'running') context.suspend().catch(() => {})
    } else if (context.state !== 'running' && !document.hidden) context.resume().catch(() => {})
  }

  for (const type of ['pointerup', 'click', 'keydown']) window.addEventListener(type, settle, true)
  document.addEventListener('visibilitychange', settle)

  function session() {
    if (navigator.audioSession) navigator.audioSession.type = users.has('microphone') ? 'play-and-record' : users.size ? 'playback' : 'auto'
  }

  return {
    use(user) {
      users.add(user)
      session()
      if (!context) {
        context = new AudioContext({ latencyHint: 'interactive' })
        context.onstatechange = settle
      }
      settle()
      return context
    },
    release(user) {
      if (!users.delete(user)) return
      session()
      settle()
    },
  }
}
