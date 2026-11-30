import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('API protects private data, separates owner/admin, and rejects cross-origin writes', async t => {
  const { createApp } = await import('../server.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'bruma-http-'));
  const app = createApp({ dataDir: dir });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  t.after(async () => { await new Promise(r => app.server.close(r)); app.store.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  async function req(path, { method = 'GET', body, cookie, origin } = {}) {
    return fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  }
  assert.equal((await req('/api/admin/products')).status, 401);
  assert.equal((await req('/.data/bruma.sqlite')).status, 404);
  assert.equal((await req('/server.mjs')).status, 404);
  const login = await req('/api/login', { method: 'POST', body: { email: app.credentials.admin.email, password: app.credentials.admin.password } });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'), /HttpOnly/);
  assert.equal((await req('/api/admin/products', { cookie })).status, 200);
  assert.equal((await req('/api/owner', { cookie })).status, 403);
  assert.equal((await req('/api/owner/users', { method: 'POST', cookie, body: { email: 'other@example.com', name: 'Otro', password: 'UnaClaveSegura123' } })).status, 403);
  assert.equal((await req('/api/admin/products', { method: 'POST', cookie, origin: 'https://evil.example', body: {} })).status, 403);
  const ownerLogin = await req('/api/login', { method: 'POST', body: app.credentials.owner });
  const ownerCookie = ownerLogin.headers.get('set-cookie').split(';')[0];
  const dashboard = await req('/api/owner', { cookie: ownerCookie });
  assert.equal(dashboard.status, 200);
  assert.equal((await dashboard.json()).metrics.revenue, 0);
  const user = await req('/api/owner/users', { method: 'POST', cookie: ownerCookie, body: { name: 'Equipo', email: 'equipo@example.com', password: 'UnaClaveSegura123' } });
  assert.equal(user.status, 201);
  const users = await (await req('/api/owner/users', { cookie: ownerCookie })).json();
  assert.ok(users.every(u => !('hash' in u) && !('password' in u)));
  await req('/api/logout', { method: 'POST', cookie, body: {} });
  assert.equal((await req('/api/admin/products', { cookie })).status, 401);
});
