const PIECE = 30000
const versions = IDBKeyRange.bound([0], [Infinity])

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('plasma', 2)
    request.onupgradeneeded = () => {
      for (const name of ['library', 'handles']) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function finished(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
  })
}

export async function storage({ restore, snapshot, notify, warning }) {
  let last = -Infinity, retrying = false, progressed = false
  let db, saved = 0, good = 0, current, timer, blocked = false, pending = false
  const known = new Map()
  try {
    db = await database()
    const read = db.transaction(['library', 'handles'])
    const store = read.objectStore('library'), folders = read.objectStore('handles')
    const keys = store.getAllKeys(versions), pieces = store.getAll(versions)
    const names = folders.getAllKeys(), opened = folders.getAll()
    await finished(read)
    names.result.forEach((key, i) => known.set(key, opened.result[i]))
    const newest = [...Map.groupBy(keys.result.keys(), i => keys.result[i][0])]
      .map(([version, parts]) => ({ version, text: parts.map(i => pieces.result[i]).join('') })).reverse()
    if (newest.length) {
      saved = good = newest[0].version
      const at = newest.findIndex(copy => restore(copy.text))
      const damaged = at < 0 ? newest : newest.slice(0, at)
      if (at >= 0) good = newest[at].version
      if (damaged.length) {
        const tx = db.transaction('library', 'readwrite')
        for (const { version, text } of damaged) tx.objectStore('library').put(text, 'damaged-' + version)
        await finished(tx)
        warning('The saved library was damaged. Plasma kept a copy and opened ' + (at < 0 ? 'an empty library.' : 'the version before it.'))
      }
    }
  } catch {
    blocked = true
    warning('Browser storage is unavailable. This library will last until the tab closes.')
  }

  function refuse() {
    blocked = true
    warning('A newer library was saved in another tab. Reload before making more changes.')
  }
  function failed() {
    pending = retrying = true
    notify({ type: 'SaveFailed' })
    warning('Browser storage could not save your library. Free space and try again.', save)
  }

  function flush(leaving) {
    clearTimeout(timer)
    timer = null
    if (current) {
      if (!leaving || current.leaving) return
      try {
        current.tx.abort()
      } catch {
        saved = current.version
      }
      current = null
      pending = true
    }
    if (blocked || !pending) return
    pending = progressed = false
    last = performance.now()
    const version = saved + 1
    let newer = false
    try {
      const text = snapshot()
      const tx = db.transaction('library', 'readwrite')
      const store = tx.objectStore('library')
      store.add(text.slice(0, PIECE), [version, 0]).onerror = e => { newer = e.target.error.name === 'ConstraintError' }
      for (let i = 1; i * PIECE < text.length; i++) store.add(text.slice(i * PIECE, (i + 1) * PIECE), [version, i])
      store.delete(IDBKeyRange.bound([-1], [good], false, true))
      store.openKeyCursor(versions, 'prev').onsuccess = e => { newer ||= e.target.result.key[0] > version }
      const write = current = { tx, version, leaving }
      tx.onabort = () => {
        if (current !== write) return
        current = null
        if (newer) refuse()
        else failed()
      }
      tx.oncomplete = () => {
        if (current !== write) return
        current = null
        if (newer) return refuse()
        saved = good = version
        if (pending) return save()
        if (retrying) warning('')
        retrying = false
        notify({ type: 'Saved' })
      }
      if (leaving) tx.commit()
    } catch {
      failed()
    }
  }

  function keep(change) {
    try {
      change(db.transaction('handles', 'readwrite').objectStore('handles'))
    } catch {}
  }
  const handles = {
    get: key => known.get(key),
    set(key, handle) {
      known.set(key, handle)
      keep(store => store.put(handle, key))
    },
    delete(key) {
      if (known.delete(key)) keep(store => store.delete(key))
    },
  }

  function save() {
    if (blocked) return
    pending = true
    if (document.hidden) flush(true)
    else if (!timer && !current) timer = setTimeout(flush, Math.max(300, last + 1000 - performance.now()))
  }
  function leave() {
    pending ||= progressed
    flush(true)
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave() })
  window.addEventListener('pagehide', leave)
  return { handles, save, progress() { progressed = true } }
}
