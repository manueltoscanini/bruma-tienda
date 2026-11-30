import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';

export const categories = ['Cerámica', 'Iluminación', 'Muebles', 'Objetos', 'Textiles'];
export function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
export function text(value, name, min = 1, max = 200) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(`Revisá ${name}.`);
  return value.trim();
}
function integer(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`Revisá ${name}.`);
  return value;
}
export function email(value) {
  const result = text(value, 'el correo', 5, 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) fail('Ingresá un correo válido.');
  return result;
}
const defaults = { name: 'BRUMA', shipping: 24000, freeShipping: 500000, pickup: 'Retiro a coordinar con la tienda', bank: '', contact: '' };
const seeds = [
  ['Sillón Nube', 'Muebles', 1290000, 6, 'Roble claro y un tapizado de textura suave. Un lugar para leer, conversar o simplemente bajar un cambio.', '/assets/sillon.jpg', 'Roble y bouclé · 72 × 78 × 76 cm', 1],
  ['Lámparas Akari, trío', 'Iluminación', 689000, 9, 'Tres formas de papel que convierten la luz en una presencia cálida. Se venden juntas, con cable y portalámparas.', '/assets/lamparas.jpg', 'Papel y madera · LED E27, no incluida', 1],
  ['Jarrón Tierra', 'Cerámica', 189000, 12, 'Una pieza de arcilla con huellas del torno y esmalte miel. Para unas ramas, flores o para dejar tal cual.', '/assets/ceramica.jpg', 'Cerámica esmaltada · 24 cm de alto', 1],
  ['Incensario Ritual', 'Objetos', 149000, 15, 'Cerámica negra con una pequeña cascada para el humo. Un objeto para acompañar el final del día.', '/assets/ritual.jpg', 'Cerámica mate · Para conos backflow', 1],
  ['Decantador Rocío', 'Objetos', 279000, 8, 'Vidrio de líneas amplias para servir con tiempo. Una pieza transparente que deja hablar a la mesa.', '/assets/vidrio.jpg', 'Vidrio · 1,2 litros', 0],
  ['Objeto Origen', 'Cerámica', 239000, 5, 'Una forma ovalada, una superficie mate y un interior dorado. Cerámica decorativa para sumar un detalle distinto.', '/assets/origen.jpg', 'Cerámica decorativa · 20 cm', 0],
  ['Juego de cama Aire', 'Textiles', 459000, 10, 'Algodón blanco, liviano y fresco. Incluye sábana de arriba, sábana ajustable y dos fundas.', '/assets/textiles.jpg', 'Algodón · Queen 160 × 200 cm', 0],
  ['Escultura Equilibrio', 'Objetos', 329000, 4, 'Esferas oscuras y una estructura de latón. Un péndulo de escritorio para mirar las cosas con otra pausa.', '/assets/equilibrio.jpg', 'Latón y piedra · 25 × 18 cm', 0]
];

export function openStore(dir) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'bruma.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT, category TEXT, price INTEGER, stock INTEGER, description TEXT, image TEXT, details TEXT, featured INTEGER, active INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT);
    CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE, request_key TEXT UNIQUE, fingerprint TEXT, customer TEXT, items TEXT, subtotal INTEGER, shipping INTEGER, total INTEGER, status TEXT, payment_status TEXT, created_at TEXT, bank TEXT, pickup TEXT);
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, hash TEXT, role TEXT, active INTEGER DEFAULT 1);`);
  if (!db.prepare('SELECT 1 FROM settings').get()) {
    db.prepare('INSERT INTO settings VALUES(1,?)').run(JSON.stringify(defaults));
    const insert = db.prepare('INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,1)');
    for (const [name, category, price, stock, description, image, details, featured] of seeds) insert.run(randomUUID(), name, category, price, stock, description, image, details, featured);
  }
  function products(all = false) { return db.prepare(`SELECT * FROM products ${all ? '' : 'WHERE active=1'} ORDER BY rowid`).all().map(p => ({ ...p, featured: !!p.featured, active: !!p.active })); }
  function settings() { return JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get().data); }
  function saveSettings(input) {
    const value = { name: text(input.name, 'el nombre', 2, 60), shipping: integer(input.shipping, 'el envío', 0, 10000000), freeShipping: integer(input.freeShipping, 'el envío gratis', 0, 100000000), pickup: text(input.pickup, 'el punto de retiro', 4, 300), bank: text(input.bank ?? '', 'los datos bancarios', 0, 1000), contact: text(input.contact ?? '', 'el contacto', 0, 160) };
    db.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify(value));
    return value;
  }
  function saveProduct(id, input) {
    if (id && !db.prepare('SELECT id FROM products WHERE id=?').get(id)) fail('No encontramos ese producto.', 404);
    const name = text(input.name, 'el nombre', 2, 100);
    if (!categories.includes(input.category)) fail('Elegí una categoría de la lista.');
    const price = integer(input.price, 'el precio', 100, 100000000);
    const stock = integer(input.stock, 'el stock', 0, 100000);
    const description = text(input.description, 'la descripción', 5, 2000);
    const image = text(input.image, 'la imagen', 1, 600);
    if (!/^\/(assets|media)\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(image) && !/^https:\/\/[^\s<>"']+$/.test(image)) fail('La imagen debe ser un archivo de la tienda o una dirección HTTPS.');
    const details = text(input.details ?? '', 'los detalles', 0, 300);
    const productId = id || randomUUID();
    db.prepare(`INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET name=excluded.name, category=excluded.category, price=excluded.price, stock=excluded.stock, description=excluded.description, image=excluded.image, details=excluded.details, featured=excluded.featured, active=1`).run(productId, name, input.category, price, stock, description, image, details, input.featured ? 1 : 0);
    return products(true).find(p => p.id === productId);
  }
  function archiveProduct(id) {
    if (!db.prepare('UPDATE products SET active=0 WHERE id=?').run(id).changes) fail('No encontramos ese producto.', 404);
  }
  function parseOrder(row, privateData = false) {
    if (!row) fail('No encontramos ese pedido. Revisá el enlace.', 404);
    const { request_key, fingerprint, customer, ...rest } = row;
    return { ...rest, items: JSON.parse(row.items), ...(privateData ? { customer: JSON.parse(customer) } : {}) };
  }
  function orderByToken(token) { return parseOrder(db.prepare('SELECT * FROM orders WHERE token=?').get(token)); }
  function orders() { return db.prepare('SELECT * FROM orders ORDER BY id DESC').all().map(r => parseOrder(r, true)); }
  function createOrder(input) {
    const key = text(input.key, 'la referencia de compra', 36, 36);
    if (!/^[0-9a-f-]{36}$/i.test(key)) fail('La referencia de compra no es válida.');
    if (!input.customer || !Array.isArray(input.items) || !input.items.length || input.items.length > 50) fail('Agregá productos al carrito.');
    const c = input.customer;
    const customer = { name: text(c.name, 'el nombre', 2, 100), email: email(c.email), phone: text(c.phone, 'el teléfono', 6, 30), delivery: c.delivery, payment: c.payment };
    if (!['pickup', 'shipping'].includes(c.delivery) || !['pickup', 'transfer'].includes(c.payment)) fail('Revisá la entrega y el pago.');
    if (c.delivery === 'shipping') {
      if (c.payment !== 'transfer') fail('Para enviar tu pedido, elegí transferencia.');
      customer.address = text(c.address, 'la dirección', 5, 200);
      customer.city = text(c.city, 'la localidad', 2, 100);
      customer.department = text(c.department, 'el departamento', 2, 100);
    }
    customer.note = text(c.note ?? '', 'la nota', 0, 500);
    const quantities = new Map();
    for (const item of input.items) {
      const id = text(item?.id, 'el producto', 36, 36);
      integer(item.quantity, 'la cantidad', 1, 1000);
      quantities.set(id, (quantities.get(id) || 0) + item.quantity);
    }
    const fingerprint = createHash('sha256').update(JSON.stringify({ customer, items: [...quantities].sort() })).digest('hex');
    const previous = db.prepare('SELECT * FROM orders WHERE request_key=?').get(key);
    if (previous) {
      if (previous.fingerprint !== fingerprint) fail('Esta referencia ya corresponde a otro pedido.', 409);
      return parseOrder(previous);
    }
    const config = settings();
    if (c.payment === 'transfer' && !config.bank) fail('La transferencia todavía no está habilitada. Elegí retiro.');
    db.exec('BEGIN IMMEDIATE');
    try {
      const items = [...quantities].map(([id, quantity]) => {
        const p = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(id);
        if (!p) fail('Un producto ya no está disponible. Revisá el carrito.', 409);
        if (p.stock < quantity) fail(`Quedan ${p.stock} unidades de ${p.name}. Revisá tu carrito.`, 409);
        return { id, name: p.name, image: p.image, price: p.price, quantity };
      });
      const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const shipping = c.delivery === 'shipping' && subtotal < config.freeShipping ? config.shipping : 0;
      for (const item of items) db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(item.quantity, item.id);
      const token = randomUUID();
      db.prepare(`INSERT INTO orders(token,request_key,fingerprint,customer,items,subtotal,shipping,total,status,payment_status,created_at,bank,pickup) VALUES(?,?,?,?,?,?,?,?,'pending','pending',?,?,?)`).run(token, key, fingerprint, JSON.stringify(customer), JSON.stringify(items), subtotal, shipping, subtotal + shipping, new Date().toISOString(), c.payment === 'transfer' ? config.bank : '', config.pickup);
      db.exec('COMMIT');
      return orderByToken(token);
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function updateOrder(id, input) {
    const row = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    if (!row) fail('No encontramos ese pedido.', 404);
    const status = input.status ?? row.status;
    const payment = input.payment_status ?? row.payment_status;
    const stages = ['pending', 'preparing', 'ready', 'completed'];
    if (![...stages, 'cancelled'].includes(status) || !['pending', 'paid'].includes(payment)) fail('Elegí un estado válido.');
    if (['cancelled', 'completed'].includes(row.status) && status !== row.status) fail('Este pedido ya está cerrado.');
    if (status !== 'cancelled' && stages.indexOf(status) < stages.indexOf(row.status)) fail('El pedido no puede volver a un estado anterior.');
    if (row.payment_status === 'paid' && payment !== 'paid') fail('Un pago registrado no puede borrarse.');
    if (status === 'completed' && payment !== 'paid') fail('Registrá el pago antes de completar el pedido.');
    db.exec('BEGIN IMMEDIATE');
    try {
      if (status === 'cancelled' && row.status !== 'cancelled') for (const item of JSON.parse(row.items)) db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(item.quantity, item.id);
      db.prepare('UPDATE orders SET status=?,payment_status=? WHERE id=?').run(status, payment, id);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return parseOrder(db.prepare('SELECT * FROM orders WHERE id=?').get(id), true);
  }
  return { db, products, settings, saveSettings, saveProduct, archiveProduct, createOrder, orders, orderByToken, updateOrder, close: () => db.close() };
}
