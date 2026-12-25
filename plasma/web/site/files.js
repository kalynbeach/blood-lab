const read = { mode: 'read' }
const directoryKey = () => 'directory:' + crypto.randomUUID()

async function* children(entry, prefix = '') {
  if (entry.isFile) {
    yield [prefix + entry.name, await new Promise((ok, fail) => entry.file(ok, fail))]
    return
  }
  const reader = entry.createReader()
  for (;;) {
    const batch = await new Promise((ok, fail) => reader.readEntries(ok, fail))
    if (!batch.length) break
    for (const child of batch) yield* children(child, prefix + (child.isDirectory ? child.name + '/' : ''))
  }
}

export function library({ roots, handles, lookup, notify, warning }) {
  const folders = new Map(roots.map(folder => [folder.root, folder]))
  const session = new Map()
  const queue = []
  const permission = new Map()
  const indexed = new Set()
  let worker, next = 1
  for (const id of folders.keys()) next = Math.max(next, id + 1)

  function access(root, state) {
    if (permission.has(root) && permission.get(root) === state) return
    permission.set(root, state)
    notify({ type: 'Access', root, access: state === 'granted' ? 'Ready' : state === 'prompt' ? 'Ask' : 'Reopen' })
  }
  async function check() {
    for (const { root, key } of roots) {
      try {
        access(root, await handles.get(key)?.queryPermission(read))
      } catch {
        access(root, 'denied')
      }
    }
  }

  const loose = () => [...folders.values()].find(folder => folder.key.startsWith('files:'))
  function cancel() {
    worker?.terminate()
    worker = null
    queue.length = 0
    const entries = session.get(loose()?.root)
    for (const path of entries?.keys() ?? []) if (!indexed.has(path)) entries.delete(path)
  }
  function start() {
    if (worker || !queue.length) return
    const { folder, entries, handle, rescan } = queue.shift()
    const { root } = folder
    const active = worker = new Worker('./scan.js', { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (worker !== active) return
      if (data.type === 'Interrupted') return worker.onerror()
      if (data.type === 'Lookup') {
        try {
          worker.postMessage(data.files.map(file => file && lookup(root, file)))
        } catch {
          worker.postMessage([])
        }
        return
      }
      if (folder === loose()) for (const { path } of data.files ?? []) indexed.add(path)
      notify({ ...data, root })
      if (data.type === 'Done') {
        worker.terminate()
        worker = null
        start()
      }
    }
    worker.onerror = () => {
      if (worker !== active) return
      cancel()
      notify({ type: 'Cancel' })
      warning('The folder scan stopped. Reopen the folder to try again.')
    }
    notify({ type: 'Opened', ...folder })
    worker.postMessage({ handle, entries, loose: folder === loose(), rescan })
  }

  async function add(name, entries, handle, known) {
    if (handle && !known) {
      for (const folder of folders.values()) {
        const other = handles.get(folder.key)
        if (other && await other.isSameEntry(handle).catch(() => false)) { known = folder; break }
      }
    }
    const rescan = !!handle && !!known?.key?.startsWith('directory:')
    const folder = { name, root: known?.root ?? next++, key: rescan ? known.key : directoryKey() }
    scan(folder, entries, handle, rescan)
  }
  function addFiles(files) {
    const folder = loose() ?? { name: 'Files', root: next++, key: 'files:' + crypto.randomUUID() }
    const entries = new Map(session.get(folder.root))
    for (const file of files) entries.set(file.size + '-' + file.lastModified + '/' + file.name, file)
    scan(folder, entries, null)
  }
  function scan(folder, entries, handle, rescan = false) {
    const { root, key } = folder
    folders.set(root, folder)
    permission.set(root, 'granted')
    if (handle) handles.set(key, handle)
    else handles.delete(key)
    if (entries) session.set(root, entries)
    else session.delete(root)
    queue.push({ folder, entries, handle, rescan })
    start()
  }
  function input(directory, known) {
    const picker = document.createElement('input')
    picker.type = 'file'
    picker.multiple = true
    picker.webkitdirectory = directory
    picker.onchange = () => {
      const files = [...picker.files]
      if (!files.length) return
      if (!directory) return addFiles(files)
      const name = files[0].webkitRelativePath.split('/')[0]
      add(name, new Map(files.map(file => [file.webkitRelativePath.slice(name.length + 1), file])), null, known)
    }
    picker.click()
  }
  async function choose(known) {
    if (!window.showDirectoryPicker) return input(true, known)
    try {
      const handle = await window.showDirectoryPicker(read)
      await add(handle.name, null, handle, known && { root: known.root })
    } catch (error) {
      if (error.name !== 'AbortError') input(true, known)
    }
  }
  async function reconnect(root) {
    const folder = folders.get(root)
    if (!folder) return
    const handle = handles.get(folder.key)
    if (!handle) return folder.key.startsWith('files:') ? input(false) : choose(folder)
    try {
      if (await handle.requestPermission(read) === 'granted') return add(folder.name, null, handle, folder)
    } catch {}
    access(root, 'denied')
    handles.delete(folder.key)
    return choose(folder)
  }

  async function resolve({ root, path }, prompt = false) {
    const file = session.get(root)?.get(path)
    if (file) return file
    let dir = handles.get(folders.get(root)?.key)
    if (!dir) throw Error('Reopen folder')
    if (prompt && permission.get(root) !== 'granted') {
      const state = await dir.requestPermission(read)
      access(root, state)
      if (state !== 'granted') throw Error('Permission required')
    }
    const parts = path.split('/')
    const name = parts.pop()
    for (const part of parts) dir = await dir.getDirectoryHandle(part)
    return (await dir.getFileHandle(name)).getFile()
  }

  window.addEventListener('dragover', e => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  })
  window.addEventListener('drop', async e => {
    e.preventDefault()
    const items = [...e.dataTransfer.items].filter(item => item.kind === 'file').map(item => ({
      handle: item.getAsFileSystemHandle?.().catch(() => null),
      entry: item.webkitGetAsEntry?.(),
      file: item.getAsFile(),
    }))
    const loose = []
    for (const item of items) {
      const handle = await item.handle
      if (handle?.kind === 'directory') await add(handle.name, null, handle)
      else if (item.entry?.isDirectory) {
        const files = new Map()
        try {
          for await (const [path, file] of children(item.entry)) files.set(path, file)
          add(item.entry.name, files, null)
        } catch {
          warning('This folder could not be read. Try choosing it again.')
        }
      } else if (item.file) loose.push(item.file)
    }
    if (loose.length) addFiles(loose)
  })
  return { check, resolve, cancel, reconnect, choose, files: () => input(false) }
}
