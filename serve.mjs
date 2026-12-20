// A small server for working on the game locally:  node serve.mjs  → http://localhost:5173
// It serves the game's files, and matches join codes to hosts (see "Join codes" below).
// Set HOST=0.0.0.0 to let other machines on your network reach it.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomInt } from 'node:crypto';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
};

// ---------------------------------------------------------------- join codes
// The game itself runs in the host's browser tab and players connect to it directly (WebRTC).
// Browsers can't find each other on their own, so this passes the few messages they need to set
// up that connection (offer, answer, network candidates) between a host and whoever has its
// 6-digit code. Once they're connected, nothing more goes through here.
//
//   POST /net/host                        → { code, id: 'host', token }   open a game
//   POST /net/join  { code }              → { id, token }                 ask to join one
//   GET  /net/events?code&id&token        server-sent events: messages for you
//   POST /net/send  { code, id, token, to, data }                         a message for one peer
const rooms = new Map();        // code → { peers: Map(id → peer), next, closer }
const MAX_ROOMS = 500, MAX_BODY = 32 * 1024, MAX_QUEUE = 200;

function newCode() {
  for (;;) { const c = String(randomInt(100000, 1000000)); if (!rooms.has(c)) return c; }
}
function newPeer(id) { return { id, token: randomBytes(16).toString('hex'), stream: null, queue: [] }; }

/** Pass a message to a peer, or keep it until they're listening. */
function deliver(peer, msg) {
  if (peer.stream) peer.stream.write(`data: ${JSON.stringify(msg)}\n\n`);
  else if (peer.queue.length < MAX_QUEUE) peer.queue.push(msg);
}

function closeRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  rooms.delete(code);
  for (const p of room.peers.values()) if (p.id !== 'host' && p.stream) { deliver(p, { type: 'closed' }); p.stream.end(); }
}

/** The peer a request speaks for, if its code, id and token match. */
function who(q) {
  const room = rooms.get(String(q.code));
  const peer = room?.peers.get(String(q.id));
  return peer && peer.token === q.token ? { room, peer, code: String(q.code) } : null;
}

async function body(req) {
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw new Error('too big'); parts.push(c); }
  return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
}
const json = (res, code, obj) => res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(obj));

async function signaling(req, res, url) {
  const path = url.pathname;
  if (req.method === 'POST' && path === '/net/host') {
    if (rooms.size >= MAX_ROOMS) return json(res, 503, { error: 'busy' });
    const code = newCode(), host = newPeer('host');
    rooms.set(code, { peers: new Map([['host', host]]), next: 1, closer: setTimeout(() => closeRoom(code), 30000) });
    return json(res, 200, { code, id: host.id, token: host.token });
  }
  if (req.method === 'POST' && path === '/net/join') {
    const { code } = await body(req);
    const room = rooms.get(String(code));
    if (!room) return json(res, 404, { error: 'no game with that code' });
    if (room.peers.size > 16) return json(res, 403, { error: 'that game is full' });
    const peer = newPeer(`p${room.next++}`);
    room.peers.set(peer.id, peer);
    deliver(room.peers.get('host'), { type: 'join', from: peer.id });
    return json(res, 200, { id: peer.id, token: peer.token });
  }
  if (req.method === 'POST' && path === '/net/send') {
    const m = await body(req);
    const me = who(m);
    if (!me) return json(res, 403, { error: 'not in that game' });
    const to = me.room.peers.get(String(m.to));
    if (!to) return json(res, 404, { error: 'no such player' });
    deliver(to, { type: 'signal', from: me.peer.id, data: m.data });
    return json(res, 200, {});
  }
  if (req.method === 'GET' && path === '/net/events') {
    const me = who(Object.fromEntries(url.searchParams));
    if (!me) return json(res, 403, { error: 'not in that game' });
    const { room, peer, code } = me;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(': hello\n\n');
    peer.stream?.end();
    peer.stream = res;
    for (const m of peer.queue.splice(0)) deliver(peer, m);
    if (peer.id === 'host') { clearTimeout(room.closer); room.closer = null; }
    const beat = setInterval(() => res.write(': beat\n\n'), 20000);
    req.on('close', () => {
      clearInterval(beat);
      if (peer.stream !== res) return;
      peer.stream = null;
      // the host's tab went away: give it a moment (a reload, a dropped connection), then close the game
      if (peer.id === 'host') room.closer = setTimeout(() => closeRoom(code), 15000);
      else room.peers.delete(peer.id);
    });
    return;
  }
  json(res, 404, { error: 'not found' });
}

// ---------------------------------------------------------------- the game's files
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/net/')) { await signaling(req, res, url); return; }
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT) || file.includes(`${sep}reference${sep}`)) { res.writeHead(403).end(); return; }
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
  }
}).listen(PORT, HOST, () => console.log(`serving on http://localhost:${PORT}${HOST === '0.0.0.0' ? ' (and to your network)' : ''}`));
