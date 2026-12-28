import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { asResult } from '../../../lib/capture'
import { checkHost, createLimiter, InputError, requestTarget } from '../../../lib/policy'
import { captureInSandbox } from '../../../lib/sandbox'

export const runtime = 'nodejs'
export const maxDuration = 90
export const dynamic = 'force-dynamic'

const live = process.env.PLAYGROUND_LIVE === '1'
const localDemo = !process.env.VERCEL && process.env.PLAYGROUND_LOCAL_DEMO === '1'
const acquire = createLimiter(2, 10)
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })

async function saved() {
  const file = await readFile(join(process.cwd(), 'fixtures/demo.json'))
  return reply(asResult(file, 'demo', live, !localDemo && !live))
}

export async function GET() {
  return saved()
}

async function runTicketDemo(signal: AbortSignal) {
  // The executable, fixture and arguments are fixed. No URL or credentials
  // from a request or the developer's environment reach this local process.
  const { stdout } = await promisify(execFile)(process.execPath,
    [join(process.cwd(), 'scripts/inspect.mjs'), 'demo', '--stdout'], {
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
      timeout: 28_000,
      maxBuffer: 3_900_000,
      signal,
      encoding: 'buffer',
    })
  return stdout
}

export async function POST(request: Request) {
  try {
    const target = await requestTarget(request)
    if (target !== 'demo' && !live) throw new InputError('Public URL runs are disabled.', 403)
    if (target === 'demo' && !localDemo && !live) return await saved()
    const release = acquire()
    try {
      if (target !== 'demo') await checkHost(target, process.env.PLAYGROUND_HOSTS)
      const raw = target === 'demo' && localDemo
        ? await runTicketDemo(request.signal)
        : await captureInSandbox(target, request.signal)
      return reply(asResult(raw, target, live))
    } finally {
      release()
    }
  } catch (error) {
    if (error instanceof InputError) return reply({ error: error.message }, error.status)
    if (request.signal.aborted) return reply({ error: 'Capture canceled.' }, 499)
    return reply({ error: live
      ? 'Capture failed. Check Sandbox access, the page size, and whether it redirects to another host.'
      : 'Could not open the demo. Run npm run setup:browser in the project directory.' }, 502)
  }
}
