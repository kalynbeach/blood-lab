import { rgba } from './capture.ts'
import { canvas, paste, png, type Image } from './image.ts'

self.onmessage = async ({ data: { folder, name } }: MessageEvent<{ folder: string, name: string }>) => {
  const { scene, scale } = await Bun.file(`${folder}/${name}.json`).json()
  const w = Math.round(scene.w*scale), h = Math.round(scene.h*scale)
  const image = async (host: string): Promise<Image> => ({ w, h, data: await rgba(folder, name, host) })
  const before = await image('prototype'), after = await image('metal')
  const gap = canvas(w, h)
  let sum = 0, over = 0
  for (let i = 0; i < before.data.length; i += 4) {
    let worst = 0
    for (let k = 0; k < 3; k++) {
      const d = Math.abs(before.data[i + k]! - after.data[i + k]!)
      gap.data[i + k] = Math.min(255, d*8)
      worst = Math.max(worst, d)
      sum += d
    }
    if (worst > 4) over++
  }
  const sheet = canvas(w*2 + 8, h)
  paste(sheet, before, 0, 0)
  paste(sheet, after, w + 8, 0)
  await Promise.all([png(`${folder}/${name}.sheet.png`, sheet), png(`${folder}/${name}.gap.png`, gap), png(`${folder}/${name}.metal.png`, after), png(`${folder}/${name}.prototype.png`, before)])
  self.postMessage({ name, mean: sum/(w*h*3), over: over/(w*h)*100 })
}
