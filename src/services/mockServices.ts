/**
 * Mock Microservices
 * ──────────────────────────────────────────────────────────────────────────────
 * Three lightweight Express apps that act as downstream services for the
 * gateway demo. Run these alongside the gateway so you can see real proxied
 * responses.
 *
 * Ports:
 *   3001 — Users Service
 *   3002 — Products Service
 *   3003 — Orders Service
 *
 * Each service reads injected gateway headers so you can see the full
 * request-forwarding chain in action.
 */

import express, { Request, Response } from 'express';

// ─── Shared Helper ────────────────────────────────────────────────────────────

function gatewayHeaders(req: Request) {
  return {
    'x-request-id':      req.headers['x-request-id']      ?? null,
    'x-user-id':         req.headers['x-user-id']         ?? null,
    'x-user-role':       req.headers['x-user-role']        ?? null,
    'x-username':        req.headers['x-username']         ?? null,
    'x-forwarded-for':   req.headers['x-forwarded-for']   ?? null,
    'x-gateway-version': req.headers['x-gateway-version'] ?? null,
  };
}

// ─── Users Service (:3001) ────────────────────────────────────────────────────

const usersApp = express();
usersApp.use(express.json());

const usersDb = [
  { id: '1', username: 'alice',   email: 'alice@example.com',   role: 'admin' },
  { id: '2', username: 'bob',     email: 'bob@example.com',     role: 'user'  },
  { id: '3', username: 'charlie', email: 'charlie@example.com', role: 'user'  },
];

usersApp.get('/users', (req: Request, res: Response) => {
  res.json({
    service: 'Users Service',
    port:    3001,
    gatewayHeaders: gatewayHeaders(req),
    data: usersDb,
  });
});

usersApp.get('/users/:id', (req: Request, res: Response) => {
  const user = usersDb.find(u => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found', id: req.params.id });
    return;
  }
  res.json({
    service: 'Users Service',
    port:    3001,
    gatewayHeaders: gatewayHeaders(req),
    data: user,
  });
});

usersApp.post('/users', (req: Request, res: Response) => {
  const newUser = {
    id:       String(usersDb.length + 1),
    username: req.body.username ?? 'new-user',
    email:    req.body.email    ?? 'new@example.com',
    role:     'user' as const,
  };
  usersDb.push(newUser);
  res.status(201).json({
    service: 'Users Service',
    port:    3001,
    gatewayHeaders: gatewayHeaders(req),
    data: newUser,
  });
});

// ─── Products Service (:3002) ─────────────────────────────────────────────────

const productsApp = express();
productsApp.use(express.json());

const productsDb = [
  { id: '1', name: 'Mechanical Keyboard', price: 149.99, stock: 42 },
  { id: '2', name: 'Ergonomic Mouse',      price:  79.99, stock: 18 },
  { id: '3', name: '4K Monitor',           price: 399.99, stock:  7 },
  { id: '4', name: 'USB-C Hub',            price:  34.99, stock: 99 },
];

productsApp.get('/products', (req: Request, res: Response) => {
  res.json({
    service: 'Products Service',
    port:    3002,
    gatewayHeaders: gatewayHeaders(req),
    data: productsDb,
  });
});

productsApp.get('/products/:id', (req: Request, res: Response) => {
  const product = productsDb.find(p => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: 'Product not found', id: req.params.id });
    return;
  }
  res.json({
    service: 'Products Service',
    port:    3002,
    gatewayHeaders: gatewayHeaders(req),
    data: product,
  });
});

productsApp.post('/products', (req: Request, res: Response) => {
  const newProduct = {
    id:    String(productsDb.length + 1),
    name:  req.body.name  ?? 'New Product',
    price: req.body.price ?? 0,
    stock: req.body.stock ?? 0,
  };
  productsDb.push(newProduct);
  res.status(201).json({
    service: 'Products Service',
    port:    3002,
    gatewayHeaders: gatewayHeaders(req),
    data: newProduct,
  });
});

// ─── Orders Service (:3003) ───────────────────────────────────────────────────

const ordersApp = express();
ordersApp.use(express.json());

const ordersDb = [
  { id: 'ORD-001', userId: '1', productId: '3', quantity: 1, status: 'delivered', total: 399.99 },
  { id: 'ORD-002', userId: '2', productId: '1', quantity: 2, status: 'shipped',   total: 299.98 },
  { id: 'ORD-003', userId: '1', productId: '2', quantity: 1, status: 'pending',   total:  79.99 },
];

ordersApp.get('/orders', (req: Request, res: Response) => {
  // Filter by user if X-User-ID header is present (set by gateway auth)
  const userId  = req.headers['x-user-id'] as string | undefined;
  const role    = req.headers['x-user-role'] as string | undefined;
  const results = (role === 'admin' || !userId)
    ? ordersDb
    : ordersDb.filter(o => o.userId === userId);

  res.json({
    service: 'Orders Service',
    port:    3003,
    gatewayHeaders: gatewayHeaders(req),
    data: results,
  });
});

ordersApp.post('/orders', (req: Request, res: Response) => {
  const newOrder = {
    id:        `ORD-${String(ordersDb.length + 1).padStart(3, '0')}`,
    userId:    req.headers['x-user-id'] as string ?? req.body.userId,
    productId: req.body.productId,
    quantity:  req.body.quantity ?? 1,
    status:    'pending',
    total:     req.body.total ?? 0,
  };
  ordersDb.push(newOrder);
  res.status(201).json({
    service: 'Orders Service',
    port:    3003,
    gatewayHeaders: gatewayHeaders(req),
    data: newOrder,
  });
});

// ─── Bootstrap ────────────────────────────────────────────────────────────────

export function startMockServices(): void {
  usersApp.listen(3001, () =>
    console.log('  \x1b[32m✔\x1b[0m Users Service    → http://localhost:\x1b[36m3001\x1b[0m'),
  );
  productsApp.listen(3002, () =>
    console.log('  \x1b[32m✔\x1b[0m Products Service → http://localhost:\x1b[36m3002\x1b[0m'),
  );
  ordersApp.listen(3003, () =>
    console.log('  \x1b[32m✔\x1b[0m Orders Service   → http://localhost:\x1b[36m3003\x1b[0m'),
  );
}
