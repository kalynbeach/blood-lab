import { existsSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const here = import.meta.dir
const build = resolve(here, "../build")
const header = join(build, "eigen.h")
const selfTest = process.argv[2] === "--self-test"
const linkFlags = process.argv.slice(selfTest ? 3 : 2)

const faults = {
  drifting: "mean",
  repeating: "count",
  "one-sided": "count",
  swapped: "count",
  transposed: "count",
  spreading: "backward quartic-4",
  undefined: "finite",
  refusing: "status",
  trusting: "refusal",
  overrunning: "bounds",
  mutating: "input",
  stalling: "timeout",
  trapping: "crash",
} as const

const run = async (command: string[], env: Record<string, string> = {}) => {
  const child = Bun.spawn(command, { env: { ...process.env, ...env }, stdout: "pipe", stderr: "inherit" })
  const output = await new Response(child.stdout).text()
  return { code: await child.exited, output }
}

const out = await mkdtemp(join(tmpdir(), "eigen-reference-"))
try {
  const program = join(out, "differential")
  const solver = selfTest ? [join(here, "stand_in.c")] : [join(build, "libeigen.a")]
  const declared = !selfTest && existsSync(header) ? [`-DEIGEN_HEADER="${header}"`] : []
  const compiled = await run([
    "clang",
    "-std=c17",
    "-O1",
    "-g",
    "-Wall",
    "-Wextra",
    "-DACCELERATE_NEW_LAPACK",
    ...(selfTest ? ["-Werror", "-fsanitize=address,undefined", "-fno-sanitize-recover=all"] : []),
    ...declared,
    join(here, "differential.c"),
    ...solver,
    "-framework",
    "Accelerate",
    ...linkFlags,
    "-o",
    program,
  ])
  if (compiled.code !== 0) throw new Error("the harness did not compile")

  const clean = await run([program], { EIGEN_FAULT: "" })
  process.stdout.write(clean.output)
  let failed = clean.code !== 0

  if (selfTest) {
    const verdicts = await Promise.all(
      Object.entries(faults).map(async ([fault, check]) => {
        const { code, output } = await run([program], { EIGEN_FAULT: fault })
        const caught = code === 1 && output.includes(`FAIL ${check}`)
        console.log(`${caught ? "caught" : "MISSED"} ${fault} (${check}, exit ${code})`)
        return caught
      }),
    )
    failed ||= verdicts.includes(false)
  }
  process.exitCode = failed ? 1 : 0
} finally {
  await rm(out, { recursive: true, force: true })
}
