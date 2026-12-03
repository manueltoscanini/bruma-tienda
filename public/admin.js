import { $, $$, esc, money, date, icon, icons, api, toast, openDialog, closeDialog, setupDialogs } from './shared.js';
import { getLang, initLangToggle, onLangChange, applyStaticTranslations, t, trCategory, trProduct, trPickup, trStatus, getStatuses } from './i18n.js';

let user, view = 'overview', products = [], orders = [], categories = [], ownerData, accounts = [];
let query = '', filter = 'all', selectedImage = '';
const content = $('#admin-content');
const heading = (title, description, action = '') => `<div class="admin-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
const metric = (label, value, note) => `<article class="metric"><p>${label}</p><strong>${value}</strong><small>${note}</small></article>`;
const orderNumber = id => `BR-${String(id).padStart(4, '0')}`;
const isOwnerPath = () => location.pathname.startsWith('/owner') || location.pathname.startsWith('/dueno');

function updateRoleLabels() {
  document.title = t('adminTitle');
  $('#login-role').textContent = isOwnerPath() ? t('panelOwner') : t('panelAdmin');
  if (user) {
    $('#user-role').textContent = user.role === 'owner' ? t('roleOwner') : t('roleAdmin');
    $('#panel-role').textContent = user.role === 'owner' ? t('panelOwner') : t('panelAdmin');
  }
}

function showLogin() { $('#login-screen').hidden = false; $('#dashboard-screen').hidden = true; user = null; updateRoleLabels(); }

async function enter(account) {
  user = account; $('#login-screen').hidden = true; $('#dashboard-screen').hidden = false;
  $('#user-name').textContent = account.name;
  updateRoleLabels();
  $$('[data-owner]').forEach(el => { el.hidden = account.role !== 'owner'; });
  history.replaceState({}, '', account.role === 'owner' ? (getLang() === 'es' ? '/dueno' : '/owner') : '/admin');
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
  content.innerHTML = `<p class="admin-loading">${esc(t('loadingStore'))}</p>`;
  try { await loadData(); render(); } catch (error) { if (error.status === 401) { showLogin(); toast(t('sessionExpired')); } else { content.innerHTML = `<div class="empty-state"><h3>${esc(t('panelLoadError'))}</h3><p>${esc(error.message)}</p><button class="button outline" id="reload">${esc(t('tryAgain'))}</button></div>`; } }
}

function render() { ({ overview: renderOverview, products: renderProducts, orders: renderOrders, settings: renderSettings, users: renderUsers, account: renderAccount }[view] || renderOverview)(); }

function renderOverview() {
  const isOwner = user.role === 'owner', active = products.filter(p => p.active), pending = orders.filter(o => !['completed','cancelled'].includes(o.status));
  content.innerHTML = heading(esc(t('helloUser', user.name.split(' ')[0])), esc(isOwner ? t('overviewOwnerSub') : t('overviewAdminSub')), `<button class="button outline small-button" id="refresh">${esc(t('refresh'))}</button>`) + `<div class="metrics">${isOwner ? metric(esc(t('metricRevenue')), money(ownerData.metrics.revenue), esc(t('metricRevenueNote'))) : metric(esc(t('metricPublished')), active.length, esc(t('metricPublishedNote')))}${metric(esc(t('metricOrders')), orders.length, esc(t('metricOrdersNote')))}${metric(esc(t('metricPending')), pending.length, esc(t('metricPendingNote')))}${isOwner ? metric(esc(t('metricAverage')), money(ownerData.metrics.average), esc(t('metricAverageNote'))) : metric(esc(t('metricLowStock')), active.filter(p => p.stock <= 5).length, esc(t('metricLowStockNote')))}</div>`;
  if (isOwner) {
    const max = Math.max(1, ...ownerData.days.map(d => d.total));
    const chart = ownerData.days.some(d => d.total) ? `<svg viewBox="0 0 700 165" role="img" aria-label="${esc(t('chartAria'))}">${ownerData.days.map((d,i) => `<rect x="${i * 100 + 24}" y="${155 - Math.max(2, d.total / max * 140)}" width="48" height="${Math.max(2, d.total / max * 140)}" rx="4" fill="#84976c"><title>${esc(d.date)}: ${money(d.total)}</title></rect>`).join('')}<path d="M0 157H700" stroke="#dce1d8"/></svg><div class="chart-labels">${ownerData.days.map(d => `<span>${esc(d.date.slice(5).split('-').reverse().join('/'))}</span>`).join('')}</div>` : `<div class="chart-empty">${t('chartEmptyHtml')}</div>`;
    content.innerHTML += `<div class="dashboard-grid"><section class="panel"><div class="panel-heading"><h2>${esc(t('weekHeading'))}</h2><span class="muted small">${esc(t('last7Days'))}</span></div>${chart}<p class="small muted">${esc(t('paymentsVerifiedNote'))}</p></section><section class="panel"><h2>${esc(t('topProductsHeading'))}</h2>${ownerData.top.length ? ownerData.top.map(p => `<div class="top-row"><span>${esc(trProduct({ name: p.name }).name)}</span><strong>${esc(t('soldCount', p.quantity))}</strong></div>`).join('') : `<div class="chart-empty">${esc(t('topEmpty'))}</div>`}</section></div>`;
  }
  content.innerHTML += `<section class="panel"><div class="panel-heading"><h2>${esc(t('recentOrdersHeading'))}</h2><button class="button outline small-button" data-view="orders">${esc(t('viewOrders'))}</button></div>${orders.length ? orderTable(orders.slice(0, 5)) : `<div class="empty-state"><h3>${esc(t('firstOrderTitle'))}</h3><p>${esc(t('firstOrderBody'))}</p><a class="button outline small-button" href="/" target="_blank" rel="noopener">${esc(t('viewMyStore'))}</a></div>`}</section><section class="panel"><div class="panel-heading"><h2>${esc(t('stockWatchHeading'))}</h2><button class="text-button" data-view="products">${esc(t('manageProducts'))}</button></div>${active.filter(p => p.stock <= 5).map(p => { const tp = trProduct(p); return `<div class="stock-row"><div><img src="${esc(p.image)}" alt=""><span>${esc(tp.name)}<small>${esc(tp.categoryLabel)}</small></span></div><span class="badge ${p.stock ? 'pending' : 'cancelled'}">${p.stock ? esc(t('unitsAvailable', p.stock)) : esc(t('tagSoldOut'))}</span></div>`; }).join('') || `<p class="small muted">${esc(t('allWellStocked'))}</p>`}</section>`;
}

function renderProducts() {
  const locale = getLang() === 'es' ? 'es' : 'en';
  const list = products.map(p => trProduct(p)).filter(p => (filter === 'all' || (filter === 'active' ? p.active : filter === 'archived' ? !p.active : p.active && p.stock <= 5)) && `${p.name} ${p.category} ${p.categoryLabel}`.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale)));
  content.innerHTML = heading(esc(t('productsHeading')), esc(t('productsSub')), `<button class="button dark" id="new-product">${icon('plus')} ${esc(t('addProduct'))}</button>`) + `<div class="admin-filterbar"><input id="admin-search" type="search" placeholder="${esc(t('searchProductsPlaceholder'))}" aria-label="${esc(t('searchAria'))}" value="${esc(query)}"><select id="admin-filter" aria-label="${esc(t('filterProductsAria'))}"><option value="all">${esc(t('filterAllProducts'))}</option><option value="active">${esc(t('filterActive'))}</option><option value="low">${esc(t('filterLow'))}</option><option value="archived">${esc(t('filterArchived'))}</option></select><span class="small muted">${esc(t('productsCount', list.length))}</span></div><div class="panel table-panel">${list.length ? `<div class="table-wrap"><table><thead><tr><th>${esc(t('colProduct'))}</th><th>${esc(t('colCategory'))}</th><th>${esc(t('colPrice'))}</th><th>${esc(t('colStock'))}</th><th>${esc(t('colStatus'))}</th><th><span class="sr-only">${esc(t('colActions'))}</span></th></tr></thead><tbody>${list.map(p => `<tr><td><div class="table-product"><img src="${esc(p.image)}" alt=""><strong>${esc(p.name)}</strong></div></td><td>${esc(p.categoryLabel)}</td><td>${money(p.price)}</td><td>${p.stock}</td><td><span class="badge ${!p.active ? 'inactive' : !p.stock ? 'cancelled' : 'paid'}">${esc(!p.active ? t('badgeArchived') : !p.stock ? t('tagSoldOut') : t('badgePublished'))}</span></td><td><div class="admin-actions"><button class="icon-button" data-edit="${esc(p.id)}" aria-label="${esc(t('editAria', p.name))}">${icon('pencil')}</button>${p.active ? `<button class="icon-button" data-archive="${esc(p.id)}" aria-label="${esc(t('archiveAria', p.name))}">${icon('trash')}</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty-state"><h3>${esc(t('emptyProductsTitle'))}</h3><p>${esc(t('emptyProductsBody'))}</p></div>`}</div><p class="table-footer muted">${esc(t('archiveFooterNote'))}</p>`;
  $('#admin-filter').value = filter;
}

function orderTable(list) {
  return `<div class="table-wrap"><table><thead><tr><th>${esc(t('colOrder'))}</th><th>${esc(t('colCustomer'))}</th><th>${esc(t('colDate'))}</th><th>${esc(t('colTotal'))}</th><th>${esc(t('colStatus'))}</th><th>${esc(t('colPayment'))}</th><th></th></tr></thead><tbody>${list.map(o => `<tr><td><button class="order-number" data-order="${o.id}">${orderNumber(o.id)}</button></td><td>${esc(o.customer.name)}</td><td class="nowrap">${date(o.created_at)}</td><td class="nowrap">${money(o.total)}</td><td><span class="badge ${o.status}">${esc(trStatus(o.status))}</span></td><td><span class="badge ${o.payment_status === 'paid' ? 'paid' : 'pending'}">${esc(o.payment_status === 'paid' ? t('badgeRecorded') : t('badgePending'))}</span></td><td><button class="icon-button" data-order="${o.id}" aria-label="${esc(t('viewOrderAria', orderNumber(o.id)))}">${icon('eye')}</button></td></tr>`).join('')}</tbody></table></div>`;
}

function renderOrders() {
  const locale = getLang() === 'es' ? 'es' : 'en';
  const statuses = getStatuses();
  const list = orders.filter(o => (filter === 'all' || (filter === 'unpaid' ? o.payment_status === 'pending' && o.status !== 'cancelled' : o.status === filter)) && `${orderNumber(o.id)} ${o.customer.name} ${o.customer.email}`.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale)));
  content.innerHTML = heading(esc(t('ordersHeading')), esc(t('ordersSub')), `<button class="button outline small-button" id="refresh">${esc(t('refresh'))}</button>`) + `<div class="admin-filterbar"><input id="admin-search" type="search" placeholder="${esc(t('searchOrdersPlaceholder'))}" aria-label="${esc(t('searchOrdersAria'))}" value="${esc(query)}"><select id="admin-filter" aria-label="${esc(t('filterOrdersAria'))}"><option value="all">${esc(t('filterAllOrders'))}</option>${Object.entries(statuses).map(([key, label]) => `<option value="${key}">${esc(label)}</option>`).join('')}<option value="unpaid">${esc(t('filterUnpaid'))}</option></select><span class="small muted">${esc(t('ordersCount', list.length))}</span></div><section class="panel table-panel">${list.length ? orderTable(list) : `<div class="empty-state"><h3>${esc(t('emptyOrdersTitle'))}</h3><p>${esc(t('emptyOrdersBody'))}</p></div>`}</section>`;
  $('#admin-filter').value = filter;
}

function editProduct(id) {
  const p = products.find(p => p.id === id) || { name: '', category: categories[0], description: '', price: '', stock: 0, image: '/assets/ceramica.jpg', details: '', featured: false };
  selectedImage = p.image;
  $('#editor-title').textContent = id ? (p.active ? t('editProductTitle') : t('republishProductTitle')) : t('newProductTitle');
  $('#editor-content').innerHTML = `<form class="editor-form" id="product-form"><div class="image-editor"><img id="image-preview" src="${esc(p.image)}" alt="${esc(t('photoPreviewAlt'))}"><div><label>${esc(t('productPhoto'))}<input type="file" id="image-file" accept="image/jpeg,image/png,image/webp"></label><p class="small muted">${esc(t('photoHint'))}</p></div></div><label>${esc(t('productName'))}<input name="name" value="${esc(p.name)}" required minlength="2" maxlength="100"></label><div class="form-row"><label>${esc(t('colCategory'))}<select name="category">${categories.map(c => `<option value="${esc(c)}" ${p.category === c ? 'selected' : ''}>${esc(trCategory(c))}</option>`).join('')}</select></label><label>${esc(t('priceUYU'))}<input name="price" type="number" min="1" max="1000000" step="0.01" value="${p.price ? p.price / 100 : ''}" required placeholder="1890"></label></div><div class="form-row"><label>${esc(t('unitsInStock'))}<input name="stock" type="number" min="0" max="100000" step="1" value="${p.stock}" required></label><label>${esc(t('materialDetails'))}<input name="details" value="${esc(p.details)}" maxlength="300" placeholder="${esc(t('materialPlaceholder'))}"></label></div><label>${esc(t('description'))}<textarea name="description" required minlength="5" maxlength="2000" rows="3">${esc(p.description)}</textarea></label><details class="image-url-option"><summary>${esc(t('useImageUrl'))}</summary><label>${esc(t('httpsUrlLabel'))}<input name="imageUrl" type="url" placeholder="https://…" value="${p.image.startsWith('https:') ? esc(p.image) : ''}"></label></details><label class="checkbox-label"><input name="featured" type="checkbox" ${p.featured ? 'checked' : ''}>${esc(t('featuredLabel'))}</label><p class="form-error" id="product-error" role="alert"></p><div class="editor-footer"><button type="button" class="button outline" data-close>${esc(t('cancel'))}</button><button class="button dark" id="save-product">${esc(id && !p.active ? t('publishProduct') : t('saveProduct'))}</button></div></form>`;
  const form = $('#product-form');
  let imageData = null;
  $('#image-file').addEventListener('change', event => {
    const file = event.target.files[0]; if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 2000000) { $('#product-error').textContent = t('invalidImageFile'); event.target.value = ''; return; }
    const reader = new FileReader(); reader.onload = () => { imageData = reader.result; $('#image-preview').src = imageData; form.elements.imageUrl.value = ''; $('#product-error').textContent = ''; }; reader.onerror = () => { $('#product-error').textContent = t('unreadableImageFile'); }; reader.readAsDataURL(file);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault(); $('#save-product').disabled = true; $('#product-error').textContent = '';
    try {
      const values = Object.fromEntries(new FormData(form));
      if (imageData) selectedImage = (await api('/api/admin/upload', 'POST', { data: imageData })).image;
      if (values.imageUrl) selectedImage = values.imageUrl;
      await api(`/api/admin/products${id ? `/${id}` : ''}`, id ? 'PUT' : 'POST', { name: values.name, category: values.category, description: values.description, details: values.details, price: Math.round(Number(values.price) * 100), stock: Number(values.stock), image: selectedImage, featured: values.featured === 'on' });
      closeDialog($('#edit-dialog')); await loadView(); toast(t('productSaved'));
    } catch (error) { $('#product-error').textContent = error.message; $('#save-product').disabled = false; }
  });
  openDialog($('#edit-dialog'));
}

function showOrder(id) {
  const o = orders.find(o => o.id === id); if (!o) return;
  const statuses = getStatuses();
  const trackRoute = getLang() === 'es' ? '/pedido' : '/order';
  $('#order-title').textContent = t('orderDialogTitle', orderNumber(o.id));
  const terminal = ['cancelled','completed'].includes(o.status);
  $('#order-content').innerHTML = `<div class="order-detail"><p class="small muted">${date(o.created_at)} · ${esc(o.customer.delivery === 'shipping' ? t('deliveryShipping') : t('deliveryPickup'))}</p><h3>${esc(t('customerHeading'))}</h3><div class="order-customer"><strong>${esc(o.customer.name)}</strong><p>${esc(o.customer.email)}</p><p>${esc(o.customer.phone)}</p>${o.customer.address ? `<p>${esc(o.customer.address)}<br>${esc(o.customer.city)}, ${esc(o.customer.department)}</p>` : `<p>${esc(trPickup(o.pickup))}</p>`}${o.customer.note ? `<p><strong>${esc(t('noteStrong'))}</strong> ${esc(o.customer.note)}</p>` : ''}</div><h3>${esc(t('piecesHeading'))}</h3>${o.items.map(i => `<div class="order-admin-item"><img src="${esc(i.image)}" alt=""><span>${esc(trProduct({ name: i.name }).name)}<br><small class="muted">${i.quantity} × ${money(i.price)}</small></span><strong>${money(i.price * i.quantity)}</strong></div>`).join('')}<div class="total-line"><span>${esc(t('shipping'))}</span><span>${o.shipping ? money(o.shipping) : esc(t('free'))}</span></div><div class="total-line grand-total"><span>${esc(t('total'))}</span><strong>${money(o.total)}</strong></div><form id="order-form"><div class="form-row"><label>${esc(t('orderStatusLabel'))}<select name="status" ${terminal ? 'disabled' : ''}>${Object.entries(statuses).map(([value,label]) => `<option value="${value}" ${value === o.status ? 'selected' : ''} ${value !== 'cancelled' && ['pending','preparing','ready','completed'].indexOf(value) < ['pending','preparing','ready','completed'].indexOf(o.status) ? 'disabled' : ''}>${esc(label)}</option>`).join('')}</select></label><label>${esc(o.customer.payment === 'transfer' ? t('paymentTransfer') : t('paymentPickup'))}<select name="payment_status" ${o.payment_status === 'paid' || o.status === 'cancelled' ? 'disabled' : ''}><option value="pending" ${o.payment_status === 'pending' ? 'selected' : ''}>${esc(t('badgePending'))}</option><option value="paid" ${o.payment_status === 'paid' ? 'selected' : ''}>${esc(t('paymentVerified'))}</option></select></label></div><p class="notice">${esc(t('orderPaymentNotice'))}</p>${o.status === 'cancelled' && o.payment_status === 'paid' ? `<p class="notice warning">${esc(t('cancelledPaidWarning'))}</p>` : ''}<p id="order-error" class="form-error" role="alert"></p><div class="editor-footer"><a class="button outline" href="${trackRoute}?ref=${esc(o.token)}" target="_blank" rel="noopener">${esc(t('viewTracking'))}</a><button class="button dark" id="save-order" ${terminal ? 'disabled' : ''}>${esc(t('saveChanges'))}</button></div></form></div>`;
  $('#order-form').addEventListener('submit', async event => {
    event.preventDefault(); const form = event.target;
    const value = { status: form.elements.status.value, payment_status: form.elements.payment_status.value };
    if (value.status === 'cancelled' && o.status !== 'cancelled') {
      confirmAction(t('cancelOrderConfirmTitle'), t('cancelOrderConfirmBody'), t('cancelOrderConfirmBtn'), () => saveOrder(o.id, value));
    } else await saveOrder(o.id, value);
  });
  openDialog($('#order-dialog'));
}

async function saveOrder(id, value) {
  $('#save-order').disabled = true;
  try { await api(`/api/admin/orders/${id}`, 'PUT', value); closeDialog($('#order-dialog')); await loadView(); toast(t('orderUpdated')); }
  catch (error) { $('#order-error').textContent = error.message; $('#save-order').disabled = false; }
}

function renderSettings() {
  const s = ownerData.settings;
  content.innerHTML = heading(esc(t('settingsHeading')), esc(t('settingsSub'))) + `<form id="settings-form" class="settings-form"><section class="panel"><h2>${esc(t('settingsStoreSection'))}</h2><label>${esc(t('storeNameLabel'))}<input name="name" required minlength="2" maxlength="60" value="${esc(s.name)}"></label><label>${esc(t('contactLabel'))}<input name="contact" maxlength="160" value="${esc(s.contact)}" placeholder="${esc(t('contactPlaceholder'))}"></label><p class="small muted">${esc(t('contactHelp'))}</p></section><section class="panel"><h2>${esc(t('settingsShippingSection'))}</h2><div class="form-row"><label>${esc(t('shippingCostLabel'))}<input name="shipping" type="number" min="0" max="100000" step="0.01" required value="${s.shipping / 100}"></label><label>${esc(t('freeShippingLabel'))}<input name="freeShipping" type="number" min="0" max="1000000" step="0.01" required value="${s.freeShipping / 100}"></label></div><label>${esc(t('pickupDetailsLabel'))}<textarea name="pickup" required minlength="4" maxlength="300" rows="2">${esc(s.pickup)}</textarea></label></section><section class="panel"><h2>${esc(t('settingsBankSection'))}</h2><label>${esc(t('bankDetailsLabel'))}<textarea name="bank" maxlength="1000" rows="4" placeholder="${esc(t('bankPlaceholder'))}">${esc(s.bank)}</textarea></label><p class="notice">${esc(t('bankNotice'))}</p></section><p class="form-error" id="settings-error" role="alert"></p><button class="button dark" id="save-settings">${esc(t('saveSettings'))}</button></form>`;
  $('#settings-form').addEventListener('submit', async event => {
    event.preventDefault(); $('#save-settings').disabled = true;
    const values = Object.fromEntries(new FormData(event.target));
    try { await api('/api/owner/settings', 'PUT', { ...values, shipping: Math.round(Number(values.shipping) * 100), freeShipping: Math.round(Number(values.freeShipping) * 100) }); toast(t('settingsSaved')); await loadView(); }
    catch(error) { $('#settings-error').textContent = error.message; $('#save-settings').disabled = false; }
  });
}

function renderUsers() {
  content.innerHTML = heading(esc(t('usersHeading')), esc(t('usersSub')), `<button class="button dark" id="new-user">${icon('plus')} ${esc(t('addAdmin'))}</button>`) + `<section class="panel table-panel"><div class="table-wrap"><table><thead><tr><th>${esc(t('colName'))}</th><th>${esc(t('colEmail'))}</th><th>${esc(t('colAccess'))}</th><th>${esc(t('colStatus'))}</th><th></th></tr></thead><tbody>${accounts.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.role === 'owner' ? t('roleOwnerShort') : t('roleAdminShort'))}</td><td><span class="badge ${u.active ? 'paid' : 'inactive'}">${esc(u.active ? t('statusActive') : t('statusDisabled'))}</span></td><td>${u.role === 'admin' && u.active ? `<button class="button danger small-button" data-disable-user="${esc(u.id)}">${esc(t('deactivate'))}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section><p class="small muted">${esc(t('teamRolesNote'))}</p>`;
}

function newUser() {
  $('#editor-title').textContent = t('addAdmin');
  $('#editor-content').innerHTML = `<form class="editor-form" id="user-form"><label>${esc(t('colName'))}<input name="name" required minlength="2" maxlength="80" autocomplete="off"></label><label>${esc(t('emailLabel'))}<input name="email" type="email" required maxlength="160" autocomplete="off"></label><label>${esc(t('initialPassword'))}<input name="password" type="password" required minlength="12" maxlength="200" autocomplete="new-password"></label><p class="small muted">${esc(t('min12CharsHint'))}</p><p id="user-error" class="form-error" role="alert"></p><div class="editor-footer"><button type="button" class="button outline" data-close>${esc(t('cancel'))}</button><button class="button dark" id="save-user">${esc(t('createAdmin'))}</button></div></form>`;
  $('#user-form').addEventListener('submit', async event => { event.preventDefault(); $('#save-user').disabled = true; try { await api('/api/owner/users', 'POST', Object.fromEntries(new FormData(event.target))); closeDialog($('#edit-dialog')); await loadView(); toast(t('adminCreated')); } catch (error) { $('#user-error').textContent = error.message; $('#save-user').disabled = false; } });
  openDialog($('#edit-dialog'));
}

function renderAccount() {
  content.innerHTML = heading(esc(t('accountHeading')), esc(t('accountSub'))) + `<section class="panel password-panel"><p class="small muted">${esc(user.name)} · ${esc(user.email)}</p><form id="password-form"><label>${esc(t('currentPassword'))}<input type="password" name="current" required autocomplete="current-password" maxlength="200"></label><label>${esc(t('newPassword'))}<input type="password" name="password" required minlength="12" autocomplete="new-password" maxlength="200"></label><label>${esc(t('repeatNewPassword'))}<input type="password" name="confirm" required minlength="12" autocomplete="new-password" maxlength="200"></label><p class="small muted">${esc(t('passwordChangeHint'))}</p><p id="password-error" class="form-error" role="alert"></p><button class="button dark" id="save-password">${esc(t('changePasswordBtn'))}</button></form></section>`;
  $('#password-form').addEventListener('submit', async event => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.target)); if (values.password !== values.confirm) { $('#password-error').textContent = t('passwordsMismatch'); return; } $('#save-password').disabled = true; try { await api('/api/password', 'PUT', { current: values.current, password: values.password }); toast(t('passwordChanged')); event.target.reset(); $('#password-error').textContent = ''; } catch (error) { $('#password-error').textContent = error.message; } $('#save-password').disabled = false; });
}

function confirmAction(title, message, label, action) {
  $('#confirm-content').innerHTML = `<h2 id="confirm-title">${esc(title)}</h2><p>${esc(message)}</p><p class="form-error" id="confirm-error" role="alert"></p><div class="editor-footer"><button class="button outline" data-close>${esc(t('goBack'))}</button><button class="button danger" id="confirm-action">${esc(label)}</button></div>`;
  $('#confirm-action').addEventListener('click', async () => { $('#confirm-action').disabled = true; try { await action(); closeDialog($('#confirm-dialog')); } catch (error) { $('#confirm-error').textContent = error.message; $('#confirm-action').disabled = false; } });
  openDialog($('#confirm-dialog'));
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button'); if (!button) return;
  if (button.dataset.view) { view = button.dataset.view; query = ''; filter = 'all'; await loadView(); }
  if (button.id === 'new-product') editProduct();
  if (button.dataset.edit) editProduct(button.dataset.edit);
  if (button.dataset.archive) { const p = trProduct(products.find(p => p.id === button.dataset.archive)); confirmAction(t('archiveConfirmTitle', p.name), t('archiveConfirmBody'), t('archiveConfirmBtn'), async () => { await api(`/api/admin/products/${p.id}`, 'DELETE', {}); await loadView(); toast(t('productArchived')); }); }
  if (button.dataset.order) showOrder(Number(button.dataset.order));
  if (button.id === 'new-user') newUser();
  if (button.dataset.disableUser) { const account = accounts.find(u => u.id === button.dataset.disableUser); confirmAction(t('disableUserConfirmTitle', account.name), t('disableUserConfirmBody'), t('disableUserConfirmBtn'), async () => { await api(`/api/owner/users/${account.id}`, 'DELETE', {}); await loadView(); toast(t('userDisabled')); }); }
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
$('#logout').addEventListener('click', async () => { try { await api('/api/logout', 'POST', {}); showLogin(); toast(t('signedOut')); } catch (error) { toast(error.message); } });

initLangToggle();
applyStaticTranslations();
icons(); setupDialogs();
updateRoleLabels();
onLangChange(() => {
  applyStaticTranslations();
  updateRoleLabels();
  if (user) {
    if (user.role === 'owner') history.replaceState({}, '', getLang() === 'es' ? '/dueno' : '/owner');
    render();
  }
});

try { const session = await api('/api/session'); if (session.user) await enter(session.user); else showLogin(); } catch(error) { showLogin(); $('#login-error').textContent = error.message; }
