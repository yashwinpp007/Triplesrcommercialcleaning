/* The portal's motion and ease-of-use layer. It wraps the app's own functions and changes no data or document content. */
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.22,1,.36,1)';
  const motion = (node, frames, options) => (calm.matches || !node ? null : node.animate(frames, { easing: EASE, fill: 'backwards', ...options }));
  const stagger = (nodes, step = 60, y = 18) => nodes.forEach((n, i) =>
    motion(n, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { duration: 520, delay: Math.min(i, 8) * step }));
  const add = (parent, html) => { const n = el(html); parent.append(n); return n; };
  const aside = $('aside'), tabs = $('.tabs'), panel = $('#panel');
  const mobile = matchMedia('(max-width: 900px)');

  const ink = add(tabs, '<span class="ink"></span>');
  const chips = add(tabs, '<div class="chips"></div>');
  const total = add(aside, '<div class="totalbar" hidden></div>');
  const toasts = add(document.body, '<div class="toasts" role="status"></div>');
  const switcher = add(document.body, '<nav class="switch"><button data-view="edit" class="on">Edit</button><button data-view="preview">Preview</button></nav>');

  /* ---------- icons ---------- */
  const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICONS = {
    'new-quote': 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M12 12v6M9 15h6',
    'new-invoice': 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
    word: 'M12 4v11M7 11l5 5 5-5M5 20h14',
    pdf: 'M7 9V3h10v6M7 18H4v-7h16v7h-3M7 14h10v7H7z',
  };
  $$('.top [data-act]').forEach(b => {
    const d = ICONS[b.dataset.act];
    if (!d) return;
    b.textContent = b.textContent.replace(/^\+\s*/, '');
    b.insertAdjacentHTML('afterbegin', icon(d));
  });

  /* ---------- tabs, section shortcuts, total ---------- */
  function placeInk() {
    const on = $('.tabs button.on');
    if (on) { ink.style.width = on.offsetWidth + 'px'; ink.style.transform = `translateX(${on.offsetLeft}px)`; }
  }
  const sections = () => $$('#panel fieldset').filter(f => $('legend', f));
  const FILLED = {
    Client: d => d.client.trim(),
    'Scope of works': d => d.scope.trim(),
    Pricing: d => filledItems(d).some(i => parseFloat(i.rate)),
  };
  function markChips() {
    const d = cur(), top = (mobile.matches ? 0 : aside.getBoundingClientRect().top) + 150, all = sections();
    let here = 0;
    all.forEach((f, i) => { if (f.getBoundingClientRect().top < top) here = i; });
    $$('button', chips).forEach((b, i) => {
      b.classList.toggle('on', i === here);
      b.classList.toggle('done', !!(FILLED[b.textContent] && FILLED[b.textContent](d)));
    });
  }
  function drawChips() {
    const names = tab === 'edit' ? sections().map(f => $('legend', f).textContent) : [];
    if (chips.dataset.names !== names.join()) {
      chips.dataset.names = names.join();
      chips.innerHTML = names.map((n, i) => `<button data-jump="${i}">${esc(n)}</button>`).join('');
    }
    if (names.length) markChips();
  }
  function drawTotal() {
    total.hidden = tab !== 'edit';
    if (total.hidden) return;
    const rows = totalRows(cur()).filter(r => r[2]);
    const next = rows.map(r => `<div><small>${esc(r[0])}</small><b>${esc(r[1])}</b></div>`).join('');
    if (total.innerHTML === next) return;
    const before = $$('b', total).map(b => b.textContent);
    total.innerHTML = next;
    $$('b', total).forEach((b, i) => {
      if (before.length && before[i] !== b.textContent) motion(b, [{ transform: 'translateY(8px)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 350 });
    });
  }

  /* ---------- animate when the screen really changes, not on every keystroke ---------- */
  let panelKey = '', shownDoc = '';
  const basePanel = renderPanel, basePreview = renderPreview;
  function decorate() {
    $$('.doc-row').forEach(r => { r.tabIndex = 0; r.setAttribute('role', 'button'); });
    placeInk(); drawChips(); drawTotal();
    const key = tab + ':' + store.current;
    if (key !== panelKey) {
      panelKey = key;
      aside.scrollTo({ top: 0, behavior: 'instant' });
      stagger($$('#panel fieldset'));
      if (tab === 'saved') stagger($$('.doc-row'), 45, 12);
    }
  }
  function enterPages() {
    if (!cur() || shownDoc === store.current || !$('.page')) return;
    shownDoc = store.current;
    stagger($$('.page'), 110, 34);
  }
  renderPanel = () => { basePanel(); decorate(); };
  renderPreview = () => { basePreview(); drawTotal(); markChips(); enterPages(); };

  /* ---------- feedback ---------- */
  function toast(text) {
    const n = add(toasts, `<div class="toast">${esc(text)}</div>`);
    motion(n, [{ opacity: 0, transform: 'translateY(16px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
    setTimeout(() => {
      const out = motion(n, [{ opacity: 1 }, { opacity: 0, transform: 'translateX(24px)' }], { duration: 300, fill: 'forwards' });
      if (out) out.onfinish = () => n.remove(); else n.remove();
    }, 2800);
  }
  const wrap = (name, fn) => { const base = actions[name]; actions[name] = b => fn(base, b); };
  for (const [name, text] of [['new-quote', 'New quote'], ['new-invoice', 'New invoice'], ['duplicate', 'Duplicated as'], ['to-invoice', 'Created']]) {
    wrap(name, (base, b) => {
      const before = store.current;
      base(b);
      if (store.current !== before) { toast(`${text} ${cur().no}`); showView('edit'); }
    });
  }
  wrap('delete', (base, b) => {
    const d = cur();
    base(b);
    if (!store.docs.includes(d)) toast(`Deleted ${d.no}`);
  });
  wrap('add-item', (base, b) => {
    base(b);
    const row = $$('.item').pop();
    motion(row, [{ opacity: 0, transform: 'translateY(-12px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420 });
    if (row && !mobile.matches) $('input', row).focus({ preventScroll: true });
  });
  let removing = false;
  wrap('del-item', (base, b) => {
    if (removing) return;
    const row = b.closest('.item');
    const out = motion(row, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-28px)' }], { duration: 220, fill: 'forwards' });
    if (!out) return base(b);
    removing = true;
    out.onfinish = () => { removing = false; if (row.isConnected) base(b); };
  });
  const baseDownload = download;
  download = (blob, name) => { baseDownload(blob, name); toast(`Downloaded ${name}`); };

  /* ---------- events ---------- */
  function showView(view) {
    document.body.classList.toggle('show-preview', view === 'preview');
    $$('button', switcher).forEach(b => b.classList.toggle('on', b.dataset.view === view));
    fit();
  }
  document.addEventListener('click', e => {
    const jump = e.target.closest('[data-jump]'), view = e.target.closest('[data-view]');
    if (jump) sections()[jump.dataset.jump].scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' });
    if (view) { showView(view.dataset.view); scrollTo(0, 0); }
    if (e.target.closest('[data-open], [data-act^="new-"]')) showView('edit');
    if (e.target.closest('[data-tab]')) showView('edit');
  });
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('.top button, [data-act="add-item"]');
    if (!b || calm.matches) return;
    const box = b.getBoundingClientRect(), size = Math.max(box.width, box.height) * 2;
    b.style.position = 'relative'; b.style.overflow = 'hidden';
    const r = add(b, '<span class="ripple"></span>');
    Object.assign(r.style, { width: size + 'px', height: size + 'px', left: e.clientX - box.left - size / 2 + 'px', top: e.clientY - box.top - size / 2 + 'px' });
    setTimeout(() => r.remove(), 650);
  });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.doc-row')) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener('input', () => { drawTotal(); markChips(); $$('.doc-row').forEach(r => { r.tabIndex = 0; r.setAttribute('role', 'button'); }); });
  aside.addEventListener('scroll', markChips, { passive: true });
  addEventListener('scroll', markChips, { passive: true });
  addEventListener('resize', placeInk);

  // The first render can happen before this script runs.
  if ($('#panel').children.length) { decorate(); enterPages(); }
  document.fonts.ready.then(placeInk);
})();
