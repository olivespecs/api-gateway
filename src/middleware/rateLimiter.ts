import { Response, NextFunction } from 'express';
import { GatewayRequest, RateLimitRecord } from '../types';

// ─── In-Memory Store ──────────────────────────────────────────────────────────

/**
 * Sliding-window rate limit store.
 * Key format: "<clientKey>:<routePath>"
 *
 * Uses a plain Map — swap for Redis client for distributed deployments.
 */
const store = new Map<string, RateLimitRecord>();

/**
 * Clean up expired window records every 5 minutes to prevent memory leaks.
 * Only entries whose window has fully expired (no chance of Retry-After relevance)
 * are removed.
 */
function scheduleCleanup(): void {
  setInterval(() => {
    const now = Date.now();
    let removed = 0;
    for (const [key, record] of store.entries()) {
      // Use a generous 2x window as safety margin before deletion
      if (now - record.windowStart > 120_000) {
        store.delete(key);
        removed++;
      }
    }
    if (removed > 0) {
      console.log(`[RateLimiter] 🧹 Cleaned ${removed} expired record(s). Store size: ${store.size}`);
    }
  }, 5 * 60 * 1000);
}

scheduleCleanup();

// ─── Key Builder ──────────────────────────────────────────────────────────────

/**
 * Builds a unique key for each (client, route) pair.
 *
 * When the request is authenticated the JWT subject is used so limits
 * are per-user, not per-IP.  Unauthenticated requests fall back to IP.
 */
function buildKey(req: GatewayRequest, routePath: string): string {
  const clientId =
    req.user?.sub ??
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ??
    req.socket.remoteAddress ??
    'unknown';

  return `${clientId}:${routePath}`;
}

// ─── Middleware Factory ────────────────────────────────────────────────────────

/**
 * Returns an Express middleware that enforces a per-route sliding-window
 * rate limit.  The limit and window are read from the matched route config
 * attached by the server before this middleware runs.
 *
 * Algorithm
 * ─────────
 * 1. Look up (or create) a record in the store.
 * 2. If the current time is outside the window, reset the record.
 * 3. Increment the counter.
 * 4. If counter > limit → reject with 429 + Retry-After header.
 * 5. Otherwise set informational headers and continue.
 */
export function rateLimiter(
  req: GatewayRequest,
  res: Response,
  next: NextFunction,
): void {
  const route = req.routeConfig;

  // No route config attached → skip (shouldn't happen in normal flow)
  if (!route) {
    next();
    return;
  }

  const limit      = route.rateLimit;
  const windowMs   = route.rateLimitWindowMs ?? 60_000;
  const key        = buildKey(req, route.path);
  const now        = Date.now();

  let record = store.get(key);

  if (!record || now - record.windowStart >= windowMs) {
    // Start a fresh window
    record = { count: 0, windowStart: now };
  }

  record.count++;
  store.set(key, record);

  const remaining     = Math.max(0, limit - record.count);
  const windowResetMs = windowMs - (now - record.windowStart);
  const retryAfterSec = Math.ceil(windowResetMs / 1000);

  // Always expose rate-limit info headers
  res.setHeader('X-RateLimit-Limit',     limit);
  res.setHeader('X-RateLimit-Remaining', remaining);
  res.setHeader('X-RateLimit-Reset',     Math.ceil((record.windowStart + windowMs) / 1000));

  if (record.count > limit) {
    res.setHeader('Retry-After', retryAfterSec);
    res.status(429).json({
      error:   'Too Many Requests',
      message: `Rate limit of ${limit} requests per ${windowMs / 1000}s exceeded.`,
      retryAfterSeconds: retryAfterSec,
    });
    return;
  }

  next();
}
