import compression from 'compression';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { decode, encode } from '@msgpack/msgpack';
import { WebSocketServer, WebSocket } from 'ws';
import { dispatchRpc, getUserFromToken } from './server/handlers.ts';
import { db, UPLOADS_DIR } from './server/db.ts';
import type { RpcEvent, RpcRequest } from './shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.raw({ type: 'application/msgpack', limit: '2mb' }));

// Track authenticated userId per WebSocket so DMs & notifications stay private
const clientUsers = new Map<WebSocket, string | null>();

function broadcast(event: RpcEvent): void {
  if (clientUsers.size === 0) return;
  const { targetUserIds, ...publicEvent } = event;
  const packed = encode(publicEvent);
  const targets = targetUserIds ? new Set(targetUserIds) : null;

  for (const [ws, uid] of clientUsers.entries()) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (targets && (!uid || !targets.has(uid))) continue;
    ws.send(packed);
  }
}

function detectImageExtension(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  // WebP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

app.get('/api/health', (_req, res) => {
  const journalMode = String(db.pragma('journal_mode', { simple: true }));
  res.json({ ok: true, engine: 'sqlite', journalMode, wsClients: clientUsers.size });
});

// Safe authenticated binary photo upload (JPEG / PNG / WebP only, magic-byte verified)
app.post(
  '/api/upload',
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' }),
  (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const user = getUserFromToken(token);
    if (!user) {
      res.status(401).json({ error: 'Please sign in to upload photos.' });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'No image data received.' });
      return;
    }
    const ext = detectImageExtension(req.body);
    if (!ext) {
      res.status(400).json({ error: 'Only JPEG, PNG, and WebP photos are supported.' });
      return;
    }
    const filename = `${crypto.randomUUID()}.${ext}`;
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.writeFileSync(resolved, req.body);
    res.json({ url: `/api/uploads/${filename}` });
  }
);

app.get('/api/uploads/:filename', (req, res) => {
  const rawName = path.basename(String(req.params.filename || ''));
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(rawName)) {
    res.status(404).end();
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, rawName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

// Binary MessagePack HTTP fallback matching the exact WebSocket RPC contract
app.post('/api/rpc', (req, res) => {
  const contentType = req.headers['content-type'] || '';
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  let rpcReq: RpcRequest;
  try {
    if (contentType.includes('application/msgpack') && Buffer.isBuffer(req.body)) {
      rpcReq = decode(req.body) as RpcRequest;
    } else {
      rpcReq = req.body as RpcRequest;
    }
  } catch {
    res.status(400).json({ id: 0, ok: false, error: 'Malformed RPC payload.' });
    return;
  }

  const response = dispatchRpc(
    {
      id: Number(rpcReq?.id) || 0,
      method: String(rpcReq?.method ?? ''),
      params: rpcReq?.params ?? {},
      token: bearerToken ?? rpcReq?.token ?? null,
    },
    broadcast
  );

  if (req.headers.accept?.includes('application/msgpack')) {
    res.setHeader('Content-Type', 'application/msgpack');
    res.send(Buffer.from(encode(response)));
    return;
  }
  res.json(response);
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  clientUsers.set(ws, null);
  ws.on('message', (raw, isBinary) => {
    try {
      let rpcReq: RpcRequest;
      if (isBinary) {
        const buf = raw instanceof Buffer ? raw : Buffer.from(raw as ArrayBuffer);
        rpcReq = decode(buf) as RpcRequest;
      } else {
        rpcReq = JSON.parse(raw.toString()) as RpcRequest;
      }

      if (rpcReq.method === 'auth.bind') {
        const user = getUserFromToken(rpcReq.token);
        clientUsers.set(ws, user?.id ?? null);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(encode({ id: rpcReq.id, ok: true, data: { bound: Boolean(user) } }));
        }
        return;
      }

      // Bind authenticated user lazily whenever a valid token arrives
      if (rpcReq.token) {
        const user = getUserFromToken(rpcReq.token);
        if (user) clientUsers.set(ws, user.id);
      }

      const response = dispatchRpc(rpcReq, broadcast);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encode(response));
      }

      // Keep socket identity synced after login/demo/register/logout
      if (
        response.ok &&
        (rpcReq.method === 'auth.demo' || rpcReq.method === 'auth.login' || rpcReq.method === 'auth.register')
      ) {
        const data = response.data as { user?: { id?: string } } | undefined;
        if (data?.user?.id) clientUsers.set(ws, data.user.id);
      } else if (rpcReq.method === 'auth.logout') {
        clientUsers.set(ws, null);
      }
    } catch {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encode({ id: 0, ok: false, error: 'Invalid binary RPC frame.' }));
      }
    }
  });
  ws.on('close', () => clientUsers.delete(ws));
  ws.on('error', () => clientUsers.delete(ws));
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          maxAge: '1y',
          immutable: true,
          index: false,
        })
      );
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenInstagram server running on http://localhost:${PORT} (SQLite WAL + WS Binary RPC)`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
