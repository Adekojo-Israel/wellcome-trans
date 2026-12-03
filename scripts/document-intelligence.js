/* WELLCOME free local document extraction.
 * PDF text is read with PDF.js. Image/scanned-page OCR uses Tesseract.js (open source).
 * OCR runs in the user's browser; no document is sent to a paid AI service.
 */
(() => {
  'use strict';
  const MAX_BYTES = 15 * 1024 * 1024;
  if (window.pdfjsLib?.GlobalWorkerOptions) window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const TESSERACT_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  let tesseractPromise;
  let cachedOcrWorker = null;
  let activeOcrProgress = null;

  function checkCancelled(control) {
    if (control?.cancelled) { const error = new Error('Document analysis cancelled.'); error.name = 'AbortError'; throw error; }
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TESSERACT_SRC;
      script.async = true;
      script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('The free OCR library could not be loaded. Check your internet connection and retry.'));
      script.onerror = () => reject(new Error('Could not load the free OCR library. Check your internet connection and retry.'));
      document.head.appendChild(script);
    });
    return tesseractPromise;
  }

  async function createOcrWorker(progress, control) {
    activeOcrProgress = progress;
    if (cachedOcrWorker) { if (control) control.worker = cachedOcrWorker; return cachedOcrWorker; }
    const Tesseract = await loadTesseract();
    checkCancelled(control);
    cachedOcrWorker = await Tesseract.createWorker('eng', 1, {
      logger: message => { if (typeof activeOcrProgress === 'function') activeOcrProgress(message); },
      workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js',
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5/tesseract-core.wasm.js',
      langPath: 'https://tessdata.projectnaptha.com/4.0.0'
    });
    if (control) control.worker = cachedOcrWorker;
    checkCancelled(control);
    return cachedOcrWorker;
  }

  function pdfItemsToReadableLines(items) {
    const positioned = items.filter(item => item.str && item.str.trim()).map(item => ({
      text: item.str.trim(), x: Number(item.transform?.[4] || 0), y: Number(item.transform?.[5] || 0), width: Number(item.width || 0)
    })).sort((a,b) => b.y-a.y || a.x-b.x);
    const rows = [];
    for (const item of positioned) {
      let row = rows.find(candidate => Math.abs(candidate.y-item.y) <= 2.5);
      if (!row) { row = { y:item.y, items:[] }; rows.push(row); }
      row.items.push(item);
    }
    return rows.sort((a,b)=>b.y-a.y).map(row => row.items.sort((a,b)=>a.x-b.x).map(item=>item.text).join(' ').replace(/\s+/g,' ').trim()).filter(Boolean).join('\n');
  }

  function formatExtractedText(text) {
    return String(text || '').replace(/\r/g,'\n').replace(/[\u00a0\t]+/g,' ')
      .split('\n').map(line=>line.replace(/\s{2,}/g,' ').trim())
      .reduce((out,line)=>{ if (!line) { if (out.length && out[out.length-1] !== '') out.push(''); } else out.push(line); return out; }, [])
      .join('\n').replace(/\n{3,}/g,'\n\n').trim();
  }

  async function extractPdf(file, progress, control) {
    if (!window.pdfjsLib) throw new Error('PDF reader is unavailable. Reload WELLCOME and try again.');
    const data = new Uint8Array(await file.arrayBuffer());
    checkCancelled(control);
    const loadingTask = window.pdfjsLib.getDocument({ data });
    if (control) control.pdfTask = loadingTask;
    const pdf = await loadingTask.promise;
    checkCancelled(control);
    const textPages = [];
    for (let pageNo = 1; pageNo <= Math.min(pdf.numPages, 20); pageNo++) {
      checkCancelled(control);
      if (typeof progress === 'function') progress({ status: `Reading PDF page ${pageNo}`, progress: (pageNo - 1) / Math.min(pdf.numPages, 20) * 0.4 });
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const text = pdfItemsToReadableLines(content.items);
      textPages.push(text);
    }
    let combined = textPages.filter(Boolean).join('\n');
    checkCancelled(control);
    if (combined.replace(/\s/g, '').length >= 40) {
      return { text: combined, method: 'PDF text extraction', warnings: pdf.numPages > 20 ? ['Only the first 20 pages were processed.'] : [] };
    }
    let worker;
    try {
      worker = await createOcrWorker(progress, control);
      const ocrPages = [];
      for (let pageNo = 1; pageNo <= Math.min(pdf.numPages, 10); pageNo++) {
        checkCancelled(control);
        if (typeof progress === 'function') progress({ status: `recognizing page ${pageNo}`, progress: (pageNo - 1) / Math.min(pdf.numPages, 10) });
        const page = await pdf.getPage(pageNo);
        const viewport = page.getViewport({ scale: 1.6 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        const result = await worker.recognize(canvas);
        checkCancelled(control);
        ocrPages.push(result.data.text || '');
        canvas.width = 1; canvas.height = 1;
      }
      return { text: ocrPages.join('\n'), method: 'PDF page OCR', warnings: pdf.numPages > 10 ? ['Only the first 10 scanned pages were processed.'] : [] };
    } finally { if (control) control.worker = null; activeOcrProgress = null; }
  }

  async function extractImage(file, progress, control) {
    const worker = await createOcrWorker(progress, control);
    checkCancelled(control);
    const result = await worker.recognize(file);
    checkCancelled(control);
    if (control) control.worker = null;
    activeOcrProgress = null;
    return { text: result.data.text || '', method: 'Image OCR', warnings: [] };
  }

  function findMatch(text, patterns) {
    for (const pattern of patterns) { const match = text.match(pattern); if (match && match[1]) return match[1].trim().replace(/[|,;]+$/, ''); }
    return null;
  }
  function parseAmount(value) {
    if (!value) return null;
    const cleaned = value.replace(/,/g, '').replace(/[^0-9.()-]/g, '').replace(/[()]/g, m => m === '(' ? '-' : '');
    const n = Number(cleaned); return Number.isFinite(n) ? n : null;
  }
  function amountNear(text, labels) {
    const escaped = labels.join('|');
    const patterns = [new RegExp(`(?:${escaped})\\s*[:：]?\\s*(?:NGN|N|₦|USD|\\$|GBP|£)?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)`, 'i'), new RegExp(`(?:${escaped})[^\\n]{0,35}?(?:NGN|N|₦|USD|\\$|GBP|£)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)`, 'i')];
    return parseAmount(findMatch(text, patterns));
  }
  function detectCurrency(text) {
    if (/₦|\bNGN\b|\bNaira\b/i.test(text)) return 'NGN';
    if (/\$|\bUSD\b/i.test(text)) return 'USD';
    if (/£|\bGBP\b/i.test(text)) return 'GBP';
    if (/€|\bEUR\b/i.test(text)) return 'EUR';
    return null;
  }
  function extractFields(text, method, warnings) {
    const normalized = String(text || '').replace(/\r/g, '\n').replace(/[ \t]+/g, ' ');
    const lower = normalized.toLowerCase();
    let type = 'other';
    if (/purchase\s*order|\bpo\s*(?:no|number|#)/i.test(normalized)) type = 'purchase_order';
    else if (/receipt|payment received|paid in full/i.test(normalized)) type = 'receipt';
    else if (/invoice|bill to|amount due/i.test(normalized)) type = 'invoice';
    else if (/agreement|contract|terms and conditions/i.test(normalized)) type = 'contract';
    const docNo = findMatch(normalized, [/(?:invoice|receipt|document|reference|order)\s*(?:no\.?|number|#|id)\s*[:：-]?\s*([A-Z0-9][A-Z0-9\/-]{2,})/i, /\b(?:INV|REC|PO)[-\/]?[A-Z0-9-]{3,}\b/i]);
    const date = findMatch(normalized, [/(?:invoice\s*)?date\s*[:：-]?\s*([0-3]?\d[\/-][01]?\d[\/-](?:20)?\d{2}|20\d{2}-[01]?\d-[0-3]?\d)/i, /\b(20\d{2}-[01]?\d-[0-3]?\d)\b/]);
    const due = findMatch(normalized, [/due\s*date\s*[:：-]?\s*([0-3]?\d[\/-][01]?\d[\/-](?:20)?\d{2}|20\d{2}-[01]?\d-[0-3]?\d)/i]);
    const total = amountNear(normalized, ['grand total','total amount','amount due','total']);
    const subtotal = amountNear(normalized, ['subtotal','sub-total','sub total']);
    const tax = amountNear(normalized, ['vat','tax']);
    const paid = amountNear(normalized, ['amount paid','paid amount','paid']);
    const balance = amountNear(normalized, ['balance due','outstanding balance','amount outstanding']);
    const currency = detectCurrency(normalized);
    const lines = normalized.split('\n').map(x=>x.trim()).filter(Boolean);
    const issuer = lines.slice(0, 8).find(x => x.length > 2 && x.length < 90 && !/invoice|receipt|tax|date|no\.?\s*:/i.test(x)) || null;
    const resultWarnings = [...warnings, 'This is local OCR and rule-based extraction, not generative AI. Check every extracted field against the original.', 'OCR may misread digits, names, dates and decimal points.', 'Extraction does not establish document authenticity or confirm that a payment settled.'];
    if (!normalized.trim()) resultWarnings.unshift('No readable text was detected. Try a clearer scan or a text-based PDF.');
    if (!total) resultWarnings.push('A total amount could not be identified confidently.');
    return {
      document_type: type, issuer, recipient: null, document_number: docNo, issue_date: date, due_date: due,
      currency, subtotal, tax, total, amount_paid: paid, balance_due: balance, payment_reference: null,
      line_items: [], summary: lines.slice(0, 8).join(' · ').slice(0, 900) || 'No readable text was extracted.',
      warnings: resultWarnings, extraction_method: method, extracted_text: normalized.slice(0, 30000)
    };
  }

  async function enhanceWithAI(parsed, sourceText, client) {
    const extractionPrompt = `Extract document fields from the supplied OCR text. Return ONLY a valid JSON object with these keys: document_type, issuer, recipient, document_number, issue_date, due_date, currency, subtotal, tax, total, amount_paid, balance_due, payment_reference, summary. Use null when a value is not clearly present. Do not calculate missing amounts, infer missing dates, or invent details. Use only literal evidence in the OCR text.`;
    try {
      const { data, error } = await client.functions.invoke('smart-function', {
        body: {
          question: extractionPrompt,
          context: {
            task: 'evidence_document_extraction',
            sourceText: String(sourceText || '').slice(0, 18000),
            localExtraction: parsed
          },
          history: []
        }
      });
      if (error || !data?.answer) throw error || new Error(data?.error || 'AI extraction returned no answer.');
      let raw = String(data.answer).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/,'');
      const start = raw.indexOf('{');
      const end = raw.lastIndexOf('}');
      if (start < 0 || end <= start) throw new Error('AI extraction did not return structured JSON.');
      const ai = JSON.parse(raw.slice(start, end + 1));
      const allowed = ['document_type','issuer','recipient','document_number','issue_date','due_date','currency','subtotal','tax','total','amount_paid','balance_due','payment_reference','summary'];
      const merged = { ...parsed };
      for (const key of allowed) {
        const value = ai[key];
        if (value === null || value === undefined || value === '') continue;
        if (['subtotal','tax','total','amount_paid','balance_due'].includes(key)) {
          const number = Number(value);
          if (Number.isFinite(number) && number >= 0) merged[key] = number;
        } else if (typeof value === 'string' && value.length <= 1200) {
          merged[key] = value;
        }
      }
      merged.extraction_method = `${parsed.extraction_method} + AI-assisted field review`;
      merged.warnings = [...(parsed.warnings || []), 'AI-assisted extraction was applied. Check every extracted field against the original document.'];
      merged.ai_assisted = true;
      return merged;
    } catch (error) {
      console.warn('[WELLCOME] AI evidence extraction unavailable; keeping manual extraction:', error);
      parsed.warnings = [...(parsed.warnings || []), 'AI analysis was unavailable. The manual OCR and rule-based extraction is still available; check all fields against the original document.'];
      parsed.ai_assisted = false;
      return parsed;
    }
  }

  async function analyse(item, progress, control = {}) {
    if (!item?.storagePath || !window.WELLCOME_CLOUD?.ready) throw new Error('This evidence file is not available in the signed-in cloud workspace.');
    if (!window.wellcomeSupabase) throw new Error('Supabase is not connected.');
    const client = window.wellcomeSupabase;
    const { data: file, error: fileError } = await client.storage.from('wellcome-evidence').download(item.storagePath);
    if (fileError) throw new Error(`Could not retrieve the evidence file: ${fileError.message}`);
    checkCancelled(control);
    if (!file || !file.size || file.size > MAX_BYTES) throw new Error('The file is empty or exceeds the 15 MB local extraction limit.');
    const mime = String(item.mimeType || file.type || '').toLowerCase();
    let extracted;
    if (mime === 'application/pdf' || String(item.name || '').toLowerCase().endsWith('.pdf')) extracted = await extractPdf(file, progress, control);
    else if (mime.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(item.name || '')) extracted = await extractImage(file, progress, control);
    else throw new Error('Free local extraction currently supports PDF, PNG, JPG, JPEG, WEBP, BMP and GIF. Word and Excel extraction will be added separately.');
    checkCancelled(control);
    let parsed = extractFields(extracted.text, extracted.method, extracted.warnings);
    parsed = await enhanceWithAI(parsed, extracted.text, client);
    parsed.extracted_text = formatExtractedText(parsed.extracted_text);
    parsed.summary = formatExtractedText(parsed.summary);
    checkCancelled(control);
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData?.user?.id) throw new Error('Please sign in again before saving the extraction.');
    const { data: documentRow, error: documentError } = await client.from('evidence_documents').select('id,business_id').eq('id', item.id).single();
    if (documentError || !documentRow?.business_id) throw new Error('Could not verify the business workspace for this evidence file.');
    const row = { evidence_document_id: item.id, business_id: documentRow.business_id, extracted_data: parsed, model: 'local-ocr-rules-v1', created_by: userData.user.id, processed_at: new Date().toISOString() };
    const { error: saveError } = await client.from('evidence_extractions').upsert(row, { onConflict: 'evidence_document_id' });
    if (saveError) throw new Error(`Extraction completed locally but could not be saved: ${saveError.message}`);
    return parsed;
  }
  window.WELLCOME_DOCUMENT_INTELLIGENCE = { analyse, cancelWorker(worker) { if (cachedOcrWorker === worker) cachedOcrWorker = null; if (activeOcrProgress) activeOcrProgress = null; return worker?.terminate?.(); } };
})();
