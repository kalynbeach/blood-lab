import { EV } from './abi.js'

const node = id => BigInt(id).toString(16).padStart(16, '0')

function set(element, name, value) {
  if (element.getAttribute(name) !== String(value)) element.setAttribute(name, value)
}

export function rows({ wasm, handle, json, send }) {
  const surface = document.querySelector('#surface')

  function press({ currentTarget }) {
    const box = surface.getBoundingClientRect(), row = currentTarget.getBoundingClientRect()
    const x = Math.round((row.left + row.width / 2 - box.left) * 16), y = Math.round((row.top + row.height / 2 - box.top) * 16)
    send(EV.down, 0, x, y)
    send(EV.up, 0, x, y)
  }
  function create(id) {
    const row = document.createElement('div')
    row.id = id
    row.role = 'option'
    row.onclick = e => {
      e.stopPropagation()
      press(e)
    }
    return row
  }

  return () => {
    const changed = wasm.plasma_rows(handle)
    if (!changed) return
    for (const { id, many, now, rows } of json(changed)) {
      const list = document.querySelector(`[data-id="${node(id)}"]`)
      if (!list) continue
      const ids = rows.map(row => 'row-' + node(row.id)), old = new Map()
      for (const row of [...list.children]) {
        if (ids.includes(row.id)) old.set(row.id, row)
        else row.remove()
      }
      let next = list.firstChild, active
      rows.forEach(({ name, at, of, on, x, y, w, h }, i) => {
        const row = old.get(ids[i]) ?? create(ids[i])
        if (row === next) next = next.nextSibling
        else list.insertBefore(row, next)
        set(row, 'aria-label', name)
        set(row, 'aria-selected', String(on))
        set(row, 'aria-posinset', at)
        set(row, 'aria-setsize', of)
        row.style.cssText = `transform:translate(${x}px,${y}px);width:${w}px;height:${h}px`
        if (on && (!active || at === now)) active = ids[i]
      })
      set(list, 'aria-multiselectable', String(many))
      if (active) set(list, 'aria-activedescendant', active)
      else list.removeAttribute('aria-activedescendant')
    }
  }
}
