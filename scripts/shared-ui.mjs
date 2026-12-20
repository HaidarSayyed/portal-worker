import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const source = readFileSync(new URL('../shared/ui.css', import.meta.url))
const copies = ['client-worker', 'ops-worker'].map(worker =>
  new URL(`../${worker}/public/shared/ui.css`, import.meta.url))
if (process.argv.includes('--sync')) {
  for (const copy of copies) writeFileSync(copy, source)
} else {
  for (const copy of copies) {
    if (!readFileSync(copy).equals(source)) {
      throw new Error(`Shared UI differs at ${fileURLToPath(copy)}. Run npm run sync:ui from the repository root.`)
    }
  }
  console.log('Shared UI copies match the canonical stylesheet.')
}
