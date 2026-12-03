import http from 'node:http';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore, categories, fail, text, email } from './store.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const hashPassword = password => {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
};
function validPassword(password, hash) {
  const [salt, value] = hash.split(':');
  return timingSafeEqual(Buffer.from(value, 'hex'), scryptSync(password, salt, 64));
}
export function createApp({ dataDir = join(root, '.data'), secure = false } = {}) {
  const store = openStore(dataDir);
  mkdirSync(join(dataDir, 'media'), { recursive: true });
  const credentials = {};
  if (!store.db.prepare('SELECT 1 FROM users').get()) {
    for (const role of ['owner', 'admin']) {
      const user = { name: role === 'owner' ? 'Dueño de BRUMA' : 'Equipo BRUMA', email: role === 'owner' ? 'dueno@bruma.local' : 'admin@bruma.local', password: randomBytes(15).toString('base64url') };
      store.db.prepare('INSERT INTO users VALUES(?,?,?,?,?,1)').run(randomUUID(), user.name, user.email, hashPassword(user.password), role);
      credentials[role] = user;
    }
    writeFileSync(join(dataDir, 'accesos.txt'), `BRUMA | Accesos privados\n\nDueño: ${credentials.owner.email}\nClave: ${credentials.owner.password}\nPanel: http://localhost:8110/dueno\n\nAdministrador: ${credentials.admin.email}\nClave: ${credentials.admin.password}\nPanel: http://localhost:8110/admin\n\nCambiá las claves desde cada panel. Este archivo no se publica por HTTP.\n`, { mode: 0o600 });
  }
  const sessions = new Map(), attempts = new Map();
  const dummyHash = hashPassword(randomBytes(20).toString('hex'));
  function users() { return store.db.prepare('SELECT id,name,email,role,active FROM users ORDER BY rowid').all(); }
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    const rawPath = (req.url || '/').split('?')[0];
    const isPrivate = rawPath.startsWith('/admin') || rawPath.startsWith('/owner') || rawPath.startsWith('/dueno') || rawPath.startsWith('/api/');
    if (isPrivate) res.setHeader('X-Frame-Options', 'DENY');
    const frameAncestors = isPrivate ? "'none'" : "'self' https://makel.dev https://www.makel.dev";
    res.setHeader('Content-Security-Policy', `default-src 'self'; img-src 'self' https: data:; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors ${frameAncestors}`);
    const json = (data, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
    try {
      const url = new URL(req.url, `http://${req.headers.host}`);
      const path = url.pathname;
      const method = req.method;
      if (path.startsWith('/api/')) {
        if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) fail('Método no permitido.', 405);
        if (method !== 'GET') {
          const origin = req.headers.origin;
          if (origin && origin !== `${secure ? 'https' : 'http'}://${req.headers.host}`) fail('La solicitud debe hacerse desde esta tienda.', 403);
          if (req.headers['sec-fetch-site'] === 'cross-site') fail('Solicitud de otro sitio rechazada.', 403);
          if (!req.headers['content-type']?.startsWith('application/json')) fail('Se necesita contenido JSON.', 415);
        }
        let body = {};
        if (method !== 'GET') {
          let length = 0, chunks = [];
          for await (const chunk of req) {
            length += chunk.length;
            if (length > 3000000) fail('El archivo es demasiado grande. Máximo 2 MB.', 413);
            chunks.push(chunk);
          }
          try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { fail('La solicitud no es válida.'); }
          if (!body || Array.isArray(body) || typeof body !== 'object') fail('La solicitud no es válida.');
        }
        const token = /(?:^|;\s*)bruma_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
        const session = sessions.get(token);
        const user = session && session.expires > Date.now() ? store.db.prepare('SELECT id,name,email,role FROM users WHERE id=? AND active=1').get(session.id) : null;
        function requireUser(owner = false) { if (!user) fail('Ingresá para continuar.', 401); if (owner && user.role !== 'owner') fail('Esta función es del dueño.', 403); }
        if (path === '/api/catalog' && method === 'GET') return json({ products: store.products(), categories, settings: store.settings() });
        if (path === '/api/session' && method === 'GET') return json({ user: user || null });
        if (path === '/api/login' && method === 'POST') {
          const ip = req.socket.remoteAddress;
          const now = Date.now();
          for (const [key, value] of attempts) if (value.until < now) attempts.delete(key);
          for (const [key, value] of sessions) if (value.expires < now) sessions.delete(key);
          const count = attempts.get(ip) || { count: 0, until: now + 900000 };
          if (count.count >= 10) fail('Demasiados intentos. Probá de nuevo en 15 minutos.', 429);
          const mail = email(body.email), password = text(body.password, 'la contraseña', 1, 200);
          const account = store.db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(mail);
          const valid = validPassword(password, account?.hash || dummyHash);
          if (!account || !valid) { count.count++; attempts.set(ip, count); fail('El correo o la contraseña no coinciden.', 401); }
          attempts.delete(ip);
          const sessionToken = randomBytes(32).toString('hex');
          sessions.set(sessionToken, { id: account.id, expires: now + 28800000 });
          res.setHeader('Set-Cookie', `bruma_session=${sessionToken}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure ? '; Secure' : ''}`);
          return json({ user: { id: account.id, name: account.name, email: account.email, role: account.role } });
        }
        if (path === '/api/logout' && method === 'POST') {
          sessions.delete(token);
          res.setHeader('Set-Cookie', `bruma_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`);
          return json({ ok: true });
        }
        if (path === '/api/password' && method === 'PUT') {
          requireUser();
          const current = store.db.prepare('SELECT hash FROM users WHERE id=?').get(user.id);
          if (!validPassword(text(body.current, 'la contraseña actual', 1, 200), current.hash)) fail('La contraseña actual no coincide.', 401);
          const next = text(body.password, 'la nueva contraseña (12 caracteres como mínimo)', 12, 200);
          store.db.prepare('UPDATE users SET hash=? WHERE id=?').run(hashPassword(next), user.id);
          for (const [key, value] of sessions) if (value.id === user.id && key !== token) sessions.delete(key);
          return json({ ok: true });
        }
        if (path === '/api/orders' && method === 'POST') return json(store.createOrder(body), 201);
        const tracking = /^\/api\/orders\/([a-f0-9-]{36})$/.exec(path);
        if (tracking && method === 'GET') return json(store.orderByToken(tracking[1]));
        if (path.startsWith('/api/admin/')) {
          requireUser();
          if (path === '/api/admin/products' && method === 'GET') return json({ products: store.products(true), categories });
          if (path === '/api/admin/products' && method === 'POST') return json(store.saveProduct(null, body), 201);
          const product = /^\/api\/admin\/products\/([a-f0-9-]{36})$/.exec(path);
          if (product && method === 'PUT') return json(store.saveProduct(product[1], body));
          if (product && method === 'DELETE') { store.archiveProduct(product[1]); return json({ ok: true }); }
          if (path === '/api/admin/orders' && method === 'GET') return json(store.orders());
          const order = /^\/api\/admin\/orders\/(\d+)$/.exec(path);
          if (order && method === 'PUT') return json(store.updateOrder(Number(order[1]), body));
          if (path === '/api/admin/upload' && method === 'POST') {
            const match = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(body.data || '');
            if (!match) fail('Subí una imagen JPG, PNG o WebP.');
            const bytes = Buffer.from(match[2], 'base64');
            if (bytes.length > 2000000) fail('La foto debe pesar menos de 2 MB.', 413);
            const valid = match[1] === 'jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : match[1] === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
            if (!valid) fail('El archivo no es una imagen válida.');
            const filename = `${randomUUID()}.${match[1] === 'jpeg' ? 'jpg' : match[1]}`;
            writeFileSync(join(dataDir, 'media', filename), bytes);
            return json({ image: `/media/${filename}` }, 201);
          }
        }
        if (path.startsWith('/api/owner')) {
          requireUser(true);
          if (path === '/api/owner' && method === 'GET') {
            const orders = store.orders();
            const paid = orders.filter(o => o.payment_status === 'paid' && o.status !== 'cancelled');
            const products = store.products();
            const days = Array.from({ length: 7 }, (_, i) => {
              const date = new Date(Date.now() - (6 - i) * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Montevideo' });
              return { date, total: paid.filter(o => new Date(o.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Montevideo' }) === date).reduce((s, o) => s + o.total, 0) };
            });
            return json({ settings: store.settings(), metrics: { revenue: paid.reduce((s, o) => s + o.total, 0), orders: orders.length, pending: orders.filter(o => !['cancelled', 'completed'].includes(o.status)).length, average: paid.length ? Math.round(paid.reduce((s, o) => s + o.total, 0) / paid.length) : 0 }, days, lowStock: products.filter(p => p.stock <= 5), top: products.map(p => ({ name: p.name, quantity: paid.reduce((s, o) => s + o.items.filter(i => i.id === p.id).reduce((n, i) => n + i.quantity, 0), 0) })).filter(p => p.quantity).sort((a, b) => b.quantity - a.quantity).slice(0, 5) });
          }
          if (path === '/api/owner/settings' && method === 'PUT') return json(store.saveSettings(body));
          if (path === '/api/owner/users' && method === 'GET') return json(users());
          if (path === '/api/owner/users' && method === 'POST') {
            const name = text(body.name, 'el nombre', 2, 80), mail = email(body.email), password = text(body.password, 'la contraseña (mínimo 12 caracteres)', 12, 200);
            if (store.db.prepare('SELECT 1 FROM users WHERE email=?').get(mail)) fail('Ese correo ya tiene una cuenta.');
            store.db.prepare('INSERT INTO users VALUES(?,?,?,?,?,1)').run(randomUUID(), name, mail, hashPassword(password), 'admin');
            return json({ ok: true }, 201);
          }
          const member = /^\/api\/owner\/users\/([a-f0-9-]{36})$/.exec(path);
          if (member && method === 'DELETE') {
            if (!store.db.prepare("UPDATE users SET active=0 WHERE id=? AND role='admin'").run(member[1]).changes) fail('No se puede desactivar esa cuenta.');
            for (const [key, value] of sessions) if (value.id === member[1]) sessions.delete(key);
            return json({ ok: true });
          }
        }
        fail('No encontramos esa página.', 404);
      }
      if (!['GET', 'HEAD'].includes(method)) fail('Método no permitido.', 405);
      let file;
      if (['/', '/index.html', '/pedido', '/order'].includes(path)) file = join(root, 'public', 'index.html');
      else if (['/admin', '/dueno', '/owner', '/admin/', '/dueno/', '/owner/'].includes(path)) file = join(root, 'public', 'admin.html');
      else if (/^\/(style\.css|shop\.js|admin\.js|shared\.js|i18n\.js|favicon\.svg)$/.test(path)) file = join(root, 'public', path.slice(1));
      else if (/^\/assets\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|mp4)$/.test(path)) file = join(root, 'public', path.slice(1));
      else if (/^\/media\/[a-f0-9-]+\.(jpg|png|webp)$/.test(path)) file = join(dataDir, path.slice(1));
      if (!file || !existsSync(file)) fail('No encontramos esa página.', 404);
      const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };
      res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream', 'Cache-Control': /\.(jpg|png|webp|mp4)$/.test(file) ? 'public,max-age=3600' : 'no-cache' });
      res.end(method === 'HEAD' ? undefined : readFileSync(file));
    } catch (error) {
      if (!error.status) console.error(error);
      if (!res.headersSent) json({ error: error.status ? error.message : 'No pudimos completar la operación. Intentá de nuevo.' }, error.status || 500);
      else res.end();
    }
  });
  server.requestTimeout = 15000;
  return { server, store, credentials };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createApp({ secure: process.env.SECURE_COOKIE === '1' });
  const port = Number(process.env.PORT || 8110);
  const host = process.env.HOST || '127.0.0.1';
  app.server.listen(port, host, () => console.log(`BRUMA: http://${host}:${port}\nTienda: / | Administrador: /admin | Dueño: /dueno\nAccesos privados: ${join(root, '.data', 'accesos.txt')}`));
  app.server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? `El puerto ${port} ya está en uso.` : error); app.store.close(); process.exitCode = 1; });
}
