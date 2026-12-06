// Fetch pinned to the addresses the SSRF guard already checked, the way
// src/door/safe-fetch.ts does it for the door: the hostname is kept for the
// Host header and TLS SNI, but the connection goes only to the checked
// addresses, so a second DNS answer can never steer the request inward
// (DNS rebinding). Follows no redirects; the caller walks them hop by hop.
// Returns { status, headers, body } with headers already shaped for
// `route.fulfill`. Callers must only pass addresses `checkUrl` approved.
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';

/** Per-response body cap: the job only needs the page, not an unbounded download. */
export const PINNED_FETCH_MAX_BYTES = 10 * 1024 * 1024;
/** Per-request timeout, matching the navigation timeout in fetch.mjs. */
export const PINNED_FETCH_TIMEOUT_MS = 30_000;

// Hop-by-hop headers, plus Set-Cookie: the fulfilled response carries the
// buffered body instead of the wire stream, so chunked framing no longer
// applies, and cookies from a pinned response are not stored in the browser
// jar (the job takes a snapshot; it never logs in anywhere).
const DROP_HEADERS = new Set(['transfer-encoding', 'connection', 'keep-alive', 'set-cookie']);

export function pinnedFetch(
  url,
  addresses,
  { method = 'GET', headers = {}, body, timeoutMs = PINNED_FETCH_TIMEOUT_MS, maxBytes = PINNED_FETCH_MAX_BYTES } = {},
) {
  return new Promise((resolve, reject) => {
    if (addresses.length === 0) throw new Error('pinned fetch needs at least one checked address');
    const u = new URL(url);
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const https = u.protocol === 'https:';
    // Hands the connection only the addresses checked above, whatever it asks for.
    const lookup = (_name, opts, cb) => {
      const all = addresses.map((address) => ({ address, family: isIP(address) }));
      if (opts.all) cb(null, all);
      else cb(null, all[0].address, all[0].family);
    };
    const outHeaders = { ...headers };
    for (const k of Object.keys(outHeaders)) {
      const lower = k.toLowerCase();
      if (DROP_HEADERS.has(lower) || lower === 'host' || lower === 'content-length') delete outHeaders[k];
    }
    if (body !== undefined) outHeaders['content-length'] = String(body.length);
    let settled = false;
    const fail = (e) => {
      if (!settled) {
        settled = true;
        reject(e);
      }
    };
    const req = (https ? httpsRequest : httpRequest)({
      protocol: u.protocol,
      hostname: host,
      port: u.port || undefined,
      path: u.pathname + u.search,
      method,
      headers: outHeaders,
      lookup,
      agent: false,
      ...(https && !isIP(host) ? { servername: host } : {}),
    });
    req.setTimeout(timeoutMs, () => {
      const e = new Error(`pinned fetch timed out after ${timeoutMs} ms: ${url}`);
      req.destroy();
      fail(e);
    });
    req.on('error', fail);
    req.on('response', (m) => {
      const chunks = [];
      let seen = 0;
      let over = false;
      let ended = false;
      m.on('data', (c) => {
        if (over) return;
        seen += c.length;
        if (seen > maxBytes) {
          over = true;
          // Reject here, not via the destroy error: destroying the request
          // while its response is streaming does not reliably emit 'error'.
          const e = new Error(`pinned fetch body exceeds ${maxBytes} bytes: ${url}`);
          req.destroy();
          fail(e);
          return;
        }
        chunks.push(c);
      });
      m.on('end', () => {
        if (over || settled) return;
        ended = true;
        settled = true;
        const respHeaders = {};
        for (const [k, v] of Object.entries(m.headers)) {
          if (DROP_HEADERS.has(k)) continue;
          respHeaders[k] = v;
        }
        const bodyBuf = Buffer.concat(chunks);
        respHeaders['content-length'] = String(bodyBuf.length);
        resolve({ status: m.statusCode ?? 0, headers: respHeaders, body: bodyBuf });
      });
      m.on('error', fail);
      m.on('close', () => {
        if (!ended && !settled) fail(new Error(`pinned fetch connection closed before the body ended: ${url}`));
      });
    });
    req.end(body);
  });
}
