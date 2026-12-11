'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n.toLocaleString('en-AU', { style: 'currency', currency: 'AUD' });
const round = n => Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-7) / 100;
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (iso, n) => { const d = new Date((iso || isoDay(new Date())) + 'T00:00'); d.setDate(d.getDate() + n); return isoDay(d); };
const niceDate = iso => iso ? new Date(iso + 'T00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const lines = t => String(t || '').split('\n').map(s => s.trim()).filter(Boolean);

const KEY = 'tsr-app-v1';
const DEFAULT_SETTINGS = {
  name: 'Triple SR Cleaning Services Pty Ltd', abn: '25 696 443 160', phone: '1300 557 279', email: 'triplesrservicespty@gmail.com',
  web: 'triplesrcommercialcleaning.com.au', address: 'Glendenning NSW 2761', preparedBy: '',
  accountName: '', bsb: '', accountNo: '', gst: 'none', rating: '4.6 ★', reviews: '36 Google reviews',
  quoteTerms: ['All amounts are in Australian dollars (AUD).', 'This quote is valid until the date shown above.',
    'Pricing is based on the scope and site conditions inspected or described. Changes are agreed in writing before they affect the price.',
    'Invoices are payable within 7 days of the invoice date.', 'One-off work is invoiced on completion. Recurring services are invoiced monthly.',
    "Either party may end a recurring service with 30 days' written notice.", 'The client provides safe access, power, water and any site induction required.',
    'Please report any concern within 48 hours of a clean so we can put it right.', 'Nothing in this quote limits your rights under the Australian Consumer Law.'].join('\n'),
  invoiceTerms: ['Payment is due by the date shown above.', 'Please use the invoice number as your payment reference.',
    'Please report any concern within 48 hours of a clean so we can put it right.'].join('\n'),
};

let store = { settings: { ...DEFAULT_SETTINGS }, docs: [], current: null };
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved) store = { ...store, ...saved, settings: { ...DEFAULT_SETTINGS, ...saved.settings } };
} catch (e) { alert('Saved data could not be read. Restore it from a backup file.'); }
let tab = 'edit';
const S = () => {
  // Settings saved before the business was renamed move to the new name.
  if (store.settings.name === 'Triple SR Commercial Cleaning') store.settings.name = DEFAULT_SETTINGS.name;
  return store.settings;
};
const cur = () => store.docs.find(d => d.id === store.current);

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); }
  catch (e) { alert('Could not save in this browser. Download a backup now.'); }
  if (typeof queueSync === 'function') queueSync();
}

function nextNumber(type) {
  const prefix = type === 'quote' ? 'TSR-Q-' : 'TSR-INV-';
  const used = store.docs.filter(d => d.type === type).map(d => +(d.no.match(/(\d+)\s*$/) || [0, 0])[1]);
  return prefix + String(Math.max(0, ...used) + 1).padStart(4, '0');
}
const newItem = billing => ({ title: '', detail: '', billing: billing || 'One-off', qty: 1, rate: '' });
function newDoc(type) {
  const today = isoDay(new Date());
  return {
    id: uid(), type, no: nextNumber(type), status: 'draft', date: today, due: addDays(today, type === 'quote' ? 30 : 7),
    preparedBy: S().preparedBy, client: '', contact: '', clientAbn: '', address: '', phone: '', email: '',
    service: '', site: '', frequency: '', window: '', scope: '', reference: '', period: '', paid: '', notes: '', cover: type === 'quote', gst: S().gst,
    letter: 'Thank you for the opportunity to quote for your premises. A clean site protects your people and shapes the first impression of every visitor, so this proposal is built around your space, your hours and your standards.\n\nThe following pages set out what we will clean, how often, and what it costs. If anything needs adjusting, we will revise it with you before work begins.',
    terms: type === 'quote' ? S().quoteTerms : S().invoiceTerms,
    items: [newItem(type === 'quote' ? 'Monthly' : 'One-off')],
  };
}
function create(doc) { store.docs.unshift(doc); store.current = doc.id; tab = 'edit'; persist(); renderAll(); }

/* ---------- calculations ---------- */
const amount = it => round((parseFloat(it.qty) || 0) * (parseFloat(it.rate) || 0));
const filledItems = d => d.items.filter(i => i.title || i.detail || parseFloat(i.rate));
function group(items, gst) {
  const sum = round(items.reduce((a, i) => a + amount(i), 0));
  const tax = gst === 'add' ? round(sum * 0.1) : gst === 'inc' ? round(sum / 11) : 0;
  return { subtotal: sum, tax, total: gst === 'add' ? round(sum + tax) : sum };
}
/* Rows of the totals box: [label, value, style] where style is '' (small line), 'g' or 'alt' (band) */
function totalRows(d) {
  const out = [], items = filledItems(d);
  const add = (t, label, style) => {
    if (d.gst === 'add') out.push(['Subtotal', money(t.subtotal), ''], ['GST (10%)', money(t.tax), '']);
    if (d.gst === 'inc') out.push(['Includes GST of', money(t.tax), '']);
    out.push([label, money(t.total), style]);
  };
  if (d.type === 'quote') {
    const once = items.filter(i => i.billing !== 'Monthly'), monthly = items.filter(i => i.billing === 'Monthly');
    if (once.length) add(group(once, d.gst), 'One-off total', 'g');
    if (monthly.length) add(group(monthly, d.gst), 'Monthly total', 'alt');
    if (!items.length) add(group([], d.gst), 'Total', 'g');
  } else {
    const t = group(items, d.gst), paid = parseFloat(d.paid) || 0;
    add(t, paid ? 'Invoice total' : 'Total due', paid ? '' : 'g');
    if (paid) out.push(['Paid', '−' + money(paid), ''], ['Balance due', money(round(t.total - paid)), 'g']);
  }
  return out;
}
const balance = d => round(group(filledItems(d), d.gst).total - (parseFloat(d.paid) || 0));
const docTitle = d => d.type === 'quote' ? 'Quotation' : d.gst === 'none' ? 'Invoice' : 'Tax Invoice';
const fileName = d => `${d.type === 'quote' ? 'Quote' : 'Invoice'} ${d.no} - ${d.client || 'Client'}`.replace(/[\/\\:*?"<>|]/g, '-');

/* ---------- form ---------- */
const field = (label, k, value, type = 'text', extra = '') =>
  `<label class="f"><span>${label}</span><input type="${type}" data-k="${k}" value="${esc(value)}" ${extra}></label>`;
const area = (label, k, value, rows = 4) => `<label class="f"><span>${label}</span><textarea data-k="${k}" rows="${rows}">${esc(value)}</textarea></label>`;
const select = (label, k, value, opts) =>
  `<label class="f"><span>${label}</span><select data-k="${k}">${opts.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
const box = (title, body) => `<fieldset><legend>${title}</legend><div>${body}</div></fieldset>`;
const GST = [['none', "Don't show GST"], ['add', 'Add 10% to prices'], ['inc', 'Prices include GST']];

function editForm(d) {
  const q = d.type === 'quote';
  const statuses = (q ? ['draft', 'sent', 'accepted', 'declined'] : ['draft', 'sent', 'paid']).map(s => [s, s[0].toUpperCase() + s.slice(1)]);
  const items = d.items.map((it, i) => `<div class="item" data-i="${i}">
    <input data-item="title" placeholder="Service, e.g. Office cleaning" value="${esc(it.title)}">
    <input data-item="detail" placeholder="Details (optional)" value="${esc(it.detail)}">
    <div class="nums">${q ? `<select data-item="billing">${['One-off', 'Monthly'].map(b => `<option ${b === it.billing ? 'selected' : ''}>${b}</option>`).join('')}</select>` : '<span></span>'}
    <input data-item="qty" type="number" step="any" placeholder="Qty" value="${esc(it.qty)}">
    <input data-item="rate" type="number" step="any" placeholder="Rate $" value="${esc(it.rate)}"></div>
    <div class="foot"><span data-amt>${money(amount(it))}</span><button class="link danger" data-act="del-item">Remove</button></div></div>`).join('');
  return box(q ? 'Quote' : 'Invoice',
    `<div class="g2">${field('Number', 'no', d.no)}${select('Status', 'status', d.status, statuses)}
     ${field('Date issued', 'date', d.date, 'date')}${field(q ? 'Valid until' : 'Payment due', 'due', d.due, 'date')}
     ${field('Prepared by', 'preparedBy', d.preparedBy)}${select('GST', 'gst', d.gst, GST)}</div>
     ${q ? `<label class="check"><input type="checkbox" data-k="cover" ${d.cover ? 'checked' : ''}> Include the cover page and letter</label>`
        : `<div class="g2">${field('PO / reference', 'reference', d.reference)}${field('Service period', 'period', d.period, 'text', 'placeholder="e.g. November 2026"')}</div>`}`)
  + box('Client', `${field('Business or client name', 'client', d.client)}
     <div class="g2">${field('Contact person', 'contact', d.contact)}${field('Client ABN', 'clientAbn', d.clientAbn)}
     ${field('Phone', 'phone', d.phone, 'tel')}${field('Email', 'email', d.email, 'email')}</div>${field('Address', 'address', d.address)}`)
  + box('Scope of works', `<label class="f"><span>Load from a service</span><select id="svc"><option value="">Choose…</option>${SERVICES.map((s, i) => `<option value="${i}">${esc(s.title)}</option>`).join('')}</select></label>
     ${field('Service heading', 'service', d.service)}${area('Inclusions, one per line', 'scope', d.scope, 6)}
     <div class="g2">${field('Site / areas', 'site', d.site)}${field('Frequency', 'frequency', d.frequency)}</div>${field('Service window', 'window', d.window)}`)
  + box('Pricing', `${items}<button data-act="add-item">+ Add line</button>${q ? '' : `<div style="margin-top:10px">${field('Amount already paid ($)', 'paid', d.paid, 'number', 'step="any"')}</div>`}`)
  + box('Wording', `${q ? area('Cover letter', 'letter', d.letter, 6) : ''}${area('Notes for the client (optional)', 'notes', d.notes, 3)}${area('Terms, one per line', 'terms', d.terms, 6)}`)
  + `<fieldset><button data-act="duplicate">Duplicate</button> ${q ? '<button data-act="to-invoice">Create invoice from this quote</button> ' : ''}<button class="danger" data-act="delete">Delete</button></fieldset>`;
}
function savedList() {
  return `<fieldset><label class="f"><span>Search by client or number</span><input id="search"></label><div id="list">${listRows('')}</div></fieldset>`
    + box('Backup', `<p class="note">${window.TSR_SYNC ? 'Documents are shared across your devices. A backup is still worth keeping.' : 'Documents are stored only in this browser on this computer. Download a backup regularly.'}</p>
       <button data-act="export">Download backup</button> <button data-act="import">Restore from backup</button>`);
}
function listRows(term) {
  const t = term.toLowerCase();
  const rows = store.docs.filter(d => (d.no + ' ' + d.client).toLowerCase().includes(t));
  return rows.map(d => {
    const total = d.type === 'quote' ? totalRows(d).filter(r => r[2]).map(r => r[1] + (r[0] === 'Monthly total' ? '/mo' : '')).join(' + ') : money(group(filledItems(d), d.gst).total);
    return `<div class="doc-row ${d.id === store.current ? 'on' : ''}" data-open="${d.id}"><div class="line"><b>${esc(d.no)}</b><span class="tag ${esc(d.status)}">${esc(d.status)}</span></div>
      <div class="line"><span>${esc(d.client || 'No client yet')}</span><b>${total}</b></div><small>${d.type === 'quote' ? 'Quote' : 'Invoice'} · ${niceDate(d.date)}</small></div>`;
  }).join('') || '<p class="note">Nothing found.</p>';
}
function settingsForm() {
  const s = S(), f = (l, k) => field(l, k, s[k]);
  return box('Business', `${f('Business name', 'name')}<div class="g2">${f('ABN', 'abn')}${f('Phone', 'phone')}</div>${f('Email', 'email')}${f('Website', 'web')}${f('Address', 'address')}${f('Default "Prepared by" name', 'preparedBy')}`)
    + box('Bank details', `${f('Account name', 'accountName')}<div class="g2">${f('BSB', 'bsb')}${f('Account number', 'accountNo')}</div><p class="note">Printed on every quote and invoice.</p>`)
    + box('Defaults for new documents', `${select('GST', 'gst', s.gst, GST)}<div class="g2">${f('Google rating', 'rating')}${f('Review count text', 'reviews')}</div>
       ${area('Quote terms', 'quoteTerms', s.quoteTerms, 8)}${area('Invoice terms', 'invoiceTerms', s.invoiceTerms, 4)}`);
}

/* ---------- preview with automatic page breaks ---------- */
const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
function paginate(d) {
  const s = S(), q = d.type === 'quote', root = $('#preview');
  root.style.zoom = 1;
  root.innerHTML = '';
  const logo = `<img class="logo" src="${ASSETS.logo}" alt="">`;
  let body;
  const newPage = first => {
    const head = first
      ? `<div class="head first">${logo}<div class="title"><h1>${docTitle(d)}</h1><b>${esc(d.no)}</b><div>${esc(s.address)}<br>${esc(s.phone)} · ${esc(s.email)}<br>ABN ${esc(s.abn)}</div></div></div>`
      : `<div class="head">${logo}<div class="ref">${docTitle(d)}<b>${esc(d.no)}</b></div></div>`;
    const page = el(`<section class="page"><div class="rule"></div>${head}<div class="body"></div><div class="foot-bar"><span><b>${esc(s.name)}</b> · ABN ${esc(s.abn)}</span><span>${esc(s.phone)} · ${esc(s.web)}</span><span class="num"></span></div></section>`);
    root.append(page);
    body = $('.body', page);
  };
  const full = () => body.scrollHeight > body.clientHeight + 1;
  /* Adds a section item by item; a section that does not fit continues on a new page with its wrapper rebuilt. */
  const section = (heading, wrapper, items) => {
    let sec, holder, count = 0;
    const open = withHeading => {
      sec = el(`<div class="sec">${withHeading ? heading : ''}${wrapper}</div>`);
      holder = $('[data-hold]', sec);
      body.append(sec);
      count = 0;
    };
    let placed = false;
    open(true);
    for (const html of items) {
      const node = (() => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; })();
      /* table rows must be parsed inside a template to survive */
      holder.append(node);
      count++;
      if (full()) {
        node.remove();
        if (--count === 0) sec.remove();
        if (body.children.length) newPage(false);
        if (count === 0) open(!placed); else open(false);
        holder.append(node);
        count = 1;
      }
      placed = true;
    }
  };
  const block = (heading, html) => section(heading, '<div data-hold></div>', [`<div>${html}</div>`]);
  const eye = (e, h) => `<div class="eye">${e}</div>${h ? `<h2>${h}</h2>` : ''}`;
  const clientCard = `<div class="card"><div class="eye">${q ? 'Prepared for' : 'Bill to'}</div><div class="n">${esc(d.client || 'Client name')}</div>
    ${[d.contact, d.address, d.phone, d.email, d.clientAbn && 'ABN ' + d.clientAbn].filter(Boolean).map(v => `<div>${esc(v)}</div>`).join('')}</div>`;

  if (q && d.cover) {
    const first = (d.contact || '').trim().split(/\s+/)[0];
    root.append(el(`<section class="page"><div class="rule"></div>
      <div class="cover-top">${logo}<div class="c"><b>${esc(s.phone)}</b>${[s.email, s.web, s.address, 'ABN ' + s.abn].map(esc).join('<br>')}</div></div>
      <div class="hero" style="background-image:url(${ASSETS.photo})"><div><div class="eye">Quotation</div><h1>A cleaner workplace, held to a higher standard.</h1><p>Prepared for <b>${esc(d.client || 'Client name')}</b></p></div></div>
      <div class="meta"><div><label>Quote no.</label><span>${esc(d.no)}</span></div><div><label>Date issued</label><span>${niceDate(d.date)}</span></div><div><label>Valid until</label><span>${niceDate(d.due)}</span></div><div><label>Prepared by</label><span>${esc(d.preparedBy || s.name.split(' ').slice(0, 2).join(' '))}</span></div></div>
      <div class="body"><div class="two">${clientCard}<div><p>Dear ${esc(first || 'Sir or Madam')},</p><p class="pre">${esc(d.letter)}</p><p>Warm regards,<br><b>${esc(s.name)}</b></p></div></div></div>
      <div class="proof"><div><b>20+</b><span>Years experience</span></div>${(s.rating + s.reviews).trim() ? `<div><b>${esc(s.rating)}</b><span>${esc(s.reviews)}</span></div>` : ''}<div><b>24/7</b><span>Open every day</span></div><div><b>Free</b><span>On-site quotes</span></div></div>
      <div class="rule"></div></section>`));
    newPage(false);
  } else {
    newPage(true);
    const facts = [['Date issued', niceDate(d.date)], [q ? 'Valid until' : 'Payment due', niceDate(d.due)], ['Prepared by', d.preparedBy],
      ['Reference', d.reference], ['Service period', d.period]].filter(f => f[1]);
    block('', `<div class="parties">${clientCard}<div class="facts">${facts.map(f => `<div><span>${f[0]}</span><b>${esc(f[1])}</b></div>`).join('')}
      ${!q && balance(d) > 0 ? `<div><span>Amount due</span><b style="font-size:13pt">${money(balance(d))}</b></div>` : ''}${d.status === 'paid' ? '<span class="stamp">PAID</span>' : ''}</div></div>`);
  }

  const scope = lines(d.scope);
  const site = [['Site', d.site], ['Frequency', d.frequency], ['Service window', d.window]].filter(f => f[1]);
  if (scope.length || site.length || d.service) {
    const rows = [];
    if (site.length) rows.push(`<div class="sitebar">${site.map(f => `<div><span>${f[0]}</span><b>${esc(f[1])}</b></div>`).join('')}</div>`);
    for (let i = 0; i < scope.length; i += 2) rows.push(`<div class="scope-row"><p>${esc(scope[i])}</p>${scope[i + 1] ? `<p>${esc(scope[i + 1])}</p>` : ''}</div>`);
    section(eye('Scope of works', esc(d.service)), '<div data-hold></div>', rows);
  }

  const cols = q ? ['', '23mm', '14mm', '27mm', '30mm'] : ['', '16mm', '30mm', '32mm'];
  const names = q ? ['Service', 'Billing', 'Qty', 'Rate', 'Amount'] : ['Description', 'Qty', 'Rate', 'Amount'];
  const table = `<table><colgroup>${cols.map(w => `<col${w ? ` style="width:${w}"` : ''}>`).join('')}</colgroup><thead><tr>${names.map((n, i) => `<th class="${i > (q ? 1 : 0) ? 'r' : ''}">${n}</th>`).join('')}</tr></thead><tbody data-hold></tbody></table>`;
  const items = filledItems(d);
  section(eye(q ? 'Your investment' : 'Charges', q ? 'Pricing' : ''), table, (items.length ? items : d.items.slice(0, 1)).map(i =>
    `<tr><td><b>${esc(i.title || 'Service')}</b>${i.detail ? `<small>${esc(i.detail)}</small>` : ''}</td>${q ? `<td>${esc(i.billing)}</td>` : ''}<td class="r">${esc(i.qty)}</td><td class="r">${money(parseFloat(i.rate) || 0)}</td><td class="r">${money(amount(i))}</td></tr>`));
  block('', `<div class="totals" style="margin-top:-2mm">${totalRows(d).map(([l, v, st]) => st ? `<div class="g ${st === 'alt' ? 'alt' : ''}"><span>${l}</span><b>${v}</b></div>` : `<div class="l"><span>${l}</span><span>${v}</span></div>`).join('')}</div>`);

  if (d.notes.trim()) block(eye('Notes'), `<p class="pre">${esc(d.notes)}</p>`);
  const pay = `<div class="pay"><div><label>Account name</label>${esc(s.accountName || '—')}</div><div><label>BSB</label>${esc(s.bsb || '—')}</div><div><label>Account no.</label>${esc(s.accountNo || '—')}</div><div><label>Reference</label>${esc(d.no)}</div></div>`;
  const terms = lines(d.terms).map((t, i) => `<div class="term"><i>${String(i + 1).padStart(2, '0')}</i>${esc(t)}</div>`);
  if (!q) block(eye('Payment details · bank transfer'), pay);
  if (q) block(eye('Getting started', 'Three simple steps'), `<div class="steps"><div><b>1. Accept</b>Sign the acceptance and return it by email.</div><div><b>2. Walkthrough</b>We confirm access, priorities and your site rules.</div><div><b>3. First clean</b>We start on the agreed date, then check in with you.</div></div>`);
  if (terms.length) section(eye('Terms'), '<div data-hold></div>', terms);
  if (q) {
    block(eye('Payment details · bank transfer'), pay);
    block(eye('Acceptance'), `<div class="accept"><p>I accept quote <b>${esc(d.no)}</b> and its terms on behalf of <b>${esc(d.client || '________________')}</b>, and I am authorised to do so.</p><div class="lines">${['Full name', 'Position', 'Signature', 'Date', 'Preferred start date', 'Purchase order (if any)'].map(l => `<div>${l}</div>`).join('')}</div></div>`);
  }
  const pages = $$('.page', root);
  pages.forEach((p, i) => { const n = $('.num', p); if (n) n.textContent = `Page ${i + 1} of ${pages.length}`; });
}

function warnings(d) {
  const w = [];
  if (!d.client.trim()) w.push('add the client name');
  if (!filledItems(d).some(i => parseFloat(i.rate))) w.push('enter at least one price');
  if (!S().accountName || !S().bsb || !S().accountNo) w.push('add bank details under Business settings');
  if (store.docs.some(o => o.id !== d.id && o.type === d.type && o.no.trim() === d.no.trim())) w.push(`give it a unique number (${d.no} is already used)`);
  return w;
}
function fit() {
  const p = $('#preview'), main = $('main');
  p.style.zoom = Math.min(1, (main.clientWidth - 44) / 794);
}
function renderPreview() {
  const d = cur(), w = warnings(d), a = $('#alerts');
  paginate(d);
  a.style.display = w.length ? 'block' : 'none';
  a.textContent = 'Before sending: ' + w.join('; ') + '.';
  fit();
}
function renderPanel() {
  $$('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#panel').innerHTML = tab === 'edit' ? editForm(cur()) : tab === 'saved' ? savedList() : settingsForm();
}
function renderAll() { renderPanel(); renderPreview(); }
let timer;
const later = () => { clearTimeout(timer); timer = setTimeout(renderPreview, 180); };

/* ---------- events ---------- */
document.addEventListener('input', e => {
  const t = e.target, d = cur();
  if (t.id === 'search') { $('#list').innerHTML = listRows(t.value); return; }
  if (t.id === 'svc') {
    const s = SERVICES[t.value];
    if (s && (!d.scope.trim() || confirm('Replace the current inclusions?'))) { d.service = s.title; d.scope = s.included.join('\n'); persist(); renderAll(); }
    return;
  }
  const value = t.type === 'checkbox' ? t.checked : t.value;
  if (t.dataset.item) {
    const row = t.closest('.item');
    d.items[row.dataset.i][t.dataset.item] = value;
    $('[data-amt]', row).textContent = money(amount(d.items[row.dataset.i]));
  } else if (t.dataset.k) {
    const target = tab === 'settings' ? S() : d;
    target[t.dataset.k] = value;
    if (target === d && t.dataset.k === 'date' && value) {
      d.due = addDays(value, d.type === 'quote' ? 30 : 7);
      $('[data-k=due]').value = d.due;
    }
  } else return;
  persist();
  later();
});

const actions = {
  'new-quote': () => create(newDoc('quote')),
  'new-invoice': () => create(newDoc('invoice')),
  'add-item': () => { const d = cur(); d.items.push(newItem()); persist(); renderAll(); },
  'del-item': b => { const d = cur(); d.items.splice(b.closest('.item').dataset.i, 1); if (!d.items.length) d.items.push(newItem()); persist(); renderAll(); },
  duplicate: () => { const d = structuredClone(cur()); Object.assign(d, { id: uid(), no: nextNumber(d.type), status: 'draft', paid: '', date: isoDay(new Date()) }); d.due = addDays(d.date, d.type === 'quote' ? 30 : 7); create(d); },
  'to-invoice': () => {
    const q = cur(), inv = newDoc('invoice');
    for (const k of ['client', 'contact', 'clientAbn', 'address', 'phone', 'email', 'service', 'site', 'frequency', 'window', 'gst', 'preparedBy']) inv[k] = q[k];
    inv.items = structuredClone(q.items);
    inv.reference = q.no;
    q.status = 'accepted';
    create(inv);
    alert('Invoice created with every line from the quote. Remove any line you are not billing yet.');
  },
  delete: () => {
    const d = cur();
    if (!confirm(`Delete ${d.no} for good? This cannot be undone.`)) return;
    store.docs = store.docs.filter(o => o !== d);
    if (store.docs.length) { store.current = store.docs[0].id; persist(); renderAll(); } else create(newDoc('quote'));
  },
  export: () => download(new Blob([JSON.stringify({ settings: store.settings, docs: store.docs, current: store.current }, null, 1)], { type: 'application/json' }), `TripleSR backup ${isoDay(new Date())}.json`),
  import: () => $('#import').click(),
  pdf: () => {
    clearTimeout(timer); renderPreview();
    const w = warnings(cur());
    if (w.length && !confirm('Still to do: ' + w.join('; ') + '.\n\nPrint anyway?')) return;
    const title = document.title;
    document.title = fileName(cur()); // becomes the suggested PDF file name
    window.print();
    document.title = title;
  },
  word: async () => {
    const w = warnings(cur());
    if (w.length && !confirm('Still to do: ' + w.join('; ') + '.\n\nDownload anyway?')) return;
    try { download(await buildDocx(cur()), fileName(cur()) + '.docx'); }
    catch (e) { alert('The Word file could not be created: ' + e.message); }
  },
};
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
document.addEventListener('click', e => {
  const act = e.target.closest('[data-act]'), t = e.target.closest('[data-tab]'), open = e.target.closest('[data-open]');
  if (act) actions[act.dataset.act](act);
  else if (t) { tab = t.dataset.tab; renderPanel(); }
  else if (open) { store.current = open.dataset.open; tab = 'edit'; persist(); renderAll(); }
});
$('#import').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.docs) || !data.settings || !data.docs.every(d => /^[a-z0-9]+$/.test(d.id) && typeof d.no === 'string' && Array.isArray(d.items))) throw new Error('not a backup');
    const online = !!window.TSR_SYNC;
    if (!confirm(online ? `Add ${data.docs.length} documents from the backup? Matching documents are overwritten.` : `Replace everything here with ${data.docs.length} documents from the backup?`)) return;
    const kept = online ? store.docs.filter(o => !data.docs.some(d => d.id === o.id)) : [];
    store = { settings: { ...DEFAULT_SETTINGS, ...data.settings }, docs: [...data.docs, ...kept], current: data.current, sync: store.sync, syncSettings: store.syncSettings };
    if (!store.docs.length) store.docs.push(newDoc('quote'));
    if (!cur()) store.current = store.docs[0].id;
    persist(); renderAll();
  } catch (err) { alert('That file is not a Triple SR backup.'); }
});
window.addEventListener('resize', fit);

if (!cur()) {
  if (store.docs.length) store.current = store.docs[0].id;
  else { const d = newDoc('quote'); store.docs.push(d); store.current = d.id; }
}
document.fonts.ready.then(renderAll);
$('#brand').src = ASSETS.logo;
const img = new Image(); img.onload = renderPreview; img.src = ASSETS.logo; // re-measure once the logo has its size
