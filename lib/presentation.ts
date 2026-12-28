import type { RunResult } from './types'

const groups = ['headings', 'links', 'buttons'] as const
type Data = RunResult['data']

export function extracted(data: Data, group: typeof groups[number]) {
  const count = data[group].length
  const total = data.totals[group]
  return count < total ? count + ' of ' + total.toLocaleString('en-US') : String(count)
}

export function captureNotice(result: RunResult, format: 'markdown' | 'html' | 'json' | 'playwright') {
  const { data, truncated } = result
  const notes = []
  if (format === 'json') {
    const limited = groups
      .filter(group => data[group].length < data.totals[group])
      .map(group => extracted(data, group) + ' ' + group)
    if (limited.length) notes.push('Showing ' + new Intl.ListFormat('en').format(limited) + '.')
    if (truncated.fields) notes.push('Some long fields were shortened.')
  }
  if (truncated.html && (format === 'html' || format === 'markdown')) {
    const length = result.html.length.toLocaleString('en-US')
    notes.push(format === 'html'
      ? 'Showing the first ' + length + ' characters of HTML.'
      : 'Generated from the first ' + length + ' characters of HTML.')
  }
  if (format === 'markdown' && truncated.markdown) {
    notes.push('Showing the first ' + result.markdown.length.toLocaleString('en-US') + ' characters of Markdown.')
  }
  return notes.join(' ')
}
