import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import test from 'node:test'
import { asResult, codeFor } from '../lib/capture.ts'
import { checkHost, createLimiter, requestTarget } from '../lib/policy.ts'
import { captureInSandbox } from '../lib/sandbox.ts'
import { version } from '../scripts/browser.mjs'

const ticket = await readFile('fixtures/demo.json')
const target = new URL('https://example.com/events?month=june')
const body = (data, headers = {}) => new Request('http://localhost:3217/api/run', {
  method: 'POST',
  headers: { host: '127.0.0.1:3217', origin: 'http://127.0.0.1:3217', 'content-type': 'application/json', ...headers },
  body: JSON.stringify(data),
})

test('fixture contains the post-click DOM, text and a 1200 × 650 PNG', () => {
  const result = asResult(ticket, 'demo', false, true)
  const png = Buffer.from(result.screenshot.split(',')[1], 'base64')
  assert.equal(png.readUInt32BE(16), 1200)
  assert.equal(png.readUInt32BE(20), 650)
  assert.ok(result.beforeScreenshot.startsWith('data:image/png;base64,'))
  assert.notEqual(result.beforeScreenshot, result.screenshot)
  assert.equal(result.version, version)
  assert.match(result.markdown, /2 seats left/)
  assert.match(result.html, /Seat reserved/)
  assert.deepEqual(result.data.headings, ['Midnight Echoes'])
  assert.equal(result.data.buttons[0].disabled, true)
  assert.match(result.playwright.code, /reserve/)
  assert.equal(result.recorded, true)
})

test('only a demo or a single HTTPS target can be submitted', async () => {
  assert.equal(await requestTarget(body({demo:true})), 'demo')
  assert.equal((await requestTarget(body({url:target.href}))).href, target.href)
  for (const url of ['https://127.0.0.1','http://example.com','https://[::1]', 'https://0x7f000001',
    'file:///etc/hosts', 'https://a:b@example.com/', 'https://host.internal/', 'https://example.com:8080',
    'https://*.example.com', 'https://localhost', 'https://a.example.com./', 'https://169.254.169.254']) {
    await assert.rejects(requestTarget(body({ url })), { status: 400 })
  }
  await assert.rejects(requestTarget(body({demo:true,code:'unexpected'})), {status:400})
  await assert.rejects(requestTarget(body({demo:true},{origin:'https://example.org'})), {status:403})
  await assert.rejects(requestTarget(body({demo:true},{'content-type':'text/plain'})), {status:415})
  await assert.rejects(requestTarget(body({url:'x'.repeat(5000)})), {status:413})
})

test('all resolved addresses must be public and the optional allowlist uses exact hosts', async () => {
  const publicDns = async () => [{address:'93.184.216.34'}]
  await checkHost(target, 'example.com', publicDns)
  await assert.rejects(checkHost(target, 'other.example.com', publicDns), {status:403})
  for (const address of ['10.2.3.4', '192.168.1.1', '169.254.169.254', '::1', 'fc00::3', '::ffff:127.0.0.1']) {
    await assert.rejects(checkHost(target, '', async () => [...await publicDns(), {address}]), {status:400})
  }
  await assert.rejects(checkHost(target, '', async () => []), {status:400})
})

test('worker limits expire and release concurrency slots separately', () => {
  const take = createLimiter(1, 2)
  const done = take(0)
  assert.throws(() => take(1), {status:429})
  done()
  take(1)()
  assert.throws(() => take(5), {status:429})
  take(60_000)()
})

test('the script uses the submitted URL and never includes returned site code', () => {
  const result = asResult(Buffer.from(JSON.stringify({...JSON.parse(ticket), html:'<script>untrusted()</script>'})), target, true)
  assert.equal(result.playwright.code, codeFor(target))
  assert.ok(result.playwright.code.includes(JSON.stringify(target.href)))
  assert.doesNotMatch(result.playwright.code, /untrusted/)
  assert.throws(() => asResult(Buffer.from('{}'), target, true))
  assert.throws(() => asResult(Buffer.alloc(3_900_001), target, true))
})

function fakeWorker(events, fail) {
  return async options => {
    assert.equal(options.persistent, false)
    assert.equal(options.timeout, 75_000)
    assert.ok(!options.networkPolicy.allow.includes(target.hostname))
    return {
      async writeFiles(files) {
        events.push('write')
        assert.ok(files.every(file => !file.path.includes('.env')))
        const input = files.find(f => f.path === 'target.json')
        if (input) assert.deepEqual(JSON.parse(input.content.toString()), {url:target.href})
      },
      async runCommand(command, args) {
        events.push(args[0])
        assert.ok(!args.join(' ').includes(target.href))
        return { exitCode: fail && args[0] === 'scripts/inspect.mjs' ? 1 : 0 }
      },
      async update({networkPolicy}) { events.push(networkPolicy) },
      async readFile() { return Readable.from([ticket]) },
      async delete() { events.push('delete') },
    }
  }
}

test('the Sandbox worker drops installation hosts before opening a URL and deletes the sandbox', async () => {
  const events = []
  const raw = await captureInSandbox(target, new AbortController().signal, fakeWorker(events))
  assert.deepEqual(raw, ticket)
  assert.deepEqual(events[3].allow, ['example.com'])
  assert.ok(events[3].subnets.deny.includes('169.254.0.0/16'))
  assert.deepEqual(events.filter(e => typeof e === 'string'), ['write','ci','scripts/browser.mjs','scripts/inspect.mjs','delete'])
})

test('failed Sandbox jobs clean up and the ticket demo runs without egress', async () => {
  const events = []
  await assert.rejects(captureInSandbox('demo', new AbortController().signal, fakeWorker(events, true)))
  assert.deepEqual(events.slice(-3), ['deny-all','scripts/inspect.mjs','delete'])
})
