/* Fills the cards from wrapped.json before wrapped.js animates them.
   Looks for the data at ?data=<url>, then ../data/wrapped.json (yours, made by scripts/build_wrapped.py),
   then ../data/wrapped.example.json. Elements say what they show:
     data-k="path.to.value"  data-f="int|M|B|usd|pct|days"  data-html (the value holds <b> tags)
     data-needs="path"       the element is removed when that value is missing (a card you have no data for)
   The trading cards, the model lists and the calendar are built from the data. */
(function () {
  const q = new URLSearchParams(location.search);
  const tries = [q.get('data'), '../data/wrapped.json', '../data/wrapped.example.json'].filter(Boolean);
  let D = null;
  for (const url of tries) {
    try { const x = new XMLHttpRequest(); x.open('GET', url, false); x.send(); if (x.status === 200) { D = JSON.parse(x.responseText); break; } } catch (e) {}
  }
  if (!D) { console.warn('AI Wrapped: no data found; showing the built-in figures'); return; }
  window.WRAPPED = D;

  const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const F = {
    int: v => Math.round(v).toLocaleString('en-AU'),
    M: v => v >= 1e9 ? (v / 1e9).toFixed(1) + 'B' : (v / 1e6).toFixed(1) + 'M',
    B: v => v >= 1e9 ? Math.round(v / 1e9) + ' billion' : Math.round(v / 1e6) + ' million',
    usd: v => '$' + Math.round(v).toLocaleString('en-AU'),
    pct: v => Math.round(v * 100) + '%',
    days: v => v + (v === 1 ? ' day' : ' days'),
    raw: v => String(v),
  };

  document.querySelectorAll('[data-needs]').forEach(el => { if (!get(D, el.dataset.needs)) el.remove(); });
  document.querySelectorAll('[data-k]').forEach(el => {
    const v = get(D, el.dataset.k); if (v == null) return;
    const s = (F[el.dataset.f] || F.raw)(v);
    if (el.hasAttribute('data-html')) el.innerHTML = s; else el.textContent = s;
  });

  const models = D.top_models || [], ord = ['1st', '2nd', '3rd', '4th', '5th'];
  document.querySelectorAll('.tcard[data-model]').forEach(el => {
    const i = +el.dataset.model, m = models[i];
    if (!m) return el.remove();
    el.dataset.tc = JSON.stringify({ name: m.name, k1: el.classList.contains('solo') ? 'OUTPUT TOKENS' : 'OUTPUT',
      v1: F.M(m.output), k2: 'SHARE', v2: F.pct(m.share), rank: ord[i] + ' top model' });
  });
  document.querySelectorAll('[data-models-list]').forEach(ol => {
    ol.innerHTML = models.map((m, i) => `<li><span class="n">${i + 1}</span>${m.name}</li>`).join('');
  });
  const M = D.top_month;
  document.querySelectorAll('.cal').forEach(el => { if (M) { el.dataset.start = M.start_weekday; el.dataset.days = M.days.join(','); } });
  const tool = (get(D, 'first_prompt.tool') || 'Claude').toLowerCase();
  document.querySelectorAll('img[data-tool-logo]').forEach(img => { img.src = `icons/${tool === 'cursor' ? 'cursor' : 'claude'}.svg`; img.alt = D.first_prompt.tool; });
})();
