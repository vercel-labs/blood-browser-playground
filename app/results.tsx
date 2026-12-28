import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, Copy, Download, Info, Maximize2, X } from 'lucide-react'
import { captureNotice, extracted } from '../lib/presentation'
import type { RunResult } from '../lib/types'

const Syntax = lazy(() => import('./syntax'))

const tabs = [
  { id: 'preview', label: 'Preview', file: 'screenshot.png' },
  { id: 'markdown', label: 'Markdown', file: 'page.md' },
  { id: 'html', label: 'HTML', file: 'page.html.txt' },
  { id: 'json', label: 'JSON', file: 'page.json' },
  { id: 'playwright', label: 'Playwright', file: 'capture.mjs' },
] as const

type Tab = typeof tabs[number]
type Output = { result: RunResult; sample: boolean }

function formatDuration(ms: number) {
  return ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(2) + ' s'
}

function Summary({ result, sample }: Output) {
  return (
    <aside aria-label="Run details">
      <section className="details">
        <h2>{result.title || 'Untitled page'}</h2>
        {result.kind === 'live' && <bdi title={result.url}>{result.url}</bdi>}
        <dl>
          <div><dt>Blood Browser</dt><dd><code>{result.version}</code></dd></div>
          <div><dt>Browser execution time</dt><dd>{formatDuration(result.durationMs)}</dd></div>
          <div><dt>Headings</dt><dd>{extracted(result.data, 'headings')}</dd></div>
          <div><dt>Links</dt><dd>{extracted(result.data, 'links')}</dd></div>
        </dl>
      </section>
      <section className="steps">
        <h2>{sample ? 'Example actions' : 'Action log'}</h2>
        <ol>
          {result.playwright.steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </section>
    </aside>
  )
}

function Actions({ tab, text, png }: { tab: { id: Tab['id']; label: string; file: string }; text: string; png: string }) {
  const [feedback, setFeedback] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const preview = tab.id === 'preview'
  const label = preview ? 'screenshot' : tab.label

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  function notify(message: string) {
    if (timer.current) clearTimeout(timer.current)
    setFeedback(message)
    timer.current = setTimeout(() => setFeedback(''), message === 'Copied' ? 1800 : 4000)
  }

  async function copy() {
    try {
      if (preview) {
        const image = fetch(png).then(res => res.blob())
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
      } else {
        await navigator.clipboard.writeText(text)
      }
      notify('Copied')
    } catch {
      notify('Could not copy. Try downloading the file.')
    }
  }

  function download() {
    const href = preview ? png : URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = tab.file
    anchor.click()
    if (!preview) setTimeout(() => URL.revokeObjectURL(href), 1000)
  }

  return (
    <div className="actions">
      <small>{tab.file}</small>
      <button onClick={copy} aria-label={'Copy ' + label} title={'Copy ' + label}>
        {feedback === 'Copied' ? <Check /> : <Copy />}
      </button>
      <button onClick={download} aria-label={'Download ' + tab.file} title={'Download ' + tab.file}>
        <Download />
      </button>
      <span role="status">{feedback}</span>
    </div>
  )
}

function Screenshot({ png, title }: { png: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const alt = 'Blood Browser screenshot of ' + (title || 'the captured page')
  return (
    <div className="preview">
      <button className="screenshot" onClick={() => dialog.current?.showModal()}
        aria-label="Enlarge screenshot" title="Enlarge screenshot">
        <img src={png} alt={alt} />
        <Maximize2 size={18} />
      </button>
      <dialog ref={dialog} aria-label="Screenshot" onClick={event => {
        if (event.target === dialog.current) dialog.current?.close()
      }}>
        <div className="row">
          <strong>{title || 'Screenshot'}</strong>
          <button aria-label="Close screenshot" onClick={() => dialog.current?.close()}><X /></button>
        </div>
        <div className="image-scroll"><img src={png} alt={alt} /></div>
      </dialog>
    </div>
  )
}

export default function Results({ result, sample }: Output) {
  const [tab, setTab] = useState<Tab>(tabs[0])
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const [beforeFor, setBeforeFor] = useState<RunResult | null>(null)
  const canCompare = tab.id === 'preview' && Boolean(result.beforeScreenshot)
  const before = canCompare && beforeFor === result
  const png = before ? result.beforeScreenshot! : result.screenshot
  const file = before ? { ...tab, file: 'before.png' as const } : tab
  let text = ''
  if (tab.id === 'markdown') text = result.markdown
  if (tab.id === 'html') text = result.html
  if (tab.id === 'json') text = JSON.stringify(result.data, null, 2)
  if (tab.id === 'playwright') text = result.playwright.code
  const notice = tab.id === 'preview' ? '' : captureNotice(result, tab.id)

  function select(index: number) {
    setTab(tabs[index])
    buttons.current[index]?.focus()
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    switch (event.key) {
      case 'Home': select(0); break
      case 'End': select(tabs.length - 1); break
      case 'ArrowLeft': select((index + tabs.length - 1) % tabs.length); break
      case 'ArrowRight': select((index + 1) % tabs.length); break
      default: return
    }
    event.preventDefault()
  }

  return (
    <>
      <div className="output">
        <div className="output-toolbar">
          <div role="tablist" aria-label="Output format">
            {tabs.map((option, index) => (
              <button key={option.id} ref={node => { buttons.current[index] = node }}
                role="tab" id={option.id} aria-controls="capture" aria-selected={option.id === tab.id}
                tabIndex={option.id === tab.id ? 0 : -1} onKeyDown={e => navigate(e, index)}
                onClick={() => setTab(option)}>
                {option.label}
              </button>
            ))}
          </div>
          <div className="tools">
            {canCompare && (
              <div className="compare" role="group" aria-label="Reservation screenshot">
                <button aria-pressed={before} onClick={() => setBeforeFor(result)}>Before</button>
                <button aria-pressed={!before} onClick={() => setBeforeFor(null)}>After</button>
              </div>
            )}
            <Actions key={file.file + result.url + result.durationMs} tab={file} text={text} png={png} />
          </div>
        </div>
        <div key={tab.id + result.url + result.durationMs} role="tabpanel" id="capture"
          aria-labelledby={tab.id} tabIndex={0}>
          {tab.id === 'preview'
            ? <Screenshot png={png} title={canCompare
                ? result.title + (before ? ' · 3 seats left' : ' · 2 seats left')
                : result.title} />
            : <>
                {notice && <p className="notice"><Info />{notice}</p>}
                <div className="code-scroll">
                  <pre tabIndex={0} aria-label={tab.label + ' output'}><code>{tab.id === 'markdown'
                    ? text
                    : <Suspense fallback={text}><Syntax language={tab.id} text={text} /></Suspense>
                  }</code></pre>
                </div>
              </>}
        </div>
      </div>
      <Summary result={result} sample={sample} />
    </>
  )
}
