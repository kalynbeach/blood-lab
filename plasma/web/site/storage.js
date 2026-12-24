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

async function read(db, name, ask) {
  const tx = db.transaction(name)
  const request = ask(tx.objectStore(name))
  await finished(tx)
  return request.result
}

export async function storage({ restore, snapshot, notify, warning }) {
  let last = -Infinity, retrying = false, progressed = false
  let db, saved = 0, good = 0, current, timer, blocked = false, pending = false
  const known = new Map()
  try {
    db = await database()
    const keys = await read(db, 'library', store => store.getAllKeys(versions))
    const copies = [...new Set(keys.map(([version]) => version))].reverse()
    const damaged = []
    let opened = false
    for (const version of copies) {
      const pieces = await read(db, 'library', store => store.getAll(IDBKeyRange.bound([version], [version, Infinity]))).catch(() => [])
      const copy = pieces.every(piece => typeof piece === 'string') ? pieces.join('') : pieces
      opened = typeof copy === 'string' && restore(copy)
      if (opened) {
        good = version
        break
      }
      damaged.push([copy, 'damaged-' + version])
    }
    if (copies.length) saved = copies[0]
    if (damaged.length) {
      if (!opened) good = saved
      const tx = db.transaction('library', 'readwrite')
      for (const [copy, key] of damaged) tx.objectStore('library').put(copy, key)
      await finished(tx)
      warning('The saved library was damaged. Plasma kept a copy and opened ' + (opened ? 'the version before it.' : 'an empty library.'))
    }
  } catch {
    blocked = true
    warning('Browser storage is unavailable. This library will last until the tab closes.')
  }

  try {
    const tx = db.transaction('handles'), store = tx.objectStore('handles')
    const names = store.getAllKeys(), folders = store.getAll()
    await finished(tx)
    names.result.forEach((key, i) => known.set(key, folders.result[i]))
  } catch {}

  function refuse() {
    blocked = true
    warning('A newer library was saved in another tab. Reload before making more changes.')
  }
  function failed() {
    pending = retrying = true
    notify({ type: 'SaveFailed' })
    warning('Browser storage could not save your library. Free space and try again.', 'Retry Save', save)
  }

  function flush(leaving) {
    clearTimeout(timer)
    timer = null
    let version = saved + 1, text
    if (current) {
      if (!leaving || current.leaving) return
      if (current.newer) return refuse()
      try {
        text = snapshot()
      } catch {
        return
      }
      try {
        current.tx.abort()
      } catch {
        version = current.version + 1
      }
      current = null
      pending = true
    }
    if (blocked || !pending) return
    pending = progressed = false
    last = performance.now()
    try {
      text ??= snapshot()
      const tx = db.transaction('library', 'readwrite')
      const store = tx.objectStore('library')
      const write = { tx, version, leaving, newer: false }
      store.add(text.slice(0, PIECE), [version, 0]).onerror = e => { write.newer = e.target.error.name === 'ConstraintError' }
      for (let i = 1; i * PIECE < text.length; i++) store.add(text.slice(i * PIECE, (i + 1) * PIECE), [version, i])
      store.delete(IDBKeyRange.bound([-1], [good], false, true))
      store.openKeyCursor(versions, 'prev').onsuccess = e => { write.newer ||= e.target.result.key[0] > version }
      current = write
      tx.onabort = () => {
        if (current !== write) return
        current = null
        if (write.newer) refuse()
        else failed()
      }
      tx.oncomplete = () => {
        if (!write.newer) saved = good = version
        if (current !== write) return
        current = null
        if (write.newer) return refuse()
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
