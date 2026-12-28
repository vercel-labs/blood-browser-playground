// Only the trusted fixture may run on the development machine. The remote
// worker receives target.json during bootstrap inside a fresh Vercel Sandbox.
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import TurndownService from 'turndown'
import { version } from './browser.mjs'

const demo = process.argv[2] === 'demo'
if (!demo && process.argv[2] !== 'worker') throw new Error('Choose demo or worker.')
const url = demo ? 'about:blank' : JSON.parse(await readFile('target.json', 'utf8')).url
const fixture = demo && await readFile('fixtures/tickets.html', 'utf8')
const steps = []
await mkdir('.cache', { recursive: true })
const home = await mkdtemp(resolve('.cache', 'run-'))
const started = performance.now()
const child = spawn(resolve('.cache/blood-browser'), [
  'serve', '--cdp', '--port', String(20000 + Math.floor(Math.random() * 30000)),
], {
  cwd: home,
  env: { PATH: process.env.PATH, HOME: home, TMPDIR: home },
  stdio: ['ignore', 'ignore', 'pipe'],
})
const lines = createInterface({ input: child.stderr })
const deadline = setTimeout(() => child.kill('SIGKILL'), 24_000)
const shutdown = () => child.kill('SIGKILL')
process.once('SIGTERM', shutdown)
let browser
let beforeScreenshot
try {
  // Only connect to the endpoint announced by our own process.
  const endpoint = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', () => reject(new Error('Blood Browser stopped before connecting.')))
    lines.on('line', line => {
      const ws = line.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[-\w]+)/)
      if (ws) resolve(ws[1])
    })
  })
  browser = await chromium.connectOverCDP(endpoint, { timeout: 5000 })
  const page = await browser.newPage({ viewport: { width: 1200, height: 650 } })
  page.setDefaultTimeout(12_000)
  if (demo) {
    await page.setContent(fixture)
    const before = await page.evaluate(() => document.getElementById('seats').textContent)
    if (before !== '3 seats left') throw new Error('Unexpected ticket inventory.')
    beforeScreenshot = 'data:image/png;base64,' + (await page.screenshot({ type: 'png' })).toString('base64')
    steps.push('Opened ticket page', 'Found 3 seats left')
    await page.evaluate(() => document.getElementById('reserve').click())
    const after = await page.evaluate(() => document.getElementById('seats').textContent)
    if (after !== '2 seats left') throw new Error('Reservation failed.')
    steps.push('Reserved one seat', 'Verified 2 seats left')
  } else {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded' })
    if (response && response.status() >= 400) throw new Error('Page returned an error.')
    if (new URL(page.url()).origin !== new URL(url).origin) throw new Error('Redirect left the allowed origin.')
    steps.push('Opened public URL', 'Loaded the document')
  }
  const fullTitle = await page.title()
  const title = fullTitle.slice(0, 300)
  const { fieldsShortened, ...data } = await page.evaluate(() => {
    let fieldsShortened = false
    const clip = (value, length) => {
      if (value.length > length) fieldsShortened = true
      return value.slice(0, length)
    }
    const text = el => clip((el.innerText || el.textContent || '').trim().replace(/\s+/g, ' '), 240)
    const totals = {}
    const take = (name, selector, extract) => {
      const nodes = document.querySelectorAll(selector)
      totals[name] = nodes.length
      const items = []
      for (let i = 0; i < Math.min(100, nodes.length); i++) items.push(extract(nodes[i]))
      return items
    }
    const headings = take('headings', 'h1,h2,h3,h4,h5,h6', text)
    const links = take('links', 'a[href]', el => ({ text: text(el), href: clip(el.getAttribute('href'), 512) }))
    const buttons = take('buttons', 'button', el => ({ text: text(el), disabled: el.disabled }))
    return { headings, links, buttons, totals, fieldsShortened }
  })
  const source = await page.content()
  const png = await page.screenshot({ type: 'png' })
  const html = source.slice(0, 180_000)
  const converter = new TurndownService({ headingStyle: 'atx' })
  converter.remove(['head', 'title', 'script', 'style', 'noscript', 'svg', 'template'])
  const raw = converter.turndown(html).trim()
  const markdown = raw.slice(0, 72_000)
  steps.push('Captured page and data')
  const result = JSON.stringify({
    title, url, version, html, markdown, beforeScreenshot,
    truncated: {
      html: source.length > html.length,
      markdown: raw.length > markdown.length,
      fields: fieldsShortened || fullTitle.length > title.length,
    },
    data: { title, ...data },
    screenshot: 'data:image/png;base64,' + png.toString('base64'),
    durationMs: Math.round(performance.now() - started),
    steps,
  })
  if (Buffer.byteLength(result) > 3_900_000) throw new Error('Capture too large.')
  if (demo && process.argv[3] === '--stdout') process.stdout.write(result)
  else await writeFile(demo ? 'fixtures/demo.json' : 'capture.json', result + '\n')
} finally {
  clearTimeout(deadline)
  lines.close()
  shutdown()
  if (child.exitCode === null && child.signalCode === null && child.pid) await once(child, 'close')
  await browser?.close().catch(() => {})
  await rm(home, { recursive: true, force: true })
}
