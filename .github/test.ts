import { $ } from 'bun'

const mac = ['mac', 'mac_audio', 'light_metal', 'shoot']
const linux = ['light', 'media', 'panel', 'player', 'sound', 'web', 'web_audio']

const manifests = new Set(new Bun.Glob('plasma/**/package.blood').scanSync())
for (const name of [...mac, ...linux]) {
  const { source } = await $`blood pkg info ${name} --json`.json()
  if (source.kind !== 'workspace' || !manifests.delete(`${source.path}/package.blood`)) {
    throw new Error(`Expected one Plasma package for ${name}. Check the test lists in .github/test.ts`)
  }
}
if (manifests.size) throw new Error(`Choose mac or linux in .github/test.ts for ${[...manifests].join(', ')}`)

await $`blood test ${process.platform === 'darwin' ? mac : linux}`
