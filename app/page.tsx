'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight, CircleAlert, LoaderCircle, Play, X } from 'lucide-react'
import type { RunResult } from '../lib/types'
import Results from './results'

type Request = { demo: true } | { url: string }

async function run(signal: AbortSignal, request?: Request): Promise<RunResult> {
  const response = await fetch('/api/run', {
    signal,
    cache: 'no-store',
    ...(request && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    }),
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The server could not return a capture. Try again in a moment.')
  }
  const result = await response.json()
  if (!response.ok || result.error) {
    throw new Error(result.error || 'The browser could not capture this page.')
  }
  return result
}

function Header() {
  return (
    <header className="site-header">
      <div className="shell">
        <h1>
          <svg width="32" height="32" viewBox="0 0 36 36" aria-hidden="true">
            <path fill="var(--red)" d="M18 1C14 6 5 15 5 22a13 13 0 0 0 26 0C31 15 22 6 18 1Z"/>
            <path fill="white" d="m12 14 14 6-6 1 4 5-2.5 2-4-5-2.5 5Z"/>
          </svg>
          Blood Browser <span>Playground</span>
        </h1>
        <nav aria-label="Blood Browser resources">
          <a href="https://vercel.com/i/what-is-blood-browser" target="_blank" rel="noopener noreferrer">
            About<span>&nbsp;Blood Browser</span> <ArrowUpRight />
          </a>
          <a href="https://github.com/context-dot-dev/blood-browser" target="_blank" rel="noopener noreferrer">
            GitHub <ArrowUpRight />
          </a>
        </nav>
      </div>
    </header>
  )
}

export default function Playground() {
  const [result, setResult] = useState<RunResult>()
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [activity, setActivity] = useState<'Loading' | 'Running' | null>('Loading')
  const [sample, setSample] = useState(true)
  const pending = !!activity
  const progress = activity === 'Running' ? 'Running Blood Browser' : 'Loading example'
  const address = url.trim()
  const action = address ? 'Run' : result?.recorded ? 'Replay example' : 'Run example'
  const controller = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)

  async function load(request?: Request) {
    controller.current?.abort()
    const task = new AbortController()
    controller.current = task
    setActivity(request && !result?.recorded ? 'Running' : 'Loading')
    setError('')
    try {
      const next = await run(task.signal, request)
      if (task.signal.aborted) return
      setResult(next)
      setSample(!request || Boolean(next.recorded))
      setUrl(next.kind === 'live' ? next.url : '')
    } catch (error) {
      if (task.signal.aborted) return
      const message = error instanceof TypeError
        ? 'Could not reach the playground. Check your connection and try again.'
        : error instanceof Error ? error.message : 'Could not load the result. Try again.'
      setError(message)
    } finally {
      if (!task.signal.aborted) setActivity(null)
    }
  }

  useEffect(() => {
    void load()
    return () => controller.current?.abort()
  }, [])

  function editUrl(value: string) {
    setError('')
    setUrl(value)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !result || !address) return
    void load({ url: address })
  }

  return (
    <>
      <Header />
      <main className="shell">
        <form onSubmit={submit} className="run-form" aria-label="Run Blood Browser">
          {result && !result.liveEnabled ? (
            <p className="demo-target">Reserve a seat at <strong>Northstar Hall</strong></p>
          ) : (
            <div className="url-field">
              <input
                ref={input} aria-label="Public URL" aria-describedby="url-hint" inputMode="url" type="text"
                autoComplete="off" autoCapitalize="off" spellCheck={false}
                placeholder="Public HTTPS URL" value={url} disabled={pending || !result}
                onChange={event => editUrl(event.target.value)}
              />
              {url && (
                <button type="button" aria-label="Clear URL" disabled={pending}
                  onClick={() => { editUrl(''); input.current?.focus() }}>
                  <X />
                </button>
              )}
            </div>
          )}
          <button type={address ? 'submit' : 'button'} className="run-button" disabled={pending || !result}
            onClick={address ? undefined : () => void load({ demo: true })}>
            {!pending && <Play size={14} fill="currentColor" />}
            {activity ?? action}
          </button>
        </form>
        <p className="hint" id="url-hint">Keep secrets out of the URL. Resources on other hosts may be missing.</p>
        {result && !result.liveEnabled && (
          <details className="hint setup">
            <summary>How to enable public URLs with Vercel Sandbox</summary>
            <p>
              Follow the <a href="https://vercel.com/docs/sandbox/quickstart" target="_blank"
                rel="noopener noreferrer">Sandbox quickstart</a> to link your project and pull a development token.
              Set <code>PLAYGROUND_LIVE=1</code> in <code>.env.local</code> and restart the app.
            </p>
            <p>
              Each public URL run creates a fresh sandbox and can incur charges. Restrict access before sharing the app.
            </p>
          </details>
        )}
        {error && (
          <div className="alert" role="alert">
            <CircleAlert />
            <span>{error} {result && 'The previous capture is still visible.'}</span>
            {!result && <button onClick={() => void load()}>Retry</button>}
          </div>
        )}
        <div className="sr-only" role="status">
          {pending ? progress : result && !error ? (sample ? 'Example loaded. ' : 'Capture ready. ') + result.title : ''}
        </div>
        <section aria-label="Browser output" className="inspector" aria-busy={pending} inert={pending}>
          {result && <Results result={result} sample={sample} />}
          {pending && (
            <div className="loading">
              <LoaderCircle className="spinner" size={24} />
              {progress}…
            </div>
          )}
          {!result && !pending && <div className="loading">No capture available</div>}
        </section>
      </main>
    </>
  )
}
