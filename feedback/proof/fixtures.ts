import { $ } from "bun"
import { mkdir } from "node:fs/promises"
import { resolve } from "node:path"

process.chdir(resolve(import.meta.dir, ".."))
await mkdir(".evidence/fixtures", { recursive: true })
const output = ".evidence/fixtures"
await $`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=320x180:rate=30:duration=1 -an -threads 2 -c:v libx264 -pix_fmt yuv420p ${output}/motion.mp4`
await $`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=320x180:rate=30:duration=1 -an -threads 2 -c:v libvpx-vp9 -speed 6 ${output}/motion.webm`
