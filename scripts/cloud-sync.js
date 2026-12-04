/* WELLCOME cloud data sync — authenticated, business-scoped, idempotent upserts. */
(() => {
  'use strict';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const tables = ['customers', 'orders', 'payments', 'expenses'];
  const auxiliaryCollections = ['customerCredits', 'refunds', 'paymentEvents', 'evidenceEvents', 'orderEvents', 'voice_notes', 'workspace_settings'];
  const localCollectionName = collection => collection === 'workspace_settings' ? 'settings' : collection;
  const cloudCollectionName = collection => collection === 'settings' ? 'workspace_settings' : collection;
  const PROFILE_BUCKET = 'wellcome-profile-image'; // Existing shared Supabase bucket (singular); do not create a second bucket.
  let business = null;
  let user = null;
  let ready = false;
  let queue = Promise.resolve();
  const client = () => window.wellcomeSupabase;
  const isoDate = value => {
    if (!value) return new Date().toISOString().slice(0, 10);
    const text = String(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : new Date(text).toISOString().slice(0, 10);
  };
  const assertId = record => {
    if (!UUID.test(String(record.id || ''))) throw new Error(`Record ID is not a valid UUID (${String(record.id || 'missing')}). No cloud write was attempted.`);
  };
  const rowsFor = (table, records, customerRows, orderRows) => records.map(record => {
    assertId(record);
    const common = { id: record.id, business_id: business.id, created_by: user.id };
    if (table === 'customers') return { ...common, name: record.name, phone: record.phone || null, email: record.email || null, notes: record.notes || null, created_at: record.createdAt || new Date().toISOString(), updated_at: record.updatedAt || record.createdAt || new Date().toISOString() };
    if (table === 'orders') {
      const customer = customerRows.find(c => c.id === record.customerId) || customerRows.find(c => c.name.trim().toLowerCase() === String(record.customer || '').trim().toLowerCase());
      return { ...common, customer_id: record.customerId || customer?.id || null, customer_name: record.customer, description: record.description, amount: Number(record.amount), status: ['pending','partially_paid','paid','cancelled'].includes(record.status) ? record.status : 'pending', transaction_date: isoDate(record.transactionDate || record.createdAt), created_at: record.createdAt || new Date().toISOString(), updated_at: record.updatedAt || record.createdAt || new Date().toISOString() };
    }
    if (table === 'payments') {
      const linkedOrder = orderRows.find(order => order.id === record.orderId);
      const customer = customerRows.find(c => c.id === record.customerId) || customerRows.find(c => c.id === linkedOrder?.customerId) || customerRows.find(c => c.name.trim().toLowerCase() === String(record.customer || '').trim().toLowerCase());
      return { ...common, order_id: record.orderId || null, parent_payment_id: record.parentPaymentId || null, customer_id: record.customerId || linkedOrder?.customerId || customer?.id || null, customer_name: record.customer, amount: Number(record.amount), method: record.method || 'Manual record', reference: record.reference || null, status: record.status === 'reversed' ? 'reversed' : 'recorded', allocated_amount: Number(record.allocatedAmount || 0), split_remainder: Number(record.splitRemainder || 0), split_at: record.splitAt || null, split_history_updated_at: record.splitHistoryUpdatedAt || null, transaction_date: isoDate(record.transactionDate || record.createdAt), paid_at: record.transactionDate ? `${isoDate(record.transactionDate)}T12:00:00.000Z` : (record.createdAt || new Date().toISOString()), created_at: record.createdAt || new Date().toISOString() };
    }
    return { ...common, title: record.title, category: record.category || 'Other', amount: Number(record.amount), expense_date: isoDate(record.transactionDate || record.createdAt), description: record.description || null, notes: record.description || null, created_at: record.createdAt || new Date().toISOString() };
  });
  async function upsert(table, records, customerRows, orderRows) {
    if (!records?.length) return;
    const { error } = await client().from(table).upsert(rowsFor(table, records, customerRows, orderRows), { onConflict: 'id' });
    if (error) throw new Error(`Cloud sync failed for ${table}: ${error.message}`);
  }
  async function hydrate(localState, activeBusiness) {
    const supabase = client();
    if (!supabase || !activeBusiness?.id) return;
    const { data: { user: activeUser }, error: userError } = await supabase.auth.getUser();
    if (userError || !activeUser) throw new Error('Could not verify the signed-in user before loading business records.');
    business = activeBusiness; user = activeUser;
    const loaded = {};
    for (const table of tables) {
      const { data, error } = await supabase.from(table).select('*').eq('business_id', business.id);
      if (error) throw new Error(`Could not load ${table} from Supabase: ${error.message}`);
      loaded[table] = data || [];
    }
    const fromCloud = {
      customers: loaded.customers.map(r => ({ id:r.id, name:r.name, phone:r.phone||'', email:r.email||'', notes:r.notes||'', createdAt:r.created_at, updatedAt:r.updated_at })),
      orders: loaded.orders.map(r => ({ id:r.id, customerId:r.customer_id, customer:r.customer_name, description:r.description, amount:Number(r.amount), status:r.status, transactionDate:r.transaction_date||r.due_date||String(r.created_at||'').slice(0,10), createdAt:r.created_at, updatedAt:r.updated_at })),
      payments: loaded.payments.map(r => ({ id:r.id, orderId:r.order_id, parentPaymentId:r.parent_payment_id||null, customerId:r.customer_id, customer:r.customer_name, amount:Number(r.amount), method:r.method, reference:r.reference||'', status:r.status, allocatedAmount:Number(r.allocated_amount||0), splitRemainder:Number(r.split_remainder||0), splitAt:r.split_at||null, splitHistoryUpdatedAt:r.split_history_updated_at||null, transactionDate:r.transaction_date||String(r.paid_at||r.created_at||'').slice(0,10), createdAt:r.created_at })),
      expenses: loaded.expenses.map(r => ({ id:r.id, title:r.title, category:r.category, amount:Number(r.amount), transactionDate:r.expense_date, description:r.description||r.notes||'', createdAt:r.created_at }))
    };
    for (const table of tables) {
      const byId = new Map(fromCloud[table].map(r => [r.id, r]));
      // Cloud is authoritative for matching IDs; only device-only records are imported.
      for (const record of localState[table] || []) if (!byId.has(record.id)) byId.set(record.id, record);
      localState[table] = [...byId.values()];
    }
    // Load auxiliary business records from the additive TRANS-only table.
    const auxiliary = {};
    for (const collection of auxiliaryCollections) {
      const { data, error } = await supabase.from('wellcome_workspace_records')
        .select('record_id,payload,updated_at')
        .eq('business_id', business.id).eq('user_id', user.id).eq('collection_name', collection);
      if (error) throw new Error(`Could not load ${collection} from the shared workspace: ${error.message}`);
      auxiliary[collection] = (data || []).map(row => row.payload).filter(Boolean);
    }
    for (const collection of auxiliaryCollections) {
      const localKey = localCollectionName(collection);
      if (collection === 'workspace_settings') {
        localState.settings = { ...(localState.settings || {}), ...(auxiliary.workspace_settings[0] || {}) };
      } else {
        const localRows = collection === 'voice_notes' ? (localState.voice_notes || []) : (localState[localKey] || []);
        const cloudRows = auxiliary[collection];
        const byId = new Map(cloudRows.filter(row => row?.id != null).map(row => [String(row.id), row]));
        if (collection === 'voice_notes') {
          // For voice notes, cloud is authoritative. Re-importing an old local
          // copy that is absent from cloud would resurrect a note deleted on
          // another device. Preserve only genuinely pending local uploads.
          for (const row of localRows) {
            if (row?.id != null && row.cloudSyncPending && !byId.has(String(row.id))) byId.set(String(row.id), row);
          }
        } else {
          for (const row of localRows) if (row?.id != null && !byId.has(String(row.id))) byId.set(String(row.id), row);
        }
        localState[localKey] = [...byId.values()];
      }
    }
    ready = true;
    // Import local-only records and refresh cloud copies using idempotent upserts.
    for (const table of tables) await upsert(table, localState[table], localState.customers, localState.orders);
    for (const collection of auxiliaryCollections) {
      const localKey = localCollectionName(collection);
      const value = collection === 'workspace_settings' ? [{ id: `${user.id}:workspace-settings`, ...(localState.settings || {}) }] : (localState[localKey] || []);
      await syncCollection(collection, value);
    }
    return { counts: Object.fromEntries([...tables, ...auxiliaryCollections].map(key => { const localKey = localCollectionName(key); return [key, key === 'workspace_settings' ? 1 : (localState[localKey] || []).length]; })) };
  }
  async function loadAuditEvents(limit = 100) {
    if (!ready || !business?.id) throw new Error('Business cloud connection is not ready.');
    const { data, error } = await client().from('audit_events')
      .select('id,actor_id,record_type,record_id,event_type,event_payload,source,occurred_at,recorded_at')
      .eq('business_id', business.id)
      .order('occurred_at', { ascending: false, nullsFirst: false })
      .order('recorded_at', { ascending: false })
      .limit(Math.max(1, Math.min(Number(limit) || 100, 250)));
    if (error) throw new Error(`Could not load the business audit history: ${error.message}`);
    return data || [];
  }


  async function listEvidence() {
    if (!ready || !business?.id) throw new Error('Business cloud connection is not ready.');
    const { data, error } = await client().from('evidence_documents')
      .select('id,storage_path,original_name,mime_type,size_bytes,category,link_type,link_id,created_at')
      .eq('business_id', business.id).order('created_at', { ascending: false });
    if (error) throw new Error(`Could not load cloud evidence: ${error.message}`);
    const rows = data || [];
    const ids = rows.map(row => row.id);
    let extractionById = new Map();
    if (ids.length) {
      const { data: extracted, error: extractionError } = await client().from('evidence_extractions')
        .select('evidence_document_id,extracted_data,processed_at')
        .eq('business_id', business.id).in('evidence_document_id', ids);
      if (extractionError) throw new Error(`Could not load document analysis results: ${extractionError.message}`);
      extractionById = new Map((extracted || []).map(row => [row.evidence_document_id, { data: row.extracted_data, processedAt: row.processed_at }]));
    }
    return rows.map(row => ({
      id: row.id, name: row.original_name, mimeType: row.mime_type,
      size: Number(row.size_bytes), category: row.category, linkType: row.link_type,
      linkId: row.link_id, createdAt: row.created_at, storagePath: row.storage_path,
      extractedData: extractionById.get(row.id)?.data || null,
      extractionProcessedAt: extractionById.get(row.id)?.processedAt || null,
      cloudStored: true
    }));
  }
  async function updateEvidenceLink(item, linkType, linkId) {
    if (!ready || !business?.id) throw new Error('Business cloud connection is not ready.');
    if (!['order','expense','payment'].includes(linkType) || !linkId) throw new Error('Choose a valid business record to link.');
    const { data, error } = await client().from('evidence_documents')
      .update({ link_type: linkType, link_id: linkId })
      .eq('id', item.id).eq('business_id', business.id)
      .select('id,link_type,link_id').single();
    if (error) throw new Error(`Could not save the evidence link: ${error.message}`);
    return { linkType: data.link_type, linkId: data.link_id };
  }
  async function uploadEvidence(file, record) {
    if (!ready || !business?.id || !user?.id) throw new Error('Sign in to a business workspace before uploading evidence.');
    const safeName = String(file.name || 'document').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-120) || 'document';
    const path = `${business.id}/${record.id}/${safeName}`;
    const mime = file.type || 'application/octet-stream';
    const { error: storageError } = await client().storage.from('wellcome-evidence')
      .upload(path, file, { contentType: mime, upsert: false });
    if (storageError) throw new Error(`Cloud file upload failed: ${storageError.message}`);
    const row = {
      id: record.id, business_id: business.id, storage_path: path,
      original_name: file.name, mime_type: mime, size_bytes: file.size,
      category: record.category, link_type: record.linkType || null,
      link_id: record.linkId || null, created_by: user.id
    };
    const { error: metadataError } = await client().from('evidence_documents').insert(row);
    if (metadataError) {
      await client().storage.from('wellcome-evidence').remove([path]);
      throw new Error(`File uploaded but its evidence record could not be saved: ${metadataError.message}`);
    }
    return { ...record, mimeType: mime, size: file.size, storagePath: path, cloudStored: true };
  }
  async function downloadEvidence(item) {
    if (!ready || !item?.storagePath) throw new Error('Cloud evidence is not available in this workspace.');
    const { data, error } = await client().storage.from('wellcome-evidence').download(item.storagePath);
    if (error) throw new Error(`Could not download evidence: ${error.message}`);
    return data;
  }
  async function deleteEvidence(item) {
    if (!ready || !item?.storagePath) throw new Error('Cloud evidence is not available in this workspace.');
    const { error: storageError } = await client().storage.from('wellcome-evidence').remove([item.storagePath]);
    if (storageError) throw new Error(`Could not remove cloud file: ${storageError.message}`);
    const { error: rowError } = await client().from('evidence_documents').delete().eq('id', item.id).eq('business_id', business.id);
    if (rowError) throw new Error(`Cloud file removed, but its evidence record could not be removed: ${rowError.message}`);
  }
  // Voice recordings reuse the existing private evidence bucket and its business-folder RLS.
  // Audio bytes never enter JSONB/localStorage; only metadata and the private Storage path do.
  async function uploadVoiceNoteAudio(blob, note) {
    if (!ready || !business?.id || !user?.id) throw new Error('Sign in before uploading a voice recording.');
    if (!(blob instanceof Blob) || !blob.size) throw new Error('The voice recording is empty.');
    const mime = String(blob.type || note.audioMime || 'audio/webm').split(';')[0].toLowerCase();
    const extensions = { 'audio/webm':'webm', 'audio/ogg':'ogg', 'audio/mp4':'m4a', 'audio/mpeg':'mp3', 'audio/wav':'wav' };
    if (!extensions[mime]) throw new Error(`Unsupported voice recording format: ${mime}`);
    const path = `${business.id}/voice-notes/${String(note.id).replace(/[^a-zA-Z0-9_-]/g, '_')}/recording.${extensions[mime]}`;
    // Each note gets a unique immutable path. Avoid upsert: true because Storage
    // upserts require extra SELECT/UPDATE permissions that ordinary evidence uploads
    // do not need; this path is never intentionally overwritten.
    const { error } = await client().storage.from('wellcome-evidence').upload(path, blob, { contentType: mime, upsert: false });
    if (error) {
      const detail = [error.message, error.code && `code ${error.code}`, error.statusCode && `HTTP ${error.statusCode}`].filter(Boolean).join(' · ');
      throw new Error(`Voice recording cloud upload failed (${detail}).`);
    }
    return { storagePath: path, audioMime: mime, audioSize: blob.size, audioUploadedAt: new Date().toISOString() };
  }
  async function downloadVoiceNoteAudio(note) {
    if (!ready || !note?.storagePath) throw new Error('This recording is not available in the cloud workspace yet.');
    const { data, error } = await client().storage.from('wellcome-evidence').download(note.storagePath);
    if (error) { const detail = [error.message, error.code && `code ${error.code}`, error.statusCode && `HTTP ${error.statusCode}`].filter(Boolean).join(' · '); throw new Error(`Could not download the voice recording (${detail}).`); }
    return data;
  }
  async function deleteVoiceNoteAudio(note) {
    if (!ready || !note?.storagePath) return;
    const { error } = await client().storage.from('wellcome-evidence').remove([note.storagePath]);
    if (error) throw new Error(`Could not delete the cloud voice recording: ${error.message}`);
  }


  async function loadWorkspaceProfile() {
    if (!ready || !business?.id || !user?.id) throw new Error('Business cloud connection is not ready.');
    const [{ data: businessRow, error: businessError }, { data: profile, error: profileError }] = await Promise.all([
      client().from('businesses').select('id,name,currency').eq('id', business.id).single(),
      client().from('wellcome_profiles').select('owner_name,profile_image_path,updated_at').eq('business_id', business.id).eq('user_id', user.id).maybeSingle()
    ]);
    if (businessError) throw new Error(`Could not load business profile: ${businessError.message}`);
    if (profileError) throw new Error(`Could not load personal profile: ${profileError.message}`);
    let profileImageUrl = '';
    if (profile?.profile_image_path) {
      const { data, error } = await client().storage.from(PROFILE_BUCKET).createSignedUrl(profile.profile_image_path, 60 * 60 * 24 * 7);
      if (error) throw new Error(`Could not load profile picture: ${error.message}`);
      profileImageUrl = data?.signedUrl || '';
    }
    business = businessRow;
    return { businessName: businessRow.name, currency: businessRow.currency || 'NGN', ownerName: profile?.owner_name || user.user_metadata?.full_name || '', profileImagePath: profile?.profile_image_path || '', profileImageDataUrl: profileImageUrl };
  }
  async function saveWorkspaceProfile(settings) {
    if (!ready || !business?.id || !user?.id) throw new Error('Business cloud connection is not ready.');
    const name = String(settings.businessName || '').trim();
    if (!name) throw new Error('Enter a business name.');
    const { data: updatedBusiness, error: businessError } = await client().from('businesses').update({ name, currency: settings.currency || 'NGN' }).eq('id', business.id).select('id,name,currency').single();
    if (businessError) throw new Error(`Could not save business name: ${businessError.message}`);
    const profileRow = { business_id: business.id, user_id: user.id, owner_name: String(settings.ownerName || '').trim(), profile_image_path: settings.profileImagePath || null, updated_at: new Date().toISOString() };
    const { error: profileError } = await client().from('wellcome_profiles').upsert(profileRow, { onConflict: 'business_id,user_id' });
    if (profileError) throw new Error(`Could not save profile details: ${profileError.message}`);
    business = updatedBusiness;
    return updatedBusiness;
  }
  async function uploadProfileImage(file) {
    if (!ready || !business?.id || !user?.id) throw new Error('Business cloud connection is not ready.');
    if (!(file instanceof Blob) || !/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 2 * 1024 * 1024) throw new Error('Choose a PNG, JPG or WEBP image under 2 MB.');
    const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const path = `${business.id}/${user.id}/profile.${ext}`;
    const { error } = await client().storage.from(PROFILE_BUCKET).upload(path, file, { upsert: true, contentType: file.type });
    if (error) throw new Error(`Could not upload profile picture: ${error.message}`);
    const { data, error: signedError } = await client().storage.from(PROFILE_BUCKET).createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signedError) throw new Error(`Picture uploaded but could not be opened: ${signedError.message}`);
    return { profileImagePath: path, profileImageDataUrl: data.signedUrl };
  }
  async function loadAssistantChats() {
    if (!ready || !business?.id || !user?.id) throw new Error('Business cloud connection is not ready.');
    const { data, error } = await client().from('assistant_chats').select('id,title,messages,created_at,updated_at').eq('business_id', business.id).eq('user_id', user.id).order('created_at', { ascending: true });
    if (error) throw new Error(`Could not load saved AI conversations: ${error.message}`);
    return (data || []).map(row => ({ id: row.id, title: row.title || 'New chat', messages: Array.isArray(row.messages) ? row.messages : [], createdAt: row.created_at, updatedAt: row.updated_at }));
  }
  async function saveAssistantChats(chats) {
    if (!ready || !business?.id || !user?.id || !Array.isArray(chats) || !chats.length) return;
    const rows = chats.map(chat => ({ id: String(chat.id), business_id: business.id, user_id: user.id, title: String(chat.title || 'New chat').slice(0,70), messages: Array.isArray(chat.messages) ? chat.messages : [], created_at: chat.createdAt || new Date().toISOString(), updated_at: chat.updatedAt || new Date().toISOString() }));
    const { error } = await client().from('assistant_chats').upsert(rows, { onConflict: 'business_id,user_id,id' });
    if (error) throw new Error(`Could not sync AI chat history: ${error.message}`);
  }

  async function deleteAssistantChat(chatId) {
    if (!ready || !business?.id || !user?.id) return;
    const { error } = await client().from('assistant_chats').delete().eq('business_id', business.id).eq('user_id', user.id).eq('id', String(chatId));
    if (error) throw new Error(`Could not delete the AI conversation: ${error.message}`);
  }

  async function loadCollection(collection) {
    if (!ready || !business?.id || !user?.id || !auxiliaryCollections.includes(collection)) return [];
    const { data, error } = await client().from('wellcome_workspace_records')
      .select('payload,updated_at').eq('business_id', business.id)
      .eq('user_id', user.id).eq('collection_name', collection)
      .order('updated_at', { ascending: false });
    if (error) throw new Error(`Could not refresh ${collection}: ${error.message}`);
    return (data || []).map(row => row.payload).filter(Boolean);
  }

  async function deleteCollectionRecord(collection, recordId) {
    if (!ready || !business?.id || !user?.id || !auxiliaryCollections.includes(collection)) return;
    const { error } = await client().from('wellcome_workspace_records').delete()
      .eq('business_id', business.id).eq('user_id', user.id)
      .eq('collection_name', collection).eq('record_id', String(recordId));
    if (error) throw new Error(`Could not delete this ${collection === 'voice_notes' ? 'voice note' : 'record'} from the shared workspace: ${error.message}`);
  }

  async function syncCollection(collection, records) {
    if (!ready || !business?.id || !user?.id || !auxiliaryCollections.includes(collection) || !Array.isArray(records)) return;
    const rows = records.filter(record => record && record.id != null).map(record => ({
      business_id: business.id, user_id: user.id, collection_name: collection,
      record_id: String(record.id), payload: record, updated_at: new Date().toISOString()
    }));
    const keepIds = rows.map(row => row.record_id);
    const { data: existing, error: listError } = await client().from('wellcome_workspace_records')
      .select('record_id').eq('business_id', business.id).eq('user_id', user.id).eq('collection_name', collection);
    if (listError) throw new Error(`Could not check existing ${collection} records: ${listError.message}`);
    const removeIds = (existing || []).map(row => row.record_id).filter(id => !keepIds.includes(id));
    if (removeIds.length) {
      const { error: deleteError } = await client().from('wellcome_workspace_records').delete()
        .eq('business_id', business.id).eq('user_id', user.id).eq('collection_name', collection).in('record_id', removeIds);
      if (deleteError) throw new Error(`Could not sync deletions for ${collection}: ${deleteError.message}`);
    }
    if (!rows.length) return;
    const { error } = await client().from('wellcome_workspace_records')
      .upsert(rows, { onConflict: 'business_id,collection_name,record_id' });
    if (error) throw new Error(`Cloud sync failed for ${collection}: ${error.message}`);
  }

  function sync(table, records, allCustomers, allOrders) {
  if (!ready) return;
  if (auxiliaryCollections.includes(cloudCollectionName(table))) {
    const cloudCollection = cloudCollectionName(table);
    queue = queue.catch(() => {}).then(() => syncCollection(cloudCollection, table === 'settings' ? [{ id: `${user.id}:workspace-settings`, ...(records || {}) }] : (records || [])));
    queue.catch(error => { console.error('[WELLCOME auxiliary cloud sync]', error); window.dispatchEvent(new CustomEvent('wellcome:cloud-sync-error', { detail: { message: error.message } })); });
    return;
  }
  if (!tables.includes(table)) return;
  
  queue = queue
    .catch(() => {})
    .then(() => upsert(
      table,
      records,
      allCustomers || [],
      allOrders || []
    ));
  
  queue.catch(error => {
    console.error('[WELLCOME cloud sync]', error);
    window.dispatchEvent(
      new CustomEvent('wellcome:cloud-sync-error', {
        detail: { message: error.message }
      })
    );
  });
}
  window.WELLCOME_CLOUD = { hydrate, sync, syncCollection, deleteCollectionRecord, loadCollection, deleteAssistantChat, loadAuditEvents, listEvidence, uploadEvidence, updateEvidenceLink, downloadEvidence, deleteEvidence, uploadVoiceNoteAudio, downloadVoiceNoteAudio, deleteVoiceNoteAudio, loadWorkspaceProfile, saveWorkspaceProfile, uploadProfileImage, loadAssistantChats, saveAssistantChats, get ready() { return ready; } };
})();
