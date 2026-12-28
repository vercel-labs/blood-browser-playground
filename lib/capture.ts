import type { RunResult } from './types'

// The script comes from our template and the validated request. Captured HTML
// and sandbox output are never interpolated into downloadable JavaScript.
export function codeFor(target: URL | 'demo') {
  const demo = target === 'demo'
  const visit = demo ? `  const html = await readFile('fixtures/tickets.html', 'utf8')
  await page.setContent(html)
  await page.screenshot({ path: 'before.png' })
  await page.evaluate(() => document.getElementById('reserve').click())
  const seats = await page.evaluate(() => document.getElementById('seats').textContent)
  if (seats !== '2 seats left') throw new Error('Reservation failed')
  console.log(seats)`
  : `  await page.goto(${JSON.stringify(target.href)}, {
    waitUntil: 'domcontentloaded',
    timeout: 12000,
  })`
  return `// Run npm run cdp in a separate terminal first.${demo ? '' : ' Use an isolated environment for public sites.'}
${demo ? "import { readFile } from 'node:fs/promises'\n" : ''}import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 650 } })
${visit}
  console.log(await page.title())
  await page.screenshot({ path: 'screenshot.png' })
} finally {
  await browser.close()
}
`
}

export function asResult(raw: Buffer, target: 'demo' | URL, liveEnabled: boolean, recorded = false): RunResult {
  if (raw.length > 3_900_000) throw new Error('Result too large')
  const value = JSON.parse(raw.toString('utf8'))
  const { title, screenshot, beforeScreenshot, markdown, html, data, truncated, version, durationMs, steps } = value
  const strings = (items: unknown) => Array.isArray(items) && items.every(item => typeof item === 'string')
  if (!strings([title, screenshot, markdown, html, version]) ||
      !screenshot.startsWith('data:image/png;base64,iVBORw0KGgo') ||
      (beforeScreenshot !== undefined && (typeof beforeScreenshot !== 'string' ||
        !beforeScreenshot.startsWith('data:image/png;base64,iVBORw0KGgo'))) ||
      !Number.isSafeInteger(durationMs) || durationMs < 0 || !strings(steps) || steps.length > 12 ||
      !['html', 'markdown', 'fields'].every(key => typeof truncated?.[key] === 'boolean') ||
      !['headings', 'links', 'buttons'].every(key => Array.isArray(data?.[key]) &&
        Number.isSafeInteger(data.totals?.[key]) && Math.min(100, data.totals[key]) === data[key].length) ||
      !strings(data.headings) || data.title !== title ||
      !data.buttons.every((item: {text: string, disabled: boolean}) => item && typeof item.text === 'string' && typeof item.disabled === 'boolean') ||
      !data.links.every((item: {text: string, href: string}) => item && strings([item.text, item.href]))) {
    throw new Error('Invalid browser output')
  }
  return {
    kind: target === 'demo' ? 'demo' : 'live',
    url: target === 'demo' ? 'about:blank' : target.href,
    title, screenshot, markdown, html, data, truncated, version, durationMs, liveEnabled, recorded,
    beforeScreenshot: target === 'demo' ? beforeScreenshot : undefined,
    playwright: { code: codeFor(target), steps },
  }
}
