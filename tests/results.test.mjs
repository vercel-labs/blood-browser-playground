import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { asResult } from '../lib/capture.ts'
import { highlight } from '../lib/highlight.ts'
import { extracted, captureNotice } from '../lib/presentation.ts'

const fixture = readFileSync(new URL('../fixtures/demo.json', import.meta.url))
const demo = asResult(fixture, 'demo', false)

test('highlighting leaves the exact source intact, including tag-like text and truncated pages', () => {
  const cases = [
    ['playwright', demo.playwright.code],
    ['json', JSON.stringify({ ...demo.data, title: '</code><img alt="Test 🔍">' }, null, 2)],
    ['html', demo.html],
    ['html', '<script>const o = "</code>"</script>\r\n<style>h1 { color: red; }</style><p attr="'],
  ]
  for (const [language, source] of cases) {
    const parts = highlight(language, source)
    assert.equal(parts.map(part => part.value).join(''), source)
    assert.ok(new Set(parts.map(part => part.style).filter(Boolean)).size >= 2)
  }
})

test('dense pages keep plain text after the highlight limit', () => {
  const source = '<b>text</b>'.repeat(12000)
  const parts = highlight('html', source)
  assert.ok(parts.length < 17000)
  assert.equal(parts.map(part => part.value).join(''), source)
})

test('exactly 100 results show no warning, larger groups include the total', () => {
  const result = structuredClone(demo)
  result.data.links = Array(100).fill(result.data.links[0])
  result.data.totals.links = 100
  assert.equal(extracted(result.data, 'links'), '100')
  assert.equal(captureNotice(result, 'json'), '')
  result.data.totals.links = 1256
  assert.equal(extracted(result.data, 'links'), '100 of 1,256')
  result.truncated.fields = true
  assert.equal(captureNotice(result, 'json'), 'Showing 100 of 1,256 links. Some long fields were shortened.')
  assert.equal(captureNotice(result, 'markdown'), '')
})

test('partial HTML explains partial Markdown without changing JSON or the script', () => {
  const result = { ...demo, truncated: { html: true, markdown: false, fields: false } }
  assert.match(captureNotice(result, 'html'), /first .* characters of HTML/)
  assert.match(captureNotice(result, 'markdown'), /^Generated from .*HTML\.$/)
  assert.equal(captureNotice(result, 'json'), '')
  assert.equal(captureNotice(result, 'playwright'), '')
  result.truncated = { html: false, markdown: true, fields: false }
  assert.match(captureNotice(result, 'markdown'), /characters of Markdown/)
  assert.equal(captureNotice(result, 'html'), '')
})

test('reject inconsistent capture counts and missing truncation information', () => {
  const value = JSON.parse(fixture)
  const read = () => asResult(Buffer.from(JSON.stringify(value)), 'demo', false)
  value.data.totals.links++
  assert.throws(read, /Invalid browser output/)
  value.data.totals.links--
  delete value.truncated
  assert.throws(read, /Invalid browser output/)
})
