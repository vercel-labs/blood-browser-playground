import { parser as css } from '@lezer/css'
import { highlightTree, tagHighlighter, tags } from '@lezer/highlight'
import { configureNesting, parser as html } from '@lezer/html'
import { parser as javascript } from '@lezer/javascript'
import { parser as json } from '@lezer/json'

const parsers = {
  html: html.configure({
    wrap: configureNesting([
      { tag: 'style', parser: css },
      { tag: 'script', attrs: a => Boolean(a.type?.includes('json')), parser: json },
      { tag: 'script', parser: javascript },
    ]),
  }),
  json,
  playwright: javascript,
}

const styles = tagHighlighter([
  { tag: [tags.keyword, tags.modifier], class: 'tok-keyword' },
  { tag: [tags.tagName, tags.function(tags.variableName), tags.function(tags.propertyName)], class: 'tok-name' },
  { tag: [tags.string, tags.attributeValue], class: 'tok-string' },
  { tag: [tags.propertyName, tags.attributeName], class: 'tok-key' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], class: 'tok-literal' },
  { tag: [tags.comment, tags.meta], class: 'tok-comment' },
])

export type Language = keyof typeof parsers
type Part = { start: number; value: string; style?: string }

export function highlight(language: Language, source: string): Part[] {
  const parts: Part[] = []
  let offset = 0
  try {
    const tree = parsers[language].parse(source)
    highlightTree(tree, styles, (start, end, style) => {
      // Bound the number of DOM nodes even for dense or malformed input.
      if (parts.length >= 16000) return
      if (start > offset) parts.push({ start: offset, value: source.slice(offset, start) })
      parts.push({ start, value: source.slice(start, end), style })
      offset = end
    })
  } catch {
    return [{ start: 0, value: source }]
  }
  if (offset < source.length) parts.push({ start: offset, value: source.slice(offset) })
  return parts
}
