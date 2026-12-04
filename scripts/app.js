(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const root = $('#viewRoot');
  const sidebar = $('#sidebar');
  const money = value => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 }).format(Number(value) || 0);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let storageScope = 'local-demo';
  let activeAnalysisControl = null;
  let lastBankReview = null;
  let settingsEditing = false;
  const storageKey = key => `wellcome:${storageScope}:${key}`;
  const read = (key, fallback = []) => { try { const v = JSON.parse(localStorage.getItem(storageKey(key))); return Array.isArray(fallback) ? (Array.isArray(v) ? v : fallback) : (v ?? fallback); } catch (_) { return fallback; } };
  const defaultSettings = () => ({ businessName: 'My business', ownerName: '', profileImageDataUrl: '', currency: 'NGN', customExpenseCategories: [], sidebarItems: null });
  const state = { customers: read('customers'), orders: read('orders'), payments: read('payments'), expenses: read('expenses'), evidence: read('evidence'), customerCredits: read('customerCredits'), refunds: read('refunds'), paymentEvents: read('paymentEvents'), evidenceEvents: read('evidenceEvents'), orderEvents: read('orderEvents'), settings: read('settings', defaultSettings()), voice_notes: (() => { try { return JSON.parse(localStorage.getItem(`wellcome:${storageScope}:voice_notes`) || '[]'); } catch (_) { return []; } })(), auditEvents: [], auditLoading: false, auditError: '', view: 'overview', dateFrom: '', dateTo: '' };
  const persist = key => { try { localStorage.setItem(storageKey(key), JSON.stringify(state[key])); } catch (_) { toast('Storage is unavailable in this browser.'); } if (window.WELLCOME_CLOUD?.ready) window.WELLCOME_CLOUD.sync(key, state[key], state.customers, state.orders); }
  window.addEventListener('wellcome:cloud-sync-error', event => toast(event.detail?.message || 'Cloud sync needs attention. Your local copy is preserved.'));

  // Evidence files are kept as binary blobs in this browser's IndexedDB; metadata stays business-scoped in localStorage.
  const EVIDENCE_DB = 'wellcome-evidence-files';
  function evidenceDb() { return new Promise((resolve,reject) => { const request=indexedDB.open(EVIDENCE_DB,1); request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('files'))request.result.createObjectStore('files');}; request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error); }); }
  async function saveEvidenceBlob(fileId,file) { const db=await evidenceDb(); return new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').put(file,fileId);tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};}); }
  async function getEvidenceBlob(fileId) { const db=await evidenceDb(); return new Promise((resolve,reject)=>{const tx=db.transaction('files','readonly');const req=tx.objectStore('files').get(fileId);req.onsuccess=()=>{db.close();resolve(req.result||null);};req.onerror=()=>{db.close();reject(req.error);};}); }
  async function removeEvidenceBlob(fileId) { const db=await evidenceDb(); return new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').delete(fileId);tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};}); }
  const evidenceCategories = ['Invoice','Receipt','Purchase order','Contract','Expense receipt','Other'];
  const evidenceLinkLabel = item => item.linkType==='order' ? `Order · ${state.orders.find(x=>x.id===item.linkId)?.description||'Deleted order'}` : item.linkType==='expense' ? `Expense · ${state.expenses.find(x=>x.id===item.linkId)?.title||'Deleted expense'}` : item.linkType==='payment' ? `Payment · ${money(state.payments.find(x=>x.id===item.linkId)?.amount||0)}` : 'Unlinked document';

  // Local cache is scoped per business; Supabase is the cross-device source of truth.
  window.addEventListener('wellcome:authenticated', async event => {
    const businessId = event.detail?.business?.id;
    if (!businessId) return;
    storageScope = `business-${businessId}`;
    state.customers = read('customers');
    state.orders = read('orders');
    state.payments = read('payments');
    state.expenses = read('expenses');
    state.evidence = read('evidence');
    state.customerCredits = read('customerCredits');
    state.refunds = read('refunds');
    state.paymentEvents = read('paymentEvents');
    state.evidenceEvents = read('evidenceEvents');
    state.orderEvents = read('orderEvents');
    state.voice_notes = read('voice_notes');
    state.settings = read('settings', { ...defaultSettings(), businessName: event.detail?.business?.name || 'My business' });
    loadAssistantChats();
    // Fresh sign-in always opens Overview; a page refresh returns to the page the user was on.
    const savedRoute = (() => { try { return localStorage.getItem('wellcome-last-view') || ''; } catch (_) { return ''; } })();
    const landingView = event.detail?.fresh ? 'overview' : (allowedViewNames.includes(initialRoute) ? initialRoute : (allowedViewNames.includes(savedRoute) ? savedRoute : 'overview'));
    routeReady = true;
    // Render the locally cached workspace immediately; cloud hydration merges in the background.
    setView(landingView);
    if (event.detail?.justRegistered) setTimeout(() => showWelcomeIntro(false), 350);
    try {
      const result = await window.WELLCOME_CLOUD?.hydrate(state, event.detail.business);
      if (result) {
        ['customers','orders','payments','expenses','customerCredits','refunds','paymentEvents','evidenceEvents','orderEvents','settings','voice_notes'].forEach(key => { try { localStorage.setItem(storageKey(key), JSON.stringify(state[key] ?? [])); } catch (_) {} });
        const localProfile = { ...state.settings };
        let cloudProfile = null;
        try { cloudProfile = await window.WELLCOME_CLOUD.loadWorkspaceProfile(); }
        catch (profileError) { console.warn('[WELLCOME] Cloud profile is not ready. Apply the cloud profile/chat migration:', profileError); toast('Run the included cloud profile and AI history SQL migration to enable cross-device profile sync.'); }
        if (cloudProfile) {
          state.settings = { ...defaultSettings(), ...localProfile, ...cloudProfile,
            ownerName: cloudProfile.ownerName || localProfile.ownerName || '',
            profileImagePath: cloudProfile.profileImagePath || localProfile.profileImagePath || '',
            profileImageDataUrl: cloudProfile.profileImageDataUrl || localProfile.profileImageDataUrl || ''
          };
          if (!cloudProfile.profileImagePath && /^data:image\//i.test(localProfile.profileImageDataUrl || '')) {
            try {
              const oldImageBlob = await (await fetch(localProfile.profileImageDataUrl)).blob();
              const migratedImage = await window.WELLCOME_CLOUD.uploadProfileImage(oldImageBlob);
              state.settings.profileImagePath = migratedImage.profileImagePath;
              state.settings.profileImageDataUrl = migratedImage.profileImageDataUrl;
              await window.WELLCOME_CLOUD.saveWorkspaceProfile(state.settings);
            } catch (imageMigrationError) { console.warn('[WELLCOME] Existing profile picture was not migrated:', imageMigrationError); }
          }
          try { localStorage.setItem(storageKey('settings'), JSON.stringify(state.settings)); } catch (_) {}
        }
        try {
          const cloudChats = await window.WELLCOME_CLOUD.loadAssistantChats();
          if (cloudChats.length) {
            const cloudIds = new Set(cloudChats.map(chat => chat.id));
            const localOnly = assistantSessions.filter(chat => !cloudIds.has(chat.id));
            assistantSessions = [...cloudChats, ...localOnly].sort((a,b) => String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
            const active = assistantSessions.find(chat => chat.id === activeAssistantChatId) || assistantSessions[0];
            activeAssistantChatId = active.id;
            assistantMessages = Array.isArray(active.messages) ? active.messages : [];
            await window.WELLCOME_CLOUD.saveAssistantChats(localOnly);
            saveAssistantChats();
          } else if (assistantSessions.length) {
            await window.WELLCOME_CLOUD.saveAssistantChats(assistantSessions);
          }
        } catch (chatSyncError) { console.warn('[WELLCOME] AI chat cloud sync is not ready:', chatSyncError); toast('AI conversation sync could not complete. Your local conversation copy is preserved.'); }
        console.info('[WELLCOME] Cloud records loaded and merged:', result.counts);
        toast('Cloud records loaded. Your device records were preserved.');
        if (window.WELLCOME_CLOUD?.ready) {
          const cloudEvidence = await window.WELLCOME_CLOUD.listEvidence();
          const byId = new Map((state.evidence || []).map(item => [item.id, item]));
          cloudEvidence.forEach(item => byId.set(item.id, item));
          // Preserve and migrate older browser-only evidence when its original blob is available.
          for (const localItem of [...byId.values()]) {
            if (localItem.storagePath) continue;
            const localBlob = await getEvidenceBlob(localItem.id).catch(() => null);
            if (!localBlob) continue;
            try {
              const uploaded = await window.WELLCOME_CLOUD.uploadEvidence(localBlob, localItem);
              byId.set(localItem.id, uploaded);
            } catch (migrationError) {
              console.warn('[WELLCOME] Existing local evidence was not migrated:', localItem.name, migrationError);
            }
          }
          state.evidence = [...byId.values()].sort((a,b) => String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
          try { localStorage.setItem(storageKey('evidence'), JSON.stringify(state.evidence)); } catch (_) {}
        }
        // Migrate browser-cached voice recordings to the existing private evidence bucket.
        for (const note of (state.voice_notes || [])) {
          if (note.storagePath || !note.hasAudio) continue;
          const audioBlob = await getEvidenceBlob(note.id).catch(() => null);
          if (!audioBlob) continue;
          try {
            const uploaded = await window.WELLCOME_CLOUD.uploadVoiceNoteAudio(audioBlob, note);
            Object.assign(note, uploaded); note.cloudSyncPending = false;
            await window.WELLCOME_CLOUD.syncCollection('voice_notes', state.voice_notes);
            try { localStorage.setItem(storageKey('voice_notes'), JSON.stringify(state.voice_notes)); } catch (_) {}
          } catch (voiceMigrationError) { console.warn('[WELLCOME] Existing voice recording remains local; cloud migration pending:', voiceMigrationError); }
        }
      }
    } catch (error) {
      console.error('[WELLCOME] Cloud data initialisation failed:', error);
      toast(error.message || 'Could not load cloud records. Your local data remains available.');
    }
    render();
    if (window.WELLCOME_CLOUD?.ready) startVoiceNotesRefresh();
    if (state.view === 'audit') loadAuditTrail();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.view === 'assistant') refreshVoiceNotesFromCloud();
  });
  function toast(message) { const el = $('#toast'); if (!el) return; el.textContent = message; el.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2600); }
  const now = () => new Date().toISOString();
  const exactTimestamp = value => value ? new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'medium',timeZone:'Africa/Lagos'}).format(new Date(value)) : 'Time unavailable';
  function recordOrderEvent(type,order,details=''){state.orderEvents=state.orderEvents||[];state.orderEvents.push({id:id(),orderId:order.id,type,details,amount:Number(order.amount||0),recordedAt:now(),actor:'Workspace user'});persist('orderEvents');}
  const localDate = (value = new Date()) => { const d = new Date(value); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const transactionDay = item => String(item?.transactionDate || item?.createdAt || '').slice(0,10);
  const displayTransactionDate = item => transactionDay(item) ? new Date(`${transactionDay(item)}T12:00:00`).toLocaleDateString('en-NG') : '—';
  const id = () => {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  
  const bytes = new Uint8Array(16);
  
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  
  const hex = Array.from(bytes, b =>
    b.toString(16).padStart(2, '0')
  ).join('');
  
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
};
  const customerNames = () => [...new Set(state.orders.map(o => o.customer.trim()).filter(Boolean))].sort();
  const total = (items, key) => items.reduce((sum, item) => sum + Number(item[key] || 0), 0);
  const statusPill = status => `<span class="status ${esc(status)}">${status === 'paid' ? 'Paid' : status === 'partially_paid' ? 'Partially paid' : status === 'pending' ? 'Pending' : esc(status)}</span>`;
  const isFinancialPayment = payment => payment.status !== 'reversed' && !payment.isSplitParent;
  const paymentsForOrder = orderId => state.payments.filter(payment => payment.orderId === orderId && isFinancialPayment(payment));
  const receivedForOrder = orderId => paymentsForOrder(orderId).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const outstandingForOrder = order => Math.max(0, Number(order.amount || 0) - receivedForOrder(order.id));
  function recordPaymentEvent(type,payment,details=''){ let actor='Workspace user';try{const auth=JSON.parse(localStorage.getItem('wellcome-auth-user')||'null');if(auth?.email)actor=auth.email;}catch(_){} state.paymentEvents.push({id:id(),paymentId:payment.id,type,amount:Number(payment.amount||0),customer:payment.customer||'',orderId:payment.orderId||null,details,transactionDate:payment.transactionDate||localDate(),recordedAt:now(),actor}); persist('paymentEvents'); }
  function syncOrderStatus(order) {
    const received = receivedForOrder(order.id);
    order.status = received >= Number(order.amount) ? 'paid' : received > 0 ? 'partially_paid' : 'pending';
  }
  
const allowedViewNames = ['overview','orders','inventory','payments','customers','expenses','evidence','audit','finance','intelligence','assistant','settings'];
const initialRoute = (() => { try { return decodeURIComponent(location.hash.slice(1)); } catch (_) { return ''; } })();
let routeReady = false;
function setView(view) {
  const allowed = [
    'overview',
    'orders',
    'inventory',
    'payments',
    'customers',
    'expenses',
    'evidence',
    'audit',
    'finance',
    'intelligence',
    'assistant',
    'settings'
  ];

  state.view = allowed.includes(view) ? view : 'overview';
  if (state.view === 'assistant' && window.WELLCOME_CLOUD?.ready) queueMicrotask(() => refreshVoiceNotesFromCloud());
  if (routeReady) {
    try { localStorage.setItem('wellcome-last-view', state.view); } catch (_) {}
    if (location.hash !== `#${state.view}`) { try { history.replaceState(null, '', `#${state.view}`); } catch (_) { location.hash = state.view; } }
  }

  document.querySelectorAll('[data-view]').forEach(a => {
    a.classList.toggle('active', a.dataset.view === state.view);
  });

  const labels = {
    assistant: 'AI Assistant',
    finance: 'Finance & Reconciliation',
    audit: 'Audit history'
  };

  $('#breadcrumbCurrent').textContent =
    labels[state.view] || state.view[0].toUpperCase() + state.view.slice(1);

  closeMobileSidebar();
  render();
  if (state.view === 'audit') loadAuditTrail();
}

  function pageHead(eyebrow, title, subtitle, action = '') { return `<div class="page-head"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="subtitle">${subtitle}</p></div>${action}</div>`; }
  function empty(title, detail) { return `<div class="empty-state"><div class="empty-icon">▤</div><h3>${title}</h3><p>${detail}</p></div>`; }
  function metric(label, value, note) { return `<article class="metric-card"><span class="metric-label">${label}</span><h2>${value}</h2><small>${note}</small></article>`; }
  const inDateRange = value => { const day = String(value || '').slice(0,10); return (!state.dateFrom || day >= state.dateFrom) && (!state.dateTo || day <= state.dateTo); };
  function withMonthHeaders(items,rows,colspan){const output=[];let last='';items.forEach((item,index)=>{const day=transactionDay(item);const date=day?new Date(`${day}T12:00:00`):null;const key=!date||Number.isNaN(date.getTime())?'Unknown':`${date.getFullYear()}-${date.getMonth()}`;if(key!==last){last=key;const label=key==='Unknown'?'Date unavailable':new Intl.DateTimeFormat('en-NG',{month:'long',year:'numeric'}).format(date);output.push(`<tr class="month-group-row"><td colspan="${colspan}">${esc(label)}</td></tr>`);}output.push(rows[index]);});return output;}
  function dateFilterBar(){ return `<form class="date-filter-bar" id="dateFilterForm"><label>From<input type="date" name="dateFrom" value="${esc(state.dateFrom)}"></label><label>To<input type="date" name="dateTo" value="${esc(state.dateTo)}"></label><button class="outline-button" type="submit">Apply dates</button><button class="text-button" type="button" data-action="clear-date-filter">Clear</button></form>`; }
  function table(headers, rows, emptyTitle, emptyText) { return rows.length ? `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : empty(emptyTitle, emptyText); }
  function compactTable(headers, rows, emptyTitle, emptyText, key) { if(!rows.length)return empty(emptyTitle,emptyText); let shown=0;const marked=rows.map(row=>{const isGroup=row.includes('month-group-row');if(!isGroup)shown++;return shown>4?row.replace('<tr>','<tr class="compact-hidden" hidden>'):row;});const hiddenCount=Math.max(0,rows.filter(row=>!row.includes('month-group-row')).length-4);return table(headers,marked,emptyTitle,emptyText)+(hiddenCount?`<div class="compact-controls"><button class="text-button" type="button" data-action="toggle-list" data-list="${key}" aria-expanded="false">View all (${hiddenCount+4})</button></div>`:''); }
  function overview() {
    const sales = total(state.orders,'amount'), received = total(state.payments.filter(isFinancialPayment),'amount'), pending = state.orders.filter(o=>!['paid','cancelled'].includes(o.status)).length;
    const linkedPaid = state.payments.filter(p=>p.orderId&&isFinancialPayment(p)).reduce((s,p)=>s+p.amount,0);
    const unlinked = state.payments.filter(p=>!p.orderId&&!p.parentPaymentId&&!p.isSplitParent&&p.status!=='reversed').length;
    const recent = [...state.orders].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,5);
    return pageHead('BUSINESS OVERVIEW','Welcome to WELLCOME.', 'Your business operations, connected in one place.', '<button class="primary-button" data-action="new-order">+ Create an order</button>') +
      `<div class="metrics-grid">${metric('Total orders value',money(sales),'Value of all recorded orders')}${metric('Payments recorded',money(received),'Payment records entered')}${metric('Outstanding orders',pending,'Orders awaiting payment')}${metric('Unlinked payments',unlinked,'Payments not linked to an order')}</div>
      <div class="content-grid"><section class="panel"><div class="panel-heading"><div><h3>Recent orders</h3><p>Your latest customer orders</p></div><button class="text-button" data-view="orders">View all</button></div>${recent.length?`<div class="activity-list">${recent.map(o=>`<div class="activity-item"><div><strong>${esc(o.customer)}</strong><small>${esc(o.description)} · ${displayTransactionDate(o)}</small>${statusPill(o.status)}</div><span class="activity-amount">${money(o.amount)}</span></div>`).join('')}</div>`:empty('No orders yet','Create your first order to begin building your business records.')}</section>
      <section class="panel intelligence-panel"><div class="panel-heading"><div><span class="ai-label">WELLCOME INTELLIGENCE</span><h3>Your business snapshot</h3></div><span class="ai-icon">✦</span></div><p>This snapshot is calculated from records saved in this browser.</p><div class="snapshot"><div><span>Recorded customers</span><strong>${customerNames().length}</strong></div><div><span>Recorded expenses</span><strong>${money(total(state.expenses,'amount'))}</strong></div><div><span>Payments linked to orders</span><strong>${money(linkedPaid)}</strong></div></div><button class="secondary-button" data-view="intelligence">Explore intelligence</button></section></div>`;
  }
  function ordersPage() {
    const filteredOrders=[...state.orders].filter(o=>inDateRange(transactionDay(o))).sort((a,b)=>transactionDay(b).localeCompare(transactionDay(a)) || b.createdAt.localeCompare(a.createdAt));
    const rows = filteredOrders.map(o=>{
      const balance = outstandingForOrder(o);
      const received = Math.max(0, Number(o.amount || 0) - balance);
      return `<tr><td><strong>${esc(o.customer)}</strong><small class="cell-sub">${esc(o.description)}</small></td><td>${money(o.amount)}</td><td>${money(received)}</td><td><strong>${money(balance)}</strong></td><td>${statusPill(o.status)}</td><td>${displayTransactionDate(o)}</td><td><button class="small-button" data-action="pay-order" data-id="${esc(o.id)}" ${balance<=0?'disabled':''}>Record payment</button> <details class="record-menu"><summary aria-label="Order actions">⋮</summary><div><button data-action="show-order-history" data-id="${esc(o.id)}">View history</button><button data-action="delete-order" data-id="${esc(o.id)}">Delete order</button></div></details></td></tr>`;
    });
    const groupedRows=withMonthHeaders(filteredOrders,rows,7);
    const outstanding = state.orders.reduce((sum,o)=>sum+outstandingForOrder(o),0);
    return pageHead('SALES MANAGEMENT','Orders','Track order value, money received and the remaining balance.', '<button class="primary-button" data-action="new-order">+ New order</button>') + dateFilterBar() +
      `<div class="metrics-grid two">${metric('Total order value',money(total(state.orders,'amount')),'Value of all recorded orders')}${metric('Outstanding balance',money(outstanding),'Amount customers still owe')}</div><section class="panel">${compactTable(['Customer / order','Order value','Received','Balance due','Status','Transaction date','Actions'],groupedRows,'No orders recorded','Create your first order to start tracking sales.','orders')}</section>`;
  }
  function paymentsPage() {
    const filteredPayments=[...state.payments].filter(p=>inDateRange(transactionDay(p))).sort((a,b)=>transactionDay(b).localeCompare(transactionDay(a)) || b.createdAt.localeCompare(a.createdAt));
    const rows = filteredPayments.map(p=>{
      const linkedOrder = state.orders.find(o=>o.id===p.orderId);
      const linkedCustomer = state.customers.find(c=>c.id===p.customerId);
      const payer = linkedOrder?.customer || linkedCustomer?.name || p.customer || 'Unallocated payment';
      const isParent=!!p.isSplitParent;
      const matchButton = !p.orderId && !isParent && !p.parentPaymentId && p.status!=='reversed' ? `<button class="small-button" data-action="match-payment" data-id="${esc(p.id)}">Match payment</button>` : '';
      const canSplit=!p.orderId&&!p.parentPaymentId&&p.status!=='reversed'&&(!isParent||Number(p.splitRemainder||0)>0);
      const splitButton = canSplit ? `<button class="small-button" data-action="split-payment" data-id="${esc(p.id)}">${isParent?'Split remainder':'Split payment'}</button>` : '';
      const allocationLabel=p.parentPaymentId?'Split allocation':isParent?`Original receipt · ${Number(p.allocatedAmount||0)>0?money(p.allocatedAmount)+' allocated':'Not allocated'}`:linkedOrder?esc(linkedOrder.description):linkedCustomer?`Customer · ${esc(linkedCustomer.name)}`:'Awaiting match';
      return `<tr><td><strong>${esc(payer)}</strong><small class="cell-sub">${esc(p.method || 'Manual record')}${p.reference?` · Ref ${esc(p.reference)}`:''}${p.parentPaymentId?' · From split transaction':''}</small></td><td>${money(p.amount)}</td><td>${p.status==='reversed'?'<span class="status pending">Reversed</span>':`<span class="status ${p.orderId?'paid':'pending'}">${allocationLabel}</span>`}</td><td>${displayTransactionDate(p)}</td><td>${p.status==='reversed'?'<span class="status pending">Reversed</span>':`${matchButton}${splitButton}<details class="record-menu"><summary aria-label="Payment actions">⋮</summary><div><button data-action="attach-payment-evidence" data-id="${esc(p.id)}">Attach evidence</button><button data-action="show-payment-history" data-id="${esc(p.id)}">View history</button>${!p.parentPaymentId?`<button data-action="delete-payment" data-id="${esc(p.id)}">Reverse payment</button>`:''}</div></details>`}</td></tr>`;
    });
    const groupedRows=withMonthHeaders(filteredPayments,rows,5);
    const outstanding = state.orders.reduce((sum,o)=>sum+outstandingForOrder(o),0);
    const linkedTotal = state.payments.filter(p=>p.orderId && isFinancialPayment(p)).reduce((sum,p)=>sum+Number(p.amount||0),0);
    const paymentEvidenceOptions=state.payments.filter(p=>p.status!=='reversed'&&inDateRange(transactionDay(p))).map(p=>`<option value="${esc(p.id)}">${esc(p.customer)} — ${money(p.amount)} · ${displayTransactionDate(p)}</option>`).join('');
    return pageHead('MONEY IN','Payments','Capture incoming money first, then match it to the right customer or order.', '<button class="secondary-button" data-action="new-payment">+ Record payment</button> <button class="primary-button" data-action="new-incoming-payment">+ Add incoming payment</button>') + dateFilterBar() +
      `<div class="metrics-grid">${metric('Total recorded',money(total(state.payments.filter(isFinancialPayment),'amount')),'Active payment entries')}${metric('Matched to orders',money(linkedTotal),'Payments connected to orders')}${metric('Outstanding balance',money(outstanding),'Amount still due')}${metric('Awaiting match',state.payments.filter(p=>!p.orderId&&!p.customerId&&!p.isSplitParent&&!p.parentPaymentId&&p.status!=='reversed').length,'Incoming payments not yet allocated')}</div><section class="panel"><div class="panel-heading"><div><h3>Attach payment evidence</h3><p>Attach a receipt or supporting document directly to the payment it belongs to.</p></div></div><form id="paymentEvidenceForm" class="payment-evidence-form"><label>Payment<select name="paymentId" required><option value="">Choose a payment</option>${paymentEvidenceOptions}</select></label><label>Receipt, photo or evidence image<input name="paymentFile" type="file" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx,.csv" required></label><button class="primary-button" type="submit">Upload payment evidence</button></form></section><section class="panel"><div class="panel-heading"><div><h3>Incoming payments &amp; payment history</h3><p>Unmatched payments stay here until you connect them to a customer or order. Matching to an order updates its balance.</p></div></div>${compactTable(['Customer / payer','Amount received','Allocation','Transaction date','Actions'],groupedRows,'No payments recorded','Add an incoming payment when money reaches your business.','payments')}</section>`;
  }
  function customersPage() {
    const names = new Map();
    state.customers.forEach(c => names.set(c.name.trim().toLowerCase(), { ...c, orders: 0, value: 0, last: '' }));
    state.orders.forEach(o => { const key=o.customer.trim().toLowerCase(); const c=names.get(key) || {id:'',name:o.customer,email:'',phone:'',notes:'',createdAt:o.createdAt,orders:0,value:0,last:''}; c.orders++; c.value+=Number(o.amount||0); if(!c.last||o.createdAt>c.last)c.last=o.createdAt; names.set(key,c); });
    const customers=[...names.values()].sort((a,b)=>a.name.localeCompare(b.name));
    const rows=customers.map(c=>`<tr><td><strong>${esc(c.name)}</strong><small class="cell-sub">${esc(c.email||c.phone||'No contact details')}</small></td><td>${c.orders}</td><td>${money(c.value)}</td><td>${c.last?new Date(c.last).toLocaleDateString():'—'}</td><td>${c.id?`<details class="record-menu"><summary aria-label="Customer actions">⋮</summary><div><button data-action="edit-customer" data-id="${esc(c.id)}">Edit customer</button><button data-action="delete-customer" data-id="${esc(c.id)}">Delete customer</button></div></details>`:'<span class="muted">From order</span>'}</td></tr>`);
    return pageHead('CUSTOMER RELATIONSHIPS','Customers','Keep customer contact details and see their order history at a glance.','<button class="primary-button" data-action="new-customer">+ Add customer</button>') + `<div class="metrics-grid two">${metric('Customers',customers.length,'Saved profiles and customers from orders')}${metric('Customer order value',money(total(state.orders,'amount')),'Total value of recorded orders')}</div><section class="panel">${table(['Customer','Orders','Total order value','Last order','Actions'],rows,'No customers yet','Add your first customer using the button above.')}</section>`;
  }
  function expensesPage() { const filteredExpenses=[...state.expenses].filter(e=>inDateRange(transactionDay(e))).sort((a,b)=>transactionDay(b).localeCompare(transactionDay(a)) || b.createdAt.localeCompare(a.createdAt)); const rows=filteredExpenses.map(e=>`<tr><td><strong>${esc(e.title)}</strong><small class="cell-sub">${esc(e.category)}</small></td><td>${money(e.amount)}</td><td>${displayTransactionDate(e)}</td><td><details class="record-menu"><summary aria-label="Expense actions">⋮</summary><div><button data-action="delete-expense" data-id="${esc(e.id)}">Delete expense</button></div></details></td></tr>`); const groupedRows=withMonthHeaders(filteredExpenses,rows,4);
    return pageHead('COST MANAGEMENT','Expenses','Record operating costs to understand where business money goes.', '<button class="primary-button" data-action="new-expense">+ Add expense</button>') + dateFilterBar() + `<div class="metrics-grid two">${metric('Total expenses',money(total(state.expenses,'amount')),'All recorded expenses')}${metric('Expense entries',state.expenses.length,'Records in this workspace')}</div><section class="panel">${table(['Expense','Amount','Transaction date','Actions'],groupedRows,'No expenses recorded','Add your first business expense to start tracking costs.')}</section>`; }
  function auditTrailPage() {
    const events = state.auditEvents || [];
    const fieldLabel = key => ({name:'Name',amount:'Amount',customer_name:'Customer',customer:'Customer',description:'Description',title:'Title',status:'Status',email:'Email',phone:'Phone',transaction_date:'Transaction date',due_date:'Due date',payment_method:'Payment method',reference:'Reference'}[key] || key.replaceAll('_',' ').replace(/\b\w/g, c => c.toUpperCase()));
    const valueText = (key, value) => {
      if (value === null || value === undefined || value === '') return 'Not provided';
      if (key === 'amount' && Number.isFinite(Number(value))) return money(value);
      if (typeof value === 'object') return Object.values(value).join(', ') || '—';
      return String(value);
    };
    const recordLabel = String(events[0]?.record_type || 'business').replaceAll('_',' ');
    const rows = events.map(event => {
      const stamp = event.occurred_at || event.recorded_at;
      const payload = event.event_payload || {};
      const before = payload.before && Object.keys(payload.before).length ? payload.before : null;
      const after = payload.after && Object.keys(payload.after).length ? payload.after : null;
      const kind = String(event.record_type || 'business record').replaceAll('_',' ');
      const action = String(event.event_type || 'changed').replaceAll('_',' ');
      const actionTitle = action.charAt(0).toUpperCase() + action.slice(1);
      const title = `${kind.charAt(0).toUpperCase() + kind.slice(1)} ${action}`;
      let summary = 'A business record was updated.';
      if (action === 'created') {
        const fields = after || {};
        const primary = fields.name || fields.title || fields.description || fields.customer_name;
        summary = primary ? `Added ${kind}: “${String(primary)}”.` : `A new ${kind} was added.`;
      } else if (action === 'deleted') {
        const fields = before || {};
        const primary = fields.name || fields.title || fields.description || fields.customer_name;
        summary = primary ? `Removed ${kind}: “${String(primary)}”.` : `A ${kind} record was removed.`;
      } else if (before && after) {
        const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
        if (changed.length) {
          const key = changed[0];
          summary = changed.length === 1
            ? `${fieldLabel(key)} changed from “${valueText(key,before[key])}” to “${valueText(key,after[key])}”.`
            : `${changed.length} details were updated, including ${fieldLabel(key).toLowerCase()}.`;
        }
      }
      const changes = before && after ? [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key])) : [];
      const details = changes.length ? `<details class="audit-change-details"><summary>See what changed</summary><div class="audit-friendly-changes">${changes.map(key => `<div class="audit-friendly-change"><strong>${esc(fieldLabel(key))}</strong><span class="audit-old-value">${esc(valueText(key,before[key]))}</span><span class="audit-change-arrow" aria-hidden="true">→</span><span class="audit-new-value">${esc(valueText(key,after[key]))}</span></div>`).join('')}</div></details>` : '';
      const actor = event.actor_id ? 'A workspace member' : 'WELLCOME system';
      return `<article class="audit-event"><div class="audit-event-marker" aria-hidden="true"></div><div class="audit-event-main"><div class="audit-event-top"><div class="audit-event-title"><strong>${esc(title)}</strong><span class="audit-event-type">${esc(actionTitle)}</span></div><time>${esc(stamp ? exactTimestamp(stamp) : 'Time unavailable')}</time></div><p>${esc(summary)}</p><div class="audit-event-meta"><span>${esc(actor)}</span></div>${details}</div></article>`;
    }).join('');
    return pageHead('BUSINESS CONTROL','Activity history','A clear record of important changes made in your business workspace.', '<button class="outline-button" type="button" data-action="refresh-audit">Refresh activity</button>') +
      `<section class="panel audit-panel"><div class="panel-heading"><div><h3>Recent business activity</h3><p>See what changed, when it happened and who made the change.</p></div><span class="ai-label">ACTIVITY LOG</span></div>${state.auditLoading ? '<p class="muted">Loading business activity…</p>' : state.auditError ? `<div class="empty-state"><h3>Activity history could not be loaded</h3><p>${esc(state.auditError)}</p><button class="outline-button" type="button" data-action="refresh-audit">Try again</button></div>` : events.length ? `<div class="audit-event-list">${rows}</div><p class="muted audit-footnote">Showing the latest ${events.length} activities. New changes are recorded automatically.</p>` : '<div class="empty-state"><h3>No activity yet</h3><p>When you add or update customers, orders, payments or expenses, the activity will appear here.</p></div>'}</section>`;
  }

  async function loadAuditTrail() {
    if (state.auditLoading) return;
    if (!window.WELLCOME_CLOUD?.ready || !window.WELLCOME_CLOUD?.loadAuditEvents) {
      state.auditError = 'The signed-in business cloud connection is not ready yet.';
      render();
      return;
    }
    state.auditLoading = true; state.auditError = ''; render();
    try { state.auditEvents = await window.WELLCOME_CLOUD.loadAuditEvents(100); }
    catch (error) { state.auditError = error.message || 'Could not load audit history.'; }
    finally { state.auditLoading = false; render(); }
  }

  function showAnalysisProgress(message = 'Preparing document…', percent = null) {
    let panel = document.getElementById('wellcomeAnalysisProgress');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'wellcomeAnalysisProgress';
      panel.setAttribute('role', 'status');
      panel.setAttribute('aria-live', 'polite');
      panel.className = 'wellcome-analysis-overlay';
      panel.innerHTML = '<div class="wellcome-analysis-card"><div class="wellcome-analysis-title">Analysing your document</div><p id="wellcomeAnalysisMessage">Preparing document…</p><div class="wellcome-analysis-track"><div id="wellcomeAnalysisBar"></div></div><p class="wellcome-analysis-footnote">Processing on this device. First-time scanned-document OCR can take longer while the free OCR engine loads.</p><button type="button" class="outline-button wellcome-analysis-cancel" data-action="cancel-analysis">Cancel analysis</button></div>';
      document.body.append(panel);
    }
    const messageNode = panel.querySelector('#wellcomeAnalysisMessage');
    const bar = panel.querySelector('#wellcomeAnalysisBar');
    if (messageNode) messageNode.textContent = message;
    if (bar && Number.isFinite(percent)) bar.style.width = `${Math.max(4, Math.min(100, percent))}%`;
  }
  function hideAnalysisProgress() { document.getElementById('wellcomeAnalysisProgress')?.remove(); }
  async function analyseEvidenceDocument(documentId) {
    const item = state.evidence.find(x => x.id === documentId);
    if (!item?.storagePath) { toast('Upload this document to private cloud storage before analysing it.'); return; }
    if (!window.WELLCOME_CLOUD?.ready || !window.WELLCOME_DOCUMENT_INTELLIGENCE) { toast('Sign in to your business workspace before analysing documents.'); return; }
    if (activeAnalysisControl) { toast('A document is already being analysed.'); return; }
    const control = { cancelled:false, worker:null, pdfTask:null, saving:false, cancel() {
      if (this.saving || this.cancelled) return;
      this.cancelled = true;
      // Close the progress panel right away; stopping the worker happens in the background.
      hideAnalysisProgress();
      toast('Document analysis cancelled.');
      if (activeAnalysisControl === this) activeAnalysisControl = null;
      if (this.rejectCancel) this.rejectCancel();
      if (this.worker) { const worker=this.worker; this.worker=null; Promise.resolve(window.WELLCOME_DOCUMENT_INTELLIGENCE.cancelWorker?.(worker) || worker.terminate()).catch(()=>{}); }
      if (this.pdfTask) { try { this.pdfTask.destroy(); } catch (_) {} }
    }};
    activeAnalysisControl = control;
    showAnalysisProgress('Retrieving the original file from your private workspace…', 8);
    try {
      const cancelPromise = new Promise((_, reject) => { control.rejectCancel = () => { const e = new Error('Document analysis cancelled.'); e.name = 'AbortError'; reject(e); }; });
      const analysisWork = window.WELLCOME_DOCUMENT_INTELLIGENCE.analyse(item, progress => {
        if (control.cancelled) return;
        if (typeof progress === 'string') { showAnalysisProgress(progress, null); return; }
        if (progress?.status) {
          const pct = Number.isFinite(progress.progress) ? Math.round(progress.progress * 100) : null;
          showAnalysisProgress(progress.status === 'recognizing text' ? `Reading document on this device…${pct === null ? '' : ` ${pct}%`}` : `Processing: ${progress.status}`, pct);
        }
      }, control);
      analysisWork.catch(() => {});
      const x = await Promise.race([analysisWork, cancelPromise]);
      if (control.cancelled) { const e=new Error('Document analysis cancelled.');e.name='AbortError';throw e; }
      control.saving = true;
      const cancelButton=document.querySelector('#wellcomeAnalysisProgress [data-action="cancel-analysis"]');
      if(cancelButton){cancelButton.disabled=true;cancelButton.textContent='Saving results…';}
      showAnalysisProgress('Saving extracted details to your business workspace…', 96);
      const value = v => v === null || v === undefined || v === '' ? 'Not detected' : String(v);
      const amount = v => v === null || v === undefined ? 'Not detected' : `${value(x.currency)} ${Number(v).toLocaleString('en-NG')}`;
      const fields = [
        ['Document type', value(x.document_type)], ['Issuer', value(x.issuer)], ['Recipient', value(x.recipient)],
        ['Document number', value(x.document_number)], ['Issue date', value(x.issue_date)], ['Due date', value(x.due_date)],
        ['Currency', value(x.currency)], ['Subtotal', amount(x.subtotal)], ['Tax', amount(x.tax)], ['Total', amount(x.total)],
        ['Amount paid', amount(x.amount_paid)], ['Balance due', amount(x.balance_due)], ['Payment reference', value(x.payment_reference)]
      ];
      const fieldRows = fields.map(([label,val]) => `<div class="extraction-field"><span>${esc(label)}</span><strong>${esc(val)}</strong></div>`).join('');
      const items = Array.isArray(x.line_items) ? x.line_items : [];
      const itemRows = items.length ? `<section class="extraction-section"><h3>Line items</h3><div class="extraction-line-items">${items.map(line=>`<div><strong>${esc(value(line.description))}</strong><span>Qty ${esc(value(line.quantity))} · Unit ${esc(amount(line.unit_price))} · Total ${esc(amount(line.line_total))}</span></div>`).join('')}</div></section>` : '';
      const warnings = Array.isArray(x.warnings) && x.warnings.length ? `<details class="extraction-review"><summary>Review notes <span>${x.warnings.length}</span></summary><ul>${x.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>` : '';
      item.extractedData = x;
      item.extractionProcessedAt = new Date().toISOString();
      try { localStorage.setItem(storageKey('evidence'), JSON.stringify(state.evidence)); } catch (_) {}
      const extractedText = x.extracted_text || 'No readable text was extracted.';
      const body = `<div class="extraction-result"><p class="extraction-status">${x.ai_assisted ? 'AI-assisted document analysis' : 'Manual OCR and rule-based analysis'} · Check extracted details against the original document</p><section class="extraction-section extraction-text-section"><div class="extraction-section-heading"><h3>Extracted document text</h3><button type="button" class="small-button" data-action="copy-extracted-text">Copy text</button></div><pre class="extracted-document-text">${esc(extractedText)}</pre></section>${itemRows}<details class="extraction-meta"><summary>Document details <span>${fields.length} fields</span></summary><div class="extraction-field-grid">${fieldRows}</div></details>${warnings}</div>`;
      hideAnalysisProgress();
      toast('Document analysis completed. Review the extracted text and details.');
      openModal('Document analysis', body, 'Close', () => true);
    } catch (error) {
      if (error?.name === 'AbortError' || control.cancelled) { /* already closed and announced by cancel() */ }
      else { hideAnalysisProgress(); console.error('WELLCOME local document extraction failed:', error); toast(error?.message || 'Could not extract this document.'); }
    } finally { if (activeAnalysisControl === control) activeAnalysisControl = null; }
  }

  function evidenceRecordOptions(type) {
    if (type === 'order') return state.orders.filter(x => x.status !== 'cancelled').map(x => ({ id:x.id, label:`Order · ${x.customer || 'Customer'} — ${x.description || 'Order'} (${money(x.amount)})` }));
    if (type === 'payment') return state.payments.filter(x => x.status !== 'reversed').map(x => ({ id:x.id, label:`Payment · ${x.customer || 'Customer'} — ${money(x.amount)}` }));
    return state.expenses.map(x => ({ id:x.id, label:`Expense · ${x.title} (${money(x.amount)})` }));
  }
  function evidenceTarget(item) {
    if (item.linkType === 'order') { const x=state.orders.find(r=>r.id===item.linkId); return x ? `Order · ${x.customer} — ${x.description}` : 'Order record unavailable'; }
    if (item.linkType === 'payment') { const x=state.payments.find(r=>r.id===item.linkId); return x ? `Payment · ${x.customer} — ${money(x.amount)}` : 'Payment record unavailable'; }
    if (item.linkType === 'expense') { const x=state.expenses.find(r=>r.id===item.linkId); return x ? `Expense · ${x.title}` : 'Expense record unavailable'; }
    return 'Not linked';
  }
  function suggestEvidenceMatch(item) {
    if (item.linkId || !item.extractedData) return null;
    const x=item.extractedData, amount=Number(x.total ?? x.amount_paid ?? NaN);
    const norm=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const issuer=norm(x.issuer), recipient=norm(x.recipient);
    let type = item.category==='Invoice' || item.category==='Purchase order' ? 'order' : item.category==='Receipt' ? 'payment' : item.category==='Expense receipt' ? 'expense' : null;
    if (!type) return null;
    const candidates=evidenceRecordOptions(type).map(option=>{
      const record=(type==='order'?state.orders:type==='payment'?state.payments:state.expenses).find(r=>r.id===option.id);
      const targetName=norm(type==='expense'?record.title:record.customer);
      const recordAmount=Number(record.amount||0);
      const amountMatch=Number.isFinite(amount)&&amount>0&&Math.abs(amount-recordAmount)<=Math.max(1,recordAmount*.01);
      const nameMatch=!!targetName&&[issuer,recipient].some(name=>name && (name.includes(targetName)||targetName.includes(name)));
      const score=(amountMatch?0.68:0)+(nameMatch?0.32:0);
      return {...option,score,amountMatch,nameMatch,recordAmount};
    }).sort((a,b)=>b.score-a.score);
    const best=candidates[0];
    return best && best.score>=0.32 ? {type,...best} : null;
  }
  function openEvidenceLink(item) {
    const inferred = suggestEvidenceMatch(item);
    const types=['order','payment','expense'];
    const preferred=inferred?.type || (item.category==='Receipt'?'payment':item.category==='Expense receipt'?'expense':'order');
    const options=types.map(type=>`<optgroup label="${type[0].toUpperCase()+type.slice(1)}s">${evidenceRecordOptions(type).map(o=>`<option value="${type}:${esc(o.id)}" ${type===preferred&&inferred?.id===o.id?'selected':''}>${esc(o.label)}</option>`).join('')}</optgroup>`).join('');
    const suggestion=inferred?`<p class="evidence-match-hint">Suggested match: <strong>${esc(inferred.label)}</strong><br>${inferred.amountMatch?'Amount matches within 1%. ':''}${inferred.nameMatch?'A name appears consistent. ':''}Please confirm against the original document.</p>`:'<p class="muted">Choose the business record this document supports. No automatic link will be made.</p>';
    openModal('Connect evidence to a record',`${suggestion}<label>Business record<select name="evidenceTarget" required><option value="">Choose a record</option>${options}</select></label>`, 'Connect evidence', data=>{
      const [type,recordId]=String(data.evidenceTarget||'').split(':');
      if(!types.includes(type)||!recordId){toast('Choose a valid record.');return false;}
      const save=async()=>{try{const link=window.WELLCOME_CLOUD?.ready?await window.WELLCOME_CLOUD.updateEvidenceLink(item,type,recordId):{linkType:type,linkId:recordId};Object.assign(item,link);try{localStorage.setItem(storageKey('evidence'),JSON.stringify(state.evidence));}catch(_){};$('#activeDialog')?.close();$('#activeDialog')?.remove();render();toast('Evidence connected to the selected record.');}catch(err){toast(err.message||'Could not connect this evidence.');}};
      save();return false;
    });
  }
  function evidenceGraphSection(docs) {
    const nodes=[];
    state.orders.filter(o=>o.status!=='cancelled').forEach(o=>{
      const linked=docs.filter(d=>d.linkType==='order'&&d.linkId===o.id);
      nodes.push({kind:'Order',title:`${o.customer} · ${o.description}`,amount:o.amount,linked,sub:`${state.payments.filter(p=>p.orderId===o.id&&p.status!=='reversed').length} linked payment record(s)`});
    });
    state.payments.filter(p=>p.status!=='reversed').forEach(p=>{
      const linked=docs.filter(d=>d.linkType==='payment'&&d.linkId===p.id);
      const order=state.orders.find(o=>o.id===p.orderId);
      nodes.push({kind:'Payment',title:p.customer||'Unknown payer',amount:p.amount,linked,sub:order?`Order: ${order.description}`:'Not connected to an order'});
    });
    state.expenses.forEach(e=>{
      const linked=docs.filter(d=>d.linkType==='expense'&&d.linkId===e.id);
      nodes.push({kind:'Expense',title:e.title,amount:e.amount,linked,sub:e.category||'Business expense'});
    });
    if(!nodes.length)return empty('No transaction records yet','Add an order, payment or expense to begin building the evidence map.');
    const linkedCount=nodes.reduce((sum,n)=>sum+n.linked.length,0);
    const missingCount=nodes.filter(n=>!n.linked.length).length;
    const cards=nodes.map(n=>`<article class="evidence-map-row ${n.linked.length?'has-evidence':'missing-evidence'}">
      <div class="evidence-map-record">
        <span class="evidence-node-type">${esc(n.kind)}</span>
        <strong>${esc(n.title)}</strong>
        <b>${money(n.amount)}</b>
        <small>${esc(n.sub)}</small>
      </div>
      <div class="evidence-map-connector" aria-hidden="true"><span></span><small>${n.linked.length?`${n.linked.length} linked`:'Evidence missing'}</small></div>
      <div class="evidence-map-documents">
        ${n.linked.length?n.linked.map(d=>`<button type="button" class="evidence-map-document" data-action="view-evidence" data-id="${esc(d.id)}"><span>${esc(d.category)}</span><strong>${esc(d.name)}</strong><small>Open document and history <span aria-hidden="true">↗</span></small></button>`).join(''):`<div class="evidence-map-missing"><strong>No supporting document linked</strong><small>This is an attachment gap, not proof that payment or delivery did not happen.</small></div>`}
      </div>
    </article>`).join('');
    return `<div class="evidence-map-overview">
      <div class="evidence-map-stat"><strong>${nodes.length}</strong><span>Business records</span></div>
      <div class="evidence-map-stat"><strong>${linkedCount}</strong><span>Evidence links</span></div>
      <div class="evidence-map-stat is-warning"><strong>${missingCount}</strong><span>Records with no linked file</span></div>
    </div>
    <div class="evidence-map-legend"><span><i class="map-dot map-record-dot"></i>Business record</span><span><i class="map-dot map-document-dot"></i>Linked evidence</span><span><i class="map-dot map-missing-dot"></i>Missing attachment</span></div>
    <div class="evidence-map-list">${cards}</div>`;
  }

  function evidenceAmountChecks(docs) {
    const checks=docs.filter(d=>d.linkId&&d.extractedData&&Number(d.extractedData.total)>0).map(d=>{
      const record=d.linkType==='order'?state.orders.find(x=>x.id===d.linkId):d.linkType==='payment'?state.payments.find(x=>x.id===d.linkId):d.linkType==='expense'?state.expenses.find(x=>x.id===d.linkId):null;
      if(!record)return null;
      const extracted=Number(d.extractedData.total), recorded=Number(record.amount||0), difference=extracted-recorded;
      const matches=Math.abs(difference)<=Math.max(1,recorded*.01);
      return {doc:d,record,extracted,recorded,difference,matches};
    }).filter(Boolean);
    if(!checks.length)return '<p class="muted">Amount comparisons will appear after a linked document has been analysed and a total is detected.</p>';
    return checks.map(c=>`<div class="evidence-amount-check"><div><strong>${esc(c.doc.name)}</strong><small>${esc(c.doc.category)} ↔ ${esc(c.doc.linkType)} record</small></div><div><span>Document</span><b>${money(c.extracted)}</b></div><div><span>Record</span><b>${money(c.recorded)}</b></div><div class="evidence-amount-status ${c.matches?'is-match':'is-mismatch'}"><strong>${c.matches?'Amounts consistent':'Amount difference'}</strong><small>${c.matches?'Within ₦1 or 1% tolerance':`${c.difference>0?'Document higher by ':'Document lower by '}${money(Math.abs(c.difference))}`}</small></div></div>`).join('');
  }
  function evidencePage() {
    const docs=[...state.evidence].filter(d=>inDateRange(transactionDay(d))).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
    const linked=docs.filter(x=>x.linkId).length;
    const docsForOrder=order=>docs.filter(d=>
      (d.linkType==='order'&&d.linkId===order.id) ||
      (d.linkType==='payment'&&state.payments.some(p=>p.id===d.linkId&&p.orderId===order.id))
    );
    const orderEvidence=state.orders.filter(o=>o.status!=='cancelled'&&inDateRange(transactionDay(o))).map(order=>{
      const attached=docsForOrder(order);
      const categories=new Set(attached.map(d=>d.category));
      const missing=[];
      if(!categories.has('Invoice')) missing.push('Invoice');
      // A payment receipt is expected only after a payment has actually been recorded.
      // Payment receipts are checked against individual payment records in the Payments section.
      return {order,attached,missing};
    });
    const orderGaps=orderEvidence.filter(x=>x.missing.length);
    const expenseEvidence=state.expenses.filter(e=>inDateRange(transactionDay(e))).map(expense=>{
      const attached=docs.filter(d=>d.linkType==='expense'&&d.linkId===expense.id);
      const hasReceipt=attached.some(d=>['Expense receipt','Receipt'].includes(d.category));
      return {expense,attached,missing:hasReceipt?[]:['Expense receipt']};
    });
    const expenseGaps=expenseEvidence.filter(x=>x.missing.length);
    const paymentGaps=state.payments.filter(p=>p.status!=='reversed'&&inDateRange(transactionDay(p))&&!docs.some(d=>d.linkType==='payment'&&d.linkId===p.id&&['Receipt','Expense receipt'].includes(d.category)));
    const totalGaps=orderGaps.length+expenseGaps.length+paymentGaps.length;
    const rows=docs.map(d=>`<tr><td><strong>${esc(d.name)}</strong><small class="cell-sub">${esc(d.mimeType||'File')} · ${(d.size/1024/1024).toFixed(2)} MB</small></td><td>${esc(d.category)}</td><td>${esc(evidenceLinkLabel(d))}</td><td>${displayTransactionDate(d)}</td><td><button class="small-button" data-action="analyse-evidence" data-id="${esc(d.id)}" ${d.storagePath?'':'disabled title="Upload this file to private cloud storage first"'}>Analyse document</button><button class="small-button" data-action="view-evidence" data-id="${esc(d.id)}">View document &amp; history</button>${d.linkId?'':`<button class="small-button" data-action="link-evidence" data-id="${esc(d.id)}">Connect</button>`}<button class="small-button danger-text" data-action="delete-evidence" data-id="${esc(d.id)}">Remove</button></td></tr>`); const groupedDocRows=withMonthHeaders(docs,rows,5);
    const orderGapRows=orderGaps.map(({order,attached,missing})=>`<tr><td><strong>${esc(order.customer)}</strong><small class="cell-sub">${esc(order.description)}</small></td><td>${money(order.amount)}</td><td>${attached.length} file(s)</td><td><span class="status pending">Missing: ${missing.join(', ')}</span></td><td><button class="small-button" data-action="attach-evidence" data-kind="order" data-id="${esc(order.id)}">Attach evidence</button></td></tr>`);
    const expenseGapRows=expenseGaps.map(({expense,attached,missing})=>`<tr><td><strong>${esc(expense.title)}</strong><small class="cell-sub">Expense record</small></td><td>${money(expense.amount)}</td><td>${attached.length} file(s)</td><td><span class="status pending">Missing: ${missing.join(', ')}</span></td><td><button class="small-button" data-action="attach-evidence" data-kind="expense" data-id="${esc(expense.id)}">Attach evidence</button></td></tr>`);
    const paymentGapRows=paymentGaps.map(p=>`<tr><td><strong>${esc(p.customer||'Unknown payer')}</strong><small class="cell-sub">Payment record</small></td><td>${money(p.amount)}</td><td>${displayTransactionDate(p)}</td><td><span class="status pending">Missing payment receipt</span></td><td><button class="small-button" data-action="attach-payment-evidence" data-id="${esc(p.id)}">Attach receipt</button></td></tr>`);
    const orderOptions=state.orders.map(o=>`<option value="order:${esc(o.id)}">Order · ${esc(o.customer)} — ${esc(o.description)}</option>`).join('');
    const expenseOptions=state.expenses.map(e=>`<option value="expense:${esc(e.id)}">Expense · ${esc(e.title)} — ${money(e.amount)}</option>`).join('');
    return pageHead('TRANSACTION EVIDENCE','Evidence centre','Connect business documents to transactions and review supporting-record gaps.','')+dateFilterBar()+
      `<div class="metrics-grid">${metric('Documents stored',docs.length,'Files in this business workspace')}${metric('Linked documents',linked,'Connected to a business record')}${metric('Unlinked documents',docs.length-linked,'Files awaiting a transaction link')}${metric('Records needing evidence',totalGaps,'Invoice, payment receipt or expense receipt missing')}</div>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Add transaction evidence</h3><p>Upload an invoice, purchase order or other unlinked document. Attach payment receipts from the Payments section. Files are stored privately in this business workspace.</p></div><span class="ai-label">EVIDENCE WORKSPACE</span></div><form id="evidenceUploadForm" class="evidence-upload-form"><label>Choose a document or receipt image<input name="evidenceFile" type="file" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx,.csv" required></label><label>Document type<select name="category" required>${evidenceCategories.map(c=>`<option value="${c}">${c}</option>`).join('')}</select></label><label>Link to a record<select name="linkTarget"><option value="">Keep unlinked</option><optgroup label="Orders">${orderOptions}</optgroup><optgroup label="Expenses">${expenseOptions}</optgroup></select></label><button class="primary-button" type="submit">Upload and attach</button><p class="muted evidence-hint">Maximum file size: 15 MB. Supported files: PDF, images, Word, Excel and CSV. After upload, select Analyse document to extract text locally on this device. Results are suggestions and must be checked against the original. Supported for PDF and common image files.</p></form></section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Business evidence map</h3><p>See how orders, payments and expenses connect to their supporting documents. Connections are based on records you linked, not bank verification.</p></div><span class="ai-label">CONNECTED RECORDS</span></div>${evidenceGraphSection(docs)}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Suggested document matches</h3><p>Local extraction can suggest a possible record using document amount and party names. Review every suggestion before connecting it.</p></div></div>${docs.filter(d=>!d.linkId&&d.extractedData).map(d=>{const m=suggestEvidenceMatch(d);return m?`<div class="evidence-suggestion"><div><strong>${esc(d.name)}</strong><small>${esc(d.category)} · Suggested ${esc(m.type)} match</small><p>${esc(m.label)}${m.amountMatch?' · Amount match':''}${m.nameMatch?' · Name match':''}</p></div><button type="button" class="small-button" data-action="link-evidence" data-id="${esc(d.id)}">Review &amp; connect</button></div>`:''}).filter(Boolean).join('')||'<p class="muted">No document matches are ready. Analyse an unlinked invoice, receipt or expense receipt to generate suggestions.</p>'}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Document-to-record amount checks</h3><p>Compare extracted document totals with the amount recorded in the linked order, payment or expense. Differences are review flags, not proof of fraud or settlement.</p></div></div>${evidenceAmountChecks(docs)}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Order evidence gaps</h3><p>An invoice is expected for each active order. A payment receipt is expected only when a payment has been recorded.</p></div></div>${table(['Order','Order value','Attached files','Missing evidence','Action'],orderGapRows,'No order evidence gaps','All active orders have the expected invoice and, where applicable, payment receipt attached.')}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Payment evidence gaps</h3><p>Only recorded payments are expected to have a supporting receipt.</p></div></div>${table(['Payer','Amount','Date','Missing evidence','Action'],paymentGapRows,'No payment evidence gaps','Every recorded payment has a receipt attached.')}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Expense evidence gaps</h3><p>Review expenses that do not yet have a supporting expense receipt.</p></div></div>${table(['Expense','Amount','Attached files','Missing evidence','Action'],expenseGapRows,'No expense evidence gaps','Every recorded expense has a receipt attached, or there are no expenses.')}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Document register</h3><p>A record of files added to this workspace.</p></div></div>${compactTable(['Document','Type','Linked record','Added','Actions'],groupedDocRows,'No documents uploaded yet','Add an invoice, receipt, purchase order, contract or other business document above.','evidence')}</section>`+
      `<p class="notice">Evidence files are securely stored in private Supabase cloud storage for this business workspace. Business records—including customers, orders, payments, expenses, business profile information, and AI conversation history—are also cloud-synchronised and accessible across multiple devices. These features have been implemented and tested. This cloud infrastructure is separate from UGREEN NAS integration. Evidence checks identify missing attachments only; they do not establish non-payment, document authenticity, or legal validity.</p>`;
  }


  // Bank statement review is read-only. The dedicated module performs parsing,
  // validation and one-to-one candidate allocation; no records are posted.
  function parseBankCsv(text) {
    const engine = window.WELLCOME_FINANCE_INTELLIGENCE;
    if (!engine) throw new Error('Financial review module did not load. Refresh and try again.');
    return engine.parseStatement(text);
  }
  function csvSafe(value) {
    let text = String(value ?? '');
    if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }
  function downloadBankReview() {
    if (!lastBankReview) { toast('Import a statement before exporting a review.'); return; }
    const header = ['Statement row','Date','Description','Reference','Amount','Direction','Review status','Matched workspace record','Date difference (days)'];
    const rows = lastBankReview.rows.map(row => [
      row.row, row.date, row.description, row.reference, row.amount.toFixed(2), row.direction,
      row.status === 'possible-match' ? 'Possible match — verify manually' : row.status === 'ambiguous' ? 'Ambiguous — manual review' : row.status === 'duplicate' ? 'Possible duplicate' : 'Unmatched',
      row.selectedMatch ? (row.selectedMatch.record.customer || row.selectedMatch.record.title || row.selectedMatch.record.description || 'Workspace record') : row.matches?.length ? row.matches.map(match => match.record.customer || match.record.title || 'Workspace record').join(' / ') : '',
      row.selectedMatch?.days ?? row.matches?.[0]?.days ?? ''
    ]);
    const csv = [header, ...rows].map(row => row.map(csvSafe).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), anchor = document.createElement('a');
    anchor.href = url; anchor.download = `wellcome-reconciliation-review-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Review report downloaded. Confirm every suggested match against your bank records.');
  }
  function reviewBankStatement(file) {
    if (file.size > 10 * 1024 * 1024) { toast('For safety and performance, CSV files must be 10 MB or smaller.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseBankCsv(reader.result);
        if (!parsed.transactions.length) throw new Error('No valid transactions were found. Check the dates, descriptions and amounts in your CSV.');
        const result = window.WELLCOME_FINANCE_INTELLIGENCE.reconcileStatement(parsed.transactions, state.payments, state.expenses);
        lastBankReview = { ...result, rejected: parsed.rejected, totalRows: parsed.totalRows, fileName: file.name };
        const { summary } = result;
        const statusLabel = { 'possible-match': 'Possible match', ambiguous: 'Needs decision', duplicate: 'Possible duplicate', unmatched: 'Unmatched' };
        const lines = result.rows.slice(0, 150).map(row => {
          const matchText = row.selectedMatch
            ? `${row.selectedMatch.record.customer || row.selectedMatch.record.title || 'Workspace record'} · ${row.selectedMatch.days} day(s) apart`
            : row.matches?.length ? row.matches.map(match => `${match.record.customer || match.record.title || 'Record'} · ${match.days}d`).join(' or ') : '';
          const style = 'pending';
          return `<tr><td>${esc(row.date)}<small class="cell-sub">CSV row ${row.row}</small></td><td><strong>${esc(row.description)}</strong><small class="cell-sub">${esc(row.reference || 'No reference')}</small></td><td>${money(row.amount)}<small class="cell-sub">${row.direction === 'credit' ? 'Money in' : 'Money out'}</small></td><td><span class="status ${style}">${statusLabel[row.status]}</span>${matchText ? `<small class="cell-sub">${esc(matchText)}</small>` : ''}</td></tr>`;
        }).join('');
        const rejectedNote = parsed.rejected.length ? `<p class="notice">${parsed.rejected.length} row(s) were skipped because their date, description or amount was invalid. First examples: ${parsed.rejected.slice(0,3).map(item => `row ${item.row}: ${item.reason}`).map(esc).join('; ')}.</p>` : '';
        openModal('Bank statement review',
          `<p class="notice">Reviewed <strong>${summary.imported}</strong> valid transactions from <strong>${esc(file.name)}</strong>. ${summary.possibleMatches} possible matches, ${summary.ambiguous} ambiguous rows, ${summary.duplicates} possible duplicates and ${summary.unmatched} unmatched rows.</p>${rejectedNote}<div class="inline-actions"><button type="button" class="primary-button" data-action="download-bank-review">Download review CSV</button></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Statement details</th><th>Amount</th><th>Workspace comparison</th></tr></thead><tbody>${lines || '<tr><td colspan="4">No usable transaction rows found.</td></tr>'}</tbody></table></div>${result.rows.length>150?`<p class="muted">Showing the first 150 of ${result.rows.length} rows. Download the report for the complete review.</p>`:''}<p class="muted">${parsed.rejected.length} invalid row(s) excluded. A workspace record can be suggested for only one statement row in this review. Ambiguous matches require human review. The imported file is temporary and read-only; no payments, expenses or balances are changed.</p><p class="notice">A suggested match is not bank confirmation, proof of settlement, fraud detection or proof of document authenticity. Verify the bank reference and original records before making decisions.</p>`, 'Close review', () => true);
      } catch (error) { toast(error.message || 'Could not read this CSV file.'); }
    };
    reader.onerror = () => toast('Could not read the selected file.');
    reader.readAsText(file);
  }

  function financialSignals() {
    const validPayments=state.payments.filter(isFinancialPayment);
    const engine=window.WELLCOME_FINANCE_INTELLIGENCE;
    const anomalies=engine?engine.detectExpenseAnomalies(state.expenses):[];
    const now=new Date(), monthKeys=[];
    for(let i=3;i>=1;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);monthKeys.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);}
    const monthly=monthKeys.map(key=>({key,income:validPayments.filter(p=>transactionDay(p).startsWith(key)).reduce((s,p)=>s+Number(p.amount||0),0),out:state.expenses.filter(e=>transactionDay(e).startsWith(key)).reduce((s,e)=>s+Number(e.amount||0),0)}));
    const avgIncome=monthly.reduce((s,m)=>s+m.income,0)/3,avgOut=monthly.reduce((s,m)=>s+m.out,0)/3;
    return {anomalies,avgIncome,avgOut,net:avgIncome-avgOut,monthsWithData:monthly.filter(m=>m.income||m.out).length};
  }

  function financePage() {
    const validPayments=state.payments.filter(isFinancialPayment);
    const income=total(validPayments,'amount'), expenses=total(state.expenses,'amount');
    const outstanding=state.orders.filter(o=>o.status!=='cancelled').reduce((sum,o)=>sum+outstandingForOrder(o),0);
    const unlinked=validPayments.filter(p=>!p.orderId);
    const monthKeys=[]; const today=new Date();
    for(let i=5;i>=0;i--){const d=new Date(today.getFullYear(),today.getMonth()-i,1);monthKeys.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);}
    const monthly=monthKeys.map(key=>{const [y,m]=key.split('-').map(Number);const label=new Date(y,m-1,1).toLocaleDateString('en-NG',{month:'short'});const received=validPayments.filter(x=>transactionDay(x).startsWith(key)).reduce((a,x)=>a+Number(x.amount||0),0);const spent=state.expenses.filter(x=>transactionDay(x).startsWith(key)).reduce((a,x)=>a+Number(x.amount||0),0);return {key,label,received,spent};});
    const max=Math.max(1,...monthly.flatMap(x=>[x.received,x.spent]));
    const x=i=>42+i*100, y=v=>146-(v/max)*112;
    const path=key=>monthly.map((m,i)=>`${i?'L':'M'} ${x(i)} ${y(m[key])}`).join(' ');
    const points=key=>monthly.map((m,i)=>`<circle cx="${x(i)}" cy="${y(m[key])}" r="4" class="chart-point ${key}"><title>${m.label}: ${money(m[key])}</title></circle>`).join('');
    const chart=`<svg class="cashflow-chart" viewBox="0 0 560 190" role="img" aria-label="Recorded money received and expenses over the last six months"><line x1="35" y1="34" x2="535" y2="34"/><line x1="35" y1="90" x2="535" y2="90"/><line x1="35" y1="146" x2="535" y2="146"/><path class="chart-line received-line" d="${path('received')}"/><path class="chart-line spent-line" d="${path('spent')}"/>${points('received')}${points('spent')}${monthly.map((m,i)=>`<text x="${x(i)}" y="174" text-anchor="middle">${m.label}</text>`).join('')}</svg>`;
    const categoryMap=new Map();state.expenses.forEach(e=>{const k=e.category||'Uncategorised';categoryMap.set(k,(categoryMap.get(k)||0)+Number(e.amount||0));});
    const categoryRows=[...categoryMap].sort((a,b)=>b[1]-a[1]);const categoryMax=Math.max(1,...categoryRows.map(x=>x[1]));
    const categories=categoryRows.length?categoryRows.slice(0,6).map(([name,value])=>`<div class="category-bar-row"><div><strong>${esc(name)}</strong><b>${money(value)}</b></div><span><i style="width:${Math.max(2,value/categoryMax*100)}%"></i></span></div>`).join(''):'<p class="muted">Expense categories will appear when you record expenses.</p>';
    const recent=[...validPayments.map(v=>({...v,_kind:'Payment',_name:v.customer||'Payment'})),...state.expenses.map(v=>({...v,_kind:'Expense',_name:v.title})),...state.orders.filter(o=>o.status!=='cancelled').map(v=>({...v,_kind:'Order',_name:v.customer||v.description||'Order'}))].sort((a,b)=>transactionDay(b).localeCompare(transactionDay(a))).slice(0,7);
    const recentRows=recent.map(v=>`<tr><td><strong>${esc(v._name)}</strong><small class="cell-sub">${v._kind}</small></td><td>${money(v.amount)}</td><td>${displayTransactionDate(v)}</td><td><span class="status ${v._kind==='Payment'?'paid':v._kind==='Order'?'pending':'pending'}">${v._kind==='Payment'?'Money received':v._kind==='Order'?'Order recorded':'Money spent'}</span></td><td><button class="small-button" data-action="download-transaction-case" data-kind="${v._kind==='Payment'?'payment':v._kind==='Order'?'order':'expense'}" data-id="${esc(v.id)}">Build case report</button></td></tr>`);
    const monthRows=[...monthly].reverse().map(v=>`<tr><td><strong>${v.label} ${v.key.slice(0,4)}</strong></td><td>${money(v.received)}</td><td>${money(v.spent)}</td><td><strong>${money(v.received-v.spent)}</strong></td></tr>`);
    const unlinkedRows=unlinked.map(p=>{const possible=state.orders.some(o=>o.status!=='cancelled'&&outstandingForOrder(o)+.000001>=Number(p.amount||0));return `<tr><td><strong>${esc(p.customer||'Unknown payer')}</strong><small class="cell-sub">${esc(p.method||'Manual record')}</small></td><td>${money(p.amount)}</td><td>${displayTransactionDate(p)}</td><td>${possible?`<button class="small-button" data-action="match-payment" data-id="${esc(p.id)}">Match to order</button>`:'<span class="muted">No eligible order</span>'}</td></tr>`;});
    const net=income-expenses;
    const signals=financialSignals();
    const anomalyRows=signals.anomalies.map(a=>`<tr><td><strong>${esc(a.category)}</strong><small class="cell-sub">Latest: ${esc(a.latestDate||'Date unavailable')}</small></td><td>${money(a.latest)}</td><td>${money(a.baseline)}<small class="cell-sub">Median of ${a.baselineCount} earlier entries</small></td><td><span class="status pending">Review</span></td></tr>`);
    const forecastLabel=signals.monthsWithData===0?'Not enough recorded history':`Indicative monthly net: ${money(signals.net)}`;
    const activeOrders=state.orders.filter(o=>o.status!=='cancelled');
    const orderValue=activeOrders.reduce((sum,o)=>sum+Number(o.amount||0),0);
    const collectedAgainstOrders=activeOrders.reduce((sum,o)=>sum+receivedForOrder(o.id),0);
    const collectionRate=orderValue>0?Math.min(100,(collectedAgainstOrders/orderValue)*100):0;
    const currentMonth=monthly[monthly.length-1];
    const currentMonthOrders=state.orders.filter(o=>transactionDay(o).startsWith(currentMonth.key)&&o.status!=='cancelled').length;
    const currentMonthPayments=validPayments.filter(p=>transactionDay(p).startsWith(currentMonth.key)).length;
    const evidenceCoverageSnapshot = window.WELLCOME_FINANCE_INTELLIGENCE.calculateEvidenceCoverage(state.orders, state.payments, state.expenses, state.evidence);
    const evidenceCovered = evidenceCoverageSnapshot.covered;
    const evidenceCoverage = evidenceCoverageSnapshot.percentage;
    return pageHead('BUSINESS INTELLIGENCE','Monthly overview','A clear view of recorded business money movement, spending patterns and outstanding customer balances.')+
      `<div class="metrics-grid analytics-kpis">${metric('Amount collected',money(income),'Total recorded payments')}${metric('Expenses',money(expenses),'Recorded business spending')}${metric('Net cash movement',money(net),'Collected minus expenses')}${metric('Outstanding',money(outstanding),'Unpaid balance on active orders')}</div>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Financial health signals</h3><p>Operational indicators from this workspace — not a credit score or audited financial assessment.</p></div><span class="ai-label">REVIEW SIGNALS</span></div><div class="metrics-grid">${metric('Order collection rate',orderValue>0?collectionRate.toFixed(1)+'%':'—','Recorded payments applied to active order value')}${metric('Unlinked payments',unlinked.length,'Payments that still need an order link')}${metric('Evidence coverage',evidenceCoverage===null?'—':evidenceCoverage+'%',evidenceCoverage===null?'No records currently require evidence':`${evidenceCovered} of ${evidenceCoverageSnapshot.expected} expected supporting documents linked`)}${metric('Outstanding customer balances',money(outstanding),'Remaining value on active orders')}</div><p class="muted">These indicators describe data completeness and recorded activity only. A missing attachment does not prove a transaction did not occur; an unlinked payment may be valid but needs review.</p></section>`+
      `<section class="panel analytics-chart-panel"><div class="analytics-chart-top"><div class="analytics-chart-intro"><span class="eyebrow">CASH FLOW · LAST 6 MONTHS</span><h3>Amount collected vs expenses</h3><p>Monthly totals from transaction dates saved in this workspace.</p><div class="chart-legend"><span><i class="legend-dot received"></i>Amount collected</span><span><i class="legend-dot spent"></i>Expenses</span></div></div><div class="analytics-side-stats"><div><span>Orders placed</span><strong>${state.orders.filter(o=>o.status!=='cancelled').length}</strong></div><div><span>Collection rate</span><strong>${orderValue>0?collectionRate.toFixed(1)+'%':'—'}</strong></div><div><span>Order value</span><strong>${money(orderValue)}</strong></div><div><span>This month</span><strong>${currentMonthOrders} orders · ${currentMonthPayments} payments</strong></div></div></div>${chart}<div class="chart-footnote">Only recorded business entries are included. A month with no matching entries is shown as ₦0; this does not establish that no real-world transactions occurred. Collection rate is recorded payments divided by active order value.</div></section>`+
      `<div class="analytics-two-col"><section class="panel"><div class="panel-heading"><div><h3>Where expenses go</h3><p>Recorded spending by category</p></div></div>${categories}</section><section class="panel"><div class="panel-heading"><div><h3>Business pulse</h3><p>Current workspace coverage</p></div></div><div class="pulse-stat"><span>Orders recorded</span><strong>${state.orders.length}</strong></div><div class="pulse-stat"><span>Payments recorded</span><strong>${validPayments.length}</strong></div><div class="pulse-stat"><span>Expenses recorded</span><strong>${state.expenses.length}</strong></div><div class="pulse-stat"><span>Payments awaiting order match</span><strong>${unlinked.length}</strong></div><div class="pulse-stat"><span>Evidence documents</span><strong>${state.evidence.length}</strong></div></section></div>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Recent money movement</h3><p>The latest recorded payments and expenses</p></div></div>${table(['Business record','Amount','Date','Type','Investigation'],recentRows,'No financial activity yet','Record a payment or expense to populate this activity feed.')}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Monthly breakdown</h3><p>Six-month transaction history</p></div></div>${table(['Month','Money received','Expenses','Net movement'],monthRows,'No financial activity yet','Record payments or expenses to build this summary.')}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Payments awaiting reconciliation</h3><p>${unlinked.length} unlinked payment${unlinked.length===1?'':'s'}</p></div></div>${table(['Payer','Amount','Date recorded','Action'],unlinkedRows,'All payments reconciled','There are no unlinked payment records.')}</section>`+
      `<section class="panel"><div class="panel-heading"><div><h3>Import a bank statement</h3><p>Review imported transactions against workspace records with one-to-one match suggestions, ambiguity handling and an exportable review report.</p></div><span class="ai-label">RECONCILIATION</span></div><div class="inline-actions"><button class="primary-button" type="button" data-action="import-bank-csv">Choose CSV statement</button><input id="bankStatementCsv" type="file" accept=".csv,text/csv" hidden></div><p class="muted">Supports CSV files with Date, Description and Amount, or Debit/Credit columns. Invalid rows are reported, possible duplicates and ambiguous matches are separated, and each workspace record can be suggested only once per review. Read-only; no automatic posting or bank connection.</p></section>`+
      `<div class="analytics-two-col"><section class="panel"><div class="panel-heading"><div><h3>Expense anomaly signals</h3><p>Latest dated expense compared with the median of at least three earlier entries in its category</p></div></div>${table(['Category','Latest entry','Earlier median','Signal'],anomalyRows,'No unusual expense pattern detected','At least four dated entries are needed: three earlier observations and the latest entry. These are review prompts, not fraud findings.')}</section><section class="panel"><div class="panel-heading"><div><h3>Cashflow outlook</h3><p>Simple baseline from the previous three calendar months</p></div></div><div class="pulse-stat"><span>Average monthly receipts</span><strong>${money(signals.avgIncome)}</strong></div><div class="pulse-stat"><span>Average monthly expenses</span><strong>${money(signals.avgOut)}</strong></div><div class="pulse-stat"><span>Indicative monthly net</span><strong>${money(signals.net)}</strong></div><p class="muted">${forecastLabel}. This is a historical average, not a prediction of future cash receipts or a bank balance.</p></section></div>`+
      `<p class="notice">WELLCOME reports recorded business data only. Net cash movement is not audited profit, a bank balance or proof of payment. Imported statement rows are suggestions for reconciliation, not bank verification. Historical months without records may be incomplete.</p>`;
  }
  function matchPayment(paymentId) {
    const payment=state.payments.find(p=>p.id===paymentId&&!p.orderId&&p.status!=='reversed');
    if(!payment){toast('This payment is no longer available to match.');return;}
    const eligible=state.orders.filter(o=>o.status!=='cancelled'&&outstandingForOrder(o)+0.000001>=Number(payment.amount||0));
    const customers=[...state.customers];
    const customerOptions=customers.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}${c.phone?` · ${esc(c.phone)}`:''}</option>`).join('');
    const orderOptions=eligible.map(o=>`<option value="${esc(o.id)}">${esc(o.customer)} — ${esc(o.description)} · due ${money(outstandingForOrder(o))}</option>`).join('');
    openModal('Match incoming payment',`<p class="notice">Incoming amount: <strong>${money(payment.amount)}</strong> · ${esc(payment.method||'Payment source not specified')} ${payment.reference?`· Ref ${esc(payment.reference)}`:''}</p><label>Match to customer (optional)<select name="customerId"><option value="">Choose a customer</option>${customerOptions}</select></label><label>Or match directly to an outstanding order<select name="orderId"><option value="">Choose an order</option>${orderOptions}</select></label><p class="muted">Choose an order to update its outstanding balance, or choose only a customer to identify who paid while leaving the payment available for later order allocation. Orders are shown only when this payment fits their remaining balance.</p>`, 'Confirm match',d=>{
      const order=d.orderId?state.orders.find(o=>o.id===d.orderId):null;
      const customer=d.customerId?state.customers.find(c=>c.id===d.customerId):null;
      if(d.orderId&&!order){toast('That order could not be found. Refresh and try again.');return false;}
      if(d.customerId&&!customer){toast('That customer could not be found. Refresh and try again.');return false;}
      if(!order&&!customer){toast('Choose a customer or an order to continue.');return false;}
      if(payment.orderId||!state.payments.some(p=>p.id===paymentId)){toast('This payment has already changed. Refresh and try again.');return false;}
      if(order&&Number(payment.amount||0)>outstandingForOrder(order)+0.000001){toast('The payment amount no longer fits this order balance.');return false;}
      if(order){payment.orderId=order.id;payment.customer=order.customer;payment.customerId=order.customerId||null;recordPaymentEvent('payment_matched',payment,`Matched to order ${order.description}`);syncOrderStatus(order);persist('orders');}
      else {payment.customerId=customer.id;payment.customer=customer.name;recordPaymentEvent('payment_matched_to_customer',payment,`Identified payer as ${customer.name}; payment remains unallocated to an order`);}
      persist('payments');render();toast(order?'Payment matched. The order balance has been updated.':'Payment matched to the customer. It remains available for order allocation.');
    });
  }


  function splitIncomingPayment(paymentId) {
    const payment=state.payments.find(p=>p.id===paymentId&&!p.orderId&&!p.parentPaymentId&&p.status!=='reversed');
    if(!payment|| (payment.isSplitParent&&Number(payment.splitRemainder||0)<=0)){toast('This incoming payment has no remaining amount to split.');return;}
    const availableAmount=payment.isSplitParent?Number(payment.splitRemainder||0):Number(payment.amount||0);
    const eligible=state.orders.filter(o=>o.status!=='cancelled'&&outstandingForOrder(o)>0);
    if(!eligible.length){toast('Create outstanding customer orders before allocating this payment.');return;}
    const options=eligible.map(o=>`<option value="${esc(o.id)}">${esc(o.customer)} — ${esc(o.description)} · due ${money(outstandingForOrder(o))}</option>`).join('');
    const rows=Array.from({length:6},(_,i)=>`<div class="split-allocation-row"><label>Allocation ${i+1} — customer/order<select name="splitOrder${i+1}"><option value="">Do not use</option>${options}</select></label><label>Amount (₦)<input name="splitAmount${i+1}" type="number" min="0" step="0.01" placeholder="0.00"></label></div>`).join('');
    openModal('Split incoming payment',`<div class="history-summary"><p><strong>Original transaction:</strong> ${money(payment.amount)} · Available to allocate now: ${money(availableAmount)} · ${esc(payment.method||'Payment source')}${payment.reference?` · Ref ${esc(payment.reference)}`:''}</p><p>Allocate this one receipt across up to six outstanding orders. Each allocation will become a linked payment under its customer's order. The original receipt remains as the parent record.</p></div><div class="split-allocation-form">${rows}</div><p class="notice">The total allocated must not exceed ${money(availableAmount)}. Any unallocated remainder stays in the inbox. Choose each order only once.</p>`, 'Save allocations',d=>{
      const allocations=[];const used=new Set();let sum=0;
      for(let i=1;i<=6;i++){
        const orderId=String(d[`splitOrder${i}`]||'');const amount=Number(d[`splitAmount${i}`]||0);
        if(!orderId&&!amount)continue;
        if(!orderId||!Number.isFinite(amount)||amount<=0){toast(`Complete both the order and amount for allocation ${i}.`);return false;}
        if(used.has(orderId)){toast('Each order can only appear once in this split.');return false;}
        const order=state.orders.find(o=>o.id===orderId&&o.status!=='cancelled');
        if(!order){toast('One selected order is no longer available. Refresh and try again.');return false;}
        if(amount>outstandingForOrder(order)+0.000001){toast(`${order.customer}'s order only has ${money(outstandingForOrder(order))} outstanding.`);return false;}
        used.add(orderId);sum+=amount;allocations.push({order,amount});
      }
      if(!allocations.length){toast('Add at least one allocation.');return false;}
      if(sum>availableAmount+0.000001){toast('Allocations cannot exceed the amount currently available.');return false;}
      if(payment.parentPaymentId||payment.orderId||payment.status==='reversed'){toast('This payment has changed. Refresh and try again.');return false;}
      const priorAllocationCount=state.payments.filter(x=>x.parentPaymentId===payment.id).length;
      const stamp=now();payment.isSplitParent=true;payment.allocatedAmount=Number(payment.allocatedAmount||0)+sum;payment.splitAt=stamp;payment.splitRemainder=Math.max(0,availableAmount-sum);payment.splitHistoryUpdatedAt=stamp;
      allocations.forEach(({order,amount},index)=>{
        const child={id:id(),parentPaymentId:payment.id,orderId:order.id,customerId:order.customerId||null,customer:order.customer,amount,method:payment.method,reference:payment.reference?`${payment.reference} · Allocation ${priorAllocationCount+index+1}`:'',transactionDate:payment.transactionDate||localDate(),createdAt:stamp,source:'split_allocation'};
        state.payments.unshift(child);recordPaymentEvent('payment_split_allocated',child,`${money(amount)} allocated from parent transaction ${payment.reference||payment.id} to ${order.customer} · ${order.description}. Original transaction: ${money(payment.amount)}.`);syncOrderStatus(order);persist('orders');
      });
      recordPaymentEvent('payment_split_created',payment,`Original incoming transaction of ${money(payment.amount)} split into ${allocations.length} allocation(s): ${allocations.map(a=>`${a.order.customer} ${money(a.amount)}`).join('; ')}. Allocated ${money(sum)}; remaining unallocated ${money(payment.splitRemainder)}.`);
      persist('payments');state.dateFrom='';state.dateTo='';state.view='payments';render();toast(`Payment split across ${allocations.length} order(s). Allocation history saved.`);
    });
  }


  function intelligencePage() {
    const activeOrders = state.orders.filter(o => o.status !== 'cancelled');
    const orderValue = activeOrders.reduce((sum,o) => sum + Number(o.amount || 0), 0);
    const validPayments = state.payments.filter(isFinancialPayment);
    const moneyReceived = validPayments.reduce((sum,p) => sum + Number(p.amount || 0), 0);
    const linkedReceived = validPayments.filter(p => p.orderId).reduce((sum,p) => sum + Number(p.amount || 0), 0);
    const expenseTotal = state.expenses.reduce((sum,e) => sum + Number(e.amount || 0), 0);
    const outstandingOrders = activeOrders.filter(o => outstandingForOrder(o) > 0);
    const outstandingValue = outstandingOrders.reduce((sum,o) => sum + outstandingForOrder(o), 0);
    const unlinkedPayments = validPayments.filter(p => !p.orderId);
    const unlinkedValue = unlinkedPayments.reduce((sum,p) => sum + Number(p.amount || 0), 0);
    const collectionRate = orderValue > 0 ? Math.min(100, (linkedReceived / orderValue) * 100) : 0;

    const customerTotals = new Map();
    activeOrders.forEach(o => {
      const key = o.customerId || o.customer || 'Unknown customer';
      const entry = customerTotals.get(key) || { name: o.customer || 'Unknown customer', orders: 0, value: 0, due: 0 };
      entry.orders += 1;
      entry.value += Number(o.amount || 0);
      entry.due += outstandingForOrder(o);
      customerTotals.set(key, entry);
    });
    const topCustomers = [...customerTotals.values()].sort((a,b) => b.value-a.value).slice(0,5);
    const customerRows = topCustomers.map(c => `<tr><td><strong>${esc(c.name)}</strong></td><td>${c.orders}</td><td>${money(c.value)}</td><td>${money(c.due)}</td></tr>`);

    const categoryTotals = new Map();
    state.expenses.forEach(e => {
      const category = e.category || 'Other';
      categoryTotals.set(category, (categoryTotals.get(category) || 0) + Number(e.amount || 0));
    });
    const expenseRows = [...categoryTotals.entries()].sort((a,b)=>b[1]-a[1]).map(([category,amount]) =>
      `<tr><td><strong>${esc(category)}</strong></td><td>${money(amount)}</td><td>${expenseTotal ? `${(amount/expenseTotal*100).toFixed(1)}%` : '0%'}</td></tr>`
    );

    const monthKey = date => {
      const raw=String(date||''); const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T12:00:00`) : new Date(raw);
      return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    };
    const current = new Date();
    const currentKey = monthKey(current);
    const previousDate = new Date(current.getFullYear(), current.getMonth()-1, 1);
    const previousKey = monthKey(previousDate);
    const monthOrders = key => activeOrders.filter(o => monthKey(transactionDay(o)) === key).reduce((sum,o)=>sum+Number(o.amount||0),0);
    const thisMonth = monthOrders(currentKey);
    const lastMonth = monthOrders(previousKey);
    const monthChange = lastMonth > 0 ? ((thisMonth-lastMonth)/lastMonth)*100 : null;

    const insights = [];
    if (!activeOrders.length) {
      insights.push(['Start with your order records','Add customer orders to begin measuring sales, collections and customer activity.','info']);
    } else {
      insights.push([`${activeOrders.length} active order${activeOrders.length===1?'':'s'} recorded`,`Your recorded order value is ${money(orderValue)} across ${customerTotals.size} customer${customerTotals.size===1?'':'s'}.`,'info']);
    }
    if (outstandingValue > 0) {
      const largestDue = outstandingOrders.slice().sort((a,b)=>outstandingForOrder(b)-outstandingForOrder(a))[0];
      insights.push(['Follow up on unpaid orders',`${outstandingOrders.length} order${outstandingOrders.length===1?' has':'s have'} ${money(outstandingValue)} outstanding. The largest balance is ${money(outstandingForOrder(largestDue))} for ${esc(largestDue.customer || 'a customer')}. Consider contacting the customer to confirm the payment timeline.`,'warning']);
    } else if (activeOrders.length) {
      insights.push(['No outstanding order balances','All active orders currently show as fully paid based on the payment records linked to them.','success']);
    }
    if (unlinkedPayments.length) {
      insights.push(['Reconcile unlinked payments',`${unlinkedPayments.length} payment record${unlinkedPayments.length===1?' is':'s are'} worth ${money(unlinkedValue)} not linked to an order. Match them where appropriate so order balances stay accurate.`,'warning']);
    }
    if (expenseTotal > moneyReceived && state.expenses.length && validPayments.length) {
      insights.push(['Recorded expenses exceed recorded receipts',`Expenses are ${money(expenseTotal-moneyReceived)} higher than recorded payments in the current saved records. Review cash timing and make sure all receipts and expenses have been entered.`,'warning']);
    } else if (moneyReceived > 0 && expenseTotal > 0) {
      insights.push(['Recorded cash movement is positive',`Payments exceed recorded expenses by ${money(moneyReceived-expenseTotal)}. This is a simple cash movement measure, not audited profit.`,'success']);
    }
    if (topCustomers.length && orderValue > 0 && topCustomers[0].value/orderValue >= 0.5 && customerTotals.size > 1) {
      insights.push(['Sales are concentrated in one customer',`${esc(topCustomers[0].name)} accounts for ${(topCustomers[0].value/orderValue*100).toFixed(1)}% of recorded order value. Consider building relationships with additional customers to reduce reliance on one account.`,'warning']);
    }
    if (lastMonth > 0 && thisMonth > 0) {
      insights.push([monthChange >= 0 ? 'Order value is up this month' : 'Order value is down this month',`This month's recorded order value is ${money(thisMonth)}, compared with ${money(lastMonth)} last month (${Math.abs(monthChange).toFixed(1)}% ${monthChange>=0?'higher':'lower'}).` ,monthChange>=0?'success':'warning']);
    } else if (thisMonth > 0) {
      insights.push(['Current month activity',`You have recorded ${money(thisMonth)} in orders this month. A month-to-month comparison will become available after there is activity in a previous month.`,'info']);
    }
    if (!insights.length) insights.push(['Add more business records','Record customers, orders, payments and expenses to unlock useful business insights.','info']);

    const missingInvoiceOrders=activeOrders.filter(o=>!state.evidence.some(d=>d.category==='Invoice'&&((d.linkType==='order'&&d.linkId===o.id)||(d.linkType==='payment'&&state.payments.some(p=>p.id===d.linkId&&p.orderId===o.id)))));
    const missingPaymentReceipts=validPayments.filter(p=>!state.evidence.some(d=>d.linkType==='payment'&&d.linkId===p.id&&['Receipt','Expense receipt'].includes(d.category)));
    const intelligenceIssues=[...missingInvoiceOrders.map(o=>({title:'Order without an invoice',detail:`${o.customer} · ${o.description} · ${money(o.amount)}`,action:'open-order-evidence',id:o.id})),...missingPaymentReceipts.map(p=>({title:'Payment without supporting receipt',detail:`${p.customer} · ${money(p.amount)}`,action:'attach-payment-evidence',id:p.id})),...unlinkedPayments.map(p=>({title:'Unlinked payment',detail:`${p.customer} · ${money(p.amount)} · Match it to an order if appropriate.`,action:'match-payment',id:p.id}))];
    const insightCards = [...intelligenceIssues.map((issue,i)=>`<article class="insight-item"><div class="insight-item-heading"><strong>${esc(issue.title)}</strong><span class="insight-tag warning">Attention ${i+1}/${intelligenceIssues.length}</span></div><p>${esc(issue.detail)}</p><button class="small-button" data-action="${issue.action}" data-id="${esc(issue.id)}">Review this issue →</button></article>`),...insights.map(([title,detail,tone]) => `<article class="insight-item"><div class="insight-item-heading"><strong>${title}</strong><span class="insight-tag ${tone}">${tone==='warning'?'Attention':tone==='success'?'Positive':'Insight'}</span></div><p>${detail}</p></article>`) ].join('');
    return pageHead('BUSINESS INTELLIGENCE','Understand your business','Practical signals and suggested actions calculated from your saved business records.') +
      `<div class="metrics-grid">${metric('Order value',money(orderValue),'Active orders, excluding cancelled orders')}${metric('Collection rate',`${collectionRate.toFixed(1)}%`,'Payments linked to active orders')}${metric('Outstanding balances',money(outstandingValue),`${outstandingOrders.length} order(s) still have a balance`)}${metric('Recorded cash movement',money(moneyReceived-expenseTotal),'Payments received minus recorded expenses')}</div>
      <section class="panel"><div class="panel-heading"><div><h3>Business insights & recommended actions</h3><p>${intelligenceIssues.length} actionable issue(s). Select an issue to go directly to the record.</p></div><span class="ai-label">WELLCOME INTELLIGENCE</span></div><div class="insight-cards">${insightCards}</div></section>
      <div class="content-grid"><section class="panel"><div class="panel-heading"><div><h3>Top customers by order value</h3><p>Customers ranked by recorded active orders</p></div></div>${table(['Customer','Orders','Order value','Balance due'],customerRows,'No customer activity yet','Add customers and orders to see customer contribution.')}</section>
      <section class="panel"><div class="panel-heading"><div><h3>Expenses by category</h3><p>Where recorded expenses are allocated</p></div></div>${table(['Category','Amount','Share'],expenseRows,'No expenses recorded','Add expenses to understand where money is going.')}</section></div>
      <section class="panel"><div class="panel-heading"><div><h3>Order value comparison</h3><p>Current month compared with the previous calendar month</p></div></div><div class="insight-list"><p><strong>This month:</strong> ${money(thisMonth)}</p><p><strong>Previous month:</strong> ${money(lastMonth)}</p><p><strong>Change:</strong> ${monthChange===null?'Not enough previous-month data':`${monthChange>=0?'+':''}${monthChange.toFixed(1)}%`}</p></div></section>
      <p class="notice">These are transparent, rule-based insights calculated from the records available in this signed-in workspace. They are not audited accounting, financial or tax advice. A missing record does not prove that a real-world transaction did not occur.</p>`;
  }
  function settingsPage() {
    const theme=localStorage.getItem('wellcome-theme-mode')||'system';
    const owner=state.settings.ownerName||'';
    const locked=!settingsEditing;
    const initials=(owner||state.settings.businessName||'W').trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()||'').join('')||'W';
    const avatar=state.settings.profileImageDataUrl?`<img src="${esc(state.settings.profileImageDataUrl)}" alt="Profile picture">`:`<span>${esc(initials)}</span>`;
    return pageHead('WORKSPACE PREFERENCES','Settings','Manage your business workspace and personal experience.') + `<section class="panel settings-panel"><h3>Getting started</h3><p class="muted">New to WELLCOME? Take the guided tour, or jump straight to any part of the app. On a phone, the ☰ button stays at the top of the screen so you can open the menu from anywhere on a page.</p><button class="primary-button" type="button" data-action="start-tour">▶ Start guided tour</button><div class="guide-grid"><button type="button" class="guide-card" data-action="goto-view" data-view-name="customers"><strong>1 · Add customers</strong><small>Save who you sell to.</small></button><button type="button" class="guide-card" data-action="goto-view" data-view-name="orders"><strong>2 · Create orders</strong><small>Record what was sold.</small></button><button type="button" class="guide-card" data-action="goto-view" data-view-name="payments"><strong>3 · Record payments</strong><small>See what is paid or owing.</small></button><button type="button" class="guide-card" data-action="goto-view" data-view-name="expenses"><strong>4 · Track expenses</strong><small>Log what the business spends.</small></button><button type="button" class="guide-card" data-action="goto-view" data-view-name="evidence"><strong>5 · Upload evidence</strong><small>Attach receipts and invoices.</small></button><button type="button" class="guide-card" data-action="goto-view" data-view-name="assistant"><strong>6 · Ask the AI Assistant</strong><small>Questions about your records.</small></button></div><hr><h3>Profile</h3><div class="profile-settings-row"><div class="profile-avatar-preview" id="profileAvatarPreview">${avatar}</div><div><strong>${esc(owner||'Add your name')}</strong><p class="muted">Your profile picture and display name.</p><label class="outline-button profile-upload-label" for="profilePictureInput">Choose picture</label><input id="profilePictureInput" type="file" accept="image/png,image/jpeg,image/webp" hidden ${locked?'disabled':''}></div></div><form id="settingsForm" class="form-grid"><label>Your name<input name="ownerName" value="${esc(owner)}" maxlength="80" placeholder="e.g. Israel Adekojo" required ${locked?'disabled':''}></label><label>Business name<input name="businessName" value="${esc(state.settings.businessName||'My business')}" maxlength="80" required ${locked?'disabled':''}></label><label>Display currency<select name="currency" ${locked?'disabled':''}><option value="NGN" selected>Nigerian naira (NGN)</option></select></label><input type="hidden" name="profileImageDataUrl" value="${esc(state.settings.profileImageDataUrl||'')}"><div class="settings-form-actions">${locked?'<button class="outline-button" type="button" data-action="edit-settings">⋮ Edit profile</button>':'<button class="primary-button" type="submit">Save profile</button><button class="outline-button" type="button" data-action="cancel-settings-edit">Cancel</button>'}</div></form><hr><h3>Appearance</h3><p class="muted">Choose how WELLCOME appears on this device.</p><label>Theme<select id="themePreference"><option value="light" ${theme==='light'?'selected':''}>Light</option><option value="dark" ${theme==='dark'?'selected':''}>Dark</option><option value="system" ${theme==='system'?'selected':''}>System</option></select></label><hr><h3>Local demo data</h3><p class="muted">Customers, orders, payments and expenses currently use this browser's local storage. They are not cloud-synced across devices yet.</p><button class="outline-button danger-outline" data-action="reset-data">Clear all demo records</button><hr><h3>Account &amp; security</h3><p class="muted">End your current WELLCOME session on this device.</p><button class="outline-button" type="button" data-auth-signout>Sign out</button></section>`;
  }
  
// WELLCOME AI ASSISTANT — persistent, separately addressable conversations.
let assistantSessions = [];
let activeAssistantChatId = 'default';
let assistantMessages = [];
function loadAssistantChats() {
  const saved = read('assistant:chats', null);
  if (Array.isArray(saved) && saved.length) {
    assistantSessions = saved.map((chat, index) => ({ ...chat, createdAt: chat.createdAt || new Date(Date.now() + index).toISOString() }));
    const active = assistantSessions.find(chat => chat.id === activeAssistantChatId) || assistantSessions[0];
    activeAssistantChatId = active.id;
    assistantMessages = Array.isArray(active.messages) ? active.messages : [];
  } else {
    const legacy = read('assistant:default');
    assistantMessages = Array.isArray(legacy) ? legacy : [];
    assistantSessions = [{ id: 'default', title: assistantMessages.find(m => m.role === 'user')?.content?.slice(0, 54) || 'New chat', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), messages: assistantMessages }];
    activeAssistantChatId = 'default';
    saveAssistantChats();
  }
}
function saveAssistantChats() {
  const current = assistantSessions.find(chat => chat.id === activeAssistantChatId);
  if (current) {
    current.messages = assistantMessages;
    current.updatedAt = new Date().toISOString();
    const firstQuestion = assistantMessages.find(message => message.role === 'user')?.content || '';
    if (firstQuestion && (current.title === 'New chat' || current.title === '')) current.title = firstQuestion.slice(0, 54);
  }
  // Keep archive order fixed by chat creation time; activity must not reorder chats.
  assistantSessions.sort((a,b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  try {
    localStorage.setItem(storageKey('assistant:chats'), JSON.stringify(assistantSessions));
    localStorage.setItem(storageKey('assistant:default'), JSON.stringify(assistantMessages));
  } catch (_) { toast('Chat history could not be saved in this browser.'); }
  if (window.WELLCOME_CLOUD?.ready) window.WELLCOME_CLOUD.saveAssistantChats(assistantSessions).catch(error => {
    console.error('[WELLCOME chat sync]', error);
    toast('AI chat is saved on this device, but cloud sync failed. Check the Supabase migration.');
  });
}
function saveAssistantMessages(){ saveAssistantChats(); }
function startAssistantChat() {
  if (assistantBusy) { toast('Wait for the current response to finish.'); return; }
  const chat = { id: `chat-${Date.now()}-${Math.random().toString(36).slice(2,8)}`, title: 'New chat', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), messages: [] };
  assistantSessions.unshift(chat);
  activeAssistantChatId = chat.id;
  assistantMessages = [];
  saveAssistantChats();
  render();
  $('#assistantQuestion')?.focus();
}
function openAssistantChat(chatId) {
  if (assistantBusy) { toast('Wait for the current response to finish.'); return; }
  const chat = assistantSessions.find(item => item.id === chatId);
  if (!chat) return;
  activeAssistantChatId = chat.id;
  assistantMessages = Array.isArray(chat.messages) ? chat.messages : [];
  saveAssistantChats();
  render();
}
let assistantBusy = false;

function buildAssistantContext() {
  const activeOrders = state.orders.filter(
    order => order.status !== 'cancelled'
  );

  const validPayments = state.payments.filter(isFinancialPayment);

  const orderValue = activeOrders.reduce(
    (sum, order) => sum + Number(order.amount || 0), 0
  );

  const paymentsReceived = validPayments.reduce(
    (sum, payment) => sum + Number(payment.amount || 0), 0
  );

  const expenseTotal = state.expenses.reduce(
    (sum, expense) => sum + Number(expense.amount || 0), 0
  );

  const outstanding = activeOrders.reduce(
    (sum, order) => sum + outstandingForOrder(order), 0
  );

  const customerMap = new Map();

  activeOrders.forEach(order => {
    const name = order.customer || 'Unknown customer';

    const customer = customerMap.get(name) || {
      name,
      orders: 0,
      orderValue: 0,
      outstanding: 0
    };

    customer.orders += 1;
    customer.orderValue += Number(order.amount || 0);
    customer.outstanding += outstandingForOrder(order);

    customerMap.set(name, customer);
  });

  return {
    businessName: state.settings.businessName || 'My business',
    currency: 'NGN',

    summary: {
      totalOrders: activeOrders.length,
      totalOrderValue: orderValue,
      paymentsReceived,
      totalExpenses: expenseTotal,
      netCashMovement: paymentsReceived - expenseTotal,
      outstandingBalances: outstanding,
      unlinkedPayments: validPayments.filter(p => !p.orderId).length
    },

    customers: [...customerMap.values()]
      .sort((a, b) => b.orderValue - a.orderValue)
      .slice(0, 100),

    recentOrders: [...activeOrders]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 100)
      .map(order => ({
        customer: order.customer,
        description: order.description,
        amount: Number(order.amount || 0),
        amountReceived: receivedForOrder(order.id),
        balanceDue: outstandingForOrder(order),
        status: order.status,
        date: order.createdAt
      })),

    recentPayments: [...validPayments]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 100)
      .map(payment => ({
        customer: payment.customer,
        amount: Number(payment.amount || 0),
        method: payment.method,
        reference: payment.reference || null,
        transactionDate: payment.transactionDate || null,
        date: payment.createdAt,
        orderId: payment.orderId || null,
        orderDescription: state.orders.find(order => order.id === payment.orderId)?.description || null,
        linkedToOrder: Boolean(payment.orderId)
      })),

    recentExpenses: [...state.expenses]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 100)
      .map(expense => ({
        title: expense.title,
        amount: Number(expense.amount || 0),
        category: expense.category,
        date: expense.createdAt
      })),

    evidence: [...(state.evidence || [])]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 25)
      .map(item => {
        const extraction = item.extraction || item.extractedData || item.extracted_data || {};
        return {
          name: item.name, category: item.category,
          linkedRecord: evidenceLinkLabel(item), uploadedAt: item.createdAt,
          analysed: Boolean(item.extractionProcessedAt || extraction.extracted_text),
          extractedSummary: extraction.summary || null,
          documentType: extraction.document_type || null,
          documentNumber: extraction.document_number || null,
          issueDate: extraction.issue_date || null,
          total: extraction.total ?? null, amountPaid: extraction.amount_paid ?? null,
          balanceDue: extraction.balance_due ?? null, warnings: extraction.warnings || []
        };
      }),
    capabilities: ['Orders, customers, payments and expenses','Outstanding balances and multiple payment records per order','Uploaded evidence documents and available extracted fields','Evidence links and document history','Navigation and feature guidance for WELLCOME']
  };
}

function formatAssistantText(value) {
  const safe = esc(value);
  return safe.split(/\n{2,}/).map(block => {
    const lines = block.split('\n');
    if (lines.every(line => /^\s*(?:[-*•])\s+/.test(line))) {
      return `<ul>${lines.map(line => `<li>${line.replace(/^\s*(?:[-*•])\s+/, '').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\*(.*?)\*/g, '<em>$1</em>')}</li>`).join('')}</ul>`;
    }
    return lines.map(line => line.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\*(.*?)\*/g, '<em>$1</em>')).join('<br>');
  }).join('<p></p>');
}

const chatTime = value => value ? new Intl.DateTimeFormat('en-NG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' }).format(new Date(value)) : '';
const chatDayKey = value => value ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(value)) : '';
const chatDayLabel = value => {
  if (!value) return '';
  const key = chatDayKey(value), today = chatDayKey(new Date().toISOString()), yesterday = chatDayKey(new Date(Date.now() - 864e5).toISOString());
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  return new Intl.DateTimeFormat('en-NG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' }).format(new Date(value));
};
const chatStamp = value => value ? `${new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' }).format(new Date(value))} · ${chatTime(value)}` : 'Date unavailable';
function deleteAssistantChat(chatId) {
  if (assistantBusy) { toast('Wait for the current response to finish.'); return; }
  const chat = assistantSessions.find(item => item.id === chatId);
  if (!chat) return;
  openModal('Delete conversation', `<p>Delete “${esc(chat.title || 'New chat')}”? The conversation and all its messages will be removed permanently from this device and your cloud workspace.</p>`, 'Delete chat', () => {
    assistantSessions = assistantSessions.filter(item => item.id !== chatId);
    if (!assistantSessions.length) {
      const stamp = new Date().toISOString();
      assistantSessions = [{ id: `chat-${Date.now()}-${Math.random().toString(36).slice(2,8)}`, title: 'New chat', createdAt: stamp, updatedAt: stamp, messages: [] }];
    }
    if (!assistantSessions.some(item => item.id === activeAssistantChatId)) {
      const next = assistantSessions[assistantSessions.length - 1];
      activeAssistantChatId = next.id;
      assistantMessages = Array.isArray(next.messages) ? next.messages : [];
    }
    saveAssistantChats();
    if (window.WELLCOME_CLOUD?.ready && window.WELLCOME_CLOUD.deleteAssistantChat) {
      window.WELLCOME_CLOUD.deleteAssistantChat(chatId).catch(error => { console.error('[WELLCOME chat delete]', error); toast('Deleted on this device, but the cloud copy could not be removed. Try again when online.'); });
    }
    toast('Conversation deleted.');
  });
}
function renderVoiceHistoryMarkup(notes) {
  return notes.length
    ? notes.slice(0, 8).map(note => `
      <article class="voice-history-item" data-voice-note-id="${esc(note.id)}">
        <div class="voice-history-copy"><strong>${esc(note.title || 'Voice note')}</strong><small>${esc(chatStamp(note.at))}${note.durationSeconds ? ` · ${Math.floor(note.durationSeconds/60)}:${String(note.durationSeconds%60).padStart(2,'0')}` : ''} · ${esc(note.transcript.slice(0, 105) || 'No transcript available')}${note.transcript.length > 105 ? '…' : ''}</small><span class="voice-audio-state">${note.cloudSyncPending ? 'Cloud backup pending' : note.storagePath ? 'Cloud audio saved' : note.hasAudio ? 'Audio saved on this device' : 'Transcript only'}</span></div>
        ${note.hasAudio || note.storagePath ? `<button type="button" class="small-button voice-history-play" data-action="play-voice-note" data-note-id="${esc(note.id)}">Load recording</button>` : ''}
        <button type="button" class="voice-history-delete" data-action="delete-voice-note" data-note-id="${esc(note.id)}" aria-label="Delete voice note" title="Delete voice note">🗑</button>
        <div class="voice-history-player" data-player-for="${esc(note.id)}" hidden></div>
      </article>`).join('')
    : '<p class="muted voice-history-empty">Your saved voice notes will appear here.</p>';
}
function updateVoiceHistoryUI(notes) {
  const list = $('.voice-history-list');
  if (list) list.innerHTML = renderVoiceHistoryMarkup(notes);
  const summary = $('.voice-history-dropdown > summary small');
  if (summary) summary.textContent = `${notes.length} saved`;
}
function assistantPage() {
  let lastChatDay = '';
  const messages = assistantMessages.map((message, index) => {
    const dayKey = chatDayKey(message.at);
    const divider = dayKey && dayKey !== lastChatDay ? `<div class="chat-day-divider"><span>${esc(chatDayLabel(message.at))}</span></div>` : '';
    if (dayKey) lastChatDay = dayKey;
    return divider + `
    <article class="chat-message ${message.role === 'user' ? 'from-user' : 'from-assistant'}">
      <div class="chat-message-meta"><span class="chat-avatar">${message.role === 'user' ? 'You' : '✦'}</span><strong>${message.role === 'user' ? 'You' : 'WELLCOME AI'}</strong>${message.at ? `<time class="chat-message-time" datetime="${esc(message.at)}">${esc(chatTime(message.at))}</time>` : ''}</div>
      <div class="chat-message-content">${formatAssistantText(message.content)}</div>
      ${message.role === 'assistant' && message.aiProvider === 'Firebase AI Logic' ? `<div class="chat-inference-source" aria-label="AI inference source">${message.inferenceSource === 'ON_DEVICE' ? 'Processed on this device' : message.inferenceSource === 'IN_CLOUD' ? 'Processed in Firebase cloud' : 'Inference source not confirmed'}${message.appCheckTokenObtained ? ' · App Check token obtained' : ''}</div>` : ''}
      ${message.role === 'assistant' ? `<div class="chat-message-actions"><button class="text-button" type="button" data-action="copy-assistant-message" data-index="${index}">Copy response</button></div>` : ''}
    </article>
  `; }).join('');
  const history = [...assistantSessions].sort((a,b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).map((chat, index) => `
    <div class="assistant-history-item ${chat.id === activeAssistantChatId ? 'active' : ''}">
      <button type="button" class="assistant-history-open" data-action="open-assistant-chat" data-chat-id="${esc(chat.id)}" title="${esc(chat.title || 'New chat')}"><span class="assistant-history-title">${esc(chat.title || 'New chat')}</span><small>${esc(chatStamp(chat.createdAt))}</small></button>
      <button type="button" class="assistant-history-rename" data-action="rename-assistant-chat" data-chat-id="${esc(chat.id)}" aria-label="Rename ${esc(chat.title || 'chat')}" title="Rename chat">✎</button>
      <button type="button" class="assistant-history-delete" data-action="delete-assistant-chat" data-chat-id="${esc(chat.id)}" aria-label="Delete ${esc(chat.title || 'chat')}" title="Delete chat">🗑</button>
    </div>`).join('');

  const savedVoiceNotes = loadVoiceNotes();
  const voiceHistoryMarkup = renderVoiceHistoryMarkup(savedVoiceNotes);

  return pageHead(
    'YOUR BUSINESS PARTNER',
    'WELLCOME AI Assistant',
    'Speak your business activities or ask WELLCOME AI a question.'
  ) + `
    <section class="voice-note-panel voice-capture-primary" aria-labelledby="voiceNoteHeading">
      <div class="voice-note-heading"><div><span class="ai-label">YOUR BUSINESS, HANDS-FREE</span><h3 id="voiceNoteHeading">Record your business activities</h3><p>Just speak naturally. Mention orders, customers, payments, expenses, products or stock. WELLCOME will transcribe your words and organise each activity for review.</p></div><span class="voice-note-badge">Hybrid + offline fallback</span></div>
      <div class="voice-note-controls">
        <button type="button" class="primary-button" id="voiceRecordStart">● Start recording</button>
        <button type="button" class="outline-button" id="voiceRecordStop" hidden>■ Stop recording</button>
        <span id="voiceRecordingStatus" class="voice-recording-status" role="status">Ready when you are</span>
        <span id="voiceRecordingTimer" class="voice-recording-timer">00:00</span>
      </div>
      <audio id="voiceNotePlayback" controls hidden></audio>
      <label class="voice-transcript-label" for="voiceNoteTranscript">Your transcript <span id="voiceTranscriptSource">Speech recognition starts on this device when supported.</span></label>
      <textarea id="voiceNoteTranscript" rows="4" maxlength="12000" placeholder="Your words will appear here. You can correct the transcript before analysis…">${esc(voiceTranscriptDraft)}</textarea>
      <div class="voice-note-actions"><button type="button" class="secondary-button" id="voiceAnalyseButton" disabled>✦ Analyse and organise activities</button><button type="button" class="text-button" id="voiceClearButton">Clear note</button></div>
      <p class="voice-note-footnote">Clear information is extracted automatically. Missing or ambiguous details are flagged for your confirmation. Nothing is silently invented or recorded as a completed transaction.</p>
      <p id="voiceNoteError" class="voice-note-error" role="alert" hidden></p>
      <section id="voiceAnalysisResult" class="voice-analysis-result" aria-live="polite" ${voiceAnalysisState ? '' : 'hidden'}>
        <h4>${esc(voiceAnalysisState?.title || '')}</h4>
        <p class="voice-analysis-status">${esc(voiceAnalysisState?.status || '')}</p>
        <pre>${esc(voiceAnalysisState?.body || '')}</pre>
      </section>
      <details class="voice-history-dropdown"><summary><span>Saved voice notes</span><small>${savedVoiceNotes.length} saved</small></summary><div class="voice-history-list">${voiceHistoryMarkup}</div></details>
    </section>
    <div class="assistant-intro"><span class="ai-icon">✦</span><div><span class="ai-label">ASK WELLCOME</span><h3>Chat with your business assistant</h3><p>Ask questions about your business records, uploaded evidence, calculations or how to use WELLCOME.</p></div><button class="outline-button assistant-new-chat" type="button" data-action="new-assistant-chat">＋ New chat</button></div>
    <details class="assistant-history-dropdown"><summary><span>Chat history</span><small>${assistantSessions.length} saved chat${assistantSessions.length===1?'':'s'}</small></summary><nav class="assistant-history" aria-label="Saved conversations">${history || '<p class="muted">Your conversations will appear here.</p>'}</nav></details>
    <div class="assistant-message-region"><div class="assistant-swipe-hint" aria-hidden="true"><span>SWIPE</span><b>↕</b></div><div id="assistantMessages" class="assistant-messages" aria-live="polite" aria-relevant="additions text">
      ${messages || `<div class="empty-state"><div class="empty-icon">✦</div><h3>Hello! I'm WELLCOME AI.</h3><p>I'm ready to help you understand your business records.</p><p><strong>Try asking:</strong> How much money have I received?</p></div>`}
      ${assistantBusy ? '<div class="assistant-thinking" role="status"><span class="thinking-dots"><i></i><i></i><i></i></span><span><strong>WELLCOME AI</strong><small>Checking your business records and preparing a response…</small></span></div>' : ''}
    </div><div class="assistant-scroll-controls" aria-label="Conversation navigation"><button type="button" data-action="assistant-scroll-top" aria-label="Scroll to top" title="Scroll to top">↑</button><button type="button" data-action="assistant-scroll-bottom" aria-label="Scroll to latest message" title="Scroll to latest message">↓</button></div></div>
    <form id="assistantForm" class="ai-composer"><textarea id="assistantQuestion" name="question" rows="1" maxlength="1200" required placeholder="Message WELLCOME AI…" aria-label="Message WELLCOME AI" ${assistantBusy ? 'disabled' : ''}></textarea><div class="voice-ask-controls"><button type="button" id="voiceAskStart" class="voice-ask-button" aria-label="Ask WELLCOME by voice" title="Ask by voice">🎙</button><button type="button" id="voiceAskStop" class="voice-ask-button voice-ask-stop" aria-label="Stop voice question" title="Stop recording" hidden>■</button><small id="voiceAskStatus" class="voice-ask-status" role="status"><span class="voice-live-dot" aria-hidden="true"></span><span class="voice-ask-status-text">Ask by voice</span></small><span id="voiceAskTimer" class="voice-ask-timer" hidden>00:00</span></div><button class="primary-button" type="submit" aria-label="Send message" ${assistantBusy ? 'disabled' : ''}>↑</button><p class="composer-hint">Enter to send · Shift + Enter for a new line</p></form>
    <p class="muted assistant-disclaimer">AI answers use the business records available in this workspace. Verify important financial decisions against original records.</p>
  </section>`;
}

// Voice capture supports two distinct workflows: business activity capture and ask-by-voice.
let voiceRecorder = null;
let voiceStream = null;
let voiceRecognition = null;
let voiceChunks = [];
let voiceStartedAt = 0;
let voiceTimer = null;
let voiceFinalTranscript = '';
let voiceTranscriptDraft = '';
let voiceRecognitionAvailable = false;
let voiceMode = 'activity';
let voiceStarting = false;
let voiceStopRequested = false;
let voiceRecognitionEndPromise = null;
let resolveVoiceRecognitionEnd = null;
let voiceAnalysisState = null;
let voiceFinishing = false;
let voiceActivityStatus = 'Ready when you are';
let voiceChatStatus = 'Ask by voice';
let activeVoiceAudio = null;
function voiceElements(mode = voiceMode) {
  return mode === 'chat'
    ? {start:$('#voiceAskStart'),stop:$('#voiceAskStop'),status:$('#voiceAskStatus'),timer:$('#voiceAskTimer'),transcript:null,source:null,playback:null,analyse:null,error:null}
    : {start:$('#voiceRecordStart'),stop:$('#voiceRecordStop'),status:$('#voiceRecordingStatus'),timer:$('#voiceRecordingTimer'),transcript:$('#voiceNoteTranscript'),source:$('#voiceTranscriptSource'),playback:$('#voiceNotePlayback'),analyse:$('#voiceAnalyseButton'),error:$('#voiceNoteError')};
}
function voiceStatus(message, mode = voiceMode) {
  if (mode === 'chat') voiceChatStatus = message; else voiceActivityStatus = message;
  const el=voiceElements(mode).status;
  if(!el)return;
  const textNode=el.querySelector?.('.voice-ask-status-text');
  if(textNode)textNode.textContent=message; else el.textContent=message;
  const lower=String(message).toLowerCase();
  el.classList.toggle('is-recording', /recording|listening/.test(lower) && !/not recording|not available/.test(lower));
  el.classList.toggle('is-processing', /finishing|transcribing|processing/.test(lower));
}
function voiceError(message) { const el=voiceElements('activity').error; if(el){el.textContent=message;el.hidden=false;} }
function voiceElapsed(){
  const seconds=Math.max(0,Math.floor((Date.now()-voiceStartedAt)/1000));
  const value=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  for(const mode of ['activity','chat']){const el=voiceElements(mode).timer;if(el){el.textContent=value;el.hidden=false;}}
}
function loadVoiceNotes(){
  try { return JSON.parse(localStorage.getItem(storageKey('voice_notes')) || '[]').filter(x=>x && x.id && typeof x.transcript==='string'); }
  catch (_) { return Array.isArray(state.voice_notes) ? state.voice_notes : []; }
}
let voiceNotesRefreshTimer = null;
let voiceNotesRefreshInFlight = false;
async function refreshVoiceNotesFromCloud() {
  if (voiceNotesRefreshInFlight || !window.WELLCOME_CLOUD?.ready || !window.WELLCOME_CLOUD.loadCollection) return;
  voiceNotesRefreshInFlight = true;
  try {
    const cloudNotes = (await window.WELLCOME_CLOUD.loadCollection('voice_notes')).filter(note => note?.id && typeof note.transcript === 'string');
    const localNotes = loadVoiceNotes();
    const merged = new Map(cloudNotes.filter(note => note?.id).map(note => [String(note.id), note]));
    // Keep local-only notes while their upload/sync is pending; cloud wins for matching IDs.
    for (const note of localNotes) if (note?.id && note.cloudSyncPending && !merged.has(String(note.id))) merged.set(String(note.id), note);
    const next = [...merged.values()].sort((a,b) => String(b.at||'').localeCompare(String(a.at||''))).slice(0,50);
    const previousSignature = JSON.stringify(localNotes.map(note => [note.id,note.storagePath,note.cloudSyncPending,note.transcript]));
    const nextSignature = JSON.stringify(next.map(note => [note.id,note.storagePath,note.cloudSyncPending,note.transcript]));
    if (previousSignature !== nextSignature) {
      state.voice_notes = next;
      try { localStorage.setItem(storageKey('voice_notes'), JSON.stringify(next)); } catch (error) { console.warn('[WELLCOME voice] Could not update the local voice-note cache:', error); }
      if (state.view === 'assistant') updateVoiceHistoryUI(next);
    }
  } catch (error) {
    console.warn('[WELLCOME voice] Cross-device refresh did not complete:', error);
  } finally { voiceNotesRefreshInFlight = false; }
}
function startVoiceNotesRefresh() {
  if (voiceNotesRefreshTimer) clearInterval(voiceNotesRefreshTimer);
  refreshVoiceNotesFromCloud();
  voiceNotesRefreshTimer = setInterval(() => {
    if (!document.hidden && state.view === 'assistant') refreshVoiceNotesFromCloud();
  }, 3000);
}
async function saveVoiceNote(transcript, audioBlob){
  const clean=String(transcript||'').trim(); if(!clean&&!(audioBlob&&audioBlob.size))return null;
  const notes=loadVoiceNotes();
  const note={id:`voice-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,at:new Date().toISOString(),title:clean.slice(0,52)||'Voice recording',transcript:clean,hasAudio:!!(audioBlob&&audioBlob.size),audioMime:audioBlob?.type||'',audioSize:audioBlob?.size||0,durationSeconds:Math.max(0,Math.round((Date.now()-voiceStartedAt)/1000)),storagePath:null};
  if(audioBlob?.size){try{await saveEvidenceBlob(note.id,audioBlob);note.localAudioSaved=true;}catch(error){console.warn('Voice recording could not be cached locally:',error);}}
  note.cloudSyncPending = !!audioBlob?.size || !window.WELLCOME_CLOUD?.ready;
  notes.unshift(note); state.voice_notes=notes.slice(0,50);
  try { localStorage.setItem(storageKey('voice_notes'),JSON.stringify(state.voice_notes)); } catch(error) { console.warn('Voice note history could not be saved locally:',error); throw new Error('The transcript could not be saved on this device. Free some browser storage and try again.'); }
  if(window.WELLCOME_CLOUD?.ready){
    let metadataSynced = false;
    let uploadError = null;
    // Publish the note metadata first so another signed-in device can display it
    // while the larger audio file is still uploading.
    try {
      await window.WELLCOME_CLOUD.syncCollection('voice_notes',state.voice_notes);
      metadataSynced = true;
      if (!audioBlob?.size) note.cloudSyncPending = false;
      localStorage.setItem(storageKey('voice_notes'),JSON.stringify(state.voice_notes));
    } catch(error) {
      note.cloudSyncPending = true;
      console.warn('[WELLCOME] Voice note metadata sync is pending:',error);
    }
    if(audioBlob?.size){
      try {
        const uploaded = await window.WELLCOME_CLOUD.uploadVoiceNoteAudio(audioBlob,note);
        Object.assign(note,uploaded); note.localAudioSaved=true; note.cloudSyncPending=false;
        await window.WELLCOME_CLOUD.syncCollection('voice_notes',state.voice_notes);
        metadataSynced = true;
        localStorage.setItem(storageKey('voice_notes'),JSON.stringify(state.voice_notes));
      } catch(error) {
        uploadError = error; note.cloudSyncPending=true;
        try { localStorage.setItem(storageKey('voice_notes'),JSON.stringify(state.voice_notes)); } catch (_) {}
        console.warn('[WELLCOME] Voice audio upload or final metadata update is pending:', error);
      }
    }
    if (!metadataSynced) {
      window.dispatchEvent(new CustomEvent('wellcome:cloud-sync-error',{detail:{message:'Your recording is safe on this device, but it has not synced to your other devices yet. Please try again when your connection is stable.'}}));
    }
    if(uploadError) {
      window.dispatchEvent(new CustomEvent('wellcome:cloud-sync-error',{detail:{message:'Your voice note is visible in the cloud, but its audio backup is still pending. You can play the saved recording on this device.'}}));
    }
  }
  return note;
}
async function playVoiceNote(id, button){
  const note=loadVoiceNotes().find(item=>String(item.id)===String(id));if(!note)return;
  const player=document.querySelector(`[data-player-for="${CSS.escape(String(id))}"]`);if(!player)return;
  try{
    let blob=null;
    if(note.storagePath&&window.WELLCOME_CLOUD?.ready)blob=await window.WELLCOME_CLOUD.downloadVoiceNoteAudio(note);
    if(!blob)blob=await getEvidenceBlob(note.id);
    if(!blob)throw new Error(note.cloudSyncPending?'This recording is still being backed up. Please try again in a moment.':'This recording is not available on this device or in the cloud.');
    const previous=player.querySelector('audio');if(previous?.src?.startsWith('blob:'))URL.revokeObjectURL(previous.src);player.innerHTML='';const audio=document.createElement('audio');audio.controls=true;audio.preload='metadata';audio.setAttribute('aria-label',`Recording for ${note.title||'saved voice note'}`);audio.src=URL.createObjectURL(blob);player.append(audio);player.hidden=false;toast('Recording ready. Press play to listen.');
  }catch(error){console.warn('[WELLCOME voice] Playback could not be opened:',error);toast('We could not open this recording. Check your connection and try again.');}
}
function deleteVoiceNote(id){
  const notes=loadVoiceNotes(); const target=notes.find(note=>note.id===id); if(!target)return;
  openModal('Delete voice note',`<p>Delete this saved voice note and its audio recording?</p><p><strong>${esc(target.title||'Voice note')}</strong></p><p class="muted">This removes the saved copy from this business workspace and this device.</p>`,'Delete note',()=>{
    (async()=>{try{
      // Remove the binary first, then delete this exact cloud metadata row.
      // Do not reconcile the entire local list here: another device may have
      // a stale cache, and whole-list sync can accidentally restore deletions.
      if(target.storagePath&&window.WELLCOME_CLOUD?.ready)await window.WELLCOME_CLOUD.deleteVoiceNoteAudio(target);
      if(window.WELLCOME_CLOUD?.ready)await window.WELLCOME_CLOUD.deleteCollectionRecord('voice_notes', id);
      const remaining=notes.filter(note=>String(note.id)!==String(id));state.voice_notes=remaining;
      localStorage.setItem(storageKey('voice_notes'),JSON.stringify(remaining));
      await removeEvidenceBlob(id).catch(()=>{});render();toast(window.WELLCOME_CLOUD?.ready ? 'Voice note and recording deleted from your shared workspace.' : 'Voice note deleted from this device. Connect to sync the change across devices.');
    }catch(error){console.warn('[WELLCOME voice] Voice note deletion failed:',error);toast('We could not delete this voice note. Please try again.');}})();
  });
}
function classifyVoiceActivities(transcript){
  const text=String(transcript||'').trim(); const lower=text.toLowerCase(); const items=[];
  const rules=[
    ['customer',/\b(new customer|customer|client|registered|added customer)\b/i],
    ['order',/\b(order|orders|ordered|sales order)\b/i],
    ['payment',/\b(payment|paid|received|transfer|deposit|settled)\b/i],
    ['expense',/\b(expense|spent|spend|bought|purchase|cost|transport|fuel)\b/i],
    ['product_restock',/\b(restock|restocked|stock in|added stock|purchased stock|supplied)\b/i],
    ['product_sale',/\b(sold|sale|stock out|units sold)\b/i],
    ['stock_adjustment',/\b(stock adjustment|damaged|missing stock|expired)\b/i],
    ['evidence',/\b(receipt|invoice|proof|evidence|statement)\b/i]
  ];
  for(const [destination,pattern] of rules) if(pattern.test(lower)) items.push(destination);
  const amounts=[...text.matchAll(/(?:₦|NGN|N)\s?([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s?(?:naira|kobo)\b/gi)].map(m=>Number(String(m[1]||m[2]).replace(/,/g,''))).filter(Number.isFinite);
  const quantityMatch=lower.match(/\b(\d+)\s*(?:orders?|units?|items?|pieces?)\b/);
  const customerMatches=[...state.customers.map(c=>c.name).filter(Boolean)].filter(name=>lower.includes(String(name).toLowerCase()));
  const unique=[...new Set(items)];
  if(!unique.length) unique.push('unclear');
  const details=[];
  if(quantityMatch)details.push(`Quantity mentioned: ${quantityMatch[1]}`);
  if(amounts.length)details.push(`Amount(s) mentioned: ${amounts.map(money).join(', ')}`);
  if(customerMatches.length)details.push(`Existing customer match: ${customerMatches.join(', ')}`);
  return {
    mode:'local',
    transcript:text,
    summary:`Local analysis identified ${unique.length} activity type(s): ${unique.join(', ')}.`,
    items:unique.map(destination=>({destination,confidence:destination==='unclear'?'low':(details.length?'medium':'low'),details:details.length?details.join('; '):'No reliable amount, quantity or customer detail extracted.',missing:destination==='order'?'Confirm customer, item/service, quantity and order value as needed.':destination==='payment'?'Confirm payer, amount, date and payment reference as needed.':destination==='expense'?'Confirm expense description, amount and date as needed.':'Review details before saving.'})),
    note:'This local keyword-based fallback works without an AI provider. It identifies likely categories but does not create or save business transactions.'
  };
}
function renderLocalVoiceAnalysis(result){
  const body=`LOCAL FALLBACK ANALYSIS\n\n${result.summary}\n\n${result.items.map((item,i)=>`${i+1}. ${item.destination.toUpperCase()} — ${item.confidence.toUpperCase()} confidence\n${item.details}\n${item.missing}`).join('\n\n')}\n\n${result.note}\n\nTranscript:\n${result.transcript}`;
  assistantMessages.push({at:new Date().toISOString(),role:'user',content:`Analyse my business voice note:\n${result.transcript}`});
  assistantMessages.push({at:new Date().toISOString(),role:'assistant',content:body});
  saveAssistantMessages(); render();
}
function setVoiceRecordingButtons(mode, recording){
  const ui=voiceElements(mode);
  if(ui.start){ui.start.hidden=!!recording;ui.start.style.display=recording?'none':'';}
  if(ui.stop){ui.stop.hidden=!recording;ui.stop.style.display=recording?'inline-flex':'none';ui.stop.disabled=false;}
}
async function microphonePermissionState() {
  if (!navigator.permissions?.query) return 'unknown';
  try { const permission = await navigator.permissions.query({ name: 'microphone' }); return permission.state || 'unknown'; }
  catch (_) { return 'unknown'; }
}
async function startVoiceNote(mode = 'activity'){
  const ui=voiceElements(mode); if(!ui.start||voiceStarting||voiceFinishing||voiceRecorder?.state==='recording')return;
  voiceMode=mode; voiceFinalTranscript='';voiceChunks=[];voiceRecognitionAvailable=false;voiceStarting=true;voiceStopRequested=false;
  if(mode==='activity'){ui.error.hidden=true;ui.transcript.value='';voiceTranscriptDraft='';ui.analyse.disabled=true;}
  setVoiceRecordingButtons(mode,true);
  voiceStatus('Connecting to your microphone…',mode);
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){voiceStarting=false;setVoiceRecordingButtons(mode,false);ui.start.hidden=false;ui.stop.hidden=true;if(mode==='activity')voiceError('This browser cannot record audio. You can type the transcript manually.');else voiceStatus('Microphone recording is not supported in this browser.',mode);return;}
  try{
    const permissionState = await microphonePermissionState();
    if (permissionState === 'denied') throw Object.assign(new Error('Microphone access is blocked for this site. Change the site permission in your browser settings, then try again.'), { name: 'NotAllowedError' });
    voiceStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
    const mimeType=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
    voiceRecorder=new MediaRecorder(voiceStream,mimeType?{mimeType}:undefined);
    voiceRecorder.ondataavailable=event=>{if(event.data?.size)voiceChunks.push(event.data);};
    voiceRecorder.onstop=finishVoiceRecording;
    voiceRecorder.start(500);voiceStarting=false;voiceStartedAt=Date.now();
    if(voiceStopRequested){stopVoiceNote();return;}
    voiceElapsed();voiceTimer=setInterval(voiceElapsed,500);
    if(mode==='activity'){setVoiceRecordingButtons(mode,true);voiceStatus('Recording… speak naturally.',mode);}
    else{setVoiceRecordingButtons(mode,true);voiceStatus('Recording your question… speak now.',mode);}
    const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(SpeechRecognition){
      voiceRecognitionAvailable=true;voiceRecognition=new SpeechRecognition();voiceRecognition.continuous=true;voiceRecognition.interimResults=true;voiceRecognition.lang='en-NG';voiceRecognitionEndPromise=new Promise(resolve=>{resolveVoiceRecognitionEnd=resolve;});voiceRecognition.onend=()=>{resolveVoiceRecognitionEnd?.();resolveVoiceRecognitionEnd=null;};
      voiceRecognition.onresult=event=>{let interim='';for(let i=event.resultIndex;i<event.results.length;i++){const spoken=event.results[i][0]?.transcript||'';if(event.results[i].isFinal)voiceFinalTranscript+=`${spoken.trim()} `;else interim+=spoken;}
        const combined=(voiceFinalTranscript+interim).trim();
        if(mode==='activity'){const current=voiceElements('activity');if(current.transcript){current.transcript.value=combined;voiceTranscriptDraft=combined;}if(current.source)current.source.textContent='Live transcription on this device';if(current.analyse)current.analyse.disabled=!combined;}
        else {const field=$('#assistantQuestion');if(field){field.value=combined;field.dispatchEvent(new Event('input',{bubbles:true}));}voiceStatus('Listening — your words are appearing in the message box.',mode);}
      };
      voiceRecognition.onerror=event=>{
        if(event.error!=='no-speech'&&event.error!=='aborted')console.warn('On-device speech recognition:',event.error);
        if(event.error!=='aborted')voiceStatus('Live captions are unavailable here. We will transcribe after you stop.',mode);
      };
      try{voiceRecognition.start();}catch(error){console.warn('Speech recognition could not start:',error);voiceRecognitionAvailable=false;voiceStatus('We will turn your recording into text when you stop.',mode);}
    }else if(mode==='activity')ui.source.textContent='On-device speech recognition unavailable; cloud transcription will be used after recording.';
  }catch(error){
    voiceStarting=false;voiceStream?.getTracks().forEach(track=>track.stop());voiceStream=null;setVoiceRecordingButtons(mode,false);
    const message=error?.name==='NotAllowedError'?'WELLCOME cannot access your microphone. Check this site’s microphone permission in your browser settings, then try again.':'Recording could not start. Please check your microphone and try again.';
    console.warn('[WELLCOME voice] Microphone start failed:', error);
    if(mode==='activity'){ui.start.hidden=false;ui.stop.hidden=true;voiceError(message);voiceStatus('Not recording',mode);}else{ui.start.hidden=false;ui.stop.hidden=true;voiceStatus(message,mode);}
  }
}
function stopVoiceNote(){voiceStopRequested=true;try{voiceRecognition?.stop();}catch(_){}if(voiceRecorder?.state==='recording'){voiceRecorder.stop();}else if(!voiceStarting){setVoiceRecordingButtons(voiceMode,false);return;}const ui=voiceElements(voiceMode);if(ui.stop)ui.stop.disabled=true;voiceStatus('Finishing your recording and preparing the transcript…',voiceMode);}
async function finishVoiceRecording(){
  voiceFinishing=true;
  const mode=voiceMode; let ui=voiceElements(mode);clearInterval(voiceTimer);voiceTimer=null;if(ui.timer){ui.timer.hidden=true;ui.timer.textContent='00:00';}try{voiceRecognition?.stop();}catch(_){}if(voiceRecognitionEndPromise){await Promise.race([voiceRecognitionEndPromise,new Promise(resolve=>setTimeout(resolve,1200))]);}ui=voiceElements(mode);voiceRecognition=null;voiceRecognitionEndPromise=null;resolveVoiceRecognitionEnd=null;
  voiceStream?.getTracks().forEach(track=>track.stop());voiceStream=null;
  const mime=voiceRecorder?.mimeType||'audio/webm';const blob=new Blob(voiceChunks,{type:mime});
  if(mode==='activity'){
    if(blob.size){const url=URL.createObjectURL(blob);ui.playback.src=url;ui.playback.hidden=false;}
    setVoiceRecordingButtons(mode,false);
  }else{setVoiceRecordingButtons(mode,false);}
  let transcript=voiceFinalTranscript.trim();
  let transcriptionFailure='';
  if(!transcript && mode==='activity')transcript=String(ui.transcript.value||'').trim();
  // Browser speech recognition is not available in every mobile browser. When it
  // produces no text, send the recorded audio to the authenticated Supabase
  // transcription action rather than silently leaving only an audio playback.
  if(!transcript && blob.size){
    try{
      if(!window.wellcomeSupabase?.functions?.invoke)throw new Error('WELLCOME cloud connection is not ready. Sign in again, then retry.');
      if(blob.size>7*1024*1024)throw new Error('Recording exceeds the 7 MB transcription limit. Record a shorter note.');
      if(mode==='activity')ui.source.textContent='Transcribing audio…';
      else voiceStatus('Transcribing your question…',mode);
      const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>{const value=String(reader.result||'').split(',')[1]||'';if(!value)reject(new Error('The recorded audio could not be encoded.'));else resolve(value);};reader.onerror=()=>reject(new Error('Could not read recorded audio.'));reader.readAsDataURL(blob);});
      const transcriptionRequest=window.wellcomeSupabase.functions.invoke('smart-function',{body:{action:'transcribe_audio',audioBase64:base64,mimeType:mime.split(';')[0].toLowerCase(),fileName:`voice-note.${mime.includes('ogg')?'ogg':mime.includes('mp4')?'m4a':'webm'}`}});
      const {data,error}=await Promise.race([transcriptionRequest,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Cloud transcription timed out after 35 seconds. Your recording is saved; try a shorter note or check the transcription service.')),35000))]);
      if(error)throw new Error(error.message||'The transcription service could not be reached.');
      if(!data?.transcript)throw new Error(data?.error||'The transcription service returned no words. Make sure the updated smart-function is deployed.');
      transcript=String(data.transcript).trim();
      if(mode==='activity')ui.source.textContent=`Transcribed by ${data.provider||'cloud speech service'}`;
    }catch(error){
      // Supabase wraps non-2xx Edge Function responses in FunctionsHttpError.
      // Read the response body so the user sees the actual server-side cause
      // (missing provider key, expired session, unsupported audio, provider rejection, etc.).
      let detail=error?.message||String(error);
      const response=error?.context;
      if(response && typeof response.clone==='function'){
        try{
          const copy=response.clone();
          const payload=await copy.json();
          const serverMessage=payload?.error||payload?.message;
          if(serverMessage)detail=`HTTP ${response.status||'error'}: ${serverMessage}`;
          else if(payload)detail=`HTTP ${response.status||'error'}: ${JSON.stringify(payload)}`;
        }catch(_){
          try{const copy=response.clone();const body=await copy.text();if(body)detail=`HTTP ${response.status||'error'}: ${body.slice(0,500)}`;}catch(__){}
        }
      }
      transcriptionFailure=detail;
      console.warn('Voice transcription failed:',{message:detail,error});
    }
  }
  if(!transcript){
    const message=transcriptionFailure
      ? 'We saved your recording, but could not turn it into text. You can play it from Saved voice notes and try again later.'
      : 'We could not hear clear speech. Try speaking a little closer to the microphone and record again.';
    if (transcriptionFailure) console.warn('[WELLCOME voice] Transcription details:', transcriptionFailure);
    if(mode==='activity' && blob.size){
      try { await saveVoiceNote('',blob); voiceStatus('Audio recording saved. Transcription is unavailable; you can still play this recording from Saved voice notes.',mode); }
      catch(saveError) { console.warn('[WELLCOME voice] Audio-only note could not be saved:',saveError); voiceStatus('The recording could not be saved.',mode); voiceError('We could not save this recording. Check available device storage and try again.'); }
    } else voiceStatus(message,mode);
    if(mode==='activity')voiceError(message);
    voiceFinishing=false; voiceRecorder=null; voiceChunks=[]; render();
    return;
  }
  if(mode==='chat'){
    const field=$('#assistantQuestion');
    if(field){field.value=transcript;field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();}
    voiceStatus('Transcript ready. Review it in the message box, then tap Send.',mode);voiceFinishing=false;voiceRecorder=null;voiceChunks=[];return;
  }
  ui.transcript.value=transcript;voiceTranscriptDraft=transcript;ui.analyse.disabled=false;
  try{const saved=await saveVoiceNote(transcript,blob);voiceStatus(saved?.storagePath?'Recording and transcript backed up to your business cloud. Review and analyse it.':saved?.hasAudio?'Recording and transcript saved on this device. Cloud audio backup is pending.':'Transcript saved. No audio file was captured.','activity');}catch(error){console.warn('[WELLCOME voice] Voice note save failed:',error);voiceError('We could not save this voice note. Please check your connection and available device storage, then try again.');voiceStatus('Voice note was not saved.', 'activity');} finally { voiceFinishing=false; voiceRecorder=null; voiceChunks=[]; render(); }
}
function formatVoiceAnalysis(result){
  return `${result.summary}\n\n${result.items.map((item,i)=>`${i+1}. ${item.destination.toUpperCase()} — ${item.confidence.toUpperCase()} confidence\n${item.details}\n${item.missing}`).join('\n\n')}\n\n${result.note}\n\nTranscript:\n${result.transcript}`;
}
function updateVoiceAnalysis(title,status,body){
  voiceAnalysisState={title,status,body};
  const panel=$('#voiceAnalysisResult');
  if(panel){
    panel.hidden=false;
    const heading=panel.querySelector('h4'); if(heading)heading.textContent=title;
    const statusNode=panel.querySelector('.voice-analysis-status'); if(statusNode)statusNode.textContent=status;
    const content=panel.querySelector('pre'); if(content)content.textContent=body;
  }
}
async function analyseVoiceNote(){
  const transcript=String(voiceElements('activity').transcript?.value||voiceTranscriptDraft||'').trim();
  if(!transcript){voiceError('Record or type a transcript before analysing it.');return;}
  voiceTranscriptDraft=transcript;
  const local=classifyVoiceActivities(transcript);
  const prompt=`Analyse this voice-note transcript as one or more separate small-business activities. Identify every activity and route it to exactly one of: customer, order, payment, expense, evidence, product_restock, product_sale, stock_adjustment, or unclear. Return a concise review with one numbered item per activity. For each include destination, extracted details, missing/uncertain fields and confidence. Never invent names, dates, amounts, quantities, product names, customer names or references. Do not claim anything has been saved. Separate multiple activities. TRANSCRIPT:\n${transcript}`;
  const button=voiceElements('activity').analyse;
  const originalLabel=button?.textContent||'✦ Analyse and organise activities';
  if(button){button.disabled=true;button.textContent='Analysing…';}
  voiceStatus('Your recording has been received. Identifying activities…','activity');
  // Show an immediate, useful result before waiting for a remote AI provider.
  updateVoiceAnalysis('Voice note received','Identifying activities from your transcript…',formatVoiceAnalysis(local));
  try{
    const aiRequest=askWellcomeAI(prompt);
    const aiResult=await Promise.race([aiRequest,new Promise(resolve=>setTimeout(()=>resolve({fallback:true,timedOut:true}),25000))]);
    if(aiResult?.fallback){
      const completionStatus=aiResult?.timedOut?'AI response took too long. Your local activity analysis is complete.':'Local analysis completed. Review the proposed activities below.';
      updateVoiceAnalysis('Analysis complete',completionStatus,formatVoiceAnalysis(local));
      voiceStatus('Done — your activities have been identified. Review them below.','activity');
      toast('Voice note analysed. Review the activities below.');
    }else{
      const latest=assistantMessages.slice().reverse().find(message=>message.role==='assistant');
      const answer=String(latest?.content||'').trim();
      updateVoiceAnalysis('Analysis complete','WELLCOME AI has finished reviewing your voice note. Nothing has been saved yet.',answer||formatVoiceAnalysis(local));
      voiceStatus('Done — WELLCOME AI has reviewed your activities.','activity');
      toast('Analysis complete. Review the organised activities.');
    }
  }catch(error){
    console.error('Voice activity analysis failed:',error);
    updateVoiceAnalysis('Local analysis ready','AI analysis could not finish. The local review is available below.',formatVoiceAnalysis(local));
    voiceStatus('Local analysis completed; AI service was unavailable.','activity');
    voiceError(error?.message||'AI analysis could not finish. Your local activity review is available.');
  }finally{
    if(button){button.disabled=!String(voiceElements('activity').transcript?.value||'').trim();button.textContent=originalLabel;}
  }
}
function clearVoiceNote(){
  const ui=voiceElements('activity');if(voiceRecorder?.state==='recording'&&voiceMode==='activity'){stopVoiceNote();voiceStatus('Recording is finishing. Clear the draft after the recording has been saved.','activity');return;}
  ui.transcript.value='';voiceTranscriptDraft='';voiceAnalysisState=null;const analysisPanel=$('#voiceAnalysisResult');if(analysisPanel){analysisPanel.hidden=true;analysisPanel.querySelector('h4').textContent='';analysisPanel.querySelector('.voice-analysis-status').textContent='';analysisPanel.querySelector('pre').textContent='';}ui.playback.removeAttribute('src');ui.playback.hidden=true;ui.analyse.disabled=true;ui.error.hidden=true;ui.source.textContent='Speech recognition starts on this device when supported.';ui.timer.textContent='00:00';voiceStatus('Ready when you are','activity');voiceFinalTranscript='';voiceChunks=[];
}
function manualAssistantFallback(question) {
  const raw = String(question || '').trim();
  const q = raw.toLowerCase();
  const activeOrders = state.orders.filter(order => order.status !== 'cancelled');
  const validPayments = state.payments.filter(isFinancialPayment);
  const amount = rows => rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const fmt = money;
  const day = value => String(value?.transactionDate || value?.createdAt || value?.date || '').slice(0, 10);
  const today = new Date();
  const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const startMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const startLastMonth = new Date(today.getFullYear(), today.getMonth()-1, 1);
  const endLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);
  let from = '', to = '';
  if (/\b(today|today's)\b/.test(q)) from = to = iso(today);
  else if (/\byesterday\b/.test(q)) { const d = new Date(today); d.setDate(d.getDate()-1); from = to = iso(d); }
  else if (/\b(last month|previous month)\b/.test(q)) { from = iso(startLastMonth); to = iso(endLastMonth); }
  else if (/\b(this month|month to date|monthly|for the month)\b/.test(q)) { from = iso(startMonth); to = iso(today); }
  else if (/\b(this week|week to date)\b/.test(q)) { const d = new Date(today); d.setDate(d.getDate()-((d.getDay()+6)%7)); from=iso(d); to=iso(today); }
  const inPeriod = row => { const d=day(row); return (!from || (d>=from && d<=to)); };
  const orders = activeOrders.filter(inPeriod);
  const payments = validPayments.filter(inPeriod);
  const expenses = state.expenses.filter(inPeriod);
  const periodLabel = from ? ` (${from}${to!==from?` to ${to}`:''})` : '';
  const customerName = state.customers.find(c => q.includes(String(c.name||'').toLowerCase()) && c.name)?.name;

  if (/\b(hello|hi|hey|good morning|good afternoon|good evening)\b/.test(q)) return `Hello! I'm WELLCOME AI. I can analyse the business records currently saved in this workspace, calculate totals, compare customers and orders, identify outstanding balances, review expenses and evidence, and prepare business summaries. What would you like me to look into?`;
  if (/\b(stock|inventory|in stock|quantity left|products do i have)\b/.test(q)) return `I can't calculate stock levels yet because this WELLCOME workspace does not currently contain an inventory or stock ledger. I can analyse orders, payments, customers, expenses and uploaded evidence. Stock tracking would need a products-and-inventory feature with opening quantities, purchases and sales movements.`;
  if (/\b(create|make|record|add)\b/.test(q) && /\border\b/.test(q)) return `I can help you prepare an order. First, who is the customer, and what item or service are they ordering? I'll ask for the quantity and price next, then you can review the details in WELLCOME's order form before saving.`;
  if (/\b(report|business summary|performance|how is my business|business doing)\b/.test(q)) {
    const orderValue=amount(orders), received=amount(payments), spent=amount(expenses);
    const topCustomers=[...new Map(orders.map(o=>[String(o.customer||'Unknown'),{name:o.customer||'Unknown',value:0,count:0}])).values()];
    orders.forEach(o=>{const x=topCustomers.find(c=>c.name===(o.customer||'Unknown'));if(x){x.value+=Number(o.amount||0);x.count++;}});
    topCustomers.sort((a,b)=>b.value-a.value);
    const owing=orders.reduce((s,o)=>s+outstandingForOrder(o),0);
    return `## Business performance${periodLabel}\n\n- **Orders:** ${orders.length}\n- **Order value:** ${fmt(orderValue)}\n- **Recorded payments received:** ${fmt(received)}\n- **Recorded expenses:** ${fmt(spent)}\n- **Net recorded cash movement:** ${fmt(received-spent)}\n- **Outstanding order balances:** ${fmt(owing)}\n\n**Leading customers by order value**\n${topCustomers.slice(0,5).map((c,i)=>`${i+1}. ${c.name}: ${fmt(c.value)} across ${c.count} order(s)`).join('\n')||'No orders found for this period.'}\n\nThis report uses records in WELLCOME; payments are not independently verified against a bank or wallet.`;
  }
  if (/\b(customers|clients|customer list|client list)\b/.test(q) && !customerName) {
    const names=[...new Set([...state.customers.map(c=>c.name),...activeOrders.map(o=>o.customer)].filter(Boolean))];
    return `**Customers in this workspace**\n\n- Customer names: ${names.length}\n- Active orders: ${activeOrders.length}\n\n${names.sort((a,b)=>String(a).localeCompare(String(b))).map((name,i)=>`${i+1}. ${name}`).join('\n')||'No customer records are saved yet. Add a customer or create an order to begin building your customer list.'}`;
  }
  if (/\b(customer|client)\b/.test(q) && customerName) {
    const rows=activeOrders.filter(o=>String(o.customer||'').toLowerCase()===customerName.toLowerCase());
    const due=rows.reduce((s,o)=>s+outstandingForOrder(o),0);
    return `**${customerName}**\n\n- Orders: ${rows.length}\n- Total order value: ${fmt(amount(rows))}\n- Outstanding balance: ${fmt(due)}\n\n${rows.map(o=>`• ${o.description||'Order'} — ${fmt(o.amount)}; ${fmt(outstandingForOrder(o))} outstanding; ${o.status||'status not set'}`).join('\n')||'No active orders found.'}`;
  }
  if (/\b(top|best|largest|biggest)\b/.test(q) && /\bcustomer|client\b/.test(q)) {
    const byCustomer=new Map(); activeOrders.forEach(o=>{const k=o.customer||'Unknown';const x=byCustomer.get(k)||{name:k,orders:0,value:0,due:0};x.orders++;x.value+=Number(o.amount||0);x.due+=outstandingForOrder(o);byCustomer.set(k,x);});
    return `**Customers ranked by order value**\n\n${[...byCustomer.values()].sort((a,b)=>b.value-a.value).slice(0,10).map((c,i)=>`${i+1}. ${c.name} — ${fmt(c.value)} order value; ${fmt(c.due)} outstanding (${c.orders} orders)`).join('\n')||'No customer order records found.'}`;
  }
  if (/\b(outstanding|unpaid|hasn't paid|has not paid|owe|owed|balance due|who owes)\b/.test(q)) {
    const rows=orders.filter(o=>outstandingForOrder(o)>0).sort((a,b)=>outstandingForOrder(b)-outstandingForOrder(a));
    return rows.length?`**Outstanding balances${periodLabel}**\n\n${rows.map(o=>`• ${o.customer||'Unknown customer'} — ${o.description||'Order'}: ${fmt(outstandingForOrder(o))} outstanding (order ${fmt(o.amount)}; received ${fmt(receivedForOrder(o.id))}).`).join('\n')}\n\n**Total outstanding in this view: ${fmt(rows.reduce((s,o)=>s+outstandingForOrder(o),0))}.**`:`No outstanding balances found${periodLabel}.`;
  }
  if (/\b(unlinked|unmatched|not matched|not allocated)\b/.test(q) && /\b(payments?|money|transactions?)\b/.test(q)) {
    const rows=validPayments.filter(p=>!p.orderId);
    return `**Incoming payments not linked to an order**\n\n- Records: ${rows.length}\n- Total value: **${fmt(amount(rows))}**\n\n${rows.slice().sort((a,b)=>day(b).localeCompare(day(a))).slice(0,20).map(p=>`• ${day(p)||'Date unavailable'} — ${p.customer||'Unidentified payer'}: ${fmt(p.amount)} via ${p.method||'unspecified method'}${p.reference?` (ref ${p.reference})`:''}`).join('\n')||'All recorded payments are currently linked to an order.'}\n\nOpen Payments and use Match payment to allocate an incoming record. These entries are not independently bank-verified.`;
  }
  if (/\b(profit|net income|net cash|made|earned|business performance)\b/.test(q)) {
    const received=amount(payments), spent=amount(expenses);
    return `**Recorded cash performance${periodLabel}**\n\n- Payments recorded: ${fmt(received)}\n- Expenses recorded: ${fmt(spent)}\n- **Net recorded cash movement: ${fmt(received-spent)}**\n- Order value: ${fmt(amount(orders))}\n- Outstanding order balances: ${fmt(orders.reduce((sum,o)=>sum+outstandingForOrder(o),0))}\n\nThis is recorded cash movement, not audited accounting profit. It excludes unrecorded costs, taxes, inventory valuation and other adjustments.`;
  }
  if (/\b(payment|received|collected|income|money in|cash in)\b/.test(q)) {
    const rows=payments.sort((a,b)=>day(b).localeCompare(day(a)));
    return `**Recorded payments${periodLabel}**\n\n- Total received: **${fmt(amount(rows))}**\n- Payment records: ${rows.length}\n- Unlinked payments: ${rows.filter(p=>!p.orderId).length}\n\n${rows.slice(0,12).map(p=>`• ${day(p)||'Date unavailable'} — ${p.customer||'Unidentified payer'}: ${fmt(p.amount)} via ${p.method||'unspecified method'}${p.reference?` (ref ${p.reference})`:''}`).join('\n')||'No payment records found for this period.'}\n\nThese are recorded entries, not direct bank/wallet confirmations.`;
  }
  if (/\b(expense|spend|spent|spending|costs|money out)\b/.test(q)) {
    const rows=expenses.sort((a,b)=>day(b).localeCompare(day(a)));
    const cats=new Map(); rows.forEach(e=>cats.set(e.category||'Other',(cats.get(e.category||'Other')||0)+Number(e.amount||0)));
    return `**Recorded expenses${periodLabel}**\n\n- Total: **${fmt(amount(rows))}**\n- Entries: ${rows.length}\n\n**By category**\n${[...cats.entries()].sort((a,b)=>b[1]-a[1]).map(([k,v])=>`• ${k}: ${fmt(v)}`).join('\n')||'No expenses recorded for this period.'}\n\n${rows.slice(0,10).map(e=>`• ${day(e)||'Date unavailable'} — ${e.title||'Expense'}: ${fmt(e.amount)}`).join('\n')}`;
  }
  if (/\b(order|sales|revenue)\b/.test(q)) {
    return `**Orders${periodLabel}**\n\n- Active orders: ${orders.length}\n- Total order value: ${fmt(amount(orders))}\n- Received against these orders: ${fmt(orders.reduce((s,o)=>s+receivedForOrder(o.id),0))}\n- Outstanding: ${fmt(orders.reduce((s,o)=>s+outstandingForOrder(o),0))}\n\n${orders.slice().sort((a,b)=>day(b).localeCompare(day(a))).slice(0,15).map(o=>`• ${o.customer||'Unknown'} — ${o.description||'Order'}: ${fmt(o.amount)} (${fmt(outstandingForOrder(o))} outstanding; ${o.status||'status unknown'})`).join('\n')||'No orders found for this period.'}`;
  }
  if (/\b(evidence|receipt|invoice|document)\b/.test(q)) {
    const items=state.evidence||[];
    const missing=activeOrders.filter(o=>!items.some(d=>d.linkType==='order'&&d.linkId===o.id));
    return `**Evidence register**\n\n- Uploaded documents: ${items.length}\n- Analysed documents: ${items.filter(x=>x.extractionProcessedAt||x.extractedData?.extracted_text||x.extraction?.extracted_text).length}\n- Active orders without a linked document: ${missing.length}\n\n${items.slice(0,12).map(x=>`• ${x.name||'Untitled file'} — ${x.category||'Uncategorised'}; ${evidenceLinkLabel(x)}`).join('\n')||'No evidence documents are currently recorded.'}\n\nMissing attachments are evidence gaps, not proof that a transaction did not happen.`;
  }
  if (/\b(tour|how do i use|show me around|what can this app do|features)\b/.test(q)) return `Here's what WELLCOME can help you manage:\n\n• Overview — business snapshot.\n• Customers — customer profiles and order relationships.\n• Orders — sales, payments received and balances.\n• Payments — incoming payment records, matching and split allocations.\n• Expenses — business spending.\n• Evidence — upload, connect and review receipts and invoices.\n• Finance & Reconciliation — compare statement rows with recorded transactions.\n• Intelligence — financial trends and evidence gaps.\n• Audit history — review recorded changes.\n\nI can answer questions using the records currently loaded in this business workspace.`;
  if (/\b(help|what can you do|capabilities)\b/.test(q)) return `I can analyse WELLCOME's available customer, order, payment, expense and evidence records. Try: “Prepare this month's business report”, “Who owes me money?”, “Show my largest customers”, “How much did I spend last month?”, or “List payments that haven't been matched to an order”. I can't report stock quantities because inventory tracking isn't currently part of this workspace.`;
  return `I can help with that, but I need a little more detail to give you a useful answer. Are you asking about **customers, orders, payments, expenses, or uploaded evidence**? You can also ask me to prepare a business report for a particular period. I will only calculate from information actually recorded in this WELLCOME workspace.`;
}
function openTransactionCaseReport(report) {
  const escHtml=value=>String(value??'—').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const moneyText=value=>{const n=Number(value);return Number.isFinite(n)?new Intl.NumberFormat('en-NG',{style:'currency',currency:report.subject.currency||'NGN',maximumFractionDigits:2}).format(n):'Not available';};
  const dateText=value=>{if(!value)return 'Not recorded';const d=new Date(value);return Number.isNaN(d.getTime())?escHtml(value):d.toLocaleString();};
  const subject=report.subject||{};
  const findings=(report.findings||[]).map(f=>`<article class="finding"><span class="tag ${escHtml(f.severity)}">${escHtml(f.severity||'review')}</span><h3>${escHtml(f.message)}</h3><p>${escHtml(f.interpretation)}</p></article>`).join('')||'<p class="quiet">No review flags were identified by the available checks.</p>';
  const payments=(report.relatedPayments||[]).map(p=>`<tr><td>${escHtml(p.id)}</td><td>${escHtml(dateText(p.date))}</td><td>${escHtml(moneyText(p.amount))}</td><td>${escHtml(p.status)}</td><td>${escHtml(p.reference||'—')}</td></tr>`).join('');
  const evidence=(report.evidence||[]).map(e=>`<tr><td>${escHtml(e.name)}</td><td>${escHtml(e.category)}</td><td>${escHtml(e.extractionStatus||'Not extracted')}</td><td>${e.extractedAmount==null?'—':escHtml(moneyText(e.extractedAmount))}</td></tr>`).join('');
  const reportHtml=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WELLCOME Transaction Case Report</title><style>
  :root{color-scheme:light;font-family:Inter,Arial,sans-serif;color:#172033;background:#f3f5f9}*{box-sizing:border-box}body{margin:0;padding:34px 16px}.sheet{max-width:920px;margin:auto;background:#fff;border:1px solid #e3e8ef;border-radius:18px;overflow:hidden;box-shadow:0 14px 45px #17203312}.hero{padding:34px 40px;background:#142b4a;color:#fff}.brand{font-size:12px;font-weight:800;letter-spacing:2px;color:#b9d5ff}.hero h1{font-size:28px;margin:14px 0 8px}.hero p{margin:0;color:#d5e2f2;font-size:13px;line-height:1.6}.toolbar{display:flex;gap:10px;justify-content:flex-end;padding:18px 40px;border-bottom:1px solid #e8edf3}.toolbar button{border:0;border-radius:9px;padding:11px 16px;font-weight:700;cursor:pointer}.print{background:#1f5fae;color:#fff}.json{background:#edf2f8;color:#1d3553}.content{padding:30px 40px}.section{margin:0 0 28px}.section h2{font-size:16px;margin:0 0 14px;color:#183657}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.metric{padding:15px;border:1px solid #e6ebf1;border-radius:11px}.metric small{display:block;color:#64748b;font-size:10px;text-transform:uppercase;letter-spacing:.7px}.metric strong{display:block;margin-top:7px;font-size:15px;overflow-wrap:anywhere}.summary{line-height:1.65;color:#475569;font-size:13px}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:11px;border-bottom:1px solid #e8edf3;vertical-align:top}th{color:#64748b;font-size:10px;text-transform:uppercase;letter-spacing:.5px}.finding{padding:15px;border:1px solid #e5eaf0;border-radius:11px;margin:10px 0}.finding h3{font-size:13px;margin:9px 0 5px}.finding p{font-size:12px;color:#64748b;line-height:1.6;margin:0}.tag{display:inline-block;border-radius:20px;padding:4px 8px;background:#fff2d8;color:#8a5a00;font-size:10px;font-weight:800;text-transform:uppercase}.tag.information{background:#e8f2ff;color:#24568b}.tag.review{background:#fff2d8;color:#8a5a00}.notice{padding:15px;background:#f5f8fc;border-left:3px solid #6b91bd;border-radius:7px;color:#526174;font-size:12px;line-height:1.65}.quiet{color:#64748b;font-size:13px}.footer{padding:18px 40px;border-top:1px solid #e8edf3;color:#718096;font-size:11px;line-height:1.6}@media(max-width:650px){body{padding:0}.sheet{border-radius:0}.hero,.content{padding:25px 20px}.toolbar{padding:14px 20px}.grid{grid-template-columns:1fr 1fr}.hero h1{font-size:23px}}@media print{body{padding:0;background:#fff}.sheet{border:0;box-shadow:none;max-width:none}.toolbar{display:none}.hero{print-color-adjust:exact;-webkit-print-color-adjust:exact}.section{break-inside:avoid}}
  </style></head><body><main class="sheet"><header class="hero"><div class="brand">WELLCOME · BUSINESS EVIDENCE INTELLIGENCE</div><h1>Transaction Case Report</h1><p>Structured review of the selected workspace record and its linked evidence.</p></header><div class="toolbar"><button class="json" id="downloadJson">Download data (JSON)</button><button class="print" onclick="window.print()">Print / Save as PDF</button></div><div class="content"><section class="section"><h2>Case overview</h2><div class="grid"><div class="metric"><small>Record type</small><strong>${escHtml(String(subject.type||'').toUpperCase())}</strong></div><div class="metric"><small>Recorded amount</small><strong>${escHtml(moneyText(subject.amount))}</strong></div><div class="metric"><small>Recorded status</small><strong>${escHtml(subject.status)}</strong></div><div class="metric"><small>Customer / title</small><strong>${escHtml(subject.label)}</strong></div><div class="metric"><small>Transaction date</small><strong>${escHtml(dateText(subject.date))}</strong></div><div class="metric"><small>Reference</small><strong>${escHtml(subject.reference||'Not recorded')}</strong></div></div></section><section class="section"><h2>Review findings</h2>${findings}</section>${report.relatedOrder?`<section class="section"><h2>Related order</h2><div class="grid"><div class="metric"><small>Customer</small><strong>${escHtml(report.relatedOrder.customer)}</strong></div><div class="metric"><small>Order amount</small><strong>${escHtml(moneyText(report.relatedOrder.amount))}</strong></div><div class="metric"><small>Order status</small><strong>${escHtml(report.relatedOrder.status)}</strong></div></div></section>`:''}<section class="section"><h2>Related payment records</h2>${payments?`<div class="table-wrap"><table><thead><tr><th>Record ID</th><th>Date</th><th>Amount</th><th>Status</th><th>Reference</th></tr></thead><tbody>${payments}</tbody></table></div>`:'<p class="quiet">No related payment records were found.</p>'}</section><section class="section"><h2>Linked evidence</h2>${evidence?`<div class="table-wrap"><table><thead><tr><th>Document</th><th>Category</th><th>Extraction</th><th>Extracted amount</th></tr></thead><tbody>${evidence}</tbody></table></div>`:'<p class="quiet">No linked evidence was found for this case.</p>'}</section><section class="section"><h2>Scope and limitations</h2><p class="notice">${escHtml(report.scope)}</p><ul class="summary">${(report.limitations||[]).map(x=>`<li>${escHtml(x)}</li>`).join('')}</ul></section></div><footer class="footer">Generated ${escHtml(dateText(report.generatedAt))}. This report summarizes information available in the WELLCOME workspace. It is not independent bank confirmation, document authentication, or a finding of fraud or wrongdoing.</footer></main><script type="application/json" id="caseData">${JSON.stringify(report).replace(/</g,'\u003c')}</script><script>document.getElementById('downloadJson').addEventListener('click',()=>{const data=document.getElementById('caseData').textContent;const blob=new Blob([JSON.stringify(JSON.parse(data),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='wellcome-transaction-case.json';a.click();URL.revokeObjectURL(url);});</script></body></html>`;
  const reportWindow=window.open('','_blank');
  if(!reportWindow){const blob=new Blob([reportHtml],{type:'text/html'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`wellcome-transaction-case-${escHtml(subject.type||'record')}.html`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);toast('Your formatted case report was downloaded. Open the HTML file in your browser.');return;}
  reportWindow.document.open();reportWindow.document.write(reportHtml);reportWindow.document.close();
}

async function askWellcomeAI(question) {
  // Start on-device model initialization synchronously from the Ask interaction,
  // before awaited session work can consume Chrome's transient user activation.
  const hybridReady = window.WELLCOME_HYBRID_AI;
  const hybridPreparation = hybridReady
    ? hybridReady.prepareOnDeviceModel().catch(error => {
        console.info('Firebase hybrid preparation unavailable; existing AI providers remain available:', error);
        return false;
      })
    : Promise.resolve(false);
  const client = window.wellcomeSupabase;

  if (!client) {
    assistantMessages.push({ at: new Date().toISOString(), role: 'assistant', content: manualAssistantFallback(question) });
    saveAssistantMessages();
    render();
    return { fallback: true, provider: 'local' };
  }

  assistantMessages.push({ at: new Date().toISOString(),
    role: 'user',
    content: question
  });
  saveAssistantMessages();

  assistantBusy = true;
  render();

  try {
    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();

    if (sessionError || !sessionData.session) {
      throw new Error('Your session has expired. Please sign in again.');
    }

    // Primary: Firebase AI Logic hybrid inference (on-device when supported,
    // Firebase cloud otherwise). If unavailable, preserve the existing
    // authenticated Supabase smart-function Gemini/Groq fallback unchanged.
    try {
      const hybridModule = window.WELLCOME_HYBRID_AI;
      if (!hybridModule) throw new Error('Firebase AI module did not finish loading.');
      await hybridPreparation;
      const hybridResult = await hybridModule.getHybridAnswer({
        question,
        context: buildAssistantContext(),
        history: assistantMessages.slice(-9, -1).map(message => ({
          role: message.role === 'assistant' ? 'assistant' : 'user',
          content: String(message.content || '').slice(0, 3000)
        }))
      });
      assistantMessages.push({
        at: new Date().toISOString(),
        role: 'assistant',
        content: hybridResult.answer,
        aiProvider: 'Firebase AI Logic',
        inferenceSource: hybridResult.inferenceSource,
        appCheckTokenObtained: hybridResult.appCheckTokenObtained === true
      });
      saveAssistantMessages();
      return { fallback: false, provider: 'Firebase AI Logic' };
    } catch (hybridError) {
      console.warn('Firebase hybrid inference unavailable; trying existing Supabase AI provider:', hybridError);
    }

    const { data, error } = await client.functions.invoke(
  'smart-function',
  {
    body: {
      question,
      context: buildAssistantContext(),
      history: assistantMessages.slice(-9, -1).map(message => ({
        role: message.role === 'assistant' ? 'assistant' : 'user',
        content: String(message.content || '').slice(0, 3000)
      }))
    }
  }
);

    if (error) {
      throw error;
    }

    if (!data || !data.answer) {
      throw new Error(data?.error || 'The AI did not return an answer.');
    }

    assistantMessages.push({ at: new Date().toISOString(),
      role: 'assistant',
      content: data.answer
    });
    saveAssistantMessages();
    return { fallback: false, provider: 'Supabase smart-function' };

  } catch (error) {
    console.error('WELLCOME AI request failed:', {
      name: error?.name,
      message: error?.message,
      context: error?.context,
      cause: error?.cause
    });

    const status = error?.context?.status || error?.status || error?.context?.response?.status;
    const underlyingMessage = error?.context?.message || error?.cause?.message || error?.message || '';
    const rateLimited = Number(status) === 429 || /rate.?limit|quota|resource exhausted|too many requests/i.test(underlyingMessage);
    const fallbackAnswer = manualAssistantFallback(question);
    // Keep the assistant useful during provider outages and quota limits.
    // The local business-aware engine answers from records already loaded in this workspace.
    assistantMessages.push({ at: new Date().toISOString(), role: 'assistant', content: fallbackAnswer });
    saveAssistantMessages();
    return { fallback: true, provider: 'local' };

  } finally {
    assistantBusy = false;
    render();

    const messageBox = $('#assistantMessages');

    if (messageBox) {
      messageBox.scrollTop = messageBox.scrollHeight;
    }
    const composer = $('#assistantQuestion');
    if (composer) { composer.style.height = 'auto'; composer.focus({ preventScroll: true }); }
  }
}

  
function updateProfileChrome() {
  const name=String(state.settings.ownerName||'').trim();
  const fallback=String(state.settings.businessName||'W').trim();
  const initials=(name||fallback).split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()||'').join('')||'W';
  const image=state.settings.profileImageDataUrl||'';
  ['sidebarProfileAvatar','topbarProfileAvatar'].forEach(id=>{const node=document.getElementById(id);if(node)node.innerHTML=image?`<img src="${esc(image)}" alt="Profile picture">`:esc(initials);});
  const nameNode=$('#sidebarProfileName');if(nameNode)nameNode.textContent=name||'Business Owner';
  const metaNode=$('#sidebarProfileMeta');if(metaNode)metaNode.textContent=state.settings.businessName||'My workspace';
}

function restoreVoiceCaptureUI() {
  const active = voiceStarting || voiceFinishing || voiceRecorder?.state === 'recording';
  const mode = voiceMode;
  if (state.view === 'assistant' || state.view === 'overview') {
    for (const currentMode of ['activity', 'chat']) {
      const ui = voiceElements(currentMode);
      if (ui.status) voiceStatus(currentMode === 'chat' ? voiceChatStatus : voiceActivityStatus, currentMode);
      if (ui.timer && active && currentMode === mode) {
        ui.timer.hidden = false;
        ui.timer.textContent = `${String(Math.floor(Math.max(0, Date.now()-voiceStartedAt)/60000)).padStart(2,'0')}:${String(Math.floor(Math.max(0, Date.now()-voiceStartedAt)/1000)%60).padStart(2,'0')}`;
      }
      if (currentMode === mode) setVoiceRecordingButtons(currentMode, active);
    }
  }
}
function render() {
  updateProfileChrome();
  const pages = {
    overview,
    orders: ordersPage,
    inventory: () => window.WELLCOME_INVENTORY?.render() || '<p>Inventory module is loading.</p>',
    payments: paymentsPage,
    customers: customersPage,
    expenses: expensesPage,
    evidence: evidencePage,
    audit: auditTrailPage,
    finance: financePage,
    intelligence: intelligencePage,
    assistant: assistantPage,
    settings: settingsPage
  };

  root.innerHTML = pages[state.view]();
  restoreVoiceCaptureUI();
  if (state.view === 'assistant') { const box = $('#assistantMessages'); if (box) box.scrollTop = box.scrollHeight; }
}

  function openModal(title, body, submitLabel, onSubmit) { const old=$('#activeDialog'); old?.remove(); const dialog=document.createElement('dialog'); dialog.id='activeDialog'; dialog.className='app-dialog'; dialog.innerHTML=`<form class="dialog-form" id="activeForm"><div class="dialog-heading"><div><p class="eyebrow">WELLCOME WORKSPACE</p><h2>${title}</h2></div><button type="button" class="close-button" data-action="close-dialog" aria-label="Close">×</button></div>${body}<div class="dialog-actions"><button type="button" class="outline-button" data-action="close-dialog">Cancel</button><button class="primary-button" type="submit">${submitLabel}</button></div></form>`; document.body.append(dialog); dialog.showModal(); $('#activeForm',dialog).addEventListener('submit',e=>{e.preventDefault(); const data=Object.fromEntries(new FormData(e.currentTarget).entries()); if(onSubmit(data)!==false){dialog.close();dialog.remove();render();}}); }
  function showWelcomeIntro(manual = false) {
    if (document.getElementById('welcomeIntroDialog')) return;
    const steps = [
      { icon: 'W', title: 'Welcome to WELLCOME', body: 'WELLCOME is a business workspace that keeps your orders, payments, customers, expenses and supporting documents connected in one place, so you always know what was sold, what has been paid and where the proof is.' },
      { icon: '▤', title: 'Record your business', body: 'Add customers, create orders, then record payments against them. WELLCOME works out what is paid, partly paid or still owing, and tracks your expenses beside it.' },
      { icon: '▧', title: 'Keep your evidence', body: 'Upload invoices and receipts in Evidence and link each one to an order, payment or expense. WELLCOME reads the document, keeps its history and lets you download a clean receipt.' },
      { icon: '☰', title: 'Find your way around', body: 'Use the menu on the left to move between Overview, Orders, Payments, Customers, Expenses, Evidence, Audit history, Finance, Intelligence and the AI Assistant. On a phone, tap the ☰ button at the top to open it. Tap your picture to open Settings, and use Sign out in the menu when you are done.' },
      { icon: '✦', title: 'See the full picture', body: 'Overview, Finance and Intelligence summarise how the business is doing, Audit history shows what changed and when, and the AI Assistant answers questions about your own records.' }
    ];
    let index = 0;
    const dialog = document.createElement('dialog');
    dialog.id = 'welcomeIntroDialog'; dialog.className = 'app-dialog welcome-intro';
    const paint = () => {
      const step = steps[index]; const last = index === steps.length - 1;
      dialog.innerHTML = `<div class="dialog-form welcome-intro-card"><div class="welcome-intro-icon" aria-hidden="true">${step.icon}</div><p class="eyebrow">GETTING STARTED · ${index + 1} OF ${steps.length}</p><h2>${esc(step.title)}</h2><p class="welcome-intro-body">${esc(step.body)}</p><div class="welcome-intro-dots" aria-hidden="true">${steps.map((_, i) => `<i class="${i === index ? 'on' : ''}"></i>`).join('')}</div><div class="dialog-actions"><button type="button" class="outline-button" data-intro="${last ? 'back' : 'skip'}">${last ? 'Back' : (index ? 'Skip' : 'Skip intro')}</button><button type="button" class="primary-button" data-intro="${last ? 'done' : 'next'}">${last ? 'Get started' : 'Next'}</button></div></div>`;
    };
    dialog.addEventListener('click', event => {
      const action = event.target.closest('[data-intro]')?.dataset.intro; if (!action) return;
      if (action === 'next') { index++; paint(); }
      else if (action === 'back') { index--; paint(); }
      else { dialog.close(); dialog.remove(); if (!manual) setView('overview'); }
    });
    dialog.addEventListener('cancel', () => { dialog.remove(); });
    paint(); document.body.append(dialog); dialog.showModal();
  }
  function newCustomer(existing = null) {
    const c=existing||{};
    openModal(existing?'Edit customer':'Add customer',`<label>Customer name<input name="name" value="${esc(c.name||'')}" placeholder="e.g. Ada Okafor" required maxlength="100"></label><label>Email address (optional)<input name="email" type="email" value="${esc(c.email||'')}" placeholder="ada@example.com" maxlength="160"></label><label>Phone number (optional)<input name="phone" value="${esc(c.phone||'')}" placeholder="080…" maxlength="30"></label><label>Notes (optional)<textarea name="notes" rows="3" maxlength="500" placeholder="Useful customer details">${esc(c.notes||'')}</textarea></label>`,existing?'Save changes':'Save customer',d=>{const name=d.name.trim();if(!name){toast('Enter the customer name.');return false;}const duplicate=state.customers.find(x=>x.name.trim().toLowerCase()===name.toLowerCase()&&x.id!==c.id);if(duplicate&&!existing){const useExisting=window.confirm(`A customer named “${duplicate.name}” already exists.\n\nOK: use the existing customer and do not create a duplicate.\nCancel: create a separate new customer with this name.`);if(useExisting){toast(`Using the existing customer: ${duplicate.name}.`);return true;}}else if(duplicate&&existing){toast('Another customer already has this name. Change the name before saving this edit.');return false;}if(existing){Object.assign(existing,{name,email:d.email.trim(),phone:d.phone.trim(),notes:d.notes.trim(),updatedAt:now()});}else{state.customers.unshift({id:id(),name,email:d.email.trim(),phone:d.phone.trim(),notes:d.notes.trim(),createdAt:now()});}persist('customers');state.dateFrom='';state.dateTo='';if(!existing)state.view='customers';toast(existing?'Customer updated.':'Customer saved and added to the customer register.');});
  }
  function newOrder() {
    const customerOptions = state.customers
      .slice()
      .sort((a,b)=>a.name.localeCompare(b.name))
      .map(c=>`<option value="${esc(c.name)}"></option>`)
      .join('');
    openModal('Create an order',`<label>Search customer by name<input name="customerSearch" list="orderCustomerSuggestions" placeholder="Type a customer name…" autocomplete="off" required maxlength="100"><datalist id="orderCustomerSuggestions">${customerOptions}</datalist></label><button type="button" class="text-button inline-customer-toggle" id="toggleInlineCustomer">＋ Create a new customer</button><div id="inlineCustomerFields" class="inline-customer-fields" hidden><p class="muted">Create the customer here and WELLCOME will link the new profile to this order.</p><label>New customer name<input name="newCustomerName" id="newCustomerName" maxlength="100" placeholder="Customer's full name"></label><label>Email (optional)<input name="newCustomerEmail" type="email" maxlength="160" placeholder="name@example.com"></label><label>Phone (optional)<input name="newCustomerPhone" maxlength="30" placeholder="Phone number"></label></div><label>Order description<input name="description" placeholder="e.g. 2 pairs of shoes" required maxlength="160"></label><label>Order date<input name="transactionDate" type="date" value="${localDate()}" required></label><label>Amount (₦)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Payment status<select name="status"><option value="pending">Awaiting payment</option><option value="paid">Paid</option></select></label><p class="muted">Search and select an existing customer, or create a new customer without leaving this order.</p>`, 'Save order', d=>{
      const typedName=String(d.customerSearch||'').trim();
      const creatingNew=Boolean(String(d.newCustomerName||'').trim());
      let customer=null;
      if(typedName&&!creatingNew){
        const matchedCustomer=state.customers.find(c=>c.name.trim().toLowerCase()===typedName.toLowerCase());
        if(matchedCustomer){
          const useExisting=window.confirm(`“${matchedCustomer.name}” already exists in this workspace.\n\nOK: link this order to the existing customer.\nCancel: create a separate new customer with the same name.`);
          if(useExisting) customer=matchedCustomer;
          else { setInline(true,typedName); toast('Enter the new customer details, then save the order again.'); return false; }
        }
      }
      if(creatingNew){
        const newName=String(d.newCustomerName||'').trim();
        if(!newName){toast('Enter the new customer name.');return false;}
        const duplicate=state.customers.find(c=>c.name.trim().toLowerCase()===newName.toLowerCase());
        if(duplicate){const useExisting=window.confirm(`“${duplicate.name}” already exists.\n\nOK: use the existing customer.\nCancel: create a separate new customer with the same name.`);if(useExisting)customer=duplicate;else{customer={id:id(),name:newName,email:String(d.newCustomerEmail||'').trim(),phone:String(d.newCustomerPhone||'').trim(),notes:'',createdAt:now()};state.customers.unshift(customer);persist('customers');}}
        else{customer={id:id(),name:newName,email:String(d.newCustomerEmail||'').trim(),phone:String(d.newCustomerPhone||'').trim(),notes:'',createdAt:now()};state.customers.unshift(customer);persist('customers');}
      }
      if(!customer){
        if(typedName){setInline(true,typedName);toast(`“${typedName}” is not saved yet. Check the new customer details below, then press Save order to create them.`);}
        else toast('Search for a customer or create a new one.');
        return false;
      }
      const amount=Number(d.amount);
      if(!Number.isFinite(amount)||amount<=0){toast('Enter an amount greater than zero.');return false;}
      const order={id:id(),customerId:customer.id,customer:customer.name,description:d.description.trim(),amount,status:d.status,transactionDate:d.transactionDate||localDate(),createdAt:now()};
      state.orders.unshift(order);recordOrderEvent('order_created',order,'Original order entry created');
      persist('orders');
      if(d.status==='paid'){
        const initialPayment={id:id(),orderId:order.id,customerId:customer.id,customer:customer.name,amount,method:'Marked paid with order',source:'status_action',transactionDate:order.transactionDate,createdAt:now()};state.payments.unshift(initialPayment);recordPaymentEvent('payment_recorded',initialPayment,'Payment recorded when order was created as paid');
        persist('payments');
      }
      state.dateFrom='';state.dateTo='';state.view='orders';
      toast(`Order linked to ${customer.name}.`);
    });
    const toggle=$('#toggleInlineCustomer');const fields=$('#inlineCustomerFields');const nameInput=$('#newCustomerName');
    // While the new-customer panel is open the search box must not be required, otherwise the browser blocks the order.
    function setInline(opening,prefill=''){const search=$('#activeForm [name="customerSearch"]');fields.hidden=!opening;toggle.textContent=opening?'− Use an existing customer':'＋ Create a new customer';nameInput.required=opening;if(search){search.required=!opening;if(opening)search.value='';}if(opening){if(prefill)nameInput.value=prefill;nameInput.focus();}}
    toggle?.addEventListener('click',()=>setInline(fields.hidden));
  }
  function newIncomingPayment() {
    const sources=['PalmPay','OPay','Bank transfer','Cash deposit','POS','Cash','Other'];
    const sourceOptions=sources.map(source=>`<option value="${esc(source)}">${esc(source)}</option>`).join('');
    openModal('Add incoming payment',`<p class="muted">Save money received before deciding which customer or order it belongs to. This is a manual record; WELLCOME is not connected to your bank or wallet.</p><label>Amount received (₦)<input name="amount" type="number" min="0.01" step="0.01" required placeholder="e.g. 30000"></label><label>Payment source<select name="method" required>${sourceOptions}</select></label><label>Sender name (optional)<input name="customer" maxlength="100" placeholder="Name shown in transaction history"></label><label>Transaction reference (optional)<input name="reference" maxlength="120" placeholder="Provider transaction ID"></label><label>Date received<input name="transactionDate" type="date" value="${localDate()}" required></label><p class="notice">The payment will be saved as awaiting match. It will not change any customer's debt until you allocate it.</p>`, 'Save incoming payment',d=>{
      const amount=Number(d.amount);
      if(!Number.isFinite(amount)||amount<=0){toast('Enter an amount greater than zero.');return false;}
      const reference=String(d.reference||'').trim();
      if(reference&&state.payments.some(p=>p.reference&&String(p.reference).trim().toLowerCase()===reference.toLowerCase()&&String(p.method||'').toLowerCase()===String(d.method||'').toLowerCase()&&p.status!=='reversed')){toast('A payment with this transaction reference already exists. Check the existing record before adding another.');return false;}
      const sender=String(d.customer||'').trim();
      const payment={id:id(),orderId:null,customerId:null,customer:sender||'Unallocated payment',amount,method:String(d.method||'Other'),reference,transactionDate:d.transactionDate||localDate(),createdAt:now()};
      state.payments.unshift(payment);recordPaymentEvent('incoming_payment_captured',payment,`Incoming payment captured from ${payment.method}${reference?` · Reference ${reference}`:''}. Awaiting customer/order match.`);persist('payments');state.dateFrom='';state.dateTo='';state.view='payments';render();toast('Incoming payment saved. Match it to a customer or order when ready.');
    });
  }

  function newPayment(selectedOrderId = '') {
    const eligibleOrders = state.orders.filter(o=>outstandingForOrder(o)>0 && o.status!=='cancelled');
    const options = eligibleOrders.map(o=>`<option value="${esc(o.id)}" ${o.id===selectedOrderId?'selected':''}>${esc(o.customer)} — ${esc(o.description)} · due ${money(outstandingForOrder(o))}</option>`).join('');
    const selectedOrder = eligibleOrders.find(o=>o.id===selectedOrderId);
    openModal('Record a payment',`<label>Match to order (optional)<select name="orderId"><option value="">No matching order</option>${options}</select></label><label>Customer / payer name<input name="customer" value="${esc(selectedOrder?.customer||'')}" placeholder="Enter payer name for an unlinked payment" maxlength="100" ${selectedOrder?'readonly':''}></label><label>Payment date<input name="transactionDate" type="date" value="${localDate()}" required></label><label>Amount received (₦)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Payment method / reference<input name="method" placeholder="Bank transfer, cash, card…" maxlength="100"></label><p class="muted">${selectedOrder?`Remaining balance on this order: <strong>${money(outstandingForOrder(selectedOrder))}</strong>. If the payment is higher, WELLCOME will ask how to record the excess.`:'Choose an order to link this payment, or leave it unlinked and enter the payer name.'}</p>`, 'Save payment',d=>{
      const amount=Number(d.amount);
      if(!Number.isFinite(amount)||amount<=0){toast('Enter an amount greater than zero.');return false;}
      const order=d.orderId?state.orders.find(x=>x.id===d.orderId):null;
      if(d.orderId&&!order){toast('That order could not be found. Refresh and try again.');return false;}
      const balance=order?outstandingForOrder(order):0; const excess=order?Math.max(0,amount-balance):0;
      const customer=order?order.customer:d.customer.trim();
      if(!customer){toast('Enter the customer or payer name, or select an order.');return false;}
      const savePayment = excessTreatment => {
        const newPaymentRecord={id:id(),orderId:order?.id||null,customer,amount,appliedAmount:order?Math.min(amount,balance):amount,excessAmount:excess,excessTreatment,method:d.method.trim()||'Manual record',source:'manual',transactionDate:d.transactionDate||localDate(),createdAt:now()}; state.payments.unshift(newPaymentRecord); recordPaymentEvent('payment_recorded',newPaymentRecord,'Original payment entry created');
        if(order){syncOrderStatus(order);persist('orders');}
        if(excessTreatment==='customer_credit'){state.customerCredits=read('customerCredits');state.customerCredits.push({id:id(),customer,amount:excess,orderId:order.id,createdAt:now()});persist('customerCredits');}
        if(excessTreatment==='refund_payable'){state.refunds=read('refunds');state.refunds.push({id:id(),customer,amount:excess,orderId:order.id,status:'payable',createdAt:now()});persist('refunds');}
        persist('payments'); state.dateFrom='';state.dateTo='';state.view='payments'; render();
        toast(excess?`Payment recorded. Excess ${money(excess)} saved as ${excessTreatment==='customer_credit'?'customer credit':'refund payable'}; no refund has been sent.`:order?`Payment recorded. ${money(outstandingForOrder(order))} remains due.`:'Unlinked payment recorded.');
      };
      if(excess>0){
        openModal('Payment exceeds the outstanding balance',`<p class="muted">This payment is <strong>${money(excess)}</strong> higher than the order's remaining balance. Choose how to record the excess. No money will be transferred or refunded by WELLCOME.</p><label class="choice-option"><input type="radio" name="excessTreatment" value="customer_credit" checked> Keep it as customer credit</label><label class="choice-option"><input type="radio" name="excessTreatment" value="refund_payable"> Record a refund payable</label>`, 'Record payment', choice => { if(!['customer_credit','refund_payable'].includes(choice.excessTreatment)){toast('Choose how to record the excess.');return false;} savePayment(choice.excessTreatment); });
        return false;
      }
      savePayment('');
    });
  }
  function newExpense() { const categories=[...new Set(['Operations','Inventory','Delivery','Marketing','Utilities','Staff',...(state.settings.customExpenseCategories||[])])]; const options=categories.map(c=>`<option>${esc(c)}</option>`).join(''); openModal('Add an expense',`<label>Expense name<input name="title" placeholder="e.g. Generator maintenance" required maxlength="120"></label><label>Category<select name="category" id="expenseCategory">${options}<option value="Other">Other</option></select></label><label id="customExpenseWrap" hidden>Specify expense category<input name="customCategory" id="customExpenseCategory" maxlength="60" placeholder="e.g. Equipment maintenance"></label><label>Expense date<input name="transactionDate" type="date" value="${localDate()}" required></label><label>Amount (₦)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Description (optional)<textarea name="description" rows="2" maxlength="300" placeholder="Add useful context"></textarea></label>`, 'Save expense',d=>{const amount=Number(d.amount);const category=d.category==='Other'?d.customCategory.trim():d.category;if(!Number.isFinite(amount)||amount<=0){toast('Enter an amount greater than zero.');return false;}if(!String(d.title||'').trim()){toast('Enter an expense name.');return false;}if(!category){toast('Specify the expense category.');return false;}if(d.category==='Other'){state.settings.customExpenseCategories=[...new Set([...(state.settings.customExpenseCategories||[]),category])];persist('settings');}state.expenses.unshift({id:id(),title:d.title.trim(),category,description:d.description.trim(),amount,transactionDate:d.transactionDate||localDate(),createdAt:now()});persist('expenses');state.dateFrom='';state.dateTo='';state.view='expenses';toast('Expense saved and added to the expense register.');}); const select=$('#expenseCategory'); const wrap=$('#customExpenseWrap'); const custom=$('#customExpenseCategory'); const sync=()=>{const show=select.value==='Other';wrap.hidden=!show;custom.required=show;}; select.addEventListener('change',sync); }
  function showEvidenceHistory(item){
    getOriginalEvidenceBlob(item).catch(error=>console.warn('Evidence file prefetch failed:',error));
    const relatedPayment=item.linkType==='payment'?state.payments.find(x=>x.id===item.linkId):null;
    const relatedOrder=item.linkType==='order'?state.orders.find(x=>x.id===item.linkId):relatedPayment?state.orders.find(x=>x.id===relatedPayment.orderId):null;
    const relatedExpense=item.linkType==='expense'?state.expenses.find(x=>x.id===item.linkId):null;
    const events=(state.evidenceEvents||[]).filter(x=>x.evidenceId===item.id).sort((a,b)=>String(a.recordedAt).localeCompare(String(b.recordedAt)));
    const ext=(item.name.split('.').pop()||'').toLowerCase();
    const dialog=document.createElement('dialog');dialog.id='activeDialog';dialog.className='app-dialog evidence-dialog';
    const previewMarkup=(['pdf','png','jpg','jpeg','webp','gif','bmp'].includes(ext)||(item.mimeType||'').startsWith('image/'))?'<div class="evidence-preview" id="evidencePreview">Loading document preview…</div>':`<div class="evidence-preview evidence-file-fallback"><p>Preview is not available for this file type in the browser.</p><button class="outline-button" data-action="download-evidence" data-id="${esc(item.id)}">Download file</button></div>`;
    dialog.innerHTML=`<div class="dialog-form"><div class="dialog-heading"><div><p class="eyebrow">EVIDENCE RECORD</p><h2>${esc(item.name)}</h2><p class="muted">${esc(item.category)} · ${(Number(item.size||0)/1024/1024).toFixed(2)} MB</p></div><button type="button" class="close-button" data-action="close-dialog" aria-label="Close">×</button></div>${previewMarkup}<section class="history-details"><h3>Document details</h3><p>Uploaded: ${item.createdAt?exactTimestamp(item.createdAt):'Date unavailable'}</p><p>Record ID: ${esc(item.id)}</p><p>Linked record: ${esc(evidenceLinkLabel(item))}</p>${relatedPayment?`<p>Payment: ${esc(relatedPayment.customer)} · ${money(relatedPayment.amount)}</p>`:''}${relatedOrder?`<p>Order: ${esc(relatedOrder.description)} · ${esc(relatedOrder.customer)} · ${money(relatedOrder.amount)}</p>`:''}${relatedExpense?`<p>Expense: ${esc(relatedExpense.title)} · ${money(relatedExpense.amount)}</p>`:''}</section><section class="history-details"><h3>Document history</h3>${events.length?`<div class="payment-history-list">${events.map(ev=>`<p><strong>${esc(ev.action||'Document event')}</strong><small>${exactTimestamp(ev.recordedAt)}</small><span>${esc(ev.details||'')} · Actor: ${esc(ev.actor||'Workspace user')}</span></p>`).join('')}</div>`:`<p class="muted">Original upload recorded at ${item.createdAt?exactTimestamp(item.createdAt):'unknown time'}. No later edit events are recorded. The current local prototype does not provide a server-enforced audit trail.</p>`}</section><div class="dialog-actions"><button type="button" class="outline-button" data-action="close-dialog">Close</button><details class="evidence-overflow-menu"><summary aria-label="More document actions" title="More actions"><span aria-hidden="true">⋮</span></summary><div class="evidence-overflow-options"><button type="button" data-action="download-evidence-pdf" data-id="${esc(item.id)}" title="Welcome Evidence: document details and history only">Download PDF</button><button type="button" data-action="download-evidence" data-id="${esc(item.id)}" title="One PDF: Welcome Evidence details and history first, then the original document">Download file</button><button type="button" data-action="share-evidence" data-id="${esc(item.id)}">Share</button><button type="button" data-action="open-with-evidence" data-id="${esc(item.id)}">Open with another app</button></div></details></div></div>`;
    document.body.append(dialog);dialog.showModal();
    const preview=dialog.querySelector('#evidencePreview');
    getOriginalEvidenceBlob(item).then(async blob=>{
      if(blob) evidenceBlobCache.set(item.id, blob);
      if(!blob){preview.textContent='The stored file content is missing. Please upload this document again.';return;}
      const imageMime=(blob.type&&blob.type.startsWith('image/'))?blob.type:({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp'}[ext]||'');
      const mime=ext==='pdf'?'application/pdf':imageMime||blob.type||'application/octet-stream';
      const fileBlob=blob instanceof Blob && blob.type===mime ? blob : new Blob([blob],{type:mime});
      const url=URL.createObjectURL(fileBlob);dialog.dataset.objectUrl=url;
      if(ext==='pdf'){
        preview.classList.add('pdf-preview-shell');
        const toolbar=document.createElement('div');toolbar.className='pdf-toolbar';
        const prev=document.createElement('button');prev.type='button';prev.className='small-button';prev.textContent='Previous';
        const pageLabel=document.createElement('span');pageLabel.textContent='Loading PDF…';
        const next=document.createElement('button');next.type='button';next.className='small-button';next.textContent='Next';
        const zoomOut=document.createElement('button');zoomOut.type='button';zoomOut.className='small-button';zoomOut.textContent='−';zoomOut.setAttribute('aria-label','Zoom out');
        const zoomIn=document.createElement('button');zoomIn.type='button';zoomIn.className='small-button';zoomIn.textContent='+';zoomIn.setAttribute('aria-label','Zoom in');
        toolbar.append(prev,pageLabel,next,zoomOut,zoomIn);preview.replaceChildren(toolbar);
        const canvas=document.createElement('canvas');canvas.className='pdf-page-canvas';canvas.setAttribute('aria-label','PDF page');preview.append(canvas);
        const fallback=document.createElement('p');fallback.className='preview-fallback-link';
        const openLink=document.createElement('a');openLink.href=url;openLink.target='_blank';openLink.rel='noopener';openLink.textContent='Open original PDF in a new tab';
        const downloadLink=document.createElement('button');downloadLink.type='button';downloadLink.className='text-button';downloadLink.dataset.action='download-evidence-pdf';downloadLink.dataset.id=item.id;downloadLink.textContent='Download WELLCOME report PDF';
        fallback.append(openLink,document.createTextNode(' · '),downloadLink);preview.after(fallback);
        if(!window.pdfjsLib){pageLabel.textContent='PDF viewer library unavailable. You can still open the original PDF or download the WELLCOME report PDF.';return;}
        window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const pdf=await window.pdfjsLib.getDocument({data:await fileBlob.arrayBuffer()}).promise;
        let pageNumber=1,scale=1.15,renderTask=null;
        const drawPage=async()=>{if(renderTask){try{renderTask.cancel();}catch(_){}}const page=await pdf.getPage(pageNumber);const viewport=page.getViewport({scale});const ratio=window.devicePixelRatio||1;canvas.width=Math.floor(viewport.width*ratio);canvas.height=Math.floor(viewport.height*ratio);canvas.style.width=`${Math.floor(viewport.width)}px`;canvas.style.height=`${Math.floor(viewport.height)}px`;const context=canvas.getContext('2d');context.setTransform(ratio,0,0,ratio,0,0);renderTask=page.render({canvasContext:context,viewport});await renderTask.promise;pageLabel.textContent=`Page ${pageNumber} of ${pdf.numPages}`;prev.disabled=pageNumber<=1;next.disabled=pageNumber>=pdf.numPages;};
        prev.addEventListener('click',()=>{if(pageNumber>1){pageNumber--;drawPage().catch(showPdfError);}});
        next.addEventListener('click',()=>{if(pageNumber<pdf.numPages){pageNumber++;drawPage().catch(showPdfError);}});
        zoomOut.addEventListener('click',()=>{scale=Math.max(.5,scale-.15);drawPage().catch(showPdfError);});
        zoomIn.addEventListener('click',()=>{scale=Math.min(2.5,scale+.15);drawPage().catch(showPdfError);});
        function showPdfError(error){console.error('PDF page render failed',error);pageLabel.textContent='Could not render this PDF page. Open or download the original PDF.';}
        await drawPage();
      }else if(mime.startsWith('image/')){
        const img=document.createElement('img');img.alt=`Receipt or evidence image: ${item.name}`;img.src=url;img.addEventListener('error',()=>{preview.textContent='This image format cannot be previewed by this browser. Download the original image.';},{once:true});preview.replaceChildren(img);
      }else{preview.textContent='Preview is not available for this file type. Use Download file.';}
    }).catch(err=>{console.error('Evidence preview failed',err);if(preview)preview.textContent='Could not load this file preview. Try downloading the original.';});
    dialog.addEventListener('close',()=>{if(dialog.dataset.objectUrl)URL.revokeObjectURL(dialog.dataset.objectUrl);dialog.remove();},{once:true});
  }

  const evidenceBlobCache = new Map();
  async function getOriginalEvidenceBlob(item) {
    if (evidenceBlobCache.has(item.id)) return evidenceBlobCache.get(item.id);
    const blob = item.storagePath && window.WELLCOME_CLOUD?.ready
      ? await window.WELLCOME_CLOUD.downloadEvidence(item)
      : await getEvidenceBlob(item.id);
    if (blob) evidenceBlobCache.set(item.id, blob);
    return blob;
  }
  function evidenceMime(item, blob) {
    const ext=(item.name.split('.').pop()||'').toLowerCase();
    const byExt={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv'};
    return item.mimeType && item.mimeType!=='application/octet-stream' ? item.mimeType : (blob.type || byExt[ext] || 'application/octet-stream');
  }
  async function downloadEvidenceOriginal(item) {
    try {
      const blob=await getOriginalEvidenceBlob(item);
      if(!blob) throw new Error('The original file could not be found. Please upload it again.');
      const mime=evidenceMime(item,blob);
      const fileBlob=blob instanceof Blob && blob.type===mime ? blob : new Blob([blob],{type:mime});
      const url=URL.createObjectURL(fileBlob);
      const link=document.createElement('a');
      link.href=url; link.download=item.name || 'WELLCOME-evidence'; link.style.position='fixed'; link.style.left='-10000px'; link.rel='noopener';
      document.body.append(link); link.click(); link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      toast('Your original file download has started.');
    } catch(error) {
      console.error('Evidence download failed:',error);
      toast(error?.message || 'Could not download the original file.');
    }
  }
  function saveBlobAsFile(blob, filename) {
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url; link.download=filename; link.rel='noopener'; link.style.position='fixed'; link.style.left='-10000px';
    document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),120000);
  }
  const evidenceBaseName = item => (item.name||'evidence').replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|]+/g,'-').slice(0,80) || 'evidence';
  function receiptData(item, originalIncluded) {
    const events=(state.evidenceEvents||[]).filter(x=>x.evidenceId===item.id).sort((a,b)=>String(a.recordedAt).localeCompare(String(b.recordedAt)));
    const linkedPayment=item.linkType==='payment'?state.payments.find(x=>x.id===item.linkId):null;
    const linkedOrder=item.linkType==='order'?state.orders.find(x=>x.id===item.linkId):linkedPayment?state.orders.find(x=>x.id===linkedPayment.orderId):null;
    const linkedExpense=item.linkType==='expense'?state.expenses.find(x=>x.id===item.linkId):null;
    const linkedLines=[
      ...(linkedPayment?[['Payment',`${linkedPayment.customer||'Unknown payer'} - ${money(linkedPayment.amount)}`]]:[]),
      ...(linkedOrder?[['Order',`${linkedOrder.customer||'Unknown customer'} - ${linkedOrder.description||''} - ${money(linkedOrder.amount)}`]]:[]),
      ...(linkedExpense?[['Expense',`${linkedExpense.title||''} - ${money(linkedExpense.amount)}`]]:[])
    ];
    const x=item.extractedData||null;
    const extracted=x?[['Document type',x.document_type],['Issuer',x.issuer],['Recipient',x.recipient],['Document number',x.document_number],['Issue date',x.issue_date],['Due date',x.due_date],['Currency',x.currency],['Subtotal',x.subtotal],['Tax',x.tax],['Total',x.total],['Amount paid',x.amount_paid],['Balance due',x.balance_due],['Payment reference',x.payment_reference]].filter(([,v])=>v!==null&&v!==undefined&&v!=='').map(([k,v])=>[k,typeof v==='number'?v.toLocaleString('en-NG'):String(v)]):[];
    return {
      fileName:item.name||'Document', category:item.category||'Other',
      sizeLabel:item.size?`${(Number(item.size)/1024/1024).toFixed(2)} MB`:'',
      generatedAt:exactTimestamp(new Date().toISOString()),
      recordId:item.id, uploadedAt:item.createdAt?exactTimestamp(item.createdAt):'Date unavailable',
      linkedLabel:evidenceLinkLabel(item), linkedLines, extracted,
      history:events.map(ev=>({action:ev.action||'Document event',when:exactTimestamp(ev.recordedAt),details:ev.details||'',actor:ev.actor||'Workspace user'})),
      originalIncluded
    };
  }
  const isMergeableEvidence = (item, blob) => {
    const ext=(String(item.name||'').split('.').pop()||'').toLowerCase();
    const type=String(item.mimeType||blob?.type||'').toLowerCase();
    return ['pdf','png','jpg','jpeg','webp','gif','bmp'].includes(ext) || type==='application/pdf' || /^image\/(png|jpeg|webp|gif|bmp)$/.test(type);
  };
  // "Download PDF": a formatted receipt-style PDF with the document details and history.
  async function downloadEvidencePdf(item) {
    try {
      toast('Preparing your evidence receipt…');
      let PDFLib;
      try { PDFLib=await window.WELLCOME_RECEIPT.loadPdfLib(); }
      catch (loadError) { saveBlobAsFile(buildEvidenceReportPdf(item),`${evidenceBaseName(item)}-wellcome-report.pdf`); toast('The formatted receipt could not load, so a plain details and history PDF was downloaded.'); return; }
      const doc=await window.WELLCOME_RECEIPT.buildReceipt(PDFLib,receiptData(item,false));
      saveBlobAsFile(new Blob([await doc.save()],{type:'application/pdf'}),`${evidenceBaseName(item)}-WELLCOME-receipt.pdf`);
      toast('Receipt PDF downloaded.');
    } catch(error) {
      console.error('Receipt PDF failed:',error);
      toast(error?.message || 'Could not create the receipt PDF.');
    }
  }
  // ---- Welcome Evidence PDF -------------------------------------------------
  // One PDF: WELLCOME EVIDENCE header, document details and document history at the top,
  // then the original document behind it. Used by "Download file" and "Open with another app".
  const evidencePdfCache = new Map();
  const evidencePdfReady = new Map();
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const evidencePdfKey = item => `${item.id}:${(state.evidenceEvents||[]).filter(x=>x.evidenceId===item.id).length}:${item.linkType||''}:${item.linkId||''}`;
  function showBusy(message) {
    let chip=$('#busyChip');
    if(!chip){chip=document.createElement('div');chip.id='busyChip';chip.className='busy-chip';chip.setAttribute('role','status');chip.innerHTML='<span class="busy-spinner" aria-hidden="true"></span><span class="busy-text"></span>';document.body.append(chip);}
    chip.querySelector('.busy-text').textContent=message;
    chip.classList.add('show');
    clearTimeout(showBusy.timer); showBusy.timer=setTimeout(hideBusy,30000); // safety net: never leave it on screen
  }
  function hideBusy() { clearTimeout(showBusy.timer); const chip=$('#busyChip'); if(chip){chip.classList.remove('show');} }
  function buildEvidencePdf(item) {
    const key=evidencePdfKey(item);
    for (const k of [...evidencePdfCache.keys()]) if (k.startsWith(`${item.id}:`) && k!==key) { evidencePdfCache.delete(k); evidencePdfReady.delete(k); }
    if (evidencePdfCache.has(key)) return evidencePdfCache.get(key);
    const pending=(async()=>{
      const blob=await getOriginalEvidenceBlob(item);
      if(!blob){const e=new Error('The original file could not be found. Please upload it again.');e.name='MissingOriginal';throw e;}
      const PDFLib=await window.WELLCOME_RECEIPT.loadPdfLib();
      let merged=isMergeableEvidence(item,blob);
      let doc=await window.WELLCOME_RECEIPT.buildReceipt(PDFLib,receiptData(item,merged));
      if (merged) {
        try { await window.WELLCOME_RECEIPT.appendOriginal(PDFLib,doc,blob,item.name,evidenceMime(item,blob)); }
        catch (mergeError) { console.warn('Original could not be merged:',mergeError); merged=false; doc=await window.WELLCOME_RECEIPT.buildReceipt(PDFLib,receiptData(item,false)); }
      }
      const filename=`WELLCOME-Evidence-${evidenceBaseName(item)}.pdf`;
      const pdfBlob=new Blob([await doc.save()],{type:'application/pdf'});
      const result={blob:pdfBlob,file:new File([pdfBlob],filename,{type:'application/pdf'}),filename,merged};
      evidencePdfReady.set(key,result);
      return result;
    })();
    evidencePdfCache.set(key,pending);
    pending.catch(()=>{evidencePdfCache.delete(key);evidencePdfReady.delete(key);});
    return pending;
  }
  // "Download PDF": the Welcome Evidence details and history on their own (no original attached).
  async function downloadEvidencePdf(item) {
    showBusy('Preparing your Welcome Evidence PDF…');
    try {
      let PDFLib;
      try { PDFLib=await window.WELLCOME_RECEIPT.loadPdfLib(); }
      catch (loadError) { saveBlobAsFile(buildEvidenceReportPdf(item),`${evidenceBaseName(item)}-wellcome-report.pdf`); toast('The formatted PDF builder could not load, so a plain details and history PDF was downloaded.'); return; }
      const doc=await window.WELLCOME_RECEIPT.buildReceipt(PDFLib,receiptData(item,false));
      saveBlobAsFile(new Blob([await doc.save()],{type:'application/pdf'}),`WELLCOME-Evidence-${evidenceBaseName(item)}-details.pdf`);
      toast('Welcome Evidence details and history downloaded.');
    } catch(error) {
      console.error('Evidence PDF failed:',error);
      toast(error?.message || 'Could not create the PDF.');
    } finally { hideBusy(); }
  }
  // "Download file": Welcome Evidence PDF (details + history first) followed by the original document.
  async function downloadEvidenceBundle(item) {
    showBusy('Preparing your Welcome Evidence PDF…');
    try {
      let result;
      try { result=await buildEvidencePdf(item); }
      catch (buildError) {
        if (buildError?.name==='MissingOriginal') throw buildError;
        console.error('Welcome Evidence PDF could not be built:',buildError);
        saveBlobAsFile(buildEvidenceReportPdf(item),`${evidenceBaseName(item)}-wellcome-report.pdf`);
        await wait(500); await downloadEvidenceOriginal(item);
        toast('The formatted PDF builder could not load (check your internet connection). A plain details and history PDF and the original file were downloaded instead.');
        return;
      }
      saveBlobAsFile(result.blob,result.filename);
      if (result.merged) toast('Downloaded: Welcome Evidence PDF with document details and history first, then the original document.');
      else { await wait(500); await downloadEvidenceOriginal(item); toast('Welcome Evidence PDF downloaded. This file type cannot be placed inside a PDF, so the original was downloaded separately.'); }
    } catch(error) {
      console.error('Complete file download failed:',error);
      toast(error?.message || 'Could not prepare the file.');
    } finally { hideBusy(); }
  }

  function buildEvidenceReportPdf(item) {
    const events=(state.evidenceEvents||[]).filter(x=>x.evidenceId===item.id).sort((a,b)=>String(a.recordedAt).localeCompare(String(b.recordedAt)));
    const linkedPayment=item.linkType==='payment'?state.payments.find(x=>x.id===item.linkId):null;
    const linkedOrder=item.linkType==='order'?state.orders.find(x=>x.id===item.linkId):linkedPayment?state.orders.find(x=>x.id===linkedPayment.orderId):null;
    const linkedExpense=item.linkType==='expense'?state.expenses.find(x=>x.id===item.linkId):null;
    const lines=[
      'WELLCOME - BUSINESS EVIDENCE REPORT','',
      `File name: ${item.name||'Unavailable'}`,`Category: ${item.category||'Other'}`,
      `Uploaded: ${item.createdAt?exactTimestamp(item.createdAt):'Unavailable'}`,
      `Record ID: ${item.id}`,`Linked record: ${evidenceLinkLabel(item)}`,
      ...(linkedPayment?[`Payment: ${linkedPayment.customer||'Unknown payer'} - ${money(linkedPayment.amount)}`]:[]),
      ...(linkedOrder?[`Order: ${linkedOrder.customer||'Unknown customer'} - ${linkedOrder.description||''} - ${money(linkedOrder.amount)}`]:[]),
      ...(linkedExpense?[`Expense: ${linkedExpense.title||''} - ${money(linkedExpense.amount)}`]:[]),
      '', 'DOCUMENT HISTORY',
      ...(events.length?events.flatMap(ev=>[`${ev.action||'Document event'} - ${exactTimestamp(ev.recordedAt)}`,`${ev.details||''} (Actor: ${ev.actor||'Workspace user'})`,'']):['Only the original upload is recorded. No later document events are available.']),
      '', 'This report records WELLCOME workspace details. It does not establish document authenticity or payment settlement.'
    ];
    const ascii=value=>String(value??'').normalize('NFKD').replace(/[₦]/g,'NGN ').replace(/[^\x20-\x7E]/g,'?');
    const wrap=(text,max=88)=>{const words=ascii(text).split(/\s+/);const out=[];let line='';for(const word of words){if((line+' '+word).trim().length>max){if(line)out.push(line);line=word;}else line=(line+' '+word).trim();}out.push(line);return out;};
    const wrapped=lines.flatMap(line=>line===''?['']:wrap(line));
    const pages=[];for(let i=0;i<wrapped.length;i+=48)pages.push(wrapped.slice(i,i+48));
    const objects=[];const add=obj=>{objects.push(obj);return objects.length;};
    const catalogId=add('');const pagesId=add('');const fontId=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const pageIds=[];
    pages.forEach(pageLines=>{
      let stream='BT /F1 10 Tf 48 750 Td 14 TL\n';
      pageLines.forEach((line,index)=>{const escaped=ascii(line).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');stream+=`(${escaped}) Tj\nT*\n`;});
      stream+='ET';
      const contentId=add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      const pageId=add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
      pageIds.push(pageId);
    });
    objects[catalogId-1]=`<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId-1]=`<< /Type /Pages /Kids [${pageIds.map(id=>`${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
    let pdf='%PDF-1.4\n%WELLCOME\n';const offsets=[0];
    objects.forEach((obj,index)=>{offsets.push(pdf.length);pdf+=`${index+1} 0 obj\n${obj}\nendobj\n`;});
    const xrefOffset=pdf.length;pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
    offsets.slice(1).forEach(offset=>{pdf+=`${String(offset).padStart(10,'0')} 00000 n \n`;});
    pdf+=`trailer\n<< /Size ${objects.length+1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return new Blob([pdf],{type:'application/pdf'});
  }
  async function downloadEvidenceReportPdf(item) {
    const blob=buildEvidenceReportPdf(item);
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');link.href=url;link.download=`${(item.name||'evidence').replace(/\.[^.]+$/,'')}-wellcome-report.pdf`;link.style.position='fixed';link.style.left='-10000px';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    toast('Evidence details and history PDF downloaded.');
  }

  function chooseEvidenceDownload(item) {
    const old=$('#evidenceDownloadDialog');old?.remove();
    const dialog=document.createElement('dialog');dialog.id='evidenceDownloadDialog';dialog.className='app-dialog';
    dialog.innerHTML=`<div class="dialog-form"><div class="dialog-heading"><div><p class="eyebrow">DOWNLOAD EVIDENCE</p><h2>${esc(item.name)}</h2><p class="muted">Choose what you want to save.</p></div><button type="button" class="close-button" data-action="close-download-choice" aria-label="Close">×</button></div><div class="dialog-actions download-choice-actions"><button type="button" class="outline-button" data-action="download-evidence-original" data-id="${esc(item.id)}">Download original file</button><button type="button" class="primary-button" data-action="download-evidence-report" data-id="${esc(item.id)}">Download WELLCOME PDF report</button></div></div>`;
    document.body.append(dialog);dialog.showModal();
  }

  async function shareEvidenceFile(item) {
    try {
      const blob = evidenceBlobCache.get(item.id) || await getOriginalEvidenceBlob(item);
      if (!blob) throw new Error('The original file could not be found. Please upload it again.');
      const file = new File([blob], item.name || 'WELLCOME-evidence', { type: evidenceMime(item, blob) });
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({ files: [file], title: item.name || 'Business evidence' });
        toast('The device share sheet was opened. Choose the app or contact to share this file.');
        return;
      }
      await downloadEvidenceOriginal(item);
      toast('This browser cannot share files directly. The original file was downloaded so you can attach it to a message.');
    } catch (error) {
      if (error?.name === 'AbortError') return;
      console.error('Share evidence failed:', error);
      toast(error?.message || 'Could not share this evidence file.');
    }
  }
  function canShareFile(file) { try { return !!navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] })); } catch (_) { return false; } }
  // Opens the share sheet for the Welcome Evidence PDF. Returns 'shared', 'cancelled' or 'blocked'.
  async function shareEvidencePdf(result, item) {
    try { await navigator.share({ files: [result.file], title: `Welcome Evidence - ${item.name||'document'}` }); return 'shared'; }
    catch (shareError) {
      if (shareError?.name === 'AbortError') return 'cancelled';
      console.warn('Native share was not allowed:', shareError); return 'blocked';
    }
  }
  function showEvidencePdfReady(result, item) {
    $('#evidencePdfReadyDialog')?.remove();
    const dialog=document.createElement('dialog');dialog.id='evidencePdfReadyDialog';dialog.className='app-dialog';
    const url=URL.createObjectURL(result.blob);
    const shareable=canShareFile(result.file);
    dialog.innerHTML=`<div class="dialog-form"><div class="dialog-heading"><div><p class="eyebrow">WELLCOME EVIDENCE</p><h2>Your PDF is ready</h2><p class="muted">${esc(result.filename)}${result.merged?' — details and history first, then the original document.':' — details and history.'}</p></div><button type="button" class="close-button" data-ready-close aria-label="Close">×</button></div><div class="ready-actions">${shareable?'<button type="button" class="primary-button" data-ready-share>Open with another app</button>':''}<a class="${shareable?'outline-button':'primary-button'}" href="${url}" target="_blank" rel="noopener">Open PDF in a new tab</a><a class="outline-button" href="${url}" download="${esc(result.filename)}">Save PDF</a></div></div>`;
    document.body.append(dialog);
    dialog.addEventListener('click',async event=>{
      if(event.target===dialog||event.target.closest('[data-ready-close]')){dialog.close();return;}
      if(event.target.closest('[data-ready-share]')){const r=await shareEvidencePdf(result,item);if(r==='shared'||r==='cancelled'){if(r==='shared')toast('Choose the app you want to open the PDF with.');dialog.close();}else toast('This device would not open the app chooser. Use "Open PDF in a new tab" or "Save PDF".');}
      else if(event.target.closest('a')){setTimeout(()=>dialog.close(),400);}
    });
    dialog.addEventListener('close',()=>{setTimeout(()=>URL.revokeObjectURL(url),120000);dialog.remove();},{once:true});
    dialog.showModal();
  }
  // "Open with another app": the Welcome Evidence PDF only (details + history, then the original).
  async function openEvidenceWithAnotherApp(item) {
    try {
      // The PDF is built in the background when the ⋮ menu opens, so a ready file can be shared straight from the tap.
      let result=evidencePdfReady.get(evidencePdfKey(item));
      if (!result) {
        showBusy('Preparing your Welcome Evidence PDF…');
        try { result=await buildEvidencePdf(item); } finally { hideBusy(); }
        showEvidencePdfReady(result,item); // a fresh tap is needed before the phone allows the app chooser
        return;
      }
      if (canShareFile(result.file)) {
        const outcome=await shareEvidencePdf(result,item);
        if (outcome==='shared') toast('Choose the app you want to open the PDF with.');
        if (outcome!=='blocked') return;
      }
      showEvidencePdfReady(result,item);
    } catch (error) {
      hideBusy();
      if (error?.name === 'AbortError') return;
      console.error('Open with another app failed:', error);
      toast(error?.name==='MissingOriginal' ? error.message : 'Could not prepare the PDF. Check your internet connection and try again.');
    }
  }
  // Start building the Welcome Evidence PDF as soon as the ⋮ menu opens; close the menu after a choice.
  document.addEventListener('toggle', event => {
    const menu = event.target;
    if (!menu?.matches?.('details.evidence-overflow-menu') || !menu.open) return;
    const item = state.evidence.find(x => x.id === menu.querySelector('[data-id]')?.dataset.id);
    if (item) buildEvidencePdf(item).catch(() => {});
  }, true);
  document.addEventListener('click', event => {
    const option=event.target.closest?.('.evidence-overflow-options button');
    if(option) option.closest('details')?.removeAttribute('open');
  });
  window.addEventListener('load', () => setTimeout(() => { window.WELLCOME_RECEIPT?.loadPdfLib().catch(() => {}); }, 3000));

  async function openEvidence(item, previewWindow=null){try{const blob=item.storagePath&&window.WELLCOME_CLOUD?.ready?await window.WELLCOME_CLOUD.downloadEvidence(item):await getEvidenceBlob(item.id);if(!blob){previewWindow?.close();toast('The file entry exists, but its stored file content is missing. Upload the document again.');return;}const extension=(item.name.split('.').pop()||'').toLowerCase();const guessedMime={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'}[extension]||'';const storedMime=item.mimeType||blob.type||'';const mime=(!storedMime||storedMime==='application/octet-stream')?guessedMime:storedMime;const url=URL.createObjectURL(blob instanceof Blob && blob.type===mime ? blob : new Blob([blob],{type:mime}));if(/^application\/pdf$|^image\//i.test(mime)){if(previewWindow){previewWindow.location.href=url;}else{const w=window.open(url,'_blank','noopener');if(!w){const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.click();}}setTimeout(()=>URL.revokeObjectURL(url),120000);}else{previewWindow?.close();const a=document.createElement('a');a.href=url;a.download=item.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}}catch(error){console.error('Evidence retrieval failed',error);previewWindow?.close();toast('Could not retrieve this evidence file. Please try again.');}}
  function cleanClipboardText(value) {
    return String(value ?? '')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/__(.*?)__/g, '$1')
      .replace(/(?<!\*)\*(?!\*)(.*?)\*(?!\*)/g, '$1')
      .replace(/(?<!_)_(?!_)(.*?)_(?!_)/g, '$1')
      .replace(/`{1,3}/g, '')
      .replace(/^\s*(?:[-*•▪▫]|\d+[.)])\s+/gm, '')
      .replace(/[\p{Extended_Pictographic}✦★☆→←↔✓✔☑◆◇■□]/gu, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function copyAssistantMessage(index) {
    const message = assistantMessages[index];
    if (!message || message.role !== 'assistant') return;
    const plainText = cleanClipboardText(message.content);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plainText);
      } else {
        const field = document.createElement('textarea');
        field.value = plainText;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error('Clipboard access is unavailable');
      }
      toast('Clean response copied.');
    } catch (error) {
      console.warn('Copy response failed:', error);
      toast('Could not copy this response. Please select and copy the text.');
    }
  }

  function handleAction(action, element) { const recordId=element.dataset.id; if(action.startsWith('inventory-')){window.WELLCOME_INVENTORY?.handleAction(action,element);return;} if(action==='start-tour'){showWelcomeIntro(true);return;} if(action==='goto-view'){setView(element.dataset.viewName||'overview');return;} if(action==='open-profile-settings'){settingsEditing=false;setView('settings');return;} if(action==='assistant-scroll-top'){ $('#assistantMessages')?.scrollTo({top:0,behavior:'smooth'});return;} if(action==='assistant-scroll-bottom'){ const box=$('#assistantMessages');box?.scrollTo({top:box.scrollHeight,behavior:'smooth'});return;} if(action==='edit-settings'){settingsEditing=true;render();return;} if(action==='cancel-settings-edit'){settingsEditing=false;render();return;} if(action==='delete-assistant-chat'){deleteAssistantChat(element.dataset.chatId);return;} if(action==='new-assistant-chat'){startAssistantChat();return;} if(action==='open-assistant-chat'){openAssistantChat(element.dataset.chatId);return;} if(action==='rename-assistant-chat'){const chat=assistantSessions.find(item=>item.id===element.dataset.chatId);if(!chat)return;openModal('Rename conversation',`<label>Chat name<input name="chatTitle" value="${esc(chat.title||'New chat')}" maxlength=70 required placeholder="Give this conversation a name"></label><p class="muted">This name will stay with the conversation on your other signed-in devices.</p>`,'Save name',data=>{const title=String(data.chatTitle||'').trim();if(!title){toast('Enter a name for this conversation.');return false;}chat.title=title.slice(0,70);saveAssistantChats();render();toast('Conversation renamed.');});return;} if(action==='copy-assistant-message'){copyAssistantMessage(Number(element.dataset.index));return;} if(action==='analyse-evidence'){analyseEvidenceDocument(recordId);return;} if(action==='link-evidence'){const item=state.evidence.find(x=>x.id===recordId);if(item)openEvidenceLink(item);return;} if(action==='cancel-analysis'){activeAnalysisControl?.cancel();return;} if(action==='copy-extracted-text'){const text=document.querySelector('.extracted-document-text')?.textContent||'';if(navigator.clipboard?.writeText)navigator.clipboard.writeText(text).then(()=>toast('Extracted text copied.')).catch(()=>toast('Could not copy extracted text.'));else toast('Copy is unavailable in this browser.');return;} if(action==='refresh-audit'){loadAuditTrail();return;} if(action==='clear-date-filter'){state.dateFrom='';state.dateTo='';render();return;} if(action==='toggle-list'){const panel=element.closest('.panel');const hidden=panel?.querySelectorAll('.compact-hidden');const expand=element.getAttribute('aria-expanded')!=='true';hidden?.forEach(row=>row.hidden=!expand);element.setAttribute('aria-expanded',String(expand));element.textContent=expand?'Show less':'View all';return;} if(action==='view-evidence'){const item=state.evidence.find(x=>x.id===recordId);if(item)showEvidenceHistory(item);return;} if(action==='download-evidence'){const item=state.evidence.find(x=>x.id===recordId);if(item)downloadEvidenceBundle(item);return;} if(action==='download-evidence-original'){const item=state.evidence.find(x=>x.id===recordId);$('#evidenceDownloadDialog')?.close();$('#evidenceDownloadDialog')?.remove();if(item)downloadEvidenceOriginal(item);return;} if(action==='download-evidence-report'){const item=state.evidence.find(x=>x.id===recordId);$('#evidenceDownloadDialog')?.close();$('#evidenceDownloadDialog')?.remove();if(item)downloadEvidenceReportPdf(item).catch(error=>toast(error.message||'Could not create the report.'));return;} if(action==='close-download-choice'){const d=$('#evidenceDownloadDialog');d?.close();d?.remove();return;} if(action==='download-evidence-pdf'){const item=state.evidence.find(x=>x.id===recordId);if(item)downloadEvidencePdf(item);return;} if(action==='open-with-evidence'){const item=state.evidence.find(x=>x.id===recordId);if(item)openEvidenceWithAnotherApp(item);return;} if(action==='share-evidence'){const item=state.evidence.find(x=>x.id===recordId);if(item)shareEvidenceFile(item);return;} if(action==='delete-evidence'&&confirm('Remove this file from the WELLCOME evidence register?')){const item=state.evidence.find(x=>x.id===recordId);(async()=>{try{if(item?.storagePath&&window.WELLCOME_CLOUD?.ready)await window.WELLCOME_CLOUD.deleteEvidence(item);state.evidence=state.evidence.filter(x=>x.id!==recordId);persist('evidence');removeEvidenceBlob(recordId).catch(err=>console.warn('Evidence blob cleanup failed',err));render();toast('Evidence file removed from this workspace.');}catch(err){toast(err.message||'Could not remove evidence.');}})();return;} if(action==='attach-evidence'){state.view='evidence';render();const kind=element.dataset.kind==='expense'?'expense':'order';const select=$('#evidenceUploadForm [name="linkTarget"]');if(select)select.value=`${kind}:${recordId}`;$('#evidenceUploadForm [name="evidenceFile"]')?.focus();toast(`Choose a file and document type to attach it to this ${kind}.`);return;} if(action==='show-order-history'){const order=state.orders.find(x=>x.id===recordId);if(!order)return;const events=(state.orderEvents||[]).filter(x=>x.orderId===recordId).sort((a,b)=>String(a.recordedAt).localeCompare(String(b.recordedAt)));const linkedPayments=state.payments.filter(x=>x.orderId===recordId);const docs=state.evidence.filter(x=>(x.linkType==='order'&&x.linkId===recordId)||(x.linkType==='payment'&&linkedPayments.some(p=>p.id===x.linkId)));const body=`<div class="history-summary"><p><strong>${esc(order.customer)}</strong> · ${esc(order.description)}</p><p>Order value: ${money(order.amount)} · Status: ${esc(order.status)}</p><p>Transaction date: ${esc(order.transactionDate||'—')} · Created: ${exactTimestamp(order.createdAt)}</p></div><div class="payment-history-list">${events.length?events.map(ev=>`<p><strong>${esc(ev.type.replaceAll('_',' '))}</strong><small>${exactTimestamp(ev.recordedAt)} · ${money(ev.amount)}</small><span>${esc(ev.details||'')} · Actor: ${esc(ev.actor||'Workspace user')}</span></p>`).join(''):'<p class="muted">Only the original order creation is currently available. Older changes may not have been captured in this prototype.</p>'}</div><h3>Connected payments and evidence</h3>${linkedPayments.map(p=>`<p>${esc(p.customer)} · ${money(p.amount)} · <button class="small-button" data-action="show-payment-history" data-id="${esc(p.id)}">Payment history</button></p>`).join('')||'<p class="muted">No payments linked yet.</p>'}${docs.map(doc=>`<p><button class="small-button" data-action="view-evidence" data-id="${esc(doc.id)}">${esc(doc.name)} — View evidence</button></p>`).join('')}`;openModal('Order history',body,'Close',()=>true);return;} if(action==='show-payment-history'){ const events=state.paymentEvents.filter(x=>x.paymentId===recordId).sort((a,b)=>a.recordedAt.localeCompare(b.recordedAt));const payment=state.payments.find(x=>x.id===recordId);const relatedDocs=state.evidence.filter(x=>x.linkType==='payment'&&x.linkId===recordId);const body=`<div class="history-summary"><p><strong>${esc(payment?.customer||'Unknown payer')}</strong> · ${money(payment?.amount||0)}</p><p>Payment date: ${esc(payment?.transactionDate||'—')} · Record created: ${payment?.createdAt?exactTimestamp(payment.createdAt):'—'}</p><p>Order: ${esc(state.orders.find(x=>x.id===payment?.orderId)?.description||'Not allocated to an order')}</p><p>Customer: ${esc(state.customers.find(x=>x.id===payment?.customerId)?.name||payment?.customer||'Not identified')}</p>${payment?.isSplitParent?`<p><strong>Original transaction:</strong> ${money(payment.amount)} · Allocated: ${money(payment.allocatedAmount||0)} · Remaining: ${money(payment.splitRemainder||0)}</p><h3>Split allocations</h3>${state.payments.filter(x=>x.parentPaymentId===payment.id).map(x=>`<p>${esc(x.customer)} · ${money(x.amount)} · ${esc(state.orders.find(o=>o.id===x.orderId)?.description||'Order unavailable')} · ${exactTimestamp(x.createdAt)}</p>`).join('')||'<p class="muted">No allocation records found.</p>'}`:''}</div><div class="payment-history-list">${events.length?events.map(ev=>`<p><strong>${esc(ev.type.replaceAll('_',' '))}</strong><small>${exactTimestamp(ev.recordedAt)} · ${money(ev.amount)}</small><span>${esc(ev.details||'')} · Actor: ${esc(ev.actor||'Workspace user')}</span></p>`).join(''):'<p class="muted">No recorded event history is available for this payment. Earlier actions may predate history tracking.</p>'}</div>${relatedDocs.length?`<h3>Supporting evidence</h3>${relatedDocs.map(doc=>`<p><button class="small-button" data-action="view-evidence" data-id="${esc(doc.id)}">${esc(doc.name)} — View document &amp; history</button></p>`).join('')}`:''}`;openModal('Payment history',body,'Close',()=>true);return;} if(action==='attach-payment-evidence'){state.dateFrom='';state.dateTo='';state.view='payments';render();const sel=$('#paymentEvidenceForm [name="paymentId"]');if(sel)sel.value=recordId;$('#paymentEvidenceForm [name="paymentFile"]')?.focus();toast('Choose the receipt for this payment.');return;} if(action==='open-order-evidence'){state.dateFrom='';state.dateTo='';state.view='evidence';render();const sel=$('#evidenceUploadForm [name="linkTarget"]');if(sel)sel.value=`order:${recordId}`;$('#evidenceUploadForm [name="evidenceFile"]')?.focus();toast('Upload the missing invoice for this order.');return;} if(action==='new-customer')newCustomer(); if(action==='edit-customer'){const c=state.customers.find(x=>x.id===recordId);if(c)newCustomer(c);} if(action==='delete-customer'&&confirm('Delete this customer profile? Existing orders and payments will be kept.')){state.customers=state.customers.filter(x=>x.id!==recordId);persist('customers');render();toast('Customer profile deleted.');} if(action==='new-order')newOrder(); if(action==='new-payment')newPayment(); if(action==='new-incoming-payment')newIncomingPayment(); if(action==='pay-order'){const order=state.orders.find(x=>x.id===recordId);if(order)newPayment(order.id);} if(action==='new-expense')newExpense(); if(action==='match-payment')matchPayment(recordId); if(action==='split-payment')splitIncomingPayment(recordId); if(action==='import-bank-csv')$('#bankStatementCsv')?.click(); if(action==='download-bank-review'){downloadBankReview();return;} if(action==='download-transaction-case'){const engine=window.WELLCOME_FINANCE_INTELLIGENCE;try{const report=engine.buildTransactionCase(element.dataset.kind,recordId,{orders:state.orders,payments:state.payments,expenses:state.expenses,evidence:state.evidence});openTransactionCaseReport(report);}catch(error){toast(error.message||'Could not prepare the transaction case report.');}return;} if(action==='close-dialog'){const d=$('#activeDialog');d?.close();d?.remove();} if(action==='toggle-order'){const o=state.orders.find(x=>x.id===recordId);if(o){if(o.status==='paid'){const realPayments=paymentsForOrder(o.id).filter(payment=>payment.source!=='status_action');if(realPayments.length){toast('This order has recorded payments. Delete those payment records before reopening it.');return;}state.payments=state.payments.filter(payment=>!(payment.orderId===o.id&&payment.source==='status_action'));persist('payments');syncOrderStatus(o);}else{const balance=Math.max(0,Number(o.amount)-receivedForOrder(o.id));if(balance>0){const manualPayment={id:id(),orderId:o.id,customer:o.customer,amount:balance,method:'Order manually marked fully paid',source:'status_action',transactionDate:localDate(),createdAt:now()};state.payments.unshift(manualPayment);recordPaymentEvent('payment_recorded',manualPayment,'Order marked fully paid manually');persist('payments');}syncOrderStatus(o);}persist('orders');render();toast('Order status updated.');}} if(action==='delete-order'&&confirm('Delete this order? Its payment history will be kept as unlinked payments.')){state.orders=state.orders.filter(x=>x.id!==recordId);state.payments=state.payments.map(payment=>payment.orderId===recordId?{...payment,orderId:null}:payment);persist('orders');persist('payments');render();toast('Order deleted. Payment history was kept.');} if(action==='delete-payment'&&confirm('Reverse this payment entry? The original record will remain in the history.')){const removed=state.payments.find(x=>x.id===recordId);if(removed){removed.status='reversed';removed.reversedAt=now();removed.reversalReason='Reversed by workspace user';recordPaymentEvent('payment_reversed',removed,removed.reversalReason);const affectedOrders=new Set();if(removed.orderId)affectedOrders.add(removed.orderId);if(removed.isSplitParent){state.payments.filter(x=>x.parentPaymentId===removed.id&&x.status!=='reversed').forEach(child=>{child.status='reversed';child.reversedAt=removed.reversedAt;child.reversalReason='Parent incoming transaction reversed';recordPaymentEvent('payment_allocation_reversed',child,`Allocation reversed because original transaction ${removed.reference||removed.id} was reversed.`);if(child.orderId)affectedOrders.add(child.orderId);});}affectedOrders.forEach(orderId=>{const linkedOrder=state.orders.find(order=>order.id===orderId);if(linkedOrder)syncOrderStatus(linkedOrder);});if(affectedOrders.size)persist('orders');persist('payments');render();toast('Payment reversed. Original entry and allocation history retained.');}} if(action==='delete-expense'&&confirm('Delete this expense?')){state.expenses=state.expenses.filter(x=>x.id!==recordId);persist('expenses');render();toast('Expense deleted.');} if(action==='reset-data'&&confirm('This permanently clears all WELLCOME demo orders, payments and expenses stored in this browser. Continue?')){const evidenceIds=state.evidence.map(item=>item.id);state.customers=[];state.orders=[];state.payments=[];state.expenses=[];state.evidence=[];state.paymentEvents=[];['customers','orders','payments','expenses','evidence','paymentEvents'].forEach(persist);Promise.all(evidenceIds.map(removeEvidenceBlob)).catch(err=>console.warn('Evidence cleanup was incomplete',err));render();toast('Demo records cleared.');} }
  // A single audio element may play across the entire workspace, including locally
  // cached and cloud-downloaded recordings.
  document.addEventListener('play', event => {
    const audio = event.target;
    if (!(audio instanceof HTMLAudioElement)) return;
    if (activeVoiceAudio && activeVoiceAudio !== audio) activeVoiceAudio.pause();
    document.querySelectorAll('audio').forEach(other => { if (other !== audio && !other.paused) other.pause(); });
    activeVoiceAudio = audio;
  }, true);
  document.addEventListener('pause', event => {
    if (event.target === activeVoiceAudio) activeVoiceAudio = null;
  }, true);
  document.addEventListener('click',e=>{
    if(e.target.closest('#voiceRecordStart')){startVoiceNote();return;}if(e.target.closest('#voiceAskStart')){startVoiceNote('chat');return;}if(e.target.closest('#voiceAskStop')){stopVoiceNote();return;}
    if(e.target.closest('#voiceRecordStop')){stopVoiceNote();return;}
    if(e.target.closest('#voiceAnalyseButton')){analyseVoiceNote().catch(error=>{console.error(error);voiceError('We could not complete the analysis. Your transcript is still available; please try again.');});return;}
    if(e.target.closest('#voiceClearButton')){clearVoiceNote();return;}
    if(!e.target.closest('.record-menu'))document.querySelectorAll('.record-menu[open]').forEach(menu=>menu.removeAttribute('open'));const nav=e.target.closest('[data-view]');if(nav){e.preventDefault();setView(nav.dataset.view);return;}const action=e.target.closest('[data-action]');if(action){action.closest('.evidence-overflow-menu')?.removeAttribute('open');if(action.dataset.action==='delete-voice-note'){deleteVoiceNote(action.dataset.noteId);return;}if(action.dataset.action==='play-voice-note'){playVoiceNote(action.dataset.noteId,action);return;}handleAction(action.dataset.action,action);}});
  function closeMobileSidebar(){ sidebar.classList.remove('open'); document.body.classList.remove('sidebar-open'); $('#sidebarBackdrop')?.setAttribute('hidden',''); $('#menuButton')?.setAttribute('aria-expanded','false'); }
  function toggleMobileSidebar(){ if(window.innerWidth<=760){const opening=!sidebar.classList.contains('open');sidebar.classList.toggle('open',opening);document.body.classList.toggle('sidebar-open',opening);$('#sidebarBackdrop')?.toggleAttribute('hidden',!opening);$('#menuButton')?.setAttribute('aria-expanded',String(opening));}else{const collapsed=!sidebar.classList.contains('desktop-collapsed');sidebar.classList.toggle('desktop-collapsed',collapsed);document.querySelector('.main-content')?.classList.toggle('sidebar-collapsed',collapsed);$('#menuButton')?.setAttribute('aria-expanded',String(!collapsed));}}
  $('#menuButton')?.addEventListener('click',toggleMobileSidebar);
  document.addEventListener('change',e=>{if(e.target.id==='bankStatementCsv'){const file=e.target.files?.[0];if(file){if(!/\.csv$/i.test(file.name)){toast('Choose a CSV file.');e.target.value='';return;}reviewBankStatement(file);e.target.value='';}return;}if(e.target.id==='themePreference'){localStorage.setItem('wellcome-theme-mode',e.target.value);window.applyWellcomeTheme?.(e.target.value);}});
  $('#sidebarBackdrop')?.addEventListener('click',closeMobileSidebar);
  $('#viewRoot')?.addEventListener('click',()=>{if(window.innerWidth<=760&&sidebar.classList.contains('open'))closeMobileSidebar();});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')closeMobileSidebar();
    if((e.key==='Enter'||e.key===' ') && e.target?.matches('[data-action=\"open-profile-settings\"]')){e.preventDefault();settingsEditing=false;setView('settings');}
    if(e.target?.id==='assistantQuestion' && e.key==='Enter' && !e.shiftKey && !e.isComposing){e.preventDefault();const form=$('#assistantForm');if(form && !assistantBusy)form.requestSubmit();}
  });
  window.addEventListener('resize',()=>{if(window.innerWidth>760)closeMobileSidebar();});
  
document.addEventListener('input', event => {
  if(event.target?.id==='voiceNoteTranscript'){voiceTranscriptDraft=event.target.value;const button=$('#voiceAnalyseButton');if(button)button.disabled=!event.target.value.trim();return;}
  if (event.target?.id !== 'assistantQuestion') return;
  const field = event.target;
  field.style.height = 'auto';
  const lineHeight = parseFloat(getComputedStyle(field).lineHeight) || 24;
  const maxHeight = lineHeight * 4 + 22;
  field.style.height = `${Math.min(field.scrollHeight, maxHeight)}px`;
  field.style.overflowY = field.scrollHeight > maxHeight ? 'auto' : 'hidden';
});

root.addEventListener('submit', async e => {
  if(e.target.id==='dateFilterForm'){e.preventDefault();const data=new FormData(e.target);state.dateFrom=String(data.get('dateFrom')||'');state.dateTo=String(data.get('dateTo')||'');render();return;}
  if(e.target.id==='paymentEvidenceForm'){
    e.preventDefault();const form=e.target;const paymentId=form.elements.paymentId.value;const file=form.elements.paymentFile.files?.[0];
    if(!paymentId||!file){toast('Choose a payment and its supporting file.');return;}
    if(file.size>15*1024*1024){toast('This file is larger than 15 MB. Choose a smaller file.');return;}
    const ext=(file.name.split('.').pop()||'').toLowerCase();if(!['pdf','png','jpg','jpeg','webp','gif','bmp','heic','heif','doc','docx','xls','xlsx','csv'].includes(ext)){toast('Unsupported file type. Choose a supported document.');return;}
    const submit=form.querySelector('button[type=submit]');submit.disabled=true;submit.textContent='Uploading…';const record={id:id(),name:file.name,mimeType:file.type||'application/octet-stream',size:file.size,category:'Receipt',linkType:'payment',linkId:paymentId,createdAt:now()};
    try{if(window.WELLCOME_CLOUD?.ready){Object.assign(record, await window.WELLCOME_CLOUD.uploadEvidence(file,record));}else{await saveEvidenceBlob(record.id,file);}state.evidence.unshift(record);state.evidenceEvents=state.evidenceEvents||[];state.evidenceEvents.push({id:id(),evidenceId:record.id,action:'Evidence uploaded',recordedAt:now(),actor:'Workspace user',details:`Receipt attached to payment ${paymentId}`});persist('evidence');persist('evidenceEvents');toast('Receipt attached to the selected payment.');render();}catch(err){console.error('Payment receipt upload failed',err);submit.disabled=false;submit.textContent='Upload payment evidence';toast(err?.message || 'Could not store the receipt. Your existing evidence has not been replaced.');}return;
  }
  if (e.target.id === 'evidenceUploadForm') {
    e.preventDefault();
    const form=e.target; const file=form.elements.evidenceFile.files?.[0];
    if(!file){toast('Choose a document first.');return;}
    if(file.size>15*1024*1024){toast('This file is larger than 15 MB. Choose a smaller file.');return;}
    const allowedMime=new Set(['application/pdf','image/png','image/jpeg','image/webp','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','application/csv','text/plain']);
    const extension=(file.name.split('.').pop()||'').toLowerCase();
    const allowedExtensions=['pdf','png','jpg','jpeg','webp','gif','bmp','heic','heif','doc','docx','xls','xlsx','csv'];
    const mime=(file.type||'').toLowerCase();
    if(!allowedExtensions.includes(extension) || (mime && !allowedMime.has(mime) && !mime.startsWith('image/'))){toast('This file type is not supported. Choose a PDF, PNG/JPG/WEBP, DOC/DOCX, XLS/XLSX or CSV file.');return;}
    const category=form.elements.category.value; const target=form.elements.linkTarget.value;
    let linkType=null,linkId=null; if(target){[linkType,linkId]=target.split(':');}
    const record={id:id(),name:file.name,mimeType:file.type||'application/octet-stream',size:file.size,category,linkType,linkId,createdAt:now()};
    const submit=form.querySelector('button[type="submit"]'); submit.disabled=true; submit.textContent='Uploading…';
    try{if(window.WELLCOME_CLOUD?.ready){Object.assign(record, await window.WELLCOME_CLOUD.uploadEvidence(file,record));}else{await saveEvidenceBlob(record.id,file);}state.evidence.unshift(record);state.evidenceEvents=state.evidenceEvents||[];state.evidenceEvents.push({id:id(),evidenceId:record.id,action:'Evidence uploaded',recordedAt:now(),actor:'Workspace user',details:target?`Linked to ${target}`:'Uploaded as an unlinked document'});persist('evidence');persist('evidenceEvents');toast('Document uploaded and added to the evidence register.');render();}
    catch(error){console.error('Evidence upload failed',error);toast(error?.message || 'Could not store this document. Your existing evidence has not been replaced.');submit.disabled=false;submit.textContent='Upload and attach';}
    return;
  }
  if (e.target.id === 'settingsForm') {
    e.preventDefault();

    const d = Object.fromEntries(
      new FormData(e.target).entries()
    );

    const nextSettings = {
      ...state.settings,
      ownerName: String(d.ownerName||'').trim(),
      businessName: String(d.businessName||'').trim(),
      currency: d.currency,
      profileImageDataUrl: String(d.profileImageDataUrl||state.settings.profileImageDataUrl||'')
    };
    if (window.WELLCOME_CLOUD?.ready) {
      try {
        await window.WELLCOME_CLOUD.saveWorkspaceProfile(nextSettings);
      } catch (error) {
        toast(error.message || 'Profile could not be saved to the cloud.');
        return;
      }
    }
    state.settings = nextSettings;
    persist('settings');
    settingsEditing = false;
    render();
    toast(window.WELLCOME_CLOUD?.ready ? 'Profile and business details saved to your cloud workspace.' : 'Profile saved on this device. Sign in to sync it across devices.');
  }

  if (e.target.id === 'assistantQuestion') {
    e.target.style.height = 'auto';
    const lineHeight = parseFloat(getComputedStyle(e.target).lineHeight) || 24;
    e.target.style.height = `${Math.min(e.target.scrollHeight, lineHeight * 4 + 22)}px`;
    e.target.style.overflowY = e.target.scrollHeight > lineHeight * 4 + 22 ? 'auto' : 'hidden';
  }
  if (e.target.id === 'assistantForm') {
    e.preventDefault();

    const question = String(
      new FormData(e.target).get('question') || ''
    ).trim();

    if (!question || assistantBusy) return;

    e.target.reset();
    await askWellcomeAI(question);
  }
});

  document.addEventListener('change', async event => {
    if (event.target?.id !== 'profilePictureInput') return;
    const file=event.target.files?.[0]; if(!file)return;
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>2*1024*1024){toast('Choose a PNG, JPG or WEBP image under 2 MB.');event.target.value='';return;}
    const reader=new FileReader();
    reader.onload=()=>{const value=String(reader.result||'');const hidden=$('#settingsForm [name="profileImageDataUrl"]');if(hidden)hidden.value=value;const preview=$('#profileAvatarPreview');if(preview)preview.innerHTML=`<img src="${esc(value)}" alt="Profile picture">`;};
    reader.readAsDataURL(file);
    if (window.WELLCOME_CLOUD?.ready) {
      try {
        const uploaded = await window.WELLCOME_CLOUD.uploadProfileImage(file);
        state.settings.profileImagePath = uploaded.profileImagePath;
        state.settings.profileImageDataUrl = uploaded.profileImageDataUrl;
        const hidden = $('#settingsForm [name="profileImageDataUrl"]'); if (hidden) hidden.value = uploaded.profileImageDataUrl;
        toast('Profile picture uploaded to your cloud workspace. Save profile to finish.');
      } catch (error) { toast(error.message || 'Profile picture could not be uploaded.'); }
    }
  });

  document.addEventListener('click', event => {
    document.querySelectorAll('.evidence-overflow-menu[open]').forEach(menu => {
      if (!menu.contains(event.target)) menu.removeAttribute('open');
    });
  });

  window.addEventListener('hashchange', () => { if (routeReady) setView(location.hash.slice(1)); });
  setView(location.hash.slice(1)||'overview');
})();
