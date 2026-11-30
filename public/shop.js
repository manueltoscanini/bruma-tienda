import { $, $$, esc, money, date, statuses, icon, icons, api, toast, openDialog, closeDialog, setupDialogs } from './shared.js';

let catalog = [], categories = [], settings = {}, category = 'Todas', search = '';
let cart = [];
try { const saved = JSON.parse(localStorage.getItem('bruma-cart') || '[]'); if (Array.isArray(saved)) cart = saved.filter(i => typeof i.id === 'string' && Number.isSafeInteger(i.quantity) && i.quantity > 0).slice(0, 50); } catch {}
let checkoutKey = crypto.randomUUID();
const dialogs = { product: $('#product-dialog'), cart: $('#cart-dialog'), checkout: $('#checkout-dialog'), info: $('#info-dialog') };
function saveCart() {
  try { localStorage.setItem('bruma-cart', JSON.stringify(cart)); } catch {}
  $('#cart-count').textContent = cart.reduce((s, i) => s + i.quantity, 0);
  $('#cart-toggle').setAttribute('aria-label', `Abrir carrito, ${$('#cart-count').textContent} productos`);
}
function cartItems() { return cart.map(item => ({ ...catalog.find(p => p.id === item.id), quantity: item.quantity })).filter(p => p.id); }
function subtotal() { return cartItems().reduce((sum, item) => sum + item.price * item.quantity, 0); }
function quantityControl(id, quantity, max, context = 'cart') { return `<div class="quantity-control"><button type="button" data-quantity="${esc(id)}" data-change="-1" data-context="${context}" aria-label="Quitar una unidad">${icon('minus')}</button><span>${quantity}</span><button type="button" data-quantity="${esc(id)}" data-change="1" data-context="${context}" ${quantity >= max ? 'disabled' : ''} aria-label="Agregar una unidad">${icon('plus')}</button></div>`; }
function renderProducts() {
  const query = search.toLocaleLowerCase('es');
  let products = catalog.filter(p => (category === 'Todas' || p.category === category) && `${p.name} ${p.category} ${p.description}`.toLocaleLowerCase('es').includes(query));
  const sort = $('#sort').value;
  if (sort === 'price-asc') products.sort((a,b) => a.price - b.price);
  if (sort === 'price-desc') products.sort((a,b) => b.price - a.price);
  if (sort === 'name') products.sort((a,b) => a.name.localeCompare(b.name, 'es'));
  if (sort === 'featured') products.sort((a,b) => Number(b.featured) - Number(a.featured));
  $('#catalog-status').textContent = `${products.length} ${products.length === 1 ? 'pieza' : 'piezas'}${category !== 'Todas' ? ` en ${category.toLowerCase()}` : ' para hacer lugar'}`;
  $$('.category-tab').forEach(button => { button.classList.toggle('active', button.dataset.category === category); button.setAttribute('aria-pressed', String(button.dataset.category === category)); });
  $('#product-grid').innerHTML = products.length ? products.map(p => `<article class="product-card"><div class="product-image"><button class="product-photo-button" data-product="${esc(p.id)}" aria-label="Ver ${esc(p.name)}"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" width="560" height="640"></button>${!p.stock ? '<span class="product-tag">Agotado</span>' : p.stock <= 5 ? '<span class="product-tag">Últimas piezas</span>' : p.featured ? '<span class="product-tag">Elegido BRUMA</span>' : ''}<button class="quick-add" data-add="${esc(p.id)}" ${!p.stock ? 'disabled' : ''} aria-label="Agregar ${esc(p.name)} a la bolsa">${icon('plus')}</button></div><div class="product-meta"><span>${esc(p.category)}</span><span>${money(p.price)}</span></div><button class="product-name" data-product="${esc(p.id)}">${esc(p.name)}</button><p class="product-detail-line">${esc(p.details.split(' · ')[0])}</p></article>`).join('') : `<div class="empty-state">${icon('search')}<h3>No encontramos esa pieza.</h3><p>Probá con otra búsqueda o mirá toda la colección.</p><button class="button outline" id="reset-filters">Ver todas las piezas</button></div>`;
}
function addToCart(id, amount = 1) {
  const p = catalog.find(p => p.id === id);
  if (!p?.stock) return toast('Esta pieza está agotada.');
  const existing = cart.find(i => i.id === id);
  if ((existing?.quantity || 0) + amount > p.stock) return toast(`Quedan ${p.stock} unidades de ${p.name}.`);
  if (existing) existing.quantity += amount; else cart.push({ id, quantity: amount });
  checkoutKey = crypto.randomUUID(); saveCart();
  toast(`${p.name} se agregó a tu bolsa.`);
  if (dialogs.cart.open) renderCart();
}
let productQuantity = 1, selectedProduct;
function showProduct(id) {
  const p = catalog.find(p => p.id === id); if (!p) return;
  productQuantity = 1; selectedProduct = id;
  $('#product-detail').innerHTML = `<div class="detail-photo"><img src="${esc(p.image)}" alt="${esc(p.name)}"></div><div class="detail-copy"><p class="section-kicker">${esc(p.category)}</p><h2 id="product-title">${esc(p.name)}</h2><p class="detail-price">${money(p.price)} <small>UYU</small></p><p>${esc(p.description)}</p><p class="material-note">${esc(p.details)}</p><p class="stock-note">${p.stock ? `${p.stock} ${p.stock === 1 ? 'pieza disponible' : 'piezas disponibles'}` : 'Por ahora, agotado'}</p><div id="detail-quantity">${quantityControl(p.id, 1, p.stock, 'product')}</div><button class="button dark full" id="detail-add" ${!p.stock ? 'disabled' : ''}>${icon('bag')} Agregar a mi bolsa</button><p class="small muted">Precios en pesos uruguayos. Retiro o envío a domicilio.</p></div>`;
  openDialog(dialogs.product);
}
function renderCart() {
  const items = cartItems(), sum = subtotal();
  $('#cart-content').innerHTML = items.length ? `<div class="cart-note">${sum >= settings.freeShipping ? 'Tu pedido tiene envío gratis.' : `Estás a ${money(settings.freeShipping - sum)} del envío gratis.`}</div><div class="cart-items">${items.map(p => `<article class="cart-item"><img src="${esc(p.image)}" alt="${esc(p.name)}"><div><p class="small muted">${esc(p.category)}</p><h3>${esc(p.name)}</h3><p>${money(p.price)}</p>${quantityControl(p.id, p.quantity, p.stock)}</div><button class="icon-button remove-item" data-remove="${esc(p.id)}" aria-label="Quitar ${esc(p.name)} de la bolsa">${icon('close')}</button></article>`).join('')}</div><div class="cart-summary"><div class="total-line"><span>Subtotal</span><strong>${money(sum)}</strong></div><p class="small muted">El envío se calcula en el próximo paso. Todos los precios en UYU.</p><button class="button dark full" id="start-checkout">Continuar con mi compra ${icon('bag')}</button><button class="text-button full" data-close>Seguir mirando</button></div>` : `<div class="empty-state">${icon('bag')}<h3>Tu bolsa está esperando.</h3><p>Encontrá esa pieza que va con vos.</p><button class="button dark" data-close>Explorar la colección</button></div>`;
}
function checkout() {
  closeDialog(dialogs.cart);
  if (dialogs.product.open) closeDialog(dialogs.product);
  const items = cartItems(); if (!items.length) return;
  $('#checkout-content').innerHTML = `<form id="checkout-form" class="checkout-layout"><div class="checkout-fields"><h3>1. Tus datos</h3><label>Nombre y apellido<input name="name" autocomplete="name" required minlength="2" maxlength="100"></label><div class="form-row"><label>Correo electrónico<input name="email" type="email" autocomplete="email" required maxlength="160"></label><label>Teléfono<input name="phone" type="tel" autocomplete="tel" required minlength="6" maxlength="30"></label></div><h3>2. Cómo lo recibís</h3><div class="choice-grid"><label class="choice"><input type="radio" name="delivery" value="pickup" checked> <span>Lo retiro<small>Sin costo, a coordinar</small></span></label><label class="choice ${settings.bank ? '' : 'unavailable'}"><input type="radio" name="delivery" value="shipping" ${settings.bank ? '' : 'disabled'}><span>Envío a domicilio<small>${settings.bank ? `Desde ${money(settings.shipping)}` : 'Disponible al habilitar transferencias'}</small></span></label></div><div id="address-fields" hidden><label>Dirección y número<input name="address" autocomplete="street-address" maxlength="200"></label><div class="form-row"><label>Departamento<select name="department"><option value="">Elegí departamento</option>${['Artigas','Canelones','Cerro Largo','Colonia','Durazno','Flores','Florida','Lavalleja','Maldonado','Montevideo','Paysandú','Río Negro','Rivera','Rocha','Salto','San José','Soriano','Tacuarembó','Treinta y Tres'].map(d => `<option>${d}</option>`).join('')}</select></label><label>Localidad<input name="city" autocomplete="address-level2" maxlength="100"></label></div></div><h3>3. Forma de pago</h3><label class="choice" id="pickup-payment"><input type="radio" name="payment" value="pickup" checked><span>Pago al retirar<small>Coordinás el pago con la tienda al retirar.</small></span></label>${settings.bank ? '<label class="choice"><input type="radio" name="payment" value="transfer"><span>Transferencia bancaria<small>Los datos aparecen al confirmar el pedido.</small></span></label>' : ''}<label>¿Algo que debamos saber? <span class="muted">(opcional)</span><textarea name="note" rows="2" maxlength="500" placeholder="Indicaciones para tu pedido"></textarea></label><p class="small muted">Usamos tus datos para gestionar este pedido. No se crea una cuenta.</p></div><aside class="checkout-summary"><h3>Elegiste bien.</h3>${items.map(p => `<div class="checkout-item"><img src="${esc(p.image)}" alt=""><span>${esc(p.name)}<small>Cantidad: ${p.quantity}</small></span><strong>${money(p.price * p.quantity)}</strong></div>`).join('')}<div class="total-line"><span>Subtotal</span><span>${money(subtotal())}</span></div><div class="total-line"><span>Envío</span><span id="checkout-shipping">Sin costo</span></div><div class="total-line grand-total"><span>Total</span><strong id="checkout-total">${money(subtotal())}</strong></div><p class="small muted">${esc(settings.pickup)}</p><p id="checkout-error" class="form-error" role="alert"></p><button class="button dark full" type="submit" id="place-order">Confirmar mi pedido</button><p class="secure-note">${icon('lock')} No se realiza ningún cobro automático.</p></aside></form>`;
  const form = $('#checkout-form');
  form.addEventListener('change', () => {
    const delivery = form.elements.delivery.value;
    $('#address-fields').hidden = delivery !== 'shipping';
    $$('input,select', $('#address-fields')).forEach(el => { el.required = delivery === 'shipping'; });
    $('#pickup-payment').hidden = delivery === 'shipping';
    if (delivery === 'shipping') form.elements.payment.value = 'transfer';
    const shipping = delivery === 'shipping' && subtotal() < settings.freeShipping ? settings.shipping : 0;
    $('#checkout-shipping').textContent = shipping ? money(shipping) : 'Sin costo';
    $('#checkout-total').textContent = money(subtotal() + shipping);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#place-order'); button.disabled = true; button.textContent = 'Registrando tu pedido…'; $('#checkout-error').textContent = '';
    try {
      const result = await api('/api/orders', 'POST', { key: checkoutKey, customer: Object.fromEntries(new FormData(form)), items: cart.map(i => ({ id: i.id, quantity: i.quantity })) });
      cart = []; saveCart(); checkoutKey = crypto.randomUUID(); closeDialog(dialogs.checkout);
      showOrder(result, true); await loadCatalog();
    } catch (error) { $('#checkout-error').textContent = error.message; button.disabled = false; button.textContent = 'Confirmar mi pedido'; }
  });
  openDialog(dialogs.checkout);
}
function showOrder(order, isNew = false) {
  const link = `${location.origin}/pedido?ref=${encodeURIComponent(order.token)}`;
  $('#info-content').innerHTML = `<div class="confirmation-icon">${icon(order.status === 'cancelled' ? 'close' : 'check')}</div><p class="section-kicker">Pedido #BR-${String(order.id).padStart(4, '0')}</p><h2 id="info-title">${isNew ? 'Ya es un poco más tuyo.' : 'Así va tu pedido.'}</h2><p>${isNew ? 'Tu pedido quedó registrado. Guardá este enlace para consultar su estado.' : `Registrado el ${date(order.created_at)}.`}</p><div class="order-status"><span class="badge ${order.status}">${statuses[order.status]}</span><span class="badge">${order.payment_status === 'paid' ? 'Pago registrado' : 'Pago pendiente'}</span></div><div class="order-receipt">${order.items.map(i => `<div class="total-line"><span>${esc(i.name)} × ${i.quantity}</span><strong>${money(i.price * i.quantity)}</strong></div>`).join('')}<div class="total-line"><span>Envío</span><span>${order.shipping ? money(order.shipping) : 'Sin costo'}</span></div><div class="total-line grand-total"><span>Total</span><strong>${money(order.total)}</strong></div></div>${order.status !== 'cancelled' ? `<div class="payment-instructions"><h3>${order.bank ? 'Datos para transferir' : 'Pago y retiro'}</h3><p class="preline">${esc(order.bank || order.pickup)}</p>${order.bank ? '<p class="small">Usá el número de pedido como referencia. El equipo registra el pago después de verificarlo.</p>' : '<p class="small">El pago se realiza al retirar. Consultá este enlace para saber cuándo está listo.</p>'}</div>` : '<p>El pedido fue cancelado. Si ya habías pagado, coordiná la devolución con la tienda.</p>'}<label>Enlace privado de seguimiento<input value="${esc(link)}" readonly id="order-link"></label><button class="button dark full" id="copy-link">Copiar enlace de mi pedido</button><button class="text-button full" data-close>Seguir en la tienda</button>`;
  $('#copy-link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); toast('Enlace copiado. Guardalo para seguir tu pedido.'); } catch { $('#order-link').select(); toast('Seleccionamos el enlace para que lo copies.'); } });
  openDialog(dialogs.info);
}
function info(title, content) { $('#info-content').innerHTML = `<h2 id="info-title">${title}</h2>${content}`; openDialog(dialogs.info); }
async function loadCatalog() {
  const data = await api('/api/catalog'); catalog = data.products; categories = data.categories; settings = data.settings;
  let adjusted = false;
  cart = cart.filter(item => { const p = catalog.find(p => p.id === item.id); if (!p || !p.stock) { adjusted = true; return false; } if (item.quantity > p.stock) { item.quantity = p.stock; adjusted = true; } return true; });
  if (adjusted) toast('Actualizamos tu bolsa según las piezas disponibles.');
  $('#shipping-announcement').textContent = `Un detalle para tu casa. Envíos gratis desde ${money(settings.freeShipping)}.`;
  $('#contact-text').textContent = settings.contact;
  $('#category-tabs').innerHTML = ['Todas', ...categories].map(c => `<button class="category-tab" data-category="${esc(c)}">${c === 'Todas' ? 'Todas las piezas' : esc(c)}</button>`).join('');
  renderProducts(); saveCart();
}
icons(); setupDialogs(); saveCart(); $('#year').textContent = new Date().getFullYear();
$('#cart-toggle').addEventListener('click', () => { renderCart(); openDialog(dialogs.cart); });
$('#search-toggle').addEventListener('click', () => { $('#search-area').hidden = false; $('#coleccion').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); $('#search-input').focus({ preventScroll: true }); });
$('#search-input').addEventListener('input', event => { search = event.target.value; renderProducts(); });
$('#clear-search').addEventListener('click', () => { search = ''; $('#search-input').value = ''; renderProducts(); });
$('#sort').addEventListener('change', renderProducts);
document.addEventListener('click', event => {
  const target = event.target.closest('button,a'); if (!target) return;
  if (target.dataset.category || target.dataset.feature || target.id === 'reset-filters') {
    category = target.dataset.category || target.dataset.feature || 'Todas'; search = ''; $('#search-input').value = ''; renderProducts();
  }
  if (target.dataset.add) addToCart(target.dataset.add);
  if (target.dataset.product) showProduct(target.dataset.product);
  if (target.id === 'detail-add') addToCart(selectedProduct, productQuantity);
  if (target.dataset.remove) { cart = cart.filter(i => i.id !== target.dataset.remove); checkoutKey = crypto.randomUUID(); saveCart(); renderCart(); }
  if (target.dataset.quantity) {
    const id = target.dataset.quantity, change = Number(target.dataset.change), p = catalog.find(p => p.id === id);
    if (target.dataset.context === 'product') { productQuantity = Math.max(1, Math.min(p.stock, productQuantity + change)); $('#detail-quantity').innerHTML = quantityControl(id, productQuantity, p.stock, 'product'); }
    else { const item = cart.find(i => i.id === id); item.quantity = Math.min(p.stock, item.quantity + change); cart = cart.filter(i => i.quantity > 0); checkoutKey = crypto.randomUUID(); saveCart(); renderCart(); }
  }
  if (target.id === 'start-checkout') checkout();
});
$('#shipping-info').addEventListener('click', () => info('De BRUMA a tu casa.', `<h3>Envíos</h3><p>Envío a todo Uruguay por ${money(settings.shipping)}. Gratis desde ${money(settings.freeShipping)}. Los envíos se habilitan cuando la tienda configura la transferencia bancaria.</p><h3>Retiro</h3><p>${esc(settings.pickup)}</p><h3>Pago</h3><p>Podés pagar al retirar${settings.bank ? ' o elegir transferencia bancaria' : ''}. No se realizan cobros automáticos. El equipo verifica los pagos y actualiza el pedido.</p><h3>Contacto</h3><p>${esc(settings.contact || 'Consultá el estado con el enlace privado que recibís al comprar.')}</p>`));
$('#track-open').addEventListener('click', () => {
  info('¿Cómo va tu pedido?', '<p>Pegá el enlace privado que guardaste al comprar.</p><form id="track-form"><label>Enlace de seguimiento<input name="reference" type="text" required placeholder="Pegá aquí el enlace de tu pedido"></label><p class="form-error" id="track-error" role="alert"></p><button class="button dark full">Consultar mi pedido</button></form>');
  $('#track-form').addEventListener('submit', async event => { event.preventDefault(); const value = event.target.elements.reference.value.trim(); let token; try { token = new URL(value).searchParams.get('ref'); } catch { token = value; } try { const order = await api(`/api/orders/${encodeURIComponent(token)}`); closeDialog(dialogs.info); showOrder(order); } catch (error) { $('#track-error').textContent = error.message; } });
});
try { await loadCatalog(); const ref = new URLSearchParams(location.search).get('ref'); if (ref) showOrder(await api(`/api/orders/${encodeURIComponent(ref)}`)); }
catch (error) { $('#catalog-status').textContent = error.message; $('#product-grid').innerHTML = '<div class="empty-state"><h3>No pudimos cargar las piezas.</h3><p>Recargá la página para intentarlo de nuevo.</p><a class="button outline" href="/">Recargar tienda</a></div>'; toast(error.message); }
