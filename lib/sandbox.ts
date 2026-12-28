import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Sandbox } from '@vercel/sandbox'
import { pagePolicy } from './policy.ts'

const setupHosts = ['registry.npmjs.org', 'github.com', 'release-assets.githubusercontent.com']
export async function captureInSandbox(
  target: URL | 'demo', abort: AbortSignal,
  create = (options: Parameters<typeof Sandbox.create>[0]) => Sandbox.create(options),
) {
  const signal = AbortSignal.any([abort, AbortSignal.timeout(75_000)])
  const files = [
    { path: 'package.json', content: await readFile(join(process.cwd(), 'worker/package.json')) },
    { path: 'package-lock.json', content: await readFile(join(process.cwd(), 'worker/package-lock.json')) },
    { path: 'scripts/browser.mjs', content: await readFile(join(process.cwd(), 'scripts/browser.mjs')) },
    { path: 'scripts/inspect.mjs', content: await readFile(join(process.cwd(), 'scripts/inspect.mjs')) },
  ]
  files.push(target === 'demo'
    ? { path: 'fixtures/tickets.html', content: await readFile(join(process.cwd(), 'fixtures/tickets.html')) }
    : { path: 'target.json', content: Buffer.from(JSON.stringify({ url: target.href })) })
  const sandbox = await create({
    image: 'vercel/sandbox/node:24',
    persistent: false,
    timeout: 75_000,
    networkPolicy: { allow: setupHosts },
    signal,
  })
  try {
    await sandbox.writeFiles(files, { signal })
    const run = async (cmd: string, args: string[]) => {
      const result = await sandbox.runCommand(cmd, args, { signal })
      if (result.exitCode !== 0) throw new Error('Sandbox command failed')
    }
    await run('npm', ['ci', '--ignore-scripts', '--no-fund', '--no-audit', '--fetch-retries=1'])
    await run('node', ['scripts/browser.mjs'])
    await sandbox.update({
      networkPolicy: target === 'demo' ? 'deny-all' : pagePolicy(target.hostname),
    }, { signal })
    await run('node', ['scripts/inspect.mjs', target === 'demo' ? 'demo' : 'worker'])
    const path = target === 'demo' ? 'fixtures/demo.json' : 'capture.json'
    const stream = await sandbox.readFile({ path }, { signal })
    if (!stream) throw new Error('Missing browser result')
    const parts: Buffer[] = []
    let length = 0
    for await (const part of stream) {
      length += part.length
      if (length > 3_900_000) throw new Error('Capture too large')
      parts.push(Buffer.from(part))
    }
    return Buffer.concat(parts)
  } finally {
    try {
      await sandbox.delete({ signal: AbortSignal.timeout(7500) })
    } catch {
      await sandbox.stop({ signal: AbortSignal.timeout(3500) }).catch(() => {})
      console.warn('Sandbox deletion failed. Check the Sandbox dashboard for remaining resources.')
    }
  }
}
