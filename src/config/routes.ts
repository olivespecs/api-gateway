import { RouteConfig } from '../types';

/**
 * Gateway Route Table
 * ────────────────────────────────────────────────────────
 * Each entry maps an incoming URL prefix to an upstream
 * microservice, with per-route auth and rate-limit settings.
 *
 * Fields:
 *  path            — URL prefix to match (longest-first wins)
 *  target          — upstream service base URL
 *  auth            — require valid JWT?
 *  rateLimit       — max requests per window per client
 *  rateLimitWindowMs — sliding window size in ms (default 60s)
 *  serviceName     — friendly name used in logs
 */
const routes: RouteConfig[] = [
  {
    path: '/api/users',
    target: 'http://localhost:3001',
    auth: true,
    rateLimit: 100,
    rateLimitWindowMs: 60_000,
    serviceName: 'Users Service',
  },
  {
    path: '/api/products',
    target: 'http://localhost:3002',
    auth: false,          // public — no JWT needed
    rateLimit: 200,
    rateLimitWindowMs: 60_000,
    serviceName: 'Products Service',
  },
  {
    path: '/api/orders',
    target: 'http://localhost:3003',
    auth: true,
    rateLimit: 50,
    rateLimitWindowMs: 60_000,
    serviceName: 'Orders Service',
  },
];

// Sort by path length descending so more-specific prefixes match first
export default routes.sort((a, b) => b.path.length - a.path.length);
