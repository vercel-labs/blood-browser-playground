# Blood Browser Playground

See what a scraper can read after a click changes a page. This Next.js playground uses [Blood Browser](https://github.com/context-dot-dev/blood-browser) and Playwright to capture screenshots alongside the rendered HTML, Markdown, and structured page data.

[![Deploy to Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fvercel-labs%2Fblood-browser-playground)

The [built-in example](fixtures/tickets.html) reserves a seat at Northstar Hall. Switch between **Before** and **After** to see the seat count drop from three to two, then open **JSON** to confirm that the **Seat reserved** button is disabled.

The default deployment replays a [saved capture](fixtures/demo.json) without starting a sandbox. To inspect your own site, [enable live captures](#capture-a-public-url) with Vercel Sandbox.

## Run locally

With Node.js 22.18 or later and npm installed, run these commands from the repository root.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open the URL Next.js prints in your terminal and select **Replay example**. You can explore the results without installing Blood Browser or signing in to Vercel.

### Run the example in a fresh browser

On macOS with Apple silicon or Linux on x64 or arm64, you can run the ticket example locally. Stop the development server before installing [Blood Browser 0.1.8](https://github.com/context-dot-dev/blood-browser/releases/tag/v0.1.8).

```sh
npm run setup:browser
PLAYGROUND_LOCAL_DEMO=1 npm run dev -- --hostname 127.0.0.1
```

The [installer](scripts/browser.mjs) verifies the download's SHA-256 digest before extracting the browser. Once Next.js restarts, select **Run example** and look for **Verified 2 seats left** in the action log.

To try a different interaction, edit the ticket page and its [Playwright checks](scripts/inspect.mjs). Run `npm run demo` to replace the saved capture with the new result.

## Capture a public URL

In live mode, both **Run** and **Run example** start a [Vercel Sandbox](https://vercel.com/docs/sandbox/quickstart) and can incur charges. Before enabling live captures on Vercel, [protect all deployments](https://vercel.com/docs/deployment-protection#all-deployments), including your production domain.

Set these [environment variables](https://vercel.com/docs/environment-variables) for your target environment and redeploy. The Sandbox SDK [authenticates automatically](https://vercel.com/docs/sandbox/concepts/authentication) on Vercel.

```dotenv
PLAYGROUND_LIVE=1
PLAYGROUND_HOSTS=example.com
```

Enter `https://example.com/` and select **Run**. Keep credentials and signed URLs out of the playground because the exported script includes the URL you enter.

To allow other sites, add their exact hostnames to `PLAYGROUND_HOSTS`, separated by commas. Leaving it empty or unset allows any public HTTPS hostname that passes the [URL checks](lib/policy.ts).

### Use Vercel Sandbox during local development

Back up any local settings you need to keep in `.env.local`. From the repository root, use the [Vercel CLI](https://vercel.com/docs/cli) to link your project and pull its development credentials.

```sh
vercel login
vercel link
vercel env pull
```

Check that `.env.local` contains `VERCEL_OIDC_TOKEN` and add the two playground settings above if they're missing. Restart Next.js to load the settings. If the token expires, run `vercel env pull` again.

Set `PLAYGROUND_LOCAL_DEMO=1` to keep the ticket example local while live captures are enabled. Public URLs always run in a sandbox, and Vercel deployments ignore the local flag.

## Inspect a capture

| Tab | What you can inspect |
| --- | --- |
| Preview | Screenshots of the 1200 × 650 viewport, including both states of the ticket example. |
| Markdown | Text and links that Turndown converts from the captured HTML. |
| HTML | The rendered page source, displayed as text and downloaded as `page.html.txt`. |
| JSON | The page title, headings, links, and buttons, including each button's disabled state. |
| Playwright | The script you can download to repeat the browser actions. |

The worker keeps the first 180,000 characters of HTML and generates up to 72,000 characters of Markdown from that HTML. JSON includes the first 100 items in each group and the total count for the full page.

### Reproduce the ticket screenshots

After installing Blood Browser locally, download `capture.mjs` from the ticket example's **Playwright** tab to the repository root. Run `npm run cdp` in one terminal to start the browser with the Chrome DevTools Protocol enabled.

In another terminal, run `node capture.mjs` from the same directory. The script prints `2 seats left` and writes `before.png` and `screenshot.png`. Stop the browser with Ctrl+C when you're done.

Exported scripts connect to a running browser without creating a sandbox. Only replay public URLs in an isolated environment with equivalent network restrictions.

## How live runs work

The [API route](app/api/run/route.ts) accepts a URL or the built-in example. Each server instance allows two concurrent runs and ten starts per minute. If you share the app, set a rate limit across instances to control total usage.

After installing dependencies and verifying the browser download, the [worker](lib/sandbox.ts) updates the [sandbox firewall](https://vercel.com/docs/sandbox/concepts/firewall). It blocks outbound traffic for the ticket example and allows only the requested hostname for public pages. Redirects to other hosts can fail, and images or styles hosted elsewhere may be missing.

Each sandbox has a 75-second timeout that includes setup. The playground reports only the time spent running the browser and processing the capture. After a run finishes or fails, the worker requests deletion and tries to stop the sandbox if deletion fails.

## Run the tests

Run `npm test` to check capture output, URL validation, rate limits, and sandbox cleanup. The tests simulate the Sandbox API, so you can run them and `npm run build` without starting a sandbox.

## Learn more

- See how [Blood Browser](https://vercel.com/i/what-is-blood-browser) renders pages and which browser automation tasks it supports.
- Explore the [Blood programming language](https://vercel.com/i/what-is-blood-programming-language) behind the browser engine.
- Learn how the [Vessel React framework](https://vercel.com/i/what-is-vessel) uses Blood to serve static files and Node.js to render React pages.
