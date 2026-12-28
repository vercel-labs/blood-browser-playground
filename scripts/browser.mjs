import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

export const version = '0.1.8'
const hashes = {
  'macos-arm64': 'f7d5fbff00c7bf94333ca883c0393712b4e626ecd4501d5724f11c459f234144',
  'linux-x64': '3387e4360aa8b8c65b32d30868ee8b5fd9cc0062fe661a28373baec239100bad',
  'linux-arm64': '6001d673771a602320518c2096dfe833d7bd57d167b1517fb70401ce743c62fc',
}

async function install() {
  const system = process.platform === 'darwin' ? 'macos' : process.platform
  const target = system + '-' + process.arch
  if (!hashes[target]) throw new Error('Use the recorded demo or a Linux sandbox on this platform.')
  const url = 'https://github.com/context-dot-dev/blood-browser/releases/download/' +
    'v' + version + '/blood-browser-' + target + '.gz'
  const response = await fetch(url, { signal: AbortSignal.timeout(25_000) })
  if (!response.ok) throw new Error('Blood Browser download failed (' + response.status + ')')
  const archive = Buffer.from(await response.arrayBuffer())
  if (createHash('sha256').update(archive).digest('hex') !== hashes[target]) {
    throw new Error('The downloaded browser did not match the pinned release.')
  }
  await mkdir('.cache', { recursive: true })
  await writeFile('.cache/blood-browser', gunzipSync(archive), { mode: 0o755 })
  console.log('Installed Blood Browser ' + version + ' for ' + target)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await install()
