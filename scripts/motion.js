(() => {
  'use strict';
  // Subtle motion: dashboard figures count up once when a page opens or a value changes.
  const root = document.getElementById('viewRoot');
  if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const seen = new Map();
  const ease = t => 1 - Math.pow(1 - t, 3);

  function animate(el, key) {
    const text = el.textContent.trim();
    const m = text.match(/^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(\D*)$/);
    if (!m) return;
    const [, prefix, numText, suffix] = m;
    const target = parseFloat(numText.replace(/,/g, ''));
    if (!isFinite(target) || target === 0 || seen.get(key) === text) { seen.set(key, text); return; }
    seen.set(key, text);
    const decimals = (numText.split('.')[1] || '').length;
    const format = v => v.toLocaleString('en-NG', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    const duration = 650; const start = performance.now();
    el.style.fontVariantNumeric = 'tabular-nums';
    const frame = now => {
      const t = Math.min(1, (now - start) / duration);
      el.textContent = t < 1 ? prefix + format(target * ease(t)) + suffix : text;
      if (t < 1 && el.isConnected) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function run() {
    const view = (location.hash || '#overview') + '|';
    root.querySelectorAll('.metric-card').forEach(card => {
      const h = card.querySelector('h2'); const label = card.querySelector('.metric-label')?.textContent || '';
      if (h) animate(h, view + label);
    });
  }
  new MutationObserver(() => requestAnimationFrame(run)).observe(root, { childList: true });
  run();
})();
