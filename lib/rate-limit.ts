// Small in-memory rate limiter for abuse-sensitive endpoints.
//
// HONEST LIMIT: this is per serverless instance (one warm function holds
// its own counters), not a global store — a determined attacker can spread
// requests across instances. It still stops casual flooding and scripted
// bursts from one client, which is the realistic threat here. A global
// limiter would need an external store (e.g. Upstash Redis, paid) and is
// not on the free tier.

const buckets = new Map<string, number[]>();

/**
 * Allow at most `limit` calls for `key` per `windowMs`. Returns false when
 * the caller must be told to slow down (429).
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  // Keep the map bounded: drop keys with no recent hits.
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (v.length === 0 || now - v[v.length - 1] > windowMs) buckets.delete(k);
    }
  }
  return true;
}

/** Best-effort client IP for rate-limit keys (Vercel sets x-forwarded-for). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return (req.headers.get("x-real-ip") || "unknown").slice(0, 64);
}

/** 429 response body (Bengali). */
export function rateLimited(): Response {
  return Response.json(
    { error: "অনেকবার চেষ্টা করা হয়েছে। একটু পরে আবার চেষ্টা করুন।" },
    { status: 429 }
  );
}
