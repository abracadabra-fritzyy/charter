/** At most `max` hits per key within `windowMs`. Counts the attempt it allows. */
export function slidingLimit(
  now: () => number,
  max: number,
  windowMs: number,
  onScan?: () => void,
): (key: string) => boolean {
  const hits = new Map<string, number[]>();
  let lastPurge = -Infinity;
  return (key) => {
    const t = now();
    // Purge at most once per window: scanning every key on every call once the map is
    // large makes each request O(distinct keys in the window), so a caller rotating
    // keys (addresses) taxes every later request. Expired keys kept between purges
    // change nothing: each key's own hits are filtered below before they count.
    if (hits.size > 256 && t - lastPurge >= windowMs) {
      lastPurge = t;
      onScan?.();
      for (const [k, v] of hits) if (v[v.length - 1]! <= t - windowMs) hits.delete(k);
    }
    const recent = (hits.get(key) ?? []).filter((x) => x > t - windowMs);
    const ok = recent.length < max;
    if (ok) recent.push(t);
    hits.set(key, recent);
    return ok;
  };
}
