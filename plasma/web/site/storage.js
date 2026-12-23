function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('plasma', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('library')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function storage({ restore, snapshot, notify, warning }) {
  let last = -Infinity, closing, retrying = false, progressed = false
  let db, revision = 0, good, timer, blocked = false, pending = false, writing = false
  const handles = new Map()
  try {
    db = await database()
    const record = await new Promise((resolve, reject) => {
      const request = db.transaction('library').objectStore('library').get('state')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    if (record) {
      revision = record.revision
      const opened = [record.latest, record.previous].find(copy => copy && restore(copy.text))
      if (opened) {
        good = opened
        for (const [key, handle] of good.handles) handles.set(key, handle)
      }
      if (opened !== record.latest) {
        await new Promise((resolve, reject) => {
          const tx = db.transaction('library', 'readwrite')
          tx.objectStore('library').put(record, 'damaged-' + revision)
          tx.oncomplete = resolve
          tx.onabort = () => reject(tx.error)
        })
        warning('The saved library was damaged. Plasma kept a copy and opened ' + (opened ? 'the version before it.' : 'an empty library.'))
      }
    }
  } catch {
    blocked = true
    warning('Browser storage is unavailable. This library will last until the tab closes.')
  }

  function failed() {
    writing = false
    pending = true
    retrying = true
    notify({ type: 'SaveFailed' })
    warning('Browser storage could not save your library. Free space and try again.', save)
  }

  function flush() {
    clearTimeout(timer)
    timer = null
    if (writing || blocked || !pending) return
    pending = false
    writing = true
    last = performance.now()
    try {
      const latest = closing ?? { text: snapshot(), handles: new Map(handles) }
      closing = null
      progressed = false
      const tx = db.transaction('library', 'readwrite')
      const store = tx.objectStore('library')
      const read = store.get('state')
      read.onsuccess = () => {
        if ((read.result?.revision ?? 0) !== revision) {
          blocked = true
          tx.abort()
          return
        }
        try {
          store.put({ revision: revision + 1, latest, previous: good }, 'state')
        } catch {
          tx.abort()
        }
      }
      tx.onabort = () => {
        if (blocked) warning('A newer library was saved in another tab. Reload before making more changes.')
        else failed()
      }
      tx.oncomplete = () => {
        revision++
        good = latest
        writing = false
        if (pending) save()
        else {
          if (retrying) warning('')
          retrying = false
          notify({ type: 'Saved' })
        }
      }
    } catch {
      failed()
    }
  }

  function save() {
    if (blocked) return
    pending = true
    if (closing || document.hidden) flush()
    else if (!timer && !writing) timer = setTimeout(flush, Math.max(300, last + 1000 - performance.now()))
  }
  function hide() {
    if (blocked) return
    pending ||= progressed
    flush()
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide() })
  window.addEventListener('pagehide', event => {
    hide()
    if (writing && pending && !event.persisted) closing = { text: snapshot(), handles: new Map(handles) }
  })
  return { handles, save, progress() { progressed = true } }
}
