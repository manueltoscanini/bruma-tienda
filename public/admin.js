import { $, $$, esc, money, date, statuses, icon, icons, api, toast, openDialog, closeDialog, setupDialogs } from './shared.js';
let user, view = 'overview', products = [], orders = [], categories = [], ownerData, accounts = [];
let query = '', filter = 'all', selectedImage = '';
const content = $('#admin-content');
const heading = (title, description, action = '') => `<div class="admin-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
const metric = (label, value, note) => `<article class="metric"><p>${label}</p><strong>${value}</strong><small>${note}</small></article>`;
const orderNumber = id => `BR-${String(id).padStart(4, '0')}`;
function showLogin() { $('#login-screen').hidden = false; $('#dashboard-screen').hidden = true; user = null; }
async function enter(account) {
  user = account; $('#login-screen').hidden = true; $('#dashboard-screen').hidden = false;
  $('#user-name').textContent = account.name; $('#user-role').textContent = account.role === 'owner' ? 'Dueño de la tienda' : 'Administrador';
  $('#panel-role').textContent = account.role === 'owner' ? 'Panel de dueño' : 'Panel de administrador';
  $$('[data-owner]').forEach(el => { el.hidden = account.role !== 'owner'; });
  history.replaceState({}, '', account.role === 'owner' ? '/dueno' : '/admin');
  await loadView();
}
async function loadData() {
  const results = await Promise.all([api('/api/admin/products'), api('/api/admin/orders')]);
  products = results[0].products; categories = results[0].categories; orders = results[1];
  if (user.role === 'owner' && ['overview', 'settings'].includes(view)) ownerData = await api('/api/owner');
  if (view === 'users') accounts = await api('/api/owner/users');
}
async function loadView() {
  $$('.admin-nav button').forEach(button => { button.classList.toggle('active', button.dataset.view === view); if (button.dataset.view === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
  content.innerHTML = '<p class="admin-loading">Cargando tu tienda…</p>';
  try { await loadData(); render(); } catch (error) { if (error.status === 401) { showLogin(); toast('Tu sesión terminó. Volvé a ingresar.'); } else { content.innerHTML = `<div class="empty-state"><h3>No pudimos cargar el panel.</h3><p>${esc(error.message)}</p><button class="button outline" id="reload">Intentar de nuevo</button></div>`; } }
}
function render() { ({ overview: renderOverview, products: renderProducts, orders: renderOrders, settings: renderSettings, users: renderUsers, account: renderAccount }[view] || renderOverview)(); }
function renderOverview() {
  const isOwner = user.role === 'owner', active = products.filter(p => p.active), pending = orders.filter(o => !['completed','cancelled'].includes(o.status));
  content.innerHTML = heading(`Hola, ${esc(user.name.split(' ')[0])}.`, isOwner ? 'Una mirada a lo que pasa en tu tienda.' : 'Todo listo para cuidar tus productos y tus pedidos.', '<button class="button outline small-button" id="refresh">Actualizar</button>') + `<div class="metrics">${isOwner ? metric('Ingresos registrados', money(ownerData.metrics.revenue), 'Pagos verificados, sin cancelados') : metric('Productos publicados', active.length, 'Disponibles en el catálogo')}${metric('Pedidos recibidos', orders.length, 'Desde que abriste la tienda')}${metric('Por preparar o entregar', pending.length, 'Pedidos que necesitan atención')}${isOwner ? metric('Compra promedio', money(ownerData.metrics.average), 'Sobre pedidos con pago registrado') : metric('Stock bajo', active.filter(p => p.stock <= 5).length, 'Productos con hasta 5 unidades')}</div>`;
  if (isOwner) {
    const max = Math.max(1, ...ownerData.days.map(d => d.total));
    const chart = ownerData.days.some(d => d.total) ? `<svg viewBox="0 0 700 165" role="img" aria-label="Ingresos registrados en los últimos siete días">${ownerData.days.map((d,i) => `<rect x="${i * 100 + 24}" y="${155 - Math.max(2, d.total / max * 140)}" width="48" height="${Math.max(2, d.total / max * 140)}" rx="4" fill="#84976c"><title>${esc(d.date)}: ${money(d.total)}</title></rect>`).join('')}<path d="M0 157H700" stroke="#dce1d8"/></svg><div class="chart-labels">${ownerData.days.map(d => `<span>${esc(d.date.slice(5).split('-').reverse().join('/'))}</span>`).join('')}</div>` : '<div class="chart-empty">Todavía no hay pagos registrados esta semana.<br>El gráfico aparece cuando registres el primero.</div>';
    content.innerHTML += `<div class="dashboard-grid"><section class="panel"><div class="panel-heading"><h2>La semana en BRUMA</h2><span class="muted small">Últimos 7 días</span></div>${chart}<p class="small muted">Los pagos por transferencia o retiro los verifica tu equipo.</p></section><section class="panel"><h2>Las piezas más elegidas</h2>${ownerData.top.length ? ownerData.top.map(p => `<div class="top-row"><span>${esc(p.name)}</span><strong>${p.quantity} vendidas</strong></div>`).join('') : '<div class="chart-empty">Las ventas de tus piezas aparecerán acá.</div>'}</section></div>`;
  }
  content.innerHTML += `<section class="panel"><div class="panel-heading"><h2>Pedidos recientes</h2><button class="button outline small-button" data-view="orders">Ver pedidos</button></div>${orders.length ? orderTable(orders.slice(0, 5)) : '<div class="empty-state"><h3>El primer pedido está por venir.</h3><p>Cuando alguien compre en tu tienda, vas a verlo acá.</p><a class="button outline small-button" href="/" target="_blank" rel="noopener">Ver mi tienda</a></div>'}</section><section class="panel"><div class="panel-heading"><h2>Atención al stock</h2><button class="text-button" data-view="products">Gestionar productos</button></div>${active.filter(p => p.stock <= 5).map(p => `<div class="stock-row"><div><img src="${esc(p.image)}" alt=""><span>${esc(p.name)}<small>${esc(p.category)}</small></span></div><span class="badge ${p.stock ? 'pending' : 'cancelled'}">${p.stock ? `${p.stock} disponibles` : 'Agotado'}</span></div>`).join('') || '<p class="small muted">Tus productos tienen más de 5 unidades disponibles.</p>'}</section>`;
}
function renderProducts() {
  const list = products.filter(p => (filter === 'all' || (filter === 'active' ? p.active : filter === 'archived' ? !p.active : p.active && p.stock <= 5)) && `${p.name} ${p.category}`.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es')));
  content.innerHTML = heading('Tus piezas.', 'Agregá, editá o retirá productos de tu tienda.', `<button class="button dark" id="new-product">${icon('plus')} Agregar producto</button>`) + `<div class="admin-filterbar"><input id="admin-search" type="search" placeholder="Buscar un producto…" aria-label="Buscar productos" value="${esc(query)}"><select id="admin-filter" aria-label="Filtrar productos"><option value="all">Todos los productos</option><option value="active">Publicados</option><option value="low">Stock bajo</option><option value="archived">Retirados</option></select><span class="small muted">${list.length} productos</span></div><div class="panel table-panel">${list.length ? `<div class="table-wrap"><table><thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>Stock</th><th>Estado</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>${list.map(p => `<tr><td><div class="table-product"><img src="${esc(p.image)}" alt=""><strong>${esc(p.name)}</strong></div></td><td>${esc(p.category)}</td><td>${money(p.price)}</td><td>${p.stock}</td><td><span class="badge ${!p.active ? 'inactive' : !p.stock ? 'cancelled' : 'paid'}">${!p.active ? 'Retirado' : !p.stock ? 'Agotado' : 'Publicado'}</span></td><td><div class="admin-actions"><button class="icon-button" data-edit="${esc(p.id)}" aria-label="Editar ${esc(p.name)}">${icon('pencil')}</button>${p.active ? `<button class="icon-button" data-archive="${esc(p.id)}" aria-label="Retirar ${esc(p.name)}">${icon('trash')}</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state"><h3>Hacé lugar para una nueva pieza.</h3><p>Agregá un producto o probá otro filtro.</p></div>'}</div><p class="table-footer muted">Retirar un producto lo saca del catálogo. Los pedidos anteriores conservan todos sus detalles.</p>`;
  $('#admin-filter').value = filter;
}
function orderTable(list) { return `<div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Fecha</th><th>Total</th><th>Estado</th><th>Pago</th><th></th></tr></thead><tbody>${list.map(o => `<tr><td><button class="order-number" data-order="${o.id}">${orderNumber(o.id)}</button></td><td>${esc(o.customer.name)}</td><td class="nowrap">${date(o.created_at)}</td><td class="nowrap">${money(o.total)}</td><td><span class="badge ${o.status}">${statuses[o.status]}</span></td><td><span class="badge ${o.payment_status === 'paid' ? 'paid' : 'pending'}">${o.payment_status === 'paid' ? 'Registrado' : 'Pendiente'}</span></td><td><button class="icon-button" data-order="${o.id}" aria-label="Ver pedido ${orderNumber(o.id)}">${icon('eye')}</button></td></tr>`).join('')}</tbody></table></div>`; }
function renderOrders() {
  const list = orders.filter(o => (filter === 'all' || (filter === 'unpaid' ? o.payment_status === 'pending' && o.status !== 'cancelled' : o.status === filter)) && `${orderNumber(o.id)} ${o.customer.name} ${o.customer.email}`.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es')));
  content.innerHTML = heading('Cada pedido cuenta.', 'Prepará las compras, registrá pagos y coordiná las entregas.', '<button class="button outline small-button" id="refresh">Actualizar</button>') + `<div class="admin-filterbar"><input id="admin-search" type="search" placeholder="Buscar pedido, cliente o correo…" aria-label="Buscar pedidos" value="${esc(query)}"><select id="admin-filter" aria-label="Filtrar pedidos"><option value="all">Todos los pedidos</option>${Object.entries(statuses).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}<option value="unpaid">Pago pendiente</option></select><span class="small muted">${list.length} pedidos</span></div><section class="panel table-panel">${list.length ? orderTable(list) : '<div class="empty-state"><h3>Por acá, todo en calma.</h3><p>No hay pedidos para este filtro.</p></div>'}</section>`;
  $('#admin-filter').value = filter;
}
function editProduct(id) {
  const p = products.find(p => p.id === id) || { name: '', category: categories[0], description: '', price: '', stock: 0, image: '/assets/ceramica.jpg', details: '', featured: false };
  selectedImage = p.image;
  $('#editor-title').textContent = id ? (p.active ? 'Editar producto' : 'Volver a publicar') : 'Una nueva pieza';
  $('#editor-content').innerHTML = `<form class="editor-form" id="product-form"><div class="image-editor"><img id="image-preview" src="${esc(p.image)}" alt="Vista previa del producto"><div><label>Foto del producto<input type="file" id="image-file" accept="image/jpeg,image/png,image/webp"></label><p class="small muted">JPG, PNG o WebP. Máximo 2 MB.</p></div></div><label>Nombre del producto<input name="name" value="${esc(p.name)}" required minlength="2" maxlength="100"></label><div class="form-row"><label>Categoría<select name="category">${categories.map(c => `<option ${p.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label><label>Precio en UYU<input name="price" type="number" min="1" max="1000000" step="0.01" value="${p.price ? p.price / 100 : ''}" required placeholder="1890"></label></div><div class="form-row"><label>Unidades disponibles<input name="stock" type="number" min="0" max="100000" step="1" value="${p.stock}" required></label><label>Material y medidas<input name="details" value="${esc(p.details)}" maxlength="300" placeholder="Cerámica · 24 cm"></label></div><label>Descripción<textarea name="description" required minlength="5" maxlength="2000" rows="3">${esc(p.description)}</textarea></label><details class="image-url-option"><summary>Usar una imagen por dirección</summary><label>Dirección HTTPS de la foto<input name="imageUrl" type="url" placeholder="https://…" value="${p.image.startsWith('https:') ? esc(p.image) : ''}"></label></details><label class="checkbox-label"><input name="featured" type="checkbox" ${p.featured ? 'checked' : ''}>Destacar en nuestra selección</label><p class="form-error" id="product-error" role="alert"></p><div class="editor-footer"><button type="button" class="button outline" data-close>Cancelar</button><button class="button dark" id="save-product">${id && !p.active ? 'Publicar producto' : 'Guardar producto'}</button></div></form>`;
  const form = $('#product-form');
  let imageData = null;
  $('#image-file').addEventListener('change', event => {
    const file = event.target.files[0]; if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 2000000) { $('#product-error').textContent = 'Elegí una foto JPG, PNG o WebP de hasta 2 MB.'; event.target.value = ''; return; }
    const reader = new FileReader(); reader.onload = () => { imageData = reader.result; $('#image-preview').src = imageData; form.elements.imageUrl.value = ''; $('#product-error').textContent = ''; }; reader.onerror = () => { $('#product-error').textContent = 'No pudimos leer la foto. Probá con otra.'; }; reader.readAsDataURL(file);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault(); $('#save-product').disabled = true; $('#product-error').textContent = '';
    try {
      const values = Object.fromEntries(new FormData(form));
      if (imageData) selectedImage = (await api('/api/admin/upload', 'POST', { data: imageData })).image;
      if (values.imageUrl) selectedImage = values.imageUrl;
      await api(`/api/admin/products${id ? `/${id}` : ''}`, id ? 'PUT' : 'POST', { name: values.name, category: values.category, description: values.description, details: values.details, price: Math.round(Number(values.price) * 100), stock: Number(values.stock), image: selectedImage, featured: values.featured === 'on' });
      closeDialog($('#edit-dialog')); await loadView(); toast('Producto guardado y publicado en la tienda.');
    } catch (error) { $('#product-error').textContent = error.message; $('#save-product').disabled = false; }
  });
  openDialog($('#edit-dialog'));
}
function showOrder(id) {
  const o = orders.find(o => o.id === id); if (!o) return;
  $('#order-title').textContent = `Pedido ${orderNumber(o.id)}`;
  const terminal = ['cancelled','completed'].includes(o.status);
  $('#order-content').innerHTML = `<div class="order-detail"><p class="small muted">${date(o.created_at)} · ${o.customer.delivery === 'shipping' ? 'Envío a domicilio' : 'Retiro'}</p><h3>Cliente</h3><div class="order-customer"><strong>${esc(o.customer.name)}</strong><p>${esc(o.customer.email)}</p><p>${esc(o.customer.phone)}</p>${o.customer.address ? `<p>${esc(o.customer.address)}<br>${esc(o.customer.city)}, ${esc(o.customer.department)}</p>` : `<p>${esc(o.pickup)}</p>`}${o.customer.note ? `<p><strong>Nota:</strong> ${esc(o.customer.note)}</p>` : ''}</div><h3>Las piezas</h3>${o.items.map(i => `<div class="order-admin-item"><img src="${esc(i.image)}" alt=""><span>${esc(i.name)}<br><small class="muted">${i.quantity} × ${money(i.price)}</small></span><strong>${money(i.price * i.quantity)}</strong></div>`).join('')}<div class="total-line"><span>Envío</span><span>${o.shipping ? money(o.shipping) : 'Sin costo'}</span></div><div class="total-line grand-total"><span>Total</span><strong>${money(o.total)}</strong></div><form id="order-form"><div class="form-row"><label>Estado del pedido<select name="status" ${terminal ? 'disabled' : ''}>${Object.entries(statuses).map(([value,label]) => `<option value="${value}" ${value === o.status ? 'selected' : ''} ${value !== 'cancelled' && ['pending','preparing','ready','completed'].indexOf(value) < ['pending','preparing','ready','completed'].indexOf(o.status) ? 'disabled' : ''}>${label}</option>`).join('')}</select></label><label>Pago ${o.customer.payment === 'transfer' ? 'por transferencia' : 'al retirar'}<select name="payment_status" ${o.payment_status === 'paid' || o.status === 'cancelled' ? 'disabled' : ''}><option value="pending" ${o.payment_status === 'pending' ? 'selected' : ''}>Pendiente</option><option value="paid" ${o.payment_status === 'paid' ? 'selected' : ''}>Pago verificado</option></select></label></div><p class="notice">Registrá el pago solamente después de verificarlo. Cancelar repone el stock; una devolución de dinero se coordina fuera del panel.</p>${o.status === 'cancelled' && o.payment_status === 'paid' ? '<p class="notice warning">Este pedido cancelado tiene un pago registrado. Revisá la devolución con el cliente.</p>' : ''}<p id="order-error" class="form-error" role="alert"></p><div class="editor-footer"><a class="button outline" href="/pedido?ref=${esc(o.token)}" target="_blank" rel="noopener">Ver seguimiento</a><button class="button dark" id="save-order" ${terminal ? 'disabled' : ''}>Guardar cambios</button></div></form></div>`;
  $('#order-form').addEventListener('submit', async event => {
    event.preventDefault(); const form = event.target;
    const value = { status: form.elements.status.value, payment_status: form.elements.payment_status.value };
    if (value.status === 'cancelled' && o.status !== 'cancelled') {
      confirmAction('¿Cancelar este pedido?', 'Las piezas vuelven al stock. Si ya había un pago, tenés que coordinar la devolución con el cliente.', 'Cancelar pedido', () => saveOrder(o.id, value));
    } else await saveOrder(o.id, value);
  });
  openDialog($('#order-dialog'));
}
async function saveOrder(id, value) {
  $('#save-order').disabled = true;
  try { await api(`/api/admin/orders/${id}`, 'PUT', value); closeDialog($('#order-dialog')); await loadView(); toast('Pedido actualizado.'); }
  catch (error) { $('#order-error').textContent = error.message; $('#save-order').disabled = false; }
}
function renderSettings() {
  const s = ownerData.settings;
  content.innerHTML = heading('Tu tienda, a tu manera.', 'Configurá la entrega, los pagos y el contacto.') + `<form id="settings-form" class="settings-form"><section class="panel"><h2>La tienda</h2><label>Nombre de la tienda<input name="name" required minlength="2" maxlength="60" value="${esc(s.name)}"></label><label>Contacto para tus clientes<input name="contact" maxlength="160" value="${esc(s.contact)}" placeholder="Correo o teléfono de atención"></label><p class="small muted">Se muestra al pie de la tienda y en la información de compra.</p></section><section class="panel"><h2>Envíos y retiro</h2><div class="form-row"><label>Costo de envío en UYU<input name="shipping" type="number" min="0" max="100000" step="0.01" required value="${s.shipping / 100}"></label><label>Envío gratis desde, en UYU<input name="freeShipping" type="number" min="0" max="1000000" step="0.01" required value="${s.freeShipping / 100}"></label></div><label>Datos para el retiro<textarea name="pickup" required minlength="4" maxlength="300" rows="2">${esc(s.pickup)}</textarea></label></section><section class="panel"><h2>Transferencia bancaria</h2><label>Banco, titular y cuenta<textarea name="bank" maxlength="1000" rows="4" placeholder="Ingresá los datos de tu cuenta para habilitar transferencias y envíos">${esc(s.bank)}</textarea></label><p class="notice">Al guardar los datos bancarios se habilitan las transferencias y el envío a domicilio. El pago al retirar siempre está disponible. Los datos de pago de pedidos anteriores se conservan.</p></section><p class="form-error" id="settings-error" role="alert"></p><button class="button dark" id="save-settings">Guardar configuración</button></form>`;
  $('#settings-form').addEventListener('submit', async event => {
    event.preventDefault(); $('#save-settings').disabled = true;
    const values = Object.fromEntries(new FormData(event.target));
    try { await api('/api/owner/settings', 'PUT', { ...values, shipping: Math.round(Number(values.shipping) * 100), freeShipping: Math.round(Number(values.freeShipping) * 100) }); toast('Configuración guardada en tu tienda.'); await loadView(); }
    catch(error) { $('#settings-error').textContent = error.message; $('#save-settings').disabled = false; }
  });
}
function renderUsers() {
  content.innerHTML = heading('Un buen equipo.', 'Solo el dueño puede crear y desactivar administradores.', `<button class="button dark" id="new-user">${icon('plus')} Agregar administrador</button>`) + `<section class="panel table-panel"><div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Correo</th><th>Acceso</th><th>Estado</th><th></th></tr></thead><tbody>${accounts.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.role === 'owner' ? 'Dueño' : 'Administrador'}</td><td><span class="badge ${u.active ? 'paid' : 'inactive'}">${u.active ? 'Activo' : 'Desactivado'}</span></td><td>${u.role === 'admin' && u.active ? `<button class="button danger small-button" data-disable-user="${esc(u.id)}">Desactivar</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section><p class="small muted">Los administradores gestionan productos y pedidos. Las ventas, la configuración y los accesos son del dueño.</p>`;
}
function newUser() {
  $('#editor-title').textContent = 'Agregar administrador';
  $('#editor-content').innerHTML = `<form class="editor-form" id="user-form"><label>Nombre<input name="name" required minlength="2" maxlength="80" autocomplete="off"></label><label>Correo electrónico<input name="email" type="email" required maxlength="160" autocomplete="off"></label><label>Contraseña inicial<input name="password" type="password" required minlength="12" maxlength="200" autocomplete="new-password"></label><p class="small muted">Mínimo 12 caracteres. Compartí el acceso de forma privada.</p><p id="user-error" class="form-error" role="alert"></p><div class="editor-footer"><button type="button" class="button outline" data-close>Cancelar</button><button class="button dark" id="save-user">Crear administrador</button></div></form>`;
  $('#user-form').addEventListener('submit', async event => { event.preventDefault(); $('#save-user').disabled = true; try { await api('/api/owner/users', 'POST', Object.fromEntries(new FormData(event.target))); closeDialog($('#edit-dialog')); await loadView(); toast('Administrador creado.'); } catch (error) { $('#user-error').textContent = error.message; $('#save-user').disabled = false; } });
  openDialog($('#edit-dialog'));
}
function renderAccount() {
  content.innerHTML = heading('Tu acceso, cuidado.', 'Cambiá tu contraseña para mantener tu cuenta privada.') + `<section class="panel password-panel"><p class="small muted">${esc(user.name)} · ${esc(user.email)}</p><form id="password-form"><label>Contraseña actual<input type="password" name="current" required autocomplete="current-password" maxlength="200"></label><label>Nueva contraseña<input type="password" name="password" required minlength="12" autocomplete="new-password" maxlength="200"></label><label>Repetí la nueva contraseña<input type="password" name="confirm" required minlength="12" autocomplete="new-password" maxlength="200"></label><p class="small muted">Mínimo 12 caracteres. Las otras sesiones se cierran al cambiarla.</p><p id="password-error" class="form-error" role="alert"></p><button class="button dark" id="save-password">Cambiar contraseña</button></form></section>`;
  $('#password-form').addEventListener('submit', async event => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.target)); if (values.password !== values.confirm) { $('#password-error').textContent = 'Las contraseñas nuevas no coinciden.'; return; } $('#save-password').disabled = true; try { await api('/api/password', 'PUT', { current: values.current, password: values.password }); toast('Contraseña cambiada.'); event.target.reset(); $('#password-error').textContent = ''; } catch (error) { $('#password-error').textContent = error.message; } $('#save-password').disabled = false; });
}
function confirmAction(title, message, label, action) {
  $('#confirm-content').innerHTML = `<h2 id="confirm-title">${esc(title)}</h2><p>${esc(message)}</p><p class="form-error" id="confirm-error" role="alert"></p><div class="editor-footer"><button class="button outline" data-close>Volver</button><button class="button danger" id="confirm-action">${esc(label)}</button></div>`;
  $('#confirm-action').addEventListener('click', async () => { $('#confirm-action').disabled = true; try { await action(); closeDialog($('#confirm-dialog')); } catch (error) { $('#confirm-error').textContent = error.message; $('#confirm-action').disabled = false; } });
  openDialog($('#confirm-dialog'));
}
document.addEventListener('click', async event => {
  const button = event.target.closest('button'); if (!button) return;
  if (button.dataset.view) { view = button.dataset.view; query = ''; filter = 'all'; await loadView(); }
  if (button.id === 'new-product') editProduct();
  if (button.dataset.edit) editProduct(button.dataset.edit);
  if (button.dataset.archive) { const p = products.find(p => p.id === button.dataset.archive); confirmAction(`¿Retirar ${p.name}?`, 'Sale del catálogo. Podés volver a publicarlo desde el filtro de productos retirados.', 'Retirar producto', async () => { await api(`/api/admin/products/${p.id}`, 'DELETE', {}); await loadView(); toast('Producto retirado del catálogo.'); }); }
  if (button.dataset.order) showOrder(Number(button.dataset.order));
  if (button.id === 'new-user') newUser();
  if (button.dataset.disableUser) { const account = accounts.find(u => u.id === button.dataset.disableUser); confirmAction(`¿Desactivar a ${account.name}?`, 'Se cierra su sesión y pierde acceso al panel.', 'Desactivar acceso', async () => { await api(`/api/owner/users/${account.id}`, 'DELETE', {}); await loadView(); toast('Acceso desactivado.'); }); }
  if (['refresh','reload'].includes(button.id)) await loadView();
});
document.addEventListener('input', event => {
  if (event.target.id !== 'admin-search') return;
  const position = event.target.selectionStart; query = event.target.value; render(); $('#admin-search').focus(); $('#admin-search').setSelectionRange(position, position);
});
document.addEventListener('change', event => { if (event.target.id === 'admin-filter') { filter = event.target.value; render(); } });
$('#login-form').addEventListener('submit', async event => {
  event.preventDefault(); $('#login-submit').disabled = true; $('#login-error').textContent = '';
  try { const result = await api('/api/login', 'POST', Object.fromEntries(new FormData(event.target))); event.target.reset(); view = 'overview'; await enter(result.user); }
  catch (error) { $('#login-error').textContent = error.message; } $('#login-submit').disabled = false;
});
$('#logout').addEventListener('click', async () => { try { await api('/api/logout', 'POST', {}); showLogin(); toast('Sesión cerrada.'); } catch (error) { toast(error.message); } });
icons(); setupDialogs(); $('#login-role').textContent = location.pathname.startsWith('/dueno') ? 'Panel de dueño' : 'Panel de administrador';
try { const session = await api('/api/session'); if (session.user) await enter(session.user); else showLogin(); } catch(error) { showLogin(); $('#login-error').textContent = error.message; }
