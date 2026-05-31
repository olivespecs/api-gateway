/**
 * API Gateway — Entry Point
 * ──────────────────────────────────────────────────────────────────────────────
 * Middleware pipeline per route:
 *
 *   requestLogger → attachRouteConfig → rateLimiter → authenticate → proxy
 *
 * Public routes (auth: false) skip the authenticate step.
 * The /health and /auth/token endpoints are handled directly by the gateway.
 */

import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';

import routes               from './config/routes';
import { requestLogger, printBanner } from './middleware/logger';
import { rateLimiter }      from './middleware/rateLimiter';
import { authenticate, signToken } from './middleware/auth';
import { createRouteProxy, attachRouteConfig } from './proxy/proxyHandler';
import { startMockServices } from './services/mockServices';
import { GatewayRequest }   from './types';

// ─── App Bootstrap ────────────────────────────────────────────────────────────

const app  = express();
const PORT = parseInt(process.env.GATEWAY_PORT ?? '3000', 10);

// Parse JSON bodies (needed for /auth/token)
app.use(express.json());

// ─── Request ID Injection ─────────────────────────────────────────────────────

/**
 * Assigns a unique UUIDv4 to every incoming request so it can be correlated
 * across gateway logs and upstream service logs.
 */
app.use((req: GatewayRequest, res: Response, next: NextFunction) => {
  req.requestId = uuidv4();
  res.setHeader('X-Request-ID', req.requestId);
  next();
});

// ─── Global Request Logger ────────────────────────────────────────────────────

app.use(requestLogger as unknown as express.RequestHandler);

// ─── Built-in Gateway Endpoints ───────────────────────────────────────────────

/**
 * GET /health
 * Simple liveness probe — no auth, no rate limiting.
 */
app.get('/health', (_req: Request, res: Response) => {
  res.json({
    status:    'ok',
    gateway:   'API Gateway',
    version:   process.env.GATEWAY_VERSION ?? '1.0.0',
    timestamp: new Date().toISOString(),
    uptime:    process.uptime(),
    routes:    routes.map(r => ({
      path:        r.path,
      target:      r.target,
      auth:        r.auth,
      rateLimit:   r.rateLimit,
      serviceName: r.serviceName,
    })),
  });
});

/**
 * POST /auth/token
 * Demo token issuer — NOT for production use.
 *
 * Body: { "username": "alice", "role": "admin" }
 * Returns: { "token": "<jwt>" }
 */
app.post('/auth/token', (req: Request, res: Response) => {
  const { username, role } = req.body as { username?: string; role?: string };

  if (!username) {
    res.status(400).json({ error: 'Bad Request', message: '`username` is required.' });
    return;
  }

  const validRoles = ['admin', 'user', 'service'];
  const userRole   = validRoles.includes(role ?? '') ? (role as 'admin' | 'user' | 'service') : 'user';

  const token = signToken({
    sub:      uuidv4(),
    username: username.trim(),
    role:     userRole,
  });

  res.json({
    token,
    type:       'Bearer',
    expiresIn:  process.env.JWT_EXPIRES_IN ?? '1h',
    note:       'This is a demo issuer. Use a real IdP in production.',
  });
});

// ─── Dynamic Route Registration ───────────────────────────────────────────────

/**
 * For each route in the config, mount a middleware chain:
 *
 *   1. attachRouteConfig  — makes route metadata available to downstream middleware
 *   2. rateLimiter        — enforces per-(client, route) sliding-window limit
 *   3. authenticate       — verifies JWT (only when route.auth === true)
 *   4. proxy              — forwards request to upstream service
 */
console.log('\n\x1b[36m  Registering routes:\x1b[0m');

for (const route of routes) {
  const middlewareChain: express.RequestHandler[] = [
    attachRouteConfig(route) as unknown as express.RequestHandler,
    rateLimiter as unknown as express.RequestHandler,
  ];

  if (route.auth) {
    middlewareChain.push(authenticate as unknown as express.RequestHandler);
  }

  middlewareChain.push(createRouteProxy(route) as unknown as express.RequestHandler);

  app.use(route.path, ...middlewareChain);

  const authBadge = route.auth ? '\x1b[32m🔐 auth\x1b[0m' : '\x1b[33m🔓 public\x1b[0m';
  console.log(
    `  \x1b[90m${route.path.padEnd(20)}\x1b[0m → \x1b[35m${route.target}\x1b[0m  ` +
    `${authBadge}  \x1b[90m(limit: ${route.rateLimit}/min)\x1b[0m`,
  );
}

// ─── 404 Handler ──────────────────────────────────────────────────────────────

app.use((_req: Request, res: Response) => {
  res.status(404).json({
    error:   'Not Found',
    message: 'No route matched this request. Check the gateway route table.',
  });
});

// ─── Global Error Handler ─────────────────────────────────────────────────────

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Gateway] Unhandled error:', err.message);
  res.status(500).json({
    error:   'Internal Server Error',
    message: err.message,
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────

// Launch mock microservices first
console.log('\n\x1b[36m  Starting mock microservices:\x1b[0m');
startMockServices();

// Start gateway
app.listen(PORT, () => {
  printBanner(PORT);
});

export default app;
