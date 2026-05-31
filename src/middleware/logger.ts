import { Request, Response, NextFunction } from 'express';
import { GatewayRequest } from '../types';

// ─── ANSI Colour Helpers ──────────────────────────────────────────────────────

const RESET  = '\x1b[0m';
const BOLD   = '\x1b[1m';
const DIM    = '\x1b[2m';

const colours = {
  cyan:    '\x1b[36m',
  green:   '\x1b[32m',
  yellow:  '\x1b[33m',
  red:     '\x1b[31m',
  magenta: '\x1b[35m',
  blue:    '\x1b[34m',
  white:   '\x1b[37m',
  gray:    '\x1b[90m',
};

function colourForStatus(status: number): string {
  if (status < 300) return colours.green;
  if (status < 400) return colours.cyan;
  if (status < 500) return colours.yellow;
  return colours.red;
}

function colourForMethod(method: string): string {
  const map: Record<string, string> = {
    GET:    colours.blue,
    POST:   colours.green,
    PUT:    colours.yellow,
    PATCH:  colours.magenta,
    DELETE: colours.red,
  };
  return map[method] ?? colours.white;
}

function pad(str: string, len: number): string {
  return str.padEnd(len, ' ').substring(0, len);
}

// ─── Banner ───────────────────────────────────────────────────────────────────

export function printBanner(port: number): void {
  console.log(`
${colours.cyan}${BOLD}
 █████╗ ██████╗ ██╗     ██████╗  █████╗ ████████╗███████╗██╗    ██╗ █████╗ ██╗   ██╗
██╔══██╗██╔══██╗██║    ██╔════╝ ██╔══██╗╚══██╔══╝██╔════╝██║    ██║██╔══██╗╚██╗ ██╔╝
███████║██████╔╝██║    ██║  ███╗███████║   ██║   █████╗  ██║ █╗ ██║███████║ ╚████╔╝ 
██╔══██║██╔═══╝ ██║    ██║   ██║██╔══██║   ██║   ██╔══╝  ██║███╗██║██╔══██║  ╚██╔╝  
██║  ██║██║     ██║    ╚██████╔╝██║  ██║   ██║   ███████╗╚███╔███╔╝██║  ██║   ██║   
╚═╝  ╚═╝╚═╝     ╚═╝     ╚═════╝ ╚═╝  ╚═╝   ╚═╝   ╚══════╝ ╚══╝╚══╝ ╚═╝  ╚═╝   ╚═╝   
${RESET}${colours.gray}  Built from scratch · JWT Auth · Sliding-Window Rate Limiter · Reverse Proxy${RESET}
${colours.cyan}  ──────────────────────────────────────────────────────────────────────────${RESET}
  ${BOLD}${colours.green}✔ Gateway running${RESET}  →  http://localhost:${colours.cyan}${BOLD}${port}${RESET}
  ${BOLD}${colours.green}✔ Health endpoint${RESET}  →  http://localhost:${colours.cyan}${BOLD}${port}${RESET}/health
${colours.cyan}  ──────────────────────────────────────────────────────────────────────────${RESET}
`);
}

// ─── Request Logger Middleware ────────────────────────────────────────────────

/**
 * Logs every request through the gateway with:
 *  - Timestamp
 *  - Request ID
 *  - HTTP method (colour-coded)
 *  - Path
 *  - Upstream target
 *  - Response status (colour-coded)
 *  - Latency in ms
 *  - Client IP
 */
export function requestLogger(
  req: GatewayRequest,
  res: Response,
  next: NextFunction,
): void {
  const start = Date.now();
  const requestId = req.requestId ?? 'unknown';

  res.on('finish', () => {
    const latency   = Date.now() - start;
    const status    = res.statusCode;
    const method    = req.method;
    const path      = req.originalUrl;
    const upstream  = req.routeConfig?.serviceName ?? 'gateway';
    const clientIp  = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
                      ?? req.socket.remoteAddress
                      ?? '?';

    const timestamp = new Date().toISOString();
    const statusCol = colourForStatus(status);
    const methodCol = colourForMethod(method);

    // Compact single-line log
    console.log(
      `${DIM}${timestamp}${RESET} ` +
      `${colours.gray}[${requestId.substring(0, 8)}]${RESET} ` +
      `${methodCol}${BOLD}${pad(method, 6)}${RESET} ` +
      `${colours.white}${pad(path, 40)}${RESET} ` +
      `${colours.gray}→ ${colours.magenta}${pad(upstream, 18)}${RESET} ` +
      `${statusCol}${BOLD}${status}${RESET} ` +
      `${DIM}${latency}ms${RESET} ` +
      `${colours.gray}${clientIp}${RESET}`,
    );

    // Warn on slow upstreams
    if (latency > 1000) {
      console.warn(`${colours.yellow}⚠  Slow upstream: ${upstream} took ${latency}ms${RESET}`);
    }
  });

  next();
}
