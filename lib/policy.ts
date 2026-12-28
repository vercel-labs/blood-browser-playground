import { lookup } from 'node:dns/promises'
import ipaddr from 'ipaddr.js'

export class InputError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export async function requestTarget(request: Request): Promise<'demo' | URL> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    throw new InputError('Send a JSON request.', 415)
  }
  const origin = request.headers.get('origin')
  // Next can use the loopback server name in request.url behind a reverse proxy.
  const current = new URL(request.url)
  const originHost = request.headers.get('host') ?? current.host
  const scheme = request.headers.get('x-forwarded-proto') ?? current.protocol.slice(0, -1)
  if ((origin && origin !== scheme + '://' + originHost) || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new InputError('Use this playground to start a capture.', 403)
  }
  const reader = request.body?.getReader()
  if (!reader) throw new InputError('Missing request body.')
  const chunks: Buffer[] = []
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > 4096) {
      await reader.cancel()
      throw new InputError('The request is too large.', 413)
    }
    chunks.push(Buffer.from(value))
  }
  let body
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new InputError('Invalid JSON.')
  }
  if (!body || Object.keys(body).length !== 1) throw new InputError('Choose one page to capture.')
  if (body.demo === true) return 'demo'
  const input = body.url
  const message = 'Enter a public HTTPS URL without credentials or a custom port.'
  if (typeof input !== 'string' || input.length > 2048 || !/^https:\/\//i.test(input) || /[\s\\]/.test(input)) {
    throw new InputError(message)
  }
  let url: URL
  try {
    url = new URL(input)
  } catch {
    throw new InputError(message)
  }
  const host = url.hostname
  if (url.username || url.password || url.port || host.length > 253 || ipaddr.isValid(host) ||
      !host.split('.').every(label => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
      !host.includes('.') || /\.(?:local|localhost|internal|home|test|invalid|onion|arpa)$/.test(host)) {
    throw new InputError(message)
  }
  return url
}

export async function checkHost(
  url: URL,
  allowed: string | undefined,
  resolve: (host: string) => Promise<{ address: string }[]> = host => lookup(host, { all: true }),
) {
  if (allowed?.trim() && !allowed.split(',').some(item => item.trim().toLowerCase() === url.hostname)) {
    throw new InputError('This playground has restricted which hosts you can visit.', 403)
  }
  const records = await resolve(url.hostname).catch(() => [])
  if (!records.length || records.some(r => ipaddr.process(r.address).range() !== 'unicast')) {
    throw new InputError('Choose a hostname that resolves only to public addresses.')
  }
}

// The firewall enforces the limit inside each worker, even if DNS changes after validation.
export function pagePolicy(host: string) {
  return {
    allow: [host],
    subnets: { deny: [
      '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8',
      '169.254.0.0/16', '172.16.0.0/12', '192.168.0.0/16',
      '198.18.0.0/15', '224.0.0.0/4', '240.0.0.0/4',
    ] },
  }
}

export function createLimiter(max: number, perMinute: number) {
  let active = 0
  let starts: number[] = []
  return (now = Date.now()) => {
    starts = starts.filter(t => now - t < 60_000)
    if (active >= max || starts.length >= perMinute) {
      throw new InputError('This playground is busy. Try again in a minute.', 429)
    }
    starts.push(now)
    active++
    return () => { active-- }
  }
}
