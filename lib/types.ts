export type RunResult = {
  kind: 'demo' | 'live'
  url: string
  title: string
  screenshot: string
  beforeScreenshot?: string
  markdown: string
  html: string
  data: {
    headings: string[]
    links: { text: string; href: string }[]
    buttons: { text: string; disabled: boolean }[]
    totals: { headings: number; links: number; buttons: number }
    title: string
  }
  truncated: { html: boolean; markdown: boolean; fields: boolean }
  playwright: { code: string; steps: string[] }
  durationMs: number
  version: string
  liveEnabled: boolean
  recorded?: boolean
}
