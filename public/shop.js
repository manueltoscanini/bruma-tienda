import { $, $$, esc, money, date, icon, icons, api, toast, openDialog, closeDialog, setupDialogs } from './shared.js';
import { getLang, initLangToggle, onLangChange, applyStaticTranslations, t, trCategory, trProduct, trPickup, trStatus } from './i18n.js';

let catalog = [], categories = [], settings = {}, category = 'Todas', search = '';
let cart = [];
try { const saved = JSON.parse(localStorage.getItem('bruma-cart') || '[]'); if (Array.isArray(saved)) cart = saved.filter(i => typeof i.id === 'string' && Number.isSafeInteger(i.quantity) && i.quantity > 0).slice(0, 50); } catch {}
let checkoutKey = crypto.randomUUID();
let activeOrder = null, activeOrderIsNew = false;
const dialogs = { product: $('#product-dialog'), cart: $('#cart-dialog'), checkout: $('#checkout-dialog'), info: $('#info-dialog') };

function applyMeta() {
  document.title = t('shopTitle');
  const desc = $('meta[name="description"]');
  if (desc) desc.setAttribute('content', t('shopDescription'));
}

function saveCart() {
  try { localStorage.setItem('bruma-cart', JSON.stringify(cart)); } catch {}
  const count = cart.reduce((s, i) => s + i.quantity, 0);
  $('#cart-count').textContent = count;
  $('#cart-toggle').setAttribute('aria-label', t('cartAriaCount', count));
}

function cartItems() { return cart.map(item => { const found = catalog.find(p => p.id === item.id); return found ? { ...trProduct(found), quantity: item.quantity } : null; }).filter(Boolean); }
function subtotal() { return cartItems().reduce((sum, item) => sum + item.price * item.quantity, 0); }

function quantityControl(id, quantity, max, context = 'cart') {
  return `<div class="quantity-control"><button type="button" data-quantity="${esc(id)}" data-change="-1" data-context="${context}" aria-label="${esc(t('qtyMinusAria'))}">${icon('minus')}</button><span>${quantity}</span><button type="button" data-quantity="${esc(id)}" data-change="1" data-context="${context}" ${quantity >= max ? 'disabled' : ''} aria-label="${esc(t('qtyPlusAria'))}">${icon('plus')}</button></div>`;
}

function renderTabs() {
  $('#category-tabs').innerHTML = ['Todas', ...categories].map(c => `<button class="category-tab" data-category="${esc(c)}">${esc(trCategory(c))}</button>`).join('');
}

function renderProducts() {
  const locale = getLang() === 'es' ? 'es' : 'en';
  const query = search.toLocaleLowerCase(locale);
  let products = catalog.map(p => trProduct(p)).filter(p => (category === 'Todas' || p.category === category) && `${p.name} ${p.category} ${p.categoryLabel} ${p.description}`.toLocaleLowerCase(locale).includes(query));
  const sort = $('#sort').value;
  if (sort === 'price-asc') products.sort((a,b) => a.price - b.price);
  if (sort === 'price-desc') products.sort((a,b) => b.price - a.price);
  if (sort === 'name') products.sort((a,b) => a.name.localeCompare(b.name, locale));
  if (sort === 'featured') products.sort((a,b) => Number(b.featured) - Number(a.featured));
  $('#catalog-status').textContent = t('catalogStatus', products.length, category);
  $$('.category-tab').forEach(button => { button.classList.toggle('active', button.dataset.category === category); button.setAttribute('aria-pressed', String(button.dataset.category === category)); });
  $('#product-grid').innerHTML = products.length ? products.map(p => `<article class="product-card"><div class="product-image"><button class="product-photo-button" data-product="${esc(p.id)}" aria-label="${esc(t('viewItemAria', p.name))}"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" width="560" height="640"></button>${!p.stock ? `<span class="product-tag">${esc(t('tagSoldOut'))}</span>` : p.stock <= 5 ? `<span class="product-tag">${esc(t('tagLowStock'))}</span>` : p.featured ? `<span class="product-tag">${esc(t('tagFeatured'))}</span>` : ''}<button class="quick-add" data-add="${esc(p.id)}" ${!p.stock ? 'disabled' : ''} aria-label="${esc(t('addToBagAria', p.name))}">${icon('plus')}</button></div><div class="product-meta"><span>${esc(p.categoryLabel)}</span><span>${money(p.price)}</span></div><button class="product-name" data-product="${esc(p.id)}">${esc(p.name)}</button><p class="product-detail-line">${esc(p.details.split(' · ')[0])}</p></article>`).join('') : `<div class="empty-state">${icon('search')}<h3>${esc(t('emptySearchTitle'))}</h3><p>${esc(t('emptySearchBody'))}</p><button class="button outline" id="reset-filters">${esc(t('resetFilters'))}</button></div>`;
}

function addToCart(id, amount = 1) {
  const raw = catalog.find(p => p.id === id);
  const p = trProduct(raw);
  if (!p?.stock) return toast(t('soldOutToast'));
  const existing = cart.find(i => i.id === id);
  if ((existing?.quantity || 0) + amount > p.stock) return toast(t('stockLimitToast', p.stock, p.name));
  if (existing) existing.quantity += amount; else cart.push({ id, quantity: amount });
  checkoutKey = crypto.randomUUID(); saveCart();
  toast(t('addedToast', p.name));
  if (dialogs.cart.open) renderCart();
}

let productQuantity = 1, selectedProduct;
function showProduct(id, open = true) {
  const raw = catalog.find(p => p.id === id); if (!raw) return;
  const p = trProduct(raw);
  if (open) productQuantity = 1;
  selectedProduct = id;
  $('#product-detail').innerHTML = `<div class="detail-photo"><img src="${esc(p.image)}" alt="${esc(p.name)}"></div><div class="detail-copy"><p class="section-kicker">${esc(p.categoryLabel)}</p><h2 id="product-title">${esc(p.name)}</h2><p class="detail-price">${money(p.price)} <small>USD</small></p><p>${esc(p.description)}</p><p class="material-note">${esc(p.details)}</p><p class="stock-note">${p.stock ? esc(t('availablePieces', p.stock)) : esc(t('soldOutForNow'))}</p><div id="detail-quantity">${quantityControl(p.id, productQuantity, p.stock, 'product')}</div><button class="button dark full" id="detail-add" ${!p.stock ? 'disabled' : ''}>${icon('bag')} ${esc(t('addToMyBag'))}</button><p class="small muted">${esc(t('detailShippingNote'))}</p></div>`;
  if (open) openDialog(dialogs.product);
}

function renderCart() {
  const items = cartItems(), sum = subtotal();
  $('#cart-content').innerHTML = items.length ? `<div class="cart-note">${sum >= settings.freeShipping ? esc(t('freeShippingUnlocked')) : esc(t('freeShippingAway', money(settings.freeShipping - sum)))}</div><div class="cart-items">${items.map(p => `<article class="cart-item"><img src="${esc(p.image)}" alt="${esc(p.name)}"><div><p class="small muted">${esc(p.categoryLabel)}</p><h3>${esc(p.name)}</h3><p>${money(p.price)}</p>${quantityControl(p.id, p.quantity, p.stock)}</div><button class="icon-button remove-item" data-remove="${esc(p.id)}" aria-label="${esc(t('removeFromBagAria', p.name))}">${icon('close')}</button></article>`).join('')}</div><div class="cart-summary"><div class="total-line"><span>${esc(t('subtotal'))}</span><strong>${money(sum)}</strong></div><p class="small muted">${esc(t('shippingCalcNote'))}</p><button class="button dark full" id="start-checkout">${esc(t('continueCheckout'))} ${icon('bag')}</button><button class="text-button full" data-close>${esc(t('keepBrowsing'))}</button></div>` : `<div class="empty-state">${icon('bag')}<h3>${esc(t('emptyCartTitle'))}</h3><p>${esc(t('emptyCartBody'))}</p><button class="button dark" data-close>${esc(t('exploreCollection'))}</button></div>`;
}

function checkout() {
  closeDialog(dialogs.cart);
  if (dialogs.product.open) closeDialog(dialogs.product);
  const items = cartItems(); if (!items.length) return;
  $('#checkout-content').innerHTML = `<form id="checkout-form" class="checkout-layout"><div class="checkout-fields"><h3>${esc(t('step1Details'))}</h3><label>${esc(t('fullName'))}<input name="name" autocomplete="name" required minlength="2" maxlength="100"></label><div class="form-row"><label>${esc(t('emailLabel'))}<input name="email" type="email" autocomplete="email" required maxlength="160"></label><label>${esc(t('phoneLabel'))}<input name="phone" type="tel" autocomplete="tel" required minlength="6" maxlength="30"></label></div><h3>${esc(t('step2Delivery'))}</h3><div class="choice-grid"><label class="choice"><input type="radio" name="delivery" value="pickup" checked> <span>${esc(t('pickupOption'))}<small>${esc(t('pickupSub'))}</small></span></label><label class="choice ${settings.bank ? '' : 'unavailable'}"><input type="radio" name="delivery" value="shipping" ${settings.bank ? '' : 'disabled'}><span>${esc(t('shippingOption'))}<small>${settings.bank ? esc(t('shippingFrom', money(settings.shipping))) : esc(t('shippingUnavailable'))}</small></span></label></div><div id="address-fields" hidden><label>${esc(t('streetAddress'))}<input name="address" autocomplete="street-address" maxlength="200"></label><div class="form-row"><label>${esc(t('department'))}<select name="department"><option value="">${esc(t('chooseDepartment'))}</option>${['Artigas','Canelones','Cerro Largo','Colonia','Durazno','Flores','Florida','Lavalleja','Maldonado','Montevideo','Paysandú','Río Negro','Rivera','Rocha','Salto','San José','Soriano','Tacuarembó','Treinta y Tres'].map(d => `<option>${d}</option>`).join('')}</select></label><label>${esc(t('city'))}<input name="city" autocomplete="address-level2" maxlength="100"></label></div></div><h3>${esc(t('step3Payment'))}</h3><label class="choice" id="pickup-payment"><input type="radio" name="payment" value="pickup" checked><span>${esc(t('payOnPickup'))}<small>${esc(t('payOnPickupSub'))}</small></span></label>${settings.bank ? `<label class="choice"><input type="radio" name="payment" value="transfer"><span>${esc(t('bankTransfer'))}<small>${esc(t('bankTransferSub'))}</small></span></label>` : ''}<label>${esc(t('noteLabel'))} <span class="muted">${esc(t('optional'))}</span><textarea name="note" rows="2" maxlength="500" placeholder="${esc(t('notePlaceholder'))}"></textarea></label><p class="small muted">${esc(t('privacyNote'))}</p></div><aside class="checkout-summary"><h3>${esc(t('summaryTitle'))}</h3>${items.map(p => `<div class="checkout-item"><img src="${esc(p.image)}" alt=""><span>${esc(p.name)}<small>${esc(t('quantityLabel', p.quantity))}</small></span><strong>${money(p.price * p.quantity)}</strong></div>`).join('')}<div class="total-line"><span>${esc(t('subtotal'))}</span><span>${money(subtotal())}</span></div><div class="total-line"><span>${esc(t('shipping'))}</span><span id="checkout-shipping">${esc(t('free'))}</span></div><div class="total-line grand-total"><span>${esc(t('total'))}</span><strong id="checkout-total">${money(subtotal())}</strong></div><p class="small muted">${esc(trPickup(settings.pickup))}</p><p id="checkout-error" class="form-error" role="alert"></p><button class="button dark full" type="submit" id="place-order">${esc(t('confirmOrder'))}</button><p class="secure-note">${icon('lock')} ${esc(t('noAutoCharge'))}</p></aside></form>`;
  const form = $('#checkout-form');
  form.addEventListener('change', () => {
    const delivery = form.elements.delivery.value;
    $('#address-fields').hidden = delivery !== 'shipping';
    $$('input,select', $('#address-fields')).forEach(el => { el.required = delivery === 'shipping'; });
    $('#pickup-payment').hidden = delivery === 'shipping';
    if (delivery === 'shipping') form.elements.payment.value = 'transfer';
    const shipping = delivery === 'shipping' && subtotal() < settings.freeShipping ? settings.shipping : 0;
    $('#checkout-shipping').textContent = shipping ? money(shipping) : t('free');
    $('#checkout-total').textContent = money(subtotal() + shipping);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#place-order'); button.disabled = true; button.textContent = t('placingOrder'); $('#checkout-error').textContent = '';
    try {
      const result = await api('/api/orders', 'POST', { key: checkoutKey, customer: Object.fromEntries(new FormData(form)), items: cart.map(i => ({ id: i.id, quantity: i.quantity })) });
      cart = []; saveCart(); checkoutKey = crypto.randomUUID(); closeDialog(dialogs.checkout);
      showOrder(result, true); await loadCatalog();
    } catch (error) { $('#checkout-error').textContent = error.message; button.disabled = false; button.textContent = t('confirmOrder'); }
  });
  openDialog(dialogs.checkout);
}

function showOrder(order, isNew = false, open = true) {
  activeOrder = order; activeOrderIsNew = isNew;
  const route = getLang() === 'es' ? '/pedido' : '/order';
  const link = `${location.origin}${route}?ref=${encodeURIComponent(order.token)}`;
  $('#info-content').innerHTML = `<div class="confirmation-icon">${icon(order.status === 'cancelled' ? 'close' : 'check')}</div><p class="section-kicker">${esc(t('orderKicker', String(order.id).padStart(4, '0')))}</p><h2 id="info-title">${esc(isNew ? t('orderNewTitle') : t('orderTrackTitle'))}</h2><p>${esc(isNew ? t('orderNewBody') : t('orderRecordedOn', date(order.created_at)))}</p><div class="order-status"><span class="badge ${order.status}">${esc(trStatus(order.status))}</span><span class="badge">${esc(order.payment_status === 'paid' ? t('paymentRecorded') : t('paymentPending'))}</span></div><div class="order-receipt">${order.items.map(i => `<div class="total-line"><span>${esc(trProduct({ name: i.name }).name)} × ${i.quantity}</span><strong>${money(i.price * i.quantity)}</strong></div>`).join('')}<div class="total-line"><span>${esc(t('shipping'))}</span><span>${order.shipping ? money(order.shipping) : esc(t('free'))}</span></div><div class="total-line grand-total"><span>${esc(t('total'))}</span><strong>${money(order.total)}</strong></div></div>${order.status !== 'cancelled' ? `<div class="payment-instructions"><h3>${esc(order.bank ? t('transferDetailsTitle') : t('pickupPaymentTitle'))}</h3><p class="preline">${esc(order.bank || trPickup(order.pickup))}</p><p class="small">${esc(order.bank ? t('transferHint') : t('pickupHint'))}</p></div>` : `<p>${esc(t('cancelledOrderNote'))}</p>`}<label>${esc(t('privateTrackingLink'))}<input value="${esc(link)}" readonly id="order-link"></label><button class="button dark full" id="copy-link">${esc(t('copyOrderLink'))}</button><button class="text-button full" data-close>${esc(t('backToStore'))}</button>`;
  $('#copy-link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); toast(t('linkCopied')); } catch { $('#order-link').select(); toast(t('linkSelected')); } });
  if (open) openDialog(dialogs.info);
}

function info(title, content) { activeOrder = null; $('#info-content').innerHTML = `<h2 id="info-title">${esc(title)}</h2>${content}`; openDialog(dialogs.info); }

function renderAnnouncement() {
  if (settings.freeShipping !== undefined) {
    $('#shipping-announcement').textContent = t('shippingAnnouncement', money(settings.freeShipping));
  }
}

async function loadCatalog() {
  const data = await api('/api/catalog'); catalog = data.products; categories = data.categories; settings = data.settings;
  let adjusted = false;
  cart = cart.filter(item => { const p = catalog.find(p => p.id === item.id); if (!p || !p.stock) { adjusted = true; return false; } if (item.quantity > p.stock) { item.quantity = p.stock; adjusted = true; } return true; });
  if (adjusted) toast(t('bagAdjusted'));
  renderAnnouncement();
  $('#contact-text').textContent = settings.contact;
  renderTabs();
  renderProducts(); saveCart();
}

function refreshLanguage() {
  applyStaticTranslations();
  applyMeta();
  renderAnnouncement();
  renderTabs();
  renderProducts();
  saveCart();
  if (dialogs.product.open && selectedProduct) showProduct(selectedProduct, false);
  if (dialogs.cart.open) renderCart();
  if (dialogs.info.open && activeOrder) showOrder(activeOrder, activeOrderIsNew, false);
}

initLangToggle();
applyStaticTranslations();
applyMeta();
icons(); setupDialogs(); saveCart(); $('#year').textContent = new Date().getFullYear();
onLangChange(refreshLanguage);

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
$('#shipping-info').addEventListener('click', () => info(t('infoShippingTitle'), `<h3>${esc(t('infoShippingH3'))}</h3><p>${esc(t('infoShippingP', money(settings.shipping), money(settings.freeShipping)))}</p><h3>${esc(t('infoPickupH3'))}</h3><p>${esc(trPickup(settings.pickup))}</p><h3>${esc(t('infoPaymentH3'))}</h3><p>${esc(t('infoPaymentP', Boolean(settings.bank)))}</p><h3>${esc(t('infoContactH3'))}</h3><p>${esc(settings.contact || t('infoContactFallback'))}</p>`));
$('#track-open').addEventListener('click', () => {
  info(t('trackTitle'), `<p>${esc(t('trackPrompt'))}</p><form id="track-form"><label>${esc(t('trackInputLabel'))}<input name="reference" type="text" required placeholder="${esc(t('trackInputPlaceholder'))}"></label><p class="form-error" id="track-error" role="alert"></p><button class="button dark full">${esc(t('trackButton'))}</button></form>`);
  $('#track-form').addEventListener('submit', async event => { event.preventDefault(); const value = event.target.elements.reference.value.trim(); let token; try { token = new URL(value).searchParams.get('ref'); } catch { token = value; } try { const order = await api(`/api/orders/${encodeURIComponent(token)}`); closeDialog(dialogs.info); showOrder(order); } catch (error) { $('#track-error').textContent = error.message; } });
});
try { await loadCatalog(); const ref = new URLSearchParams(location.search).get('ref'); if (ref) showOrder(await api(`/api/orders/${encodeURIComponent(ref)}`)); }
catch (error) { $('#catalog-status').textContent = error.message; $('#product-grid').innerHTML = `<div class="empty-state"><h3>${esc(t('loadErrorTitle'))}</h3><p>${esc(t('loadErrorBody'))}</p><a class="button outline" href="/">${esc(t('reloadStore'))}</a></div>`; toast(error.message); }
