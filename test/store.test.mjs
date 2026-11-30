import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

// These tests fail if prices are trusted, stock is oversold, or roles are bypassed.
async function fixture(t) {
  const { openStore } = await import('../store.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'bruma-test-'));
  const store = openStore(dir);
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  return { store, dir };
}
const customer = { name: 'Ana Pérez', email: 'ana@example.com', phone: '099123456', delivery: 'pickup', payment: 'pickup' };
const order = (product, qty = 1, key = randomUUID()) => ({ customer, items: [{ id: product.id, quantity: qty, price: 1 }], key });

test('checkout calculates server prices and persists order with stock reduction', async t => {
  const { store } = await fixture(t);
  const product = store.products()[0];
  const result = store.createOrder(order(product, 2));
  assert.equal(result.total, product.price * 2);
  assert.equal(store.products().find(p => p.id === product.id).stock, product.stock - 2);
  assert.equal(store.orderByToken(result.token).status, 'pending');
  assert.equal(store.orders().length, 1);
});
test('rejects fractional, negative, excessive, duplicate and unavailable quantities', async t => {
  const { store } = await fixture(t);
  const product = store.products()[0];
  for (const qty of [0, -1, 1.1, product.stock + 1, '2']) assert.throws(() => store.createOrder(order(product, qty)));
  const duplicate = order(product, Math.ceil(product.stock / 2) + 1);
  duplicate.items.push(...duplicate.items);
  assert.throws(() => store.createOrder(duplicate));
  assert.equal(store.orders().length, 0);
  assert.equal(store.products()[0].stock, product.stock);
});
test('order retry returns the same order without taking more stock', async t => {
  const { store } = await fixture(t);
  const product = store.products()[0];
  const input = order(product);
  const first = store.createOrder(input);
  assert.equal(store.createOrder(input).token, first.token);
  assert.equal(store.orders().length, 1);
  assert.equal(store.products()[0].stock, product.stock - 1);
  assert.throws(() => store.createOrder({ ...input, items: [{ id: product.id, quantity: 2 }] }));
});
test('cancel restores stock once and archived products preserve order history', async t => {
  const { store } = await fixture(t);
  const product = store.products()[0];
  const result = store.createOrder(order(product));
  store.archiveProduct(product.id);
  assert.equal(store.products().some(p => p.id === product.id), false);
  assert.equal(store.orderByToken(result.token).items[0].name, product.name);
  store.updateOrder(result.id, { status: 'cancelled' });
  store.updateOrder(result.id, { status: 'cancelled' });
  assert.equal(store.products(true).find(p => p.id === product.id).stock, product.stock);
  assert.throws(() => store.updateOrder(result.id, { status: 'completed' }));
});
test('customer validation, shipping and configured transfer are enforced', async t => {
  const { store } = await fixture(t);
  const input = order(store.products().find(p => p.price < store.settings().freeShipping));
  assert.throws(() => store.createOrder({ ...input, customer: { ...customer, email: 'no' } }));
  assert.throws(() => store.createOrder({ ...input, customer: { ...customer, delivery: 'shipping' } }));
  assert.throws(() => store.createOrder({ ...input, customer: { ...customer, payment: 'transfer' } }));
  store.saveSettings({ ...store.settings(), bank: 'Cuenta de prueba 123' });
  const shipped = store.createOrder({ ...input, customer: { ...customer, payment: 'transfer', delivery: 'shipping', address: 'Calle 123', city: 'Montevideo', department: 'Montevideo' } });
  assert.equal(shipped.total, shipped.subtotal + shipped.shipping);
  assert.equal(shipped.shipping, store.settings().shipping);
});
test('product CRUD validates money, stock, categories and image URLs', async t => {
  const { store } = await fixture(t);
  const draft = { name: 'Cuenco', category: 'Cerámica', description: 'Gres hecho a mano.', price: 120000, stock: 3, image: '/assets/ceramica.jpg', featured: true };
  const created = store.saveProduct(null, draft);
  assert.ok(store.products().some(p => p.id === created.id));
  store.saveProduct(created.id, { ...draft, stock: 0 });
  assert.equal(store.products().find(p => p.id === created.id).stock, 0);
  for (const patch of [{ price: -1 }, { price: 1.3 }, { stock: -1 }, { image: 'javascript:alert(1)' }, { category: 'inventada' }]) assert.throws(() => store.saveProduct(null, { ...draft, ...patch }));
});
test('data survives reopening the database', async t => {
  const { store, dir } = await fixture(t);
  const result = store.createOrder(order(store.products()[0]));
  const { openStore } = await import('../store.mjs');
  const reopened = openStore(dir);
  assert.equal(reopened.orderByToken(result.token).total, result.total);
  reopened.close();
});
