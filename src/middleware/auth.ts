import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { GatewayRequest, JwtPayload } from '../types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractToken(req: GatewayRequest): string | null {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return null;

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;

  return parts[1];
}

// ─── Middleware ───────────────────────────────────────────────────────────────

/**
 * JWT Authentication Middleware
 * ─────────────────────────────
 * Reads the Bearer token from the `Authorization` header, verifies it
 * with the configured secret (HS256), and attaches the decoded payload
 * to `req.user`.
 *
 * Behaviour:
 *  - Missing token   → 401 Unauthorized
 *  - Expired token   → 401 Unauthorized (with `tokenExpired: true`)
 *  - Invalid token   → 401 Unauthorized
 *  - Valid token     → continues to next middleware
 *
 * This middleware is only mounted on routes where `auth: true`.
 */
export function authenticate(
  req: GatewayRequest,
  res: Response,
  next: NextFunction,
): void {
  const token = extractToken(req);

  if (!token) {
    res.status(401).json({
      error:   'Unauthorized',
      message: 'Missing Bearer token in Authorization header.',
    });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error('[Auth] ❌ JWT_SECRET is not configured!');
    res.status(500).json({ error: 'Server misconfiguration', message: 'Auth is not configured.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, secret) as JwtPayload;
    req.user = decoded;
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        error:        'Unauthorized',
        message:      'Token has expired.',
        tokenExpired: true,
      });
      return;
    }

    if (err instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        error:   'Unauthorized',
        message: 'Invalid token signature.',
      });
      return;
    }

    // Unexpected error
    res.status(500).json({ error: 'Internal Server Error', message: 'Token verification failed.' });
  }
}

// ─── Token Generator (utility — used in /auth/token endpoint) ────────────────

/**
 * Signs and returns a new JWT with the given payload.
 * Called by the built-in `/auth/token` demo endpoint.
 */
export function signToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  const secret     = process.env.JWT_SECRET ?? 'fallback_secret';
  const expiresIn  = (process.env.JWT_EXPIRES_IN ?? '1h') as jwt.SignOptions['expiresIn'];
  return jwt.sign(payload, secret, { algorithm: 'HS256', expiresIn });
}
