import { $ } from "bun"
import { mkdir } from "node:fs/promises"
import { resolve } from "node:path"

process.chdir(resolve(import.meta.dir, ".."))
await mkdir(".evidence/fixtures", { recursive: true })
const output = ".evidence/fixtures"
const card = "color=red:s=320x180,drawbox=x=160:y=0:w=160:h=90:c=green:t=fill,drawbox=x=0:y=90:w=160:h=90:c=blue:t=fill,drawbox=x=160:y=90:w=160:h=90:c=white:t=fill"
await $`ffmpeg -loglevel error -y -f lavfi -i ${card} -frames:v 1 -threads 1 ${output}/card.png`
await $`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=320x180:rate=30:duration=1 -an -threads 2 -c:v libx264 -pix_fmt yuv420p ${output}/motion.mp4`
await $`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=320x180:rate=30:duration=1 -an -threads 2 -c:v libvpx-vp9 -speed 6 ${output}/motion.webm`
