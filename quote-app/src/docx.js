'use strict';
/* Builds a real .docx (a zip of Word XML) in the browser, with no libraries. */
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) { // stored (uncompressed) entries
  const enc = new TextEncoder(), parts = [], central = [];
  const u = (...pairs) => { const out = []; for (const [v, n] of pairs) for (let i = 0; i < n; i++) out.push((v >>> (8 * i)) & 255); return new Uint8Array(out); };
  let offset = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name), d = typeof data === 'string' ? enc.encode(data) : data, c = crc32(d);
    const common = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [c, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
    parts.push(u([0x04034b50, 4], ...common), n, d);
    central.push(u([0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), n);
    offset += 30 + n.length + d.length;
  }
  const size = central.reduce((a, p) => a + p.length, 0);
  return new Blob([...parts, ...central, u([0x06054b50, 4], [0, 4], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2])],
    { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* Loads an image, optionally whitening the logo's off-white background, and returns JPEG bytes. */
async function jpeg(src, brighten, aspect) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = aspect ? Math.round(c.width * aspect) : img.naturalHeight;
  const x = c.getContext('2d');
  if (brighten) x.filter = 'brightness(1.05)';
  x.drawImage(img, 0, Math.round((c.height - img.naturalHeight) * 0.62));
  const bytes = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]), ch => ch.charCodeAt(0));
  return { bytes, ratio: c.height / c.width };
}

const NAVY = '0B2A5B', TEAL = '0A7C8C', GREEN = '3B9C42', MUTED = '55647C', LINE = 'DBE4EE', SOFT = 'F4F8FB';
const WIDTH = 10092; // text width in twips: A4 with 16 mm side margins
const xml = v => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* run: text with formatting; "\n" becomes a line break */
function R(text, o = {}) {
  const pr = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>' + (o.b ? '<w:b/>' : '') + (o.caps ? '<w:caps/>' : '') + `<w:color w:val="${o.color || '0F1D33'}"/>` +
    (o.track ? `<w:spacing w:val="${o.track}"/>` : '') + `<w:sz w:val="${Math.round((o.size || 9.5) * 2)}"/>`;
  return String(text).split('\n').map((t, i) => `<w:r><w:rPr>${pr}</w:rPr>${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`).join('');
}
function P(runs, o = {}) {
  const border = o.rule ? `<w:pBdr><w:bottom w:val="single" w:sz="${o.rule}" w:space="4" w:color="${o.ruleColor || LINE}"/></w:pBdr>` : '';
  return `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}${o.newPage ? '<w:pageBreakBefore/>' : ''}${border}<w:spacing w:before="${o.before || 0}" w:after="${o.after ?? 60}"/>` +
    `${o.hang ? `<w:ind w:left="${o.hang}" w:hanging="${o.hang}"/>` : ''}${o.align ? `<w:jc w:val="${o.align}"/>` : ''}</w:pPr>${runs}</w:p>`;
}
function cell(content, w, o = {}) {
  const side = (n, s) => s ? `<w:${n} w:val="single" w:sz="${s[0]}" w:color="${s[1]}"/>` : `<w:${n} w:val="nil"/>`;
  const borders = `<w:tcBorders>${side('top', o.top)}${side('left', o.left)}${side('bottom', o.bottom)}${side('right', o.right)}</w:tcBorders>`;
  return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${borders}${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''}<w:vAlign w:val="${o.v || 'top'}"/></w:tcPr>${content || P('')}</w:tc>`;
}
const row = (cells, o = {}) => `<w:tr><w:trPr><w:cantSplit/>${o.header ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;
function table(widths, rows, o = {}) {
  const total = widths.reduce((a, b) => a + b, 0), m = o.pad ?? 140;
  return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/>${o.right ? '<w:jc w:val="right"/>' : ''}<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(n => `<w:${n} w:val="nil"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="${m}" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="${m}" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
}
let drawingId = 0;
function picture(rid, widthTwips, ratio) {
  const cx = widthTwips * 635, cy = Math.round(cx * ratio), id = ++drawingId;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.jpg"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

async function buildDocx(d) {
  const s = S(), q = d.type === 'quote';
  drawingId = 0;
  const logo = await jpeg(ASSETS.logo), photo = await jpeg(ASSETS.photo, false, 0.36);
  const eyebrow = (t, o = {}) => P(R(t, { b: true, caps: true, color: TEAL, size: 7.5, track: 40 }), { keep: true, before: 220, after: 20, ...o });
  const heading = t => P(R(t, { b: true, color: NAVY, size: 15 }), { keep: true, after: 100 });
  const gap = () => P('', { after: 0 });
  const para = (t, o = {}) => P(R(t, o), o);
  const out = [];

  const clientCell = (w) => cell(
    P(R(q ? 'Prepared for' : 'Bill to', { b: true, caps: true, color: TEAL, size: 7.5, track: 40 })) +
    P(R(d.client || 'Client name', { b: true, color: NAVY, size: 12 }), { after: 20 }) +
    [d.contact, d.address, d.phone, d.email, d.clientAbn && 'ABN ' + d.clientAbn].filter(Boolean).map(v => para(v, { after: 0 })).join(''),
    w, { fill: SOFT, left: [24, GREEN] });
  const facts = (pairs, w) => table([Math.round(w * 0.45), w - Math.round(w * 0.45)], pairs.map(([l, v]) => row([
    cell(P(R(l, { color: MUTED }), { after: 20 }), Math.round(w * 0.45), { bottom: [4, LINE] }),
    cell(P(R(v, { b: true, color: NAVY }), { after: 20, align: 'right' }), w - Math.round(w * 0.45), { bottom: [4, LINE] })])), { pad: 60 });

  const masthead = right => table([5400, WIDTH - 5400], [row([
    cell(P(picture('rLogo', 4300, logo.ratio), { after: 0 }), 5400, { v: 'center', bottom: [18, NAVY] }),
    cell(right, WIDTH - 5400, { v: 'center', bottom: [18, NAVY] })])], { pad: 0 });
  const contactLines = [s.address, s.phone + ' · ' + s.email, s.web, 'ABN ' + s.abn].map(v => P(R(v, { color: MUTED, size: 8.5 }), { align: 'right', after: 0 })).join('');

  if (q && d.cover) {
    const first = (d.contact || '').trim().split(/\s+/)[0];
    out.push(masthead(P(R(s.phone, { b: true, color: NAVY, size: 15 }), { align: 'right', after: 0 }) +
      [s.email, s.web, s.address, 'ABN ' + s.abn].map(v => P(R(v, { color: MUTED, size: 8.5 }), { align: 'right', after: 0 })).join('')), gap());
    out.push(table([WIDTH], [row([cell(
      P(R('Quotation', { b: true, caps: true, color: '8FE0A0', size: 8, track: 50 }), { before: 160, after: 40 }) +
      P(R('A cleaner workplace, held to a higher standard.', { b: true, color: 'FFFFFF', size: 22 }), { after: 60 }) +
      P(R('Prepared for ', { color: 'DCE8F5', size: 11 }) + R(d.client || 'Client name', { b: true, color: 'FFFFFF', size: 11 }), { after: 160 }),
      WIDTH, { fill: NAVY })])], { pad: 260 }));
    out.push(P(picture('rPhoto', WIDTH, photo.ratio), { after: 0 }));
    const meta = [['Quote no.', d.no], ['Date issued', niceDate(d.date)], ['Valid until', niceDate(d.due)], ['Prepared by', d.preparedBy || 'Triple SR']];
    out.push(table(Array(4).fill(WIDTH / 4), [row(meta.map(([l, v]) => cell(
      P(R(l, { caps: true, color: '9FD3DD', size: 7, track: 30 }), { after: 0 }) + P(R(v, { b: true, color: 'FFFFFF', size: 10 })), WIDTH / 4, { fill: NAVY })))]));
    out.push(gap());
    out.push(table([3500, 300, WIDTH - 3800], [row([clientCell(3500), cell('', 300), cell(
      para('Dear ' + (first || 'Sir or Madam') + ',', { after: 120 }) + d.letter.split(/\n+/).filter(Boolean).map(t => para(t, { after: 120 })).join('') +
      para('Warm regards,', { after: 0 }) + para(s.name, { b: true, color: NAVY }), WIDTH - 3800)])]));
    out.push(P(R(['20+ years experience', `${s.rating} ${s.reviews}`.trim(), 'Open every day, 24 hours', 'Free on-site quotes'].filter(Boolean).join('   ·   '), { color: TEAL, b: true, size: 8.5 }), { align: 'center', before: 240 }));
  } else {
    out.push(masthead(P(R(docTitle(d), { b: true, caps: true, color: NAVY, size: 22, track: 20 }), { align: 'right', after: 0 }) +
      P(R(d.no, { b: true, color: NAVY, size: 11 }), { align: 'right', after: 40 }) + contactLines), gap());
    const pairs = [['Date issued', niceDate(d.date)], [q ? 'Valid until' : 'Payment due', niceDate(d.due)], ['Prepared by', d.preparedBy], ['Reference', d.reference], ['Service period', d.period]].filter(f => f[1]);
    if (!q && balance(d) > 0) pairs.push(['Amount due', money(balance(d))]);
    if (d.status === 'paid') pairs.push(['Status', 'PAID']);
    out.push(table([4900, 300, WIDTH - 5200], [row([clientCell(4900), cell('', 300), cell(facts(pairs, WIDTH - 5200 - 280) + gap(), WIDTH - 5200)])], { pad: 120 }));
  }

  const scope = lines(d.scope);
  const site = [['Site', d.site], ['Frequency', d.frequency], ['Service window', d.window]].filter(f => f[1]);
  if (scope.length || site.length || d.service) {
    out.push(eyebrow('Scope of works', { newPage: q && d.cover }), heading(d.service || 'What is included'));
    if (site.length) out.push(facts(site, WIDTH), gap());
    const half = WIDTH / 2, tick = t => t ? P(R('✓  ', { b: true, color: GREEN }) + R(t, { size: 9 }), { hang: 280, after: 30 }) : '';
    const rows = [];
    for (let i = 0; i < scope.length; i += 2) rows.push(row([cell(tick(scope[i]), half, { bottom: [4, LINE] }), cell(tick(scope[i + 1]), half, { bottom: [4, LINE] })]));
    if (rows.length) out.push(table([half, half], rows, { pad: 80 }));
  }

  const widths = q ? [4372, 1300, 800, 1620, 2000] : [5472, 900, 1720, 2000];
  const names = q ? ['Service', 'Billing', 'Qty', 'Rate', 'Amount'] : ['Description', 'Qty', 'Rate', 'Amount'];
  const rightFrom = q ? 2 : 1;
  const items = filledItems(d).length ? filledItems(d) : d.items.slice(0, 1);
  out.push(eyebrow(q ? 'Your investment' : 'Charges'));
  if (q) out.push(heading('Pricing'));
  out.push(table(widths, [
    row(names.map((n, i) => cell(P(R(n, { b: true, caps: true, color: 'FFFFFF', size: 7, track: 24 }), { align: i >= rightFrom ? 'right' : 'left' }), widths[i], { fill: NAVY })), { header: true }),
    ...items.map((it, r) => {
      const values = [...(q ? [it.billing] : []), String(it.qty), money(parseFloat(it.rate) || 0), money(amount(it))];
      const style = { bottom: [4, LINE], fill: r % 2 ? SOFT : undefined };
      return row([
        cell(P(R(it.title || 'Service', { b: true, color: NAVY }), { after: 0 }) + (it.detail ? P(R(it.detail, { color: MUTED, size: 8 })) : ''), widths[0], style),
        ...values.map((v, i) => cell(P(R(v), { align: i + 1 >= rightFrom ? 'right' : 'left' }), widths[i + 1], style))]);
    })]));
  out.push(gap());
  const rows = totalRows(d);
  out.push(table([2800, 2400], rows.map(([l, v, st]) => {
    const o = st ? { fill: st === 'alt' ? TEAL : NAVY, v: 'center' } : { v: 'center' };
    return row([
      cell(P(R(l, st ? { b: true, caps: true, color: 'FFFFFF', size: 7.5, track: 30 } : { color: MUTED }), { keep: true, after: 20 }), 2800, o),
      cell(P(R(v, st ? { b: true, color: 'FFFFFF', size: 14 } : { color: MUTED }), { keep: true, after: 20, align: 'right' }), 2400, o)]);
  }), { right: true }));

  if (d.notes.trim()) out.push(eyebrow('Notes'), ...lines(d.notes).map(t => para(t)));
  const payment = () => {
    const w = [3500, 1700, 2700, WIDTH - 7900];
    const data = [['Account name', s.accountName], ['BSB', s.bsb], ['Account no.', s.accountNo], ['Reference', d.no]];
    return eyebrow('Payment details · bank transfer', { after: 80 }) + table(w, [row(data.map(([l, v], i) => cell(
      P(R(l, { caps: true, color: MUTED, size: 7, track: 24 }), { after: 0 }) + P(R(v || '—', { size: 10 })), w[i], { fill: SOFT })))]);
  };
  const terms = lines(d.terms);
  const termBlock = () => terms.length ? [eyebrow('Terms', { after: 80 }), ...terms.map((t, i) => P(R(String(i + 1).padStart(2, '0') + '   ', { b: true, color: TEAL, size: 8.5 }) + R(t, { size: 8.5 }), { hang: 400, after: 30 }))] : [];
  if (!q) out.push(payment(), ...termBlock());
  else {
    const third = WIDTH / 3;
    out.push(eyebrow('Getting started'), heading('Three simple steps'), table([third, third, third], [row([
      ['1. Accept', 'Sign the acceptance and return it by email.'], ['2. Walkthrough', 'We confirm access, priorities and your site rules.'], ['3. First clean', 'We start on the agreed date, then check in with you.']
    ].map(([t, b]) => cell(P(R(t, { b: true, color: NAVY, size: 10 }), { after: 20 }) + P(R(b, { size: 8.5 })), third, { fill: SOFT, top: [24, TEAL] })))]));
    out.push(...termBlock(), payment());
    out.push(eyebrow('Acceptance'), P(R('I accept quote ') + R(d.no, { b: true }) + R(' and its terms on behalf of ') + R(d.client || '________________', { b: true }) + R(', and I am authorised to do so.'), { keep: true }));
    const line = t => cell(P('', { before: 280, after: 0 }) + P(R(t, { caps: true, color: MUTED, size: 7, track: 30 }), { keep: true, after: 20 }), 4796, { bottom: [8, '0F1D33'] });
    out.push(table([4796, 500, 4796], [['Full name', 'Position'], ['Signature', 'Date'], ['Preferred start date', 'Purchase order (if any)']]
      .map(([a, b]) => row([line(a), cell('', 500), line(b)])), { pad: 20 }));
  }

  const sect = `<w:sectPr><w:footerReference w:type="default" r:id="rFooter"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="680" w:right="907" w:bottom="850" w:left="907" w:header="340" w:footer="400" w:gutter="0"/></w:sectPr>`;
  const field = name => `<w:fldSimple w:instr=" ${name} "><w:r><w:rPr><w:color w:val="${MUTED}"/><w:sz w:val="15"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>`;
  const small = { color: MUTED, size: 7.5 };
  const footer = `${HEAD}<w:ftr ${NS}>${P(R(s.name, { ...small, b: true, color: NAVY }) + R(`  ·  ABN ${s.abn}  ·  ${s.phone}  ·  ${s.web}  ·  Page `, small) + field('PAGE') + R(' of ', small) + field('NUMPAGES'), { align: 'center', after: 0 })}</w:ftr>`;
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const rels = body => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`;
  const ct = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${ct}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${ct}.styles+xml"/><Override PartName="/word/settings.xml" ContentType="${ct}.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="${ct}.footer+xml"/></Types>`],
    ['_rels/.rels', rels(rel('rDoc', 'officeDocument', 'word/document.xml'))],
    ['word/document.xml', `${HEAD}<w:document ${NS}><w:body>${out.join('')}${sect}</w:body></w:document>`],
    ['word/styles.xml', `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="19"/><w:lang w:val="en-AU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`],
    ['word/footer1.xml', footer],
    ['word/settings.xml', `${HEAD}<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`],
    ['word/_rels/document.xml.rels', rels(rel('rStyles', 'styles', 'styles.xml') + rel('rSettings', 'settings', 'settings.xml') + rel('rFooter', 'footer', 'footer1.xml') + rel('rLogo', 'image', 'media/logo.jpg') + rel('rPhoto', 'image', 'media/photo.jpg'))],
    ['word/media/logo.jpg', logo.bytes],
    ['word/media/photo.jpg', photo.bytes],
  ]);
}
