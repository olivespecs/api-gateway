import { Request } from 'express';

// ─── Route Config ─────────────────────────────────────────────────────────────

/**
 * Defines a single route entry in the gateway's routing table.
 */
export interface RouteConfig {
  /** URL prefix this route matches (e.g. "/api/users") */
  path: string;
  /** Full URL of the upstream microservice */
  target: string;
  /** If true, requests must carry a valid JWT */
  auth: boolean;
  /** Max requests allowed per sliding window (per client key) */
  rateLimit: number;
  /** Sliding window duration in milliseconds (default: 60_000) */
  rateLimitWindowMs?: number;
  /** Human-readable service name for logging */
  serviceName: string;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

/**
 * Shape of the decoded JWT payload attached to the request.
 */
export interface JwtPayload {
  sub: string;
  username: string;
  role: 'admin' | 'user' | 'service';
  iat?: number;
  exp?: number;
}

// ─── Extended Request ─────────────────────────────────────────────────────────

/**
 * Express Request augmented with gateway-specific fields.
 */
export interface GatewayRequest extends Request {
  /** Decoded JWT payload — set by auth middleware */
  user?: JwtPayload;
  /** Unique request ID for tracing */
  requestId?: string;
  /** Matched route config entry */
  routeConfig?: RouteConfig;
}

// ─── Rate Limiter ─────────────────────────────────────────────────────────────

export interface RateLimitRecord {
  /** Number of requests in the current window */
  count: number;
  /** Timestamp (ms) when the current window started */
  windowStart: number;
}

// ─── Logger ───────────────────────────────────────────────────────────────────

export interface LogEntry {
  requestId: string;
  method: string;
  path: string;
  status: number;
  latencyMs: number;
  upstream: string;
  clientIp: string;
  timestamp: string;
}
