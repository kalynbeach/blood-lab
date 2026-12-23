import { deflateSync } from 'node:zlib'

export type Image = { w: number, h: number, data: Uint8Array }

export async function png(file: string, { w, h, data }: Image) {
  const rows = new Uint8Array((w*4 + 1)*h)
  for (let y = 0; y < h; y++) rows.set(data.subarray(y*w*4, (y + 1)*w*4), y*(w*4 + 1) + 1)
  const chunk = (type: string, body: Uint8Array) => {
    const out = Buffer.alloc(body.length + 12)
    out.writeUInt32BE(body.length, 0)
    out.write(type, 4, 'latin1')
    out.set(body, 8)
    out.writeUInt32BE(Bun.hash.crc32(out.subarray(4, body.length + 8)), body.length + 8)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0)
  head.writeUInt32BE(h, 4)
  head.set([8, 6, 0, 0, 0], 8)
  await Bun.write(file, Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 3 })), chunk('IEND', new Uint8Array())]))
}

export const canvas = (w: number, h: number): Image => ({ w, h, data: new Uint8Array(w*h*4).fill(255) })

export function paste(onto: Image, from: Image, x: number, y: number, part = { x: 0, y: 0, w: from.w, h: from.h }, zoom = 1) {
  for (let j = 0; j < part.h*zoom; j++) {
    for (let i = 0; i < part.w*zoom; i++) {
      const s = ((part.y + Math.floor(j/zoom))*from.w + part.x + Math.floor(i/zoom))*4
      onto.data.set(from.data.subarray(s, s + 4), ((y + j)*onto.w + x + i)*4)
    }
  }
}
