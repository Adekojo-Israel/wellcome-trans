(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const root = $('#viewRoot');
  const sidebar = $('#sidebar');
  const money = value => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 }).format(Number(value) || 0);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let storageScope = 'local-demo';
  const storageKey = key => `wellcome:${storageScope}:${key}`;
  const read = (key, fallback = []) => { try { const v = JSON.parse(localStorage.getItem(storageKey(key))); return Array.isArray(fallback) ? (Array.isArray(v) ? v : fallback) : (v ?? fallback); } catch (_) { return fallback; } };
  const defaultSettings = () => ({ businessName: 'My business', currency: 'NGN' });
  const state = { customers: [], orders: read('orders'), payments: read('payments'), expenses: read('expenses'), settings: read('settings', defaultSettings()), view: 'overview' };
  let activeBusinessId = null;
  let activeUserId = null;
  const persist = key => { try { localStorage.setItem(storageKey(key), JSON.stringify(state[key])); } catch (_) { toast('Storage is unavailable in this browser.'); } };

  // Local records are separated by business on this device. They are not cloud-synced yet.
  window.addEventListener('wellcome:authenticated', event => {
    const businessId = event.detail?.business?.id;
    if (!businessId) return;
    storageScope = `business-${businessId}`;
    activeBusinessId = businessId;
    const client = window.wellcomeSupabase;
    client?.auth.getUser().then(({ data }) => { activeUserId = data?.user?.id || null; });
    loadCustomers();
    state.orders = read('orders');
    state.payments = read('payments');
    state.expenses = read('expenses');
    state.settings = read('settings', { ...defaultSettings(), businessName: event.detail?.business?.name || 'My business' });
    render();
  });
  async function loadCustomers() {
    const client = window.wellcomeSupabase;
    if (!client || !activeBusinessId) return;
    const { data, error } = await client.from('customers')
      .select('id,name,phone,email,notes,created_at')
      .eq('business_id', activeBusinessId)
      .order('created_at', { ascending: false });
    if (error) { toast(`Could not load customers: ${error.message}`); return; }
    state.customers = (data || []).map(c => ({ ...c, createdAt: c.created_at }));
    if (state.view === 'customers' || state.view === 'overview') render();
  }
  function toast(message) { const el = $('#toast'); if (!el) return; el.textContent = message; el.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2600); }
  const now = () => new Date().toISOString();
  const id = () => (window.crypto?.randomUUID ? crypto.randomUUID() : `wc-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const customerNames = () => [...new Set(state.orders.map(o => o.customer.trim()).filter(Boolean))].sort();
  const total = (items, key) => items.reduce((sum, item) => sum + Number(item[key] || 0), 0);
  const statusPill = status => `<span class="status ${esc(status)}">${status === 'paid' ? 'Paid' : status === 'partially_paid' ? 'Partially paid' : status === 'pending' ? 'Pending' : esc(status)}</span>`;
  const paymentsForOrder = orderId => state.payments.filter(payment => payment.orderId === orderId && payment.status !== 'reversed');
  const receivedForOrder = orderId => paymentsForOrder(orderId).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const outstandingForOrder = order => Math.max(0, Number(order.amount || 0) - receivedForOrder(order.id));
  function syncOrderStatus(order) {
    const received = receivedForOrder(order.id);
    order.status = received >= Number(order.amount) ? 'paid' : received > 0 ? 'partially_paid' : 'pending';
  }
  function setView(view) {
    const allowed = ['overview','orders','payments','customers','expenses','intelligence','settings'];
    state.view = allowed.includes(view) ? view : 'overview';
    document.querySelectorAll('[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === state.view));
    $('#breadcrumbCurrent').textContent = state.view[0].toUpperCase() + state.view.slice(1);
    sidebar.classList.remove('open'); render();
  }
  function pageHead(eyebrow, title, subtitle, action = '') { return `<div class="page-head"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="subtitle">${subtitle}</p></div>${action}</div>`; }
  function empty(title, detail) { return `<div class="empty-state"><div class="empty-icon">▤</div><h3>${title}</h3><p>${detail}</p></div>`; }
  function metric(label, value, note) { return `<article class="metric-card"><span class="metric-label">${label}</span><h2>${value}</h2><small>${note}</small></article>`; }
  function table(headers, rows, emptyTitle, emptyText) { return rows.length ? `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : empty(emptyTitle, emptyText); }
  function overview() {
    const sales = total(state.orders,'amount'), received = total(state.payments,'amount'), pending = state.orders.filter(o=>!['paid','cancelled'].includes(o.status)).length;
    const linkedPaid = state.payments.filter(p=>p.orderId).reduce((s,p)=>s+p.amount,0);
    const unlinked = state.payments.filter(p=>!p.orderId).length;
    const recent = [...state.orders].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,5);
    return pageHead('BUSINESS OVERVIEW','Welcome to WELLCOME.', 'Your business operations, connected in one place.', '<button class="primary-button" data-action="new-order">+ Create an order</button>') +
      `<div class="metrics-grid">${metric('Total orders value',money(sales),'Value of all recorded orders')}${metric('Payments recorded',money(received),'Payment records entered')}${metric('Outstanding orders',pending,'Orders awaiting payment')}${metric('Unlinked payments',unlinked,'Payments not linked to an order')}</div>
      <div class="content-grid"><section class="panel"><div class="panel-heading"><div><h3>Recent orders</h3><p>Your latest customer orders</p></div><button class="text-button" data-view="orders">View all</button></div>${recent.length?`<div class="activity-list">${recent.map(o=>`<div class="activity-item"><div><strong>${esc(o.customer)}</strong><small>${esc(o.description)} · ${new Date(o.createdAt).toLocaleDateString()}</small>${statusPill(o.status)}</div><span class="activity-amount">${money(o.amount)}</span></div>`).join('')}</div>`:empty('No orders yet','Create your first order to begin building your business records.')}</section>
      <section class="panel intelligence-panel"><div class="panel-heading"><div><span class="ai-label">WELLCOME INTELLIGENCE</span><h3>Your business snapshot</h3></div><span class="ai-icon">✦</span></div><p>This snapshot is calculated from records saved in this browser.</p><div class="snapshot"><div><span>Recorded customers</span><strong>${customerNames().length}</strong></div><div><span>Recorded expenses</span><strong>${money(total(state.expenses,'amount'))}</strong></div><div><span>Payments linked to orders</span><strong>${money(linkedPaid)}</strong></div></div><button class="secondary-button" data-view="intelligence">Explore intelligence</button></section></div>`;
  }
  function ordersPage() { const rows = [...state.orders].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(o=>{ const hasRealPayments=paymentsForOrder(o.id).some(payment=>payment.source!=='status_action'); const canReopen=o.status==='paid'&&!hasRealPayments; const actionLabel=o.status==='paid'?'Reopen order':'Mark fully paid'; return `<tr><td><strong>${esc(o.customer)}</strong><small class="cell-sub">${esc(o.description)}</small></td><td>${money(o.amount)}</td><td>${statusPill(o.status)}</td><td>${new Date(o.createdAt).toLocaleDateString()}</td><td><button class="small-button" data-action="toggle-order" data-id="${esc(o.id)}" ${o.status==='paid'&&!canReopen?'disabled title="Delete recorded payments before reopening this order"':''}>${actionLabel}</button> <button class="small-button danger-text" data-action="delete-order" data-id="${esc(o.id)}">Delete</button></td></tr>`; });
    return pageHead('SALES MANAGEMENT','Orders','Create and track customer orders. Marking an order paid also creates a matching payment record.', '<button class="primary-button" data-action="new-order">+ New order</button>') + `<section class="panel">${table(['Customer / order','Amount','Status','Created','Actions'],rows,'No orders recorded','Use “New order” to record your first customer order.')}</section>`; }
  function paymentsPage() { const rows = [...state.payments].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(p=>`<tr><td><strong>${esc(p.customer)}</strong><small class="cell-sub">${esc(p.method || 'Manual record')}</small></td><td>${money(p.amount)}</td><td>${p.orderId?'<span class="status paid">Linked</span>':'<span class="status pending">Unlinked</span>'}</td><td>${new Date(p.createdAt).toLocaleDateString()}</td><td><button class="small-button danger-text" data-action="delete-payment" data-id="${esc(p.id)}">Delete</button></td></tr>`);
    return pageHead('MONEY IN','Payments','Record money received and link it to an existing order.', '<button class="primary-button" data-action="new-payment">+ Record payment</button>') + `<div class="metrics-grid two">${metric('Total recorded',money(total(state.payments,'amount')),'All payment entries')}${metric('Payment entries',state.payments.length,'Manually recorded in this demo')}</div><section class="panel">${table(['Customer','Amount','Order match','Date','Actions'],rows,'No payments recorded','Record a payment when a customer pays you.')}</section>`; }
  function customersPage() {
    const rows = [...state.customers].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).map(c=>`<tr><td><strong>${esc(c.name)}</strong><small class="cell-sub">${esc(c.email || 'No email added')}</small></td><td>${esc(c.phone || '—')}</td><td>${new Date(c.createdAt).toLocaleDateString()}</td><td><button class="small-button" data-action="edit-customer" data-id="${esc(c.id)}">Edit</button> <button class="small-button danger-text" data-action="delete-customer" data-id="${esc(c.id)}">Delete</button></td></tr>`);
    return pageHead('CUSTOMER RELATIONSHIPS','Customers','Keep customer contact details and notes in your business workspace.', '<button class="primary-button" data-action="new-customer">+ Add customer</button>') +
      `<div class="metrics-grid two">${metric('Saved customers',state.customers.length,'Customer profiles in your workspace')}${metric('Customers with email',state.customers.filter(c=>c.email).length,'Useful for follow-up')}</div><section class="panel">${table(['Customer','Phone','Added','Actions'],rows,'No customers yet','Add your first customer. Their details will be saved securely to your WELLCOME business workspace.')}</section>`;
  }
  function expensesPage() { const rows=[...state.expenses].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(e=>`<tr><td><strong>${esc(e.title)}</strong><small class="cell-sub">${esc(e.category)}</small></td><td>${money(e.amount)}</td><td>${new Date(e.createdAt).toLocaleDateString()}</td><td><button class="small-button danger-text" data-action="delete-expense" data-id="${esc(e.id)}">Delete</button></td></tr>`);
    return pageHead('COST MANAGEMENT','Expenses','Record operating costs to understand where business money goes.', '<button class="primary-button" data-action="new-expense">+ Add expense</button>') + `<div class="metrics-grid two">${metric('Total expenses',money(total(state.expenses,'amount')),'All recorded expenses')}${metric('Expense entries',state.expenses.length,'Records in this workspace')}</div><section class="panel">${table(['Expense','Amount','Date','Actions'],rows,'No expenses recorded','Add your first business expense to start tracking costs.')}</section>`; }
  function intelligencePage() { const sales=total(state.orders,'amount'), payments=total(state.payments,'amount'), expenses=total(state.expenses,'amount'), pending=state.orders.filter(o=>!['paid','cancelled'].includes(o.status)); return pageHead('BUSINESS INTELLIGENCE','Understand your numbers','A transparent snapshot calculated from your saved records.') + `<div class="metrics-grid">${metric('Order value',money(sales),'Sum of recorded orders')}${metric('Payments',money(payments),'Sum of recorded payments')}${metric('Expenses',money(expenses),'Sum of recorded expenses')}${metric('Outstanding orders',pending.length,'Awaiting full payment')}</div><section class="panel"><h3>What your records currently show</h3><div class="insight-list"><p>${state.orders.length?`You have recorded <strong>${state.orders.length}</strong> order(s) from <strong>${customerNames().length}</strong> unique customer(s).`:'You have not recorded any orders yet. Add real order records to generate useful business insights.'}</p><p>${pending.length?`There ${pending.length===1?'is':'are'} <strong>${pending.length}</strong> order(s) awaiting payment, with a combined balance due of <strong>${money(pending.reduce((sum, order) => sum + outstandingForOrder(order), 0))}</strong>.`:'There are no orders currently marked as awaiting payment.'}</p><p>${state.payments.length?`You have recorded <strong>${state.payments.length}</strong> payment(s). Compare payment records with orders before making financial decisions.`:'No payment records have been entered yet.'}</p><p>After adding expenses, your simple recorded cash movement (payments minus expenses) is <strong>${money(payments-expenses)}</strong>. This is not audited profit or a full accounting result.</p></div><p class="notice">These are rule-based summaries, not an AI model or accounting advice. WELLCOME will later connect an AI assistant to authorised business records.</p></section>`; }
  function settingsPage() { return pageHead('WORKSPACE PREFERENCES','Settings','Manage this local prototype and its stored records.') + `<section class="panel settings-panel"><h3>Business profile</h3><form id="settingsForm" class="form-grid"><label>Business name<input name="businessName" value="${esc(state.settings.businessName||'My business')}" maxlength="80" required></label><label>Display currency<select name="currency"><option value="NGN" selected>Nigerian naira (NGN)</option></select></label><button class="primary-button" type="submit">Save settings</button></form><hr><h3>Local demo data</h3><p class="muted">Records are saved in this browser using localStorage. They are not synced to another device or user account.</p><button class="outline-button danger-outline" data-action="reset-data">Clear all demo records</button></section>`; }
  function render() { const pages={overview,orders:ordersPage,payments:paymentsPage,customers:customersPage,expenses:expensesPage,intelligence:intelligencePage,settings:settingsPage}; root.innerHTML=pages[state.view](); }
  function openModal(title, body, submitLabel, onSubmit) { const old=$('#activeDialog'); old?.remove(); const dialog=document.createElement('dialog'); dialog.id='activeDialog'; dialog.className='app-dialog'; dialog.innerHTML=`<form class="dialog-form" id="activeForm"><div class="dialog-heading"><div><p class="eyebrow">WELLCOME WORKSPACE</p><h2>${title}</h2></div><button type="button" class="close-button" data-action="close-dialog" aria-label="Close">×</button></div>${body}<div class="dialog-actions"><button type="button" class="outline-button" data-action="close-dialog">Cancel</button><button class="primary-button" type="submit">${submitLabel}</button></div></form>`; document.body.append(dialog); dialog.showModal(); $('#activeForm',dialog).addEventListener('submit',async e=>{e.preventDefault(); const submit=e.currentTarget.querySelector('[type=submit]'); submit.disabled=true; const data=Object.fromEntries(new FormData(e.currentTarget).entries()); try { const result=await onSubmit(data); if(result!==false){dialog.close();dialog.remove();render();} } catch(error) { toast(error.message || 'Something went wrong. Please try again.'); } finally { if(submit.isConnected) submit.disabled=false; }}); }
  function newCustomer(existing = null) {
    const customer = existing || {};
    openModal(existing ? 'Edit customer' : 'Add a customer', `
      <label>Customer name<input name="name" value="${esc(customer.name || '')}" placeholder="e.g. Ada Okafor" required maxlength="120"></label>
      <label>Phone number<input name="phone" value="${esc(customer.phone || '')}" type="tel" placeholder="e.g. 08012345678" maxlength="40"></label>
      <label>Email address<input name="email" value="${esc(customer.email || '')}" type="email" placeholder="e.g. ada@example.com" maxlength="160"></label>
      <label>Notes (optional)<input name="notes" value="${esc(customer.notes || '')}" placeholder="Preferences, delivery details…" maxlength="500"></label>`,
      existing ? 'Save changes' : 'Save customer', async d => {
        const client = window.wellcomeSupabase;
        if (!client || !activeBusinessId) { toast('Your business workspace is not ready. Reload and try again.'); return false; }
        const payload = {
          business_id: activeBusinessId,
          name: d.name.trim(),
          phone: d.phone.trim() || null,
          email: d.email.trim() || null,
          notes: d.notes.trim() || null
        };
        if (!payload.name) { toast('Enter the customer name.'); return false; }
        if (existing) {
          const { data, error } = await client.from('customers').update(payload).eq('id', existing.id).eq('business_id', activeBusinessId).select('id,name,phone,email,notes,created_at').single();
          if (error) throw new Error(`Customer could not be updated: ${error.message}`);
          const index = state.customers.findIndex(c => c.id === existing.id);
          if (index >= 0) state.customers[index] = { ...data, createdAt: data.created_at };
          toast('Customer updated successfully.');
        } else {
          payload.created_by = activeUserId;
          const { data, error } = await client.from('customers').insert(payload).select('id,name,phone,email,notes,created_at').single();
          if (error) throw new Error(`Customer could not be saved: ${error.message}`);
          state.customers.unshift({ ...data, createdAt: data.created_at });
          toast('Customer saved successfully.');
        }
      });
  }
  function newOrder() { openModal('Create an order',`<label>Customer name<input name="customer" placeholder="e.g. Ada Okafor" required maxlength="100"></label><label>Order description<input name="description" placeholder="e.g. 2 pairs of shoes" required maxlength="160"></label><label>Amount (₦)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Payment status<select name="status"><option value="pending">Awaiting payment</option><option value="paid">Paid</option></select></label>`, 'Save order', d=>{const amount=Number(d.amount); if(!Number.isFinite(amount)||amount<=0){toast('Enter an amount greater than zero.');return false;} const order={id:id(),customer:d.customer.trim(),description:d.description.trim(),amount,status:d.status,createdAt:now()}; state.orders.unshift(order); persist('orders'); if(d.status==='paid'){state.payments.unshift({id:id(),orderId:order.id,customer:order.customer,amount,method:'Marked paid with order',source:'status_action',createdAt:now()});persist('payments');} toast('Order saved successfully.'); }); }
  function newPayment() { const options=state.orders.filter(o=>['pending','partially_paid'].includes(o.status)).map(o=>`<option value="${esc(o.id)}">${esc(o.customer)} — ${esc(o.description)} · balance due ${money(outstandingForOrder(o))}</option>`).join(''); openModal('Record a payment',`<label>Customer name<input name="customer" placeholder="Customer or payer name" required maxlength="100"></label><label>Amount received (₦)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Payment method / reference<input name="method" placeholder="Bank transfer, cash, PayPal…" maxlength="100"></label><label>Match to order (optional)<select name="orderId"><option value="">No matching order</option>${options}</select></label>`, 'Save payment',d=>{const amount=Number(d.amount);if(!Number.isFinite(amount)||amount<=0){toast('Enter an amount greater than zero.');return false;}state.payments.unshift({id:id(),orderId:d.orderId,customer:d.customer.trim(),amount,method:d.method.trim()||'Manual record',source:'manual',createdAt:now()});if(d.orderId){const o=state.orders.find(x=>x.id===d.orderId);if(o){syncOrderStatus(o);persist('orders');}}persist('payments');toast('Payment recorded.');}); }
  function newExpense() { openModal('Add an expense',`<label>Expense name<input name="title" placeholder="e.g. Delivery fuel" required maxlength="120"></label><label>Category<select name="category"><option>Operations</option><option>Inventory</option><option>Delivery</option><option>Marketing</option><option>Utilities</option><option>Staff</option><option>Other</option></select></label><label>Amount (₦)<input name="amount" type="number" min="0.01" step="0.01" required></label>`, 'Save expense',d=>{const amount=Number(d.amount);if(!Number.isFinite(amount)||amount<=0){toast('Enter an amount greater than zero.');return false;}state.expenses.unshift({id:id(),title:d.title.trim(),category:d.category,amount,createdAt:now()});persist('expenses');toast('Expense saved.');}); }
  function handleAction(action, element) { const recordId=element.dataset.id;
    if(action==='new-customer') newCustomer();
    if(action==='edit-customer') { const customer=state.customers.find(c=>c.id===recordId); if(customer) newCustomer(customer); }
    if(action==='delete-customer' && confirm('Delete this customer profile? Existing orders and payments will remain.')) {
      (async()=>{ const client=window.wellcomeSupabase; const {error}=await client.from('customers').delete().eq('id',recordId).eq('business_id',activeBusinessId); if(error){toast(`Customer could not be deleted: ${error.message}`);return;} state.customers=state.customers.filter(c=>c.id!==recordId); render(); toast('Customer deleted. Existing financial records were kept.'); })();
    } if(action==='new-order')newOrder(); if(action==='new-payment')newPayment(); if(action==='new-expense')newExpense(); if(action==='close-dialog'){const d=$('#activeDialog');d?.close();d?.remove();} if(action==='toggle-order'){const o=state.orders.find(x=>x.id===recordId);if(o){if(o.status==='paid'){const realPayments=paymentsForOrder(o.id).filter(payment=>payment.source!=='status_action');if(realPayments.length){toast('This order has recorded payments. Delete those payment records before reopening it.');return;}state.payments=state.payments.filter(payment=>!(payment.orderId===o.id&&payment.source==='status_action'));persist('payments');syncOrderStatus(o);}else{const balance=Math.max(0,Number(o.amount)-receivedForOrder(o.id));if(balance>0){state.payments.unshift({id:id(),orderId:o.id,customer:o.customer,amount:balance,method:'Order manually marked fully paid',source:'status_action',createdAt:now()});persist('payments');}syncOrderStatus(o);}persist('orders');render();toast('Order status updated.');}} if(action==='delete-order'&&confirm('Delete this order? Its payment history will be kept as unlinked payments.')){state.orders=state.orders.filter(x=>x.id!==recordId);state.payments=state.payments.map(payment=>payment.orderId===recordId?{...payment,orderId:null}:payment);persist('orders');persist('payments');render();toast('Order deleted. Payment history was kept.');} if(action==='delete-payment'&&confirm('Delete this payment record?')){const removed=state.payments.find(x=>x.id===recordId);state.payments=state.payments.filter(x=>x.id!==recordId);if(removed?.orderId){const linkedOrder=state.orders.find(order=>order.id===removed.orderId);if(linkedOrder){syncOrderStatus(linkedOrder);persist('orders');}}persist('payments');render();toast('Payment deleted and linked order status recalculated.');} if(action==='delete-expense'&&confirm('Delete this expense?')){state.expenses=state.expenses.filter(x=>x.id!==recordId);persist('expenses');render();toast('Expense deleted.');} if(action==='reset-data'&&confirm('This permanently clears all WELLCOME demo orders, payments and expenses stored in this browser. Continue?')){state.orders=[];state.payments=[];state.expenses=[];['orders','payments','expenses'].forEach(persist);render();toast('Demo records cleared.');} }
  document.addEventListener('click',e=>{const nav=e.target.closest('[data-view]');if(nav){e.preventDefault();setView(nav.dataset.view);return;}const action=e.target.closest('[data-action]');if(action)handleAction(action.dataset.action,action);});
  $('#menuButton')?.addEventListener('click',()=>sidebar.classList.toggle('open'));
  root.addEventListener('submit',e=>{if(e.target.id==='settingsForm'){e.preventDefault();const d=Object.fromEntries(new FormData(e.target).entries());state.settings={...state.settings,businessName:d.businessName.trim(),currency:d.currency};persist('settings');toast('Settings saved.');}});
  setView(location.hash.slice(1)||'overview');
})();
