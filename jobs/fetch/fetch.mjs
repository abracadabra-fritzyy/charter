// Charter fetch job. Input: env URLS (comma list, at most 5), optional CHARTER_PROXY.
// Output: /out/result.json { pages: [{ url, text, jpegBase64 }] }, exit 0.
// On failure: /out/error.txt and exit 2.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { checkUrl } from './guard.mjs';
import { pinnedFetch } from './pinned-fetch.mjs';
import { chromiumArgs } from './launch.mjs';

const MAX_URLS = 5;
const MAX_TEXT_BYTES = 32 * 1024;
const NAV_TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 10;

function fail(message) {
  return writeFile('/out/error.txt', String(message).slice(0, 4096)).finally(() => process.exit(2));
}

function truncateUtf8(s, max) {
  const buf = Buffer.from(s, 'utf8');
  if (buf.length <= max) return s;
  // toString drops a trailing partial sequence as U+FFFD; strip it.
  return buf.subarray(0, max).toString('utf8').replace(/�+$/, '');
}

/**
 * Whether this request may take the pinned path. The verdict's addresses are
 * only used when no proxy is configured: a direct Node connection would
 * bypass the proxy's egress restrictions and auditing, so proxy traffic
 * always goes through the browser (route.fetch) with the verdict still
 * blocking.
 */
export function usePinnedFetch(verdict, proxy) {
  return Boolean(verdict.addresses) && !proxy;
}

async function main() {
  const urls = (process.env.URLS ?? '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  if (urls.length === 0) throw new Error('URLS is empty');
  if (urls.length > MAX_URLS) throw new Error(`URLS has ${urls.length} entries, max ${MAX_URLS}`);
  for (const u of urls) {
    if (!/^https?:\/\//i.test(u)) throw new Error(`not an http(s) url: ${u}`);
  }

  const proxy = process.env.CHARTER_PROXY;
  const browser = await chromium.launch({
    args: chromiumArgs(),
    ...(proxy ? { proxy: { server: proxy } } : {}),
  });
  try {
    // Service workers answer requests without entering context.route, so block them.
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      serviceWorkers: 'block',
    });

    // SSRF guard on every request, proxy or not. Chromium follows redirects without
    // re-entering route handlers, so the handler fetches each request itself with
    // redirects off and checks every hop before anything is fulfilled.
    // When a proxy resolves names itself, a local DNS miss is not a reason to refuse.
    // The verdict is checked fresh for every request: a verdict cached per host
    // would let a later request ride an old answer into a private address, and
    // (when no proxy is configured) the fetch is pinned to the addresses the
    // verdict was made on, so a second DNS answer can never steer the
    // connection inward (see pinned-fetch.mjs). With a proxy, the pinned path
    // is never taken — it would bypass the proxy — and the fetch goes through
    // the browser instead, with the verdict still blocking.
    const lookupFailure = proxy ? 'allow' : 'block';
    const verdictFor = (url) => checkUrl(url, { lookupFailure });

    let blockedNavigation; // host that stopped the top-level navigation
    let pendingRedirect; // next hop of a top-level redirect, followed by navigate()
    await context.route('**/*', async (route) => {
      const request = route.request();
      const isMain = request.isNavigationRequest() && request.frame().parentFrame() === null;
      let url = request.url();
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const verdict = await verdictFor(url);
        if (!verdict.ok) {
          if (isMain) blockedNavigation ??= verdict.host;
          return route.abort('blockedbyclient');
        }
        let status;
        let headers;
        let body; // pinned response body, for route.fulfill
        let response; // Playwright response, for the unpinned fallback below
        try {
          if (usePinnedFetch(verdict, proxy)) {
            // Pinned: the connection goes only to the addresses the verdict
            // was made on; a rebinding answer is never consulted.
            ({ status, headers, body } = await pinnedFetch(url, verdict.addresses, {
              method: request.method(),
              headers: request.headers(),
              body: request.postDataBuffer() ?? undefined,
            }));
          } else {
            // No checked addresses to pin to (data:/blob:/about:, or the
            // proxy resolves names itself), or a proxy is configured (the
            // pinned path would bypass it): fetch the way the handler did
            // before, with the browser resolving.
            response = await route.fetch({ url, maxRedirects: 0 });
            status = response.status();
            headers = response.headers();
          }
        } catch {
          return route.abort('failed');
        }
        const location = headers['location'];
        if (location && status >= 300 && status < 400) {
          const next = new URL(location, url).href;
          if (isMain) {
            pendingRedirect = next;
            return route.abort('aborted');
          }
          url = next;
          continue;
        }
        return response ? route.fulfill({ response }) : route.fulfill({ status, headers, body });
      }
      return route.abort('failed');
    });

    // context.route does not see WebSockets. A WebSocket cannot be pinned to
    // the checked addresses — the browser resolves the name again when it
    // connects — so refuse them instead of letting an unchecked resolution
    // reach a private address. The job only needs the page snapshot.
    await context.routeWebSocket('**/*', async (ws) => {
      ws.close({ code: 1008, reason: 'unpinned' });
    });

    async function navigate(page, start) {
      let url = start;
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        blockedNavigation = undefined;
        pendingRedirect = undefined;
        try {
          await page.goto(url, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS });
        } catch (err) {
          if (!blockedNavigation && !pendingRedirect) throw err;
        }
        if (blockedNavigation) throw new Error(`blocked host: ${blockedNavigation}`);
        if (!pendingRedirect) return;
        url = pendingRedirect;
      }
      throw new Error('too many redirects');
    }

    const pages = [];
    for (const url of urls) {
      const page = await context.newPage();
      try {
        await navigate(page, url);
        const jpeg = await page.screenshot({ type: 'jpeg', quality: 60 });
        const text = await page.evaluate(() => document.body?.innerText ?? '');
        pages.push({
          url,
          text: truncateUtf8(text, MAX_TEXT_BYTES),
          jpegBase64: jpeg.toString('base64'),
        });
      } finally {
        await page.close();
      }
    }
    await writeFile('/out/result.json', JSON.stringify({ pages }));
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then(
    () => process.exit(0),
    (err) => fail(err instanceof Error ? err.message : err),
  );
}
