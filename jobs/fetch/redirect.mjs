// Redirect semantics for the fetch job's manual hop following. Kept apart from
// fetch.mjs (which needs Playwright) so they can be tested.

/**
 * The request for the next hop, or undefined when fetch would not follow this
 * response as a redirect. The handler in fetch.mjs follows hops itself so the
 * SSRF guard sees each one, so it must also do what fetch does to the request:
 * a 303 (and a 301/302 answering a POST) becomes a GET with no body, while
 * 307/308 replay the method and body. Replaying a POST the page meant to turn
 * into a GET would send its side effect twice.
 */
export function redirectRequest({ status, location, url, method, postData, headers }) {
  if (!location || ![301, 302, 303, 307, 308].includes(status)) return undefined;
  const next = { url: new URL(location, url).href, method, postData, headers };
  const toGet =
    (status === 303 && method !== 'GET' && method !== 'HEAD') ||
    ((status === 301 || status === 302) && method === 'POST');
  if (toGet) {
    next.method = 'GET';
    next.postData = undefined;
    next.headers = { ...headers };
    delete next.headers['content-type'];
    delete next.headers['content-length'];
  }
  return next;
}
