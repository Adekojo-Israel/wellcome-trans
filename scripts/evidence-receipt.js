(() => {
  'use strict';

  // Builds a receipt-style WELLCOME evidence PDF (details + history) and can merge the
  // original uploaded document behind it so one file contains everything.
  const PDF_LIB_URLS = [
    'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js',
    'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js'
  ];
  let pdfLibPromise = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src; script.async = true;
      script.onload = () => window.PDFLib ? resolve(window.PDFLib) : (script.remove(), reject(new Error('The PDF builder did not load.')));
      script.onerror = () => { script.remove(); reject(new Error('Could not load the PDF builder.')); };
      document.head.append(script);
    });
  }
  // Tries each CDN in turn so one blocked or slow host does not break PDF downloads.
  function loadPdfLib() {
    if (typeof window !== 'undefined' && window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!pdfLibPromise) {
      pdfLibPromise = (async () => {
        for (const url of PDF_LIB_URLS) { try { return await loadScript(url); } catch (_) { /* try next host */ } }
        throw new Error('Could not load the PDF builder. Check your internet connection and try again.');
      })();
      pdfLibPromise.catch(() => { pdfLibPromise = null; });
    }
    return pdfLibPromise;
  }

  // Standard PDF fonts only support basic Latin text, so normalise everything else.
  const clean = value => String(value ?? '')
    .replace(/₦/g, 'NGN ').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...')
    .normalize('NFKD').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();

  const A4 = [595.28, 841.89];
  const MARGIN = 44;

  async function buildReceipt(PDFLib, data) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    doc.setTitle(`WELLCOME EVIDENCE - ${clean(data.fileName)}`);
    doc.setProducer('WELLCOME');
    doc.setCreator('WELLCOME');
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const green = rgb(0.078, 0.325, 0.176);
    const ink = rgb(0.06, 0.09, 0.16);
    const muted = rgb(0.39, 0.45, 0.55);
    const line = rgb(0.85, 0.88, 0.92);
    const soft = rgb(0.94, 0.97, 0.95);
    const width = A4[0] - MARGIN * 2;

    let page; let y;
    const addPage = first => {
      page = doc.addPage(A4);
      if (first) {
        page.drawRectangle({ x: 0, y: A4[1] - 108, width: A4[0], height: 108, color: green });
        page.drawText('WELLCOME EVIDENCE', { x: MARGIN, y: A4[1] - 52, size: 22, font: bold, color: rgb(1, 1, 1) });
        page.drawText('DOCUMENT DETAILS AND HISTORY', { x: MARGIN, y: A4[1] - 76, size: 11, font: regular, color: rgb(0.85, 0.95, 0.88) });
        const generated = clean(`Generated ${data.generatedAt}`);
        page.drawText(generated, { x: A4[0] - MARGIN - regular.widthOfTextAtSize(generated, 9), y: A4[1] - 52, size: 9, font: regular, color: rgb(0.85, 0.95, 0.88) });
        const ref = clean(`Ref ${String(data.recordId || '').slice(0, 8).toUpperCase()}`);
        page.drawText(ref, { x: A4[0] - MARGIN - bold.widthOfTextAtSize(ref, 11), y: A4[1] - 76, size: 11, font: bold, color: rgb(1, 1, 1) });
        y = A4[1] - 108 - 34;
      } else {
        page.drawText('WELLCOME EVIDENCE (continued)', { x: MARGIN, y: A4[1] - 40, size: 9, font: bold, color: green });
        page.drawLine({ start: { x: MARGIN, y: A4[1] - 48 }, end: { x: A4[0] - MARGIN, y: A4[1] - 48 }, thickness: 0.6, color: line });
        y = A4[1] - 74;
      }
    };
    const ensure = needed => { if (y - needed < 70) addPage(false); };
    const wrap = (text, font, size, maxWidth) => {
      const words = clean(text).split(' ').filter(Boolean);
      const out = []; let current = '';
      for (const word of words) {
        let w = word;
        while (font.widthOfTextAtSize(w, size) > maxWidth) {
          let cut = w.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > maxWidth) cut--;
          if (current) { out.push(current); current = ''; }
          out.push(w.slice(0, cut)); w = w.slice(cut);
        }
        const test = current ? `${current} ${w}` : w;
        if (font.widthOfTextAtSize(test, size) > maxWidth && current) { out.push(current); current = w; } else current = test;
      }
      if (current) out.push(current);
      return out.length ? out : [''];
    };
    const sectionTitle = text => {
      ensure(40);
      page.drawText(clean(text).toUpperCase(), { x: MARGIN, y, size: 9.5, font: bold, color: green });
      y -= 7;
      page.drawLine({ start: { x: MARGIN, y }, end: { x: A4[0] - MARGIN, y }, thickness: 1, color: green });
      y -= 18;
    };
    const row = (label, value) => {
      const labelW = 138;
      const lines = wrap(value || '-', regular, 10, width - labelW - 8);
      ensure(lines.length * 14 + 10);
      page.drawText(clean(label), { x: MARGIN, y, size: 9.5, font: regular, color: muted });
      lines.forEach((text, index) => page.drawText(text, { x: MARGIN + labelW, y: y - index * 14, size: 10, font: bold, color: ink }));
      y -= lines.length * 14 + 3;
      page.drawLine({ start: { x: MARGIN, y: y + 6 }, end: { x: A4[0] - MARGIN, y: y + 6 }, thickness: 0.4, color: line });
      y -= 7;
    };

    addPage(true);

    // Summary strip
    page.drawRectangle({ x: MARGIN, y: y - 46, width, height: 56, color: soft, borderColor: line, borderWidth: 0.6 });
    const nameLines = wrap(data.fileName || 'Document', bold, 13, width - 24).slice(0, 2);
    nameLines.forEach((text, index) => page.drawText(text, { x: MARGIN + 12, y: y - 8 - index * 16, size: 13, font: bold, color: ink }));
    page.drawText(clean(`${data.category || 'Other'}${data.sizeLabel ? ` - ${data.sizeLabel}` : ''}`), { x: MARGIN + 12, y: y - 8 - nameLines.length * 16, size: 9, font: regular, color: muted });
    y -= 78;

    sectionTitle('Document details');
    row('Uploaded', data.uploadedAt || 'Date unavailable');
    row('Record ID', data.recordId);
    row('Linked record', data.linkedLabel);
    (data.linkedLines || []).forEach(([label, value]) => row(label, value));

    if (Array.isArray(data.extracted) && data.extracted.length) {
      y -= 6;
      sectionTitle('Analysed details');
      data.extracted.forEach(([label, value]) => row(label, value));
    }

    y -= 6;
    sectionTitle('Document history');
    const history = Array.isArray(data.history) ? data.history : [];
    if (!history.length) {
      ensure(30);
      page.drawText('Only the original upload is recorded. No later events are available.', { x: MARGIN, y, size: 10, font: regular, color: muted });
      y -= 22;
    }
    history.forEach(event => {
      const detail = clean(`${event.details || ''}${event.actor ? ` (${event.actor})` : ''}`);
      const detailLines = detail ? wrap(detail, regular, 9.5, width - 22) : [];
      ensure(30 + detailLines.length * 13);
      page.drawCircle({ x: MARGIN + 4, y: y + 3, size: 3, color: green });
      page.drawText(clean(event.action || 'Document event'), { x: MARGIN + 16, y, size: 10, font: bold, color: ink });
      const when = clean(event.when || '');
      page.drawText(when, { x: A4[0] - MARGIN - regular.widthOfTextAtSize(when, 9), y, size: 9, font: regular, color: muted });
      y -= 14;
      detailLines.forEach(text => { page.drawText(text, { x: MARGIN + 16, y, size: 9.5, font: regular, color: muted }); y -= 13; });
      y -= 7;
    });

    y -= 6;
    ensure(80);
    const note = data.originalIncluded
      ? `The original document "${data.fileName}" follows these pages in the same file.`
      : 'The original document is not attached to this file.';
    const noteLines = [...wrap(note, regular, 9, width - 20), ...wrap('This document records details held in the WELLCOME workspace. It does not establish document authenticity or confirm that a payment has settled.', regular, 9, width - 20)];
    page.drawRectangle({ x: MARGIN, y: y - noteLines.length * 12 - 10, width, height: noteLines.length * 12 + 18, color: soft, borderColor: line, borderWidth: 0.6 });
    noteLines.forEach((text, index) => page.drawText(text, { x: MARGIN + 10, y: y - 6 - index * 12, size: 9, font: regular, color: muted }));

    // Footers with page numbers (Welcome Evidence pages only)
    const total = doc.getPageCount();
    doc.getPages().forEach((p, index) => {
      const label = `WELLCOME  -  Welcome Evidence page ${index + 1} of ${total}`;
      p.drawText(label, { x: MARGIN, y: 30, size: 8, font: regular, color: muted });
    });
    return doc;
  }

  async function imageToPngBytes(blob) {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return new Uint8Array(await png.arrayBuffer());
  }

  // Returns true when the original was merged into `doc`, false when its type cannot be merged.
  async function appendOriginal(PDFLib, doc, blob, fileName, mime) {
    const ext = (String(fileName || '').split('.').pop() || '').toLowerCase();
    const type = String(mime || blob.type || '').toLowerCase();
    if (ext === 'pdf' || type === 'application/pdf') {
      const source = await PDFLib.PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true });
      const pages = await doc.copyPages(source, source.getPageIndices());
      pages.forEach(p => doc.addPage(p));
      return true;
    }
    const isPng = ext === 'png' || type === 'image/png';
    const isJpg = ['jpg', 'jpeg'].includes(ext) || type === 'image/jpeg';
    const isOtherImage = ['webp', 'gif', 'bmp'].includes(ext) || /^image\/(webp|gif|bmp)$/.test(type);
    if (!isPng && !isJpg && !isOtherImage) return false;
    let image;
    if (isJpg) image = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    else if (isPng) image = await doc.embedPng(new Uint8Array(await blob.arrayBuffer()));
    else image = await doc.embedPng(await imageToPngBytes(blob));
    const page = doc.addPage(A4);
    const boxW = A4[0] - 72; const boxH = A4[1] - 120;
    const scale = Math.min(boxW / image.width, boxH / image.height, 1);
    const w = image.width * scale; const h = image.height * scale;
    page.drawImage(image, { x: (A4[0] - w) / 2, y: A4[1] - 70 - h, width: w, height: h });
    return true;
  }

  const api = { loadPdfLib, buildReceipt, appendOriginal, clean };
  if (typeof window !== 'undefined') window.WELLCOME_RECEIPT = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
