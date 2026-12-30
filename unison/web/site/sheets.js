const titles = { 1: 'Tunings', 2: 'Settings' }

export function sheets(scroll) {
  const list = document.querySelector('#scroll')
  const thumb = document.querySelector('#thumb')
  let point, offset
  list.onscroll = () => {
    if (list.hidden) return
    const dy = Math.round((offset - list.scrollTop) * 16)
    if (dy) scroll(point, 0, dy)
  }

  return frame => {
    const [sheet] = frame.surfaces
    if (sheet) frame.dialog = titles[sheet.slotId]
    if (!sheet?.visible || sheet.rect[3] <= sheet.clip[3]) {
      offset = undefined
      list.hidden = thumb.hidden = true
      return
    }
    const [x, y, width, height] = sheet.clip
    const [, top, , length] = sheet.rect
    point = [Math.round((x + 2) * 16), Math.round((y + height / 2) * 16)]
    const next = y - top
    list.hidden = thumb.hidden = false
    list.style.left = x + 'px'
    list.style.top = y + 'px'
    list.style.width = width + 'px'
    list.style.height = height + 'px'
    list.firstElementChild.style.height = length + 'px'
    if (next !== offset && Math.abs(list.scrollTop - next) > 0.5) list.scrollTop = next
    offset = next
    thumb.style.left = x + width - 3 + 'px'
    thumb.style.top = y + offset * height / length + 'px'
    thumb.style.height = height * height / length + 'px'
  }
}
