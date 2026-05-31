import { Request, Response, NextFunction } from 'express';
import httpProxy from 'http-proxy';
import { RouteConfig, GatewayRequest } from '../types';

// ─── Shared Proxy Server ──────────────────────────────────────────────────────

/**
 * A single http-proxy server instance is shared across all routes.
 * It is stateless — the target is passed per-request via options.
 */
const proxyServer = httpProxy.createProxyServer({
  changeOrigin: true,
  selfHandleResponse: false,
});

// Log proxy-level errors (connection refused, timeout, etc.)
proxyServer.on('error', (err, req, res) => {
  const routeConfig = (req as GatewayRequest).routeConfig;
  console.error(
    `[Proxy] ❌ Error → ${routeConfig?.serviceName ?? 'unknown'} (${routeConfig?.target ?? '?'}): ${err.message}`,
  );
  const response = res as Response;
  if (!response.headersSent) {
    response.status(502).json({
      error:   'Bad Gateway',
      message: `Upstream service "${routeConfig?.serviceName ?? 'unknown'}" is unavailable.`,
    });
  }
});

// Inject gateway response headers before they are sent back to the client
proxyServer.on('proxyRes', (proxyRes, req) => {
  const gatewayReq = req as GatewayRequest;
  proxyRes.headers['x-served-by']      = gatewayReq.routeConfig?.serviceName ?? 'unknown';
  proxyRes.headers['x-gateway-version'] = process.env.GATEWAY_VERSION ?? '1.0.0';
  proxyRes.headers['x-request-id']     = gatewayReq.requestId ?? 'unknown';
});

// ─── Gateway Headers ──────────────────────────────────────────────────────────

/** Headers the gateway strips from incoming requests before forwarding */
const STRIP_REQUEST_HEADERS = [
  'x-gateway-internal',
  'x-raw-token',
  'authorization',   // Don't leak the client JWT to upstream services
];

// ─── Route Proxy Middleware ───────────────────────────────────────────────────

/**
 * Returns an Express middleware that proxies the request to the configured
 * upstream service.
 *
 * Path handling:
 *   Gateway receives: /api/users/123
 *   Express strips mount prefix, req.url becomes: /123  (or "/" for exact match)
 *   We prepend the resource segment: /users/123
 *   Upstream receives: /users/123
 *
 * Header pipeline:
 *   - Strip internal/auth headers
 *   - Inject X-Request-ID, X-Forwarded-For, X-Gateway-Version
 *   - Inject X-User-* from decoded JWT (when auth: true)
 */
export function createRouteProxy(route: RouteConfig) {
  // Resource segment = last URL segment of the route path
  // e.g. /api/users → /users,  /api/orders → /orders
  const resourceSegment = '/' + route.path.split('/').filter(Boolean).pop()!;

  return (req: GatewayRequest, res: Response, _next: NextFunction): void => {
    const clientIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ??
      req.socket.remoteAddress ??
      'unknown';

    // Strip internal headers
    for (const h of STRIP_REQUEST_HEADERS) {
      delete req.headers[h];
    }

    // Inject tracing + client identity headers
    req.headers['x-request-id']      = req.requestId ?? 'unknown';
    req.headers['x-forwarded-for']   = clientIp;
    req.headers['x-gateway-version'] = process.env.GATEWAY_VERSION ?? '1.0.0';

    if (req.user) {
      req.headers['x-user-id']   = req.user.sub;
      req.headers['x-user-role'] = req.user.role;
      req.headers['x-username']  = req.user.username;
    }

    // Reconstruct the upstream path:
    //   req.url is what Express leaves after stripping the mount prefix
    //   e.g. mounted at /api/users:
    //     /api/users     → req.url = "/"    → upstream: /users
    //     /api/users/42  → req.url = "/42"  → upstream: /users/42
    const remainderPath = req.url === '/' ? '' : req.url;
    req.url = resourceSegment + remainderPath;

    proxyServer.web(req, res, { target: route.target });
  };
}

// ─── Route Config Attachment ──────────────────────────────────────────────────

/**
 * Attaches the matched RouteConfig to `req.routeConfig` so subsequent
 * middleware (rate limiter, logger) can access per-route settings.
 */
export function attachRouteConfig(route: RouteConfig) {
  return (req: GatewayRequest, _res: Response, next: NextFunction): void => {
    req.routeConfig = route;
    next();
  };
}
