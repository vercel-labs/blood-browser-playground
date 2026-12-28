import { memo } from 'react'
import { highlight, type Language } from '../lib/highlight'

export default memo(function Syntax({ language, text }: { language: Language; text: string }) {
  // Treat every part of the captured page as text, even when inspecting HTML.
  return highlight(language, text).map(part => {
    if (!part.style) return part.value
    const breakBefore = language === 'playwright' && part.style === 'tok-string'
    return <span key={part.start} className={part.style}>{breakBefore && <wbr />}{part.value}</span>
  })
})
