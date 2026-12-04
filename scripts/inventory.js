/* WELLCOME TRANS Inventory — business-scoped catalogue and auditable stock ledger. */
(() => {
  'use strict';
  const $ = (s, root=document) => root.querySelector(s);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = value => new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(Number(value)||0);
  const uid = () => crypto.randomUUID();
  const today = () => new Date().toISOString().slice(0,10);
  let business = null, products = [], movements = [], cloudReady = false, cloudError = 'Waiting for the signed-in workspace.';
  let loading = false;
  const key = suffix => `wellcome:inventory:${business?.id || 'local-demo'}:${suffix}`;
  const read = (suffix, fallback=[]) => { try { const v=JSON.parse(localStorage.getItem(key(suffix))); return Array.isArray(v)?v:fallback; } catch { return fallback; } };
  const writeLocal = () => {
    try { localStorage.setItem(key('products'),JSON.stringify(products)); localStorage.setItem(key('movements'),JSON.stringify(movements)); }
    catch { console.warn('[WELLCOME inventory] Local storage unavailable.'); }
  };
  const supabase = () => window.wellcomeSupabase;
  const notify = message => window.dispatchEvent(new CustomEvent('wellcome:inventory-notice',{detail:{message}}));
  async function loadCloudInventory(activeBusiness = business) {
    if (!activeBusiness?.id || loading) return;
    business = activeBusiness;
    products = read('products'); movements = read('movements');
    cloudReady = false; loading = true; cloudError = 'Connecting to the inventory tables…';
    if (location.hash === '#inventory') window.dispatchEvent(new Event('wellcome:inventory-refresh'));
    try {
      const client = supabase();
      if (!client) throw new Error('Supabase client is not initialized in this page.');
      const [p,m] = await Promise.all([
        client.from('products').select('*').eq('business_id',business.id).order('created_at',{ascending:false}),
        client.from('stock_movements').select('*').eq('business_id',business.id).order('occurred_at',{ascending:false}).limit(250)
      ]);
      if (p.error) throw new Error(`products query: ${p.error.message} (code: ${p.error.code || 'unknown'})`);
      if (m.error) throw new Error(`stock_movements query: ${m.error.message} (code: ${m.error.code || 'unknown'})`);
      products = (p.data||[]).map(row=>({
        id:row.id,name:row.name,sku:row.sku||'',category:row.category||'',description:row.description||'',
        sellingPrice:Number(row.selling_price||0),costPrice:row.cost_price==null?null:Number(row.cost_price),
        currentStock:Number(row.current_stock||0),lowStockThreshold:Number(row.low_stock_threshold||0),
        supplier:row.supplier||'',dateAdded:row.date_added||row.created_at?.slice(0,10),
        firstStockedAt:row.first_stocked_at,firstSoldAt:row.first_sold_at,createdAt:row.created_at
      }));
      movements = (m.data||[]).map(row=>({id:row.id,productId:row.product_id,type:row.movement_type,quantityDelta:Number(row.quantity_delta),stockAfter:Number(row.stock_after),unitCost:row.unit_cost==null?null:Number(row.unit_cost),notes:row.notes||'',occurredAt:row.occurred_at,source:row.source||'manual'}));
      cloudReady = true; cloudError = ''; writeLocal();
    } catch (error) {
      cloudReady = false;
      cloudError = error?.message || String(error);
      console.error('[WELLCOME inventory] Cloud inventory load failed:', error);
      notify(`Inventory cloud connection failed: ${cloudError}`);
    } finally {
      loading = false;
      if (location.hash === '#inventory') window.dispatchEvent(new Event('wellcome:inventory-refresh'));
    }
  }
  window.addEventListener('wellcome:authenticated', event => {
    const activeBusiness = event.detail?.business || null;
    if (activeBusiness?.id) loadCloudInventory(activeBusiness);
  });

  function render() {
    const low = products.filter(p=>p.currentStock<=p.lowStockThreshold);
    const stockValue = products.reduce((s,p)=>s+(p.costPrice==null?0:p.costPrice*p.currentStock),0);
    const rows = products.map(p=>`<tr><td><strong>${esc(p.name)}</strong><small class="cell-sub">${esc(p.sku||p.category||'No SKU')}</small></td><td>${esc(p.category||'—')}</td><td>${money(p.sellingPrice)}</td><td>${p.costPrice==null?'—':money(p.costPrice)}</td><td><strong>${p.currentStock}</strong>${p.currentStock<=p.lowStockThreshold?'<small class="cell-sub" style="color:#b45309">Low stock</small>':''}</td><td>${p.lowStockThreshold}</td><td>${p.firstStockedAt?esc(String(p.firstStockedAt).slice(0,10)):'—'}</td><td>${p.firstSoldAt?esc(String(p.firstSoldAt).slice(0,10)):'—'}</td><td><button class="small-button" data-action="inventory-move" data-id="${esc(p.id)}">Stock movement</button></td></tr>`).join('');
    const recent = movements.slice(0,12).map(m=>`<tr><td>${esc(m.occurredAt?.slice(0,10)||'—')}</td><td>${esc(products.find(p=>p.id===m.productId)?.name||'Product unavailable')}</td><td>${esc(m.type)}</td><td>${m.quantityDelta>0?'+':''}${m.quantityDelta}</td><td>${m.stockAfter}</td><td>${esc(m.notes||'—')}</td></tr>`).join('');
    return `<div class="page-head"><div><p class="eyebrow">PRODUCT & STOCK CONTROL</p><h1>Inventory</h1><p class="subtitle">Your shared product catalogue and live stock ledger. Add products once, then record every restock, sale, return and adjustment against the same product.</p></div><button class="primary-button" data-action="inventory-add">+ Add product</button></div>
      <div class="metrics-grid">${metric('Products',products.length,'Products in this workspace')}${metric('Low-stock products',low.length,'At or below reorder threshold')}${metric('Units in stock',products.reduce((s,p)=>s+p.currentStock,0),'Current recorded quantity')}${metric('Inventory cost value',money(stockValue),'Excludes products without a cost price')}</div>
      ${!cloudReady?`<div class="panel inventory-cloud-status"><p><strong>${loading?'Connecting inventory to your workspace…':'Inventory is not synced to the cloud yet.'}</strong></p><p class="muted">${esc(cloudError || 'Waiting for the signed-in workspace.')}</p><button class="outline-button" type="button" data-action="inventory-retry" ${loading?'disabled':''}>${loading?'Connecting…':'Retry cloud connection'}</button></div>`:'<div class="notice">Inventory is connected to your shared business workspace. Changes sync through Supabase.</div>'}
      <section class="panel"><div class="panel-heading"><div><h3>Product catalogue</h3><p>Product details and stock movements are stored in your shared Supabase workspace. First-stocked and first-sold dates are tracked separately.</p></div></div>
      ${rows?`<div class="table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Selling price</th><th>Cost price</th><th>Stock</th><th>Low-stock level</th><th>First stocked</th><th>First sold</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<div class="empty-state"><h3>Your product catalogue is ready</h3><p>Add a product to your shared workspace. You can then record opening stock, restocks, sales, returns and adjustments.</p><button class="primary-button" data-action="inventory-add">+ Add your first product</button></div>'}</section>
      <section class="panel"><div class="panel-heading"><div><h3>Recent stock movements</h3><p>Opening stock, restocking, sales, returns and adjustments.</p></div></div>
      ${recent?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Product</th><th>Movement</th><th>Quantity change</th><th>Stock after</th><th>Notes</th></tr></thead><tbody>${recent}</tbody></table></div>`:'<p class="muted">No stock movements recorded yet.</p>'}</section>`;
  }
  function metric(label,value,note){return `<article class="metric-card"><span class="metric-label">${label}</span><h2>${value}</h2><small>${note}</small></article>`;}
  function modal(title,body,submit,callback) {
    $('#inventoryDialog')?.remove();
    const d=document.createElement('dialog');d.id='inventoryDialog';d.className='app-dialog';
    d.innerHTML=`<form class="dialog-form" id="inventoryForm"><div class="dialog-heading"><div><p class="eyebrow">WELLCOME INVENTORY</p><h2>${title}</h2></div><button type="button" class="close-button" data-action="inventory-close" aria-label="Close">×</button></div>${body}<div class="dialog-actions"><button type="button" class="outline-button" data-action="inventory-close">Cancel</button><button class="primary-button" type="submit">${submit}</button></div></form>`;
    document.body.append(d);d.showModal();
    $('#inventoryForm',d).addEventListener('submit',async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget).entries());const ok=await callback(data);if(ok!==false){d.close();d.remove();window.dispatchEvent(new Event('wellcome:inventory-refresh'));}});
  }
  function chooseDuplicateProduct(productName, quantity) {
    return new Promise(resolve => {
      const d=document.createElement('dialog');d.className='app-dialog inventory-choice-dialog';
      const qtyText=quantity>0?`The quantity you entered (${quantity}) will be added to its current stock as a restock.`:'No stock quantity was entered, so only the existing product will be selected.';
      d.innerHTML=`<div class="dialog-form"><div class="dialog-heading"><div><p class="eyebrow">PRODUCT MATCH FOUND</p><h2>Use an existing product?</h2></div><button type="button" class="close-button" aria-label="Close">×</button></div><div class="duplicate-product-summary"><span class="duplicate-product-icon">▦</span><div><strong></strong><small>There is already a product with this name in your inventory.</small></div></div><p class="muted duplicate-product-detail"></p><div class="dialog-actions duplicate-actions"><button type="button" class="outline-button" data-choice="separate">Create separate product</button><button type="button" class="primary-button" data-choice="existing">Use existing product</button></div></div>`;
      d.querySelector('.duplicate-product-summary strong').textContent=productName;
      d.querySelector('.duplicate-product-detail').textContent=qtyText;
      let settled=false;const finish=value=>{if(settled)return;settled=true;d.close();d.remove();resolve(value);};
      d.querySelector('[data-choice="existing"]').addEventListener('click',()=>finish(true));
      d.querySelector('[data-choice="separate"]').addEventListener('click',()=>finish(false));
      d.querySelector('.close-button').addEventListener('click',()=>finish(false));
      d.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
      document.body.append(d);d.showModal();
    });
  }
  function addProduct() {
    modal('Add product',`<label>Product name<input name="name" required maxlength="120"></label><label>SKU / product code (optional)<input name="sku" maxlength="80"></label><label>Category<input name="category" maxlength="80"></label><label>Description (optional)<textarea name="description" rows="2" maxlength="500"></textarea></label><div class="form-grid"><label>Selling price (₦)<input name="sellingPrice" type="number" min="0" step="0.01" required></label><label>Cost price (₦, optional)<input name="costPrice" type="number" min="0" step="0.01"></label><label>Opening stock<input name="openingStock" type="number" min="0" step="1" value="0" required></label><label>Low-stock threshold<input name="threshold" type="number" min="0" step="1" value="0" required></label></div><label>Supplier (optional)<input name="supplier" maxlength="120"></label><p class="muted"><strong>How this works:</strong> the product is saved to your shared workspace, and opening stock is recorded as a separate stock movement. Enter only stock you have physically verified.</p>`,'Save product',async d=>{
      const name=d.name.trim(), price=Number(d.sellingPrice), qty=Number(d.openingStock), threshold=Number(d.threshold);
      if(!cloudReady){notify(`Inventory is not connected to Supabase yet. Nothing was saved. ${cloudError}`);return false;}
      if(!name||!Number.isFinite(price)||price<0||!Number.isInteger(qty)||qty<0||!Number.isInteger(threshold)||threshold<0){notify('Check the product name, prices and whole-number stock quantities.');return false;}
      const duplicate=products.find(p=>p.name.trim().toLowerCase()===name.toLowerCase());
      const duplicateSku=d.sku.trim() && products.find(p=>p.sku.trim().toLowerCase()===d.sku.trim().toLowerCase());
      if(duplicateSku){notify(`SKU “${d.sku.trim()}” is already assigned to ${duplicateSku.name}. Use a unique SKU for a separate product.`);return false;}
      if(duplicate){
        const useExisting=await chooseDuplicateProduct(duplicate.name,qty);
        if(useExisting){
          if(qty>0) return await applyMovement(duplicate,'restock',qty,d.costPrice===''?null:Number(d.costPrice),`Restock received while adding ${duplicate.name}`,`Stock updated successfully — ${qty} ${qty===1?'unit':'units'} added to ${duplicate.name}.`);
          notify(`${duplicate.name} selected successfully. No new product was created.`);return true;
        }
      }
      const product={id:uid(),name,sku:d.sku.trim(),category:d.category.trim(),description:d.description.trim(),sellingPrice:price,costPrice:d.costPrice===''?null:Number(d.costPrice),currentStock:0,lowStockThreshold:threshold,supplier:d.supplier.trim(),dateAdded:today(),firstStockedAt:null,firstSoldAt:null,createdAt:new Date().toISOString()};
      products.unshift(product);writeLocal();
      if(cloudReady){
        const row={id:product.id,business_id:business.id,name,sku:product.sku||null,category:product.category||null,description:product.description||null,selling_price:price,cost_price:product.costPrice,low_stock_threshold:threshold,supplier:product.supplier||null,date_added:product.dateAdded};
        const {error}=await supabase().from('products').insert(row);
        if(error){products=products.filter(p=>p.id!==product.id);writeLocal();notify(`Product was not saved to cloud: ${error.message}`);return false;}
      }
      if(qty>0) return await applyMovement(product,'opening',qty,d.costPrice===''?null:Number(d.costPrice),'Opening stock',`Product created successfully — ${name}. Opening stock: ${qty} ${qty===1?'unit':'units'}.`);
      notify(`Product created successfully — ${name}.`);return true;
    });
  }
  async function applyMovement(product,type,quantity,unitCost,notes,successMessage) {
    if(!cloudReady){notify(`Inventory is not connected to Supabase yet. No stock movement was saved. ${cloudError}`);return false;}
    if(!Number.isInteger(quantity)||quantity<=0){notify('Enter a positive whole-number quantity.');return false;}
    const delta=['sale','stock_out'].includes(type)?-quantity:quantity;
    if(product.currentStock+delta<0){notify('This movement would make stock negative. No change was saved.');return false;}
    if(cloudReady){
      const {data,error}=await supabase().rpc('adjust_product_stock',{p_product_id:product.id,p_quantity_delta:delta,p_movement_type:type,p_unit_cost:unitCost,p_notes:notes||null,p_occurred_at:new Date().toISOString()});
      if(error){notify(`Stock movement was not saved: ${error.message}`);return false;}
      product.currentStock=Number(data?.current_stock??data?.[0]?.current_stock??product.currentStock+delta);
      if(delta>0&&!product.firstStockedAt)product.firstStockedAt=new Date().toISOString();
      if(delta<0&&!product.firstSoldAt)product.firstSoldAt=new Date().toISOString();
      movements.unshift({id:uid(),productId:product.id,type,quantityDelta:delta,stockAfter:product.currentStock,unitCost,notes,occurredAt:new Date().toISOString()});
    } else {
      product.currentStock+=delta;
      if(delta>0&&!product.firstStockedAt)product.firstStockedAt=new Date().toISOString();
      if(delta<0&&!product.firstSoldAt)product.firstSoldAt=new Date().toISOString();
      movements.unshift({id:uid(),productId:product.id,type,quantityDelta:delta,stockAfter:product.currentStock,unitCost,notes,occurredAt:new Date().toISOString()});
    }
    writeLocal();notify(successMessage||'Stock movement recorded successfully.');return true;
  }
  function moveProduct(product) {
    modal(`Stock movement · ${esc(product.name)}`,`<p>Current stock: <strong>${product.currentStock}</strong></p><label>Movement type<select name="type" required><option value="restock">Restock received</option><option value="sale">Product sold / stock out</option><option value="return">Customer return</option><option value="adjustment">Positive stock adjustment</option></select></label><label>Quantity<input name="quantity" type="number" min="1" step="1" required></label><label>Unit cost (optional)<input name="unitCost" type="number" min="0" step="0.01"></label><label>Notes / reference<input name="notes" maxlength="300" placeholder="Supplier, order or reason"></label>`,'Record movement',d=>applyMovement(product,d.type,Number(d.quantity),d.unitCost===''?null:Number(d.unitCost),d.notes.trim()));
  }
  function handleAction(action,element) {
    if(action==='inventory-add'){addProduct();return;}
    if(action==='inventory-retry'){loadCloudInventory(business);return;}
    if(action==='inventory-close'){const d=$('#inventoryDialog');d?.close();d?.remove();return;}
    if(action==='inventory-move'){const product=products.find(p=>p.id===element.dataset.id);if(product)moveProduct(product);}
  }
  window.WELLCOME_INVENTORY={render,handleAction,getProducts:()=>products.slice(),isCloudReady:()=>cloudReady,retry:()=>loadCloudInventory(business)};
  window.addEventListener('wellcome:inventory-refresh',()=>{if(location.hash==='#inventory'){const root=$('#viewRoot');if(root)root.innerHTML=render();}});
  window.addEventListener('wellcome:inventory-notice',e=>{const toast=$('#toast');if(toast){toast.textContent=e.detail?.message||'Inventory update';toast.classList.add('show');clearTimeout(toast._timer);toast._timer=setTimeout(()=>toast.classList.remove('show'),3500);}});
})();
