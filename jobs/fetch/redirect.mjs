// Redirect semantics for the fetch job's manual hop following. Kept apart from
// fetch.mjs (which needs Playwright) so they can be tested.

/**
 * The request for the next hop, or undefined when fetch would not follow this
 * response as a redirect. The handler in fetch.mjs follows hops itself so the
 * SSRF guard sees each one, so it must also do what fetch does to the request:
 * a 303 (and a 301/302 answering a POST) becomes a GET with no body, while
 * 307/308 replay the method and body. Replaying a POST the page meant to turn
 * into a GET would send its side effect twice.
 *
 * A converted hop's body is an empty Buffer, not undefined: route.fetch
 * re-attaches the original request's body when postData is omitted, so only an
 * explicit empty body keeps the original POST body off the GET hop.
 */
export function redirectRequest({ status, location, url, method, postData, headers }) {
  if (!location || ![301, 302, 303, 307, 308].includes(status)) return undefined;
  const next = { url: new URL(location, url).href, method, postData, headers };
  const toGet =
    (status === 303 && method !== 'GET' && method !== 'HEAD') ||
    ((status === 301 || status === 302) && method === 'POST');
  if (toGet) {
    next.method = 'GET';
    next.postData = Buffer.alloc(0);
    next.headers = { ...headers };
    delete next.headers['content-type'];
    delete next.headers['content-length'];
  }
  return next;
}

/**
 * The options fetch.mjs passes to route.fetch for one hop. postData is present
 * whenever the hop has a body to send or to suppress: the original body on the
 * first hop and on 307/308 replays, and the empty Buffer a converted hop
 * carries. It is omitted only when the original request had no body at all
 * (an ordinary GET), where there is nothing for route.fetch to re-attach and
 * forcing an empty body would add content headers the page never sent.
 */
export function routeFetchOptions({ url, method, postData, headers }) {
  return { url, maxRedirects: 0, method, headers, ...(postData !== undefined ? { postData } : {}) };
}
