/* WELLCOME Financial Intelligence — deterministic, review-only helpers. */
(() => {
  'use strict';
  const DAY_MS = 86400000;
  const cleanHeader = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function detectDelimiter(line) {
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"' && line[i + 1] === '"' && quoted) { i++; continue; }
      if (line[i] === '"') quoted = !quoted;
      else if (!quoted && Object.prototype.hasOwnProperty.call(counts, line[i])) counts[line[i]]++;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  }
  function parseDelimited(inputText) {
    const input = String(inputText || '').replace(/^\uFEFF/, '');
    const delimiter = detectDelimiter(input.split(/\r?\n/, 1)[0] || '');
    const rows = []; let row = [], field = '', quoted = false;
    for (let i = 0; i < input.length; i++) {
      const ch = input[i], next = input[i + 1];
      if (ch === '"' && quoted && next === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === delimiter && !quoted) { row.push(field.trim()); field = ''; }
      else if ((ch === '\n' || ch === '\r') && !quoted) {
        if (ch === '\r' && next === '\n') i++;
        row.push(field.trim()); if (row.some(value => value !== '')) rows.push(row);
        row = []; field = '';
      } else field += ch;
    }
    row.push(field.trim()); if (row.some(value => value !== '')) rows.push(row);
    if (quoted) throw new Error('The CSV contains an unfinished quoted field.');
    return rows;
  }
  function parseAmount(value) {
    let raw = String(value ?? '').trim();
    if (!raw) return NaN;
    const negative = /^\(.*\)$/.test(raw) || /^-/.test(raw);
    raw = raw.replace(/[₦$£€,%\s()]/g, '').replace(/,/g, '');
    if (raw.startsWith('-')) raw = raw.slice(1);
    const amount = Number(raw);
    return Number.isFinite(amount) ? (negative ? -Math.abs(amount) : amount) : NaN;
  }
  function normalizeDate(value) {
    const raw = String(value || '').trim();
    let m = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    let year, month, day;
    if (m) [, year, month, day] = m;
    else {
      m = raw.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
      if (!m) return '';
      [, day, month, year] = m;
    }
    const y = Number(year), mo = Number(month), d = Number(day);
    const check = new Date(Date.UTC(y, mo - 1, d));
    if (y < 1900 || mo < 1 || mo > 12 || d < 1 || check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return '';
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  function parseStatement(text) {
    const rows = parseDelimited(text);
    if (rows.length < 2) throw new Error('The CSV needs a header row and at least one transaction.');
    const headers = rows.shift().map(cleanHeader);
    const find = names => headers.findIndex(header => names.some(name => header === name || header.startsWith(name)));
    const dateI = find(['date', 'transactiondate', 'valuedate', 'postingdate']);
    const descI = find(['description', 'details', 'narration', 'transactiondetails', 'particulars', 'memo']);
    const refI = find(['reference', 'ref', 'transactionid', 'chequereference']);
    const amountI = find(['amount', 'transactionamount']);
    const typeI = find(['type', 'transactiontype', 'drcr', 'debitcredit', 'direction']);
    const debitI = find(['debit', 'withdrawal', 'moneyout', 'paidout']);
    const creditI = find(['credit', 'deposit', 'moneyin', 'paidin']);
    if (dateI < 0 || descI < 0 || (amountI < 0 && debitI < 0 && creditI < 0)) {
      throw new Error('Could not identify required columns. Include Date, Description and Amount or Debit/Credit columns.');
    }
    const parsed = [], rejected = [];
    rows.forEach((cells, index) => {
      const date = normalizeDate(cells[dateI]);
      const description = String(cells[descI] || '').trim();
      let amount = NaN, direction = 'unknown';
      if (amountI >= 0) {
        const signed = parseAmount(cells[amountI]);
        amount = Math.abs(signed);
        direction = signed < 0 ? 'debit' : 'credit';
        if (typeI >= 0) {
          const kind = String(cells[typeI] || '').toLowerCase();
          if (/debit|withdraw|paid out|\bdr\b/.test(kind)) direction = 'debit';
          else if (/credit|deposit|paid in|\bcr\b/.test(kind)) direction = 'credit';
        }
      } else {
        const debit = Math.abs(parseAmount(cells[debitI]));
        const credit = Math.abs(parseAmount(cells[creditI]));
        if (debit > 0 && credit > 0) direction = 'mixed';
        else if (debit > 0) { amount = debit; direction = 'debit'; }
        else if (credit > 0) { amount = credit; direction = 'credit'; }
      }
      if (!date || !description || !Number.isFinite(amount) || amount <= 0 || direction === 'mixed') {
        rejected.push({ row: index + 2, reason: !date ? 'Invalid or unsupported date' : !description ? 'Missing description' : 'Invalid, zero or mixed amount' });
        return;
      }
      parsed.push({ date, description, reference: refI >= 0 ? String(cells[refI] || '').trim() : '', amount, direction, row: index + 2 });
    });
    return { transactions: parsed, rejected, totalRows: rows.length };
  }
  function dayDistance(a, b) {
    const da = Date.parse(`${a}T12:00:00Z`), db = Date.parse(`${b}T12:00:00Z`);
    return Number.isFinite(da) && Number.isFinite(db) ? Math.round(Math.abs(da - db) / DAY_MS) : Infinity;
  }
  function reconcileStatement(transactions, payments, expenses, dateWindow = 5) {
    const seen = new Set();
    const rows = transactions.map(row => {
      const identity = row.reference ? `ref:${row.reference.toLowerCase()}` : `desc:${row.description.toLowerCase().replace(/\s+/g, ' ').trim()}`;
      const key = [row.date, row.amount.toFixed(2), row.direction, identity].join('|');
      const duplicate = seen.has(key); seen.add(key);
      const records = row.direction === 'debit' ? expenses : payments;
      const matches = records.filter(record => record.status !== 'reversed').map(record => {
        const recordDate = record.transactionDate || record.date || String(record.createdAt || '').slice(0, 10);
        const amountDiff = Math.abs(Number(record.amount || 0) - row.amount);
        return { record, days: dayDistance(recordDate, row.date), amountDiff };
      }).filter(match => match.amountDiff < 0.01 && match.days <= dateWindow)
        .sort((a, b) => a.days - b.days);
      return { ...row, duplicate, matches, status: duplicate ? 'duplicate' : matches.length ? 'candidate' : 'unmatched' };
    });
    // Resolve candidates globally, prioritising the most constrained and closest date match.
    // A workspace record can only be allocated to one imported row in this review.
    const usedRecords = new Set();
    const candidates = rows.filter(row => !row.duplicate && row.matches.length)
      .sort((a, b) => a.matches.length - b.matches.length || a.matches[0].days - b.matches[0].days || a.row - b.row);
    for (const row of candidates) {
      const available = row.matches.filter(match => !usedRecords.has(String(match.record.id)));
      if (!available.length) { row.status = 'unmatched'; row.matches = []; continue; }
      const bestDays = available[0].days;
      const equallyClose = available.filter(match => match.days === bestDays);
      if (equallyClose.length > 1) { row.status = 'ambiguous'; row.matches = equallyClose; continue; }
      const selected = available[0];
      row.status = 'possible-match'; row.selectedMatch = selected;
      row.matches = [selected]; usedRecords.add(String(selected.record.id));
    }
    return {
      rows,
      summary: {
        imported: rows.length,
        possibleMatches: rows.filter(row => row.status === 'possible-match').length,
        ambiguous: rows.filter(row => row.status === 'ambiguous').length,
        duplicates: rows.filter(row => row.status === 'duplicate').length,
        unmatched: rows.filter(row => row.status === 'unmatched').length
      }
    };
  }
  function buildTransactionCase(type, id, workspace = {}) {
    const collections = { payment: workspace.payments || [], expense: workspace.expenses || [], order: workspace.orders || [] };
    if (!Object.prototype.hasOwnProperty.call(collections, type)) throw new Error('Unsupported transaction case type.');
    const record = collections[type].find(item => String(item.id) === String(id));
    if (!record) throw new Error('The selected transaction record was not found.');
    const payments = workspace.payments || [], orders = workspace.orders || [], evidence = workspace.evidence || [];
    const relatedOrder = type === 'order' ? record : type === 'payment' ? orders.find(order => order.id === record.orderId) : null;
    const relatedPayments = type === 'order' ? payments.filter(payment => payment.orderId === record.id) : type === 'payment' ? payments.filter(payment => payment.parentPaymentId === record.id || payment.id === record.parentPaymentId) : [];
    const linkedEvidence = evidence.filter(doc =>
      (doc.linkType === type && doc.linkId === record.id) ||
      (type === 'order' && relatedPayments.some(payment => doc.linkType === 'payment' && doc.linkId === payment.id))
    );
    const expectedCategory = type === 'order' ? 'Invoice' : 'Receipt';
    const hasExpectedEvidence = linkedEvidence.some(doc => doc.category === expectedCategory || (type !== 'order' && doc.category === 'Expense receipt'));
    const findings = [];
    if (!hasExpectedEvidence) findings.push({ code: 'evidence-not-linked', severity: 'review', message: `No ${type === 'expense' ? 'expense receipt' : expectedCategory.toLowerCase()} is linked to this ${type}.`, interpretation: 'A missing attachment does not establish that the transaction did not occur.' });
    if (type === 'payment' && !record.orderId) findings.push({ code: 'payment-unallocated', severity: 'review', message: 'This payment is not allocated to an order.', interpretation: 'It may be valid; identify the related order or customer before closing the review.' });
    if (record.status === 'reversed') findings.push({ code: 'record-reversed', severity: 'information', message: 'This workspace record is marked reversed.', interpretation: 'Check its reversal history and any linked allocation records.' });
    const amount = Number(record.amount || 0);
    if (!Number.isFinite(amount)) findings.push({ code: 'invalid-record-amount', severity: 'review', message: 'The recorded amount is not numeric.', interpretation: 'Correct the source record before relying on amount comparisons.' });
    return {
      reportType: 'WELLCOME_TRANSACTION_CASE', reportVersion: 1,
      generatedAt: new Date().toISOString(),
      scope: 'Workspace records and explicitly linked evidence only; no bank or payment-provider verification was performed.',
      subject: { type, id: record.id, label: record.customer || record.title || record.description || type, amount: Number.isFinite(amount) ? amount : null, currency: record.currency || 'NGN', date: record.transactionDate || record.date || String(record.createdAt || '').slice(0, 10) || null, status: record.status || 'not specified', reference: record.reference || null },
      relatedOrder: relatedOrder ? { id: relatedOrder.id, customer: relatedOrder.customer || null, description: relatedOrder.description || null, amount: Number(relatedOrder.amount || 0), status: relatedOrder.status || null } : null,
      relatedPayments: relatedPayments.map(payment => ({ id: payment.id, amount: Number(payment.amount || 0), date: payment.transactionDate || payment.date || null, status: payment.status || 'not specified', reference: payment.reference || null })),
      evidence: linkedEvidence.map(doc => ({ id: doc.id, name: doc.name, category: doc.category, linkType: doc.linkType, linkId: doc.linkId, extractedAmount: Number.isFinite(Number(doc.extractedData?.total)) ? Number(doc.extractedData.total) : null, extractionStatus: doc.extractionStatus || null })),
      findings,
      decision: 'REVIEW_REQUIRED',
      limitations: ['This report organizes existing workspace records; it does not authenticate documents.', 'A possible match or missing attachment is not proof of payment, non-payment, fraud or wrongdoing.', 'Verify important facts against original documents and the relevant bank or payment provider.']
    };
  }
  function calculateEvidenceCoverage(orders, payments, expenses, evidence) {
    const expected = [
      ...(orders || []).filter(order => order.status !== 'cancelled').map(order => ({ type: 'order', id: order.id, categories: ['Invoice'] })),
      ...(payments || []).filter(payment => payment.status !== 'reversed').map(payment => ({ type: 'payment', id: payment.id, categories: ['Receipt', 'Expense receipt'] })),
      ...(expenses || []).map(expense => ({ type: 'expense', id: expense.id, categories: ['Receipt', 'Expense receipt'] }))
    ];
    const docs = evidence || [];
    const covered = expected.filter(item => docs.some(doc => doc.linkType === item.type && doc.linkId === item.id && item.categories.includes(doc.category))).length;
    return { expected: expected.length, covered, missing: expected.length - covered, percentage: expected.length ? Math.round(covered / expected.length * 100) : null };
  }
  function detectExpenseAnomalies(expenses, minimumDifference = 5000) {
    const groups = new Map();
    for (const expense of expenses || []) {
      const category = String(expense.category || 'Uncategorised');
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(expense);
    }
    const anomalies = [];
    for (const [category, entries] of groups) {
      const ordered = entries.filter(entry => Number(entry.amount) > 0)
        .sort((a, b) => String(a.transactionDate || a.date || a.createdAt || '').localeCompare(String(b.transactionDate || b.date || b.createdAt || '')));
      if (ordered.length < 4) continue; // Three prior observations plus the latest entry.
      const prior = ordered.slice(0, -1).map(entry => Number(entry.amount)).sort((a, b) => a - b);
      const middle = Math.floor(prior.length / 2);
      const median = prior.length % 2 ? prior[middle] : (prior[middle - 1] + prior[middle]) / 2;
      const latest = ordered[ordered.length - 1];
      const amount = Number(latest.amount);
      if (median > 0 && amount >= median * 2 && amount - median >= minimumDifference) {
        anomalies.push({ category, latest: amount, baseline: median, baselineCount: prior.length, latestDate: latest.transactionDate || latest.date || String(latest.createdAt || '').slice(0, 10), expenseId: latest.id });
      }
    }
    return anomalies.sort((a, b) => (b.latest / Math.max(1, b.baseline)) - (a.latest / Math.max(1, a.baseline)));
  }
  window.WELLCOME_FINANCE_INTELLIGENCE = { parseStatement, reconcileStatement, normalizeDate, detectExpenseAnomalies, calculateEvidenceCoverage, buildTransactionCase };
})();
