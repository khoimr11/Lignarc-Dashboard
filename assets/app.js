/* Lignarc Commerce Dashboard
 * Static app: decrypts data/lignarc.enc.json in the browser after login, then renders.
 * Revenue = Wayfair base cost × units (before promotion) — same basis as the KPI "Rev" line; Net Revenue = wholesale price paid.
 * COGS = landed cost per PO shipment, consumed FIFO. Profit = Net Revenue − platform fee − DDA − COGS − returns − CastleGate fees − ads.
 */
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const DATA_URL = 'data/lignarc.enc.json';
const store = { get: k => { try { return localStorage.getItem(k) || sessionStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v, persist) => { try { (persist ? localStorage : sessionStorage).setItem(k, v); } catch (e) {} },
  del: k => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) {} } };
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64e = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const enc = new TextEncoder(), dec = new TextDecoder();

// ---------------- crypto ----------------
async function hint(user) { return hex(await crypto.subtle.digest('SHA-256', enc.encode('lignarc|' + user.trim().toLowerCase()))).slice(0, 16); }
async function kek(user, pass, salt, iter) {
  const base = await crypto.subtle.importKey('raw', enc.encode(user.trim().toLowerCase() + '\n' + pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(salt), iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
async function openWith(file, raw) {
  const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(file.iv) }, k, b64d(file.ct))));
}
async function fetchFile() { const r = await fetch(DATA_URL + '?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('Could not load data (' + r.status + ')'); return r.json(); }
async function login(user, pass) {
  const file = await fetchFile(), h = await hint(user);
  const u = (file.users || []).find(x => x.h === h); if (!u) throw new Error('bad');
  const k = await kek(user, pass, u.salt, file.iter || 250000);
  let raw; try { raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(u.iv) }, k, b64d(u.wk))); } catch (e) { throw new Error('bad'); }
  return { raw, data: await openWith(file, raw), updated: file.updated };
}

// ---------------- formatting ----------------
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const usd = (v, d = 0) => (v < 0 ? '−$' : '$') + new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(v || 0));
const usdK = v => Math.abs(v) >= 1e6 ? (v < 0 ? '−' : '') + '$' + nf1.format(Math.abs(v) / 1e6) + 'M' : Math.abs(v) >= 1e4 ? (v < 0 ? '−' : '') + '$' + nf1.format(Math.abs(v) / 1e3) + 'k' : usd(v);
const pct = (v, d = 0) => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(d) + '%';
const n0 = v => nf0.format(v || 0);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dShort = s => { const [, m, d] = s.split('-'); return MON[+m - 1] + ' ' + +d; };
const dLong = s => { if (!s) return '—'; const [y, m, d] = s.slice(0, 10).split('-'); return `${MON[+m - 1]} ${+d}, ${y}`; };
const mLabel = ym => { const [y, m] = ym.split('-'); return MON[+m - 1] + " '" + y.slice(2); };
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diffDays = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);
const daysIn = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const sum = (a, f = x => x) => a.reduce((s, x) => s + (+f(x) || 0), 0);
const groupBy = (a, f) => { const m = new Map(); for (const x of a) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const SER = () => [cssv('--s1'), cssv('--s2'), cssv('--s3'), cssv('--s4'), cssv('--s5')];
const sizeLbl = s => s && s !== 'null' ? s + '"' : 'Rolling Cart';
const ET_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23', weekday: 'short' });
const VN_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// Global channels: every order, fee and ad day is counted in US Pacific time (Los Angeles), the marketplaces' own reporting day
const vnParts = iso => Object.fromEntries(VN_FMT.formatToParts(new Date(iso)).map(x => [x.type, x.value]));
const vnDay = iso => { const p = vnParts(iso); return `${p.year}-${p.month}-${p.day}`; };
const vnTime = iso => { const p = vnParts(iso); return `${p.hour}:${p.minute}`; };
const etHourDow = iso => { const p = Object.fromEntries(ET_FMT.formatToParts(new Date(iso)).map(x => [x.type, x.value])); return { h: (+p.hour) % 24, dow: DOW.indexOf(p.weekday) }; };
const tipRows = (title, rows) => `<b>${esc(title)}</b>` + rows.map(([k, v, c]) => `<div><span>${c ? `<i style="background:${c}"></i>` : ''}${esc(k)}</span><span>${esc(v)}</span></div>`).join('');

// US states: name, Census region, coast
const STATES = { AL: ['Alabama', 'South', 'Inland (Gulf)'], AK: ['Alaska', 'West', 'West Coast'], AZ: ['Arizona', 'West', 'Inland'], AR: ['Arkansas', 'South', 'Inland'], CA: ['California', 'West', 'West Coast'], CO: ['Colorado', 'West', 'Inland'], CT: ['Connecticut', 'Northeast', 'East Coast'], DE: ['Delaware', 'South', 'East Coast'], DC: ['District of Columbia', 'South', 'East Coast'], FL: ['Florida', 'South', 'East Coast'], GA: ['Georgia', 'South', 'East Coast'], HI: ['Hawaii', 'West', 'West Coast'], ID: ['Idaho', 'West', 'Inland'], IL: ['Illinois', 'Midwest', 'Inland'], IN: ['Indiana', 'Midwest', 'Inland'], IA: ['Iowa', 'Midwest', 'Inland'], KS: ['Kansas', 'Midwest', 'Inland'], KY: ['Kentucky', 'South', 'Inland'], LA: ['Louisiana', 'South', 'Inland (Gulf)'], ME: ['Maine', 'Northeast', 'East Coast'], MD: ['Maryland', 'South', 'East Coast'], MA: ['Massachusetts', 'Northeast', 'East Coast'], MI: ['Michigan', 'Midwest', 'Inland'], MN: ['Minnesota', 'Midwest', 'Inland'], MS: ['Mississippi', 'South', 'Inland (Gulf)'], MO: ['Missouri', 'Midwest', 'Inland'], MT: ['Montana', 'West', 'Inland'], NE: ['Nebraska', 'Midwest', 'Inland'], NV: ['Nevada', 'West', 'Inland'], NH: ['New Hampshire', 'Northeast', 'East Coast'], NJ: ['New Jersey', 'Northeast', 'East Coast'], NM: ['New Mexico', 'West', 'Inland'], NY: ['New York', 'Northeast', 'East Coast'], NC: ['North Carolina', 'South', 'East Coast'], ND: ['North Dakota', 'Midwest', 'Inland'], OH: ['Ohio', 'Midwest', 'Inland'], OK: ['Oklahoma', 'South', 'Inland'], OR: ['Oregon', 'West', 'West Coast'], PA: ['Pennsylvania', 'Northeast', 'Inland'], RI: ['Rhode Island', 'Northeast', 'East Coast'], SC: ['South Carolina', 'South', 'East Coast'], SD: ['South Dakota', 'Midwest', 'Inland'], TN: ['Tennessee', 'South', 'Inland'], TX: ['Texas', 'South', 'Inland (Gulf)'], UT: ['Utah', 'West', 'Inland'], VT: ['Vermont', 'Northeast', 'Inland'], VA: ['Virginia', 'South', 'East Coast'], WA: ['Washington', 'West', 'West Coast'], WV: ['West Virginia', 'South', 'Inland'], WI: ['Wisconsin', 'Midwest', 'Inland'], WY: ['Wyoming', 'West', 'Inland'] };
const CA_PROV = { AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan' };

// ---------------- state ----------------
let D = null, M = null, US = null;
const FILTER_KEYS = [['col', 'Collection'], ['cat', 'Category'], ['type', 'Product type'], ['size', 'Size'], ['color', 'Color'], ['sku', 'SKU'], ['po', 'PO / Shipment']];
const S = { tab: 'overview', bp: 'month', preset: '30d', from: null, to: null, compare: true, platform: 'all', incTT: false, f: Object.fromEntries(FILTER_KEYS.map(([k]) => [k, new Set()])), sort: {}, kpiAll: false, hideZero: true, open: {} };

// ---------------- model ----------------
const OK_STATUS = s => !/cancel|reject|void/i.test(s || '');
let M_cash = { deferred: 0, released: 0 };
function build() {
  const P = D.products || {};
  for (const p of Object.values(P)) if (p.color === 'Walnut') p.color = 'Dark Oak';   // one dark finish: Walnut = Dark Oak
  const A = Object.assign({ dda: 0.04, wmr: 0.75, ttReimburseDDA: true, amazonFee: 0.15 }, D.assump || {});
  const CG = D.cgFees || {}, cgFee = part => (CG.actual && CG.actual[part] != null) ? CG.actual[part] : ((CG.est && CG.est[part]) || 0);
  const W = D.wf || {}, inbById = new Map((W.inb || []).map(x => [x.id, x]));
  const recvOf = po => (W.inbRecv && W.inbRecv[po.whs]) || po.recv || (inbById.get(po.whs) && (inbById.get(po.whs).recvStart || inbById.get(po.whs).gatedOut)) || null;
  const pos = (D.pos || []).map(p => ({ ...p, recv: recvOf(p) ? String(recvOf(p)).slice(0, 10) : null, inb: inbById.get(p.whs) || null }))
    .sort((a, b) => (a.recv || '9999').localeCompare(b.recv || '9999'));
  // FIFO cost layers per SKU, in receiving order; landed cost per unit = PO cost sheet + CastleGate container unload
  const layers = {};
  for (const po of pos) for (const [part, qty, fob, cogs] of po.items || []) { const un = (po.unload && po.unload[part]) || 0; (layers[part] = layers[part] || []).push({ po: po.id, qty, left: qty, fob, cogs: cogs + un, sheet: cogs, unload: un, recv: po.recv }); }
  const lastCost = part => { const L = (layers[part] || []).filter(x => x.recv).length ? layers[part].filter(x => x.recv) : layers[part]; if (L && L.length) return L[L.length - 1]; const fam = P[part] && P[part].fam; for (const k in layers) if (P[k] && P[k].fam === fam) return layers[k][layers[k].length - 1]; return { cogs: 0, fob: 0 }; };
  const prod = part => P[part] || { col: 'Other', cat: 'Other', type: 'Other', size: null, color: null, name: part, base: 0 };
  // Tried & True: the API sales channel reads "Review for Free Samples" (Partner Home export shows "Tried&True"); W.ttPOs is a manual fallback
  const SOV = W.statusOv || {}, TT = new Set(W.ttPOs || []), TT_RE = /tried\s*&?\s*true|free\s*sample/i;
  const lines = [];
  for (const r of W.orders || []) {
    const status = SOV[r[0]] || r[3]; const p = prod(r[7]); const qty = +r[11] || 0, price = +r[12] || 0, base = p.base || price;
    const ts = r[17] || null, hd = ts ? etHourDow(ts) : null;
    lines.push({ ch: 'wf', po: r[0], date: ts ? vnDay(ts) : r[2], ts, hour: hd ? hd.h : null, dow: hd ? hd.dow : null, status, ok: OK_STATUS(status), retailer: r[4] || 'Wayfair', state: r[5], country: r[6] || 'US', part: r[7], qty, price, base, b2b: /yes/i.test(r[13] || ''), tt: TT_RE.test(r[14] || '') || TT.has(r[0]) });
  }
  // Amazon (Seller Central, FBM shipped by CastleGate Multichannel): exact money from the SP-API Finances transactions
  const FIN = finDedup((D.amz && D.amz.fin) || []), finBy = {}, amzSvc = [];
  const leafSum = (lf, re) => Object.entries(lf || {}).reduce((a, [k, v]) => re.test(k) ? a + v : a, 0);
  for (const t of FIN) {
    const lf = t[9] || {}, date = vnDay(t[1]);
    if (t[2] === 'Shipment' && t[4]) {
      const o = finBy[t[4]] = finBy[t[4]] || { principal: 0, ship: 0, promo: 0, feeBase: 0, feeTax: 0, feeDisc: 0, other: 0, status: t[3], date };
      o.principal += leafSum(lf, /^ProductCharges\/.*Principal/); o.ship += leafSum(lf, /^ProductCharges\/.*Shipping/);
      o.promo -= leafSum(lf, /^PromoRebates\//);
      o.feeBase -= leafSum(lf, /^AmazonFees\/[^/]+\/Base$/); o.feeTax -= leafSum(lf, /^AmazonFees\/[^/]+\/Tax$/); o.feeDisc += leafSum(lf, /^AmazonFees\/[^/]+\/Promo$/);
      o.status = t[3];
    } else if (t[2] === 'Refund' && t[4]) {
      amzSvc.push({ date, kind: 'refund', order: t[4], sku: t[5], qty: t[6] || 0, amount: -t[7], lf });
    } else if (t[2] === 'ProductAdsPayment') {
      amzSvc.push({ date, kind: 'ads', amount: -t[7], base: -(lf.Base || 0), tax: -(lf.Tax || 0) });
    } else if (t[2] === 'ServiceFee') {
      const d = (t[8] || '').toLowerCase();
      amzSvc.push({ date, kind: /subscription/.test(d) ? 'subscription' : /coupon|promotion|deal|lightning/.test(d) ? 'promoFee' : 'serviceFee', desc: t[8], amount: -t[7] });
    } else if (!/^(DebtRecovery|Transfer|Disbursement|PaymentEvent)$/i.test(t[2])) {
      // anything else Amazon posts (shipping labels, A-to-z / chargebacks, adjustments, retrocharges…) is kept as an "other" charge or credit
      amzSvc.push({ date, kind: 'serviceFee', desc: `${t[2]}${t[8] ? ' · ' + t[8] : ''}${t[4] ? ' · ' + t[4] : ''}`, amount: -t[7] });
    }
  }
  const finOrders = Object.values(finBy).filter(o => o.principal > 0);
  M_cash = { deferred: sum(FIN.filter(t => t[3] === 'DEFERRED'), t => t[7]), released: sum(FIN.filter(t => t[3] === 'RELEASED' && !/^DebtRecovery$/.test(t[2])), t => t[7]) };
  // effective Amazon fee on net sales observed so far (used only for orders Amazon has not charged yet)
  A.amzFeeRate = finOrders.length ? sum(finOrders, o => o.feeBase + o.feeTax - o.feeDisc) / sum(finOrders, o => o.principal + o.ship - o.promo) : A.amazonFee;
  for (const r of (D.amz && D.amz.orders) || []) {
    const qty = +r[5] || 0, price = +r[6] || 0, fo = finBy[r[0]], ts = r[11] || null, hd = ts ? etHourDow(ts) : null;
    lines.push({ ch: 'amz', po: r[0], date: ts ? vnDay(ts) : r[1], ts, hour: hd ? hd.h : null, dow: hd ? hd.dow : null, status: r[2], ok: OK_STATUS(r[2]), retailer: 'Amazon', state: String(r[12] || '').toUpperCase(), country: r[13] || 'US', part: r[3], qty, price, base: price, b2b: r[14] === 'yes', tt: false,
      ship: fo ? fo.ship : (+r[10] || 0), promoAmt: fo ? fo.promo : (+r[9] || 0), promoIds: String(r[15] || ''), fin: fo || null });
  }
  lines.sort((a, b) => (a.ts || a.date + 'T12').localeCompare(b.ts || b.date + 'T12'));
  // split each order line into FIFO pieces (Tried & True units ship from the same stock, so they consume layers too)
  const pieces = [];
  const mk = (l, q, ly) => {
    const p = prod(l.part), wf = l.ch === 'wf';
    // Tried & True: Wayfair pays no wholesale — only the DDA amount comes back; units still cost COGS + fulfillment
    const base = { ...l, qty: q, layer: ly.po, unitCogs: ly.cogs, unitFob: ly.fob, cogs: ly.cogs * q, fob: ly.fob * q, col: p.col, cat: p.cat, type: p.type, size: p.size, color: p.color, name: p.name, fam: p.fam };
    if (!wf) {
      // Amazon seller: Revenue = GMV = item price × qty (+ shipping charged); Promotion = seller-funded promo rebates; NMV = net sales
      const share = l.qty ? q / l.qty : 1, rev = l.price * q + (l.ship || 0) * share, promo = (l.promoAmt || 0) * share, net = rev - promo, fo = l.fin;
      const fee = fo ? (fo.feeBase + fo.feeTax - fo.feeDisc) * share : net * A.amzFeeRate;
      return { ...base, rev, gmv: rev, net, promo, dda: 0, cg: 0, cgEst: false, amzFee: fee, amzFeeEst: !fo, amzRef: fo ? fo.feeBase * share : net * 0.15, amzRefTax: fo ? fo.feeTax * share : 0, amzRefDisc: fo ? fo.feeDisc * share : 0,
        mcf: A.amzMcf != null ? A.amzMcf * q : 0, mcfEst: A.amzMcf == null || !!A.amzMcfEst };
    }
    const rev = l.tt ? 0 : l.base * q, paid = l.price * q, net = l.tt ? (A.ttReimburseDDA ? paid * A.dda : 0) : paid;
    // Wayfair: Revenue = base cost we submit; GMV = Revenue × 2 (Wayfair's retail mark-up); NMV = wholesale actually paid
    return { ...base, rev, gmv: rev * 2, net, promo: l.tt ? 0 : rev - net, dda: !l.tt ? paid * A.dda : 0, cg: cgFee(l.part) * q, cgEst: !(CG.actual && CG.actual[l.part] != null), amzFee: 0, mcf: 0 };
  };
  for (const l of lines) {
    if (!l.ok) { pieces.push({ ...mk(l, l.qty, { po: '—', cogs: 0, fob: 0 }), rev: 0, gmv: 0, net: 0, promo: 0, cogs: 0, fob: 0, dda: 0, cg: 0, amzFee: 0, mcf: 0 }); continue; }
    let q = l.qty; const L = layers[l.part] || [];
    for (const ly of L) { if (q <= 0) break; if (ly.left <= 0 || !ly.recv) continue; /* in-transit stock cannot be sold yet */ const t = Math.min(q, ly.left); ly.left -= t; q -= t; pieces.push(mk(l, t, ly)); }
    if (q > 0) { const lc = lastCost(l.part); pieces.push(mk(l, q, { po: 'Unassigned', cogs: lc.cogs, fob: lc.fob })); }
  }
  // reconcile FIFO with the CastleGate count: received stock still "left" in FIFO can't exceed the sellable (fulfillable) units in the warehouse.
  // A gap = units gone without an order in the data (damaged/unfulfillable, removal, lost, or an order not synced). Take it from the oldest layers.
  const invRows = (D.wf && D.wf.inv) || [];
  if (invRows.length) for (const [part, L] of Object.entries(layers)) { const r = invRows.find(x => x[0] === part); if (!r) continue;
    let gap = L.filter(x => x.recv).reduce((a, x) => a + Math.max(0, x.left), 0) - (+r[3] || 0);
    for (const ly of L) { if (gap <= 0) break; if (!ly.recv || ly.left <= 0) continue; const t = Math.min(gap, ly.left); ly.left -= t; ly.adj = (ly.adj || 0) + t; gap -= t; } }
  const deds = (D.deductions || []).map(d => ({ ...d, ch: 'wf' }));
  const dates = lines.map(l => l.date).filter(Boolean).sort();
  M = { P, A, CG, cgFee, pos, layers, lines, pieces, deds, amzSvc, finBy, amzCash: M_cash, first: dates[0] || D.meta.today, today: vnDay(new Date().toISOString()) };
  M.listingParts = {}; for (const [k, p] of Object.entries(P)) if (p.fam) (M.listingParts[p.fam] = M.listingParts[p.fam] || []).push(k);
}

// ---------------- filters ----------------
function presetRange(p) {
  const t = M.today, y = t.slice(0, 4), m = t.slice(5, 7);
  switch (p) {
    case '7d': return [addDays(t, -6), t];
    case '30d': return [addDays(t, -29), t];
    case '90d': return [addDays(t, -89), t];
    case 'mtd': return [`${y}-${m}-01`, t];
    case 'qtd': return [`${y}-${String(Math.floor((+m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`, t];
    case 'ytd': return [`${y}-01-01`, t];
    default: return [M.first < t ? M.first : t, t];
  }
}
function range() { if (S.preset !== 'custom') [S.from, S.to] = presetRange(S.preset); return [S.from, S.to]; }
function prevRange() { const [f, t] = range(); const n = diffDays(f, t) + 1; return [addDays(f, -n), addDays(f, -1)]; }
const prodFilterOn = () => ['col', 'cat', 'type', 'size', 'color', 'sku'].some(k => S.f[k].size);
function passProd(part) {
  const p = M.P[part] || {}, f = S.f;
  return (!f.col.size || f.col.has(p.col)) && (!f.cat.size || f.cat.has(p.cat)) && (!f.type.size || f.type.has(p.type)) && (!f.size.size || f.size.has(String(p.size))) && (!f.color.size || f.color.has(p.color)) && (!f.sku.size || f.sku.has(part));
}
// pieces passing every filter except the date range
function basePieces({ includeBad = false, ignoreTT = false, ignoreProd = false, ignorePO = false } = {}) {
  return M.pieces.filter(x => (includeBad || x.ok) && (S.platform === 'all' || x.ch === S.platform) && (ignoreProd || passProd(x.part)) && (ignorePO || !S.f.po.size || S.f.po.has(x.layer)));
}
const inRange = (x, f, t) => x.date >= f && x.date <= t;
function agg(ps) {
  const o = { units: 0, rev: 0, gmv: 0, net: 0, promo: 0, cogs: 0, fob: 0, dda: 0, cg: 0, amzFee: 0, amzFeeEst: 0, mcf: 0, ttUnits: 0, ttCost: 0, ttCogs: 0, ttCg: 0, ttBack: 0 }, orders = new Set(), ttOrders = new Set();
  for (const x of ps) {
    if (x.tt) { o.ttUnits += x.qty; o.ttCogs += x.cogs; o.ttCg += x.cg; o.ttBack += x.net; o.ttCost += x.cogs + x.cg - x.net; ttOrders.add(x.po); continue; }
    o.units += x.qty; o.rev += x.rev; o.gmv += x.gmv || 0; o.net += x.net; o.promo += x.promo; o.cogs += x.cogs; o.fob += x.fob; o.dda += x.dda; o.cg += x.cg; o.amzFee += x.amzFee; if (x.amzFeeEst) o.amzFeeEst += x.amzFee; o.mcf += x.mcf || 0; orders.add(x.po);
  }
  o.orders = orders.size; o.ttOrders = ttOrders.size; o.aov = o.orders ? o.rev / o.orders : 0;
  o.platform = o.dda + o.cg + o.amzFee + o.mcf;               // what the platforms take: Wayfair DDA 4% + CastleGate fulfillment · Amazon referral fee + CastleGate Multichannel
  o.gp = o.net - o.platform - o.cogs - o.ttCost;              // before returns, incidents and ads
  return o;
}
// Wayfair deductions for returns (WMR) and incidents, by deduction date
function deductions(f, t) {
  const amzRef = M.amzSvc.filter(x => x.kind === 'refund').map(x => ({ ch: 'amz', type: 'Return', part: x.sku, po: x.order, date: x.date, amount: x.amount, reason: 'Amazon refund' }));
  const ds = [...M.deds, ...amzRef].filter(d => (S.platform === 'all' || d.ch === S.platform) && d.date >= f && d.date <= t && passProd(d.part));
  return { list: ds, returns: sum(ds.filter(d => d.type === 'Return'), d => d.amount), incidents: sum(ds.filter(d => d.type !== 'Return'), d => d.amount), returnUnits: ds.filter(d => d.type === 'Return').length };
}

// ---------------- advertising ----------------
// Campaign totals come from the CAMPAIGN_REPORT; per-SKU spend from the SKU_REPORT (per listing), split across the
// listing's child SKUs by their net revenue in the period (equal split when the listing sold nothing).
function ads(f, t) {
  const out = { spend: 0, impr: 0, clicks: 0, sales: 0, orders: 0, units: 0, byPart: {}, byListing: {}, daily: new Map(), camps: new Map(), unalloc: 0 };
  if (S.platform !== 'amz') {
    const W = D.wf || {}, ad = W.ads || {};
    for (const r of ad.daily || []) { if (r[1] < f || r[1] > t) continue; out.spend += r[4]; out.impr += r[2]; out.clicks += r[3]; out.units += r[5]; out.sales += r[6]; out.orders += r[7];
      const d = out.daily.get(r[1]) || { spend: 0, sales: 0, clicks: 0, impr: 0, orders: 0 }; d.spend += r[4]; d.sales += r[6]; d.clicks += r[3]; d.impr += r[2]; d.orders += r[7]; out.daily.set(r[1], d);
      const c = out.camps.get(r[0]) || { id: r[0], spend: 0, impr: 0, clicks: 0, sales: 0, orders: 0, units: 0 }; c.spend += r[4]; c.impr += r[2]; c.clicks += r[3]; c.sales += r[6]; c.orders += r[7]; c.units += r[5]; out.camps.set(r[0], c); }
    const L = {};
    for (const r of W.adsSku || []) { if (r[0] < f || r[0] > t) continue; const x = L[r[1]] = L[r[1]] || { spend: 0, clicks: 0, impr: 0, sales: 0, orders: 0, units: 0 }; x.impr += r[2]; x.clicks += r[3]; x.spend += r[4]; x.sales += r[5]; x.orders += r[6]; x.units += r[7]; }
    const skuTotal = sum(Object.values(L), x => x.spend), k = skuTotal > 0 ? out.spend / skuTotal : 0;
    const netBy = {}; for (const x of basePieces({ ignoreProd: true, ignorePO: true })) if (x.ch === 'wf' && !x.tt && inRange(x, f, t)) netBy[x.part] = (netBy[x.part] || 0) + x.net;
    for (const [lid, x] of Object.entries(L)) {
      const spend = x.spend * k; out.byListing[lid] = { ...x, spend };
      const kids = M.listingParts[lid] || [];
      if (!kids.length) { out.unalloc += spend; continue; }
      const tot = sum(kids, p => netBy[p] || 0);
      const stocked = kids.filter(p => M.layers[p]), pool = tot > 0 ? kids : (stocked.length ? stocked : kids);
      for (const p of pool) out.byPart[p] = (out.byPart[p] || 0) + spend * (tot > 0 ? (netBy[p] || 0) / tot : 1 / pool.length);
    }
    if (!skuTotal && out.spend) out.unalloc = out.spend;
  }
  if (S.platform !== 'wf' && !((D.amz && D.amz.ads && D.amz.ads.daily) || []).length) {
    // no Ads API yet: use what Amazon actually billed for Sponsored Products (Finances 'ProductAdsPayment', incl. tax) on the billing date
    for (const x of M.amzSvc) if (x.kind === 'ads' && x.date >= f && x.date <= t) { out.spend += x.amount; out.amzBilled = (out.amzBilled || 0) + x.amount; out.byPart['5C8N'] = (out.byPart['5C8N'] || 0) + x.amount;
      const d = out.daily.get(x.date) || { spend: 0, sales: 0, clicks: 0, impr: 0, orders: 0 }; d.spend += x.amount; out.daily.set(x.date, d); }
  }
  if (S.platform !== 'wf') {
    const A = (D.amz && D.amz.ads) || {};
    for (const r of A.daily || []) { if (r[0] < f || r[0] > t) continue; out.spend += r[3]; out.impr += r[1]; out.clicks += r[2]; out.sales += r[4]; out.orders += r[5]; out.amzApi = (out.amzApi || 0) + r[3]; out.byPart['5C8N'] = (out.byPart['5C8N'] || 0) + r[3];
      const d = out.daily.get(r[0]) || { spend: 0, sales: 0, clicks: 0, impr: 0, orders: 0 }; d.spend += r[3]; d.sales += r[4]; d.clicks += r[2]; d.impr += r[1]; d.orders += r[5]; out.daily.set(r[0], d); }
  }
  // spend that applies to the current product / PO filter
  if (prodFilterOn() || S.f.po.size) out.filtered = sum(Object.entries(out.byPart).filter(([p]) => passProd(p)), ([, v]) => v);
  else out.filtered = out.spend;
  return out;
}

// Amazon lists a deferred order twice: once when it is deferred (DEFERRED → DEFERRED_RELEASED) and again when the money is released (RELEASED),
// with identical amounts. Count each order event once, keeping the latest status.
function finDedup(rows) { const by = new Map(); for (const t of rows) { const k = t[4] ? `${t[2]}|${t[4]}|${t[8]}|${JSON.stringify(t[9])}` : t[0]; const o = by.get(k); if (!o || t[1] > o[1]) by.set(k, t); } return [...by.values()]; }
// period summary with profit
function period(f, t) {
  const all = basePieces().filter(x => inRange(x, f, t)), ps = all.filter(x => !x.tt), a = agg(all), ad = ads(f, t), dd = deductions(f, t);
  a.ads = ad.filtered; a.returns = dd.returns; a.incidents = dd.incidents; a.returnUnits = dd.returnUnits;
  // Amazon account-level fees hit the period when Amazon charges them; they count only when no product filter narrows the view
  const svc = S.platform === 'wf' || prodFilterOn() || S.f.po.size ? [] : M.amzSvc.filter(x => x.date >= f && x.date <= t);
  const svcAll = S.platform === 'wf' || prodFilterOn() || S.f.po.size ? [] : M.amzSvc; /* monthly Professional plan: spread over the calendar month it is charged in, so a single day or week is not hit by the whole $43.99 */
  a.amzSub = sum(svcAll.filter(x => x.kind === 'subscription'), x => { const ym = x.date.slice(0, 7), m0 = ym + '-01', m1 = ym + '-' + String(daysIn(ym)).padStart(2, '0'), lo = f > m0 ? f : m0, hi = t < m1 ? t : m1; return lo > hi ? 0 : x.amount * (diffDays(lo, hi) + 1) / daysIn(ym); }); a.amzPromoFee = sum(svc.filter(x => x.kind === 'promoFee'), x => x.amount); a.amzSvcOther = sum(svc.filter(x => x.kind === 'serviceFee'), x => x.amount);
  a.amzAccount = a.amzSub + a.amzPromoFee + a.amzSvcOther; a.platform += a.amzAccount; a.gp -= a.amzAccount;
  a.mkt = a.promo + a.ads; a.mktPct = a.rev ? a.mkt / a.rev : null;
  a.profit = a.gp - a.returns - a.incidents - a.ads; a.margin = a.rev ? a.profit / a.rev : null; a.tacos = a.rev ? a.ads / a.rev : null; a.costs = a.rev - a.profit;
  return { ps, all, a, ad, dd };
}
function chanPeriod(ch, f, t) { const keep = S.platform; S.platform = ch; try { return period(f, t); } finally { S.platform = keep; } }
// " · 84% of plan" for any date range: the monthly plan pro-rated by day
const planNote = (key, v, f, t) => { const p = target(key, f, t); return p ? ` · <b style="color:${v >= p ? 'var(--good-ink)' : 'var(--crit-ink)'}">${pct(v / p)} of plan</b>` : ''; };
function target(key, f, t) {
  const K = D.kpi; if (!K || !K[key]) return null; let v = 0;
  for (let d = f; d <= t; d = addDays(d, 1)) { const i = K.months.indexOf(d.slice(0, 7)); if (i >= 0) v += (K[key][i] || 0) / daysIn(d.slice(0, 7)); }
  return v;
}

// ---------------- chart primitives (SVG strings) ----------------
// charts are drawn at the card's real pixel width so text stays 12px on every screen
function CW(kind = 'full') { const v = $('#view').clientWidth || 1000, vw = innerWidth, pad = vw <= 860 ? 34 : 46;
  if (kind === 'half') return Math.round((vw <= 760 ? v : (v - 16) / 2) - pad);
  if (kind === 'wide') return Math.round((vw <= 1280 ? v : (v - 16) * 2 / 3) - pad);
  if (kind === 'third') return Math.round((vw <= 1280 ? v : (v - 16) / 3) - pad);
  return Math.round(v - pad); }
function nice(max, n = 4) { if (!(max > 0)) return { max: n, step: 1 }; const raw = max / n, mag = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 2.5, 5, 10].find(x => x * mag >= raw) * mag; return { max: Math.ceil(max / step) * step, step }; }
const rr = (x, y, w, h, r) => { if (h <= 0) return ''; r = Math.min(r, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
function vbars(items, { fmt = n0, h = 300, w = CW('half'), colors, showVals = true, every = 1, axisFmt, series } = {}) {
  // items: [{label, v | vs:[..], tip}] ; series: [{name,color}] for grouped bars
  if (!items.length) return '<div class="empty">No data in this period</div>';
  const C = SER(), ser = series || [{ name: '', color: (colors && colors[0]) || C[0] }], G = ser.length;
  const vals = items.flatMap(i => i.vs || [i.v]); const sc = nice(Math.max(...vals, 0));
  const L = 52, R = 8, T = showVals ? 20 : 10, B = 30, cw = w - L - R, ch = h - T - B, band = cw / items.length;
  const bw = Math.min(G > 1 ? 22 : 46, band * (G > 1 ? 0.36 : 0.62)), gap = G > 1 ? 3 : 0;
  const y = v => T + ch - (v / sc.max) * ch; const af = axisFmt || (v => fmt(v));
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let v = 0; v <= sc.max + 1e-9; v += sc.step) s += `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(af(v))}</text>`;
  s += `</g>`;
  items.forEach((it, i) => {
    const cx = L + band * i + band / 2, vs = it.vs || [it.v], gw = G * bw + (G - 1) * gap;
    s += `<g data-tip="${esc(it.tip || tipRows(it.label, ser.map((se, j) => [se.name || 'Value', fmt(vs[j]), G > 1 ? se.color : null])))}"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ch}"/>`;
    vs.forEach((v, j) => { const x = cx - gw / 2 + j * (bw + gap); const col = (it.colors && it.colors[j]) || (colors && colors[i % colors.length] && G === 1 ? colors[i % colors.length] : ser[j].color);
      s += `<path class="bar" d="${rr(x, y(Math.max(v, 0)), bw, Math.max(0, y(0) - y(Math.max(v, 0))), 4)}" fill="${col}"${ser[j].ghost ? ' fill-opacity=".35"' : ''}/>`;
      if (showVals && G === 1 && v) s += `<text class="val-lbl" x="${x + bw / 2}" y="${y(v) - 6}" text-anchor="middle">${esc(fmt(v))}</text>`; });
    if (i % Math.max(every, Math.ceil(46 / band)) === 0) s += `<text x="${cx}" y="${h - 10}" text-anchor="middle">${esc(it.label)}</text>`;
    s += `</g>`;
  });
  s += `<line class="axis" x1="${L}" x2="${w - R}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
  return `<div class="chart">${s}</div>` + (G > 1 ? `<div class="legend">${ser.map(se => `<span><i style="background:${se.color};${se.ghost ? 'opacity:.35' : ''}"></i>${esc(se.name)}</span>`).join('')}</div>` : '');
}
// Generic combo: bars (left axis) · solid line (right axis) · dashed ratio line (own scale, labelled, always continuous)
function combo3(bk, cfg, { h = 400, w = CW('full') } = {}) {
  if (!bk.length) return '<div class="empty">No data in this period</div>';
  const { bar, line, dash } = cfg, cU = bar.color, cN = line.color, cP = dash.color;
  const L = 50, R = 64, T = 30, B = 34, cw = w - L - R, ch = h - T - B, n = bk.length, band = cw / n, bw = Math.min(46, band * 0.58);
  const V = (b, o) => b[o.k];
  const su = nice(Math.max(...bk.map(b => V(b, bar) || 0), bar.min || 1)), sn = nice(Math.max(...bk.map(b => V(b, line) || 0), 1), su.max / su.step);
  const dv = bk.map(b => V(b, dash)).filter(v => v != null && isFinite(v)), pm = Math.max(dash.min || 0.05, ...dv) * 1.15;
  const yu = v => T + ch - v / su.max * ch, yn = v => T + ch - v / sn.max * ch, yp = v => T + ch * 0.06 + (ch * 0.94) - (v / pm) * ch * 0.94;
  const x = i => L + band * i + band / 2;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let v = 0; v <= su.max + 1e-9; v += su.step) s += `<line x1="${L}" x2="${w - R}" y1="${yu(v)}" y2="${yu(v)}"/><text x="${L - 8}" y="${yu(v) + 4}" text-anchor="end">${esc(bar.axis(v))}</text>`;
  for (let v = 0; v <= sn.max + 1e-9; v += sn.step) s += `<text x="${w - R + 8}" y="${yn(v) + 4}">${esc(line.axis(v))}</text>`;
  s += `</g><text x="${L - 8}" y="${T - 14}" text-anchor="end" style="font-weight:650">${esc(bar.short || bar.name)}</text><text x="${w - R + 8}" y="${T - 14}" style="font-weight:650">${esc(line.short || line.name)}</text>`;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(cw / 70))));
  bk.forEach((b, i) => {
    const bv = V(b, bar) || 0;
    s += `<g class="hov" data-tip="${esc(tipRows(b.tipLabel || b.label, cfg.tip(b)))}"><line class="xh" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${T + ch}"/><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ch}"/>`;
    s += `<path class="bar" d="${rr(x(i) - bw / 2, yu(bv), bw, Math.max(0, yu(0) - yu(bv)), 4)}" fill="${cU}" fill-opacity=".88"/>`;
    if (bv && n <= 31) s += `<text class="val-lbl" x="${x(i)}" y="${yu(bv) - 6}" text-anchor="middle">${esc(bar.lbl ? bar.lbl(bv) : bar.axis(bv))}</text>`;
    if (i % every === 0 || i === n - 1) s += `<text x="${x(i)}" y="${h - 10}" text-anchor="middle">${esc(b.label)}</text>`;
    s += `</g>`;
  });
  const P = (fy, o) => bk.map((b, i) => { const v = V(b, o); return v == null || !isFinite(v) ? null : [x(i), fy(v), v, i]; }).filter(Boolean);
  const dpath = pts => pts.map((p, j) => (j ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
  const ln = P(yn, line), dp = P(yp, dash);
  s += `<path d="${dpath(ln)}" fill="none" stroke="${cN}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`;
  s += `<path d="${dpath(dp)}" fill="none" stroke="${cP}" stroke-width="2.25" stroke-dasharray="7 5" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`;
  ln.forEach(([px, py, v]) => { if (v) s += `<circle cx="${px}" cy="${py}" r="${n > 31 ? 2.5 : 4}" fill="${cN}" stroke="var(--glass-strong)" stroke-width="1.5" pointer-events="none"/>`; });
  dp.forEach(([px, py, v]) => { s += `<circle cx="${px}" cy="${py}" r="${n > 31 ? 2 : 3.5}" fill="var(--glass-strong)" stroke="${cP}" stroke-width="2" pointer-events="none"/>`;
    if (n <= 16) s += `<text x="${px}" y="${py - 9}" text-anchor="middle" style="fill:var(--ink);font-weight:650;font-size:11px" pointer-events="none">${esc(dash.fmt(v))}</text>`; });
  s += `<line class="axis" x1="${L}" x2="${w - R}" y1="${yu(0)}" y2="${yu(0)}"/></svg>`;
  return `<div class="legend top"><span><i style="background:${cU}"></i>${esc(bar.name)}</span><span><i class="line" style="background:${cN}"></i>${esc(line.name)}</span><span><i class="dash" style="color:${cP}"></i>${esc(dash.name)}</span></div><div class="chart">${s}</div>`;
}
// Units (bars) · NMV (line) · % Mkt fee (dashed). Weeks with no sales have no ratio — the dashed line bridges them.
function combo(bk, o) {
  const C = SER();
  return combo3(bk, { bar: { k: 'units', name: 'Units sold', short: 'Units', axis: n0, color: C[0] }, line: { k: 'nmv', name: 'NMV (net revenue)', short: 'NMV', axis: usdK, color: C[2] }, dash: { k: 'mktPct', name: '% Mkt fee / revenue', fmt: v => pct(v), color: C[4] },
    tip: b => [['Units sold', n0(b.units), C[0]], ['NMV', usd(b.nmv), C[2]], ['Mkt fee', usd(b.mkt)], ['% Mkt fee / revenue', b.mktPct == null ? 'no sales' : pct(b.mktPct, 1), C[4]], ['Revenue', usd(b.rev)]] }, o);
}
function buckets(ps, ad, f, t, gran) {
  const key = d => gran === 'month' ? d.slice(0, 7) : gran === 'week' ? addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)) : d;
  const lbl = k => gran === 'month' ? mLabel(k) : gran === 'week' ? 'Wk ' + dShort(k) : dShort(k);
  const keys = [...new Set(daysOf(f, t).map(key))], m = new Map(keys.map(k => [k, { label: lbl(k), tipLabel: gran === 'week' ? 'Week of ' + dLong(k) : gran === 'month' ? mLabel(k) : dLong(k), units: 0, nmv: 0, rev: 0, promo: 0, ads: 0 }]));
  for (const x of ps) { const b = m.get(key(x.date)); if (!b) continue; b.units += x.qty; b.nmv += x.net; b.rev += x.rev; b.promo += x.promo; }
  for (const [d, v] of ad.daily) { const b = m.get(key(d)); if (b) b.ads += v.spend; }
  const share = ad.spend ? ad.filtered / ad.spend : 0;
  return [...m.values()].map(b => { b.ads *= share; b.mkt = b.promo + b.ads; b.mktPct = b.rev ? b.mkt / b.rev : null; return b; });
}
const ADM = { tacos: ['TACoS (spend ÷ revenue)', v => pct(v), 0.05], acos: ['ACoS (spend ÷ ad sales)', v => pct(v), 0.05], roas: ['ROAS (ad sales ÷ spend)', v => v.toFixed(1) + '×', 1], cpc: ['CPC (spend ÷ clicks)', v => usd(v, 2), 0.5], ctr: ['CTR (clicks ÷ impressions)', v => pct(v, 1), 0.002] };
function adBuckets(cur, f, t, gran) {
  const key = d => gran === 'month' ? d.slice(0, 7) : gran === 'week' ? addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)) : d;
  const lbl = k => gran === 'month' ? mLabel(k) : gran === 'week' ? 'Wk ' + dShort(k) : dShort(k);
  const keys = [...new Set(daysOf(f, t).map(key))], m = new Map(keys.map(k => [k, { label: lbl(k), tipLabel: gran === 'week' ? 'Week of ' + dLong(k) : gran === 'month' ? mLabel(k) : dLong(k), spend: 0, sales: 0, clicks: 0, impr: 0, orders: 0, rev: 0 }]));
  for (const [d, v] of cur.ad.daily) { const b = m.get(key(d)); if (b) { b.spend += v.spend; b.sales += v.sales; b.clicks += v.clicks || 0; b.impr += v.impr || 0; b.orders += v.orders || 0; } }
  for (const x of cur.ps) { const b = m.get(key(x.date)); if (b) b.rev += x.rev; }
  return [...m.values()].map(b => ({ ...b, roas: b.spend ? b.sales / b.spend : null, acos: b.sales ? b.spend / b.sales : null, tacos: b.rev ? b.spend / b.rev : null, cpc: b.clicks ? b.spend / b.clicks : null, ctr: b.impr ? b.clicks / b.impr : null }));
}
function autoGran(f, t) { const n = diffDays(f, t) + 1; return S.gran && S.gran !== 'auto' ? S.gran : n <= 14 ? 'day' : n <= 120 ? 'week' : 'month'; }
const granBtns = () => `<div class="btn-row">${[['auto', 'Auto'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([k, l]) => `<button class="view-toggle" data-gran="${k}" aria-pressed="${(S.gran || 'auto') === k}">${l}</button>`).join('')}</div>`;
function lines(xs, series, { fmt = n0, h = 260, w = CW('full'), area = true } = {}) {
  if (!xs.length) return '<div class="empty">No data in this period</div>';
  const all = series.flatMap(s => s.vals), mn = Math.min(0, ...all);
  const L = 56, R = 10, T = 12, B = 30, cw = w - L - R, ch = h - T - B, n = xs.length;
  const x = i => L + (n === 1 ? cw / 2 : (i / (n - 1)) * cw), lo = mn < 0 ? -nice(-mn, 2).max : 0, hi = nice(Math.max(...all, 0), 4).max;
  const y = v => T + ch - ((v - lo) / (hi - lo || 1)) * ch, step = nice(hi - lo).step;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let v = lo; v <= hi + 1e-9; v += step) s += `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(fmt(v))}</text>`;
  s += `</g>`;
  if (lo < 0) s += `<line class="axis" x1="${L}" x2="${w - R}" y1="${y(0)}" y2="${y(0)}"/>`;
  for (const se of series) {
    const pts = se.vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    if (area && !se.dash) s += `<path d="M${x(0)},${y(Math.max(lo, 0))}L${pts.join('L')}L${x(n - 1)},${y(Math.max(lo, 0))}Z" fill="${se.color}" fill-opacity=".10"/>`;
    s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${se.dash ? ' stroke-dasharray="5 4"' : ''}/>`;
    if (n <= 40) se.vals.forEach((v, i) => { s += `<circle cx="${x(i)}" cy="${y(v)}" r="${n > 20 ? 2.5 : 3.5}" fill="${se.color}" stroke="var(--glass-strong)" stroke-width="1.5"/>`; });
  }
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(cw / 80)))), hw = n === 1 ? cw : cw / (n - 1);
  xs.forEach((lb, i) => {
    s += `<g class="hov" data-tip="${esc(tipRows(lb, series.map(se => [se.name, fmt(se.vals[i]), se.color])))}"><line class="xh" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${T + ch}"/><rect class="hit" x="${x(i) - hw / 2}" y="${T}" width="${hw}" height="${ch}"/></g>`;
    if (i % every === 0 || i === n - 1 && n < 10) s += `<text x="${x(i)}" y="${h - 10}" text-anchor="middle">${esc(lb)}</text>`;
  });
  s += `</svg>`;
  return `<div class="chart">${s}</div><div class="legend">${series.map(se => `<span><i class="${se.dash ? 'dash' : 'line'}" style="background:${se.color};color:${se.color}"></i>${esc(se.name)}</span>`).join('')}</div>`;
}
function donut(items, { fmt = n0, center, sub = 'total', max = 6 } = {}) {
  items = items.filter(i => i.v > 0).sort((x, y) => y.v - x.v); const tot = sum(items, i => i.v);
  if (!tot) return '<div class="empty">No data in this period</div>';
  const C = SER();
  items = items.map((it, i) => ({ ...it, color: it.color || C[i % C.length] }));
  if (items.length > max) { const rest = items.slice(max - 1); items = [...items.slice(0, max - 1), { label: `Other (${rest.length})`, v: sum(rest, i => i.v), color: cssv('--muted'), extra: [['Includes', rest.map(r => r.label).join(', ')]] }]; }
  const S0 = 240, c0 = S0 / 2, R = 116, r = 72; let a = -Math.PI / 2, s = `<svg viewBox="0 0 ${S0} ${S0}" role="img">`;
  items.forEach(it => {
    const frac = it.v / tot, a2 = a + frac * Math.PI * 2 - (items.length > 1 ? 0.014 : 0);
    const big = a2 - a > Math.PI ? 1 : 0, p = (rad, ang) => [(c0 + rad * Math.cos(ang)).toFixed(2), (c0 + rad * Math.sin(ang)).toFixed(2)];
    const [x1, y1] = p(R, a), [x2, y2] = p(R, a2), [x3, y3] = p(r, a2), [x4, y4] = p(r, a);
    const d = frac >= 0.999 ? `M${c0},${c0 - R}A${R},${R} 0 1 1 ${c0 - .01},${c0 - R}L${c0 - .01},${c0 - r}A${r},${r} 0 1 0 ${c0},${c0 - r}Z` : `M${x1},${y1}A${R},${R} 0 ${big} 1 ${x2},${y2}L${x3},${y3}A${r},${r} 0 ${big} 0 ${x4},${y4}Z`;
    s += `<path d="${d}" fill="${it.color}" data-tip="${esc(tipRows(it.label, [['Value', fmt(it.v)], ['Share', pct(frac, 1)], ...(it.extra || [])]))}"/>`;
    if (frac >= 0.08) { const [lx, ly] = p((R + r) / 2, a + frac * Math.PI); s += `<text x="${lx}" y="${+ly + 4}" text-anchor="middle" class="d-pct" pointer-events="none">${pct(frac)}</text>`; }
    a += frac * Math.PI * 2;
  });
  const cv = String(center ?? fmt(tot)), fs = cv.length > 7 ? 26 : 32;
  s += `<text x="${c0}" y="${c0 + 4}" text-anchor="middle" style="font:750 ${fs}px var(--font);fill:var(--ink);letter-spacing:-.8px">${esc(cv)}</text><text x="${c0}" y="${c0 + 26}" text-anchor="middle" style="font:600 13px var(--font);fill:var(--muted)">${esc(sub)}</text></svg>`;
  return `<div class="donut-wrap"><div class="chart">${s}</div><div class="donut-list">${items.map(it => `<div data-tip="${esc(tipRows(it.label, [['Value', fmt(it.v)], ['Share', pct(it.v / tot, 1)], ...(it.extra || [])]))}"><i style="background:${it.color}"></i><span>${esc(it.label)}</span><b>${pct(it.v / tot)}</b><small>${esc(fmt(it.v))}</small></div>`).join('')}</div></div>`;
}
function hbars(items, { fmt = n0, color } = {}) {
  if (!items.length || !items.some(i => i.v)) return '<div class="empty">No data in this period</div>';
  const max = Math.max(1, ...items.map(i => Math.abs(i.v))), C = SER();
  return `<div class="hbar">${items.map((it, i) => `<div class="row" data-tip="${esc(it.tip || tipRows(it.label, [['Value', fmt(it.v)], ...(it.extra || [])]))}"><span>${esc(it.label)}</span><div class="tr"><i style="width:${Math.max(1.5, Math.abs(it.v) / max * 100)}%;background:${it.v < 0 ? cssv('--crit') : (it.color || color || C[0])}"></i></div><b>${esc(fmt(it.v))}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</b></div>`).join('')}</div>`;
}
// HTML heatmap: rows × cols, cell shade by value (single-hue ramp), value printed in the cell
function heatmap(rowKeys, colKeys, cell, { fmt = n0, rowLabel = k => k, colLabel = k => k, tip, color = 1, total, totLabel = 'Total' } = {}) {
  const vals = rowKeys.flatMap(r => colKeys.map(c => cell(r, c) || 0)), mx = Math.max(0, ...vals);
  if (!mx) return '<div class="empty">No data in this period</div>';
  const C = SER(), base = C[color];
  const td = (r, c) => { const v = cell(r, c) || 0, a = v ? 0.12 + 0.78 * v / mx : 0; return `<td class="hm" style="background:${v ? `color-mix(in srgb, ${base} ${Math.round(a * 100)}%, transparent)` : 'transparent'};color:${a > 0.55 ? '#fff' : 'var(--ink)'}" data-tip="${esc(tip ? tip(r, c, v) : tipRows(rowLabel(r) + ' · ' + colLabel(c), [['Value', fmt(v)]]))}">${v ? fmt(v) : '<span class="sub">·</span>'}</td>`; };
  return `<div class="tbl-wrap"><table class="heat"><thead><tr><th></th>${colKeys.map(c => `<th class="num">${esc(colLabel(c))}</th>`).join('')}<th class="num">${esc(totLabel)}</th></tr></thead><tbody>${rowKeys.map(r => `<tr><td><b>${esc(rowLabel(r))}</b></td>${colKeys.map(c => td(r, c)).join('')}<td class="num"><b>${total ? total(r) : fmt(sum(colKeys, c => cell(r, c) || 0))}</b></td></tr>`).join('')}</tbody></table></div>`;
}
// 100% stacked horizontal bars: one row per group, segments per category
function stack100(groups, cats, val, { colorOf, fmt = n0 } = {}) {
  const C = SER(); if (!groups.length) return '<div class="empty">No data in this period</div>';
  const col = (c, i) => colorOf ? colorOf(c) : C[i % C.length];
  return `<div class="legend top">${cats.map((c, i) => `<span><i style="background:${col(c, i)}"></i>${esc(c)}</span>`).join('')}</div><div class="stack100">${groups.map(g => { const tot = sum(cats, c => val(g, c) || 0);
    return `<div class="row"><span>${esc(g)}</span><div class="tr">${cats.map((c, i) => { const v = val(g, c) || 0; if (!v) return ''; const w = v / tot * 100; return `<i style="width:${w}%;background:${col(c, i)}" data-tip="${esc(tipRows(g + ' · ' + c, [['Value', fmt(v)], ['Share', pct(v / tot, 1)]]))}">${w >= 12 ? pct(v / tot) : ''}</i>`; }).join('')}</div><b>${fmt(tot)}</b></div>`; }).join('')}</div>`;
}

function ring(frac, label, color) {
  const r = 70, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac || 0));
  return `<svg class="ring" viewBox="0 0 170 170"><circle cx="85" cy="85" r="${r}" fill="none" stroke="var(--grid)" stroke-width="14"/><circle cx="85" cy="85" r="${r}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 85 85)"/><text x="85" y="86" text-anchor="middle" style="font:750 34px var(--font);fill:var(--ink);letter-spacing:-1px">${esc(pct(frac))}</text><text x="85" y="108" text-anchor="middle" style="font:12px var(--font);fill:var(--muted)">${esc(label)}</text></svg>`;
}
function waterfall(steps, { h = 320, w = CW('full'), fmt = usdK } = {}) {
  if (w < 600) { // phones: a vertical P&L statement reads better than a squeezed waterfall
    const rev = steps[0].v || 1;
    return `<div class="pnl">${steps.map(s => `<div class="${s.kind === 'total' ? 'tot' : ''}" data-tip="${esc(tipRows(s.label, [['Amount', usd(s.v)], ['% of revenue', pct(s.v / rev, 1)]]))}"><span>${s.kind === 'total' ? '' : '− '}${esc(s.label)}</span><b class="${s.kind === 'total' && s.v < 0 ? 'neg' : ''}">${fmt === usdK ? usd(s.v) : fmt(s.v)}</b><small>${pct(s.v / rev, 1)}</small><i style="width:${Math.min(100, Math.abs(s.v) / rev * 100)}%;background:${s.kind === 'total' ? (s.v < 0 ? cssv('--crit') : s.label === 'Revenue' ? cssv('--s1') : cssv('--s3')) : cssv('--s2')}"></i></div>`).join('')}</div>`;
  }
  // steps: [{label, v, kind:'total'|'down'}]
  const L = 56, R = 8, T = 22, B = 44, cw = w - L - R, ch = h - T - B, n = steps.length, band = cw / n, bw = Math.min(56, band * 0.64);
  let run = 0; const bars = steps.map(s => { if (s.kind === 'total') { const b = { ...s, y0: 0, y1: s.v }; run = s.v; return b; } const b = { ...s, y0: run, y1: run - s.v }; run -= s.v; return b; });
  const hi = nice(Math.max(...bars.map(b => Math.max(b.y0, b.y1)), 0)).max, lo = Math.min(0, ...bars.map(b => Math.min(b.y0, b.y1))), loN = lo < 0 ? -nice(-lo).max : 0;
  const step = nice(hi).step, loS = lo < 0 ? -Math.ceil(-lo / step) * step : 0;
  const y = v => T + ch - ((v - loS) / (hi - loS || 1)) * ch, C = SER();
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let v = loS; v <= hi + 1e-9; v += step) s += `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(usdK(v))}</text>`;
  s += `</g>`;
  bars.forEach((b, i) => {
    const x = L + band * i + (band - bw) / 2, top = y(Math.max(b.y0, b.y1)), bot = y(Math.min(b.y0, b.y1));
    const col = b.kind === 'total' ? (b.v < 0 ? cssv('--crit') : (i === 0 ? C[0] : C[2])) : cssv('--s2');
    s += `<g data-tip="${esc(tipRows(b.label, [[b.kind === 'total' ? 'Amount' : 'Cost', usd(b.v)], ...(b.share != null ? [['% of revenue', pct(b.share, 1)]] : [])]))}"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ch}"/><rect class="bar" x="${x}" y="${top}" width="${bw}" height="${Math.max(1, bot - top)}" rx="4" fill="${col}"${b.kind === 'total' ? '' : ' fill-opacity=".85"'}/>`;
    s += `<text class="val-lbl" x="${x + bw / 2}" y="${top - 6}" text-anchor="middle">${esc((b.kind === 'total' ? '' : '−') + fmt(b.v))}</text>`;
    const words = b.label.split(' '); s += `<text x="${x + bw / 2}" y="${h - 26}" text-anchor="middle">${esc(words.slice(0, 2).join(' '))}</text>${words.length > 2 ? `<text x="${x + bw / 2}" y="${h - 12}" text-anchor="middle">${esc(words.slice(2).join(' '))}</text>` : ''}</g>`;
    if (i < n - 1) s += `<line x1="${x + bw}" x2="${x + band}" y1="${y(b.y1)}" y2="${y(b.y1)}" stroke="var(--axis)" stroke-dasharray="3 3"/>`;
  });
  s += `<line class="axis" x1="${L}" x2="${w - R}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
  return `<div class="chart">${s}</div>`;
}
function usMap(stats, metric = 'rev') {
  if (!US) return '<div class="chart map" id="usmap"><div class="empty">Loading map…</div></div>';
  const max = Math.max(1, ...Object.values(stats).map(s => s[metric] || 0)), base = cssv('--s1');
  let s = `<svg viewBox="0 0 975 610" role="img" aria-label="Revenue by US state">`;
  for (const [code, g] of Object.entries(US)) {
    const st = stats[code], v = st ? st[metric] || 0 : 0, info = STATES[code] || [g.n, '', ''];
    const op = v ? 0.18 + 0.82 * Math.sqrt(v / max) : 0;
    s += `<path d="${g.d}" fill="${v ? base : 'var(--grid)'}" fill-opacity="${v ? op.toFixed(2) : 1}" data-tip="${esc(tipRows(info[0] + ' (' + code + ')', [['Region', info[1]], ['Coast', info[2]], ['Units sold', n0(st ? st.units : 0)], ['Orders', n0(st ? st.orders : 0)], ['Revenue', usd(st ? st.rev : 0)], ['Net revenue', usd(st ? st.net : 0)]]))}"/>`;
  }
  for (const [code, g] of Object.entries(US)) if (stats[code] && !['DC', 'RI', 'DE', 'CT', 'NJ', 'MD', 'MA', 'NH', 'VT'].includes(code)) s += `<text x="${g.c[0]}" y="${g.c[1] + 3}" text-anchor="middle">${code}</text>`;
  s += `</svg>`;
  return `<div class="chart map" id="usmap">${s}</div><div class="map-legend"><span>Lower</span><span class="grad" style="background:linear-gradient(90deg,color-mix(in srgb,${base} 18%,transparent),${base})"></span><span>Higher revenue</span><span style="margin-left:auto">Grey = no orders</span></div>`;
}
async function loadMap() { if (US) return; try { US = await (await fetch('assets/us-states.json')).json(); if (S.tab === 'customers') render(); } catch (e) {} }

// ---------------- UI pieces ----------------
const card = (title, sub, body, { cls = '', actions = '', id = '' } = {}) => `<section class="card glass ${cls}"${id ? ` id="${id}"` : ''}><div class="card-head"><div><h3>${title}</h3>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${actions}</div>${body}</section>`;
function delta(cur, prev, { invert = false, pp = false } = {}) {
  if (!S.compare || prev == null || cur == null || !isFinite(prev) || (!pp && !prev)) return '';
  const d = pp ? cur - prev : (cur - prev) / Math.abs(prev); if (!isFinite(d)) return '';
  const cls = Math.abs(d) < 0.005 ? 'flat' : ((d > 0) !== invert ? 'up' : 'down');
  return `<span class="delta ${cls}">${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${pp ? (d * 100).toFixed(1) + ' pp' : pct(Math.abs(d), Math.abs(d) < 0.1 ? 1 : 0)}</span>`;
}
const kpi = (label, val, meta = '', info = '', sp = null) => `<div class="kpi card glass"><div class="lbl"><span>${label}</span>${info ? `<span class="info" data-tip="${esc(`<b>${esc(label.replace(/<[^>]+>/g, ''))}</b><span style="color:var(--ink2)">${esc(info)}</span>`)}">i</span>` : ''}</div><div class="val">${val}</div>${sp ? spark(sp.vals, sp.color, sp.dash) : ''}<div class="meta">${meta}</div></div>`;
function spark(vals, color, dash) {
  const v = vals.map(x => x == null || !isFinite(x) ? null : x), ok = v.filter(x => x != null); if (ok.length < 2) return '';
  const W = 200, H = 34, mx = Math.max(...ok), mn = Math.min(0, ...ok), n = v.length, X = i => (n === 1 ? W / 2 : i / (n - 1) * W), Y = x => H - 3 - (x - mn) / (mx - mn || 1) * (H - 6);
  const pts = v.map((x, i) => x == null ? null : [X(i), Y(x)]).filter(Boolean), d = pts.map((p, j) => (j ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
  const last = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${dash ? '' : `<path d="${d}L${last[0]},${H}L${pts[0][0]},${H}Z" fill="${color}" fill-opacity=".12"/>`}<path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"${dash ? ' stroke-dasharray="5 4"' : ''}/><circle cx="${last[0]}" cy="${last[1]}" r="2.6" fill="${color}"/></svg>`;
}
const vsPrev = () => S.compare ? '<span>vs prev. period</span>' : '';
function table(id, cols, rows, { foot = null, def = null, max = 0 } = {}) {
  const st = S.sort[id] || def || {}; let rs = rows.slice();
  if (st.k) { const c = cols.find(c => c.k === st.k); const val = c && c.sv ? c.sv : r => r[st.k]; rs.sort((a, b) => { const x = val(a), y = val(b); return (typeof x === 'string' || typeof y === 'string' ? String(x ?? '').localeCompare(String(y ?? '')) : (x ?? -Infinity) - (y ?? -Infinity)) * (st.d === 'asc' ? 1 : -1); }); }
  if (max) rs = rs.slice(0, max);
  const cell = (c, r) => { const v = c.f ? c.f(r[c.k], r) : esc(r[c.k] ?? '—'); const neg = c.neg && (r[c.k] < 0); return `<td class="${c.num ? 'num' : ''}${neg ? ' neg' : ''}">${v}</td>`; };
  return `<div class="tbl-wrap"><table data-table="${id}"><thead><tr>${cols.map(c => `<th class="${c.num ? 'num' : ''}"${c.nosort ? '' : ` data-sort="${c.k}"`}>${esc(c.l)}${st.k === c.k ? `<span class="arr">${st.d === 'asc' ? '↑' : '↓'}</span>` : ''}</th>`).join('')}</tr></thead>
    <tbody>${rs.map(r => `<tr>${cols.map(c => cell(c, r)).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="empty">No rows for the current filters</td></tr>`}</tbody>
    ${foot ? `<tfoot><tr>${cols.map(c => cell(c, foot)).join('')}</tr></tfoot>` : ''}</table></div>`;
}
const skuCell = (part) => { if (!M.P[part]) return `<b>${esc(part)}</b>`; const p = M.P[part]; return `<div class="sku"><span class="dot" style="background:${colColor(p.col)}"></span><div><b>${esc(part)}</b><small data-notr>${esc(p.name || '')}</small></div></div>`; };
const COLS = ['Zena', 'Calix', 'Caroline', 'Vestra'];
const colColor = c => { const C = SER(); const i = COLS.indexOf(c); return i >= 0 ? C[i] : C[4]; };
function rangeText() { const [f, t] = range(); return `${dLong(f)} – ${dLong(t)} · ${diffDays(f, t) + 1} days`; }
function activeChips() {
  const out = [];
  if (S.platform !== 'all') out.push(['platform', '', S.platform === 'wf' ? 'Wayfair' : 'Amazon']);
  for (const [k, lbl] of FILTER_KEYS) for (const v of S.f[k]) out.push([k, v, `${lbl}: ${k === 'size' ? sizeLbl(v) : v}`]);
  return out.length ? `<div class="chips-active">${out.map(([k, v, l]) => `<span class="tag" data-unchip="${esc(k)}" data-v="${esc(v)}">${esc(l)} ✕</span>`).join('')}</div>` : '';
}
// data freshness, shown under every page title (the header stamp is hidden on narrower screens)
const freshText = () => { const at = (D.meta && D.meta.at) || 0; if (!at) return ''; const mins = Math.max(0, Math.round((Date.now() / 1000 - at) / 60)), u = new Date(at * 1000);
  return `Data updated ${mins < 60 ? mins + ' min ago' : u.toLocaleString('en-US', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short', timeZone: 'Asia/Ho_Chi_Minh' }) + ' GMT+7'} · syncs about every 10 min`; };
const pageHead = (title, sub) => `<div class="page-head"><div><h1>${title}</h1><p>${sub || rangeText() + (S.compare ? ' · compared with the previous ' + (diffDays(...range()) + 1) + ' days' : '')}</p><span class="update-chip"><i></i>${freshText()}</span></div>${activeChips()}</div>`;

// daily series helper
function daysOf(f, t) { const out = []; for (let d = f; d <= t; d = addDays(d, 1)) out.push(d); return out; }
function byDay(ps, f, t, fn) { const m = groupBy(ps, x => x.date); return daysOf(f, t).map(d => fn(m.get(d) || [], d)); }

// ---------------- views ----------------
// Channel P&L side by side — the BOD view of where money is made
function channelPnl(f, t) {
  const W = chanPeriod('wf', f, t).a, Z = chanPeriod('amz', f, t).a, T = period(f, t).a, C = SER();
  const r = (label, k, fmt = usd, opt = {}) => ({ label, w: typeof k === 'function' ? k(W) : W[k], z: typeof k === 'function' ? k(Z) : Z[k], t: typeof k === 'function' ? k(T) : T[k], fmt, ...opt });
  const rows = [r('Units sold', 'units', n0), r('Orders', 'orders', n0), r('Revenue', 'rev', usd, { b: 1 }), r('GMV (consumer spend)', 'gmv'), r('Promotion', 'promo', usd, { neg: 1 }), r('NMV', 'net', usd, { b: 1 }),
    r('Platform fees', 'platform', usd, { neg: 1 }), r('COGS (landed, FIFO)', 'cogs', usd, { neg: 1 }), r('Tried & True cost', 'ttCost', usd, { neg: 1 }), r('Returns, refunds & incidents', x => x.returns + x.incidents, usd, { neg: 1 }),
    r('Contribution before ads', x => x.profit + x.ads, usd, { b: 1 }), r('Ad spend', 'ads', usd, { neg: 1 }), r('Profit', 'profit', usd, { b: 1, sign: 1 }), r('Profit margin', 'margin', v => pct(v, 1), { sign: 1 }),
    r('Contribution margin before ads', x => x.rev ? (x.profit + x.ads) / x.rev : null, v => pct(v, 1)), r('% Mkt fee / revenue', 'mktPct', v => pct(v, 1)), r('TACoS', 'tacos', v => pct(v, 1)), r('Avg. order value', 'aov'), r('Revenue share', x => T.rev ? x.rev / T.rev : null, v => pct(v, 1))];
  const cell = (row, v) => `<td class="num${row.sign && v < 0 ? ' neg' : ''}">${row.b ? '<b>' : ''}${v == null || (typeof v === 'number' && !isFinite(v)) ? '—' : (row.neg && v ? '−' : '') + row.fmt(Math.abs(v) && row.neg ? Math.abs(v) : v)}${row.b ? '</b>' : ''}</td>`;
  return card('Channel P&L', 'Wayfair (CastleGate) vs Amazon (FBM via CastleGate Multichannel) for the selected period · same cost rules as the Profit tab', `<div class="tbl-wrap"><table class="tbl pnl-tbl"><thead><tr><th>Metric</th><th class="num"><i class="sw" style="background:${C[0]}"></i>Wayfair</th><th class="num"><i class="sw" style="background:${C[2]}"></i>Amazon</th><th class="num">Total</th></tr></thead><tbody>${rows.map(row => `<tr${row.b ? ' class="strong"' : ''}><td>${esc(row.label)}</td>${cell(row, row.w)}${cell(row, row.z)}${cell(row, row.t)}</tr>`).join('')}</tbody></table></div>`);
}
function freeInfo(po) {
  if (!po.recv) return null; const end = addDays(po.recv, 90), left = diffDays(M.today, end), used = diffDays(po.recv, M.today);
  const recvU = sum(po.items || [], i => i[1]), L = Object.values(M.layers).flat().filter(l => l.po === po.id), remain = sum(L, l => l.left);
  return { end, left, used, recvU, remain, sold: recvU - remain };
}
function buildAlerts(cur) {
  const out = [];
  for (const po of M.pos) { const fi = freeInfo(po); if (!fi) continue;
    const v30 = sum(M.pieces.filter(x => x.ok && x.layer === po.id && x.date > addDays(M.today, -30)), x => x.qty) / 30;
    const proj = Math.max(0, Math.round(fi.remain - v30 * Math.max(0, fi.left)));
    const value = sum(Object.values(M.layers).flat().filter(l => l.po === po.id), l => l.left * l.cogs);
    out.push(`<div class="alert ${fi.left <= 14 ? 'crit' : fi.left <= 45 ? 'warn' : 'info'}"><span class="ic">⏳</span><div><b>${esc(po.id)}: ${fi.left} free-storage days left (until ${dLong(fi.end)})</b><span>${n0(fi.remain)} of ${n0(fi.recvU)} units still in stock (${usd(value)} at landed cost). At the last-30-day pace about ${n0(proj)} units will still be there when fees start.</span></div></div>`); }
  const tt = M.lines.filter(l => l.tt && l.ok && (S.platform !== 'amz'));
  if (tt.length) out.push(`<div class="alert info"><span class="ic">★</span><div><b>${new Set(tt.map(l => l.po)).size} Tried &amp; True orders (${n0(sum(tt, l => l.qty))} units)</b><span>Wayfair pays no wholesale for these; only the 4% DDA comes back. Their landed cost + fulfillment is charged to profit as "Tried &amp; True".</span></div></div>`);
  const un = M.pieces.filter(x => x.ok && x.layer === 'Unassigned');
  if (un.length) out.push(`<div class="alert warn"><span class="ic">!</span><div><b>${n0(sum(un, x => x.qty))} units sold beyond the PO quantities on file</b><span>${esc([...new Set(un.map(x => x.part))].join(', '))} — costed at the latest known landed cost. Send the next PO cost sheet to cost these exactly.</span></div></div>`);
  const st = D.incidentStats, ic = (D.incidents && D.incidents.cases) || []; if (st) out.push(`<div class="alert warn" data-goto="quality" style="cursor:pointer"><span class="ic">!</span><div><b>${ic.length} incident &amp; return cases · ${ic.filter(c => c.issue === 'Damaged').length} damaged on arrival · ${usd(sum(ic, c => c.deduction))} deducted</b><span>${esc(ic.filter(c => c.deduction).map(c => c.part + ': ' + c.detail.toLowerCase()).join(' · '))}. Replacement parts shipped ${pct(st.partsShipped)} — open Incidents &amp; Returns for customer comments →</span></div></div>`);
  const d9 = M.P.D9YA; if (d9 && d9.baseListed && d9.baseListed !== d9.base) out.push(`<div class="alert crit"><span class="ic">$</span><div><b>D9YA base cost on Wayfair is $${d9.baseListed} (siblings $${d9.base})</b><span>Orders are paid on a $${d9.base} base, but the listed base cost inflates its Wayfair retail price. Worth correcting in Partner Home.</span></div></div>`);
  const low = (D.wf.inv || []).filter(r => (r[2] || 0) > 0 && (r[2] || 0) <= 1);
  if (low.length) out.push(`<div class="alert warn"><span class="ic">↓</span><div><b>${low.length} SKUs down to 1 unit</b><span>${esc(low.map(r => r[0]).join(', '))}</span></div></div>`);
  return out.join('') || '<div class="empty">No alerts</div>';
}

function viewSales() {
  const [f, t] = range(), [pf, pt] = prevRange(), C = SER();
  const cur = period(f, t), prev = period(pf, pt), a = cur.a, b = prev.a;
  const bad = basePieces({ includeBad: true }).filter(x => !x.ok && inRange(x, f, t));
  const days = daysOf(f, t), dayA = byDay(cur.ps, f, t, ps => agg(ps));
  const grp = (key, fn = x => x[key]) => [...groupBy(cur.ps, fn)].map(([k, ps]) => ({ k, ...agg(ps) }));
  const bySize = grp('size').sort((x, y) => (x.k ?? 999) - (y.k ?? 999));
  const skuRows = grp('part').map(r => { const p = M.P[r.k] || {}; return { ...r, part: r.k, col: p.col, size: p.size, color: p.color, type: p.type, share: a.rev ? r.rev / a.rev : 0, promoPct: r.rev ? r.promo / r.rev : 0 }; });
  const ttL = M.lines.filter(l => l.tt && l.ok && (S.platform === 'all' || l.ch === S.platform) && inRange(l, f, t) && passProd(l.part));
  const ttPs = M.pieces.filter(x => x.tt && x.ok && (S.platform === 'all' || x.ch === S.platform) && inRange(x, f, t) && passProd(x.part));
  const ordRows = basePieces({ includeBad: true, ignoreTT: true }).filter(x => inRange(x, f, t)).map(x => ({ ...x }));
  return `${pageHead('Sales')}
  <div class="grid g-kpi">
    ${kpi('Units Sold', n0(a.units), `${delta(a.units, b.units)} ${vsPrev()}${planNote('unit', a.units, f, t)}`)}
    ${kpi('Orders', n0(a.orders), `${delta(a.orders, b.orders)} ${vsPrev()}`)}
    ${kpi('Revenue', usd(a.rev), `${delta(a.rev, b.rev)} ${vsPrev()}${planNote('rev', a.rev, f, t)}`, 'Wayfair: base cost × units. Amazon: selling price × units (+ shipping charged).')}
    ${kpi('NMV', usd(a.net), `${delta(a.net, b.net)} ${vsPrev()}${planNote('netRev', a.net, f, t)}`, 'Wayfair: wholesale price paid. Amazon: net sales after promotions.')}
    ${kpi('Promotion', usd(a.promo), `${pct(a.rev ? a.promo / a.rev : null, 1)} of revenue · ${delta(a.promo, b.promo, { invert: true })}`, 'Revenue − NMV. Wayfair: promotion funding. Amazon: coupons, Buy X Get Y and other seller-funded rebates.')}
    ${kpi('GMV', usd(a.gmv), `${delta(a.gmv, b.gmv)} ${vsPrev()}`, 'Consumer spend. Wayfair: Revenue × 2 (Wayfair lists at about twice our base cost). Amazon: we are the retailer, so GMV = Revenue (listing price × units).')}
    ${kpi('Avg. Order Value', usd(a.aov), `${delta(a.aov, b.aov)} ${vsPrev()}`, 'Revenue ÷ orders')}
    ${kpi('Returns', n0(cur.a.returnUnits) + '<small>units</small>', `${usd(cur.a.returns)} deducted · ${n0(sum(bad, x => x.qty))} cancelled/rejected`)}
  </div>
  ${card('Units, NMV and marketing cost', `Bars = units sold · line = NMV · dashed = % Mkt fee of revenue · by ${autoGran(f, t)}`, combo(buckets(cur.ps, cur.ad, f, t, autoGran(f, t))), { actions: granBtns(), cls: 'big-chart' })}
  ${S.platform !== 'wf' ? amzTrafficCard(f, t) : ''}
  <div class="grid g-2">
    ${card('By collection', 'Share of revenue', donut(grp('col').map(r => ({ label: r.k, v: r.rev, color: colColor(r.k), extra: [['Units', n0(r.units)], ['Net revenue', usd(r.net)]] })), { fmt: usd, center: usdK(a.rev), sub: 'revenue' }))}
    ${card('By product type', 'Single · Double · Floating · Rolling Cart', donut(grp('type').sort((x, y) => y.rev - x.rev).map(r => ({ label: r.k, v: r.rev, extra: [['Units', n0(r.units)]] })), { fmt: usd, center: n0(a.units), sub: 'units' }))}
    ${card('By size', 'Units sold per vanity width', vbars(bySize.map(r => ({ label: sizeLbl(r.k), v: r.units, tip: tipRows(sizeLbl(r.k), [['Units', n0(r.units)], ['Revenue', usd(r.rev)], ['Type', r.k ? (r.k >= 60 ? 'Double' : r.k <= 30 ? 'Floating · single' : 'Single') : 'Rolling Cart']]) })), { fmt: n0, colors: [C[0]] }))}
    ${card('By color', 'Units sold per finish', hbars(grp('color', x => x.color || 'No color (cart)').sort((x, y) => y.units - x.units).map(r => ({ label: r.k, v: r.units, sub: usd(r.rev), extra: [['Revenue', usd(r.rev)]] })), { fmt: n0 }))}
    ${card('By category', 'Bathroom Vanity · Rolling Cart', donut(grp('cat').map(r => ({ label: r.k, v: r.rev, extra: [['Units', n0(r.units)]] })), { fmt: usd, center: usdK(a.rev), sub: 'revenue' }))}
    ${card('Tried &amp; True (review samples) ' + chOnly('wf'), 'Not counted as sales · Wayfair pays only the 4% DDA back · cost charged to profit', ttL.length ? `<div class="grid g-kpi" style="grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px">
        <div><div class="sub">Orders</div><b style="font-size:22px">${new Set(ttL.map(l => l.po)).size}</b></div><div><div class="sub">Units</div><b style="font-size:22px">${n0(sum(ttL, l => l.qty))}</b></div><div><div class="sub">Net cost</div><b style="font-size:22px">${usd(sum(ttPs, x => x.cogs + x.cg - x.net))}</b></div></div>
        ${table('tt', [{ k: 'date', l: 'Date', f: v => dLong(v) }, { k: 'po', l: 'PO' }, { k: 'part', l: 'SKU' }, { k: 'qty', l: 'Units', num: true }, { k: 'state', l: 'State' }], ttL, { def: { k: 'date', d: 'desc' } })}` : '<div class="empty">No Tried &amp; True orders in this period</div>')}
  </div>
  ${card('SKU performance', 'Click a column to sort', table('skus', [
    { k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'col', l: 'Collection' }, { k: 'size', l: 'Size', f: v => sizeLbl(v), sv: r => r.size || 0 }, { k: 'color', l: 'Color' }, { k: 'type', l: 'Type' },
    { k: 'units', l: 'Units', num: true, f: v => n0(v) }, { k: 'orders', l: 'Orders', num: true, f: v => n0(v) }, { k: 'rev', l: 'Revenue', num: true, f: v => usd(v) }, { k: 'net', l: 'Net Revenue', num: true, f: v => usd(v) }, { k: 'promoPct', l: 'Promo %', num: true, f: v => pct(v, 1) },
    { k: 'share', l: 'Share', num: true, f: v => `${pct(v, 1)}<span class="mini-bar" style="width:${Math.round(v * 60)}px"></span>` }], skuRows, { def: { k: 'rev', d: 'desc' }, foot: { part: 'Total', units: a.units, orders: a.orders, rev: a.rev, net: a.net, promoPct: a.rev ? a.promo / a.rev : 0, share: 1 } }))}
  ${card('Orders', `${n0(new Set(ordRows.map(x => x.po)).size)} orders in this period`, table('orders', [
    { k: 'date', l: 'Date', f: (v, r) => dLong(v) + (r.ts ? ` <span class="sub">${vnTime(r.ts)} GMT+7</span>` : '') }, { k: 'po', l: 'PO', f: (v, r) => `<b>${esc(v)}</b> ${r.tt ? '<span class="tag tt">Tried &amp; True</span>' : ''}${r.country === 'CA' ? ' <span class="tag ca">Canada</span>' : ''}${r.b2b ? ' <span class="tag">B2B</span>' : ''}` },
    { k: 'ch', l: 'Platform', f: v => v === 'wf' ? 'Wayfair' : 'Amazon' }, { k: 'part', l: 'SKU' }, { k: 'qty', l: 'Units', num: true }, { k: 'base', l: 'Base cost', num: true, f: v => usd(v, 2) }, { k: 'price', l: 'Paid', num: true, f: v => usd(v, 2) },
    { k: 'promo', l: 'Promo', num: true, f: (v, r) => r.ok ? pct(r.base ? 1 - r.price / r.base : 0) : '—' }, { k: 'state', l: 'State' }, { k: 'layer', l: 'PO layer' }, { k: 'status', l: 'Status', f: (v, r) => r.ok ? esc(v) : `<span class="tag bad">${esc(v)}</span>` }], ordRows, { def: { k: 'date', d: 'desc' } }))}`;
}

function viewProfit() {
  const [f, t] = range(), [pf, pt] = prevRange(), C = SER(), A = M.A;
  const cur = period(f, t), prev = period(pf, pt), a = cur.a, b = prev.a;
  const steps = [{ label: 'Revenue', v: a.rev, kind: 'total' }, { label: 'Promotion', v: a.promo }, { label: 'DDA 4%', v: a.dda }, { label: 'Fulfillment', v: a.cg }, { label: 'Amazon referral', v: a.amzFee }, { label: 'Amazon plan & account', v: a.amzAccount }, { label: 'Multichannel', v: a.mcf }, { label: 'COGS (landed)', v: a.cogs }, { label: 'Tried & True', v: a.ttCost }, { label: 'Returns', v: a.returns }, { label: 'Incidents', v: a.incidents }, { label: 'Ad spend', v: a.ads }, { label: 'Profit', v: a.profit, kind: 'total' }]
    .filter(s => s.kind || Math.abs(s.v) > 0.005).map(s => ({ ...s, share: a.rev ? s.v / a.rev : null }));
  const dedBy = groupBy(cur.dd.list, d => d.part);
  const parts = new Set([...cur.all.map(x => x.part), ...cur.dd.list.map(d => d.part)]);
  const byPart = [...parts].map(part => { const ps = cur.all.filter(x => x.part === part), g = agg(ps), adsP = cur.ad.byPart[part] || 0, p = M.P[part] || {}, dl = dedBy.get(part) || [];
    const ret = sum(dl.filter(d => d.type === 'Return'), d => d.amount), inc = sum(dl.filter(d => d.type !== 'Return'), d => d.amount), profit = g.gp - ret - inc - adsP;
    return { part, col: p.col, layers: [...new Set(ps.map(x => x.layer))].join(', '), units: g.units, rev: g.rev, promo: g.promo, net: g.net, dda: g.dda, cg: g.cg, amz: g.amzFee + g.mcf, amzRef: g.amzFee, mcf: g.mcf, cgEst: ps.some(x => x.cgEst), cogs: g.cogs, unitCogs: g.units ? g.cogs / g.units : 0, tt: g.ttCost, ret, inc, ads: adsP, mkt: g.promo + adsP, profit, margin: g.rev ? profit / g.rev : null, perUnit: g.units ? profit / g.units : 0 }; });
  const soldParts = new Set(byPart.map(r => r.part)); const idle = sum(Object.entries(cur.ad.byPart).filter(([p]) => !soldParts.has(p) && passProd(p)), ([, v]) => v) + (prodFilterOn() || S.f.po.size ? 0 : cur.ad.unalloc);
  if (idle > 0.5) byPart.push({ part: 'Ads on SKUs with no sales', col: '', layers: '', units: 0, rev: 0, promo: 0, net: 0, dda: 0, cg: 0, cogs: 0, tt: 0, ret: 0, inc: 0, ads: idle, mkt: idle, profit: -idle, margin: null, perUnit: 0, idle: true });
  const byCol = [...groupBy(byPart.filter(r => r.col), r => r.col)].map(([k, rs]) => ({ k, rev: sum(rs, r => r.rev), profit: sum(rs, r => r.profit) }));
  const byType = [...groupBy(byPart.filter(r => r.col), r => (M.P[r.part] || {}).type)].map(([k, rs]) => ({ k, rev: sum(rs, r => r.rev), profit: sum(rs, r => r.profit) }));
  const fifo = []; for (const [part, L] of Object.entries(M.layers)) for (const l of L) if ((!S.f.po.size || S.f.po.has(l.po)) && passProd(part)) fifo.push({ part, po: l.po, recv: l.recv, qty: l.qty, sold: l.qty - l.left, left: l.left, fob: l.fob, sheet: l.sheet, unload: l.unload, cogs: l.cogs, value: l.left * l.cogs, st: l.qty ? (l.qty - l.left) / l.qty : 0 });
  const money = v => usd(v), m2 = v => usd(v, 2), CGa = M.CG.actual || {};
  return `${pageHead('Profit')}
  <div class="grid g-kpi">
    ${kpi('Revenue', usd(a.rev), `${delta(a.rev, b.rev)} ${vsPrev()}${planNote('rev', a.rev, f, t)}`)}
    ${kpi('NMV', usd(a.net), `after ${usd(a.promo)} promotion`, 'Wayfair: wholesale price paid. Amazon: net sales after seller-funded promotions (excl. sales tax, which Amazon collects and remits).')}
    ${kpi('Platform fees', usd(a.platform), [S.platform !== 'amz' ? `DDA 4% ${usd(a.dda)} · fulfillment ${usd(a.cg)}` : '', S.platform !== 'wf' ? `Amazon referral ${usd(a.amzFee)}${a.amzFeeEst > 0.5 ? '*' : ''} · plan ${usd(a.amzAccount)} · Multichannel ${usd(a.mcf)}` : ''].filter(Boolean).join(' · '), 'Wayfair (verified in Partner Home): DDA 4% of wholesale + CastleGate fulfillment per unit. Amazon (SP-API Finances, exact): referral fee 15% + tax on the fee − Amazon referral-fee discount, plus account fees in the period (Professional plan $39.99 + tax/month, coupon & promotion fees). * includes an estimate for orders Amazon has not charged yet.')}
    ${kpi('COGS (landed, FIFO)', usd(a.cogs), `${pct(a.rev ? a.cogs / a.rev : null, 1)} of revenue · FOB ${usd(a.fob)}`, 'PO cost sheet landed cost + CastleGate container unload per unit, consumed first-in-first-out by PO.')}
    ${kpi('Mkt Fee', usd(a.mkt), `${pct(a.mktPct, 1)} of revenue · promo ${usd(a.promo)} + ads ${usd(a.ads)}`, 'Promotion + Ad spend')}
    ${kpi('Returns & incidents', usd(a.returns + a.incidents), `${n0(a.returnUnits)} return${a.returnUnits === 1 ? '' : 's'} · incidents ${usd(a.incidents)} · plan ${usd(target('ret', f, t) || 0)}`, 'Actual Wayfair deductions. Returns are Wayfair-Managed: deduction = wholesale × (1 − 4% DDA) × 75% WMR rate.')}
    ${kpi('Profit', usd(a.profit), `${delta(a.profit, b.profit)} ${vsPrev()}${planNote('profit', a.profit, f, t)}`)}
    ${kpi('Profit Margin', pct(a.margin, 1), `${delta(a.margin, b.margin, { pp: true })} ${vsPrev()}`, 'Profit ÷ Revenue')}
  </div>
  ${S.platform !== 'wf' ? `<div class="grid g-kpi k3">
    ${kpi('Amazon payouts on hold', usd(M.amzCash.deferred, 2), 'Deferred until ~2 weeks after delivery', 'Sum of Amazon transactions with status Deferred (order proceeds after fees).')}
    ${kpi('Amazon released (all time)', usd(M.amzCash.released, 2), 'Net of fees, ads and plan charges', 'Released transactions excluding balance top-ups charged to the card.')}
    ${kpi('Contribution before ads', usd(a.profit + a.ads), `${pct(a.rev ? (a.profit + a.ads) / a.rev : null, 1)} of revenue · break-even TACoS`, 'NMV − platform fees − COGS − T&T − returns. The ad budget this period could carry before profit turns negative.')}
  </div>` : `<div class="grid g-kpi k3">${kpi('Contribution before ads', usd(a.profit + a.ads), `${pct(a.rev ? (a.profit + a.ads) / a.rev : null, 1)} of revenue · break-even TACoS`, 'NMV − platform fees − COGS − T&T − returns.')}</div>`}
  ${card('Revenue to profit', 'Where each dollar of revenue goes in this period — hover for % of revenue', waterfall(steps, { h: 380 }), { cls: 'big-chart' })}
  ${card('Profit by SKU', 'COGS from the PO layer each unit came from · fulfillment from the CastleGate invoice (* = rate of the same carton class, not invoiced yet) · ads from the Wayfair SKU report', table('psku', [
    { k: 'part', l: 'SKU', f: (v, r) => r.idle ? `<i class="sub">${esc(v)}</i>` : skuCell(v) }, { k: 'units', l: 'Units', num: true, f: v => n0(v) }, { k: 'rev', l: 'Revenue', num: true, f: money },
    { k: 'profit', l: 'Profit', num: true, neg: true, f: v => `<b>${usd(v)}</b>` }, { k: 'margin', l: 'Margin', num: true, neg: true, f: v => pct(v, 1) }, { k: 'perUnit', l: 'Profit / unit', num: true, neg: true, f: m2 },
    { k: 'promo', l: 'Promotion', num: true, f: money }, { k: 'net', l: 'NMV', num: true, f: money }, { k: 'dda', l: 'DDA 4%', num: true, f: money }, { k: 'cg', l: 'Fulfillment', num: true, f: (v, r) => usd(v, 2) + (r.cgEst ? '*' : '') }, { k: 'amzRef', l: 'Amazon referral', num: true, f: m2 }, { k: 'mcf', l: 'Multichannel (CastleGate)', num: true, f: m2 },
    { k: 'cogs', l: 'COGS', num: true, f: money }, { k: 'unitCogs', l: 'COGS / unit', num: true, f: m2 }, { k: 'tt', l: 'T&T cost', num: true, f: money }, { k: 'ret', l: 'Returns', num: true, f: money }, { k: 'inc', l: 'Incidents', num: true, f: money }, { k: 'ads', l: 'Ads', num: true, f: money }, { k: 'mkt', l: 'Mkt fee', num: true, f: money }, { k: 'layers', l: 'PO layer' }], byPart,
    { def: { k: 'profit', d: 'desc' }, foot: { part: 'Total', layers: '', units: a.units, rev: a.rev, promo: a.promo, net: a.net, dda: a.dda, cg: a.cg, amz: a.amzFee + a.mcf, amzRef: a.amzFee, mcf: a.mcf, cogs: a.cogs, unitCogs: a.units ? a.cogs / a.units : 0, tt: a.ttCost, ret: a.returns, inc: a.incidents, ads: a.ads, mkt: a.mkt, profit: a.profit, margin: a.margin, perUnit: a.units ? a.profit / a.units : 0 } }))}
  <div class="grid g-2">
    ${card('Profit margin by collection', 'Profit ÷ revenue · red = loss', hbars(byCol.filter(r => r.rev).sort((x, y) => y.profit / y.rev - x.profit / x.rev).map(r => ({ label: r.k, v: r.profit / r.rev, sub: usd(r.profit), color: colColor(r.k), extra: [['Revenue', usd(r.rev)], ['Profit', usd(r.profit)]] })), { fmt: v => pct(v, 1) }))}
    ${card('Profit by product type', '', hbars(byType.sort((x, y) => y.profit - x.profit).map(r => ({ label: r.k, v: r.profit, sub: pct(r.rev ? r.profit / r.rev : null), extra: [['Revenue', usd(r.rev)], ['Margin', pct(r.rev ? r.profit / r.rev : null, 1)]] })), { fmt: usd, color: C[2] }))}
  </div>
  ${unitEconomics(f, t)}
  ${S.platform !== 'wf' ? amzMoneyCard(f, t) : ''}
  ${costAudit()}
  ${cur.dd.list.length ? card('Deductions & refunds', 'Returns and incidents charged back in this period', table('ded', [{ k: 'date', l: 'Date', f: v => dLong(v) }, { k: 'po', l: 'PO' }, { k: 'part', l: 'SKU' }, { k: 'type', l: 'Type', f: v => `<span class="tag ${v === 'Return' ? '' : 'bad'}">${esc(v)}</span>` }, { k: 'reason', l: 'Reason' }, { k: 'amount', l: 'Amount', num: true, f: v => usd(v, 2) }, { k: 'note', l: 'Note' }], cur.dd.list, { def: { k: 'date', d: 'desc' } })) : ''}
  ${card('FIFO cost layers', 'Each PO shipment is a cost layer; units sell from the oldest layer first. All-time.', table('fifo', [
    { k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'po', l: 'PO' }, { k: 'recv', l: 'Received', f: v => dLong(v) }, { k: 'qty', l: 'Qty in', num: true }, { k: 'sold', l: 'Sold', num: true }, { k: 'left', l: 'Remaining', num: true }, { k: 'st', l: 'Sell-through', num: true, f: v => `${pct(v)}<span class="mini-bar" style="width:${Math.round(v * 50)}px"></span>` },
    { k: 'fob', l: 'FOB', num: true, f: m2 }, { k: 'sheet', l: 'Landed (sheet)', num: true, f: m2 }, { k: 'unload', l: 'Unload', num: true, f: m2 }, { k: 'cogs', l: 'COGS / unit', num: true, f: m2 }, { k: 'value', l: 'Stock value', num: true, f: money }], fifo, { def: { k: 'value', d: 'desc' } }))}
  ${card('How each cost is calculated', 'Wayfair rates checked in Partner Home (Nov 13) · Amazon fees read from Seller Central transactions (Nov 23)', `<div class="assump">
      <div><span>Revenue</span><b>Base cost × units</b></div><div><span>NMV (net revenue)</span><b>Wholesale price paid</b></div><div><span>Promotion</span><b>Revenue − NMV</b></div><div><span>GMV</span><b>Revenue × 2</b></div>
      <div><span>DDA (Damage &amp; Defect Allowance)</span><b>${pct(A.dda, 1)} of wholesale paid</b></div><div><span>CastleGate fulfillment</span><b>Per unit by carton class</b></div><div><span>CastleGate storage</span><b>$0 for first 90 days</b></div><div><span>Container unload</span><b>Per unit, in COGS</b></div>
      <div><span>Returns (Wayfair-Managed)</span><b>Paid × (1 − DDA) × ${pct(A.wmr)}</b></div><div><span>Incidents</span><b>Actual deductions</b></div><div><span>Tried &amp; True</span><b>COGS + fulfillment − DDA back</b></div><div><span>Mkt fee</span><b>Promotion + ads</b></div></div>
      <h4 class="assump-h">Amazon (Seller Central · FBM shipped by CastleGate Multichannel) — from the SP-API Finances transactions</h4>
      <div class="assump">
      <div><span>Revenue = GMV</span><b>Item price × units (+ shipping charged)</b></div><div><span>Promotion</span><b>Seller-funded rebates (coupon, Buy X Get Y)</b></div><div><span>NMV (net sales)</span><b>Revenue − Promotion</b></div><div><span>Sales tax</span><b>Excluded (Amazon remits it)</b></div>
      <div><span>Referral fee</span><b>15% of net sales + ~3.4% tax on the fee</b></div><div><span>Referral-fee discount</span><b>Amazon credits back ⅔ of the fee</b></div><div><span>Effective Amazon fee</span><b>${pct(A.amzFeeRate, 1)} of net sales</b></div><div><span>Professional plan</span><b>$39.99 + tax / month</b></div>
      <div><span>Coupon fee</span><b>$5 per coupon + 2.5% of coupon sales</b></div><div><span>Ads (until Ads API)</span><b>Amazon's billed ad charges</b></div><div><span>Refunds</span><b>Actual Amazon refund transactions</b></div><div><span>Multichannel (CastleGate Pick &amp; Ship)</span><b>${A.amzMcf != null ? usd(A.amzMcf, 2) + ' / unit' + (A.amzMcfEst ? ' (rate-card estimate)' : '') : 'Pending first Wayfair invoice'}</b></div></div>
      <p class="note"><b>Amazon, checked in Seller Central on Nov 23, 2026:</b> every Amazon order is shipped from CastleGate Cranbury via Wayfair Multichannel ("Pick &amp; Ship"), so its units come out of the same FIFO cost layers as Wayfair orders. Wayfair bills the Multichannel Pick &amp; Ship (pick + FedEx label on Wayfair's account) on the CastleGate invoice after the month closes. Until that invoice arrives the dashboard uses the CastleGate Rate Card: Standard-Small base $17.05 + $0.20 per lb above the first lb (5C8N ≈ 20 lb carton) = <b>${usd(A.amzMcf || 0, 2)} per unit</b>, before Nov–Dec peak and fuel surcharges. Amazon orders do <b>not</b> pay the Wayfair CastleGate fulfillment fee or DDA, and they never appear in the Wayfair order feed — so nothing is counted twice. Amazon holds order payments ~2 weeks after delivery (deferred) before releasing them.</p>
      <p class="note"><b>Fulfillment per unit (Oct invoice 1695394):</b> ${Object.entries(CGa).map(([k, v]) => `${k} $${v.toFixed(2)}`).join(' · ')}. Storage after day 90 is charged daily from the CastleGate storage rate card — it starts on ${dLong(addDays(M.pos[0] && M.pos[0].recv || M.today, 90))} for the 1st Shipment. No co-op or other platform percentage appears on the CastleGate invoice or in Returns Management.</p>`)}`;
}

// Unit economics per SKU and channel: what one unit really earns, and how much ad spend it can carry
function unitEconomics(f, t) {
  const rows = [];
  for (const ch of (S.platform === 'all' ? ['wf', 'amz'] : [S.platform])) {
    const cp = chanPeriod(ch, f, t);
    for (const [part, ps] of groupBy(cp.all.filter(x => !x.tt), x => x.part)) {
      const g = agg(ps), u = g.units; if (!u) continue; const ads = cp.ad.byPart[part] || 0, contrib = g.gp;
      rows.push({ ch, part, units: u, price: g.rev / u, net: g.net / u, fees: g.platform / u, cogs: g.cogs / u, contrib: contrib / u, cm: g.rev ? contrib / g.rev : null, ads: ads / u, profit: (contrib - ads) / u, beAcos: g.rev ? Math.max(0, contrib) / g.rev : null, tacos: g.rev ? ads / g.rev : null, est: ps.some(x => x.amzFeeEst || x.mcfEst || x.cgEst) });
    }
  }
  if (!rows.length) return '';
  const m2 = v => usd(v, 2), chTag = v => `<span class="tag ${v === 'amz' ? 'tt' : ''}">${v === 'amz' ? 'Amazon' : 'Wayfair'}</span>`;
  return card('Unit economics', 'Per unit sold in the period. Contribution = NMV − platform fees − COGS (before ads). Break-even TACoS = the most ad spend per $ of revenue the SKU can carry before it loses money.', table('unitec', [
    { k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'ch', l: 'Channel', f: chTag }, { k: 'units', l: 'Units', num: true }, { k: 'price', l: 'Revenue / unit', num: true, f: m2 }, { k: 'net', l: 'NMV / unit', num: true, f: m2 },
    { k: 'fees', l: 'Platform fees / unit', num: true, f: (v, r) => m2(v) + (r.est ? '*' : '') }, { k: 'cogs', l: 'COGS / unit', num: true, f: m2 }, { k: 'contrib', l: 'Contribution / unit', num: true, neg: true, f: v => `<b>${m2(v)}</b>` },
    { k: 'cm', l: 'Contribution %', num: true, neg: true, f: v => pct(v, 1) }, { k: 'ads', l: 'Ads / unit', num: true, f: m2 }, { k: 'profit', l: 'Profit / unit', num: true, neg: true, f: m2 },
    { k: 'beAcos', l: 'Break-even TACoS', num: true, f: v => pct(v, 1) }, { k: 'tacos', l: 'Actual TACoS', num: true, f: (v, r) => `<span style="color:${v != null && r.beAcos != null && v > r.beAcos ? 'var(--crit-ink)' : 'inherit'}">${pct(v, 1)}</span>` }], rows, { def: { k: 'units', d: 'desc' } })
    + '<p class="note">* includes an estimated fee (CastleGate rate of the same carton class, Amazon fee on orders not yet posted, or the Multichannel rate-card estimate). Red TACoS = ads cost more than the SKU earns.</p>');
}
// Every cost that can hit a Lignarc order, where it comes from, and how the dashboard avoids counting it twice
function costAudit() {
  const A = M.A, ex = '<span class="tag s st-exact">Exact</span>', rate = '<span class="tag s st-rate">Verified rate</span>', est = '<span class="tag s st-est">Estimate</span>', na = '<span class="tag s st-na">Not applicable</span>', pend = '<span class="tag s st-est">Not yet billed</span>';
  const R = (n, st, p) => `<div class="row"><b>${n}</b>${st}<p>${p}</p></div>`;
  return card('Cost coverage audit', 'Every cost that can hit a Wayfair or Amazon order — source, status, and the double-count guard', `<div class="audit">
    <h4 class="assump-h" style="margin-top:0">Wayfair (CastleGate)</h4>
    ${R('Promotion funding', ex, 'Base cost − wholesale actually paid, per order from the Wayfair order API.')}
    ${R('DDA 4%', rate, 'Damage &amp; Defect Allowance on wholesale paid (Returns Management, Nov 13). Tried &amp; True orders get it back as reimbursement.')}
    ${R('CastleGate fulfillment', rate, 'Per unit by carton class from invoice 1695394; unsold carton classes use the same-class rate (marked *). Wayfair orders only.')}
    ${R('Container unload', ex, 'Per unit from the CastleGate invoice, added to landed COGS (not counted again as a fee).')}
    ${R('Ocean freight / duty', ex, 'Inside the PO landed cost sheet (landed ≈ 2.1× FOB). CastleGate Transportation invoice 1551275 ($8,305) is the same freight, so it is <b>not</b> added again.')}
    ${R('Storage', M.pos.some(p => p.recv && diffDays(p.recv, M.today) > 90) ? est : na, `Free for 90 days. From day 91: $${(A.cgStorage || {})['91-120'] ?? 0.44} → $${(A.cgStorage || {})['121-180'] ?? 0.70} → $${(A.cgStorage || {})['181-270'] ?? 1.05} per cubic foot per month (Rate Card), first charges from ${dLong(addDays((M.pos[0] && M.pos[0].recv) || M.today, 90))}. Shown as a countdown on Inventory; added once invoiced.`)}
    ${R('Returns (WMR) &amp; incidents', ex, 'Actual Wayfair deductions (refund × 96% × 75% for returns; full refund for damage without replacement parts).')}
    ${R('Ads', ex, 'Wayfair Sponsored Products campaign report; per SKU from the SKU report.')}
    ${R('Co-op / marketing allowance', na, 'None on the CastleGate invoice or in Returns Management.')}
    <h4 class="assump-h">Amazon (Seller Central · FBM via Wayfair Multichannel)</h4>
    ${R('Referral fee', ex, `Per order from SP-API Finances: 15% + tax on the fee − Amazon's referral-fee discount (effective ${pct(A.amzFeeRate, 1)}). Orders not posted yet use that rate (marked *).`)}
    ${R('Coupons / Buy X Get Y', ex, 'Rebates per order (Promotion) + coupon/promotion fees when Amazon bills them (account charges).')}
    ${R('Professional plan', ex, '$39.99 + tax per month, on the billing date.')}
    ${R('Ads', (D.amz && D.amz.ads && (D.amz.ads.daily || []).length) ? ex : rate, (D.amz && D.amz.ads && (D.amz.ads.daily || []).length) ? 'Amazon Ads API daily report (billed charges then ignored to avoid double counting).' : 'Billed Sponsored Products charges incl. tax (Ads API pending). Switches to the daily Ads report automatically once connected — billed charges are then ignored.')}
    ${R('Multichannel Pick &amp; Ship', A.amzMcfEst ? est : ex, `Wayfair picks and ships Amazon orders on its FedEx account: ${usd(A.amzMcf || 0, 2)}/unit from the Rate Card until the CastleGate invoice arrives. Replaces both the Wayfair fulfillment fee and the Amazon shipping cost — there is no separate shipping charge.`)}
    ${R('Wayfair fulfillment fee / DDA on Amazon orders', na, 'Not charged: Amazon orders go through Multichannel only and are not in the Wayfair order feed (checked — no overlap).')}
    ${R('Amazon FBA fees, storage, inbound', na, 'FBM — no FBA inventory.')}
    ${R('Refunds, A-to-z, chargebacks, shipping labels', ex, 'Any refund or other charge Amazon posts is picked up automatically from the Finances feed.')}
    ${R('Sales tax', na, 'Collected and remitted by Amazon (marketplace facilitator) — excluded from revenue and costs.')}
    ${R('Payment provider / FX fees', est, 'Fees charged by the bank or payment service that receives Amazon/Wayfair payouts are not visible to the dashboard. Tell me the rate (e.g. 1% on Amazon payouts) to include it.')}
    <h4 class="assump-h">Shared</h4>
    ${R('COGS', ex, 'FIFO by PO across both channels — Amazon units come out of the same CastleGate cost layers, so every unit is costed once.')}
  </div>`);
}
// Amazon Sales & Traffic business report: sessions, page views, conversion, Buy Box
function amzTrafficCard(f, t) {
  const T = D.amz && D.amz.traffic; if (!T || !(T.byDate || []).length) return '';
  const C = SER(), rows = T.byDate.filter(r => r[0] >= f && r[0] <= t); if (!rows.length) return '';
  const [pf, pt] = prevRange(), prevRows = T.byDate.filter(r => r[0] >= pf && r[0] <= pt);
  const tot = rs => { const s = sum(rs, r => r[1]), pv = sum(rs, r => r[2]), u = sum(rs, r => r[3]), sales = sum(rs, r => r[4]), oi = sum(rs, r => r[5]); const bb = rs.filter(r => r[6] != null && r[1]); return { s, pv, u, sales, oi, conv: s ? oi / s : null, ucv: s ? u / s : null, bb: bb.length ? sum(bb, r => r[6] * r[1]) / sum(bb, r => r[1]) / 100 : null }; };
  const a = tot(rows), b = prevRows.length ? tot(prevRows) : null;
  const gran = autoGran(f, t), key = d => gran === 'month' ? d.slice(0, 7) : gran === 'week' ? addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)) : d;
  const lbl = k => gran === 'month' ? mLabel(k) : gran === 'week' ? 'Wk ' + dShort(k) : dShort(k);
  const m = new Map([...new Set(daysOf(f, t).map(key))].map(k => [k, { label: lbl(k), tipLabel: gran === 'week' ? 'Week of ' + dLong(k) : dLong(k), s: 0, pv: 0, u: 0, oi: 0, sales: 0 }]));
  for (const r of rows) { const x = m.get(key(r[0])); if (x) { x.s += r[1]; x.pv += r[2]; x.u += r[3]; x.oi += r[5]; x.sales += r[4]; } }
  const bk = [...m.values()].map(x => ({ ...x, conv: x.s ? x.oi / x.s : null }));
  const chart = combo3(bk, { bar: { k: 's', name: 'Sessions', axis: n0, color: C[1] }, line: { k: 'pv', name: 'Page views', short: 'Views', axis: n0, color: C[3] }, dash: { k: 'conv', name: 'Conversion (orders ÷ sessions)', fmt: v => pct(v, 1), color: C[4], min: 0.02 },
    tip: x => [['Sessions', n0(x.s), C[1]], ['Page views', n0(x.pv), C[3]], ['Orders', n0(x.oi)], ['Units', n0(x.u)], ['Conversion', x.conv == null ? '—' : pct(x.conv, 1), C[4]], ['Ordered sales', usd(x.sales)]] }, { h: 340 });
  const d = (x, y, o) => b ? delta(x, y, o) + ' ' + vsPrev() : '';
  const RK = ((D.amz && D.amz.rank) || []).filter(r => r[1] === 'B0HJQQ3MY4'), last = RK[RK.length - 1];
  const rankStrip = last ? `<div class="grid g-kpi k3">
    ${kpi('Best Seller Rank', last[2] ? '#' + n0(last[2][1]) : '—', last[2] ? esc(last[2][0]) + (last[3] ? ` · #${n0(last[3][1])} in ${esc(last[3][0])}` : '') : '', 'Amazon Catalog API, refreshed every 6 hours. Lower is better.', RK.length > 1 ? { vals: RK.map(r => r[2] ? -r[2][1] : null), color: C[2] } : null)}
    ${kpi('Featured offer price', last[5] != null ? usd(last[5], 2) : '—', last[8] != null ? `lowest offer ${usd(last[8], 2)}` : '', 'Buy Box (featured offer) landed price from the Pricing API.')}
    ${kpi('Sellers on the listing', last[9] != null ? n0(last[9]) : '1', last[9] > 1 ? '<b style="color:var(--crit-ink)">Another seller is on your listing — check for hijackers</b>' : 'Only Lignarc (B2C + Business offer)', 'Distinct sellers with a new offer on B0HJQQ3MY4 (Pricing API). More than one = someone else is selling on your listing.')}
  </div>` : '';
  return `${rankStrip}<div class="grid g-kpi">
    ${kpi('Sessions', n0(a.s), d(a.s, b && b.s), 'Amazon Sales & Traffic report: unique visits to the listing (browser + app).', { vals: bk.map(x => x.s), color: C[1] })}
    ${kpi('Page views', n0(a.pv), d(a.pv, b && b.pv), '', { vals: bk.map(x => x.pv), color: C[3] })}
    ${kpi('Conversion', pct(a.conv, 1), `${b ? delta(a.conv, b.conv, { pp: true }) + ' ' + vsPrev() + ' · ' : ''}unit session ${pct(a.ucv, 1)}`, 'Order items ÷ sessions (Amazon calls units ÷ sessions "Unit Session Percentage").', { vals: bk.map(x => x.conv), color: C[4], dash: true })}
    ${kpi('Featured offer (Buy Box)', pct(a.bb, 1), 'Share of page views where Lignarc won the Buy Box', 'Session-weighted Buy Box percentage.')}
  </div>
  ${card('Amazon traffic & conversion ' + chOnly('amz'), `Bars = sessions · line = page views · dashed = conversion · Amazon Sales & Traffic report (Brand Analytics role), refreshed every sync · by ${gran}`, chart, { cls: 'big-chart' })}`;
}
// Amazon: every order's money flow, straight from the Finances transactions (estimate only until Amazon posts the order)
function amzMoneyCard(f, t) {
  const ls = M.lines.filter(l => l.ch === 'amz' && l.ok && l.date >= f && l.date <= t && passProd(l.part));
  const rows = ls.map(l => { const fo = l.fin, sales = l.price * l.qty + (l.ship || 0), promo = l.promoAmt || 0, net = sales - promo;
    const ref = fo ? fo.feeBase : net * 0.15, tax = fo ? fo.feeTax : null, disc = fo ? fo.feeDisc : null, fee = fo ? ref + tax - disc : net * M.A.amzFeeRate;
    return { po: l.po, date: l.date, part: l.part, qty: l.qty, sales, promo, net, ref, tax, disc, fee, payout: net - fee, status: fo ? (fo.status === 'DEFERRED' ? 'Deferred' : 'Released') : 'Not charged yet', est: !fo }; });
  const svc = M.amzSvc.filter(x => x.date >= f && x.date <= t && x.kind !== 'refund');
  const svcRows = svc.map(x => ({ date: x.date, what: x.kind === 'ads' ? 'Sponsored Products charge' : x.kind === 'subscription' ? 'Professional selling plan' : (x.desc || x.kind), amount: x.amount, detail: x.kind === 'ads' ? `${usd(x.base, 2)} + tax ${usd(x.tax, 2)}` : '' }));
  const m2 = v => v == null ? '—' : usd(v, 2);
  return card('Amazon money flow ' + chOnly('amz'), 'Per order from Seller Central transactions: sales → promotion → referral fee 15% + tax − Amazon discount → payout. Sales tax is collected and remitted by Amazon, so it is excluded.', table('amzflow', [
    { k: 'date', l: 'Date', f: v => dLong(v) }, { k: 'po', l: 'Order' }, { k: 'qty', l: 'Units', num: true }, { k: 'sales', l: 'Sales', num: true, f: m2 }, { k: 'promo', l: 'Promotion', num: true, f: m2 }, { k: 'net', l: 'Net sales', num: true, f: m2 },
    { k: 'ref', l: 'Referral 15%', num: true, f: (v, r) => m2(v) + (r.est ? '*' : '') }, { k: 'tax', l: 'Fee tax', num: true, f: m2 }, { k: 'disc', l: 'Fee discount', num: true, f: m2 }, { k: 'fee', l: 'Amazon fee', num: true, f: (v, r) => `<b>${m2(v)}</b>${r.est ? '*' : ''}` },
    { k: 'payout', l: 'Payout', num: true, f: m2 }, { k: 'status', l: 'Payment', f: v => `<span class="tag ${v === 'Released' ? '' : v === 'Deferred' ? 'tt' : 'bad'}">${esc(v)}</span>` }], rows,
    { def: { k: 'date', d: 'desc' }, foot: { date: '', po: 'Total', qty: sum(rows, r => r.qty), sales: sum(rows, r => r.sales), promo: sum(rows, r => r.promo), net: sum(rows, r => r.net), ref: sum(rows, r => r.ref), tax: null, disc: null, fee: sum(rows, r => r.fee), payout: sum(rows, r => r.payout), status: '' } })
    + (svcRows.length ? `<h4 class="assump-h">Account charges in this period</h4>` + table('amzsvc', [{ k: 'date', l: 'Date', f: v => dLong(v) }, { k: 'what', l: 'Charge' }, { k: 'detail', l: 'Detail' }, { k: 'amount', l: 'Amount', num: true, f: v => usd(v, 2) }], svcRows, { def: { k: 'date', d: 'desc' } }) : '')
    + `<p class="note">* Amazon has not posted this order yet: fee estimated at the ${pct(M.A.amzFeeRate, 1)} effective rate of posted orders. Deferred = Amazon holds the payment until ~2 weeks after delivery.</p>`);
}

function viewCustomers() {
  const [f, t] = range(), [pf, pt] = prevRange(), C = SER();
  const cur = period(f, t), ps = cur.ps, a = cur.a;
  const st = {}; for (const x of ps) { if (!x.state) continue; const k = x.country === 'CA' ? 'CA-' + x.state : x.state; const s = st[k] = st[k] || { code: x.state, country: x.country, units: 0, rev: 0, net: 0, wf: 0, amz: 0, orders: new Set() }; s.units += x.qty; s.rev += x.rev; s.net += x.net; s[x.ch] += x.rev; s.orders.add(x.po); }
  const rows = Object.entries(st).map(([k, s]) => { const info = s.country === 'CA' ? [CA_PROV[s.code] || s.code, 'Canada', '—'] : (STATES[s.code] || [s.code, '', '']); return { k, code: s.code, name: info[0], region: info[1], coast: info[2], country: s.country, units: s.units, rev: s.rev, net: s.net, wf: s.wf, amz: s.amz, orders: s.orders.size, share: a.rev ? s.rev / a.rev : 0 }; });
  const usStats = {}; for (const r of rows) if (r.country !== 'CA') usStats[r.code] = r;
  const coast = [...groupBy(rows, r => r.country === 'CA' ? 'Canada' : r.coast.replace(' (Gulf)', ''))].map(([k, rs]) => ({ label: k, v: sum(rs, r => r.rev), extra: [['Units', n0(sum(rs, r => r.units))], ['States', n0(rs.length)]] }));
  const region = [...groupBy(rows, r => r.region)].map(([k, rs]) => ({ label: k, v: sum(rs, r => r.rev), sub: n0(sum(rs, r => r.units)) + ' u' })).sort((x, y) => y.v - x.v);
  const timed = ps.filter(x => x.hour != null), hours = Array.from({ length: 24 }, (_, h) => timed.filter(x => x.hour === h)), dows = DOW.map((_, i) => timed.filter(x => x.dow === i));
  const ordersOf = arr => new Set(arr.map(x => x.po)).size;
  const peakH = hours.map((h, i) => [ordersOf(h), i]).sort((x, y) => y[0] - x[0])[0];
  const top = rows.filter(r => r.country !== 'CA').sort((x, y) => y.rev - x.rev)[0];
  const share = k => a.rev ? sum(rows.filter(r => r.coast === k), r => r.rev) / a.rev : null;
  const ca = rows.filter(r => r.country === 'CA'), b2b = ps.filter(x => x.b2b);
  if (!US) loadMap();
  // ---- customer portrait (BA view): who buys what, where, when ----
  const regionOf = x => x.country === 'CA' ? 'Canada' : ((STATES[x.state] || [])[1] || 'Unknown'), coastOf = x => x.country === 'CA' ? 'Canada' : (((STATES[x.state] || [])[2] || '').replace(' (Gulf)', '') || 'Inland');
  const orders = [...groupBy(ps, x => x.po)].map(([po, xs]) => ({ po, ch: xs[0].ch, state: xs[0].state, country: xs[0].country, region: regionOf(xs[0]), coast: coastOf(xs[0]), rev: sum(xs, x => x.rev), units: sum(xs, x => x.qty), b2b: xs[0].b2b, hour: xs[0].hour, dow: xs[0].dow }));
  const nOrd = orders.length, aov = nOrd ? sum(orders, o => o.rev) / nOrd : 0, upo = nOrd ? sum(orders, o => o.units) / nOrd : 0;
  const regions = [...new Set(ps.map(regionOf))].filter(r => r !== 'Unknown').sort((x, y) => sum(ps.filter(p => regionOf(p) === y), p => p.rev) - sum(ps.filter(p => regionOf(p) === x), p => p.rev));
  const types = [...new Set(ps.map(x => x.type || 'Other'))], cols = [...new Set(ps.map(x => x.col || 'Other'))], colorOf = x => x.color || 'White & Natural (cart)', colors = [...new Set(ps.map(colorOf))];
  const sizes = [...new Set(ps.map(x => sizeLbl(x.size)))].sort((a, b) => (parseFloat(a) || 999) - (parseFloat(b) || 999));
  const R = (fn) => { const m = {}; for (const x of ps) { const k = fn(x); m[k] = (m[k] || 0) + x.qty; } return m; };
  const by2 = (f1, f2, v = x => x.qty) => { const m = {}; for (const x of ps) { const k = f1(x) + '¦' + f2(x); m[k] = (m[k] || 0) + v(x); } return (a, b) => m[a + '¦' + b] || 0; };
  const topStates = rows.filter(r => r.country !== 'CA').sort((x, y) => y.rev - x.rev).slice(0, 10).map(r => r.code);
  const stCol = by2(x => x.state, x => x.col, x => x.rev), regType = by2(regionOf, x => x.type || 'Other'), regSize = by2(regionOf, x => sizeLbl(x.size)), regColor = by2(regionOf, colorOf), regTypeRev = by2(regionOf, x => x.type || 'Other', x => x.rev), regSizeRev = by2(regionOf, x => sizeLbl(x.size), x => x.rev);
  const hd = by2(x => x.dow, x => x.hour, () => 1);
  const bands = [[0, 100, '< $100'], [100, 300, '$100–300'], [300, 600, '$300–600'], [600, 1000, '$600–1k'], [1000, 1e9, '$1k+']];
  const bandRows = bands.map(([lo, hi, l]) => ({ label: l, v: orders.filter(o => o.rev >= lo && o.rev < hi).length, extra: [['Revenue', usd(sum(orders.filter(o => o.rev >= lo && o.rev < hi), o => o.rev))]] }));
  const chStats = ch => { const os = orders.filter(o => o.ch === ch), xs = ps.filter(x => x.ch === ch); if (!os.length) return null; const topP = [...groupBy(xs, x => x.part)].sort((a, b) => sum(b[1], x => x.qty) - sum(a[1], x => x.qty))[0];
    const topS = [...groupBy(os, o => o.state)].filter(([k]) => k).sort((a, b) => sum(b[1], o => o.rev) - sum(a[1], o => o.rev))[0];
    return { orders: os.length, aov: sum(os, o => o.rev) / os.length, upo: sum(os, o => o.units) / os.length, b2b: os.filter(o => o.b2b).length / os.length, topP: topP ? topP[0] : '—', topS: topS ? topS[0] : '—', east: sum(os.filter(o => o.coast === 'East Coast'), o => o.rev) / (sum(os, o => o.rev) || 1) }; };
  const cW = chStats('wf'), cA = chStats('amz');
  // auto insights
  const ins = [];
  const t5 = rows.filter(r => r.country !== 'CA').sort((x, y) => y.rev - x.rev).slice(0, 5);
  if (t5.length) ins.push(`<b>${pct(sum(t5, r => r.rev) / (a.rev || 1))}</b> of revenue comes from 5 states (${t5.map(r => r.code).join(', ')}) — ${t5[0].name} alone is ${pct(t5[0].share)}.`);
  const ec = share('East Coast'), wc = share('West Coast'); if (ec != null) ins.push(`East Coast buyers bring <b>${pct(ec)}</b> of revenue vs <b>${pct(wc)}</b> from the West Coast${ec > 0.4 ? ' — CastleGate Cranbury (NJ) is well placed for them' : ''}.`);
  for (const rg of regions.slice(0, 3)) { const tp = types.map(t => [t, regTypeRev(rg, t)]).sort((x, y) => y[1] - x[1])[0], sz = sizes.map(z => [z, regSizeRev(rg, z)]).sort((x, y) => y[1] - x[1])[0], tot = sum(types, t => regTypeRev(rg, t)); if (tp && tp[1]) ins.push(`<b>${esc(rg)}</b>: ${esc(tp[0])} brings ${pct(tp[1] / tot)} of the region's revenue; best-selling size by revenue ${esc(sz[0])} (${usd(sz[1])}).`); }
  const bigShare = sum(orders.filter(o => o.rev >= 600), o => o.rev) / (a.rev || 1); ins.push(`Orders of $600+ are ${pct(orders.filter(o => o.rev >= 600).length / (nOrd || 1))} of orders but <b>${pct(bigShare)}</b> of revenue — double vanities drive the business.`);
  if (cW && cA) ins.push(`Amazon buyers spend <b>${usd(cA.aov)}</b> per order vs <b>${usd(cW.aov)}</b> on Wayfair; Amazon top state ${esc(cA.topS)}, Wayfair top state ${esc(cW.topS)}.`);
  const pk = [...groupBy(orders.filter(o => o.dow != null), o => o.dow)].sort((x, y) => y[1].length - x[1].length)[0]; if (pk) ins.push(`Busiest day: <b>${DOW[pk[0]]}</b>${peakH && peakH[0] ? `, busiest hour ${String(peakH[1]).padStart(2, '0')}:00 ET` : ''} — schedule promotions and ad budget around it.`);
  return `${pageHead('Customers')}
  <div class="grid g-kpi k3">
    ${kpi('States reached', n0(Object.keys(usStats).length) + '<small>/ 50</small>', ca.length ? `+ ${ca.length} Canadian provinces` : 'US only')}
    ${kpi('Top state', top ? esc(top.code) : '—', top ? `${esc(top.name)} · ${usd(top.rev)}` : '')}
    ${kpi('East Coast share', pct(share('East Coast')), 'of revenue')}
    ${kpi('West Coast share', pct(share('West Coast')), 'of revenue')}
    ${kpi('Peak order hour', peakH && peakH[0] ? `${String(peakH[1]).padStart(2, '0')}:00<small>ET</small>` : '—', timed.length ? `${n0(peakH[0])} orders in that hour` : 'needs order timestamps')}
    ${kpi('B2B orders', n0(ordersOf(b2b)), `${pct(a.rev ? sum(b2b, x => x.rev) / a.rev : null)} of revenue · Wayfair Professional + Amazon Business`)}
  </div>
  <section class="card glass insights"><div class="card-head"><div><h3>Customer insights</h3><p class="sub">Generated from the orders in the selected period and filters</p></div></div><ul>${ins.map(t => `<li>${t}</li>`).join('')}</ul></section>
  <div class="grid g-kpi">
    ${kpi('Orders (buyers)', n0(nOrd), `${n0(a.units)} units · ${nf1.format(upo)} units / order`, 'Marketplaces do not share buyer identities, so each order = one buyer.')}
    ${kpi('Avg. order value', usd(aov), cW && cA ? `Wayfair ${usd(cW.aov)} · Amazon ${usd(cA.aov)}` : '')}
    ${kpi('Top-5 state share', pct(t5.length ? sum(t5, r => r.rev) / (a.rev || 1) : null), t5.map(r => r.code).join(' · '))}
    ${kpi('$600+ orders', pct(nOrd ? orders.filter(o => o.rev >= 600).length / nOrd : null), `${pct(bigShare)} of revenue`)}
  </div>
  ${card('Where customers buy', 'Revenue by US state — darker = more revenue · hover a state for units and revenue', usMap(usStats))}
  <div class="grid g-21">
    ${card('States ranked', 'Region = US Census region · Coast = Atlantic (East) or Pacific (West) coastline', table('states', [
      { k: 'name', l: 'State', f: (v, r) => `<b>${esc(v)}</b> <span class="sub">${esc(r.code)}</span>` }, { k: 'region', l: 'Region' }, { k: 'coast', l: 'Coast', f: v => v === 'East Coast' || v === 'West Coast' ? `<span class="tag">${esc(v)}</span>` : esc(v) },
      { k: 'orders', l: 'Orders', num: true }, { k: 'units', l: 'Units', num: true }, { k: 'rev', l: 'Revenue', num: true, f: v => usd(v) }, ...(S.platform === 'all' ? [{ k: 'wf', l: 'Wayfair', num: true, f: v => v ? usd(v) : '—' }, { k: 'amz', l: 'Amazon', num: true, f: v => v ? usd(v) : '—' }] : []), { k: 'share', l: 'Share', num: true, f: v => `${pct(v, 1)}<span class="mini-bar" style="width:${Math.round(v * 80)}px"></span>` }], rows, { def: { k: 'rev', d: 'desc' } }))}
    <div class="grid">
      ${card('By coast', 'Share of revenue', donut(coast.sort((x, y) => y.v - x.v), { fmt: usd, center: usdK(a.rev), sub: 'revenue' }))}
      ${card('By region', '', hbars(region, { fmt: usd }))}
    </div>
  </div>
  <h2 class="sec-title">What customers buy, by region</h2>
  <div class="grid g-2">
    ${card('Product type by region', 'Units · share of each region', stack100(regions, types, (g, c) => regType(g, c)))}
    ${card('Size by region', 'Units', heatmap(regions, sizes, (r, c) => regSize(r, c), { color: 0 }))}
  </div>
  <div class="grid g-2">
    ${card('Collection by top state', 'Revenue · top 10 states', heatmap(topStates, cols, (r, c) => stCol(r, c), { fmt: usdK, rowLabel: k => k + ' · ' + ((STATES[k] || [])[0] || ''), color: 2 }))}
    ${card('Color by region', 'Units', heatmap(regions, colors, (r, c) => regColor(r, c), { color: 3 }))}
  </div>
  <div class="grid g-2">
    ${card('Order value bands', 'Number of orders by order value', hbars(bandRows, { fmt: n0 }))}
    ${cW || cA ? card('Wayfair vs Amazon buyers', '', `<div class="tbl-wrap"><table class="pnl-tbl"><thead><tr><th></th><th class="num">Wayfair</th><th class="num">Amazon</th></tr></thead><tbody>
      ${[['Orders', o => n0(o.orders)], ['Avg. order value', o => usd(o.aov)], ['Units / order', o => nf1.format(o.upo)], ['Top state', o => esc(o.topS)], ['Top SKU', o => esc(o.topP)], ['East Coast share', o => pct(o.east)], ['B2B share', o => pct(o.b2b)]].map(([l, f]) => `<tr><td>${l}</td><td class="num">${cW ? f(cW) : '—'}</td><td class="num">${cA ? f(cA) : '—'}</td></tr>`).join('')}</tbody></table></div>`) : ''}
  </div>
  ${(() => { const HR = Array.from({ length: 24 }, (_, h) => h), byH = HR.map(h => orders.filter(o => o.hour === h)), cnt = byH.map(x => x.length), mxC = Math.max(...cnt, 1), C = SER();
    const win = HR.map(h => ({ h, n: cnt[h] + cnt[(h + 1) % 24] + cnt[(h + 2) % 24] })).sort((x, y) => y.n - x.n)[0], tot = sum(cnt);
    const sumRow = `<tr class="hm-sum"><td><b>${L('Total', 'Tổng')}</b></td>${HR.map(h => `<td class="num${cnt[h] === mxC ? ' peak' : ''}"><b>${cnt[h] || '·'}</b></td>`).join('')}<td class="num"><b>${n0(tot)}</b></td></tr>`;
    const hm = heatmap([0, 1, 2, 3, 4, 5, 6].filter(d => orders.some(o => o.dow === d)), HR, (d, h) => hd(d, h), { rowLabel: d => DOW[d], colLabel: h => String(h), color: 4 }).replace('</tbody>', sumRow + '</tbody>');
    const chart = vbars(HR.map(h => ({ label: String(h), v: cnt[h], tip: tipRows(`${h}:00–${h}:59 PT`, [['Orders', n0(cnt[h])], ['Share', pct(tot ? cnt[h] / tot : 0)], ['Revenue', usd(sum(byH[h], o => o.rev || 0))]]) })), { w: CW('full'), h: 240, colors: HR.map(h => cnt[h] >= mxC * 0.7 && cnt[h] ? C[0] : `color-mix(in srgb, ${C[0]} 35%, transparent)`) });
    const note = tot ? NT('p', L(`Best 3-hour window: <b>${win.h}:00–${(win.h + 3) % 24}:00 PT</b> (${win.n} orders, ${pct(win.n / tot)}). Schedule ad budget boosts, price changes and deal starts just before it.`, `Khung 3 giờ bán tốt nhất: <b>${win.h}:00–${(win.h + 3) % 24}:00 giờ LA</b> (${win.n} đơn, ${pct(win.n / tot)}). Nên tăng ngân sách ads, đổi giá và mở deal ngay trước khung này.`), 'sub hm-note') : '';
    return card('When customers order', L('Orders by day and hour · US Pacific time (LA) · last row = total per hour', 'Số đơn theo thứ và giờ · giờ LA (PT) · hàng cuối = tổng theo giờ'), hm) + card(L('Orders by hour', 'Số đơn theo giờ'), L('All days · darker = peak hours (≥70% of the busiest hour)', 'Cộng tất cả các ngày · cột đậm = giờ cao điểm (≥70% giờ đông nhất)'), chart + note); })()}
  ${reviewsSection()}
  </div>`;
}

// Ratings & reviews (Wayfair + Amazon) and Wayfair listing conversion
function reviewsSection() {
  const R = D.reviews; if (!R) return '';
  const C = SER(), plat = S.platform, Ls = Object.values(R.listings || {}).filter(l => (plat === 'all' || l.ch === plat) && (l.parts || []).some(passProd));
  const items = (R.items || []).filter(r => (plat === 'all' || r.ch === plat) && (!(r.parts || []).length || r.parts.some(passProd)));
  const rated = Ls.filter(l => l.count > 0), nRev = sum(Ls, l => l.count), avg = nRev ? sum(rated, l => l.rating * l.count) / nRev : null;
  const ch = v => `<span class="tag ${v === 'amz' ? 'tt' : ''}">${v === 'amz' ? 'Amazon' : 'Wayfair'}</span>`;
  const stars = n => `<span class="stars" aria-label="${n} out of 5">${'★'.repeat(Math.round(n))}<i>${'★'.repeat(5 - Math.round(n))}</i></span>`;
  const soldBy = {}; for (const x of M.pieces) if (x.ok && !x.tt) soldBy[x.ch + ':' + x.part] = (soldBy[x.ch + ':' + x.part] || 0) + x.qty;
  const rows = Ls.map(l => ({ ...l, sold: sum(l.parts || [], p => soldBy[l.ch + ':' + p] || 0) })).map(l => ({ ...l, revRate: l.sold ? l.count / l.sold : null }));
  const pm = D.wfPm, pmRows = pm && plat !== 'amz' ? pm.rows.filter(r => passProd(r[0])).map(r => ({ part: r[0], rev: r[1], conv: r[2] })) : [];
  return `<h2 class="sec-title">Ratings &amp; reviews</h2>
  <div class="grid g-kpi">
    ${kpi('Average rating', avg != null ? nf1.format(avg) + '<small>/ 5</small>' : '—', `${n0(rated.length)} of ${n0(Ls.length)} listings rated`)}
    ${kpi('Reviews', n0(nRev), `${n0(items.filter(r => r.incentivized).length)} incentivized (Tried & True / Vine)`, 'Count of published reviews across Wayfair and Amazon listings.')}
    ${kpi('Review rate', pct(sum(rows, r => r.sold) ? nRev / sum(rows, r => r.sold) : null, 1), 'Reviews ÷ units sold (all time)', 'How many buyers leave a review — a typical rate is 1–3%.')}
    ${kpi('Low ratings (≤3★)', n0(items.filter(r => r.rating <= 3).length), items.some(r => r.rating <= 3) ? 'Read them below' : 'None so far')}
  </div>
  <div class="grid g-21">
    ${card('Listings', `Checked ${dLong(R.asOf)} · refreshed every Thursday`, table('revlist', [{ k: 'name', l: 'Listing', f: (v, r) => `<div class="sku"><div><b class="trunc" title="${esc(v)}">${esc(v)}</b><small>${esc(r.listing)}</small></div></div>` }, { k: 'ch', l: 'Channel', f: ch },
      { k: 'rating', l: 'Rating', num: true, f: v => v != null ? `${nf1.format(v)} ${stars(v)}` : '<span class="sub">no reviews</span>' }, { k: 'count', l: 'Reviews', num: true }, { k: 'sold', l: 'Units sold', num: true }, { k: 'revRate', l: 'Review rate', num: true, f: v => pct(v, 1) },
      { k: 'url', l: '', nosort: true, f: v => v ? `<a href="${esc(v)}" target="_blank" rel="noopener">Open ↗</a>` : '' }], rows, { def: { k: 'sold', d: 'desc' } }))}
    ${card('What customers wrote', items.length ? '' : 'No written reviews yet', items.length ? `<div class="reviews">${items.sort((x, y) => y.date.localeCompare(x.date)).map(r => `<article class="review">
        <header>${stars(r.rating)} ${ch(r.ch)} ${r.incentivized ? '<span class="tag tt">Incentivized</span>' : ''}<span class="sub">${dLong(r.date)}${r.state ? ' · ' + esc(r.state) : ''}</span></header>
        <div class="sub">${esc(((R.listings[r.ch + ':' + r.listing] || {}).name) || r.listing)}${r.variant ? ' · ' + esc(r.variant) : ''}${r.photos ? ` · ${r.photos} photos` : ''}</div>
        ${r.title ? `<h4>${esc(r.title)}</h4>` : ''}<blockquote data-notr>“${esc(r.text)}”</blockquote></article>`).join('')}</div>` : '<div class="empty">Amazon B0HJQQ3MY4 has 0 reviews; Wayfair has 1 so far.</div>')}
  </div>
  ${pmRows.length ? card('Wayfair listing conversion ' + chOnly('wf'), `Partner Home Product Management · ${esc(pm.window)} · checked ${dLong(pm.asOf)}`, table('pmconv', [{ k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'rev', l: 'Revenue (90d)', num: true, f: v => v == null ? '—' : usd(v) },
      { k: 'conv', l: 'Conversion rate', num: true, f: v => v == null ? '—' : `${pct(v, 1)}<span class="mini-bar" style="width:${Math.round(Math.min(1, v / 0.035) * 60)}px"></span>` }], pmRows, { def: { k: 'rev', d: 'desc' } })) : ''}`;
}

// ================= Advertising: performance model (both channels) =================
// Amazon: Ads API v3 reports (campaign, placement, targeting, search term, advertised product) + entity snapshot.
// Wayfair: Advertising API campaign / listing / class-rank reports. Wayfair has no keyword or search-term report for WSP.
const AD0 = () => ({ impr: 0, clicks: 0, spend: 0, sales: 0, orders: 0, units: 0 });
const adAdd = (o, impr, clicks, spend, sales, orders, units) => { o.impr += +impr || 0; o.clicks += +clicks || 0; o.spend += +spend || 0; o.sales += +sales || 0; o.orders += +orders || 0; o.units += +units || 0; return o; };
const adR = o => Object.assign(o, { ctr: o.impr ? o.clicks / o.impr : null, cpc: o.clicks ? o.spend / o.clicks : null, cvr: o.clicks ? o.orders / o.clicks : null, cpa: o.orders ? o.spend / o.orders : null, roas: o.spend ? o.sales / o.spend : null, acos: o.sales ? o.spend / o.sales : null, aov: o.orders ? o.sales / o.orders : null });
const DOWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dowOf = d => new Date(d + 'T12:00:00Z').getUTCDay();
const PLC = { 'Top of Search on-Amazon': 'Top of search', 'Detail Page on-Amazon': 'Product pages', 'Other on-Amazon': 'Rest of search', 'Off Amazon': 'Off Amazon', 'Amazon Business': 'Amazon Business' };
const shortCamp = s => String(s || '').replace(/^VES \| SP \| /, '').replace(/ \| 20\d\d-\d\d/, '');
const isAsin = s => /^b0[a-z0-9]{8}$/i.test(String(s).trim());
const tgtLabel = s => String(s || '').replace(/^asin="?([^"]+)"?$/i, 'ASIN $1').replace(/^asin-expanded="?([^"]+)"?$/i, 'ASIN+ $1').replace(/^category="?([^"]+)"?.*$/i, 'Category $1');
function adsModel(f, t) {
  const chs = S.platform === 'all' ? ['wf', 'amz'] : [S.platform], A = (D.amz && D.amz.ads) || {}, W = D.wf || {};
  const inR = d => d >= f && d <= t, pm = promoModel(), out = { chs, f, t, ch: {}, camps: [], tg: [], st: [], pl: new Map(), prod: [], dow: { wf: DOWS.map(AD0), amz: DOWS.map(AD0) }, daily: new Map(), b2b: { pro: AD0(), con: AD0() }, ws: 0, notes: [] };
  for (const ch of chs) out.ch[ch] = AD0();
  const day = (d, ch) => { const x = out.daily.get(d) || { wf: AD0(), amz: AD0() }; out.daily.set(d, x); return x[ch]; };
  // ---- break-even: contribution per unit before ads (FIFO landed cost, platform fees) ÷ the price the channel reports ad sales at
  const be = {}; // part -> {ch, contrib, price, acos}
  const econOf = (ch, part) => { const e = pm.econ(ch, part); if (!e) return null; const c = e.at(0), price = ch === 'wf' ? (e.retail || e.list * 2) : e.list; return { contrib: c, price, acos: price ? Math.max(0, c) / price : null, wsAcos: ch === 'wf' && e.list ? Math.max(0, c) / e.list : null, list: e.list }; };
  // ---- Wayfair
  if (chs.includes('wf')) {
    const meta = new Map(((W.ads && W.ads.camps) || []).map(c => [c[0], c])), cm = new Map(), capDays = {};
    for (const r of (W.ads && W.ads.daily) || []) { if (!inR(r[1])) continue;
      const c = cm.get(r[0]) || { ch: 'wf', id: r[0], ...AD0(), days: new Set(), ws: 0 }; adAdd(c, r[2], r[3], r[4], r[6], r[7], r[5]); c.ws += r[8] || 0; c.days.add(r[1]); cm.set(r[0], c);
      adAdd(out.ch.wf, r[2], r[3], r[4], r[6], r[7], r[5]); adAdd(day(r[1], 'wf'), r[2], r[3], r[4], r[6], r[7], r[5]); adAdd(out.dow.wf[dowOf(r[1])], r[2], r[3], r[4], r[6], r[7], r[5]); out.ws += r[8] || 0;
      if (r.length > 9) { adAdd(out.b2b.pro, r[9], r[10], r[11], r[12], r[13], 0); adAdd(out.b2b.con, r[2] - r[9], r[3] - r[10], r[4] - r[11], r[6] - r[12], r[7] - r[13], 0); out.b2bOk = true; }
      const m = meta.get(r[0]) || []; if (m[5] && r[4] >= m[5] * 0.95) capDays[r[0]] = (capDays[r[0]] || 0) + 1; }
    for (const c of cm.values()) { const m = meta.get(c.id) || []; out.camps.push(adR({ ...c, name: m[1] || c.id, state: m[2], start: m[3], budget: m[5], type: m[8] || (/key/i.test(m[1]) ? 'Keyword Targeting' : 'Product Targeting'), strategy: m[7], nDays: c.days.size, capDays: capDays[c.id] || 0, util: m[5] && c.days.size ? c.spend / c.days.size / m[5] : null })); }
    // listings (Wayfair SKU report) — filtered by product filters through their child SKUs
    const L = new Map(), rank = new Map(), bids = new Map();
    for (const r of W.adsRank || []) { const x = rank.get(r[1]) || []; x.push(r); rank.set(r[1], x); }
    for (const b of W.adsBids || []) { const x = bids.get(b[0]) || []; x.push(b); bids.set(b[0], x); }
    for (const r of W.adsSku || []) { if (!inR(r[0])) continue; const kids = M.listingParts[r[1]] || []; if (kids.length && !kids.some(passProd)) continue;
      const x = L.get(r[1]) || { ch: 'wf', id: r[1], ...AD0(), ws: 0 }; adAdd(x, r[2], r[3], r[4], r[5], r[6], r[7]); x.ws += r[8] || 0; L.set(r[1], x); }
    const cp = chanPeriod('wf', f, t), sold = groupBy(cp.all.filter(x => !x.tt), x => x.part);
    for (const x of L.values()) { const kids = M.listingParts[x.id] || [], P = M.P[kids[0]] || {};
      const g = agg(kids.flatMap(k => sold.get(k) || [])), ec = kids.map(k => econOf('wf', k)).filter(Boolean);
      const stock = sum(kids, k => (pm.inv[k] || {}).onHand || 0), v30 = sum(kids, k => pm.v30[k] || 0), rk = (rank.get(x.id) || []).filter(r => r[3]).sort((a, b) => a[0].localeCompare(b[0]));
      const rkIn = rk.filter(r => inR(r[0])), r0 = rkIn[0], r1 = rkIn[rkIn.length - 1];
      out.prod.push(adR({ ...x, name: (P.name || x.id).replace(/ with .*/i, ''), kids, col: P.col, units: g.units, rev: g.rev, gp: g.gp, adShare: g.units ? Math.min(1, x.orders / g.units) : null, tacos: g.rev ? x.spend / g.rev : null, profit: g.gp - x.spend,
        be: ec.length ? sum(ec, e => e.acos) / ec.length : null, wsBe: ec.length && sum(ec, e => e.contrib) > 0 ? sum(ec, e => e.list) / sum(ec, e => Math.max(0.01, e.contrib)) : null, beCpa: ec.length ? sum(ec, e => e.contrib) / ec.length : null, wsRoas: x.spend ? x.ws / x.spend : null, stock, cover: v30 ? stock / (v30 / 30) : (stock ? Infinity : 0),
        rank: r1 ? r1[3] : null, rank0: r0 ? r0[3] : null, cls: r1 ? r1[2] : null, rankSeries: rkIn.map(r => r[3]), bid: (bids.get(x.id) || []).map(b => b[2]).filter(Boolean), active: (bids.get(x.id) || []).some(b => /active/i.test(b[3])) })); }
    // listings never advertised but in stock
    out.wfIdle = Object.keys(M.listingParts).filter(lid => /^LGFA/.test(lid) && !L.has(lid) && (M.listingParts[lid] || []).some(passProd) && sum(M.listingParts[lid], k => (pm.inv[k] || {}).onHand || 0) > 0);
    out.lxc = []; for (const r of W.adsSkuCamp || []) if (inR(r[0])) out.lxc.push(r);
  }
  // ---- Amazon
  if (chs.includes('amz') && passProd('5C8N')) {
    const ent = A.ent || {}, meta = new Map((ent.camps || []).map(c => [c.id, c])), cm = new Map();
    if ((A.cd || []).length) {
      for (const r of A.cd) { if (!inR(r[0])) continue; const c = cm.get(r[1]) || { ch: 'amz', id: r[1], ...AD0(), days: new Set(), tosW: 0, tosI: 0, same: 0, capD: 0 };
        adAdd(c, r[2], r[3], r[4], r[5], r[6], r[7]); c.same += r[8] || 0; if (r[9] != null) { c.tosW += r[9] * r[2]; c.tosI += r[2]; } c.days.add(r[0]); const m = meta.get(r[1]); if (m && m.budget && r[4] >= m.budget * 0.95) c.capD++; cm.set(r[1], c);
        adAdd(out.ch.amz, r[2], r[3], r[4], r[5], r[6], r[7]); adAdd(day(r[0], 'amz'), r[2], r[3], r[4], r[5], r[6], r[7]); adAdd(out.dow.amz[dowOf(r[0])], r[2], r[3], r[4], r[5], r[6], r[7]); }
    } else {
      // first sync before the detailed reports: totals only
      for (const r of A.daily || []) { if (!inR(r[0])) continue; adAdd(out.ch.amz, r[1], r[2], r[3], r[4], r[5], 0); adAdd(day(r[0], 'amz'), r[1], r[2], r[3], r[4], r[5], 0); adAdd(out.dow.amz[dowOf(r[0])], r[1], r[2], r[3], r[4], r[5], 0); }
      for (const c of [...new Map((A.camps || []).map(c => [String(c[0]), c])).values()]) cm.set(String(c[0]), { ch: 'amz', id: String(c[0]), ...adAdd(AD0(), c[6], c[7], c[8], c[9], c[10], c[10]), days: new Set(), tosW: 0, tosI: 0, capD: 0, legacy: true, lname: c[1], lstate: c[2], lserv: c[3], lstart: c[4], lbudget: c[5] });
      out.notes.push('Amazon keyword, search-term, placement and product reports arrive with the next Ads sync.');
    }
    const usage = ent.usage || {}, brec = ent.budgetRec || {};
    for (const c of cm.values()) { const m = meta.get(c.id) || { name: c.lname, state: c.lstate, serving: c.lserv, start: c.lstart, budget: c.lbudget, targeting: /\bAUTO\b/.test(c.lname || '') ? 'AUTO' : 'MANUAL' }; out.camps.push(adR({ ...c, name: m.name || c.id, state: m.state, serving: m.serving, start: m.start, budget: m.budget, type: m.targeting === 'AUTO' ? 'Auto' : 'Manual', strategy: m.strategy, top: m.top, ppAdj: m.pp, nDays: c.days.size, capDays: c.capD, util: m.budget && c.days.size ? c.spend / c.days.size / m.budget : null, tos: c.tosI ? c.tosW / c.tosI : null, usage: (usage[c.id] || [])[0], rec: brec[c.id] })); }
    for (const m of ent.camps || []) if (!cm.has(m.id) && m.state === 'ENABLED') out.camps.push(adR({ ch: 'amz', id: m.id, ...AD0(), name: m.name, state: m.state, serving: m.serving, start: m.start, budget: m.budget, type: m.targeting === 'AUTO' ? 'Auto' : 'Manual', nDays: 0, capDays: 0, usage: (usage[m.id] || [])[0], rec: brec[m.id] }));
    const cname = id => (meta.get(id) || {}).name || id;
    // placements
    for (const r of A.pl || []) { if (!inR(r[0])) continue; const k = PLC[r[2]] || r[2], x = out.pl.get(k) || AD0(); adAdd(x, r[3], r[4], r[5], r[6], r[7], r[8]); out.pl.set(k, x); }
    // targets (keywords, ASIN / category targets, auto groups)
    const kwE = new Map((ent.kws || []).map(k => [k[0], k])), tgE = new Map((ent.tgts || []).map(k => [k[0], k])), br = ent.bidRec || {}, TG = new Map();
    for (const r of A.tg || []) { if (!inR(r[0])) continue; const k = r[1] + '|' + r[3], x = TG.get(k) || { ch: 'amz', id: r[3], cid: r[1], camp: cname(r[1]), text: r[4], match: r[5], kt: r[6], ...AD0(), tosW: 0, tosI: 0, rbid: null, last: '' };
      adAdd(x, r[7], r[8], r[9], r[10], r[11], r[12]); if (r[13] != null) { x.tosW += r[13] * r[7]; x.tosI += r[7]; } if (r[0] >= x.last && r[14] != null) { x.rbid = r[14]; x.last = r[0]; } TG.set(k, x); }
    for (const x of TG.values()) { const e = kwE.get(x.id) || tgE.get(x.id); out.tg.push(adR({ ...x, label: x.kt === 'TARGETING_EXPRESSION' || x.kt === 'TARGETING_EXPRESSION_PREDEFINED' ? tgtLabel(x.text) : x.text, kind: kwE.has(x.id) ? 'Keyword' : x.kt === 'TARGETING_EXPRESSION_PREDEFINED' ? 'Auto group' : 'Product target', state: e ? (kwE.has(x.id) ? e[5] : e[4]) : '', bid: e ? (kwE.has(x.id) ? e[6] : e[5]) : x.rbid, rec: br[x.id] || null, tos: x.tosI ? x.tosW / x.tosI : null })); }
    // search terms
    const exact = new Set((ent.kws || []).filter(k => k[4] === 'EXACT' && k[5] === 'ENABLED').map(k => k[3].toLowerCase()));
    const negs = new Set((ent.neg || []).map(n => n[2])), ST = new Map();
    for (const r of A.st || []) { if (!inR(r[0])) continue; const x = ST.get(r[6]) || { ch: 'amz', term: r[6], ...AD0(), src: new Map() }; adAdd(x, r[7], r[8], r[9], r[10], r[11], r[12]); const sk = cname(r[1]) + ' › ' + (r[5] === 'TARGETING_EXPRESSION_PREDEFINED' ? r[4] : (r[5] || '').toLowerCase() + ' "' + tgtLabel(r[4]) + '"'); x.src.set(sk, (x.src.get(sk) || 0) + r[9]); ST.set(r[6], x); }
    for (const x of ST.values()) out.st.push(adR({ ...x, asin: isAsin(x.term), isExact: exact.has(x.term), isNeg: [...negs].some(n => n && x.term.includes(n)), srcTxt: (() => { const L = [...x.src.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => shortCamp(k)); return L.slice(0, 2).join(' · ') + (L.length > 2 ? ` · +${L.length - 2} more` : ''); })() }));
    // advertised product (one ASIN today; works for more)
    const PR = new Map(); for (const r of A.pr || []) { if (!inR(r[0])) continue; const x = PR.get(r[4]) || { ch: 'amz', id: r[4], asin: r[3], ...AD0(), same: 0, other: 0 }; adAdd(x, r[5], r[6], r[7], r[8], r[9], r[10]); x.same += r[11] || 0; x.other += r[13] || 0; PR.set(r[4], x); }
    if (!PR.size && out.ch.amz.spend) PR.set('5C8N', { ch: 'amz', id: '5C8N', asin: 'B0HJQQ3MY4', ...JSON.parse(JSON.stringify(out.ch.amz)), units: out.ch.amz.units || out.ch.amz.orders, same: out.ch.amz.sales, other: 0 });
    const cp = chanPeriod('amz', f, t), sold = groupBy(cp.all.filter(x => !x.tt), x => x.part);
    for (const x of PR.values()) { const g = agg(sold.get(x.id) || []), e = econOf('amz', x.id), P = M.P[x.id] || {}; const stock = (pm.inv[x.id] || {}).onHand || 0, v30 = pm.v30[x.id] || 0;
      out.prod.push(adR({ ...x, name: (P.name || x.id).replace(/ with .*/i, ''), kids: [x.id], col: P.col, units: g.units, rev: g.rev, gp: g.gp, adShare: g.units ? Math.min(1, x.units / g.units) : null, tacos: g.rev ? x.spend / g.rev : null, profit: g.gp - x.spend, be: e ? e.acos : null, beCpa: e ? e.contrib : null, stock, cover: v30 ? stock / (v30 / 30) : (stock ? Infinity : 0), rank: null, bid: [] })); }
    out.amzEnt = ent; out.negs = negs; out.exact = exact;
  }
  for (const ch of chs) adR(out.ch[ch]); out.camps.forEach(c => { c.beAcos = c.ch === 'amz' ? (econOf('amz', '5C8N') || {}).acos : null; });
  out.tot = adR(Object.values(out.ch).reduce((a, x) => adAdd(a, x.impr, x.clicks, x.spend, x.sales, x.orders, x.units), AD0()));
  // channel break-even (ad-sales weighted)
  out.be = {}; out.beCpa = {};
  for (const ch of chs) { const ps = out.prod.filter(p => p.ch === ch && p.be != null), w = sum(ps, p => p.sales) || sum(ps, p => p.spend) || ps.length;
    if (ps.length) { out.be[ch] = sum(ps, p => p.be * ((sum(ps, q => q.sales) ? p.sales : sum(ps, q => q.spend) ? p.spend : 1))) / w; out.beCpa[ch] = sum(ps, p => p.beCpa * ((sum(ps, q => q.sales) ? p.sales : sum(ps, q => q.spend) ? p.spend : 1))) / w; }
    else { const e = ch === 'amz' ? econOf('amz', '5C8N') : null; if (e) { out.be[ch] = e.acos; out.beCpa[ch] = e.contrib; } } }
  { const ps = out.prod.filter(p => p.ch === 'wf' && p.wsBe); if (ps.length) out.wsBe = sum(ps, p => p.wsBe * (p.spend || 1)) / sum(ps, p => p.spend || 1); }
  for (const c of out.camps) if (c.ch === 'wf') c.beAcos = out.be.wf;
  for (const p of out.pl.values()) adR(p);
  for (const ch of ['wf', 'amz']) out.dow[ch].forEach(adR);
  for (const v of out.daily.values()) { adR(v.wf); adR(v.amz); }
  adR(out.b2b.pro); adR(out.b2b.con);
  // thresholds for "no sale" judgements: 1.5× the clicks the account needs for one order, at least 8
  out.thr = {}; for (const ch of chs) { const cvr = out.ch[ch].cvr || 0.03; out.thr[ch] = Math.min(40, Math.max(8, Math.round(1.5 / Math.max(cvr, 0.01)))); }
  return out;
}

// Optimization plan: concrete actions ranked by money at stake
function adsPlan(m) {
  const acts = [], ins = [], beA = m.be.amz, beW = m.be.wf, tgtA = beA != null ? beA * 0.75 : null, days = diffDays(m.f, m.t) + 1, mo = 30 / days;
  const push = (pri, ch, title, body, items = [], impact = '', usdv = 0) => acts.push({ pri, ch, title, body, items, impact, usdv });
  // 1) budget-capped campaigns
  for (const c of m.camps) {
    if (c.ch === 'amz' && (/OUT_OF_BUDGET/.test(c.serving || '') || (c.rec && c.rec.inBudget != null ? c.rec.inBudget < 0.95 : c.nDays && c.capDays / c.nDays >= 0.3))) {
      const good = c.acos != null && beA != null ? c.acos <= beA : c.orders > 0, r = c.rec || {};
      const miss = r.sales && r.sales[1] ? ` Amazon estimates ${usd(r.sales[0])}–${usd(r.sales[1])} sales and ${r.clicks[0]}–${r.clicks[1]} clicks were missed in ${dShort(String(r.from).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'))}–${dShort(String(r.to).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'))} (in budget ${pct(r.inBudget)} of the time).` : '';
      push(1, 'amz', good ? `Raise the budget of "${c.name}" from ${usd(c.budget)} to ${usd(r.sug || Math.ceil(c.budget * 1.5))}/day` : `"${c.name}" runs out of budget — cut wasted clicks before adding money`,
        `${c.nDays ? `Capped on ${c.capDays} of ${c.nDays} days` : 'Out of budget today'}${c.usage != null ? `, ${pct(c.usage / 100)} of today's budget used` : ''}.${c.acos != null ? ` ACoS ${pct(c.acos, 1)} vs break-even ${pct(beA, 1)}.` : ''}${miss} ${good ? 'It converts below break-even, so every capped hour loses profitable sales.' : 'Its ACoS is above break-even: negate the non-converting search terms below first, then add budget.'}`, [], r.sales && r.sales[1] ? `+${usd(r.sales[0] * 30 / 7)}–${usd(r.sales[1] * 30 / 7)} sales / month` : '', (r.sales ? r.sales[1] : c.spend) * (good ? 4 : 1));
    }
    if (c.ch === 'wf' && c.budget && c.nDays && c.capDays / c.nDays >= 0.3) push(c.roas >= 1 / (beW || 1) ? 1 : 2, 'wf', `Wayfair "${c.name}" hits its ${usd(c.budget)}/day cap`, `Spent ≥95% of the cap on ${c.capDays} of ${c.nDays} days. ${c.orders ? `ROAS ${c.roas.toFixed(1)}× retail vs ${beW ? (1 / beW).toFixed(1) + '× needed' : '—'}: ${c.acos <= beW ? 'raise the cap 30–50%.' : 'lower the default bids on the listings with no orders before raising the cap.'}` : 'No attributed order yet: keep the cap, lower bids on the costliest listings.'}`, [], '', c.spend);
  }
  // 2) Amazon targets: no orders after enough clicks → bid down / pause
  const thrA = m.thr.amz || 15, cpaA = m.beCpa.amz, maxCpcA = cpaA != null && m.ch.amz && m.ch.amz.cvr ? cpaA * m.ch.amz.cvr : null;
  // channel-level economics first: if one ad order costs more than a unit earns, no bid tweak fixes it alone
  for (const ch of m.chs) { const x = m.ch[ch], bc = m.beCpa[ch]; if (!x.orders || bc == null || x.cpa <= bc) continue; const mc = bc * (x.cvr || 0);
    push(1, ch, `${chName(ch)} ads lose about ${usd(x.cpa - bc, 2)} on every ad order`, `Cost per ad order ${usd(x.cpa, 2)} vs ${usd(bc, 2)} contribution per unit before ads. At ${pct(x.cvr, 1)} conversion the highest CPC that still breaks even is <b>${usd(mc, 2)}</b> (you pay ${usd(x.cpc, 2)}). Levers, in order: (1) cut the no-sale targets and search terms below, (2) concentrate budget on the Exact terms that convert, (3) lift conversion — price, coupon, reviews, main image, A+ — and (4) review price / fulfillment cost${ch === 'amz' ? ' (Multichannel fee ≈ ' + usd(M.A.amzMcf || 0, 2) + '/unit is the largest cost)' : ''}. If ads are a launch investment for reviews and rank, cap them at a fixed monthly amount.`, [], `−${usd((x.cpa - bc) * x.orders * mo)} / month now`, (x.cpa - bc) * x.orders * mo * 10); }
  const bleed = m.tg.filter(x => x.orders === 0 && (x.clicks >= thrA || (cpaA && x.spend >= cpaA))).sort((a, b) => b.spend - a.spend);
  if (bleed.length) push(1, 'amz', `Cut bids on ${bleed.length} target${bleed.length > 1 ? 's' : ''} with no order after ${thrA}+ clicks`, `${usd(sum(bleed, x => x.spend), 2)} spent with no sale. Lower the bid 30–50% (or pause product targets / auto groups) — the account needs about ${Math.round(1 / Math.max(m.ch.amz.cvr || 0.03, 0.01))} clicks per order, so these are statistically unlikely to recover at the current bid.`, bleed.slice(0, 12).map(x => `${x.label} · ${usd(x.spend, 2)}`), `save ≈ ${usd(sum(bleed, x => x.spend) * mo * 0.6)} / month`, sum(bleed, x => x.spend) * mo);
  // 3) bids on converting targets
  const hot = m.tg.filter(x => x.orders > 0 && x.acos != null);
  const over = hot.filter(x => beA != null && x.acos > beA);
  if (over.length) push(2, 'amz', `Lower bids on ${over.length} converting target${over.length > 1 ? 's' : ''} above break-even ACoS`, `New bid = CPC × target ACoS ÷ actual ACoS (target ${pct(tgtA, 0)} = 75% of break-even ${pct(beA, 0)}).`, over.map(x => `${x.label}: ${usd(x.bid || x.cpc, 2)} → ${usd(Math.max(0.2, x.cpc * tgtA / x.acos), 2)}`), '', sum(over, x => x.spend) * mo * 0.3);
  const under = hot.filter(x => tgtA != null && x.acos <= tgtA && ((x.tos != null && x.tos < 0.15) || (x.rec && x.bid && x.bid < x.rec[0])));
  if (under.length) push(1, 'amz', `Raise bids on ${under.length} profitable target${under.length > 1 ? 's' : ''}`, 'ACoS is under target but the top-of-search impression share is low or the bid sits below Amazon\'s suggested range — you are winning too few auctions on terms that already sell.', under.map(x => `${x.label}: ${usd(x.bid || x.cpc, 2)} → ${usd(x.rec ? Math.min(x.rec[1], (x.bid || x.cpc) * 1.4) : (x.bid || x.cpc) * 1.25, 2)}${x.tos != null ? ` (TOS IS ${pct(x.tos)})` : ''}`), 'more sales at a profitable ACoS', sum(under, x => x.sales) * mo);
  const lowBid = m.tg.filter(x => x.rec && x.bid && x.state === 'ENABLED' && x.bid < x.rec[0] && x.impr < 200 && !under.includes(x));
  if (lowBid.length) push(3, 'amz', `${lowBid.length} keyword${lowBid.length > 1 ? 's' : ''} bid below Amazon's suggested range`, maxCpcA != null && maxCpcA < (m.ch.amz.cpc || 0) ? `Few impressions because the bid is under the low end of Amazon's range. <b>Do not raise them yet:</b> at today's margin the most a click can cost is ${usd(maxCpcA, 2)} (break-even CPA ${usd(cpaA, 2)} × CVR ${pct(m.ch.amz.cvr, 1)}). Fix the unit economics first, then test the most relevant ones at the low end.` : 'Few impressions because the bid is under the low end of the suggested range. Raise to the low end to test them, or pause the ones you do not want.', lowBid.map(x => `${x.label}: ${usd(x.bid, 2)} (suggested ${usd(x.rec[0], 2)}–${usd(x.rec[2], 2)})`), '', 0);
  // 4) search terms: negate / harvest
  const negT = m.st.filter(x => x.orders === 0 && !x.isNeg && !x.isExact && (x.clicks >= thrA || (cpaA && x.spend >= cpaA * 0.8))).sort((a, b) => b.spend - a.spend);
  if (negT.length) push(1, 'amz', `Add ${negT.length} negative keyword${negT.length > 1 ? 's' : ''}`, `Search terms that took ${thrA}+ clicks (or most of a break-even CPA of ${usd(cpaA, 2)}) without a sale. Add them as <b>negative exact</b> in the Auto / Phrase / product-target campaigns they came from; ASINs as negative product targets.`, negT.slice(0, 15).map(x => `${x.term} · ${x.clicks} clicks · ${usd(x.spend, 2)}`), `save ≈ ${usd(sum(negT, x => x.spend) * mo)} / month`, sum(negT, x => x.spend) * mo);
  const harv = m.st.filter(x => x.orders >= 1 && !x.isExact && !x.asin && (beA == null || x.acos <= beA * 1.2)).sort((a, b) => b.orders - a.orders || b.sales - a.sales);
  if (harv.length) push(1, 'amz', `Harvest ${harv.length} converting search term${harv.length > 1 ? 's' : ''} into Exact`, 'These terms produced orders through Auto / Phrase / Broad / product targeting but are not exact keywords yet. Add each as an <b>Exact</b> keyword (start at its average CPC) and as negative exact in the source campaign so the budget follows the proven term.', harv.slice(0, 12).map(x => `${x.term} · ${x.orders} order${x.orders > 1 ? 's' : ''} · ACoS ${pct(x.acos)}`), 'scale proven terms', sum(harv, x => x.sales) * mo);
  const asinWin = m.st.filter(x => x.asin && x.orders >= 1);
  if (asinWin.length) push(2, 'amz', `Target ${asinWin.length} competitor ASIN${asinWin.length > 1 ? 's' : ''} that already convert`, 'Shoppers on these product pages bought yours from an auto/category ad. Add them to the product-targeting campaign with their own bid.', asinWin.map(x => `${x.term.toUpperCase()} · ${x.orders} order${x.orders > 1 ? 's' : ''}`), '', sum(asinWin, x => x.sales) * mo);
  // 5) placements
  const pl = [...m.pl.entries()].filter(([, v]) => v.spend > 0), plTot = adR(pl.reduce((a, [, v]) => adAdd(a, v.impr, v.clicks, v.spend, v.sales, v.orders, v.units), AD0()));
  const tos = (m.pl.get('Top of search') || {}), pp = (m.pl.get('Product pages') || {});
  if (pl.length && plTot.roas != null) {
    if (tos.spend && tos.roas != null && tos.roas > plTot.roas * 1.3 && tos.spend / plTot.spend < 0.5) push(2, 'amz', 'Raise the top-of-search placement adjustment', `Top of search returns ${tos.roas.toFixed(1)}× vs ${plTot.roas.toFixed(1)}× overall but takes only ${pct(tos.spend / plTot.spend)} of spend. Set +30–50% top-of-search on the Exact and Phrase campaigns.`, [], '', tos.sales * mo);
    if (pp.spend && pp.spend / plTot.spend > 0.3 && (pp.roas || 0) < plTot.roas * 0.6) push(2, 'amz', 'Product-page placements dilute ROAS', `Product pages take ${pct(pp.spend / plTot.spend)} of spend at ${pp.roas == null ? 'no sales' : pp.roas.toFixed(1) + '×'} ROAS (account ${plTot.roas.toFixed(1)}×). Lower the Auto campaign's substitutes/complements groups and keep product-page adjustments at 0%.`, [], '', pp.spend * mo * 0.5);
  }
  // 6) Wayfair listings
  const cpaW = m.beCpa.wf, thrW = m.thr.wf || 15;
  const wfBleed = m.prod.filter(p => p.ch === 'wf' && p.orders === 0 && (p.clicks >= thrW * 1.5 || (cpaW && p.spend >= cpaW * 0.6))).sort((a, b) => b.spend - a.spend);
  if (wfBleed.length) push(1, 'wf', `Lower default bids on ${wfBleed.length} Wayfair listing${wfBleed.length > 1 ? 's' : ''} with no order`, `${usd(sum(wfBleed, p => p.spend), 2)} spent without an attributed order. Check the listing first (price vs class, reviews, images, missing attributes in the Listing tab), then cut the default bid 25–40% or pause the listing in the Auto campaign.`, wfBleed.map(p => `${p.id} ${p.name.slice(0, 28)} · ${usd(p.spend, 2)} · ${p.clicks} clicks${p.bid.length ? ' · bid ' + usd(Math.max(...p.bid), 2) : ''}`), `save ≈ ${usd(sum(wfBleed, p => p.spend) * mo * 0.4)} / month`, sum(wfBleed, p => p.spend) * mo);
  const wfWin = m.prod.filter(p => p.ch === 'wf' && p.orders >= 2 && beW != null && p.acos != null && p.acos < beW * 0.7);
  if (wfWin.length) push(1, 'wf', `Push the Wayfair listings that convert profitably`, 'Retail ACoS well under break-even: raise their default bid 15–25% and give them a dedicated keyword campaign so they are not starved by the Auto campaign.', wfWin.map(p => `${p.id} · ROAS ${p.roas.toFixed(1)}× · ${p.orders} orders`), '', sum(wfWin, p => p.sales) * mo);
  const wfOver = m.prod.filter(p => p.ch === 'wf' && p.orders > 0 && p.be != null && p.acos != null && p.acos > p.be);
  if (wfOver.length) push(1, 'wf', `${wfOver.length} Wayfair listing${wfOver.length > 1 ? 's sell' : ' sells'} through ads at a loss`, 'Retail ACoS is above the listing\'s break-even (contribution per unit ÷ retail price): each ad sale costs more than it earns. Lower the default bid so CPC × clicks-per-order drops under the break-even CPA, or take the listing out of the broad Auto campaign.', wfOver.map(p => `${p.id} ${p.name.slice(0, 22)} · ACoS ${pct(p.acos)} vs BE ${pct(p.be)} · bid ${p.bid.length ? usd(Math.max(...p.bid), 2) + ' → ' + usd(Math.max(0.3, Math.max(...p.bid) * p.be * 0.75 / p.acos), 2) : '—'}`), `save ≈ ${usd(sum(wfOver, p => p.spend - p.sales * p.be * 0.75) * mo)} / month`, sum(wfOver, p => p.spend) * mo);
  if (m.b2bOk && m.b2b.pro.spend > 0 && m.b2b.con.spend > 0) { const pr = m.b2b.pro, cn = m.b2b.con; if (pr.spend / (pr.spend + cn.spend) > 0.15 && (pr.roas || 0) < (cn.roas || 0) * 0.6) push(2, 'wf', 'Wayfair Professional (B2B) traffic converts worse', `B2B takes ${pct(pr.spend / (pr.spend + cn.spend))} of Wayfair spend at ${pr.roas == null ? 'no sales' : pr.roas.toFixed(1) + '×'} vs ${cn.roas == null ? 'no sales' : cn.roas.toFixed(1) + '×'} for consumers. Ask your Wayfair ads contact to exclude Professional placements, or lower bids on the listings B2B clicks most.`, [], `save ≈ ${usd(pr.spend * mo * 0.5)} / month`, pr.spend * mo * 0.5); }
  // 7) stock
  const low = m.prod.filter(p => p.spend > 0 && p.cover != null && isFinite(p.cover) && p.cover < 21 && p.stock > 0);
  if (low.length) push(1, new Set(low.map(p => p.ch)).size === 1 ? low[0].ch : 'all', `Slow ads on ${low.length} SKU group${low.length > 1 ? 's' : ''} about to run out`, 'Under 3 weeks of stock at the 30-day pace. Running out costs ranking on both channels; cut bids now and restart when the inbound lands.', low.map(p => `${p.id} · ${Math.round(p.cover)} days · ${n0(p.stock)} on hand`), '', 0);
  const oos = m.prod.filter(p => p.spend > 0 && p.stock === 0); if (oos.length) push(1, new Set(oos.map(p => p.ch)).size === 1 ? oos[0].ch : 'all', `Stop ads on out-of-stock items`, 'Spend on items with no stock in CastleGate.', oos.map(p => `${p.id} · ${usd(p.spend, 2)}`), `save ${usd(sum(oos, p => p.spend) * mo)} / month`, sum(oos, p => p.spend) * mo);
  if ((m.wfIdle || []).length) push(3, 'wf', `${m.wfIdle.length} in-stock Wayfair listing${m.wfIdle.length > 1 ? 's are' : ' is'} not advertised`, 'They get no ad traffic at all. Add them to the Auto campaign at a low bid ($0.40–0.60) to learn their conversion rate.', m.wfIdle, '', 0);
  // 8) weekday
  for (const ch of m.chs) { const D7 = m.dow[ch], tot = sum(D7, x => x.spend); if (tot < 20 || sum(D7, x => x.orders) < 20) continue; const avg = sum(D7, x => x.sales) / tot; const bad = D7.map((x, i) => ({ ...x, i })).filter(x => x.spend / tot > 0.1 && (x.roas || 0) < avg * 0.5);
    if (bad.length && avg > 0) push(3, ch, `${chName(ch)}: weak days — ${bad.map(x => DOWS[x.i]).join(', ')}`, `These weekdays take ${pct(sum(bad, x => x.spend) / tot)} of spend at ROAS ${(sum(bad, x => x.sales) / sum(bad, x => x.spend)).toFixed(1)}× vs ${avg.toFixed(1)}× on average.${ch === 'amz' ? ' Use a schedule-based budget rule (−30% on those days) or bid down by schedule.' : ' Wayfair has no day-parting: lower the daily cap if this persists 4+ weeks.'} Small samples — confirm over a longer range.`, [], '', sum(bad, x => x.spend) * mo * 0.3); }
  acts.sort((a, b) => a.pri - b.pri || b.usdv - a.usdv);
  return acts;
}

function adsScatter(pts, { be, w = CW('half'), h = 320 } = {}) {
  pts = pts.filter(p => p.spend > 0); if (!pts.length) return '<div class="empty">No spend in this period</div>';
  const C = SER(), L = 56, R = 14, T = 16, B = 40;
  const xmax = nice(Math.max(...pts.map(p => p.spend)) * 1.08).max, acs = pts.map(p => p.acos == null ? null : Math.min(p.acos, 3)), ymax = Math.max(1, Math.ceil(Math.max(be || 0, ...acs.filter(v => v != null)) * 1.15 * 10) / 10);
  const X = v => L + v / xmax * (w - L - R), Y = v => T + (1 - v / (ymax * 1.08)) * (h - T - B), yNo = T + 4;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  const ys = nice(ymax, 4); for (let v = 0; v <= ymax + 1e-9; v += ys.step) s += `<line x1="${L}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${pct(v)}</text>`;
  const xs = nice(xmax, 4); for (let v = 0; v <= xmax + 1e-9; v += xs.step) s += `<text x="${X(v)}" y="${h - B + 16}" text-anchor="middle">${esc(usdK(v))}</text>`;
  s += `</g>`;
  if (be != null) s += `<line x1="${L}" x2="${w - R}" y1="${Y(be)}" y2="${Y(be)}" stroke="var(--crit)" stroke-dasharray="4 3"/><text x="${w - R}" y="${Y(be) - 5}" text-anchor="end" class="g-axis" style="fill:var(--crit-ink)">break-even ACoS ${pct(be)}</text>`;
  s += `<text x="${L + 4}" y="${yNo + 8}" class="g-axis">no sale ↑</text>`;
  for (const p of pts) { const y = p.acos == null ? yNo + 14 + (p.i || 0) % 3 * 4 : Y(Math.min(p.acos, ymax)); const col = p.ch === 'amz' ? C[2] : C[0];
    s += `<circle cx="${X(p.spend)}" cy="${y}" r="${Math.min(18, 4 + Math.sqrt(p.sales || 0) / 2.2)}" fill="${col}" fill-opacity="${p.acos == null ? .35 : .8}" stroke="var(--glass-strong)" stroke-width="2" data-tip="${esc(tipRows(p.label, [['Channel', chName(p.ch)], ['Type', p.kind || ''], ['Spend', usd(p.spend, 2)], ['Clicks', n0(p.clicks)], ['Orders', n0(p.orders)], ['Ad sales', usd(p.sales)], ['ACoS', pct(p.acos, 1)], ['CPC', p.cpc == null ? '—' : usd(p.cpc, 2)]]))}"/>`; }
  s += `<text x="${(L + w - R) / 2}" y="${h - 6}" text-anchor="middle" class="g-axis">Ad spend in the period →</text></svg>`;
  return `<div class="chart">${s}</div><div class="legend">${S.platform !== 'amz' ? `<span><i style="background:${C[0]}"></i>Wayfair listing</span>` : ''}${S.platform !== 'wf' ? `<span><i style="background:${C[2]}"></i>Amazon keyword / target</span>` : ''}<span>Bubble size = ad sales · faded dots at the top = spend with no sale</span></div>`;
}
function adsFunnel(m) {
  const C = SER(), rows = m.chs.map(ch => ({ ch, x: m.ch[ch] })).filter(r => r.x.impr || r.x.spend);
  if (!rows.length) return '<div class="empty">No ad traffic in this period</div>';
  const st = [['Impressions', 'impr'], ['Clicks', 'clicks'], ['Orders', 'orders']];
  return `<div class="afun">${rows.map(r => `<div class="afun-col"><div class="afun-h">${chName(r.ch)}</div>${st.map(([l, k], i) => { const v = r.x[k], top = r.x.impr || 1, w = Math.max(6, Math.pow(v / top, 0.28) * 100);
    const rate = i === 1 ? ['CTR', pct(r.x.ctr, 2)] : i === 2 ? ['CVR', pct(r.x.cvr, 1)] : null;
    return `${rate ? `<div class="afun-rate">↓ ${rate[0]} <b>${rate[1]}</b></div>` : ''}<div class="afun-bar" style="width:${w}%;background:${r.ch === 'amz' ? C[2] : C[0]}" data-tip="${esc(tipRows(chName(r.ch) + ' · ' + l, [[l, n0(v)]]))}"><span>${l}</span><b>${n0(v)}</b></div>`; }).join('')}
    <div class="afun-foot"><span>CPC <b>${r.x.cpc == null ? '—' : usd(r.x.cpc, 2)}</b></span><span>CPA <b>${r.x.cpa == null ? '—' : usd(r.x.cpa, 2)}</b></span><span>AOV <b>${r.x.aov == null ? '—' : usd(r.x.aov)}</b></span><span>Break-even CPA <b>${m.beCpa[r.ch] == null ? '—' : usd(m.beCpa[r.ch], 2)}</b></span><span>Max profitable CPC <b style="color:${m.beCpa[r.ch] != null && r.x.cvr != null && r.x.cpc > m.beCpa[r.ch] * r.x.cvr ? 'var(--crit-ink)' : 'var(--good-ink)'}">${m.beCpa[r.ch] == null || r.x.cvr == null ? '—' : usd(m.beCpa[r.ch] * r.x.cvr, 2)}</b></span></div></div>`).join('')}</div>`;
}

function viewAds() {
  const [f, t] = range(), [pf, pt] = prevRange(), C = SER();
  const cur = period(f, t), prev = period(pf, pt), ad = cur.ad, pa = prev.ad, a = cur.a;
  const m = adsModel(f, t), pm = adsModel(pf, pt), acts = adsPlan(m);
  const roas = ad.spend ? ad.sales / ad.spend : null, proas = pa.spend ? pa.sales / pa.spend : null;
  const abk = adBuckets(cur, f, t, autoGran(f, t)), adTip = b => [['Ad spend', usd(b.spend, 2), C[0]], ['Ad sales', usd(b.sales), C[2]], ['ROAS', b.roas == null ? '—' : b.roas.toFixed(1) + '×'], ['ACoS', pct(b.acos, 1)], ['TACoS', b.tacos == null ? 'no sales' : pct(b.tacos, 1)], ['Clicks', n0(b.clicks)], ['CTR', pct(b.ctr, 2)], ['CPC', b.cpc == null ? '—' : usd(b.cpc, 2)], ['Ad orders', n0(b.orders)]];
  const sp = (k, c, dash) => ({ vals: abk.map(b => b[k]), color: C[c], dash });
  const T = m.tot, P = pm.tot, both = S.platform === 'all', beAll = both ? (m.be.wf != null && m.be.amz != null ? (m.be.wf * m.ch.wf.sales + m.be.amz * m.ch.amz.sales) / ((m.ch.wf.sales + m.ch.amz.sales) || 1) || (m.be.wf + m.be.amz) / 2 : m.be.wf ?? m.be.amz) : m.be[S.platform];
  const wasted = sum(m.tg.filter(x => x.orders === 0), x => x.spend) + sum(m.prod.filter(p => p.ch === 'wf' && p.orders === 0), p => p.spend), wastedBase = sum(m.tg, x => x.spend) + sum(m.prod.filter(p => p.ch === 'wf'), p => p.spend);
  const adShareRev = (() => { let num = 0, den = 0; for (const ch of m.chs) { const cp = chanPeriod(ch, f, t).a; den += cp.rev; num += ch === 'wf' ? (m.ws || m.ch.wf.sales * 0.5) : m.ch.amz.sales; } return den ? Math.min(1, num / den) : null; })();
  const ratio = (v, d) => v == null ? '—' : v.toFixed(d ?? 1) + '×';
  const lag = diffDays(f, M.today) < 14 || diffDays(t, M.today) < 14;
  const tag = ch => `<span class="tag only ${ch} mini">${ch === 'amz' ? 'AMZ' : 'WF'}</span>`, only = ch => S.platform === 'all' ? tag(ch) : '';
  const chTag2 = ch => ch === 'all' ? '<small>Both channels</small>' : `<small>${chName(ch)}</small>`;

  // ---------- KPIs
  const kp = `<div class="grid g-kpi k5">
    ${kpi('Ad Spend', usd(ad.spend, 0), `${delta(ad.spend, pa.spend, { invert: true })} ${vsPrev()}`, 'Spend on Wayfair Sponsored Products and Amazon Sponsored Products in the period (Amazon before its 10% tax on ad charges).', sp('spend', 0))}
    ${kpi('Ad Sales', usd(ad.sales), `${delta(ad.sales, pa.sales)} 14-day attributed`, 'Sales the platforms attribute to an ad within 14 days. Wayfair counts the retail price the customer paid (about 2× your wholesale); Amazon counts your selling price.', sp('sales', 2))}
    ${kpi('ROAS', ratio(roas), `${delta(roas, proas)} break-even ${beAll ? ratio(1 / beAll) : '—'}`, 'Ad sales ÷ ad spend. Break-even ROAS = price ÷ contribution per unit before ads: below it, ads lose money.', sp('roas', 4, true))}
    ${kpi('ACoS', `<span style="color:${beAll && T.acos > beAll ? 'var(--crit-ink)' : 'inherit'}">${pct(T.acos, 1)}</span>`, `break-even ${pct(beAll, 0)} · target ${pct(beAll ? beAll * 0.75 : null, 0)}`, 'Ad spend ÷ ad sales. Break-even ACoS = contribution per unit before ads ÷ the price the platform reports (Wayfair retail, Amazon selling price). Target = 75% of break-even, keeping a quarter of the margin as profit.', sp('acos', 4, true))}
    ${kpi('TACoS', pct(a.rev ? ad.spend / a.rev : null, 1), `${delta(a.rev ? ad.spend / a.rev : null, prev.a.rev ? pa.spend / prev.a.rev : null, { pp: true, invert: true })} ${vsPrev()}`, 'Total ad spend ÷ total revenue (Wayfair wholesale + Amazon), organic included. The number that tells whether ads build the business or just buy sales.', sp('tacos', 4, true))}
    ${kpi('Ad Orders', n0(T.orders), `${delta(T.orders, P.orders)} ${n0(T.units)} units`, 'Orders attributed to ads within 14 days.', sp('orders', 3))}
    ${kpi('Conversion (CVR)', pct(T.cvr, 1), `${delta(T.cvr, P.cvr, { pp: true })} orders ÷ clicks`, 'Share of ad clicks that became an order. Furniture benchmarks: 1–3% on Wayfair, 5–10% on Amazon home & kitchen.', null)}
    ${kpi('CPC', T.cpc == null ? '—' : usd(T.cpc, 2), `${delta(T.cpc, P.cpc, { invert: true })} CTR ${pct(T.ctr, 2)}`, 'Average cost per click.', sp('cpc', 0))}
    ${kpi('Cost per order', T.cpa == null ? '—' : usd(T.cpa, 2), `${delta(T.cpa, P.cpa, { invert: true })} AOV ${T.aov == null ? '—' : usd(T.aov)}`, 'Ad spend ÷ ad orders (CPA). Compare with the contribution one unit earns before ads.', null)}
    ${kpi('Wasted spend', pct(wastedBase ? wasted / wastedBase : null, 0), `${usd(wasted)} on targets / listings with no order`, 'Spend on Amazon keywords & targets and Wayfair listings that produced no attributed order in the period.', null)}
  </div>`;
  const cov = `<div class="alert info"><span class="ic">i</span><div><b>Data coverage</b><span>${S.platform !== 'amz' ? 'Wayfair: campaign, listing and class-rank reports from the Wayfair Advertising API (Wayfair offers no keyword or search-term report for Sponsored Products). ' : ''}${S.platform !== 'wf' ? 'Amazon: campaign, placement, keyword/target, search-term and product reports plus live bids, budgets, negatives and Amazon\'s budget & bid suggestions from the Amazon Ads API. ' : ''}Both use 14-day attribution${lag ? ' — <i style="font-style:normal;font-weight:700;color:var(--ink)">the last 14 days are still filling in</i>, so ROAS/ACoS there will improve as late orders get attributed' : ''}. Wayfair ad sales are retail; ad share of revenue uses Wayfair's attributed wholesale.${m.notes.length ? ' ' + m.notes.join(' ') : ''}</span></div></div>`;

  // ---------- insights (what the numbers say)
  const ins = [];
  if (both && m.ch.wf.spend && m.ch.amz.spend) { const w = m.ch.wf, z = m.ch.amz; ins.push(L(`<b>Channel mix:</b> Wayfair takes ${pct(w.spend / T.spend)} of spend at ${ratio(w.roas)} ROAS (retail) and ${pct(w.cvr, 1)} CVR; Amazon ${pct(z.spend / T.spend)} at ${ratio(z.roas)} and ${pct(z.cvr, 1)} CVR. Per order Wayfair costs ${w.cpa == null ? 'n/a (no order)' : usd(w.cpa, 2)} vs Amazon ${z.cpa == null ? 'n/a' : usd(z.cpa, 2)}.`, `<span data-notr><b>Phân bổ kênh:</b> Wayfair chiếm ${pct(w.spend / T.spend)} Ad Spend, ROAS ${ratio(w.roas)} (giá lẻ), CVR ${pct(w.cvr, 1)}; Amazon ${pct(z.spend / T.spend)}, ROAS ${ratio(z.roas)}, CVR ${pct(z.cvr, 1)}. Chi phí mỗi Ad Order: Wayfair ${w.cpa == null ? 'chưa có đơn' : usd(w.cpa, 2)} so với Amazon ${z.cpa == null ? '—' : usd(z.cpa, 2)}.</span>`)); }
  if (m.ch.wf && m.ch.wf.spend && m.ws) ins.push(`<b>Wayfair true return:</b> ${ratio(m.ch.wf.roas)} on retail is ${ratio(m.ws / m.ch.wf.spend)} on the wholesale you actually invoice — judge Wayfair ads on the wholesale ROAS (break-even ${m.wsBe ? ratio(m.wsBe) : '—'}: wholesale ÷ contribution per unit).`);
  for (const ch of m.chs) { const x = m.ch[ch], bc = m.beCpa[ch]; if (x.orders && bc != null) ins.push(`<b>${chName(ch)} unit economics:</b> one ad order costs ${usd(x.cpa, 2)} while a unit earns ${usd(bc, 2)} before ads${x.cpa > bc ? ` — <b style="display:inline;color:var(--crit-ink)">each ad-driven sale loses about ${usd(x.cpa - bc, 2)}</b>. Either lower CPA (bids, negatives, conversion) below ${usd(bc, 2)}, lift the price/margin, or treat the spend as a launch investment for reviews and rank with a fixed monthly cap.` : `, so ads are profitable per order (${usd(bc - x.cpa, 2)} left per ad sale). At ${pct(x.cvr, 1)} CVR you could pay up to ${usd(bc * x.cvr, 2)} per click (now ${usd(x.cpc, 2)}) — room to scale bids and budget on what converts.`}`); }
  if (adShareRev != null) ins.push(`<b>Ad dependency:</b> ${pct(adShareRev)} of revenue in the period came through an ad. ${adShareRev > 0.6 ? 'High — organic rank is thin; reviews, content and price are needed so sales do not stop when ads pause.' : adShareRev < 0.25 ? 'Low — most sales are organic; there is room to scale ads on what converts.' : 'Healthy mix of paid and organic.'}`);
  const pl = [...m.pl.entries()].filter(([, v]) => v.spend > 0).sort((x, y) => y[1].spend - x[1].spend);
  if (pl.length) { const best = pl.filter(([, v]) => v.orders).sort((x, y) => y[1].roas - x[1].roas)[0]; ins.push(`<b>Amazon placements:</b> ${pl.map(([k, v]) => `${k} ${pct(v.spend / sum(pl, p => p[1].spend))} of spend (${v.roas ? ratio(v.roas) : 'no sale'})`).join(', ')}.${best ? ` Best return: ${best[0]}.` : ''}`); }
  const topT = m.tg.filter(x => x.orders).sort((x, y) => y.sales - x.sales)[0]; if (topT) ins.push(`<b>Best Amazon target:</b> "${esc(topT.label)}" — ${topT.orders} order${topT.orders > 1 ? 's' : ''}, ACoS ${pct(topT.acos)}, CPC ${usd(topT.cpc, 2)}.`);
  const nST = m.st.length, cST = m.st.filter(x => x.orders).length; if (nST) ins.push(`<b>Search terms:</b> ${n0(nST)} distinct shopper queries triggered your ads; ${cST} converted. ${pct(sum(m.st.filter(x => !x.orders), x => x.spend) / (sum(m.st, x => x.spend) || 1))} of search-term spend went to queries with no order.`);
  const autoC = m.camps.filter(c => c.ch === 'amz' && c.type === 'Auto'), manC = m.camps.filter(c => c.ch === 'amz' && c.type === 'Manual');
  if (autoC.length && manC.length && sum(autoC, c => c.spend) > 0 && sum(manC, c => c.spend) > 0) { const au = adR(autoC.reduce((s, c) => adAdd(s, c.impr, c.clicks, c.spend, c.sales, c.orders, c.units), AD0())), ma = adR(manC.reduce((s, c) => adAdd(s, c.impr, c.clicks, c.spend, c.sales, c.orders, c.units), AD0())); ins.push(`<b>Amazon Auto vs Manual:</b> Auto ${pct(au.spend / ((au.spend + ma.spend) || 1))} of spend at ACoS ${pct(au.acos)}, Manual at ${pct(ma.acos)}. Mature accounts run 20–30% Auto (discovery) and the rest on harvested Exact keywords.`); }
  const wfL = m.prod.filter(p => p.ch === 'wf' && p.spend > 0); if (wfL.length) { const top = [...wfL].sort((x, y) => y.spend - x.spend); ins.push(`<b>Wayfair spend concentration:</b> ${top.slice(0, 3).map(p => `${p.id} ${pct(p.spend / sum(wfL, q => q.spend))}`).join(', ')} of listing spend; ${wfL.filter(p => p.orders).length} of ${wfL.length} advertised listings got an order.`); }
  const rk = m.prod.filter(p => p.rank && p.rank0 && p.rank0 !== p.rank); if (rk.length) ins.push(`<b>Wayfair class rank</b> (lower = better): ${rk.sort((x, y) => (x.rank - x.rank0) - (y.rank - y.rank0)).slice(0, 4).map(p => `${p.id} ${n0(p.rank0)} → ${n0(p.rank)}`).join(', ')}.`);
  if (m.b2bOk && m.b2b.pro.spend) ins.push(`<b>Wayfair Professional (B2B):</b> ${pct(m.b2b.pro.spend / (m.ch.wf.spend || 1))} of Wayfair spend, ${m.b2b.pro.orders} order${m.b2b.pro.orders === 1 ? '' : 's'}, ROAS ${ratio(m.b2b.pro.roas)} vs consumer ${ratio(m.b2b.con.roas)}.`);
  const ym = M.today.slice(0, 7), ki = D.kpi ? D.kpi.months.indexOf(ym) : -1;
  if (ki >= 0 && D.kpi.ads && both) { const mt = adsModel(ym + '-01', M.today).tot.spend, dIn = daysIn(ym), dNow = +M.today.slice(8, 10), proj = mt / dNow * dIn, plan = D.kpi.ads[ki]; ins.push(`<b>Budget pacing (${MON[+ym.slice(5) - 1]}):</b> ${usd(mt)} spent month-to-date, on track for ${usd(proj)} vs the ${usd(plan)} plan (${pct(proj / plan)}).${proj < plan * 0.7 ? ' Under-spending: the plan assumes more reach — add budget to the campaigns that convert below break-even.' : proj > plan * 1.1 ? ' Over plan: tighten bids on non-converting targets first.' : ''}`); }

  // ---------- channel scorecard
  const scRows = [...m.chs.map(ch => ({ k: chName(ch), ch, ...m.ch[ch], be: m.be[ch], beCpa: m.beCpa[ch], rev: chanPeriod(ch, f, t).a.rev })), ...(both ? [{ k: 'Total', ch: 'all', ...T, be: beAll, rev: a.rev }] : [])].map(r => ({ ...r, tacos: r.rev ? r.spend / r.rev : null }));
  const score = table('adsc', [{ k: 'k', l: 'Channel', f: (v, r) => `<b>${esc(v)}</b>` }, { k: 'spend', l: 'Spend', num: true, f: v => usd(v, 2) }, { k: 'impr', l: 'Impr.', num: true, f: n0 }, { k: 'ctr', l: 'CTR', num: true, f: v => pct(v, 2) }, { k: 'clicks', l: 'Clicks', num: true, f: n0 }, { k: 'cpc', l: 'CPC', num: true, f: v => v == null ? '—' : usd(v, 2) }, { k: 'cvr', l: 'CVR', num: true, f: v => pct(v, 1) }, { k: 'orders', l: 'Orders', num: true }, { k: 'cpa', l: 'CPA', num: true, f: v => v == null ? '—' : usd(v, 2) }, { k: 'sales', l: 'Ad sales', num: true, f: v => usd(v) }, { k: 'roas', l: 'ROAS', num: true, f: v => ratio(v) }, { k: 'acos', l: 'ACoS', num: true, f: (v, r) => `<span style="color:${r.be != null && v > r.be ? 'var(--crit-ink)' : 'inherit'}">${pct(v, 1)}</span>` }, { k: 'be', l: 'Break-even ACoS', num: true, f: v => pct(v, 0) }, { k: 'tacos', l: 'TACoS', num: true, f: v => pct(v, 1) }], scRows, { def: null });

  // ---------- campaigns (both channels)
  const campRows = m.camps.map(c => ({ ...c, status: c.ch === 'amz' ? (c.serving || c.state || '') : (c.state || '') }));
  const campTbl = table('acamp', [
    { k: 'name', l: 'Campaign', f: (v, r) => `<b>${esc(v)}</b> ${only(r.ch)}<div class="sub">${esc(r.type || '')}${r.budget ? ' · ' + usd(r.budget) + '/day' : ''}${r.start ? ' · since ' + dShort(r.start) : ''}${r.ch === 'amz' && r.top ? ' · TOS +' + r.top + '%' : ''}${r.status && !/ENABLED$|^ACTIVE$/.test(r.status) ? ` · <b style="color:var(--crit-ink)">${esc(r.status.replace(/CAMPAIGN_|_/g, ' ').trim().toLowerCase())}</b>` : ''}</div>` },
    { k: 'spend', l: 'Spend', num: true, f: v => usd(v, 2) }, { k: 'util', l: 'Budget used', num: true, f: (v, r) => v == null ? '—' : `${pct(v)}${r.capDays ? `<div class="sub">capped ${r.capDays}/${r.nDays} d</div>` : ''}` },
    { k: 'impr', l: 'Impr.', num: true, f: (v, r) => `${n0(v)}<div class="sub">CTR ${pct(r.ctr, 2)}</div>` }, { k: 'cpc', l: 'CPC', num: true, f: v => v == null ? '—' : usd(v, 2) },
    { k: 'orders', l: 'Orders', num: true, f: (v, r) => `${n0(v)}<div class="sub">CVR ${pct(r.cvr, 1)}</div>` }, { k: 'sales', l: 'Ad sales', num: true, f: v => usd(v) }, { k: 'acos', l: 'ACoS', num: true, f: (v, r) => `<span style="color:${r.beAcos != null && v > r.beAcos ? 'var(--crit-ink)' : 'inherit'}">${pct(v, 1)}</span><div class="sub">ROAS ${ratio(r.roas)}</div>` },
    ...(m.chs.includes('amz') ? [{ k: 'tos', l: 'TOS IS', num: true, f: v => v == null ? '—' : pct(v, 0) }] : []),
    { k: 'act', l: 'Read', nosort: true, f: (v, r) => { const be = r.beAcos; if (!r.spend) return '<span class="tag">No spend</span>'; if (!r.orders) return r.clicks >= (m.thr[r.ch] || 15) ? '<span class="tag bad">Bleeding</span>' : '<span class="tag">Learning</span>'; if (be != null && r.acos > be) return '<span class="tag warn">Above break-even</span>'; if (r.capDays && r.nDays && r.capDays / r.nDays >= 0.3) return '<span class="tag good">Scale: budget-capped</span>'; return '<span class="tag good">Profitable</span>'; } }], campRows, { def: { k: 'spend', d: 'desc' } });

  // ---------- Amazon targeting / search terms / placements
  const amzOn = S.platform !== 'wf' && m.chs.includes('amz');
  const tgRead = x => { const be = m.be.amz, tg = be != null ? be * 0.75 : null; if (!x.spend) return x.state === 'ENABLED' ? '<span class="tag">No traffic</span>' : '<span class="tag">' + esc((x.state || '').toLowerCase()) + '</span>'; if (!x.orders) return x.clicks >= (m.thr.amz || 15) ? '<span class="tag bad">Cut bid / pause</span>' : '<span class="tag">Learning</span>'; if (be != null && x.acos > be) return `<span class="tag warn">Bid → ${usd(Math.max(0.2, x.cpc * tg / x.acos), 2)}</span>`; if (tg != null && x.acos <= tg) return `<span class="tag good">Raise bid${x.rec ? ' → ' + usd(Math.min(x.rec[1], (x.bid || x.cpc) * 1.4), 2) : ''}</span>`; return '<span class="tag good">Keep</span>'; };
  const tgTbl = table('atg', [{ k: 'label', l: 'Keyword / target', f: (v, r) => `<b>${esc(v)}</b><div class="sub">${esc(r.kind)}${r.match && r.kind === 'Keyword' ? ' · ' + esc(r.match.toLowerCase()) : ''} · ${esc(shortCamp(r.camp))}</div>` },
    { k: 'bid', l: 'Bid', num: true, f: (v, r) => v == null ? '—' : usd(v, 2) + (r.rec ? `<div class="sub">sugg. ${usd(r.rec[0], 2)}–${usd(r.rec[2], 2)}</div>` : '') }, { k: 'impr', l: 'Impr.', num: true, f: n0 }, { k: 'tos', l: 'TOS IS', num: true, f: v => v == null ? '—' : pct(v, 0) }, { k: 'clicks', l: 'Clicks', num: true, f: (v, r) => `${n0(v)}<div class="sub">CTR ${pct(r.ctr, 2)}</div>` }, { k: 'cpc', l: 'CPC', num: true, f: v => v == null ? '—' : usd(v, 2) },
    { k: 'spend', l: 'Spend', num: true, f: v => usd(v, 2) }, { k: 'orders', l: 'Orders', num: true, f: (v, r) => `${n0(v)}<div class="sub">CVR ${pct(r.cvr, 1)}</div>` }, { k: 'acos', l: 'ACoS', num: true, f: (v) => `<span style="color:${m.be.amz != null && v > m.be.amz ? 'var(--crit-ink)' : 'inherit'}">${pct(v, 1)}</span>` }, { k: 'r', l: 'Action', nosort: true, f: (v, r) => tgRead(r) }], m.tg, { def: { k: 'spend', d: 'desc' } });
  const stRead = x => x.isNeg ? '<span class="tag">Negated</span>' : x.orders ? (x.isExact ? '<span class="tag good">Exact keyword</span>' : x.asin ? '<span class="tag good">Target this ASIN</span>' : '<span class="tag good">Harvest → Exact</span>') : x.clicks >= (m.thr.amz || 15) || (m.beCpa.amz && x.spend >= m.beCpa.amz * 0.8) ? '<span class="tag bad">Add negative</span>' : x.clicks >= 3 ? '<span class="tag warn">Watch</span>' : '<span class="tag">Low data</span>';
  const stTbl = table('ast', [{ k: 'term', l: 'Shopper search term', f: (v, r) => `<b>${esc(r.asin ? v.toUpperCase() : v)}</b><div class="sub">${esc(r.srcTxt)}</div>` }, { k: 'impr', l: 'Impr.', num: true, f: n0 }, { k: 'clicks', l: 'Clicks', num: true, f: (v, r) => `${n0(v)}<div class="sub">CTR ${pct(r.ctr, 2)}</div>` }, { k: 'cpc', l: 'CPC', num: true, f: v => v == null ? '—' : usd(v, 2) }, { k: 'spend', l: 'Spend', num: true, f: v => usd(v, 2) }, { k: 'orders', l: 'Orders', num: true, f: (v, r) => `${n0(v)}${r.sales ? `<div class="sub">${usd(r.sales)}</div>` : ''}` }, { k: 'acos', l: 'ACoS', num: true, f: v => pct(v, 1) }, { k: 'r', l: 'Action', nosort: true, f: (v, r) => stRead(r) }], m.st, { def: { k: 'spend', d: 'desc' }, max: S.stAll ? 0 : 40 });
  const plRows = [...m.pl.entries()].map(([k, v]) => ({ k, ...v })), plTot = sum(plRows, r => r.spend);
  const plCard = plRows.length ? hbars(plRows.sort((x, y) => y.spend - x.spend).map(r => ({ label: r.k, v: r.spend, sub: `${r.roas ? ratio(r.roas) + ' ROAS' : 'no sale'} · CPC ${r.cpc == null ? '—' : usd(r.cpc, 2)}`, color: C[2], extra: [['Share of spend', pct(r.spend / plTot, 1)], ['Impressions', n0(r.impr)], ['Clicks', n0(r.clicks)], ['CTR', pct(r.ctr, 2)], ['CVR', pct(r.cvr, 1)], ['Orders', n0(r.orders)], ['Ad sales', usd(r.sales)], ['ACoS', pct(r.acos, 1)]] })), { fmt: v => usd(v, 2) }) : '<div class="empty">Placement report arrives with the next Ads sync.</div>';

  // ---------- products / listings: paid vs organic
  const prodTbl = table('aprod', [{ k: 'name', l: 'Listing / SKU', f: (v, r) => `<b title="${esc(v)}">${esc(v.length > 34 ? v.slice(0, 32) + '…' : v)}</b> ${only(r.ch)}<div class="sub">${esc(r.id)}${r.kids && r.kids.length > 1 ? ' · ' + r.kids.join(', ') : ''}${r.bid && r.bid.length ? ' · bid ' + usd(Math.max(...r.bid), 2) : ''}</div>` },
    { k: 'spend', l: 'Ad spend', num: true, f: (v, r) => `${usd(v, 2)}<div class="sub">${n0(r.clicks)} clicks</div>` },
    { k: 'orders', l: 'Ad orders / all units', num: true, f: (v, r) => `${n0(v)} / ${n0(r.units)}<div class="sub">CVR ${pct(r.cvr, 1)}${r.adShare == null ? '' : ' · ' + pct(r.adShare) + ' ads'}</div>` },
    { k: 'acos', l: 'ACoS', num: true, f: (v, r) => `<span style="color:${r.be != null && v > r.be ? 'var(--crit-ink)' : 'inherit'}">${pct(v, 1)}</span><div class="sub">break-even ${pct(r.be, 0)}</div>` }, { k: 'tacos', l: 'TACoS', num: true, f: v => pct(v, 1) },
    { k: 'profit', l: 'Profit after ads', num: true, neg: true, f: v => usd(v) }, { k: 'cover', l: 'Stock cover', num: true, sv: r => isFinite(r.cover) ? r.cover : 9999, f: (v, r) => r.stock ? (isFinite(v) ? `<span style="color:${v < 21 ? 'var(--crit-ink)' : 'inherit'}">${Math.round(v)} d</span>` : 'no sales') + `<div class="sub">${n0(r.stock)} unit${r.stock === 1 ? '' : 's'}</div>` : '<span class="tag bad">Out</span>' },
    { k: 'rank', l: 'Class rank', num: true, f: (v, r) => v == null ? '—' : `${n0(v)}${r.rank0 && r.rank0 !== v ? `<div class="sub" style="color:${v < r.rank0 ? 'var(--good-ink)' : 'var(--crit-ink)'}">${v < r.rank0 ? '▲' : '▼'} from ${n0(r.rank0)}</div>` : ''}` }], m.prod, { def: { k: 'spend', d: 'desc' } });
  const scat = adsScatter([...m.prod.filter(p => p.ch === 'wf').map(p => ({ ...p, label: p.id + ' ' + p.name, kind: 'Listing' })), ...m.tg.map((x, i) => ({ ...x, i, label: x.label, kind: x.kind }))], { be: both ? null : m.be[S.platform] ?? null });

  // ---------- weekday
  const dowOk = m.chs.some(ch => sum(m.dow[ch], x => x.spend)), dcols = [1, 2, 3, 4, 5, 6, 0], dtip = (ch, c) => { const x = m.dow[ch][c]; return tipRows(chName(ch) + ' · ' + DOWS[c], [['Spend', usd(x.spend, 2)], ['Clicks', n0(x.clicks)], ['Orders', n0(x.orders)], ['Ad sales', usd(x.sales)], ['ROAS', ratio(x.roas)], ['CVR', pct(x.cvr, 1)]]); };
  const dowH = dowOk ? `<p class="sub" style="margin:2px 0 6px">Spend</p>${heatmap(m.chs, dcols, (ch, c) => m.dow[ch][c].spend, { fmt: v => usd(v), rowLabel: chName, colLabel: c => DOWS[c], tip: (ch, c) => dtip(ch, c), color: 0 })}<p class="sub" style="margin:12px 0 6px">ROAS (ad sales ÷ spend) · blank = no ad sale that day</p>${heatmap(m.chs, dcols, (ch, c) => m.dow[ch][c].roas || 0, { fmt: v => v.toFixed(1) + '×', rowLabel: chName, colLabel: c => DOWS[c], tip: (ch, c) => dtip(ch, c), color: 2, totLabel: 'Period', total: ch => ratio(m.ch[ch].roas) })}` : '<div class="empty">No spend</div>';

  // ---------- B2B (Wayfair Professional)
  const b2b = m.b2bOk && S.platform !== 'amz' ? table('ab2b', [{ k: 'k', l: 'Wayfair audience', f: v => `<b>${esc(v)}</b>` }, { k: 'spend', l: 'Spend', num: true, f: v => usd(v, 2) }, { k: 'clicks', l: 'Clicks', num: true, f: n0 }, { k: 'cpc', l: 'CPC', num: true, f: v => v == null ? '—' : usd(v, 2) }, { k: 'orders', l: 'Orders', num: true }, { k: 'sales', l: 'Ad sales', num: true, f: v => usd(v) }, { k: 'roas', l: 'ROAS', num: true, f: v => ratio(v) }], [{ k: 'Consumers (wayfair.com)', ...m.b2b.con }, { k: 'Professional (B2B)', ...m.b2b.pro }]) : '';

  const planHtml = acts.length ? `<div class="plan">${acts.map(r => `<div class="plan-row p${r.pri}"><div class="plan-when"><span class="tag ${r.pri === 1 ? 'bad' : r.pri === 2 ? 'warn' : ''}">${r.pri === 1 ? 'Do now' : r.pri === 2 ? 'This week' : 'Test / watch'}</span>${chTag2(r.ch)}</div><div class="plan-body"><b>${esc(r.title)}</b><p>${r.body}</p>${r.items.length ? `<div class="plan-skus">${r.items.slice(0, 15).map(k => `<span>${esc(k)}</span>`).join('')}${r.items.length > 15 ? `<span>+${r.items.length - 15} more</span>` : ''}</div>` : ''}</div><div class="plan-num">${r.impact ? `<small>Impact</small><b>${esc(r.impact)}</b>` : ''}</div></div>`).join('')}</div>` : '<div class="empty">Nothing to change — every campaign is within target.</div>';

  return `${pageHead('Advertising')}
  ${kp}
  ${cov}
  ${card('Optimization plan', `Generated from ${m.chs.map(chName).join(' + ')} ad data, unit economics (break-even ACoS per SKU), stock cover and Amazon's budget & bid suggestions · ${acts.length} action${acts.length === 1 ? '' : 's'} · most money at stake first`, planHtml)}
  <section class="card glass insights"><div class="card-head"><div><h3>Key insights</h3><p class="sub">What the ad data says for the selected period</p></div></div><ul>${ins.map(x => `<li>${x}</li>`).join('') || '<li>No ad activity in the period.</li>'}</ul></section>
  ${card('Channel scorecard', 'Same metrics for both channels side by side. Red ACoS = above break-even (ads lose money on those sales).', score)}
  ${card('Spend, ad sales and efficiency', `Bars = ad spend · line = attributed ad sales · dashed = ${ADM[S.adm || 'tacos'][0]} · by ${autoGran(f, t)}`, combo3(abk, { bar: { k: 'spend', name: 'Ad spend', short: 'Spend', axis: usdK, lbl: v => usd(v), color: C[0] }, line: { k: 'sales', name: 'Ad sales (14-day)', short: 'Ad sales', axis: usdK, color: C[2] }, dash: { k: S.adm || 'tacos', name: ADM[S.adm || 'tacos'][0], fmt: ADM[S.adm || 'tacos'][1], color: C[4], min: ADM[S.adm || 'tacos'][2] }, tip: adTip }), { actions: `<div class="btn-row">${Object.entries(ADM).map(([k, [l]]) => `<button class="view-toggle" data-adm="${k}" aria-pressed="${(S.adm || 'tacos') === k}">${esc(l.split(' ')[0])}</button>`).join('')}</div>${granBtns()}`, cls: 'big-chart' })}
  <div class="grid g-2">
    ${card('Ad funnel', 'Impressions → clicks → orders per channel (bar length on a compressed scale) · CTR and CVR between steps', adsFunnel(m))}
    ${card('Spend vs ACoS', 'Each bubble is a Wayfair listing or an Amazon keyword/target. Right + high = expensive and unprofitable → fix first. Right + low = scale.', scat)}
  </div>
  <div class="grid g-2">
    ${card('Traffic', 'Bars = clicks · line = impressions · dashed = CTR', combo3(abk, { bar: { k: 'clicks', name: 'Clicks', axis: n0, color: C[1] }, line: { k: 'impr', name: 'Impressions', short: 'Impr.', axis: v => v >= 1000 ? nf1.format(v / 1000) + 'k' : n0(v), color: C[3] }, dash: { k: 'ctr', name: 'CTR', fmt: v => pct(v, 1), color: C[4], min: 0.002 }, tip: adTip }, { h: 320, w: CW('half') }))}
    ${card('Cost per click and conversion', 'Bars = ad orders · line = CPC · dashed = ROAS', combo3(abk, { bar: { k: 'orders', name: 'Ad orders', short: 'Orders', axis: n0, color: C[3] }, line: { k: 'cpc', name: 'CPC', axis: v => usd(v, 2), color: C[0] }, dash: { k: 'roas', name: 'ROAS', fmt: v => v.toFixed(1) + '×', color: C[4], min: 1 }, tip: adTip }, { h: 320, w: CW('half') }))}
  </div>
  ${card('Campaigns', `${both ? 'Both channels · ' : ''}Budget used = average daily spend ÷ daily budget; capped = days spending ≥95% of it. Read = status against break-even ACoS.`, campTbl)}
  ${card('Listings & SKUs — paid vs organic', 'Ad share = ad-attributed units ÷ all units sold on that channel. Contribution after ads = contribution before ads (all sales) − ad spend. Stock cover at the 30-day sales pace (shared CastleGate stock). Class rank from Wayfair (lower = better).', prodTbl)}
  ${amzOn ? `<div class="grid g-2">
    ${card('Amazon placements ' + chOnly('amz'), 'Where Amazon showed the ads · bar = spend · hover for full metrics', plCard)}
    ${card('Day of week', 'Spend and ROAS by weekday — look for days that consistently waste budget (needs 4+ weeks to be reliable)', dowH)}
  </div>
  ${card('Amazon keywords & targets ' + chOnly('amz'), `Live bids with Amazon's suggested range, top-of-search impression share and the action for each. Target ACoS ${pct(m.be.amz != null ? m.be.amz * 0.75 : null, 0)} (75% of break-even ${pct(m.be.amz, 0)}). "No order" verdicts start at ${m.thr.amz || 15} clicks.`, tgTbl)}
  ${card('Amazon search terms ' + chOnly('amz'), `What shoppers actually typed · harvest converting terms into Exact, add non-converting ones as negatives · ${n0(m.st.length)} terms`, stTbl + (m.st.length > 40 ? `<div class="btn-row" style="margin-top:10px"><button class="view-toggle" data-act="stAll">${S.stAll ? 'Show top 40' : 'Show all ' + n0(m.st.length)}</button></div>` : ''))}` : card('Day of week', 'Spend and ROAS by weekday', dowH)}
  ${b2b ? card('Wayfair consumer vs Professional (B2B) ' + chOnly('wf'), 'The Wayfair report splits every campaign between wayfair.com shoppers and Wayfair Professional (trade) buyers', b2b) : ''}`;
}

// ================= Incidents & Returns: case verification =================
// Every case (Wayfair incident/return, Amazon return/A-to-z/SafeT) is checked against the order, the product data,
// the listings, the photo review and the policy (Wayfair DDA, Wayfair-Managed Returns, Amazon return rules).
// Each check produces a finding with an owner and an action; the case verdict is the strongest finding.
const VERDICT = { dispute: ['Dispute — raise a ticket', 'bad', 1], evidence: ['Ask for evidence', 'warn', 2], ours: ['Our fix', 'warn', 3], review: ['Needs review', '', 4], valid: ['Valid', 'good', 5] };
function amzReturnCases() {
  const R = (D.amz && D.amz.returns) || [];
  const cases = R.map(r => ({ ch: 'amz', po: r.order_id, rma: r.amazon_rma_id, part: r.merchant_sku, kind: /a-?to-?z|y/i.test(r.a_to_z_claim || '') && r.a_to_z_claim && r.a_to_z_claim !== 'N' ? 'A-to-z claim' : 'Return', issue: r.return_reason || 'Return', detail: [r.return_reason, r.return_type, r.resolution].filter(Boolean).join(' · '), comment: r.customer_comments || '', photos: 0,
    delivered: null, requested: (r.return_request_date || '').slice(0, 10), returnDelivered: (r.return_delivery_date || '').slice(0, 10), status: r.return_request_status, inPolicy: r.in_policy, label: r.label_type, labelCost: +r.label_cost || 0, labelPaidBy: r.label_to_be_paid_by, refunded: +r.refunded_amount || 0, orderAmt: +r.order_amount || 0, qty: +r.return_quantity || 1,
    safet: r.safet_claim_id ? { id: r.safet_claim_id, state: r.safet_claim_state, amt: +r.safet_claim_reimbursement_amount || 0 } : null, deduction: (+r.refunded_amount || 0) + ((/seller/i.test(r.label_to_be_paid_by || '') ? +r.label_cost : 0) || 0), review: { photo: 'none' } }));
  // refunds posted in Finances with no return request = concessions / A-to-z / refund-at-first-scan
  const seen = new Set(cases.map(c => c.po));
  for (const f of (D.amz && D.amz.fin) || []) { if (!/refund/i.test(f[2] || '') || seen.has(f[4])) continue; seen.add(f[4]);
    cases.push({ ch: 'amz', po: f[4], part: f[5], kind: 'Refund (no return)', issue: 'Refund', detail: f[8] || 'Refund posted in Seller Central', comment: '', photos: 0, requested: String(f[1]).slice(0, 10), refunded: Math.abs(+f[7] || 0), deduction: Math.abs(+f[7] || 0), review: { photo: 'none' } }); }
  return cases;
}
function verifyCase(c, ctx) {
  const F = [], add = (v, owner, text, action) => F.push({ v, owner, text, action });
  const P = M.P[c.part] || {}, wl = (D.wfListing || {}).listings || {}, L = wl[P.listing || P.fam] || {}, pol = (D.incidents || {}).policy || {};
  const line = M.lines.find(l => l.po === c.po && l.part === c.part), paid = line ? line.price * line.qty : null;
  const lst = (listingModel().cross || []).filter(x => x.part === c.part);
  const sameSku = ctx.cases.filter(x => x.part === c.part && x.ch === c.ch && /damag/i.test(x.issue));
  const days = c.delivered && line ? diffDays(line.date, c.delivered) : null;
  if (c.ch === 'wf') {
    const dmg = /damag|defect|broken/i.test(c.issue + ' ' + c.detail);
    if (c.review && c.review.photo === 'mismatch') add('dispute', 'Wayfair', 'Customer photos do not show this product. ' + (c.review.note || ''), `Dispute the ${usd(c.deduction, 2)} deduction: the photos show a different item. CastleGate picks and ships, so either the customer filed against the wrong order or the warehouse shipped another item — neither is a supplier cost.`);
    if (c.review && c.review.photo === 'listing-conflict') add('ours', 'Us', c.review.note, 'Fix the listing on both channels (images, hardware-finish attribute, description) so the next buyer gets what the page shows.');
    if (dmg && (c.photos || 0) === 0 && c.deduction > 0) add('evidence', 'Wayfair', `Deducted ${usd(c.deduction, 2)} with no photos on the case.`, 'Ask Wayfair for the damage photos / carrier report before accepting the charge.');
    if (dmg && pol.dda && c.deduction > 0 && !(c.review && c.review.photo === 'mismatch')) add(sameSku.length >= 3 ? 'review' : 'dispute', 'Wayfair', `Damage charged per incident although the account has a ${pct(pol.dda)} Damage & Defect Allowance. The DDA pays for freight damage and one-off defects reported within ${pol.incidentPeriodDays || 30} days.`, sameSku.length >= 3 ? `${c.part} has ${sameSku.length} damage cases — Wayfair can treat this as a recurring defect or insufficient packaging (outside the DDA). Ask for the reason code; meanwhile upgrade the packaging.` : 'Ask Wayfair for the deduction reason code; dispute unless they cite insufficient packaging or a recurring defect.');
    if (dmg && /drop|heard|carrier|box|transit|arriv/i.test(c.comment + ' ' + c.detail)) add('review', 'Carrier', 'The customer describes damage in transit (box / drop-off).', 'Freight damage → covered by the DDA; attach the customer\'s note to the dispute.');
    if (sameSku.length >= 2 && dmg) add('ours', 'Us', `${sameSku.length} damage cases on ${c.part} (${pct(((D.incidents || {}).portal || {}).parts ? (((D.incidents.portal.parts.find(p => p[0] === c.part)) || [])[2] || 0) : 0)} incident rate vs ${pct(((D.incidents || {}).portal || {}).classIncident)} class benchmark).`, /KFFX|UDD2|D9YA|Z9IT|K89O|KBKN/.test(c.part) ? 'Small-parcel vanity with a ceramic/stone top: add corner blocks and a top-board for the sink, and run a drop test before the next PO.' : 'Review carton strength, corner protection and fixing of the countertop for this SKU.');
    if (paid != null && c.deduction > paid * 1.02) add('dispute', 'Wayfair', `Deduction ${usd(c.deduction, 2)} is higher than the wholesale paid for this order (${usd(paid, 2)}).`, 'Dispute the excess above the wholesale amount.');
    if (days != null && days > (pol.incidentPeriodDays || 30)) add('review', 'Wayfair', `Reported ${days} days after the order — outside the ${pol.incidentPeriodDays || 30}-day incident period.`, 'Outside the DDA window it is a warranty claim; Wayfair should send a credit request rather than deduct.');
    if (/mis-?information|not as described|match/i.test(c.issue + ' ' + c.detail) && !(c.review && c.review.photo === 'listing-conflict')) {
      if ((L.notes || []).length || lst.length) add('ours', 'Us', `The listing has known inconsistencies: ${[...(L.notes || []), ...lst.map(x => `${x.field} Amazon "${x.amz}" vs Wayfair "${x.wf}"`)].join('; ')}.`, 'Correct the listing; the claim is probably valid.');
      else add('evidence', 'Customer', 'No inconsistency found in the listing data.', 'Ask Wayfair which detail did not match before accepting.');
    }
    if (/size|fit|dimension/i.test(c.issue + ' ' + c.detail)) {
      if ((L.reqMissing || []).some(x => /depth|width|height/i.test(x))) add('ours', 'Us', `"Wrong size" while the Wayfair listing is missing ${L.reqMissing.filter(x => /depth|width|height/i.test(x)).join(', ')} — size filters could not exclude this vanity.`, 'Fill the dimension attributes; the return itself is buyer remorse (handled under Wayfair-Managed Returns).');
      else add('valid', 'Customer', 'Buyer remorse — the listing dimensions are complete.', 'Nothing to dispute.');
    }
    if (c.kind === 'Return' && c.deduction > 0 && paid) { const exp = paid * 0.96 * 0.75; add(Math.abs(c.deduction - exp) / exp < 0.12 || Math.abs(c.deduction - paid * 0.75) / (paid * 0.75) < 0.05 ? 'valid' : 'review', 'Wayfair', `Return credit ${usd(c.deduction, 2)} vs ${usd(exp, 2)} expected under Wayfair-Managed Returns (paid ${usd(paid, 2)} × 96% × 75%).`, 'Matches the program terms unless flagged.'); }
    if (c.review && c.review.photo === 'pending' && c.photos) { if (c.deduction > 0 && !(c.media || []).length) add('evidence', 'Wayfair', c.review.note || `${c.photos} photos listed but not viewable.`, 'Ask Wayfair to re-attach the customer photos before accepting the charge.'); else add('review', 'Us', c.review.note || `${c.photos} photos not yet reviewed.`, 'Compare the photos with the SKU images; the weekly check records the result.'); }
    if (/^u+$|^\.+$|^x+$/i.test((c.comment || '').trim())) add('evidence', 'Customer', `Meaningless comment ("${c.comment}") and ${c.photos ? c.photos + ' photos' : 'no photos'}.`, c.deduction ? 'Dispute: no usable description of the damage.' : 'Watch: if a deduction follows, dispute it.');
  } else {
    // Amazon
    if (c.kind === 'A-to-z claim') add('review', 'Amazon', 'A-to-z Guarantee claim.', 'Respond in Seller Central › Performance › A-to-z claims within 72 h; claims count against Order Defect Rate.');
    if (/not as described|inaccurate|different|wrong item/i.test(c.issue + ' ' + c.detail + ' ' + c.comment)) { if (lst.length) add('ours', 'Us', `"Not as described" while specs differ between channels: ${lst.map(x => x.field).join(', ')}.`, 'Align the listing with the spec sheet.'); else add('evidence', 'Customer', '"Not as described" — listing data is consistent.', 'If the item comes back used or different, file a SafeT claim.'); }
    if (/defect|damag|broken/i.test(c.issue + ' ' + c.detail)) add('review', 'Carrier', 'Damaged / defective on a Multichannel (CastleGate) shipment.', 'Ask the customer for photos; if transit damage, raise it with Wayfair Multichannel (Partner Home ticket) and keep Amazon\'s return label on the seller only if in policy.');
    if (c.refunded > 0 && !c.returnDelivered && c.requested && diffDays(c.requested, M.today) > 14) add('dispute', 'Amazon', `Refunded ${usd(c.refunded, 2)} but the item has not been returned after ${diffDays(c.requested, M.today)} days.`, 'File a SafeT claim (Seller Central › Orders › SafeT claims) for the refund on an unreturned item.');
    if (c.orderAmt && c.refunded > c.orderAmt * 1.01) add('dispute', 'Amazon', `Refund ${usd(c.refunded, 2)} exceeds the order amount ${usd(c.orderAmt, 2)}.`, 'Open a case with Selling Partner Support for the excess.');
    if (/n/i.test(c.inPolicy || '') ) add('dispute', 'Amazon', 'Return outside Amazon\'s return policy.', 'Decline or request reimbursement via SafeT if Amazon authorized it.');
    if (c.safet) add('review', 'Amazon', `SafeT claim ${c.safet.id} — ${c.safet.state}${c.safet.amt ? ', reimbursed ' + usd(c.safet.amt, 2) : ''}.`, 'Track until closed.');
    if (/seller/i.test(c.labelPaidBy || '') && c.labelCost) add('review', 'Us', `Return label ${usd(c.labelCost, 2)} paid by us.`, /customer|remorse|no longer|mistake|better price|ordered by/i.test(c.issue) ? 'Buyer-remorse return: the label should be charged to the customer — check the return settings.' : 'Expected for defect / not-as-described returns.');
    if (c.kind === 'Refund (no return)') add('review', 'Amazon', `Refund of ${usd(c.refunded, 2)} with no return request.`, 'Check whether it was an A-to-z, a concession or a refund-at-first-scan; reimbursement via SafeT may apply.');
  }
  if (!F.length) add('valid', c.ch === 'wf' ? 'Customer' : 'Customer', 'No conflict found with the product data, listing or policy.', 'No action.');
  const top = F.slice().sort((a, b) => VERDICT[a.v][2] - VERDICT[b.v][2])[0];
  const recover = top.v === 'dispute' || top.v === 'evidence' ? c.deduction || 0 : 0;
  return { findings: F, verdict: top.v, owner: top.owner, recover, paid, line };
}
function ticketText(c, V) {
  const P = M.P[c.part] || {};
  const reasons = V.findings.filter(f => f.v === 'dispute' || f.v === 'evidence').map(f => '- ' + f.text).join('\n');
  return c.ch === 'wf' ? `Subject: Deduction dispute — PO ${c.po} / Part ${c.part} (${usd(c.deduction, 2)})

Hello Wayfair team,

We would like to dispute the ${usd(c.deduction, 2)} deduction on PO ${c.po} (part ${c.part}, ${P.name || ''}${P.listing ? ', listing ' + P.listing : ''}), incident "${c.issue}" delivered ${dLong(c.delivered)}.

${reasons}

This order was fulfilled from CastleGate, and our account has a ${pct(((D.incidents || {}).policy || {}).dda || 0.04)} Damage & Defect Allowance covering freight damage and one-off defects. Please reverse the deduction or share the reason code and the evidence (photos, carrier report) supporting it.

Thank you,
Lignarc / VHG Living Furniture` : `Subject: Reimbursement request — order ${c.po}${c.rma ? ' / RMA ' + c.rma : ''}

Hello Selling Partner Support,

${reasons}

Please review and reimburse ${usd(V.recover || c.refunded || 0, 2)}.

Thank you,
Lignarc`;
}
// open deductions the incident checks say we can dispute (verdict Dispute / Ask for evidence)
function recoverable() { const I = D.incidents || { cases: [] }, all = [...(I.cases || []).map(c => ({ ch: 'wf', ...c })), ...amzReturnCases()], ctx = { cases: all };
  const d = all.map(c => verifyCase(c, ctx)).filter(V => V.verdict === 'dispute' || V.verdict === 'evidence'); return { amt: sum(d, V => V.recover || 0), n: d.length }; }
function viewQuality() {
  const I = D.incidents || { cases: [] }, C = SER(), Pt = I.portal || {}, pol = I.policy || {};
  const all = [...(I.cases || []).map(c => ({ ch: 'wf', ...c })), ...amzReturnCases()].filter(c => (S.platform === 'all' || c.ch === S.platform) && passProd(c.part));
  const ctx = { cases: all };
  const cases = all.map(c => { const V = verifyCase(c, ctx); return { ...c, p: M.P[c.part] || {}, V }; });
  const issueColor = k => ({ 'Damaged': C[0], 'Mis-information': C[1], 'Wrong size': C[2] })[k] || C[3];
  const byIssue = [...groupBy(cases, c => c.issue)].map(([k, cs]) => ({ label: k, v: cs.length, color: issueColor(k), extra: [['SKUs', [...new Set(cs.map(c => c.part))].join(', ')], ['Deducted', usd(sum(cs, c => c.deduction || 0), 2)]] }));
  const ded = sum(cases, c => c.deduction || 0), disp = cases.filter(c => c.V.verdict === 'dispute' || c.V.verdict === 'evidence'), rec = sum(disp, c => c.V.recover);
  const ours = cases.filter(c => c.V.findings.some(f => f.owner === 'Us' && (f.v === 'ours')));
  const amzN = cases.filter(c => c.ch === 'amz').length;
  const vTag = v => `<span class="tag ${VERDICT[v][1]}">${VERDICT[v][0]}</span>`;
  const chT = ch => `<span class="tag ${ch === 'amz' ? 'tt' : ''}">${ch === 'amz' ? 'Amazon' : 'Wayfair'}</span>`;
  const ownerC = { Us: 'var(--warn)', Wayfair: 'var(--crit)', Amazon: 'var(--crit)', Carrier: 'var(--s4)', Customer: 'var(--good)' };
  const caseCard = c => `<article class="case glass v-${c.V.verdict}">
      <header><div class="sku">${(() => { const m = listingModel(), w = m.wf.find(x => x.part === c.part), a = m.amz.find(x => x.part === c.part); const src = (a && a.img) || (w && w.img); return src ? `<img class="lthumb" loading="lazy" src="${esc(src)}" data-alt="${esc(w && w.img && w.img !== src ? w.img : '')}" alt="">` : `<span class="dot" style="background:${colColor(c.p.col)}"></span>`; })()}<div><b>${esc(c.part)}</b> ${chT(c.ch)}<small>${esc((c.p.name || '').replace(/ with .*/i, ''))}${c.p.color ? ' · ' + esc(c.p.color) : ''}</small></div></div>${vTag(c.V.verdict)}</header>
      <h4><span class="tag issue" style="--c:${issueColor(c.issue)}">${esc(c.issue)}</span> <span data-notr>${esc(c.detail)}</span></h4>
      ${c.comment ? `<blockquote data-notr>“${esc(c.comment)}”</blockquote>` : '<p class="sub nocomment">Customer left no comment</p>'}
      <dl><div><dt>${c.ch === 'amz' ? 'Order' : 'PO'}</dt><dd>${esc(c.po)}${c.tt ? ' <span class="tag tt">Tried &amp; True</span>' : ''}</dd></div><div><dt>${c.ch === 'amz' ? 'Requested' : 'Delivered'}</dt><dd>${dLong(c.delivered || c.requested)}${c.state ? ' · ' + esc(c.state) : ''}</dd></div><div><dt>Photos</dt><dd>${c.photos || '—'}${c.review && c.review.photo && c.review.photo !== 'none' ? ` · <b>${esc({ match: 'match the SKU', mismatch: 'NOT this SKU', pending: 'not reviewed', 'listing-conflict': 'show a listing error' }[c.review.photo] || c.review.photo)}</b>` : ''}</dd></div><div><dt>${c.ch === 'amz' ? 'Refunded' : 'Deducted'}</dt><dd class="${c.deduction ? 'neg' : ''}">${c.deduction ? usd(c.deduction, 2) : 'None'}</dd></div>${c.V.paid != null ? `<div><dt>Wholesale paid</dt><dd>${usd(c.V.paid, 2)}</dd></div>` : ''}</dl>
      ${(() => { const files = c.media || ((D.incidentMedia || {})[c.po] || {}).files || []; return files.length ? `<div class="cphotos">${files.map((f, i) => `<a target="_blank" rel="noopener" title="Customer photo ${i + 1}"><img data-media="${esc(f)}" alt="Customer photo ${i + 1}"></a>`).join('')}</div>` : (c.photos ? `<p class="sub nocomment">${c.photos} customer photo${c.photos > 1 ? 's' : ''} in Partner Home — not synced yet</p>` : ''); })()}
      <ul class="findings">${c.V.findings.map(f => `<li class="f-${f.v}"><span class="own" style="--c:${ownerC[f.owner] || 'var(--axis)'}">${esc(f.owner)}</span><div><b>${esc(f.text)}</b><em>${esc(f.action)}</em></div></li>`).join('')}</ul>
      ${c.V.verdict === 'dispute' || c.V.verdict === 'evidence' ? `<details class="ticket"><summary>Ticket text to send ${c.ch === 'amz' ? 'Amazon' : 'Wayfair'}</summary><textarea readonly rows="12">${esc(ticketText(c, c.V))}</textarea><button type="button" class="btn-copy" data-copy>Copy</button></details>` : ''}
    </article>`;
  const parts = (Pt.parts || []).filter(p => passProd(p[0]) && S.platform !== 'amz').map(p => ({ part: p[0], listing: p[1], rate: p[2], n: p[3], delivered: p[4], brr: p[5], ret: p[6], parcel: p[8], last: p[9], ded: p[10], col: (M.P[p[0]] || {}).col }));
  return `${pageHead('Incidents &amp; Returns', `Wayfair cases from Partner Home (checked ${dLong(I.asOf)}, weekly) · Amazon returns, A-to-z and refunds via SP-API every hour · every case is checked against the order, product data, listing, photos and policy`)}
  <div class="grid g-kpi k3">
    ${kpi('Cases', n0(cases.length), `${n0(cases.filter(c => c.ch === 'wf').length)} Wayfair · ${n0(amzN)} Amazon`)}
    ${S.platform !== 'amz' ? kpi('Wayfair incident rate', pct(Pt.incidentRate), `class benchmark ${pct(Pt.classIncident)} · buyer-remorse returns ${pct(Pt.brrRate)} vs ${pct(Pt.classBrr)}`, 'Partner Home › Incidents and Resolutions Performance (rolling 6 months, by delivery date).') : kpi('Amazon returns', n0(amzN), 'merchant-fulfilled returns + refunds without return')}
    ${kpi('Deducted / refunded', usd(ded, 2), `${n0(cases.filter(c => c.deduction > 0).length)} cases with a charge`)}
    ${kpi('Recoverable — dispute', usd(rec, 2), `${n0(disp.length)} cases: raise a ticket`, 'Cases whose strongest finding is "Dispute" or "Ask for evidence".')}
    ${kpi('Our fixes', n0(ours.length), 'listing errors, packaging, missing dimensions')}
    ${S.platform !== 'amz' ? kpi('Replacement parts shipped', pct(Pt.partsShipped), `${n0(Pt.partsRequested || 0)} requested · DDA ${pct(pol.dda)}`, 'Unfulfilled replacement-part requests are charged outside the DDA.') : ''}
  </div>
  ${disp.length ? `<div class="alert crit"><span class="ic">!</span><div><b>${disp.length} case${disp.length > 1 ? 's' : ''} to dispute — ${usd(rec, 2)} recoverable</b><span>${disp.map(c => `${esc(c.part)} ${esc(c.po)} (${usd(c.deduction || 0, 2)}): ${esc(VERDICT[c.V.verdict][0].toLowerCase())}`).join(' · ')}. Each card below has the ticket text ready to copy.</span></div></div>` : ''}
  ${S.platform !== 'amz' && pol.dda ? `<div class="alert warn"><span class="ic">i</span><div><b>Damage &amp; Defect Allowance ${pct(pol.dda)} is active</b><span>${esc(pol.ddaCovers)}. Excluded: ${esc(pol.ddaExcludes)}. Per-incident damage deductions on top of the allowance need a reason code from Wayfair. <a href="${esc(pol.policyUrl)}" target="_blank" rel="noopener">Wayfair DDA policy</a></span></div></div>` : ''}
  ${amzN === 0 && S.platform !== 'wf' ? '<div class="alert info"><span class="ic">i</span><div><b>Amazon: no returns or refunds so far</b><span>Returns, A-to-z claims, SafeT claims and refunds sync hourly from the Amazon returns report and Finances; any new case appears here automatically with the same checks.</span></div></div>' : ''}
  <h2 class="sec-title">Cases and verdicts</h2>
  <div class="cases">${cases.sort((x, y) => VERDICT[x.V.verdict][2] - VERDICT[y.V.verdict][2] || (y.deduction || 0) - (x.deduction || 0)).map(caseCard).join('') || '<div class="empty">No cases for the current filters</div>'}</div>
  <div class="grid g-2">
    ${card('By issue', 'Number of cases (both channels)', hbars(byIssue.filter(x => x.v).sort((x, y) => y.v - x.v).map(x => ({ ...x, color: undefined })), { fmt: n0 }))}
    ${card('Who is responsible', 'Share of cases by the owner of the strongest finding', donut(Object.entries(cases.reduce((o, c) => (o[c.V.owner] = (o[c.V.owner] || 0) + 1, o), {})).map(([k, v]) => ({ label: k, v, color: ownerC[k] || C[3], extra: [['Deducted', usd(sum(cases.filter(c => c.V.owner === k), c => c.deduction || 0), 2)]] })), { fmt: n0, center: n0(cases.length), sub: 'cases' }))}
  </div>
  ${parts.length ? card('By SKU — Partner Home ' + chOnly('wf'), 'Incident rate vs the Vanities class benchmark (' + pct(Pt.classIncident) + '), deliveries in the last 6 months', table('qsku', [{ k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'listing', l: 'Listing' }, { k: 'parcel', l: 'Parcel' }, { k: 'delivered', l: 'Delivered', num: true }, { k: 'n', l: 'Incidents', num: true }, { k: 'rate', l: 'Incident rate', num: true, f: v => `<b style="color:${v > (Pt.classIncident || 0.1) ? 'var(--crit-ink)' : 'inherit'}">${pct(v)}</b>` }, { k: 'ret', l: 'Returns', num: true }, { k: 'brr', l: 'Return rate', num: true, f: v => pct(v) }, { k: 'ded', l: 'Deducted', num: true, f: v => v ? usd(v, 2) : '—' }, { k: 'last', l: 'Last delivery', f: v => dLong(v) }], parts, { def: { k: 'rate', d: 'desc' } })) : ''}
  <p class="note">Checks: photo review (does the photo show this SKU?), photo evidence for charged damage, DDA coverage (freight damage / one-off defects within ${pol.incidentPeriodDays || 30} days), recurring damage on the same SKU, deduction vs wholesale paid, listing conflicts and missing dimensions for "not as described" / "wrong size", Wayfair-Managed Returns credit, Amazon refunds on unreturned items (SafeT), out-of-policy returns, label cost and A-to-z claims. Photos are reviewed weekly (Wayfair's photo viewer is currently returning errors for new cases).</p>`;
}

function viewInventory() {
  const [f, t] = range();
  const inv = (D.wf.inv || []).filter(r => passProd(r[0]));
  const sold30 = {}; for (const x of M.pieces) if (x.ok && x.date > addDays(M.today, -30)) sold30[x.part] = (sold30[x.part] || 0) + x.qty;
  const lastCogs = part => { const L = M.layers[part]; return L && L.length ? L[L.length - 1].cogs : 0; };
  const rows = inv.map(r => { const p = M.P[r[0]] || {}; const v = (sold30[r[0]] || 0) / 30; return { part: r[0], col: p.col, size: p.size, color: p.color, type: p.type, onHand: r[2] || 0, avail: r[3] || 0, sold30: sold30[r[0]] || 0, cover: v ? (r[2] || 0) / v : null, value: (r[2] || 0) * lastCogs(r[0]) }; });
  const shownRows = S.hideZero ? rows.filter(r => r.onHand > 0 || r.sold30 > 0) : rows;
  const tot = { onHand: sum(rows, r => r.onHand), avail: sum(rows, r => r.avail), value: sum(rows, r => r.value) };
  const v30 = sum(Object.entries(sold30).filter(([p]) => passProd(p)), ([, v]) => v) / 30;
  const posShown = M.pos.filter(p => !S.f.po.size || S.f.po.has(p.id));
  const openInb = (D.wf.inb || []).filter(x => x.status === 'OPEN');
  const inbUnits = sum(openInb, x => sum(x.items || [], i => i[1] || 0));
  const poCards = posShown.map(po => {
    const fi = freeInfo(po), inb = po.inb || {};
    const LY = Object.entries(M.layers).flatMap(([part, ls]) => ls.filter(l => l.po === po.id).map(l => ({ part, ...l })));
    if (!fi) return card(esc(po.id), `${esc(po.whs || '')} · ${esc(inb.po || '')} · ${inb.status === 'OPEN' ? 'in transit' : 'no receiving date yet'}`, `<div class="grid g-kpi" style="gap:10px"><div class="kpi"><div class="lbl">ETA port</div><div class="val" style="font-size:22px">${inb.eta ? dLong(inb.eta) : '—'}</div></div><div class="kpi"><div class="lbl">Container</div><div class="val" style="font-size:18px">${esc(inb.container || '—')}</div></div><div class="kpi"><div class="lbl">Cost sheet</div><div class="val" style="font-size:18px">${(po.items || []).length ? 'On file' : 'Pending'}</div></div></div><p class="note">The 90 free storage days start at Receiving Start. ${(po.items || []).length ? '' : 'Send this PO\'s cost sheet (FOB per factory, freight, duty) so its units get their own landed cost.'}</p>`);
    const ms = inb.milestones || {}; const pctUsed = Math.max(0, Math.min(1, fi.used / 90));
    const stp = [['PO created', inb.created], ['Left origin', inb.loadAtd || ms.ATD], ['US port', inb.portAta || ms.ATA], ['Gated out', inb.gatedOut || ms.GATED_OUT_AT_DESTINATION_PORT], ['Receiving start', po.recv]];
    return `<section class="card glass cg-po"><div class="cg-top"><div><h3>${esc(po.id)} <span class="pill ${inb.status === 'COMPLETED' ? 'good' : 'info'}"><i></i>${esc(inb.status || 'Received')}</span></h3><p class="sub">${esc(po.whs)} · ${esc(inb.po || '')} · ${esc(inb.dest || '')} · ${esc(inb.container || '')}${po.factory ? ' · ' + esc(po.factory) : ''}</p></div>
      <div style="text-align:right"><div class="cg-days"><b>${Math.max(0, fi.left)}</b><span>free days left</span></div><span class="pill ${fi.left <= 14 ? 'crit' : fi.left <= 45 ? 'warn' : 'good'}"><i></i>Fees start ${dLong(fi.end)}</span></div></div>
      <div><div class="free-bar"><i style="width:${pctUsed * 100}%"></i></div><div class="legend-row" style="margin-top:6px"><span>Received ${dLong(po.recv)}</span><span>Day ${Math.min(90, fi.used)}/90</span><span>${dLong(fi.end)}</span></div></div>
      <div class="timeline">${stp.map(([l, d]) => `<div class="st ${d ? 'done' : ''}"><b>${l}</b>${d ? dLong(d) : '—'}</div>`).join('')}</div>
      <div class="grid g-kpi" style="gap:10px">
        <div><div class="sub">Received</div><b style="font-size:22px">${n0(fi.recvU)}</b></div><div><div class="sub">Sold (FIFO)</div><b style="font-size:22px">${n0(fi.sold)}</b></div><div><div class="sub">Remaining</div><b style="font-size:22px">${n0(fi.remain)}</b></div><div><div class="sub">Sell-through</div><b style="font-size:22px">${pct(fi.recvU ? fi.sold / fi.recvU : 0)}</b></div><div><div class="sub">Stock value (landed)</div><b style="font-size:22px">${usd(sum(LY, l => l.left * l.cogs))}</b></div>
      </div>
      ${table('po-' + po.id, [{ k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'qty', l: 'Received', num: true }, { k: 'sold', l: 'Sold', num: true, sv: r => r.qty - r.left, f: (v, r) => `${n0(r.qty - r.left - (r.adj || 0))}${r.adj ? ` <span class="adj-tag" data-tip="${esc(L(`${r.adj} unit(s) are no longer sellable at CastleGate but have no order in the data (damaged, removed, lost or not yet synced). Remaining is matched to the warehouse count.`, `${r.adj} unit không còn bán được ở kho CastleGate nhưng không có đơn trong dữ liệu (hỏng, rút hàng, thất lạc hoặc đơn chưa đồng bộ). Cột Còn lại đã khớp theo tồn kho thực tế.`))}">+${r.adj} ${L('adj.', 'đ/c kho')}</span>` : ''}` }, { k: 'left', l: 'Remaining', num: true }, { k: 'st', l: 'Sell-through', num: true, sv: r => (r.qty - r.left) / r.qty, f: (v, r) => `${pct((r.qty - r.left) / r.qty)}<span class="mini-bar" style="width:${Math.round((r.qty - r.left) / r.qty * 50)}px"></span>` }, { k: 'fob', l: 'FOB', num: true, f: v => usd(v, 2) }, { k: 'cogs', l: 'Landed', num: true, f: v => usd(v, 2) }], LY.filter(l => passProd(l.part)), { def: { k: 'left', d: 'desc' } })}
    </section>`;
  }).join('');
  return `${pageHead('Inventory &amp; POs', 'CastleGate stock today · PO cost layers · 90-day free storage countdown')}
  <div class="grid g-kpi k5">
    ${kpi('On hand', n0(tot.onHand) + '<small>units</small>', `${n0(rows.filter(r => r.onHand > 0).length)} of ${n0(rows.length)} SKUs in stock`)}
    ${kpi('Available', n0(tot.avail) + '<small>units</small>', 'Fulfillable at CastleGate')}
    ${kpi('Stock value', usd(tot.value), 'At latest landed cost')}
    ${kpi('Days of cover', v30 ? n0(tot.onHand / v30) : '—', `${nf1.format(v30 * 30)} units sold in the last 30 days`)}
    ${kpi('Inbound', n0(openInb.length) + `<small>${openInb.length === 1 ? 'shipment' : 'shipments'}</small>`, inbUnits ? n0(inbUnits) + ' units' : 'quantities pending cost sheet')}
  </div>
  ${poCards || '<div class="empty">No PO matches the PO filter</div>'}
  ${card('CastleGate inventory ' + chOnly('shared'), 'Live from the Wayfair inventory API', table('inv', [{ k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'col', l: 'Collection' }, { k: 'size', l: 'Size', f: v => sizeLbl(v), sv: r => r.size || 0 }, { k: 'color', l: 'Color' }, { k: 'onHand', l: 'On hand', num: true }, { k: 'avail', l: 'Available', num: true }, { k: 'sold30', l: 'Sold 30d', num: true }, { k: 'cover', l: 'Days of cover', num: true, f: v => v == null ? '—' : n0(v) }, { k: 'value', l: 'Value', num: true, f: v => usd(v) }], shownRows, { def: { k: 'onHand', d: 'desc' }, foot: { part: 'Total', onHand: tot.onHand, avail: tot.avail, sold30: sum(rows, r => r.sold30), value: tot.value } }),
    { actions: `<button class="view-toggle" data-act="hideZero" aria-pressed="${S.hideZero}">${S.hideZero ? 'Show all SKUs' : 'Hide zero-stock SKUs'}</button>` })}`;
}

// ---------------- sidebar ----------------
function options(key) {
  const P = M.P, cnt = {}; for (const x of M.pieces) if (x.ok) { const v = key === 'po' ? x.layer : key === 'sku' ? x.part : key === 'size' ? String(x.size) : x[key]; cnt[v] = (cnt[v] || 0) + x.qty; }
  let vals;
  if (key === 'po') vals = [...new Set([...M.pos.map(p => p.id), ...Object.keys(cnt)])].filter(v => v && v !== '—');
  else if (key === 'sku') vals = Object.keys(P).sort((a, b) => (cnt[b] || 0) - (cnt[a] || 0) || a.localeCompare(b));
  else if (key === 'size') vals = [...new Set(Object.values(P).map(p => String(p.size)))].sort((a, b) => (+a || 999) - (+b || 999));
  else vals = [...new Set(Object.values(P).map(p => p[key]).filter(Boolean))].sort();
  return vals.map(v => ({ v, label: key === 'size' ? (v === 'null' ? 'No size (cart)' : sizeLbl(v)) : key === 'sku' ? `${v} · ${(P[v] && P[v].col) || ''} ${P[v] && P[v].size ? sizeLbl(P[v].size) : ''} ${(P[v] && P[v].color) || ''}` : v, n: cnt[v] || 0 }));
}
function renderSidebar() {
  const [f, t] = range();
  const presets = [['7d', '7D'], ['30d', '30D'], ['90d', '90D'], ['mtd', 'MTD'], ['qtd', 'QTD'], ['ytd', 'YTD'], ['all', 'All']];
  const ms = (k, lbl) => { const sel = S.f[k], opts = options(k); const txt = sel.size ? (sel.size === 1 ? (k === 'size' ? sizeLbl([...sel][0]) : [...sel][0]) : sel.size + ' selected') : 'All';
    return `<details class="ms" data-ms="${k}"${S.open[k] ? ' open' : ''}><summary><span>${lbl}</span><em class="${sel.size ? '' : 'all'}">${esc(txt)}</em></summary><div class="ms-list">${opts.length > 6 ? `<input class="ms-q" type="search" data-msq="${k}" placeholder="${esc(L('Search…', 'Tìm kiếm…'))}" value="${esc((S.msq = S.msq || {})[k] || '')}" autocomplete="off">` : ''}${sel.size ? `<button class="ms-clear" data-clear="${k}">Clear</button>` : ''}${opts.map(o => `<label data-mst="${esc((o.v + ' ' + o.label).toLowerCase())}"${((S.msq = S.msq || {})[k] || '') && !(o.v + ' ' + o.label).toLowerCase().includes(((S.msq = S.msq || {})[k] || '').toLowerCase().trim()) ? ' hidden' : ''}><input type="checkbox" data-f="${k}" value="${esc(o.v)}"${sel.has(o.v) ? ' checked' : ''}><span>${esc(o.label)}</span><small>${o.n ? n0(o.n) : ''}</small></label>`).join('')}</div></details>`; };
  const nOn = FILTER_KEYS.reduce((s, [k]) => s + S.f[k].size, 0) + (S.platform !== 'all');
  $('#filterCount').textContent = nOn || '';
  $('#sidebar').innerHTML = `
    <div class="sb-head"><h2>Filters</h2><button class="link-btn" data-act="reset">Reset all</button></div>
    <div class="sb-sec"><span class="sb-lbl">Date range</span>
      <div class="chips">${presets.map(([k, l]) => `<button class="chip" data-preset="${k}" aria-pressed="${S.preset === k}">${l}</button>`).join('')}</div>
      <div class="dates"><input type="date" id="dFrom" value="${f}" max="${M.today}" aria-label="From"><input type="date" id="dTo" value="${t}" max="${M.today}" aria-label="To"></div>
      ${(() => { const cur = M.today.slice(0, 7), first = M.pieces.reduce((a, x) => x.date < a ? x.date : a, M.today).slice(0, 7), ms = [], ws = [], last = ym => ym + '-' + String(daysIn(ym)).padStart(2, '0');
        for (let m = cur; m >= first && ms.length < 36;) { ms.push(m); const [y, mm] = m.split('-').map(Number); m = mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`; }
        const w0 = weekStart(M.today); for (let i = 0; i < 26; i++) ws.push(addDays(w0, -7 * i));
        const selM = ms.find(m => f === m + '-01' && (t === last(m) || (m === cur && t === M.today))) || '', selW = ws.find(w => f === w && (t === addDays(w, 6) || (t === M.today && addDays(w, 6) > M.today))) || '';
        return `<div class="dates2" data-notr><label><span>${L('By month', 'Theo tháng')}</span><select id="dMonth"><option value="">${L('Choose month…', 'Chọn tháng…')}</option>${ms.map(m => `<option value="${m}"${m === selM ? ' selected' : ''}>${VI() ? `T${+m.slice(5)}/${m.slice(0, 4)}` : `${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}`}</option>`).join('')}</select></label><label><span>${L('By week', 'Theo tuần')}</span><select id="dWeek"><option value="">${L('Choose week…', 'Chọn tuần…')}</option>${ws.map(w => `<option value="${w}"${w === selW ? ' selected' : ''}>W${isoWeek(w)} · ${dV(w)}–${dV(addDays(w, 6))}</option>`).join('')}</select></label></div>`; })()}
      <label class="switch">Compare to previous period<input type="checkbox" id="cmp"${S.compare ? ' checked' : ''}></label>
      ${S.compare ? `<span class="range-note">vs <b>${dLong(prevRange()[0])} – ${dLong(prevRange()[1])}</b></span>` : ''}
    </div>
    <div class="sb-sec"><span class="sb-lbl">Platform</span><div class="seg">${[['all', 'All'], ['wf', 'Wayfair'], ['amz', 'Amazon']].map(([k, l]) => `<button data-plat="${k}" aria-pressed="${S.platform === k}">${l}</button>`).join('')}</div></div>
    <div class="sb-sec"><span class="sb-lbl">Product</span>${ms('col', 'Collection')}${ms('cat', 'Category')}${ms('type', 'Product type')}${ms('size', 'Size')}${ms('color', 'Color')}${ms('sku', 'SKU')}</div>
    <div class="sb-sec"><span class="sb-lbl">Shipment</span>${ms('po', 'PO')}</div>
`;
}

// ---------------- render & wiring ----------------
// ================= Deals & Promotions =================
/* Deals & Promotions tab.
 * Sources: Amazon order items (PromotionIds per sale, SP-API), Wayfair order lines (wholesale paid vs base cost = funded discount)
 * + Wayfair sale event per PO line (supplier-order API, when available), and the promotion list captured weekly from
 * Seller Central › Manage Promotions and Partner Home › Promotions (data.promos). Every sale is attributed to one promotion:
 * Amazon by promotion ID, Wayfair by sale event (API) or else by the shortest event window that covers the order date. */
const PR_BANDS = [[0, 0.005, 'Full price'], [0.005, 0.15, '1–15%'], [0.15, 0.25, '15–25%'], [0.25, 0.35, '25–35%'], [0.35, 0.45, '35–45%'], [0.45, 1.01, '45%+']];
const PR_STATE = { live: ['Live', 'good'], upcoming: ['Upcoming', 'tt'], open: ['Open for submission', 'warn'], ended: ['Ended', ''] };
const chName = c => c === 'amz' ? 'Amazon' : c === 'wf' ? 'Wayfair' : 'All channels';

function promoModel() {
  if (promoModel.c && promoModel.c.M === M) return promoModel.c;
  const PD = D.promos || { items: [], calendar: [] }, today = M.today;
  const items = (PD.items || []).map(p => ({ ...p, optOut: /opt out/i.test(p.name), state: p.end < today ? 'ended' : p.start > today ? (/open/i.test(p.status || '') ? 'open' : 'upcoming') : 'live' }));
  const cal = (PD.calendar || []).map(c => ({ ...c, state: c.end < today ? 'ended' : c.start > today ? 'upcoming' : 'live' }));
  const saleBy = new Map((((D.wf && D.wf.sale) || []).filter(r => r[4])).map(r => [r[0] + '|' + r[1], r]));
  const byName = new Map(items.map(p => [p.name.toLowerCase(), p]));
  const wfEv = items.filter(p => p.ch === 'wf' && !p.optOut);
  const cover = d => wfEv.filter(p => d >= p.start && d <= p.end).sort((a, b) => diffDays(a.start, a.end) - diffDays(b.start, b.end));
  const contrib = x => x.net - x.dda - x.cg - x.amzFee - (x.mcf || 0) - x.cogs;
  // one row per order line (FIFO pieces added back together)
  const sales = [];
  for (const [, ps] of groupBy(M.pieces.filter(x => x.ok && !x.tt), x => x.ch + '|' + x.po + '|' + x.part)) {
    const l = ps[0], qty = sum(ps, x => x.qty), rev = sum(ps, x => x.rev), net = sum(ps, x => x.net), promo = sum(ps, x => x.promo);
    let pid = null, how = 'no promotion';
    if (l.ch === 'amz') {
      const ids = String(l.promoIds || '').split('|').filter(Boolean), hit = items.find(p => p.ch === 'amz' && p.match && ids.some(id => id.startsWith(p.match)));
      if (hit) { pid = hit.id; how = 'promotion ID on the Amazon order'; } else if (promo > 0.005) how = 'discount, promotion not identified';
    } else {
      const s = saleBy.get(l.po + '|' + l.part), named = s && byName.get(String(s[4]).toLowerCase());
      if (named) { pid = named.id; how = 'Wayfair sale event on the PO'; }
      else if (promo > 0.005) { const c = cover(l.date)[0]; if (c) { pid = c.id; how = 'event running on the order date'; } else how = 'discount outside any listed event'; }
    }
    sales.push({ ch: l.ch, po: l.po, part: l.part, date: l.date, dow: l.dow, qty, rev, net, promo, depth: rev ? promo / rev : 0, contrib: sum(ps, contrib), pid, how, ev: (saleBy.get(l.po + '|' + l.part) || [])[4] || '' });
  }
  // effective selling days of each promotion = days on which it was the promotion that sales were attributed to
  const effDays = p => { if (p.start > today) return 0; let n = 0; const end = p.end < today ? p.end : today;
    for (let d = p.start; d <= end; d = addDays(d, 1)) { if (p.ch === 'amz' || (cover(d)[0] || {}).id === p.id) n++; } return n; };
  const chFirst = ch => (sales.filter(s => s.ch === ch).map(s => s.date).sort()[0]) || today;
  const chAvg = {}; for (const ch of ['wf', 'amz']) { const n = diffDays(chFirst(ch), today) + 1; chAvg[ch] = n > 0 ? sum(sales.filter(s => s.ch === ch), s => s.qty) / n : 0; }
  for (const p of items) {
    const ss = sales.filter(s => s.pid === p.id), days = effDays(p), units = sum(ss, s => s.qty), rev = sum(ss, s => s.rev), promo = sum(ss, s => s.promo);
    p.s = { orders: new Set(ss.map(s => s.po)).size, units, rev, net: sum(ss, s => s.net), promo, contrib: sum(ss, s => s.contrib), depth: rev ? promo / rev : null, days, upd: days ? units / days : null, lift: days && chAvg[p.ch] ? (units / days) / chAvg[p.ch] - 1 : null, skus: [...new Set(ss.map(s => s.part))] };
  }
  // unit economics at any discount depth (next unit's FIFO landed cost)
  const nextCost = part => { const L = M.layers[part] || []; const ly = L.find(x => x.left > 0) || L[L.length - 1]; return ly ? ly.cogs : 0; };
  const amzPrice = part => { const r = sales.filter(s => s.ch === 'amz' && s.part === part && s.qty).sort((a, b) => b.date.localeCompare(a.date))[0]; return r ? r.rev / r.qty : 0; };
  const econ = (ch, part) => {
    const P = M.P[part] || {}, c = nextCost(part);
    if (ch === 'wf') { const b = P.base || 0; if (!b) return null; const f = M.cgFee(part), k = b * (1 - M.A.dda);
      return { ch, part, list: b, retail: P.retail || b * 2, cost: c, fee: f, be: 1 - (f + c) / k, safe: 1 - (f + c + 0.10 * b) / k, at: d => b * (1 - d) * (1 - M.A.dda) - f - c }; }
    const pr = amzPrice(part); if (!pr) return null; const r = M.A.amzFeeRate || 0.055, mcf = M.A.amzMcf || 0, k = pr * (1 - r);
    return { ch, part, list: pr, retail: pr, cost: c, fee: mcf, be: 1 - (mcf + c) / k, safe: 1 - (mcf + c + 0.10 * pr) / k, at: d => pr * (1 - d) * (1 - r) - mcf - c };
  };
  // stock, pace and free-storage clock per SKU (stock is shared by both channels)
  const inv = {}; for (const r of (D.wf && D.wf.inv) || []) inv[r[0]] = { onHand: +r[2] || 0, avail: +r[3] || 0 };
  const v30 = {}; for (const s of sales) if (s.date > addDays(today, -30)) v30[s.part] = (v30[s.part] || 0) + s.qty;
  const freeLeft = part => { const ly = (M.layers[part] || []).find(x => x.left > 0); if (!ly) return null; const po = M.pos.find(p => p.id === ly.po); const fi = po && freeInfo(po); return fi ? { po: po.id, left: fi.left, end: fi.end } : null; };
  const out = { M, items, cal, sales, chAvg, econ, inv, v30, freeLeft, today, at: PD.at, src: PD.src };
  promoModel.c = out; return out;
}

// ---------- charts ----------
function promoGantt(m) {
  const today = m.today, w = Math.max(CW('full'), 760), LW = Math.min(250, w * 0.3), R = 12, T = 34, RH = 26;
  const rows = [];
  const push = (label, sub, list, kind) => rows.push({ label, sub, list, kind });
  const amz = m.items.filter(p => p.ch === 'amz'), wf = m.items.filter(p => p.ch === 'wf').sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
  if (S.platform !== 'wf') { for (const p of amz) push(p.name, p.type + ' · ' + (p.terms || ''), [p], 'promo'); }
  if (S.platform !== 'amz') for (const p of wf) push(p.name.replace(/^\[Opt Out\] /, '(opted out) '), p.type, [p], 'promo');
  for (const c of m.cal.filter(c => S.platform === 'all' || c.ch === 'all' || c.ch === S.platform)) push(c.name, chName(c.ch) + (c.confirmed ? ' · confirmed' : ' · expected'), [c], 'cal');
  if (!rows.length) return '<div class="empty">No promotions on file</div>';
  const starts = rows.flatMap(r => r.list.map(p => p.start)).sort();
  const x0 = [starts[0], addDays(today, -125)].sort().pop(), x1 = addDays(today, 95), span = diffDays(x0, x1);
  for (let i = rows.length - 1; i >= 0; i--) { const p = rows[i].list[0]; if (p.start > x1 || p.end < x0) rows.splice(i, 1); }
  const X = d => LW + (Math.max(0, Math.min(span, diffDays(x0, d))) / span) * (w - LW - R);
  const h = T + rows.length * RH + 8, C = SER();
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" class="gantt"><defs><pattern id="hatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="color-mix(in srgb, ${C[3]} 18%, transparent)"/><line x1="0" y1="0" x2="0" y2="6" stroke="${C[3]}" stroke-width="2" stroke-opacity=".55"/></pattern></defs><g class="grid">`;
  for (let d = x0.slice(0, 8) + '01'; d <= x1; d = addDays(d.slice(0, 8) + '28', 4).slice(0, 8) + '01') { if (d < x0) continue; const x = X(d); s += `<line x1="${x}" x2="${x}" y1="${T - 8}" y2="${h - 4}"/><text x="${x + 4}" y="${T - 14}">${esc(new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }))}</text>`; }
  s += `</g>`;
  rows.forEach((r, i) => {
    const y = T + i * RH, p = r.list[0], cy = y + RH / 2;
    if (i % 2 === 0) s += `<rect x="0" y="${y}" width="${w}" height="${RH}" fill="var(--glass-thin)"/>`;
    s += `<text x="8" y="${cy + 4}" class="g-lbl">${esc(r.label.length > 38 ? r.label.slice(0, 37) + '…' : r.label)}</text>`;
    const xa = X(p.start), xb = Math.max(X(addDays(p.end, 1)), xa + 3), st = r.kind === 'cal' ? 'cal' : p.state;
    const fill = st === 'cal' ? 'url(#hatch)' : st === 'live' ? C[0] : st === 'ended' ? 'var(--axis)' : st === 'open' ? 'transparent' : C[1];
    const ps = p.s || {};
    const tipR = r.kind === 'cal' ? [['Channel', chName(p.ch)], ['Dates', dLong(p.start) + ' – ' + dLong(p.end)], ['Status', p.confirmed ? 'Confirmed' : 'Expected — date not announced yet'], ...(p.note ? [['Note', p.note]] : [])]
      : [['Channel', chName(p.ch)], ['Type', p.type], ['Dates', dLong(p.start) + ' – ' + dLong(p.end)], ['Status', (PR_STATE[p.state] || [p.status])[0]], ...(p.terms ? [['Terms', p.terms]] : []), ...(p.skuCount ? [['SKUs submitted', String(p.skuCount)]] : []), ...(p.recommended ? [['SKUs recommended by Wayfair', String(p.recommended)]] : []), ...(p.deadline ? [['Submission deadline', dLong(p.deadline)]] : []),
        ['Orders · units', `${n0(ps.orders || 0)} · ${n0(ps.units || 0)}`], ['Revenue', usd(ps.rev || 0)], ['Avg discount', pct(ps.depth, 1)], ['Contribution', usd(ps.contrib || 0)]];
    s += `<g data-tip="${esc(tipRows(p.name, tipR))}"><rect class="hit" x="${LW}" y="${y}" width="${w - LW}" height="${RH}"/><rect x="${xa}" y="${y + 6}" width="${xb - xa}" height="${RH - 12}" rx="5" fill="${fill}" ${st === 'open' ? `stroke="${C[1]}" stroke-width="1.6" stroke-dasharray="4 3"` : ''} ${st === 'ended' ? 'fill-opacity=".7"' : ''}/>`;
    if (p.deadline && p.deadline >= x0) { const xd = X(p.deadline); s += `<path d="M${xd},${cy - 6}l5,6l-5,6l-5,-6z" fill="${p.deadline < today ? 'var(--axis)' : 'var(--crit)'}"/>`; }
    for (const o of m.sales.filter(o => o.pid === p.id && o.date >= x0)) s += `<circle cx="${X(o.date) + 2}" cy="${cy}" r="${Math.min(7, 2.5 + o.qty)}" fill="var(--ink)" fill-opacity=".72" stroke="var(--glass-strong)" stroke-width="1.5"/>`;
    s += `</g>`;
  });
  const xt = X(today); s += `<line x1="${xt}" x2="${xt}" y1="${T - 8}" y2="${h - 4}" stroke="var(--crit)" stroke-width="1.5"/><text x="${xt + 4}" y="${h - 6}" class="g-today">Today</text></svg>`;
  const lg = [['Live', C[0]], ['Upcoming / submitted', C[1]], ['Ended', 'var(--axis)']];
  return `<div class="chart gantt-wrap">${s}</div><div class="legend">${lg.map(([l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}<span><i style="background:transparent;border:1.5px dashed ${C[1]}"></i>Open for submission</span><span><i style="background:url(#hatch);background:color-mix(in srgb, ${C[3]} 30%, transparent)"></i>Retail calendar</span><span><i style="background:var(--crit);transform:rotate(45deg);border-radius:1px"></i>Submission deadline</span><span><i style="background:var(--ink);border-radius:50%"></i>Order (size = units)</span></div>`;
}

function promoDaily(m, f, t) {
  const w = CW('full'), h = 260, L = 40, R = 10, T = 14, B = 28, C = SER(), days = daysOf(f, t);
  const ss = m.sales.filter(s => s.date >= f && s.date <= t && (S.platform === 'all' || s.ch === S.platform) && passProd(s.part));
  const by = groupBy(ss, s => s.date), wfU = d => sum((by.get(d) || []).filter(s => s.ch === 'wf'), s => s.qty), amU = d => sum((by.get(d) || []).filter(s => s.ch === 'amz'), s => s.qty);
  const mx = nice(Math.max(1, ...days.map(d => wfU(d) + amU(d))), 3), cw = w - L - R, ch = h - T - B, band = cw / days.length, bw = Math.max(2, Math.min(18, band * 0.7));
  const y = v => T + ch - v / mx.max * ch, X = d => L + diffDays(f, d) * band;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let v = 0; v <= mx.max + 1e-9; v += mx.step) s += `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  s += `</g>`;
  // shaded windows: short events (≤ 7 days) and confirmed retail events
  const wins = [...m.items.filter(p => !p.optOut && diffDays(p.start, p.end) <= 6 && (S.platform === 'all' || p.ch === S.platform)), ...m.cal.filter(c => c.confirmed && (S.platform === 'all' || c.ch === 'all' || c.ch === S.platform))];
  for (const p of wins) { if (p.end < f || p.start > t) continue; const a = X(p.start < f ? f : p.start), b = X(addDays(p.end > t ? t : p.end, 1));
    s += `<g data-tip="${esc(tipRows(p.name, [['Dates', dLong(p.start) + ' – ' + dLong(p.end)], ['Channel', chName(p.ch)]]))}"><rect x="${a}" y="${T}" width="${b - a}" height="${ch}" fill="color-mix(in srgb, ${C[1]} 14%, transparent)"/></g>`; }
  days.forEach(d => { const a = wfU(d), b = amU(d), x = X(d) + (band - bw) / 2, lst = by.get(d) || [];
    if (!a && !b) return;
    s += `<g data-tip="${esc(tipRows(dLong(d), [['Wayfair units', n0(a), C[0]], ['Amazon units', n0(b), C[2]], ['Avg discount', pct(sum(lst, s => s.promo) / (sum(lst, s => s.rev) || 1), 1)], ['Promotions', [...new Set(lst.map(s => (m.items.find(p => p.id === s.pid) || {}).name).filter(Boolean))].join(', ') || '—']]))}"><rect class="hit" x="${X(d)}" y="${T}" width="${band}" height="${ch}"/>`;
    if (a) s += `<path d="${rr(x, y(a), bw, y(0) - y(a), 3)}" fill="${C[0]}"/>`;
    if (b) s += `<path d="${rr(x, y(a + b), bw, y(a) - y(a + b) - (a ? 2 : 0), 3)}" fill="${C[2]}"/>`;
    s += `</g>`; });
  const step = Math.ceil(days.length / Math.max(2, Math.floor(cw / 70)));
  days.forEach((d, i) => { if (i % step === 0) s += `<text x="${X(d) + band / 2}" y="${h - 8}" text-anchor="middle" class="g-axis">${esc(dShort(d))}</text>`; });
  s += `<line class="axis" x1="${L}" x2="${w - R}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
  return `<div class="chart">${s}</div><div class="legend"><span><i style="background:${C[0]}"></i>Wayfair units</span><span><i style="background:${C[2]}"></i>Amazon units</span><span><i style="background:color-mix(in srgb, ${C[1]} 30%, transparent)"></i>Short event / Black Friday window</span></div>`;
}

function promoScatter(m, ss) {
  if (!ss.length) return '<div class="empty">No sales</div>';
  const w = CW('half'), h = 300, L = 56, R = 12, T = 14, B = 34, C = SER();
  const ys = ss.map(s => s.qty ? s.contrib / s.qty : 0), lo = Math.min(0, ...ys), hi = Math.max(0, ...ys), pad = (hi - lo) * 0.1 || 10;
  const xmax = Math.max(0.5, Math.ceil(Math.max(...ss.map(s => s.depth)) * 10 + 0.5) / 10), y0 = lo - pad, y1 = hi + pad;
  const X = d => L + d / xmax * (w - L - R), Y = v => T + (y1 - v) / (y1 - y0) * (h - T - B);
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let d = 0; d <= xmax + 1e-9; d += 0.1) s += `<line x1="${X(d)}" x2="${X(d)}" y1="${T}" y2="${h - B}"/><text x="${X(d)}" y="${h - B + 16}" text-anchor="middle">${Math.round(d * 100)}%</text>`;
  const st = nice((y1 - y0), 4).step; for (let v = Math.ceil(y0 / st) * st; v <= y1; v += st) s += `<text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(usd(v))}</text>`;
  s += `</g><line x1="${L}" x2="${w - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--crit)" stroke-dasharray="4 3"/><text x="${w - R}" y="${Y(0) - 5}" text-anchor="end" class="g-axis" style="fill:var(--crit-ink)">break-even</text>`;
  for (const o of ss) { const v = o.qty ? o.contrib / o.qty : 0, P = m.items.find(p => p.id === o.pid);
    s += `<circle cx="${X(o.depth)}" cy="${Y(v)}" r="${Math.min(9, 4 + o.qty)}" fill="${o.ch === 'amz' ? C[2] : C[0]}" fill-opacity=".8" stroke="var(--glass-strong)" stroke-width="2" data-tip="${esc(tipRows(o.part + ' · ' + dLong(o.date), [['Channel', chName(o.ch)], ['Discount', pct(o.depth, 1)], ['Units', n0(o.qty)], ['Net / unit', usd(o.net / (o.qty || 1), 2)], ['Contribution / unit', usd(v, 2)], ['Promotion', P ? P.name : '—'], ['Matched by', o.how]]))}"/>`; }
  s += `<text x="${(L + w - R) / 2}" y="${h - 4}" text-anchor="middle" class="g-axis">Discount off list price</text></svg>`;
  return `<div class="chart">${s}</div><div class="legend"><span><i style="background:${C[0]}"></i>Wayfair order</span><span><i style="background:${C[2]}"></i>Amazon order</span><span>Dot size = units · y = contribution per unit after fees and landed cost (before ads)</span></div>`;
}

// ---------- recommendations ----------
function promoPlan(m) {
  const today = m.today, plan = [], ins = [];
  const C = (ch, part) => m.econ(ch, part);
  const wfParts = Object.keys(M.P).filter(k => M.P[k].base && passProd(k));
  const cover = part => { const v = (m.v30[part] || 0) / 30, st = (m.inv[part] || {}).onHand || 0; return { st, v, days: v ? st / v : (st ? Infinity : 0) }; };
  const shortWf = m.items.filter(p => p.ch === 'wf' && !p.optOut && p.state === 'ended' && diffDays(p.start, p.end) <= 6);
  const longWf = m.items.filter(p => p.ch === 'wf' && !p.optOut && diffDays(p.start, p.end) > 30 && p.s.days);
  const upd = L => { const d = sum(L, p => p.s.days); return d ? sum(L, p => p.s.units) / d : 0; };
  const shortUpd = upd(shortWf), longUpd = upd(longWf);
  const wfShortSales = m.sales.filter(s => s.ch === 'wf' && shortWf.some(p => p.id === s.pid));
  const med = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
  const evDepth = med(wfShortSales.map(s => s.depth)) ?? 0.3;
  if (shortUpd && longUpd) ins.push(`Short Wayfair events (2–5 days) sell <b>${shortUpd.toFixed(2)} units/day</b> vs <b>${longUpd.toFixed(2)}</b> on the always-on events — ${shortUpd > longUpd ? `${(shortUpd / longUpd).toFixed(1)}× more. Join every short event you qualify for.` : 'no better, so deep short events are not worth their margin.'}`);
  // 1) Wayfair events open for submission
  for (const ev of m.items.filter(p => p.ch === 'wf' && p.state === 'open' && S.platform !== 'amz')) {
    const go = [], skip = [];
    for (const part of wfParts) { const e = C('wf', part), cv = cover(part); if (!e || !cv.st) continue; (e.at(evDepth) > 0 ? go : skip).push({ part, e, cv }); }
    go.sort((a, b) => b.e.at(evDepth) - a.e.at(evDepth));
    const days = diffDays(ev.start, ev.end) + 1, estU = shortUpd * days, avgC = go.length ? sum(go, g => g.e.at(evDepth)) / go.length : 0, dl = diffDays(today, ev.deadline);
    plan.push({ pri: dl <= 7 ? 1 : 2, when: `Submit by ${dLong(ev.deadline)} (${dl} days) · runs ${dLong(ev.start)} – ${dLong(ev.end)}`, ch: 'wf', action: `Join "${ev.name}"`, skus: go.slice(0, 12).map(g => g.part), depth: `≤ ${pct(evDepth)}`,
      why: `Wayfair recommends ${ev.recommended || 'some'} SKUs. At ${pct(evDepth)} off (your median in past short events) these ${go.length} in-stock SKUs still earn money.${skip.length ? ` Keep out ${skip.map(g => g.part).join(', ')} — loses money at that depth (break-even ${skip.map(g => pct(Math.max(0, g.e.be))).join(', ')}).` : ''}`,
      impact: `≈ ${n0(Math.max(1, estU))} unit${Math.round(estU) > 1 ? 's' : ''} · ${usd(Math.max(1, estU) * avgC)} contribution` });
  }
  // 2) depth above break-even on live / upcoming promotions
  const live = m.items.filter(p => p.state === 'live' || p.state === 'upcoming');
  const deep = {};
  for (const s of m.sales.filter(s => s.date > addDays(today, -21) && s.pid)) { const e = C(s.ch, s.part); if (e && s.depth > e.be + 0.005) { const k = s.ch + '|' + s.part; (deep[k] = deep[k] || { ch: s.ch, part: s.part, e, n: 0, loss: 0, d: [] }); deep[k].n += s.qty; deep[k].loss += s.contrib; deep[k].d.push(s.depth); } }
  for (const g of Object.values(deep)) {
    if (S.platform !== 'all' && g.ch !== S.platform) continue;
    if (g.ch === 'amz' && m.items.some(p => p.ch === 'amz' && p.state === 'live' && diffDays(today, p.end) <= 14 && (p.skus || []).includes(g.part))) continue;
    const evs = live.filter(p => p.ch === g.ch && (p.ch === 'wf' || (p.skus || []).includes(g.part))).map(p => p.name);
    plan.push({ pri: 1, when: 'Now', ch: g.ch, action: g.ch === 'amz' ? `Reduce the Amazon discount on ${g.part}` : `Cap the funded discount on ${g.part}`, skus: [g.part], depth: `≤ ${pct(Math.max(0, g.e.safe))} (break-even ${pct(Math.max(0, g.e.be))})`,
      why: `Sold ${n0(g.n)} units in the last 3 weeks at ${pct(Math.min(...g.d))}–${pct(Math.max(...g.d))} off, above break-even: ${usd(Math.abs(g.loss))} of contribution lost. ${g.ch === 'wf' ? `In Partner Home › Promotions › ${evs.slice(0, 2).join(' / ') || 'the event'} › Manage Products, lower its discount or remove it.` : 'Coupons stack with Buy X Get Y; keep the combined discount under break-even or raise the list price.'}`,
      impact: `Stops ≈ ${usd(-g.loss / Math.max(1, g.n))} loss per unit` });
  }
  // 3) Amazon coupon / promotion ending soon
  for (const p of m.items.filter(p => p.ch === 'amz' && p.state === 'live' && diffDays(today, p.end) <= 14 && S.platform !== 'wf')) {
    const part = (p.skus || [])[0], e = part && C('amz', part); if (!e) continue;
    const safe = Math.max(0, Math.floor(e.safe * 20) / 20), atCur = e.at(p.disc || 0);
    plan.push({ pri: 2, when: `Before ${dLong(p.end)}`, ch: 'amz', action: atCur < 0 ? `Don't renew "${p.name}" at ${pct(p.disc)}` : `Renew "${p.name}" for the holidays`, skus: [part], depth: safe >= 0.05 ? `Coupon ${pct(safe)}` : 'No coupon',
      why: `${(() => { const L = m.sales.filter(x => x.pid === p.id); return L.length ? `${n0(sum(L, x => x.qty))} units sold with it so far (${usd(sum(L, x => x.contrib))} contribution). ` : ''; })()}At ${pct(p.disc)} off each unit ${atCur < 0 ? 'loses' : 'earns'} ${usd(Math.abs(atCur), 2)} after referral fee, Multichannel fulfillment and landed cost (+$5 + 2.5% coupon fee). ${safe >= 0.05 ? `A ${pct(safe)} coupon keeps ~10% margin` : 'Even a 5% coupon would not leave a 10% margin — rely on ads/visibility instead of discount'}${(m.items.find(x => x.id === 'amz-bxgy') || {}).state === 'live' ? '; "buy 2 save 15%" runs until 31 Dec for multi-unit orders.' : '.'}`,
      impact: `${usd(e.at(safe), 2)} per unit at ${pct(safe)}` });
  }
  // 4) free-storage clock: clear stock before CastleGate storage fees start
  const lots = {};
  for (const part of wfParts) { const fl = m.freeLeft(part), cv = cover(part); if (!fl || fl.left > 75 || fl.left < 0) continue; const left = cv.st - cv.v * fl.left; if (left < 1) continue; (lots[fl.po] = lots[fl.po] || { fl, parts: [] }).parts.push({ part, left, cv, e: C('wf', part) }); }
  for (const { fl, parts } of Object.values(lots)) {
    parts.sort((a, b) => b.left - a.left); const ok = parts.filter(x => x.e && x.e.safe > 0.15);
    if (S.platform === 'amz') continue;
    plan.push({ pri: fl.left <= 30 ? 1 : 2, when: `Before ${dLong(fl.end)} (${fl.left} free days left on ${fl.po})`, ch: 'wf', action: 'Clearance push on slow stock', skus: ok.slice(0, 8).map(x => x.part), depth: ok.length ? `${pct(Math.min(...ok.map(x => Math.max(0, x.e.safe))))}–${pct(Math.max(...ok.map(x => Math.max(0, x.e.safe))))} (per-SKU safe max)` : '—',
      why: `At the current pace about ${n0(sum(parts, x => x.left))} units will still be in CastleGate when storage fees start (from day 91: $0.44/ft³/month, rising to $1.40 after 9 months). Use a "72 Hour Clearout"/Clearance event or a deeper Cyber Month price on these SKUs only.`,
      impact: `Moves up to ${n0(sum(ok.slice(0, 8), x => x.left))} units before fees` });
  }
  // 5) do not discount SKUs that are about to run out
  const lowCover = wfParts.filter(part => { const cv = cover(part); return cv.st > 0 && cv.days < 21; });
  if (lowCover.length && S.platform !== 'amz') plan.push({ pri: 3, when: 'Now', ch: 'wf', action: 'Take low-stock SKUs out of deep events', skus: lowCover, depth: 'Full price / shallow', why: `Under 3 weeks of stock at the current pace — discounting only sells out faster at lower margin.`, impact: 'Protects margin on the last units' });
  // 6) retail calendar ahead
  for (const c of m.cal.filter(c => c.state === 'upcoming' && diffDays(today, c.start) <= 100 && (S.platform === 'all' || c.ch === 'all' || c.ch === S.platform))) {
    const a = /shipping/i.test(c.name) ? ['Push ads, not discounts', 'Last delivery-by-Christmas window: raise ad budgets on in-stock SKUs and keep current promotions; deeper discounts after this week mostly win January deliveries.']
      : /clearance|after-christmas/i.test(c.name) ? ['Clear aged and slow stock', 'Customers expect clearance pricing; use it for SKUs with the most stock cover and the shortest free-storage clock, not best sellers.']
      : /prime day/i.test(c.name) ? ['Plan a Prime-exclusive discount', 'Needs a 30-day price history and inventory; set the list price now so the deal price is credible.']
      : ['Prepare the event', 'Submit when Wayfair opens it (usually 3–5 weeks ahead) with SKUs that stay above break-even at ~30% off.'];
    plan.push({ pri: 3, when: `${dLong(c.start)} – ${dLong(c.end)}${c.confirmed ? '' : ' (expected)'}`, ch: c.ch, action: `${c.name}: ${a[0]}`, skus: [], depth: '—', why: a[1], impact: '' });
  }
  plan.sort((a, b) => a.pri - b.pri);
  return { plan, ins, evDepth, shortUpd, longUpd };
}

function viewPromos() {
  const m = promoModel(), [f, t] = range(), today = m.today;
  const passCh = x => S.platform === 'all' || x.ch === S.platform || x.ch === 'all';
  const all = m.sales.filter(s => passCh(s) && passProd(s.part)), cur = all.filter(s => s.date >= f && s.date <= t);
  const [pf, pt] = prevRange(), prev = all.filter(s => s.date >= pf && s.date <= pt);
  const tot = L => ({ rev: sum(L, s => s.rev), promo: sum(L, s => s.promo), units: sum(L, s => s.qty), onPromo: sum(L.filter(s => s.promo > 0.005), s => s.rev), c: sum(L, s => s.contrib), cPromo: sum(L.filter(s => s.promo > 0.005), s => s.contrib), uPromo: sum(L.filter(s => s.promo > 0.005), s => s.qty) });
  const a = tot(cur), b = tot(prev), items = m.items.filter(passCh);
  const liveN = items.filter(p => p.state === 'live' && !p.optOut), upN = items.filter(p => p.state === 'upcoming' || p.state === 'open'), nextDl = items.filter(p => p.deadline && p.deadline >= today).sort((x, y) => x.deadline.localeCompare(y.deadline))[0];
  const per = period(f, t), promoFees = per.a.amzPromoFee || 0;
  const pl = promoPlan(m);
  // insights
  const ins = [...pl.ins];
  const bandOf = d => PR_BANDS.find(([lo, hi]) => d >= lo && d < hi)[2];
  const byBand = groupBy(all, s => bandOf(s.depth));
  const bandRows = PR_BANDS.map(([, , l]) => { const L = byBand.get(l) || []; const u = sum(L, s => s.qty); return { l, u, orders: L.length, c: u ? sum(L, s => s.contrib) / u : null, rev: sum(L, s => s.rev) }; });
  const topBand = [...bandRows].sort((x, y) => y.u - x.u)[0];
  if (topBand && topBand.u) ins.push(`Most units sold at <b>${topBand.l} off</b> (${n0(topBand.u)} of ${n0(sum(bandRows, r => r.u))} units), earning ${usd(topBand.c, 2)} per unit. ${(() => { const best = bandRows.filter(r => r.u >= 2 && r.c != null).sort((x, y) => y.c * y.u - x.c * x.u)[0]; return best && best.l !== topBand.l ? `The most total contribution came from <b>${best.l}</b> (${usd(best.c * best.u)}).` : ''; })()}`);
  const evDone = items.filter(p => p.s && p.s.days && !p.optOut && p.ch !== 'all');
  const bestEv = [...evDone].filter(p => p.s.units).sort((x, y) => y.s.upd - x.s.upd)[0]; if (bestEv) ins.push(`Best promotion by pace: <b>${esc(bestEv.name)}</b> — ${bestEv.s.upd.toFixed(2)} units/day${bestEv.s.lift != null ? ` (${bestEv.s.lift >= 0 ? '+' : ''}${pct(bestEv.s.lift)} vs the channel's average day)` : ''}, ${usd(bestEv.s.contrib)} contribution.`);
  const losers = evDone.filter(p => p.s.contrib < -0.5); if (losers.length) ins.push(`${losers.length} promotion${losers.length > 1 ? 's' : ''} lost money after fees and landed cost: ${losers.map(p => `<b>${esc(p.name)}</b> (${usd(p.s.contrib)})`).join(', ')}.`);
  const dead = items.filter(p => p.ch === 'wf' && !p.optOut && p.state !== 'open' && p.s.days >= 2 && !p.s.units); if (dead.length) ins.push(`${dead.length} Wayfair events had no attributed sale (${dead.map(p => esc(p.name.replace(/ - .*$/, ''))).join(', ')}) — overlapping events split the same traffic; the discount, not the event count, drives demand.`);
  const amzS = all.filter(s => s.ch === 'amz'); if (amzS.length && S.platform !== 'wf') { const used = amzS.filter(s => s.pid); ins.push(`Amazon: ${used.length} of ${amzS.length} orders used a promotion (${amzS.filter(s => s.pid === 'amz-coupon25').length} coupon, ${amzS.filter(s => s.pid === 'amz-bxgy').length} buy-2-save-15%). Seller Central still shows 0 coupon redemptions — its report lags the order data.`); }
  const noSale = Object.keys(M.P).filter(k => M.P[k].base && passProd(k) && !all.some(s => s.part === k) && (m.inv[k] || {}).onHand > 0); if (noSale.length && S.platform !== 'amz') ins.push(`${noSale.length} in-stock SKUs never sold despite being in every event (${noSale.slice(0, 8).join(', ')}${noSale.length > 8 ? '…' : ''}) — check content, reviews and retail price before adding more discount.`);
  ins.push(`Sample size: ${n0(all.length)} order lines since ${dLong(m.sales.map(s => s.date).sort()[0] || today)} — treat price-response readings as directional until there are more orders.`);

  // ladder per SKU × channel
  const ladder = [];
  for (const [k, L] of groupBy(all, s => s.ch + '|' + s.part)) { const [ch, part] = k.split('|'), e = m.econ(ch, part); if (!e) continue; const ds = L.map(s => s.depth).sort((x, y) => x - y), last = [...L].sort((x, y) => y.date.localeCompare(x.date))[0];
    ladder.push({ part, ch, list: e.list, cust: ch === 'wf' ? e.retail * (1 - last.depth) : e.list * (1 - last.depth), cost: e.cost + e.fee, units: sum(L, s => s.qty), dmin: ds[0], dmed: ds[Math.floor(ds.length / 2)], dmax: ds[ds.length - 1], last: last.depth, be: e.be, safe: e.safe, cpu: sum(L, s => s.contrib) / (sum(L, s => s.qty) || 1), stock: (m.inv[part] || {}).onHand || 0 }); }
  for (const part of Object.keys(M.P)) if (M.P[part].base && passProd(part) && S.platform !== 'amz' && !ladder.some(r => r.part === part && r.ch === 'wf')) { const e = m.econ('wf', part); if (e) ladder.push({ part, ch: 'wf', list: e.list, cust: null, cost: e.cost + e.fee, units: 0, dmin: null, dmed: null, dmax: null, last: null, be: e.be, safe: e.safe, cpu: null, stock: (m.inv[part] || {}).onHand || 0 }); }
  const stTag = r => r.dmed == null ? '<span class="tag">No sales</span>' : r.last > r.be + 0.005 ? '<span class="tag bad">Over break-even</span>' : r.last > r.safe ? '<span class="tag warn">Thin margin</span>' : '<span class="tag good">Healthy</span>';
  const chTag = v => `<span class="tag ${v === 'amz' ? 'tt' : ''}">${chName(v)}</span>`;

  // promotion performance table
  const perf = items.filter(p => p.s).map(p => ({ ...p, ...p.s, period: p.start, stateL: (PR_STATE[p.state] || [p.status])[0], cpu: p.s.units ? p.s.contrib / p.s.units : null }));
  const stCell = (v, r) => `<span class="tag ${(PR_STATE[r.state] || [])[1] || ''}">${esc(v)}</span>`;
  const dlAlert = items.filter(p => p.state === 'open' && p.deadline).map(p => `<div class="alert ${diffDays(today, p.deadline) <= 7 ? 'crit' : 'warn'}"><span class="ic">⏱</span><div><b>${esc(p.name)}: submission closes ${dLong(p.deadline)} (${diffDays(today, p.deadline)} days)</b><span>Runs ${dLong(p.start)} – ${dLong(p.end)} · Wayfair recommends ${p.recommended || '—'} of your SKUs · Partner Home › Promotions.</span></div></div>`).join('');

  const planRows = pl.plan.map((r, i) => ({ ...r, i, skuTxt: r.skus.join(', ') }));
  return `${pageHead('Deals &amp; Promotions', `${rangeText()} · promotion list as of ${dLong(m.at || today)} (Seller Central + Partner Home, refreshed weekly) · sales matched to promotions automatically every 15 minutes`)}
  <div class="grid g-kpi k3">
    ${kpi('Live promotions', n0(liveN.length), `${liveN.filter(p => p.ch === 'wf').length} Wayfair · ${liveN.filter(p => p.ch === 'amz').length} Amazon`, 'Promotions running today (Amazon coupons, Buy X Get Y; Wayfair sale events you are submitted to).')}
    ${kpi('Upcoming', n0(upN.length), nextDl ? `next deadline <b>${dLong(nextDl.deadline)}</b> · ${esc(nextDl.name.replace(/ - .*$/, ''))}` : 'no open deadlines', 'Submitted events not started yet + events open for submission.')}
    ${kpi('Sales on promotion', pct(a.rev ? a.onPromo / a.rev : null), `${usd(a.onPromo)} of ${usd(a.rev)} revenue · ${n0(a.uPromo)} units`, 'Share of revenue from order lines that carried a discount.')}
    ${kpi('Avg discount', pct(a.rev ? a.promo / a.rev : null, 1), `${delta(a.rev ? a.promo / a.rev : 0, b.rev ? b.promo / b.rev : 0, { invert: true, pp: true })} ${vsPrev()}`, 'Promotion $ ÷ revenue at list price (Wayfair: base cost; Amazon: selling price).')}
    ${kpi('Promotion cost', usd(a.promo + promoFees), `discounts ${usd(a.promo)}${promoFees ? ` + Amazon promo fees ${usd(promoFees)}` : ''}`, 'Seller-funded discounts plus coupon / promotion fees Amazon has billed in the period.')}
    ${kpi('Contribution on promo sales', usd(a.cPromo), `${pct(a.onPromo ? a.cPromo / a.onPromo : null, 1)} of promo revenue · ${usd(a.uPromo ? a.cPromo / a.uPromo : 0, 2)}/unit`, 'NMV − platform fees − Multichannel − landed COGS on discounted sales, before ads.')}
  </div>
  ${dlAlert}
  ${card('Suggested promotion plan', 'Generated from your order history, unit costs, stock cover, the free-storage clock and the event calendar. Recalculated on every data sync.', planRows.length ? `<div class="plan">${planRows.map(r => `<div class="plan-row p${r.pri}"><div class="plan-when"><span class="tag ${r.pri === 1 ? 'bad' : r.pri === 2 ? 'warn' : ''}">${r.pri === 1 ? 'Do now' : r.pri === 2 ? 'This month' : 'Plan ahead'}</span><small>${esc(r.when)}</small></div><div class="plan-body"><b>${esc(r.action)}</b> ${chTag(r.ch)}<p>${r.why}</p>${r.skus.length ? `<div class="plan-skus">${r.skus.map(k => `<span>${esc(k)}</span>`).join('')}</div>` : ''}</div><div class="plan-num"><small>Depth</small><b>${esc(r.depth)}</b>${r.impact ? `<small>Expected</small><b>${esc(r.impact)}</b>` : ''}</div></div>`).join('')}</div>` : '<div class="empty">Nothing to do right now</div>')}
  <section class="card glass insights"><div class="card-head"><div><h3>Insights</h3><p class="sub">What the promotion history says</p></div></div><ul>${ins.map(x => `<li>${x}</li>`).join('')}</ul></section>
  ${card('Promotion calendar', 'Past, live and upcoming promotions on both channels, with each order placed on the promotion it was sold under. Hover a bar for terms and results.', promoGantt(m), { cls: 'big-chart' })}
  ${card('Daily units and promotion windows', 'Selected period · shaded = short events and Amazon Black Friday Week', promoDaily(m, f, t))}
  <div class="grid g-2">
    ${card('Which discount sells', 'Units sold at each discount depth, and what each unit earned there (all history)', vbars(bandRows.map(r => ({ label: r.l, v: r.u, tip: tipRows(r.l + ' off', [['Units', n0(r.u)], ['Order lines', n0(r.orders)], ['Revenue', usd(r.rev)], ['Contribution / unit', r.c == null ? '—' : usd(r.c, 2)]]) })), { h: 210 }) + hbars(bandRows.filter(r => r.u).map(r => ({ label: r.l, v: r.c || 0, sub: ' / unit', tip: tipRows(r.l + ' off', [['Contribution / unit', usd(r.c, 2)], ['Units', n0(r.u)]]) })), { fmt: v => usd(v, 0), color: SER()[3] }))}
    ${card('Discount vs profit per order', 'Every order line: how deep the discount was and what the unit earned', promoScatter(m, all))}
  </div>
  ${card('Promotion performance', 'Units/day uses the days a promotion was the one sales were attributed to (overlapping Wayfair events: the shortest wins). Lift = units/day vs the channel average day.', table('promoperf', [
    { k: 'name', l: 'Promotion', f: (v, r) => `<b>${esc(v)}</b><small class="sub" style="display:block">${esc(r.type)}${r.terms ? ' · ' + esc(r.terms) : ''}</small>` }, { k: 'ch', l: 'Channel', f: chTag },
    { k: 'period', l: 'Dates', f: (v, r) => `${dShort(r.start)} – ${dShort(r.end)}` }, { k: 'stateL', l: 'Status', f: stCell }, { k: 'orders', l: 'Orders', num: true, f: n0 }, { k: 'units', l: 'Units', num: true, f: n0 },
    { k: 'rev', l: 'Revenue', num: true, f: v => usd(v) }, { k: 'promo', l: 'Discount $', num: true, f: v => usd(v) }, { k: 'depth', l: 'Avg depth', num: true, f: v => pct(v, 1) },
    { k: 'upd', l: 'Units / day', num: true, f: v => v == null ? '—' : v.toFixed(2) }, { k: 'lift', l: 'Lift', num: true, neg: true, f: v => v == null ? '—' : (v >= 0 ? '+' : '') + pct(v) },
    { k: 'contrib', l: 'Contribution', num: true, neg: true, f: v => usd(v) }, { k: 'cpu', l: 'Per unit', num: true, neg: true, f: v => v == null ? '—' : usd(v, 2) }], perf, { def: { k: 'period', d: 'desc' } }))}
  ${card('Discount ladder by SKU', 'How deep each SKU can go. Break-even = discount at which a unit stops covering fees and landed cost; Safe max keeps 10% of list price as contribution (room for ads). Customer price for Wayfair ≈ retail × (1 − discount).', table('promoladder', [
    { k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'ch', l: 'Channel', f: chTag }, { k: 'list', l: 'List / base', num: true, f: v => usd(v, 2) }, { k: 'cust', l: 'Customer price (last)', num: true, f: v => v == null ? '—' : usd(v, 2) },
    { k: 'cost', l: 'Cost / unit', num: true, f: v => usd(v, 2) }, { k: 'units', l: 'Units', num: true, f: n0 }, { k: 'dmed', l: 'Depth sold (min · med · max)', num: true, f: (v, r) => v == null ? '—' : `${pct(r.dmin)} · <b>${pct(v)}</b> · ${pct(r.dmax)}` },
    { k: 'last', l: 'Last depth', num: true, f: v => pct(v) }, { k: 'be', l: 'Break-even', num: true, f: v => `<b>${pct(Math.max(0, v))}</b>` }, { k: 'safe', l: 'Safe max', num: true, f: v => pct(Math.max(0, v)) },
    { k: 'cpu', l: 'Contribution / unit', num: true, neg: true, f: v => v == null ? '—' : usd(v, 2) }, { k: 'stock', l: 'Stock', num: true, f: n0 }, { k: 'st', l: 'Status', f: (v, r) => stTag(r) }], ladder, { def: { k: 'units', d: 'desc' } }))}
  <p class="note">How sales are matched: Amazon — promotion IDs on each order item (coupon "PLM-…", Buy X Get Y "Percent Off …"). Wayfair — the sale event on the purchase order when the API returns it, otherwise the shortest event running on the order date; the discount itself is exact (base cost − wholesale paid). Contribution is before ads.</p>`;
}

// ================= Listings & Product Management =================
// Wayfair: Partner Home Product Management (weekly capture → data.wfListing). Amazon: SP-API Listings Items + Product Type
// Definitions + A+ Content, every 6 hours (data.amz.listings). Each listing is scored on a furniture-category checklist.
const WF_IMG = (p, s = 300) => { if (!p) return null; const q = String(p).split('/'), h = q.length === 3 ? q.shift() : '00000000'; return `https://assets.wfcdn.com/im/${h}/resize-h${s}-w${s}%5Ecompr-r85/${q.join('/')}/basic_demo.jpg`; };
const AMZ_IMG = (u, s = 300) => u ? u.replace(/\._[^/]*_\.jpg$/, '.jpg').replace(/\.jpg$/, `._AC_SL${s}_.jpg`) : null;
const SMALL_W = new Set(['a', 'an', 'and', 'or', 'with', 'for', 'of', 'the', 'in', 'on', 'to', 'by', 'x']);
const titleCaseOk = s => !String(s || '').split(/\s+/).some(w => /^[a-z]/.test(w) && !SMALL_W.has(w.toLowerCase()));
function scoreOf(checks) { const k = checks.filter(c => c.ok !== null && c.max), mx = sum(k, c => c.max); return mx ? Math.round(sum(k, c => c.pts) / mx * 100) : null; }
function listingModel() {
  if (listingModel.c && listingModel.c.M === M) return listingModel.c;
  const WL = D.wfListing || { listings: {}, parts: [] }, AL = (D.amz && D.amz.listings) || { rows: [], aplus: [], req: {} };
  const aplusBy = {}; for (const a of AL.aplus || []) for (const asin of a.asins || []) (aplusBy[asin] = aplusBy[asin] || []).push(a);
  const rv = (D.reviews && D.reviews.listings) || {};
  const inv = {}; for (const r of (D.wf && D.wf.inv) || []) inv[r[0]] = +r[2] || 0;
  const amzRows = AL.rows || [], amzBy = new Map(amzRows.map(r => [r.sku, r]));
  const wf = (WL.parts || []).map(p => {
    const [part, status, rev90, units90, conv, launch, listing, visits, impr, imprPct, rating, reviews, img] = p, L = (WL.listings || {})[listing] || {};
    const ck = [
      { k: 'title', g: 'Content', label: 'Product name (Title Case)', max: 10, ok: !!L.name && L.name.length >= 25 && L.name.length <= 150 && titleCaseOk(L.name), detail: L.name ? `${L.name.length} characters${titleCaseOk(L.name) ? '' : ' · not Title Case'}` : 'not captured' },
      { k: 'bullets', g: 'Content', label: 'Feature bullets (8+)', max: 15, pts: L.bullets >= 8 ? 15 : L.bullets >= 6 ? 10 : L.bullets ? 5 : 0, detail: `${L.bullets ?? '—'} bullets` },
      { k: 'desc', g: 'Content', label: 'Description (700+ chars)', max: 10, pts: L.desc >= 700 ? 10 : L.desc >= 450 ? 6 : L.desc ? 3 : 0, detail: `${L.desc ?? '—'} characters` },
      { k: 'imgs', g: 'Media', label: 'Images (12+)', max: 15, ok: L.imgs == null ? null : undefined, pts: L.imgs >= 12 ? 15 : L.imgs >= 8 ? 10 : 4, detail: L.imgs == null ? 'not captured yet' : `${L.imgs} images · ${L.env ?? '?'} lifestyle · ${L.silo ?? '?'} silo · ${L.info ?? '?'} dimension/feature` },
      { k: 'life', g: 'Media', label: 'Lifestyle images (3+)', max: 5, ok: L.env == null ? null : L.env >= 3, detail: L.env == null ? 'not captured yet' : `${L.env} lifestyle` },
      { k: 'video', g: 'Media', label: 'Product video', max: 10, ok: L.video == null ? null : L.video > 0, detail: L.video ? `${L.video} video` : 'no video on the listing' },
      { k: 'req', g: 'Data', label: 'Required attributes', max: 15, pts: Math.max(0, 15 - 5 * (L.reqMissing || []).length), detail: (L.reqMissing || []).length ? 'Empty: ' + L.reqMissing.join(', ') : `all ${L.reqFilled || ''} filled` },
      { k: 'attrw', g: 'Data', label: 'No attribute warnings', max: 5, ok: !L.attrWarn, detail: L.attrWarn ? `${L.attrWarn} attribute warning${L.attrWarn > 1 ? 's' : ''} in Partner Home` : 'none' },
      { k: 'portal', g: 'Data', label: 'No problems / warnings', max: 5, ok: !sum(L.pwo || [0, 0, 0]), detail: `Problems ${(L.pwo || [])[0] ?? 0} · Warnings ${(L.pwo || [])[1] ?? 0} · Opportunities ${(L.pwo || [])[2] ?? 0}` },
      { k: 'reviews', g: 'Social proof', label: 'Reviews (5+, 4★+)', max: 10, pts: reviews >= 5 && rating >= 4 ? 10 : reviews >= 1 && rating >= 4 ? 5 : 0, detail: reviews ? `${reviews} review · ${rating}★` : 'no reviews yet' }];
    for (const c of ck) { if (c.pts == null) c.pts = c.ok ? c.max : 0; if (c.ok === undefined) c.ok = c.pts >= c.max; }
    return { ch: 'wf', part, listing, status, live: status === 'Live', name: L.name, rev90, units90, conv, visits, impr, imprPct, rating, reviews, launch, img: WF_IMG(img), imgL: WF_IMG(img, 800), L, checks: ck, score: scoreOf(ck), stock: inv[part] ?? null, notes: L.notes || [] };
  });
  const amz = amzRows.filter(r => r.level !== 'parent').map(r => {
    const ap = (aplusBy[r.asin] || []).filter(a => a.status === 'APPROVED'), R = rv['amz:' + r.asin] || {}, err = r.issues.filter(i => i[0] === 'ERROR').length, warn = r.issues.filter(i => i[0] === 'WARNING').length;
    const buy = r.status.includes('BUYABLE'), nb = r.bullets.length;
    const ck = [
      { k: 'title', g: 'Content', label: 'Title (80–200 chars, brand first)', max: 10, ok: !!r.name && r.name.length >= 80 && r.name.length <= 200 && /^lignarc/i.test(r.name), detail: r.name ? `${r.name.length} characters` : 'missing' },
      { k: 'bullets', g: 'Content', label: '5 bullets, 150+ chars each', max: 15, pts: nb >= 5 && r.bullets.every(x => x >= 150) ? 15 : nb >= 5 ? 10 : nb * 2, detail: `${nb} bullets${nb ? ' · shortest ' + Math.min(...r.bullets) + ' chars' : ''}` },
      { k: 'desc', g: 'Content', label: 'Description (500+ chars or A+)', max: 5, ok: r.desc >= 500 || ap.length > 0, detail: `${r.desc} characters` },
      { k: 'kw', g: 'Content', label: 'Search terms 150–249 bytes', max: 5, pts: r.kw >= 150 && r.kw <= 249 ? 5 : r.kw > 249 ? 1 : r.kw ? 2 : 0, detail: r.kw > 249 ? `${r.kw} bytes — over 249, Amazon ignores the field` : `${r.kw} bytes` },
      { k: 'imgs', g: 'Media', label: 'Images (7+)', max: 15, pts: r.imgs.length >= 7 ? 15 : r.imgs.length >= 5 ? 9 : 4, detail: `${r.imgs.length} images` },
      { k: 'video', g: 'Media', label: 'Product video', max: 10, ok: (D.amz && D.amz.videos) ? (D.amz.videos[r.asin] || 0) > 0 : null, detail: (D.amz && D.amz.videos) ? ((D.amz.videos[r.asin] || 0) + ' video(s) — Seller Central, weekly check') : 'not exposed by the API — filled by the weekly Seller Central check' },
      { k: 'aplus', g: 'Media', label: 'A+ content (approved)', max: 10, ok: ap.length > 0, detail: ap.length ? ap.map(a => a.name).join(', ') : 'no A+ module on this ASIN' },
      { k: 'req', g: 'Data', label: 'Required attributes', max: 10, pts: Math.max(0, 10 - 4 * r.missing.length), detail: r.missing.length ? 'Missing: ' + r.missing.join(', ') : 'all present' },
      { k: 'issues', g: 'Data', label: 'No listing issues', max: 10, pts: err ? 0 : warn ? 5 : 10, detail: r.issues.length ? `${err} error · ${warn} warning` : 'none' },
      { k: 'buy', g: 'Data', label: 'Buyable with stock', max: 5, ok: buy && (r.qty || 0) > 0, detail: `${buy ? 'Buyable' : 'Not buyable (' + r.status.join(', ').toLowerCase() + ')'} · qty ${r.qty ?? 0}` },
      { k: 'reviews', g: 'Social proof', label: 'Reviews (5+, 4★+)', max: 5, pts: R.count >= 5 && R.rating >= 4 ? 5 : R.count ? 2 : 0, detail: R.count ? `${R.count} reviews · ${R.rating}★` : 'no reviews yet' }];
    for (const c of ck) { if (c.pts == null) c.pts = c.ok ? c.max : 0; if (c.ok === undefined) c.ok = c.pts >= c.max; }
    return { ch: 'amz', part: r.sku, asin: r.asin, pt: r.pt, live: buy, status: r.status, name: r.name, r, img: AMZ_IMG(r.imgs[0] || r.thumb), gallery: r.imgs.map(u => AMZ_IMG(u, 160)), aplus: ap, checks: ck, score: scoreOf(ck), err, warn, stock: inv[r.sku] ?? null, parent: r.parent };
  });
  // cross-channel consistency for SKUs on both
  const cross = [];
  for (const a of amz) { const w = wf.find(x => x.part === a.part); if (!w) continue; const L = w.L, r = a.r;
    if (r.assembly === false && L.assembly && !/^no assembly/i.test(L.assembly)) cross.push({ part: a.part, field: 'Assembly', amz: 'No assembly required', wf: L.assembly });
    if (r.weight && L.weight && Math.abs(r.weight - L.weight) / L.weight > 0.15) cross.push({ part: a.part, field: 'Product weight', amz: r.weight + ' lb', wf: L.weight + ' lb' });
  }
  const out = { M, wf, amz, cross, aplus: AL.aplus || [], req: AL.req || {}, at: AL.at, wfAt: WL.asOf, err: AL.err, hist: (D.amz && D.amz.listingHist) || {}, parents: amzRows.filter(r => r.level === 'parent') };
  listingModel.c = out; return out;
}
const scoreColor = v => v == null ? 'var(--axis)' : v >= 80 ? 'var(--good)' : v >= 60 ? 'var(--warn)' : 'var(--crit)';
const scoreCell = v => v == null ? '<span class="sub">—</span>' : `<div class="score"><b style="color:${v >= 80 ? 'var(--good-ink)' : v >= 60 ? 'var(--ink)' : 'var(--crit-ink)'}">${v}</b><i><s style="width:${v}%;background:${scoreColor(v)}"></s></i></div>`;
const chOnly = ch => `<span class="tag only ${ch}">${ch === 'amz' ? 'Amazon only' : ch === 'wf' ? 'Wayfair only' : 'Shared stock · both channels'}</span>`;

function viewListings() {
  const m = listingModel(), showWf = S.platform !== 'amz', showAmz = S.platform !== 'wf';
  const wf = m.wf.filter(x => passProd(x.part)), amz = m.amz.filter(x => passProd(x.part) || !M.P[x.part]);
  const avg = L => { const v = L.map(x => x.score).filter(v => v != null); return v.length ? Math.round(sum(v) / v.length) : null; };
  const wfLive = wf.filter(x => x.live), amzBuy = amz.filter(x => x.live), amzDisc = amz.filter(x => !x.live);
  const amzErr = sum(amz, x => x.err), amzWarn = sum(amz, x => x.warn), wfAttrW = sum(Object.values((D.wfListing || {}).listings || {}), l => l.attrWarn || 0);
  const wfReq = sum(Object.values((D.wfListing || {}).listings || {}), l => (l.reqMissing || []).length), amzReq = sum(amz, x => x.r.missing.length);
  const asinsBuy = new Set(amzBuy.map(x => x.asin)), aplusAsins = new Set(m.aplus.filter(a => a.status === 'APPROVED').flatMap(a => a.asins));
  const visits = sum(wf, x => x.visits || 0), units = sum(wf, x => x.units90 || 0);
  const tr = (D.amz && D.amz.traffic) || {};
  // ---------- action list ----------
  const acts = [];
  const A = (pri, ch, title, body, skus = []) => acts.push({ pri, ch, title, body, skus });
  if (showAmz) {
    const byIssue = {}; for (const x of amz) for (const i of x.r.issues) { const k = i[1] + '|' + i[0]; (byIssue[k] = byIssue[k] || { sev: i[0], code: i[1], msg: i[2], attrs: i[3], skus: [] }).skus.push(x.part); }
    for (const p of m.parents) for (const i of p.issues) { const k = i[1] + '|' + i[0]; (byIssue[k] = byIssue[k] || { sev: i[0], code: i[1], msg: i[2], attrs: i[3], skus: [] }).skus.push(p.sku + ' (parent)'); }
    for (const g of Object.values(byIssue)) A(g.sev === 'ERROR' ? 1 : 2, 'amz', `Amazon ${g.sev.toLowerCase()} ${g.code} on ${g.skus.length} listing${g.skus.length > 1 ? 's' : ''}`, '<span data-notr>' + esc(g.msg) + '</span>' + (/maximum allowed value.*width/i.test(g.msg) ? ' <b>Root cause: the vanities are listed under product type CABINET (max width 42"). Re-list them as BATHROOM_VANITY so dimensions validate and they appear in the right browse node.</b>' : ''), g.skus);
    const stocked = amzDisc.filter(x => (x.stock || 0) > 0);
    if (stocked.length) A(1, 'amz', `${stocked.length} Amazon listings are not buyable although CastleGate has stock`, `Status only DISCOVERABLE (no active offer / quantity 0 on Amazon) — customers can see but not buy them. If Amazon is a target channel for these, add quantity on the Multichannel shipping template; check the Multichannel cost per unit on 300-lb vanities first.`, stocked.map(x => x.part));
    const noAp = amzBuy.filter(x => !x.aplus.length); if (noAp.length) A(2, 'amz', `${noAp.length} buyable ASIN${noAp.length > 1 ? 's' : ''} without A+`, 'A+ typically lifts conversion 3–10% on furniture; publish a module (comparison chart + room shots).', noAp.map(x => x.part));
    const kwOver = amz.filter(x => x.r.kw > 249); if (kwOver.length) A(2, 'amz', `Search terms over 249 bytes on ${kwOver.length} listing${kwOver.length > 1 ? 's' : ''}`, 'Amazon ignores the whole backend keyword field when it is over 249 bytes — trim it.', kwOver.map(x => x.part));
    const fewImg = amzBuy.filter(x => x.r.imgs.length < 7); if (fewImg.length) A(2, 'amz', 'Buyable listings with fewer than 7 images', 'Add dimension, lifestyle and detail shots up to 7–9 images.', fewImg.map(x => x.part));
    A(3, 'amz', 'Videos and Brand Store are not visible through the API', 'Checked weekly in Seller Central (Manage videos, Stores › Insights). A 30–60 s video and a Store page linked from the brand byline are standard for furniture brands.', []);
  }
  if (showWf) {
    const wl = (D.wfListing || {}).listings || {};
    const reqL = Object.entries(wl).filter(([, l]) => (l.reqMissing || []).length);
    if (reqL.length) A(1, 'wf', `${reqL.length} Wayfair listings have empty required attributes`, `Empty: ${[...new Set(reqL.flatMap(([, l]) => l.reqMissing))].join(', ')}. Required fields drive filters (depth, glass, power) — a vanity with no depth value drops out of "fits my space" filtering. Fill them in Partner Home › Product Management › Attributes.`, reqL.map(([k]) => k));
    const aw = Object.entries(wl).filter(([, l]) => l.attrWarn); if (aw.length) A(2, 'wf', `Attribute warnings on ${aw.length} Wayfair listings`, 'Partner Home flags at least one attribute value on each; open Attributes and resolve the yellow warning.', aw.map(([k]) => k));
    A(1, 'wf', 'No product video on any Wayfair listing', 'Video is one of the strongest conversion levers for large furniture (scale, drawers, soft-close). Upload via Partner Home › Upload Media.', Object.keys(wl));
    const lowB = Object.entries(wl).filter(([, l]) => l.bullets < 8); if (lowB.length) A(2, 'wf', `${lowB.length} listings with fewer than 8 feature bullets`, 'Wayfair shows up to 10; add material, dimensions, assembly, care and warranty bullets.', lowB.map(([k]) => k));
    const tc = Object.entries(wl).filter(([, l]) => l.name && !titleCaseOk(l.name)); if (tc.length) A(2, 'wf', 'Product names not in Title Case', tc.map(([, l]) => `"${esc(l.name)}"`).join(' · '), tc.map(([k]) => k));
    for (const [k, l] of Object.entries(wl)) for (const n of l.notes || []) if (!/Title Case|bullets/.test(n)) A(2, 'wf', `${k}: content mismatch`, esc(n), [k]);
    const hiT = wf.filter(x => x.visits >= 300 && x.conv != null && x.conv < 0.006); if (hiT.length) A(1, 'wf', 'High traffic, low conversion', `${hiT.map(x => `${x.part} (${n0(x.visits)} visits, ${pct(x.conv, 1)})`).join(', ')} ${L(' — traffic is there; price, reviews and images are the gap. Get Tried & True reviews and add lifestyle + scale images first.', ' — đã có traffic; điểm nghẽn là giá, review và hình ảnh. Ưu tiên lấy review Tried & True, bổ sung ảnh lifestyle và ảnh tỷ lệ.')}`, hiT.map(x => x.part));
    const noV = wf.filter(x => x.live && !x.visits && (x.stock || 0) > 0); if (noV.length) A(2, 'wf', `${noV.length} live variants with no visits in 90 days`, 'Wayfair shows the lead variant; these colors/sizes get no traffic of their own. Check variant swatches and consider giving each its own lead image.', noV.map(x => x.part));
  }
  if (m.cross.length && S.platform === 'all') A(1, 'all', `${m.cross.length} values differ between Wayfair and Amazon`, [...groupBy(m.cross, c => c.field)].map(([f, Lx]) => `<b>${esc(f)}</b> ${VI() ? 'ở' : 'on'} ${Lx.length} SKUs (${VI() ? 'vd.' : 'e.g.'} ${esc(Lx[0].part)}: <span data-notr>Amazon "${esc(Lx[0].amz)}" vs Wayfair "${esc(Lx[0].wf)}"</span>)`).join(' · ') + L('. Conflicting specs drive "not as described" returns and damage claims on heavy items — align both listings to the spec sheet. Full list in "Same SKU, different specs" below.', '. Thông số mâu thuẫn dẫn đến hoàn hàng "không như mô tả" và khiếu nại hư hỏng với hàng nặng — chỉnh cả 2 listing theo bảng thông số. Danh sách đầy đủ ở mục "Same SKU, different specs" bên dưới.'), [...new Set(m.cross.map(c => c.part))]);
  acts.sort((x, y) => x.pri - y.pri);
  // ---------- SKU matrix (one row per SKU across channels) ----------
  const parts = [...new Set([...(showWf ? wf.map(x => x.part) : []), ...(showAmz ? amz.map(x => x.part) : [])])];
  const rows = parts.map(part => { const w = wf.find(x => x.part === part), a = amz.find(x => x.part === part), p = M.P[part] || {};
    return { part, col: p.col || (a ? 'Amazon' : ''), img: (a && a.img) || (w && w.img), w, a, wScore: w ? w.score : null, aScore: a ? a.score : null, visits: w ? w.visits : null, conv: w ? w.conv : null, rev90: w ? w.rev90 : null, stock: (w || a || {}).stock ?? null,
      imgsW: w ? w.L.imgs : null, imgsA: a ? a.r.imgs.length : null, issues: (a ? a.r.issues.length : 0) + (w ? (w.L.attrWarn || 0) : 0), req: (a ? a.r.missing.length : 0) + (w ? (w.L.reqMissing || []).length : 0) }; });
  const chip = (ok, txt) => `<span class="tag ${ok ? 'good' : ok === false ? 'bad' : ''}">${txt}</span>`;
  const matrix = `<div class="tbl-wrap"><table class="lst"><thead><tr><th></th><th>SKU</th>${showWf ? '<th class="num">Wayfair score</th>' : ''}${showAmz ? '<th class="num">Amazon score</th>' : ''}<th>Channels</th><th class="num">Images</th><th>Video · rich content</th><th class="num">Req. missing</th><th class="num">Issues</th>${showWf ? '<th class="num">Visits 90d</th><th class="num">Conv.</th><th class="num">Wayfair rev. 90d</th>' : ''}<th class="num">Stock</th></tr></thead><tbody>${rows.sort((x, y) => (y.rev90 || 0) - (x.rev90 || 0) || (x.wScore ?? x.aScore ?? 0) - (y.wScore ?? y.aScore ?? 0)).map(r => `<tr>
    <td>${r.img ? `<img class="lthumb" loading="lazy" src="${esc(r.img)}" data-alt="${esc(r.w && r.w.img && r.w.img !== r.img ? r.w.img : '')}" alt="">` : '<span class="lthumb ph"></span>'}</td>
    <td>${skuCell(r.part)}</td>${showWf ? `<td class="num">${r.w ? scoreCell(r.wScore) : '<span class="sub">not on Wayfair</span>'}</td>` : ''}${showAmz ? `<td class="num">${r.a ? scoreCell(r.aScore) : '<span class="sub">not on Amazon</span>'}</td>` : ''}
    <td>${r.w ? chip(r.w.live, 'Wayfair ' + (r.w.live ? 'live' : esc(r.w.status))) : ''} ${r.a ? chip(r.a.live, 'Amazon ' + (r.a.live ? 'buyable' : 'not buyable')) : ''}</td>
    <td class="num">${[r.imgsW != null ? 'WF ' + r.imgsW : r.w ? 'WF ?' : '', r.imgsA != null ? 'AMZ ' + r.imgsA : ''].filter(Boolean).join(' · ')}</td>
    <td>${r.w ? chip(false, 'WF no video') : ''} ${r.a ? chip(r.a.aplus.length > 0, r.a.aplus.length ? 'A+' : 'no A+') : ''}</td>
    <td class="num">${r.req ? `<b style="color:var(--crit-ink)">${r.req}</b>` : '0'}</td><td class="num">${r.issues ? `<b style="color:var(--crit-ink)">${r.issues}</b>` : '0'}</td>
    ${showWf ? `<td class="num">${r.visits ? n0(r.visits) : '—'}</td><td class="num">${r.conv != null && r.visits ? pct(r.conv, 1) : '—'}</td><td class="num">${r.rev90 ? usd(r.rev90) : '—'}</td>` : ''}<td class="num">${r.stock != null ? n0(r.stock) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
  // ---------- checklist heatmap ----------
  const heat = (L, ch) => { if (!L.length) return '<div class="empty">No listings</div>'; const keys = L[0].checks.map(c => c.k);
    return `<div class="tbl-wrap"><table class="heat chk"><thead><tr><th></th>${L[0].checks.map(c => `<th title="${esc(c.label)}">${esc(c.label.replace(/ \(.*\)$/, ''))}</th>`).join('')}<th class="num">Score</th></tr></thead><tbody>${L.slice().sort((a, b) => (a.score ?? 0) - (b.score ?? 0)).map(x => `<tr><td><b>${esc(x.part)}</b>${ch === 'wf' ? `<small class="sub" style="display:block">${esc(x.listing)}</small>` : ''}</td>${keys.map(k => { const c = x.checks.find(z => z.k === k); const st = c.ok === null ? 'na' : c.ok ? 'ok' : c.pts > 0 ? 'part' : 'bad';
      return `<td class="ck ${st}" data-tip="${esc(tipRows(x.part + ' · ' + c.label, [['Status', st === 'ok' ? 'Pass' : st === 'part' ? `Partial (${c.pts}/${c.max})` : st === 'na' ? 'Not verifiable via API' : 'Fail'], ['Detail', c.detail]]))}">${st === 'ok' ? '✓' : st === 'part' ? '½' : st === 'na' ? '?' : '✕'}</td>`; }).join('')}<td class="num">${scoreCell(x.score)}</td></tr>`).join('')}</tbody></table></div>`; };
  // ---------- traffic vs conversion (Wayfair) ----------
  const quad = (() => { const L = wf.filter(x => x.visits > 0); if (!L.length) return '<div class="empty">No traffic data</div>';
    const w = CW('half'), h = 300, Lp = 50, R = 14, T = 14, B = 34, C = SER(), xm = Math.max(...L.map(x => x.visits)) * 1.1, ym = Math.max(0.035, ...L.map(x => x.conv || 0)) * 1.15;
    const X = v => Lp + v / xm * (w - Lp - R), Y = v => T + (1 - v / ym) * (h - T - B), avgC = units / (visits || 1);
    let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
    for (let i = 0; i <= 4; i++) { const v = ym * i / 4; s += `<line x1="${Lp}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${Lp - 6}" y="${Y(v) + 4}" text-anchor="end">${pct(v, 1)}</text>`; }
    for (let i = 0; i <= 4; i++) { const v = xm * i / 4; s += `<text x="${X(v)}" y="${h - B + 16}" text-anchor="middle">${n0(v)}</text>`; }
    s += `</g><line x1="${Lp}" x2="${w - R}" y1="${Y(avgC)}" y2="${Y(avgC)}" stroke="var(--muted)" stroke-dasharray="4 3"/><text x="${w - R}" y="${Y(avgC) - 5}" text-anchor="end" class="g-axis">avg ${pct(avgC, 1)}</text>`;
    s += `<text x="${w - R - 4}" y="${T + 12}" text-anchor="end" class="g-axis">Scale: winners</text><text x="${w - R - 4}" y="${h - B - 6}" text-anchor="end" class="g-axis" style="fill:var(--crit-ink)">Fix content / price</text><text x="${Lp + 6}" y="${T + 12}" class="g-axis">Needs traffic (ads)</text>`;
    for (const x of L) s += `<circle cx="${X(x.visits)}" cy="${Y(x.conv || 0)}" r="${Math.min(16, 5 + Math.sqrt(x.rev90 || 0) / 8)}" fill="${colColor((M.P[x.part] || {}).col)}" fill-opacity=".75" stroke="var(--glass-strong)" stroke-width="2" data-tip="${esc(tipRows(x.part + ' · ' + (x.name || ''), [['Visits (90d)', n0(x.visits)], ['Conversion', pct(x.conv, 1)], ['Units', n0(x.units90)], ['Revenue (90d)', usd(x.rev90)], ['Listing score', String(x.score)]]))}"/><text x="${X(x.visits) + 9}" y="${Y(x.conv || 0) + 4}" class="g-axis">${esc(x.part)}</text>`;
    return `<div class="chart">${s}<text/></svg></div><p class="note">x = unique visits, y = conversion, bubble = revenue (90 days, Partner Home). Dashed = average conversion.</p>`; })();
  // ---------- listing detail drawers ----------
  const imgOf = x => { const a = m.amz.find(z => z.part === x.part); return (a && a.img) || x.img; };
  const det = x => `<details class="ldet" data-ld="${esc(x.ch + x.part)}"${S.open['ld' + x.ch + x.part] ? ' open' : ''}><summary>${imgOf(x) ? `<img class="lthumb" loading="lazy" src="${esc(imgOf(x))}" data-alt="${esc(x.img && x.img !== imgOf(x) ? x.img : '')}" alt="">` : ''}<div><b>${esc(x.part)}</b> <span class="tag ${x.ch === 'amz' ? 'tt' : ''}">${x.ch === 'amz' ? 'Amazon' : 'Wayfair'}</span><small>${esc((x.name || '').slice(0, 110))}</small></div>${scoreCell(x.score)}</summary>
    <div class="ldet-body">${x.ch === 'amz' && x.gallery.length ? `<div class="gallery">${x.gallery.map(u => `<img loading="lazy" src="${esc(u)}" alt="">`).join('')}</div>` : x.imgL ? `<div class="gallery"><img loading="lazy" src="${esc(x.imgL)}" alt="" style="height:160px"></div>` : ''}
    <ul class="checks">${x.checks.map(c => `<li class="${c.ok === null ? 'na' : c.ok ? 'ok' : c.pts > 0 ? 'part' : 'bad'}"><span>${c.ok === null ? '?' : c.ok ? '✓' : c.pts > 0 ? '½' : '✕'}</span><b>${esc(c.label)}</b><em>${esc(c.detail)}</em></li>`).join('')}</ul>
    ${x.ch === 'amz' ? `<p class="note">ASIN ${esc(x.asin)} · product type ${esc(x.pt)} · ${esc(x.status.join(', '))} · price ${x.r.price != null ? usd(x.r.price, 2) : '—'}${x.r.list ? ' (list ' + usd(x.r.list, 2) + ')' : ''} · B2B ${x.r.b2b != null ? usd(x.r.b2b, 2) : '—'} · qty ${x.r.qty ?? 0} · ${x.r.dims ? `${x.r.dims.join(' × ')} in` : 'no dimensions'} · ${x.r.weight ?? '—'} lb${x.r.issues.length ? '<br>' + x.r.issues.map(i => `<b>${esc(i[0])} ${esc(i[1])}</b>: ${esc(i[2])}`).join('<br>') : ''}</p>` : `<p class="note">Listing ${esc(x.listing)} · launched ${dLong(x.launch)} · ${esc(x.L.cls || '')} · assembly: ${esc(x.L.assembly || '—')} · hardware: ${esc(x.L.hw || '—')} · ${x.L.weight ?? '—'} lb · live on ${x.L.stores || 0} stores (wayfair.com / .ca, B2C + B2B)${(x.notes || []).length ? '<br>' + x.notes.map(esc).join('<br>') : ''}</p>`}</div></details>`;
  const hist = Object.entries(m.hist).sort();
  return `${pageHead('Listings &amp; Product Management', `Amazon listings via SP-API every 6 h (last ${m.at ? dLong(new Date(m.at * 1000).toISOString()) : '—'}) · Wayfair from Partner Home Product Management, refreshed weekly (last ${dLong(m.wfAt)}) · ${S.platform === 'all' ? 'both channels' : chName(S.platform) + ' only'}`)}
  <div class="grid g-kpi k3">
    ${showWf ? kpi('Wayfair listings', `${n0(wfLive.length)}<small> / ${n0(wf.length)} live</small>`, `${n0(new Set(wf.map(x => x.listing)).size)} listings · on wayfair.com + .ca (B2C & B2B)`, 'Variants (part numbers) live on Wayfair.') : ''}
    ${showAmz ? kpi('Amazon listings', `${n0(amzBuy.length)}<small> / ${n0(amz.length)} buyable</small>`, `${n0(amzDisc.length)} discoverable only · ${n0(m.parents.length)} parent listings`, 'Child + standalone SKUs. Buyable = active offer with quantity.') : ''}
    ${kpi('Listing quality score', [showWf ? `WF ${avg(wf) ?? '—'}` : '', showAmz ? `AMZ ${avg(amz) ?? '—'}` : ''].filter(Boolean).join(' · '), 'Out of 100 · furniture checklist (content, media, data, reviews)', 'Weighted checklist per channel; items that cannot be verified are left out of the score.')}
    ${kpi('Portal issues', n0((showAmz ? amzErr + amzWarn : 0) + (showWf ? wfAttrW : 0)), [showAmz ? `Amazon ${amzErr} errors · ${amzWarn} warnings` : '', showWf ? `Wayfair ${wfAttrW} attribute warnings · 0 problems` : ''].filter(Boolean).join(' · '), 'Amazon: Listings API issues (what Seller Central shows as Fix Your Products). Wayfair: Partner Home problems, warnings and attribute warnings.')}
    ${kpi('Required fields empty', n0((showWf ? wfReq : 0) + (showAmz ? amzReq : 0)), [showWf ? `Wayfair ${wfReq} (across ${Object.values((D.wfListing || {}).listings || {}).filter(l => (l.reqMissing || []).length).length} listings)` : '', showAmz ? `Amazon ${amzReq}` : ''].filter(Boolean).join(' · '), 'Wayfair: attributes marked * with no value. Amazon: required attributes of the product type schema that the listing does not have.')}
    ${kpi('Rich content', [showAmz ? `A+ ${pct(asinsBuy.size ? [...asinsBuy].filter(a => aplusAsins.has(a)).length / asinsBuy.size : null)}` : '', showWf ? 'WF video 0%' : ''].filter(Boolean).join(' · '), [showAmz ? `${m.aplus.length} A+ documents · ${aplusAsins.size} ASINs covered` : '', showWf ? 'no video on any Wayfair listing' : ''].filter(Boolean).join(' · '), 'Amazon A+ coverage of buyable ASINs (A+ Content API). Wayfair video from Partner Home media.')}
  </div>
  ${card('Fix list', 'Every issue the portals report or the checklist finds, most urgent first', acts.length ? `<div class="plan">${acts.map(r => `<div class="plan-row p${r.pri}"><div class="plan-when"><span class="tag ${r.pri === 1 ? 'bad' : r.pri === 2 ? 'warn' : ''}">${r.pri === 1 ? 'Fix now' : r.pri === 2 ? 'Improve' : 'Check'}</span>${r.ch === 'all' ? '<small>Both channels</small>' : `<small>${chName(r.ch)}</small>`}</div><div class="plan-body"><b>${esc(r.title)}</b><p>${r.body}</p>${r.skus.length ? `<div class="plan-skus">${r.skus.slice(0, 16).map(k => `<span>${esc(k)}</span>`).join('')}${r.skus.length > 16 ? `<span>+${r.skus.length - 16}</span>` : ''}</div>` : ''}</div><div class="plan-num"></div></div>`).join('')}</div>` : '<div class="empty">Nothing to fix</div>')}
  ${card('Listing scorecard', 'One row per SKU across both channels · scores out of 100 · sorted by Wayfair revenue', matrix)}
  <div class="grid g-2">
    ${showWf ? card('Traffic vs conversion ' + chOnly('wf'), 'Which listings need content work vs more traffic (Wayfair publishes visits per SKU; Amazon sessions are in Sales › Amazon traffic)', quad) : ''}
    ${card('Average score by collection', 'Lowest first — where content work pays off most', hbars([...groupBy([...(showWf ? wf : []), ...(showAmz ? amz : [])], x => ((M.P[x.part] || {}).col || 'Other') + ' · ' + (x.ch === 'amz' ? 'Amazon' : 'Wayfair'))].map(([k, L]) => ({ label: k, v: avg(L) || 0, color: SER()[k.includes('Amazon') ? 2 : 0], extra: [['Listings', String(L.length)]] })).sort((a, b) => a.v - b.v), { fmt: v => String(v) }))}
  </div>
  ${showWf ? card('Wayfair content checklist ' + chOnly('wf'), 'Each variant against the Wayfair furniture checklist · hover a cell for details · ? = not captured yet', heat(wf, 'wf')) : ''}
  ${showAmz ? card('Amazon content checklist ' + chOnly('amz'), 'Each SKU against the Amazon furniture checklist (A+ and issues from the API) · ? = not exposed by the API', heat(amz, 'amz')) : ''}
  ${m.cross.length && S.platform === 'all' ? card('Same SKU, different specs', 'Values that disagree between the Wayfair and Amazon listings', table('lcross', [{ k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'field', l: 'Field' }, { k: 'wf', l: 'Wayfair' }, { k: 'amz', l: 'Amazon' }], m.cross)) : ''}
  ${showAmz && m.aplus.length ? card('Amazon A+ content ' + chOnly('amz'), 'A+ documents and the ASINs they cover', table('laplus', [{ k: 'name', l: 'Document', f: v => `<b>${esc(v)}</b>` }, { k: 'status', l: 'Status', f: v => `<span class="tag ${v === 'APPROVED' ? 'good' : 'warn'}">${esc(v)}</span>` }, { k: 'badges', l: 'Type', f: v => esc((v || []).join(', ').toLowerCase() || 'standard') }, { k: 'n', l: 'ASINs', num: true }, { k: 'updated', l: 'Updated', f: v => dLong(v) }], m.aplus.map(a => ({ ...a, n: a.asins.length })), { def: { k: 'updated', d: 'desc' } })) : ''}
  ${showAmz ? card('Amazon Brand Store ' + chOnly('amz'), 'Not available through any Amazon API', ((st) => st ? `<div class="grid g-kpi">${kpi('Store', st.published ? 'Published' : 'Not published', 'as of ' + dLong(st.asOf))}${kpi('Pages', n0(st.pages || 0))}${kpi('Visits (7 days)', n0(st.visits7d || 0))}${kpi('Store sales (7 days)', usd(st.sales7d || 0))}</div>` : '')((D.amz || {}).store) + '<p class="note" style="margin:0">Store pages, Store traffic and Store sales are only in Seller Central › Stores — recorded by the weekly check (published, page count, visits, sales). Store pages should only feature buyable ASINs: today only 5C8N is buyable on Amazon.</p>') : ''}
  <h2 class="sec-title">Listing details</h2>
  <div class="ldets">${[...(showWf ? wf : []), ...(showAmz ? amz : [])].sort((a, b) => a.part.localeCompare(b.part) || a.ch.localeCompare(b.ch)).map(det).join('')}</div>
  <p class="note">Scoring: Wayfair — name 10, bullets 15, description 10, images 15, lifestyle images 5, video 10, required attributes 15, attribute warnings 5, portal issues 5, reviews 10. Amazon — title 10, bullets 15, description 5, search terms 5, images 15, video 10 (manual), A+ 10, required attributes 10, issues 10, buyable 5, reviews 5. Unverifiable items are excluded.</p>`;
}

// ================= KPI & Forecast: plan (Cashflow 26+27) vs actual, NMV trend, month-end projection =================
// Dual-axis chart: bars on the left axis, lines on the right axis. cats: [{label, key}] · bars: [{name, vals, color, ghost, outline}] · lines: [{name, vals, color, dash, dots}]
function dualChart({ cats, bars = [], lines = [], fmtL = usdK, fmtR = usdK, tip, w = CW('full'), h = 340, click, every = 1, rightZero = true, legendExtra = '' }) {
  const L = 56, R = 56, T = 14, B = 30, cw = w - L - R, ch = h - T - B, n = cats.length, band = cw / n;
  const bv = bars.flatMap(b => b.vals).filter(v => v != null), lv = lines.flatMap(l => l.vals).filter(v => v != null);
  const sl = nice(Math.max(...bv, 0)), lmin = Math.min(0, ...lv), lmax = Math.max(...lv, 0), sr = nice(Math.max(lmax - (rightZero ? 0 : lmin), 1));
  const rMin = lmin < 0 ? -Math.ceil(-lmin / sr.step) * sr.step : 0, rMax = rMin + Math.ceil((lmax - rMin) / sr.step) * sr.step || sr.max;
  const yl = v => T + ch - (v / sl.max) * ch, yr = v => T + ch - ((v - rMin) / ((rMax - rMin) || 1)) * ch, cx = i => L + band * i + band / 2;
  const G = bars.filter(b => !b.overlay).length, bw = Math.min(G > 1 ? 18 : 30, band * (G > 1 ? 0.34 : 0.6)), gap = 3;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let v = 0; v <= sl.max + 1e-9; v += sl.step) s += `<line x1="${L}" x2="${w - R}" y1="${yl(v)}" y2="${yl(v)}"/><text x="${L - 8}" y="${yl(v) + 4}" text-anchor="end">${esc(fmtL(v))}</text>`;
  for (let v = rMin; v <= rMax + 1e-9; v += sr.step) s += `<text x="${w - R + 8}" y="${yr(v) + 4}" text-anchor="start">${esc(fmtR(v))}</text>`;
  if (rMin < 0) s += `<line x1="${L}" x2="${w - R}" y1="${yr(0)}" y2="${yr(0)}" stroke="var(--muted)" stroke-dasharray="2 3" opacity=".6"/>`;
  s += `</g>`;
  cats.forEach((c, i) => {
    s += `<g ${tip ? `data-tip="${esc(tip(i))}"` : ''} ${click ? `data-${click}="${esc(c.key)}" style="cursor:pointer"` : ''}><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ch}"/>`;
    let k = 0; const gw = G * bw + (G - 1) * gap;
    for (const b of bars) { const v = b.vals[i]; if (v == null) { if (!b.overlay) k++; continue; }
      const x = b.overlay ? cx(i) - gw / 2 + (b.overlayOf || 0) * (bw + gap) : cx(i) - gw / 2 + k * (bw + gap); if (!b.overlay) k++;
      const y = yl(Math.max(0, v)), hh = T + ch - y;
      s += b.outline ? `<path d="${rr(x, y, bw, hh, 4)}" fill="none" stroke="${b.color}" stroke-width="1.5" stroke-dasharray="4 3"/>` : `<path d="${rr(x, y, bw, hh, 4)}" fill="${b.color}" ${b.ghost ? 'fill-opacity=".22"' : ''}/>`; }
    s += `</g>`;
  });
  for (const l of lines) { let d = '', on = false;
    l.vals.forEach((v, i) => { if (v == null) { on = false; return; } d += (on ? 'L' : 'M') + cx(i) + ',' + yr(v); on = true; });
    s += `<path d="${d}" fill="none" stroke="${l.color}" stroke-width="2" ${l.dash ? `stroke-dasharray="${l.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
    if (l.dots) l.vals.forEach((v, i) => { if (v != null) s += `<circle cx="${cx(i)}" cy="${yr(v)}" r="3.5" fill="var(--glass-strong)" stroke="${l.color}" stroke-width="2"/>`; }); }
  cats.forEach((c, i) => { if (i % every === 0 || i === n - 1) s += `<text x="${cx(i)}" y="${h - 8}" text-anchor="middle" class="g-axis${c.cur ? ' cur' : ''}">${esc(c.label)}</text>`; });
  s += `</svg>`;
  const leg = [...bars.map(b => `<span><i style="${b.outline ? `border:1.5px dashed ${b.color};background:none` : `background:${b.color};${b.ghost ? 'opacity:.3' : ''}`}"></i>${esc(b.name)}</span>`), ...lines.map(l => `<span><i class="ln" style="border-top:2px ${l.dash ? 'dashed' : 'solid'} ${l.color};background:none;height:0;border-radius:0"></i>${esc(l.name)}</span>`)].join('');
  return `<div class="chart">${s}</div><div class="legend">${leg}${legendExtra}</div>`;
}

// Actuals and plan for one month, with a run-rate projection for the running month
function kpiMonth(ym) {
  const K = D.kpi, i = K.months.indexOf(ym), dIn = daysIn(ym), first = ym + '-01', last = ym + '-' + String(dIn).padStart(2, '0'), cur = M.today.slice(0, 7);
  const state = ym < cur ? 'past' : ym === cur ? 'live' : 'future', to = state === 'live' ? M.today : last;
  const p = state === 'future' ? null : period(first, to), a = p ? p.a : null, dNow = state === 'live' ? +M.today.slice(8, 10) : state === 'past' ? dIn : 0;
  const plan = k => (i >= 0 && K[k] ? K[k][i] : null);
  // run-rate: the last 14 days (crossing into the previous month if needed)
  let rr = null;
  if (state === 'live') { const w = 14, f14 = addDays(M.today, -(w - 1)), r = period(f14, M.today).a, rem = dIn - dNow;
    rr = { days: w, nmv: r.net / w, rev: r.rev / w, units: r.units / w, profit: r.profit / w, rem };
    rr.fNmv = a.net + rr.nmv * rem; rr.fRev = a.rev + rr.rev * rem; rr.fUnits = a.units + rr.units * rem; rr.fProfit = a.profit + rr.profit * rem;
    { const r7 = period(addDays(M.today, -6), M.today).a, r28 = period(addDays(M.today, -27), M.today).a, rv = [r7.rev / 7, rr.rev, r28.rev / 28], nv = [r7.net / 7, rr.nmv, r28.net / 28];
      rr.loRev = a.rev + Math.min(...rv) * rem; rr.hiRev = a.rev + Math.max(...rv) * rem; rr.loNmv = a.net + Math.min(...nv) * rem; rr.hiNmv = a.net + Math.max(...nv) * rem; } }
  const daily = new Map(); if (p) for (const x of p.ps) daily.set(x.date, (daily.get(x.date) || 0) + x.net);
  return { ym, i, dIn, dNow, first, last, state, a, plan, rr, daily };
}

function kpiParts(ym, cw) {
  const K = D.kpi, C = SER(), cur = M.today.slice(0, 7);
  const m = kpiMonth(ym), a = m.a || {}, pl = m.plan, live = m.state === 'live', fut = m.state === 'future';
  const ach = (v, p) => p ? v / p : null, paceF = live ? m.dNow / m.dIn : 1;
  const colorPct = (v, cost) => v == null ? 'inherit' : (cost ? v <= 1 : v >= 1) ? 'var(--good-ink)' : 'var(--crit-ink)';
  const PC = (v, cost) => `<b style="color:${colorPct(v, cost)}">${pct(v)}</b>`;
  // ---- tiles
  const fN = live ? m.rr.fNmv : a.net, need = live && m.rr.rem ? Math.max(0, (pl('netRev') - a.net) / m.rr.rem) : null;
  const tile = (lbl, val, sub, tipTxt, frac, good) => `<div class="kpi glass ktile"><div class="lbl">${lbl}${tipTxt ? ` <span class="info" data-tip="${esc(tipTxt)}">i</span>` : ''}</div><div class="val">${val}</div><div class="meta">${sub}</div>${frac != null ? `<div class="kbar"><i style="width:${Math.min(100, Math.max(0, frac * 100))}%;background:${good ? 'var(--good)' : 'var(--s1)'}"></i>${live ? `<em style="left:${paceF * 100}%"></em>` : ''}</div>` : ''}</div>`;
  const tiles = fut ? '' : `<div class="grid g-kpi k3">
    ${tile('NMV', `${usd(a.net)} <span class="of">/ ${usd(pl('netRev'))}</span>`, `${pct(ach(a.net, pl('netRev')))} of plan${live ? ` · pace ${pct(paceF)} of the month` : ''}`, 'Net merchandise value: what Wayfair pays (wholesale after promotion funding) + Amazon net sales. Plan = "Net Revenue" line of Cashflow 26+27.', ach(a.net, pl('netRev')), a.net >= pl('netRev') * paceF)}
    ${live ? tile('NMV forecast (month-end)', `${usd(fN)}`, `${PC(ach(fN, pl('netRev')))} of plan · run-rate ${usd(m.rr.nmv)}/day (last 14 days)${need ? ` · needs ${usd(need)}/day` : ''}`, 'Month-to-date NMV + average daily NMV of the last 14 days × days left in the month.', ach(fN, pl('netRev')), fN >= pl('netRev')) : tile('NMV vs plan', usd(a.net - pl('netRev')), 'gap to plan for the month', '', null)}
    ${tile('Revenue', `${usd(a.rev)} <span class="of">/ ${usd(pl('rev'))}</span>`, `${pct(ach(a.rev, pl('rev')))} of plan${live ? ` · forecast ${usd(m.rr.fRev)}` : ''}`, 'Wayfair base cost × units + Amazon selling price × units, before promotion. Plan = "Rev".', ach(a.rev, pl('rev')), a.rev >= pl('rev') * paceF)}
    ${tile('Units Sold', `${n0(a.units)} <span class="of">/ ${n0(pl('unit'))}</span>`, `${pct(ach(a.units, pl('unit')))} of plan${live ? ` · forecast ${n0(m.rr.fUnits)}` : ''}`, '', ach(a.units, pl('unit')), a.units >= pl('unit') * paceF)}
    ${tile('Profit', `<span style="color:${a.profit < 0 ? 'var(--crit-ink)' : 'inherit'}">${usd(a.profit)}</span> <span class="of">/ ${usd(pl('profit'))}</span>`, `${pct(ach(a.profit, pl('profit')))} of plan${live ? ` · forecast ${usd(m.rr.fProfit)}` : ''}`, 'Same cost rules as the Profit tab (after COGS, platform fees, returns, Tried & True and ads).', ach(a.profit, pl('profit')), a.profit >= pl('profit') * paceF)}
    ${tile('Profit Margin', `${pct(a.margin, 1)} <span class="of">/ ${pct(pl('profit') / pl('rev'), 1)}</span>`, `% Mkt Fee ${pct(a.mktPct, 1)} vs plan ${pct(pl('mkt') / pl('rev'), 1)}`, 'Profit ÷ Revenue, against the plan\'s Profit ÷ Rev.', null)}
  </div>`;
  // ---- month chart over the whole plan
  const ci = K.months.indexOf(cur), ms = S.kpiAll ? K.months : K.months.filter((x, j) => j <= Math.max(ci, K.months.indexOf(ym)) + 2), MM = ms.map(kpiMonth), J = x => K.months.indexOf(x);
  const monthTip = jj => { const x = MM[jj], A = x.a, j = J(x.ym); return tipRows(mLabel(x.ym), [['NMV plan', usd(K.netRev[j]), C[0]], ['NMV actual', A ? usd(A.net) : '—', C[0]], ...(x.rr ? [['NMV forecast', usd(x.rr.fNmv)]] : []), ['Achieved', A ? pct(A.net / K.netRev[j]) : '—'], ['Profit plan', usd(K.profit[j])], ['Profit actual', A ? usd(A.profit) : '—', C[2]], ['Units plan / actual', `${n0(K.unit[j])} / ${A ? n0(A.units) : '—'}`]]) + '<div class="tip-hint">Click to open this month</div>'; };
  const monthChart = dualChart({ cats: ms.map(x => ({ label: mLabel(x), key: x, cur: x === ym })),
    bars: [{ name: 'NMV plan', vals: ms.map(x => K.netRev[J(x)]), color: C[0], ghost: true }, { name: 'NMV actual', vals: MM.map(x => x.a ? x.a.net : null), color: C[0] }, { name: 'NMV forecast', vals: MM.map(x => x.rr ? x.rr.fNmv : null), color: C[0], outline: true, overlay: true, overlayOf: 1 }],
    lines: [{ name: 'Profit plan (right)', vals: ms.map(x => K.profit[J(x)]), color: C[2], dash: '5 4' }, { name: 'Profit actual (right)', vals: MM.map(x => x.a ? x.a.profit : null), color: C[2], dots: true }],
    tip: monthTip, click: 'kpim', h: 320, w: cw || CW('full') });
  // ---- daily chart for the selected month
  const days = Array.from({ length: m.dIn }, (_, k) => ym + '-' + String(k + 1).padStart(2, '0'));
  let cum = 0; const cumA = days.map((d, k) => { if (fut || (live && k + 1 > m.dNow)) return null; cum += m.daily.get(d) || 0; return cum; });
  const planDay = (pl('netRev') || 0) / m.dIn, cumP = days.map((d, k) => planDay * (k + 1));
  const cumF = live ? days.map((d, k) => k + 1 < m.dNow ? null : a.net + m.rr.nmv * (k + 1 - m.dNow)) : days.map(() => null);
  const dayTip = k => tipRows(dLong(days[k]), [['NMV (day)', usd(m.daily.get(days[k]) || 0), C[0]], ['Cumulative actual', cumA[k] == null ? '—' : usd(cumA[k]), C[2]], ['Cumulative plan', usd(cumP[k])], ...(cumF[k] != null ? [['Forecast', usd(cumF[k])]] : []), ...(cumA[k] != null ? [['vs plan', pct(cumA[k] / cumP[k])]] : [])]);
  const dayChart = dualChart({ cats: days.map((d, k) => ({ label: String(k + 1), key: d })), every: m.dIn > 20 ? 4 : 2,
    bars: [{ name: 'NMV per day', vals: days.map((d, k) => fut || (live && k + 1 > m.dNow) ? null : (m.daily.get(d) || 0)), color: C[0] }],
    lines: [{ name: 'Cumulative plan (right)', vals: cumP, color: 'var(--muted)', dash: '5 4' }, { name: 'Cumulative actual (right)', vals: cumA, color: C[2], dots: true }, ...(live ? [{ name: 'Forecast (right)', vals: cumF, color: C[2], dash: '2 4' }] : [])],
    tip: dayTip, h: 340, w: CW('full') });
  // ---- plan vs actual table
  const rows = [['Units sold', 'unit', x => x.units, n0], ['Revenue', 'rev', x => x.rev], ['GMV', 'gmv', x => x.gmv], ['Promotion', 'promo', x => x.promo, usd, 1], ['NMV (net revenue)', 'netRev', x => x.net, usd, 0, 1],
    ['Ad spend', 'ads', x => x.ads, usd, 1], ['Mkt fee (promotion + ads)', 'mkt', x => x.mkt, usd, 1], ['COGS', 'cogs', x => x.cogs, usd, 1], ['Fulfillment (CastleGate + Multichannel)', 'wh', x => x.cg + (x.mcf || 0), usd, 1],
    ['Amazon platform fees', 'platform', x => x.amzFee + (x.amzAccount || 0), usd, 1], ['DDA (Wayfair 4%)', 'dda', x => x.dda, usd, 1], ['Returns & incidents', 'ret', x => x.returns + x.incidents, usd, 1], ['Profit', 'profit', x => x.profit, usd, 0, 1], ['Profit margin', null, x => x.margin, v => pct(v, 1), 0, 0, 'm']];
  const fScale = live && a.net ? m.rr.fNmv / a.net : null;
  const tbl = `<div class="tbl-wrap"><table class="tbl pnl-tbl"><thead><tr><th>Line</th><th class="num">Plan</th><th class="num">${fut ? '' : live ? 'Month-to-date' : 'Actual'}</th>${live ? '<th class="num">Pace plan</th><th class="num">Forecast</th>' : ''}<th class="num">% of plan</th></tr></thead><tbody>${rows.map(([l, k, f, fm = usd, cost, bold, kind]) => {
    const p = kind === 'm' ? pl('profit') / pl('rev') : pl(k), v = fut ? null : f(a), fc = live && fScale && ['unit', 'rev', 'gmv', 'netRev', 'promo', 'mkt', 'cogs'].includes(k) ? (k === 'unit' ? m.rr.fUnits : k === 'rev' ? m.rr.fRev : k === 'netRev' ? m.rr.fNmv : v * fScale) : k === 'profit' && live ? m.rr.fProfit : null;
    const r = kind === 'm' || p == null || v == null || !p ? null : (live ? (fc != null ? fc : v / paceF) : v) / p;
    return `<tr${bold ? ' class="b"' : ''}><td>${bold ? '<b>' : ''}${esc(l)}${bold ? '</b>' : ''}</td><td class="num">${p == null ? '—' : fm(p)}</td><td class="num${v < 0 ? ' neg' : ''}">${v == null ? '—' : fm(v)}</td>${live ? `<td class="num">${p == null || kind === 'm' ? '—' : fm(p * paceF)}</td><td class="num">${fc == null ? '—' : fm(fc)}</td>` : ''}<td class="num">${r == null ? '—' : PC(r, cost)}</td></tr>`; }).join('')}</tbody></table></div><p class="sub" style="margin-top:8px">${live ? '% of plan for the running month uses the forecast where one exists, otherwise month-to-date ÷ the days elapsed. ' : ''}Cost lines: green = at or under plan. Plan lines come from Cashflow 26+27.</p>`;
  // ---- insights
  const ins = [];
  if (live) { const gap = m.rr.fNmv - pl('netRev');
    ins.push(`At the last-14-day run-rate (${usd(m.rr.nmv)}/day) ${mLabel(ym)} closes at <b>${usd(m.rr.fNmv)}</b> NMV, ${gap >= 0 ? `<b style="color:var(--good-ink)">${usd(gap)} above</b>` : `<b style="color:var(--crit-ink)">${usd(-gap)} short of</b>`} the ${usd(pl('netRev'))} plan.${gap < 0 && m.rr.rem ? ` Closing the gap needs <b>${usd(need)}/day</b> for the remaining ${m.rr.rem} day${m.rr.rem > 1 ? 's' : ''} (${(need / Math.max(m.rr.nmv, 1)).toFixed(1)}× today's pace).` : ''}`);
    ins.push(`Profit forecast <b>${usd(m.rr.fProfit)}</b> vs ${usd(pl('profit'))} plan. Margin ${pct(a.margin, 1)} vs plan ${pct(pl('profit') / pl('rev'), 1)} — ${a.margin >= pl('profit') / pl('rev') ? 'unit economics are on plan; the gap is volume.' : 'the gap is margin as well as volume: check promotion depth, ad spend and Amazon fulfillment cost.'}`); }
  else if (!fut) ins.push(`${mLabel(ym)} closed at <b>${usd(a.net)}</b> NMV (${pct(ach(a.net, pl('netRev')))} of plan) and <b>${usd(a.profit)}</b> profit (${pct(ach(a.profit, pl('profit')))} of plan).`);
  if (!fut && a.incidents + a.returns > 0) { const rc = recoverable(); ins.push(`Returns & incidents took <b>${usd(a.incidents + a.returns)}</b> this month vs ${usd(pl('ret'))} in the plan.${rc.amt ? ` ${usd(rc.amt)} is disputable (${rc.n} case${rc.n > 1 ? 's' : ''}); recovering it lifts profit to ${usd(a.profit + Math.min(rc.amt, a.incidents + a.returns))}.` : ''}`); }
  if (!fut) { const pr = a.rev ? a.promo / a.rev : null, pp = pl('promo') / pl('rev'); if (pr != null) ins.push(`Promotion is ${pct(pr, 1)} of revenue vs ${pct(pp, 1)} in the plan; ads ${pct(a.tacos, 1)} vs ${pct(pl('ads') / pl('rev'), 1)}.${pr > pp * 1.15 ? ' Discounts run deeper than planned — every extra point of promotion comes straight out of profit.' : ''}`); }
  { const nx = K.months[K.months.indexOf(cur) + 1]; if (nx && live) { const j = K.months.indexOf(nx); ins.push(`Next month (${mLabel(nx)}) plans <b>${usd(K.netRev[j])}</b> NMV and ${n0(K.unit[j])} units = ${usd(K.netRev[j] / daysIn(nx))}/day, ${(K.netRev[j] / daysIn(nx) / Math.max(m.rr.nmv, 1)).toFixed(1)}× the current run-rate${K.netRev[j] / daysIn(nx) > m.rr.nmv * 1.3 ? ' — needs new traffic (events, ads budget, Amazon vanities buyable) rather than pace alone' : ''}.`); } }
  { const tot = K.months.filter(x => x <= cur), pN = sum(tot, x => K.netRev[J(x)]), aN = sum(MM.filter(x => x.a && x.ym <= cur), x => x.a.net); ins.push(`Plan to date (${mLabel(K.months[0])} – ${mLabel(cur)}): <b>${usd(aN)}</b> NMV vs ${usd(pN)} plan (${pct(pN ? aN / pN : null)}). Full plan ${mLabel(K.months[0])} – ${mLabel(K.months[K.months.length - 1])}: ${usd(sum(K.netRev, v => v))} NMV.`); }
  return { m, tbl, monthChart, ins };
}

// Contribution by platform: how much of each metric Wayfair and Amazon bring, by month and for the selected period
function platformContrib() {
  const C = SER(), col = { wf: C[0], amz: C[2] }, METR = { net: ['NMV', usd], profit: ['Profit', usd], units: ['Units', n0], contrib: ['Contribution before ads', usd], ads: ['Ad spend', usd] }, mk = METR[S.pcm] ? S.pcm : 'net';
  const val = (a, k) => k === 'contrib' ? a.profit + a.ads : a[k];
  const first = (M.first || M.today).slice(0, 7), cur = M.today.slice(0, 7), months = []; for (let x = first; x <= cur; x = addDays(x + '-28', 7).slice(0, 7)) months.push(x);
  const rows = months.map(ym => { const f = ym + '-01', t = ym === cur ? M.today : ym + '-' + daysIn(ym); return { ym, wf: chanPeriod('wf', f, t).a, amz: chanPeriod('amz', f, t).a }; });
  // stacked bars (negatives drawn below zero)
  const w = CW('wide'), h = 300, L = 56, R = 10, T = 12, B = 30, cw = w - L - R, ch = h - T - B, band = cw / Math.max(rows.length, 1), bw = Math.min(46, band * 0.55);
  const pos = r => Math.max(0, val(r.wf, mk)) + Math.max(0, val(r.amz, mk)), neg = r => Math.min(0, val(r.wf, mk)) + Math.min(0, val(r.amz, mk));
  const hi = Math.max(...rows.map(pos), 1), lo = Math.min(...rows.map(neg), 0), sc = nice(hi - lo), top = Math.ceil(hi / sc.step) * sc.step, bot = lo < 0 ? -Math.ceil(-lo / sc.step) * sc.step : 0;
  const y = v => T + (top - v) / ((top - bot) || 1) * ch;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`; for (let v = bot; v <= top + 1e-9; v += sc.step) s += `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(METR[mk][1] === usd ? usdK(v) : n0(v))}</text>`; s += `</g>`;
  rows.forEach((r, i) => { const x = L + band * i + (band - bw) / 2, tW = val(r.wf, mk), tA = val(r.amz, mk), tot = tW + tA;
    const tipH = tipRows(mLabel(r.ym) + ' · ' + METR[mk][0], [['Wayfair', METR[mk][1](tW), col.wf], ['Amazon', METR[mk][1](tA), col.amz], ['Total', METR[mk][1](tot)], ['Wayfair share', tot ? pct(tW / tot) : '—'], ['Amazon share', tot ? pct(tA / tot) : '—']]);
    s += `<g data-tip="${esc(tipH)}"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ch}"/>`;
    let up = 0, dn = 0; for (const [ch2, v] of [['wf', tW], ['amz', tA]]) { if (!v) continue; if (v > 0) { s += `<rect x="${x}" y="${y(up + v)}" width="${bw}" height="${Math.max(0, y(up) - y(up + v) - 1)}" rx="3" fill="${col[ch2]}"/>`; up += v; } else { s += `<rect x="${x}" y="${y(dn) + 1}" width="${bw}" height="${Math.max(0, y(dn + v) - y(dn) - 1)}" rx="3" fill="${col[ch2]}" fill-opacity=".75"/>`; dn += v; } }
    s += `</g><text x="${L + band * i + band / 2}" y="${h - 8}" text-anchor="middle" class="g-axis">${esc(mLabel(r.ym))}</text>`; });
  if (bot < 0) s += `<line x1="${L}" x2="${w - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--muted)"/>`;
  s += `</svg>`;
  // share table for the selected period
  const [f, t] = range(), W = chanPeriod('wf', f, t).a, Z = chanPeriod('amz', f, t).a;
  // shares only make sense when both parts are positive; otherwise show the amounts and who adds / subtracts
  const share = [['Units', 'units', n0], ['Orders', 'orders', n0], ['Revenue', 'rev', usd], ['NMV', 'net', usd], ['Contribution before ads', 'contrib', usd], ['Ad spend', 'ads', usd], ['Profit', 'profit', usd]].map(([l, k, fm]) => { const a = val(W, k), b = val(Z, k), tt = a + b, ok = a >= 0 && b >= 0 && tt > 0; return { l, a, b, tt, fm, ok, sa: ok ? a / tt : null, sb: ok ? b / tt : null }; });
  const bar = r => r.ok ? `<div class="sbar"><i style="width:${r.sa * 100}%;background:${col.wf}"></i><i style="width:${r.sb * 100}%;background:${col.amz}"></i></div>` : `<div class="sbar neg">${[['Wayfair', r.a], ['Amazon', r.b]].filter(x => x[1] < 0).map(x => `${x[0]} −${r.fm(-x[1])}`).join(' · ') || 'no value'}</div>`;
  const tbl = `<div class="tbl-wrap"><table class="tbl contrib-tbl"><thead><tr><th>Metric</th><th class="num"><i class="sw" style="background:${col.wf}"></i>Wayfair</th><th class="num"><i class="sw" style="background:${col.amz}"></i>Amazon</th></tr></thead><tbody>${share.map(r => `<tr><td><b>${esc(r.l)}</b><div class="sub">total ${r.fm(r.tt)}</div>${bar(r)}</td><td class="num${r.a < 0 ? ' neg' : ''}">${r.ok ? pct(r.sa) : r.fm(r.a)}${r.ok ? `<div class="sub">${r.fm(r.a)}</div>` : ''}</td><td class="num${r.b < 0 ? ' neg' : ''}">${r.ok ? pct(r.sb) : r.fm(r.b)}${r.ok ? `<div class="sub">${r.fm(r.b)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  const btns = `<div class="btn-row">${Object.entries(METR).map(([k, [l]]) => `<button class="view-toggle" data-pcm="${k}" aria-pressed="${mk === k}">${esc(l.split(' ')[0])}</button>`).join('')}</div>`;
  const nSh = share[3], pSh = share[6];
  const note = `Wayfair brings ${nSh.ok ? pct(nSh.sa) : '—'} of NMV in the selected period; profit: Wayfair ${usd(pSh.a)}, Amazon ${usd(pSh.b)}.`;
  return `<div class="grid g-21">${card('Contribution by platform · by month', `Stacked ${METR[mk][0]} per month: Wayfair vs Amazon (negative values below the line) · hover for shares`, `<div class="chart">${s}</div><div class="legend"><span><i style="background:${col.wf}"></i>Wayfair</span><span><i style="background:${col.amz}"></i>Amazon</span></div>`, { actions: btns })}
  ${card('Platform share · selected period', note, donut([{ label: 'Wayfair', v: Math.max(0, W.net), color: col.wf, extra: [['Units', n0(W.units)], ['Profit', usd(W.profit)]] }, { label: 'Amazon', v: Math.max(0, Z.net), color: col.amz, extra: [['Units', n0(Z.units)], ['Profit', usd(Z.profit)]] }], { fmt: usd, center: pct(nSh.sa), sub: 'Wayfair NMV' }).replace('<div class="donut-wrap">', '<div class="donut-wrap donut-narrow">') + `<div class="mini-rows"><div class="hd"><span></span><b style="color:${col.wf}">Wayfair</b><b style="color:${col.amz}">Amazon</b></div>${[['Units', n0(W.units), n0(Z.units)], ['Ad spend', usd(W.ads), usd(Z.ads)], ['Profit', usd(W.profit), usd(Z.profit)], ['Profit Margin', pct(W.margin, 1), pct(Z.margin, 1)]].map(([l, x, y]) => `<div><span>${l}</span><b style="color:${col.wf}">${x}</b><b style="color:${col.amz}">${y}</b></div>`).join('')}</div>`)}</div>`;
}


// ================= Executive Brief: Overview + KPI in one page, built to present to the BOD (daily / weekly / monthly) =================
// Narrative text is written natively in both languages (metric names stay English); [data-notr] keeps the dictionary off it.
const lastCogsG = part => { const Lr = M.layers[part]; return Lr && Lr.length ? Lr[Lr.length - 1].cogs : 0; };
const VI = () => !!(window.LG_I18N && window.LG_I18N.lang === 'vi');
const L = (en, vi) => VI() ? vi : en;
const NT = (tag, html, cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''} data-notr>${html}</${tag}>`;
const dV = s => { const [y, m, d] = s.split('-'); return VI() ? `${+d}/${+m}` : `${MON[+m - 1]} ${+d}`; };
const mV = ym => { const [y, m] = ym.split('-'); return VI() ? `T${+m}/${y.slice(2)}` : mLabel(ym); };
const pp = v => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(1) + ' pp';

function briefRange() { const r = briefRange0(); if (S.bcmp === 'yoy') { const y1 = d => (+d.slice(0, 4) - 1) + d.slice(4); r.pf = y1(r.f); r.pt = y1(r.t); r.cmp = L('same period last year', 'cùng kỳ năm trước'); } return r; }
function briefRange0() {
  const t0 = M.today, y = addDays(t0, -1), mode = S.bp || 'month', cur = t0.slice(0, 7);
  if (mode === 'day') return { mode, f: y, t: y, pf: addDays(y, -7), pt: addDays(y, -7), ym: y.slice(0, 7), label: dV(y), cmp: L('same weekday last week', 'cùng thứ tuần trước') };
  if (mode === 'quarter') { const cq = `${t0.slice(0, 4)}-Q${Math.floor((+t0.slice(5, 7) - 1) / 3) + 1}`, q = S.bq && S.bq <= cq ? S.bq : cq, y = +q.slice(0, 4), n = +q.slice(6), f = `${y}-${String(n * 3 - 2).padStart(2, '0')}-01`, qe = addDays(`${n === 4 ? y + 1 : y}-${String(n === 4 ? 1 : n * 3 + 1).padStart(2, '0')}-01`, -1), t = [qe, t0].sort()[0];
    const pf = n === 1 ? `${y - 1}-10-01` : `${y}-${String(n * 3 - 5).padStart(2, '0')}-01`, pt = [addDays(pf, diffDays(f, t)), addDays(f, -1)].sort()[0];
    return { mode, f, t, pf, pt, ym: t.slice(0, 7), label: `Q${n}/${y}` + (t < qe ? L(' · quarter-to-date', ' · lũy kế quý') : ''), cmp: L('same days last quarter', 'cùng kỳ quý trước') }; }
  if (mode === 'week') { const w1 = S.bwk || addDays(weekStart(M.today), -7), w2 = S.bwk2 && S.bwk2 >= w1 ? S.bwk2 : w1, f = w1, t = [addDays(w2, 6), M.today].sort()[0], n = diffDays(f, t) + 1, k = Math.round(diffDays(w1, w2) / 7) + 1;
    return { mode, f, t, pf: addDays(f, -n), pt: addDays(f, -1), ym: t.slice(0, 7), label: k > 1 ? `W${isoWeek(w1)}–W${isoWeek(w2)} (${k} ${L('weeks', 'tuần')})` : wkLabel(w1) + (t < addDays(w1, 6) ? L(' · to date', ' · đến nay') : ''), cmp: k > 1 ? L(`previous ${k} weeks`, `${k} tuần liền trước`) : L('previous week', 'tuần liền trước') }; }
  const ym = S.kpiM && D.kpi && D.kpi.months.includes(S.kpiM) && S.kpiM <= cur ? S.kpiM : cur, dIn = daysIn(ym), f = ym + '-01', t = ym === cur ? t0 : ym + '-' + String(dIn).padStart(2, '0');
  const pm = addDays(f, -1).slice(0, 7), pf = pm + '-01', pt = addDays(pf, Math.min(diffDays(f, t), daysIn(pm) - 1));
  return { mode, ym, f, t, pf, pt, label: mV(ym) + (ym === cur ? L(' · month-to-date', ' · lũy kế tháng') : ''), cmp: L('same days last month', 'cùng kỳ tháng trước') };
}

// ---- SKU portfolio: classify every SKU on the last 30 days (momentum on 14 vs 14 days) ----
const SKU_CLS = {
  hero: ['Hero · GMV Driver', 'Hero · Kéo GMV', 1, 'Big share of NMV, healthy margin after ads, little ad dependence.', 'Chiếm tỷ trọng NMV lớn, margin sau ads tốt, ít phụ thuộc quảng cáo.', 'Protect stock & price; feature in every event; never let it go OOS.', 'Giữ tồn kho & giá; đưa vào mọi event; không để OOS.'],
  rising: ['Rising Star', 'Rising Star · Đang lên', 2, 'Sales up ≥30% vs the previous 14 days and still profitable.', 'Số bán 14 ngày gần nhất tăng ≥30% so với 14 ngày trước, vẫn có lãi.', 'Scale ads and stock step by step; add to the next event.', 'Tăng ads & tồn kho từng bước; đưa vào event kế tiếp.'],
  profit: ['Profit Builder', 'Profit Builder · Tạo lãi', 4, 'Margin after ads above plan, but small volume.', 'Margin sau ads cao hơn plan nhưng volume còn nhỏ.', 'Buy more traffic: every extra unit is profitable.', 'Mua thêm traffic: mỗi unit bán thêm đều có lãi.'],
  paid: ['Ad-Dependent', 'Ad-Dependent · Phụ thuộc ads', 3, 'Volume is bought: TACoS > 12% or margin after ads under half of plan.', 'Volume đến từ ads/khuyến mãi: TACoS > 12% hoặc margin sau ads < ½ plan.', 'Cut wasted keywords, lower bids, lift organic rank and content.', 'Cắt keyword lãng phí, hạ bid, cải thiện organic rank & content.'],
  core: ['Core', 'Core · Nền', 'ink2', 'Sells and makes money, nothing stands out.', 'Có bán và có lãi, chưa nổi bật.', 'Maintain; bundle or cross-sell with a Hero.', 'Duy trì; bundle hoặc cross-sell cùng Hero.'],
  drain: ['Margin Drain', 'Margin Drain · Âm lãi', 'crit', 'Loses money after ads, returns and fees.', 'Lỗ sau khi trừ ads, hoàn hàng và phí.', 'Fix price / discount depth or pause ads until contribution turns positive.', 'Sửa giá / độ sâu giảm giá hoặc dừng ads đến khi contribution dương.'],
  sleeper: ['Sleeper', 'Sleeper · Chậm bán', 'muted', 'In stock, ≤1 unit sold in 30 days.', 'Có tồn kho nhưng ≤1 unit trong 30 ngày.', 'Clear before free storage ends: deal, coupon, better content; no reorder.', 'Xả trước khi hết miễn phí lưu kho: deal, coupon, sửa content; không nhập thêm.'],
};
const clsColor = k => { const v = SKU_CLS[k][2]; return typeof v === 'number' ? SER()[v - 1] : cssv('--' + v); };
const clsName = k => L(SKU_CLS[k][0], SKU_CLS[k][1]);
function skuModel(t) {
  const f = addDays(t, -29), f14 = addDays(t, -13), p14 = addDays(t, -27), ad = ads(f, t);
  const pcs = basePieces().filter(x => !x.tt && x.date >= p14 && x.date <= t), mon = pcs.filter(x => x.date >= f);
  const inv = {}; for (const r of (D.wf && D.wf.inv) || []) inv[r[0]] = { onHand: +r[2] || 0, avail: +r[3] || 0 };
  const K = D.kpi, ki = K ? K.months.indexOf(t.slice(0, 7)) : -1, tgtM = ki >= 0 ? K.profit[ki] / K.rev[ki] : 0.1;
  const totNet = sum(mon, x => x.net) || 1, parts = new Set([...mon.map(x => x.part), ...Object.keys(inv).filter(k => inv[k].onHand > 0 && passProd(k))]);
  const rows = [];
  for (const part of parts) {
    const xs = mon.filter(x => x.part === part), g = agg(xs), a = ad.byPart[part] || 0, after = g.gp - a;
    const u14 = sum(pcs.filter(x => x.part === part && x.date >= f14), x => x.qty), uP = sum(pcs.filter(x => x.part === part && x.date < f14), x => x.qty);
    const st = inv[part] || { onHand: 0, avail: 0 }, v = g.units / 30;
    const chs = {}; for (const x of pcs.filter(x => x.part === part)) { const c = chs[x.ch] = chs[x.ch] || { u14: 0, uP: 0, days: new Set() }; if (x.date >= f14) { c.u14 += x.qty; c.days.add(x.date); } else c.uP += x.qty; }
    const r = { part, units: g.units, net: g.net, rev: g.rev, gp: g.gp, ads: a, after, mA: g.rev ? after / g.rev : null, tacos: g.rev ? a / g.rev : 0, share: g.net / totNet, u14, uP, mom: uP ? u14 / uP - 1 : (u14 >= 2 ? 9 : 0), stock: st.onHand, avail: st.avail, cover: v ? st.avail / v : null, chs };
    r.cls = g.units <= 1 && st.onHand > 0 && !(u14 >= 1 && uP === 0 && g.units === 1) ? 'sleeper' : !g.units ? null
      : r.mA < -0.03 ? 'drain'
      : r.share >= 0.15 && r.mA >= tgtM * 0.5 && r.tacos <= 0.12 ? 'hero'
      : (r.share >= 0.10 || g.units >= 5) && (r.tacos > 0.12 || r.mA < tgtM * 0.5) ? 'paid'
      : r.mom >= 0.3 && u14 >= 2 && r.mA >= 0 ? 'rising'
      : r.mA >= tgtM ? 'profit' : 'core';
    if (r.cls) rows.push(r);
  }
  rows.sort((x, y) => y.net - x.net);
  return { rows, tgtM, f, t };
}
function skuBubble(m, { w = CW('full'), h = 340 } = {}) {
  const pts = m.rows.filter(r => r.units > 0); if (!pts.length) return '<div class="empty">No sales in the last 30 days</div>';
  const Lm = 56, R = 18, T = 18, B = 40, xmax = nice(Math.max(...pts.map(r => r.units)) * 1.1).max;
  const ys = pts.map(r => Math.max(-0.6, Math.min(0.8, r.mA || 0))), lo = Math.min(-0.1, ...ys) - 0.05, hi = Math.max(0.3, ...ys) + 0.05;
  const X = v => Lm + v / xmax * (w - Lm - R), Y = v => T + (hi - v) / (hi - lo) * (h - T - B), nmax = Math.max(...pts.map(r => r.net), 1);
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let v = Math.ceil(lo * 10) / 10; v <= hi + 1e-9; v += 0.1) s += `<line x1="${Lm}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${Lm - 8}" y="${Y(v) + 4}" text-anchor="end">${pct(v)}</text>`;
  const xs = nice(xmax, 5); for (let v = 0; v <= xmax + 1e-9; v += xs.step) s += `<text x="${X(v)}" y="${h - B + 16}" text-anchor="middle">${n0(v)}</text>`;
  s += `</g><line class="axis" x1="${Lm}" x2="${w - R}" y1="${Y(0)}" y2="${Y(0)}"/>`;
  s += `<line x1="${Lm}" x2="${w - R}" y1="${Y(m.tgtM)}" y2="${Y(m.tgtM)}" stroke="var(--good)" stroke-dasharray="5 4"/><text x="${w - R}" y="${Y(m.tgtM) - 6}" text-anchor="end" class="g-axis">plan margin ${pct(m.tgtM, 1)}</text>`;
  const ord = [...pts].sort((a, b) => b.net - a.net);
  for (const r of ord) { const cx = X(r.units), cy = Y(Math.max(lo + 0.02, Math.min(hi - 0.02, r.mA || 0))), rad = 6 + 22 * Math.sqrt(Math.max(r.net, 0) / nmax);
    s += `<g data-tip="${esc(tipRows(r.part + ' · ' + clsName(r.cls), [['Units (30d)', n0(r.units)], ['NMV', usd(r.net)], ['NMV share', pct(r.share, 1)], ['Margin after ads', pct(r.mA, 1)], ['TACoS', pct(r.tacos, 1)], ['Momentum 14d', r.uP ? (r.mom >= 0 ? '+' : '') + pct(r.mom) : r.u14 ? 'new' : '—'], ['Stock / cover', `${n0(r.avail)} · ${r.cover == null ? '—' : n0(r.cover) + ' d'}`]]))}"><circle cx="${cx}" cy="${cy}" r="${rad.toFixed(1)}" fill="${clsColor(r.cls)}" fill-opacity=".78" stroke="var(--glass-strong)" stroke-width="2"/>${ord.indexOf(r) < 7 ? `<text x="${cx}" y="${cy - rad - 5}" text-anchor="middle" class="g-axis" style="font-weight:700;fill:var(--ink)">${esc(r.part)}</text>` : ''}</g>`; }
  s += `<text x="${(Lm + w - R) / 2}" y="${h - 6}" text-anchor="middle" class="g-axis">Units sold, last 30 days →</text><text x="12" y="${T + 4}" class="g-axis" transform="rotate(-90 12 ${T + 4})" text-anchor="end">Margin after ads</text></svg>`;
  return `<div class="chart">${s}</div>`;
}

// burn-up: cumulative NMV vs plan (single axis)
function burnUp(m, { w = CW('half'), h = 300 } = {}) {
  const days = Array.from({ length: m.dIn }, (_, k) => m.ym + '-' + String(k + 1).padStart(2, '0')), plan = (m.plan('netRev') || 0), C = SER();
  let c = 0; const act = days.map((d, k) => { if (m.state === 'future' || (m.state === 'live' && k + 1 > m.dNow)) return null; c += m.daily.get(d) || 0; return c; });
  const fc = m.rr ? days.map((d, k) => k + 1 < m.dNow ? null : m.a.net + m.rr.nmv * (k + 1 - m.dNow)) : days.map(() => null);
  const Lm = 56, R = 12, T = 14, B = 30, mx = nice(Math.max(plan, ...act.filter(v => v != null), ...fc.filter(v => v != null), 1)), n = days.length;
  const X = k => Lm + k / (n - 1) * (w - Lm - R), Y = v => T + (1 - v / mx.max) * (h - T - B);
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img"><g class="grid">`;
  for (let v = 0; v <= mx.max + 1e-9; v += mx.step) s += `<line x1="${Lm}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${Lm - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(usdK(v))}</text>`;
  s += `</g>`;
  const path = vals => vals.map((v, k) => v == null ? null : `${X(k).toFixed(1)},${Y(v).toFixed(1)}`).filter(Boolean).join(' ');
  const ak = act.reduce((p, v, k) => v != null ? k : p, -1);
  if (ak >= 0) s += `<path d="M${X(0)},${Y(0)}L${path(act).split(' ').join('L')}L${X(ak)},${Y(0)}Z" fill="${C[0]}" fill-opacity=".14"/>`;
  s += `<line x1="${X(0)}" y1="${Y(plan / n)}" x2="${X(n - 1)}" y2="${Y(plan)}" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 4"/>`;
  if (m.rr) s += `<polyline points="${path(fc)}" fill="none" stroke="${C[0]}" stroke-width="2" stroke-dasharray="2 4"/>`;
  if (ak >= 0) s += `<polyline points="${path(act)}" fill="none" stroke="${C[0]}" stroke-width="2.5"/><circle cx="${X(ak)}" cy="${Y(act[ak])}" r="5" fill="${C[0]}" stroke="var(--glass-strong)" stroke-width="2"/>`;
  const hw = (w - Lm - R) / (n - 1);
  days.forEach((d, k) => { s += `<g class="hov" data-tip="${esc(tipRows(dLong(d), [['NMV that day', act[k] != null ? usd(m.daily.get(d) || 0) : '—'], ['Cumulative actual', act[k] != null ? usd(act[k]) : '—', C[0]], ['Cumulative plan', usd(plan / n * (k + 1))], ...(fc[k] != null ? [['Forecast', usd(fc[k])]] : [])]))}"><line class="xh" x1="${X(k)}" x2="${X(k)}" y1="${T}" y2="${h - B}"/><rect class="hit" x="${X(k) - hw / 2}" y="${T}" width="${hw}" height="${h - T - B}"/></g>`;
    if (k % 5 === 0 || k === n - 1) s += `<text x="${X(k)}" y="${h - 10}" text-anchor="middle">${k + 1}</text>`; });
  s += `</svg>`;
  return `<div class="chart">${s}</div><div class="legend"><span><i class="line" style="background:${C[0]};color:${C[0]}"></i>Cumulative NMV</span><span><i class="dash" style="background:var(--muted);color:var(--muted)"></i>Plan</span>${m.rr ? `<span><i class="dash" style="background:${C[0]};color:${C[0]}"></i>Forecast (14-day run-rate)</span>` : ''}</div>`;
}
// bullet bars: cost ratio actual vs plan marker
function bullets(rows) {
  const mx = Math.max(...rows.flatMap(r => [r.v || 0, r.p || 0]), 0.01) * 1.15;
  return `<div class="bullets">${rows.map(r => { const bad = r.p != null && r.v > r.p * 1.02; return `<div class="row" data-tip="${esc(tipRows(r.l, [['Actual', pct(r.v, 1) + (r.amt != null ? ' · ' + usd(r.amt) : '')], ['Plan', r.p == null ? '—' : pct(r.p, 1)], ...(r.p != null ? [['Gap', pp(r.v - r.p)]] : [])]))}"><span>${esc(r.l)}</span><div class="tr"><i style="width:${Math.min(100, (r.v || 0) / mx * 100)}%;background:${bad ? 'var(--crit)' : 'var(--s1)'}"></i>${r.p != null ? `<em style="left:${r.p / mx * 100}%"></em>` : ''}</div><b>${pct(r.v, 1)}<small>${r.p != null ? 'plan ' + pct(r.p, 1) : ''}</small></b></div>`; }).join('')}</div><div class="legend"><span><i style="background:var(--s1)"></i>Actual (% of revenue)</span><span><i style="background:var(--crit)"></i>Above plan</span><span><i class="tick"></i>Plan</span></div>`;
}
const sigList = (items, tone) => items.length ? items.map(x => `<div class="sig ${tone}" data-notr${x.go ? ` data-goto="${x.go}"` : ''}><i>${tone === 'good' ? '▲' : tone === 'bad' ? '!' : '→'}</i><div><b>${x.t}</b><span>${x.m}</span></div></div>`).join('') : `<div class="sig none">${L('Nothing to flag', 'Không có gì nổi bật')}</div>`;

function viewBrief() {
  const R0 = briefRange(), { f, t, pf, pt } = R0, C = SER(), K = D.kpi;
  const cur = period(f, t), prev = period(pf, pt), a = cur.a, b = prev.a, both = S.platform === 'all';
  const ym = R0.ym, km = K && K.months.includes(ym) ? kpiMonth(ym) : null, live = km && km.state === 'live';
  const P = k => target(k, f, t), pl = k => km ? km.plan(k) : null;
  const planM = pl('rev') ? pl('profit') / pl('rev') : null, planMkt = pl('rev') ? pl('mkt') / pl('rev') : null, planRet = pl('rev') ? pl('ret') / pl('rev') : null;
  const retPct = a.rev ? (a.returns + a.incidents) / a.rev : null;
  // ---- verdict
  const ratio = R0.mode === 'month' && live && km.rr ? km.rr.fNmv / pl('netRev') : P('netRev') ? a.net / P('netRev') : null;
  const vs = ratio == null ? null : ratio >= 1 ? ['good', L('On track', 'Đúng tiến độ')] : ratio >= 0.9 ? ['warn', L('At risk', 'Có rủi ro')] : ['crit', L('Off track', 'Chậm tiến độ')];
  const headline = R0.mode === 'month' && live && km.rr
    ? L(`NMV forecast <b>${usd(km.rr.fNmv)}</b> = <b>${pct(ratio)}</b> of the ${usd(pl('netRev'))} plan · profit forecast <b>${usd(km.rr.fProfit)}</b> vs ${usd(pl('profit'))}`, `Dự phóng NMV <b>${usd(km.rr.fNmv)}</b> = <b>${pct(ratio)}</b> plan ${usd(pl('netRev'))} · dự phóng Profit <b>${usd(km.rr.fProfit)}</b> / plan ${usd(pl('profit'))}`)
    : L(`NMV <b>${usd(a.net)}</b> = <b>${pct(ratio)}</b> of plan for the period · profit <b>${usd(a.profit)}</b>`, `NMV <b>${usd(a.net)}</b> = <b>${pct(ratio)}</b> plan của kỳ · Profit <b>${usd(a.profit)}</b>`);
  // ---- scorecard
  const ser = briefSeries(f, t);
  const tileB = (lbl, val, { plan, cur: v, prevV, cost, isPct, sub = '', tipT = '', sp } = {}) => {
    const ach = plan ? (isPct ? null : v / plan) : null, ok = plan == null ? null : isPct ? (cost ? v <= plan : v >= plan) : (cost ? v <= plan : v >= plan);
    const dl = prevV != null ? delta(v, prevV, { invert: !!cost, pp: !!isPct }) : '';
    return `<div class="kpi glass ktile btile"><div class="lbl">${lbl}${tipT ? ` <span class="info" data-tip="${esc(tipT)}">i</span>` : ''}</div><div class="val">${val}</div>${sp ? spark(sp, cost ? cssv('--s2') : SER()[0]) : ''}
      ${NT('div', `${plan != null ? `<span class="pl ${ok ? 'ok' : 'no'}">${isPct ? `plan ${pct(plan, 1)}` : v < 0 || plan < 0 ? `plan ${usd(plan)}` : `${pct(ach)} plan`}</span>` : ''}${dl}${sub ? `<span class="sub2">${sub}</span>` : ''}`, 'meta')}
      ${plan && !isPct ? `<div class="kbar"><i style="width:${Math.min(100, Math.max(0, (ach || 0) * 100))}%;background:${ok ? 'var(--good)' : 'var(--s1)'}"></i></div>` : ''}</div>`; };
  const tiles = `<div class="grid g-kpi k3 bscore">
    ${tileB('NMV', usd(a.net), { sp: ser.net, plan: P('netRev'), cur: a.net, prevV: b.net, sub: live && R0.mode === 'month' ? L(`forecast ${usd(km.rr.fNmv)}`, `dự phóng ${usd(km.rr.fNmv)}`) : '', tipT: 'Net merchandise value: Wayfair wholesale after promotion funding + Amazon net sales. Plan pro-rated by day from Cashflow 26+27.' })}
    ${tileB('Units Sold', n0(a.units), { sp: ser.units, plan: P('unit'), cur: a.units, prevV: b.units, sub: L(`${n0(a.orders)} orders`, `${n0(a.orders)} đơn`) })}
    ${tileB('Profit', `<span class="${a.profit < 0 ? 'neg' : ''}">${usd(a.profit)}</span>`, { sp: ser.profit, plan: P('profit'), cur: a.profit, prevV: b.profit, sub: live && R0.mode === 'month' ? L(`forecast ${usd(km.rr.fProfit)}`, `dự phóng ${usd(km.rr.fProfit)}`) : '', tipT: 'After COGS (FIFO), platform fees, Tried & True, returns & incidents and ads.' })}
    ${tileB('Profit Margin', pct(a.margin, 1), { sp: ser.margin, plan: planM, cur: a.margin, prevV: b.margin, isPct: 1 })}
    ${tileB('% Mkt Fee', pct(a.mktPct, 1), { sp: ser.mkt, plan: planMkt, cur: a.mktPct, prevV: b.mktPct, isPct: 1, cost: 1, sub: `${usd(a.mkt)} · TACoS ${pct(a.tacos, 1)}`, tipT: '(Promotion + ad spend) ÷ Revenue' })}
    ${tileB('% Returns & Incidents', pct(retPct, 1), { sp: ser.ret, plan: planRet, cur: retPct, prevV: b.rev ? (b.returns + b.incidents) / b.rev : null, isPct: 1, cost: 1, sub: usd(a.returns + a.incidents), tipT: 'Wayfair returns + incident deductions + Amazon refunds ÷ Revenue' })}
  </div>`;
  // ---- SKU model + signals
  const sm = skuModel(t), byCls = groupBy(sm.rows, r => r.cls), hi = [], lo = [];
  const chg = b.net ? a.net / b.net - 1 : null;
  if (chg != null && chg >= 0.1) hi.push({ t: L(`NMV +${pct(chg)} vs ${R0.cmp}`, `NMV +${pct(chg)} so với ${R0.cmp}`), m: `${usd(a.net)} vs ${usd(b.net)}` });
  if (chg != null && chg <= -0.1) lo.push({ t: L(`NMV ${pct(chg)} vs ${R0.cmp}`, `NMV ${pct(chg)} so với ${R0.cmp}`), m: `${usd(a.net)} vs ${usd(b.net)}` });
  for (const r of sm.rows) for (const [ch, c] of Object.entries(r.chs)) if (c.u14 >= 3 && c.u14 >= c.uP * 1.5) hi.push({ t: L(`${r.part} is taking off on ${chName(ch)}`, `${r.part} bắt đầu bán đều trên ${chName(ch)}`), m: L(`${c.u14} units in 14 days (prev. ${c.uP}) · sold on ${c.days.size} of 14 days`, `${c.u14} units/14 ngày (trước đó ${c.uP}) · có đơn ${c.days.size}/14 ngày`), go: 'sales' });
  const best = [...sm.rows].filter(r => r.after > 0).sort((x, y) => y.after - x.after)[0];
  if (best) hi.push({ t: L(`${best.part}: top profit SKU`, `${best.part}: SKU lãi nhất`), m: L(`${usd(best.after)} after ads in 30 days · margin ${pct(best.mA, 0)}`, `${usd(best.after)} sau ads/30 ngày · margin ${pct(best.mA, 0)}`), go: 'profit' });
  if (both) { const W = cur.a, wf = chanPeriod('wf', f, t).a, az = chanPeriod('amz', f, t).a;
    if (az.units && az.profit < 0) lo.push({ t: L(`Amazon loses ${usd(-az.profit)}`, `Amazon lỗ ${usd(-az.profit)}`), m: L(`${n0(az.units)} units · TACoS ${pct(az.tacos, 0)} · ads ${usd(az.ads)}`, `${n0(az.units)} units · TACoS ${pct(az.tacos, 0)} · ads ${usd(az.ads)}`), go: 'ads' });
    if (wf.profit > 0) hi.push({ t: L(`Wayfair profitable: ${usd(wf.profit)}`, `Wayfair có lãi: ${usd(wf.profit)}`), m: `margin ${pct(wf.margin, 1)} · ${pct(W.net ? wf.net / W.net : null)} NMV` }); }
  if (planMkt != null && a.mktPct > planMkt + 0.02) lo.push({ t: L(`% Mkt fee ${pct(a.mktPct, 1)} (plan ${pct(planMkt, 1)})`, `% Mkt fee ${pct(a.mktPct, 1)} (plan ${pct(planMkt, 1)})`), m: L(`promotion ${usd(a.promo)} + ads ${usd(a.ads)}`, `khuyến mãi ${usd(a.promo)} + ads ${usd(a.ads)}`), go: 'promos' });
  const rc = recoverable();
  if (retPct != null && planRet != null && retPct > planRet * 1.3) lo.push({ t: L(`Returns & incidents ${usd(a.returns + a.incidents)} (${pct(retPct, 1)})`, `Hoàn hàng & sự cố ${usd(a.returns + a.incidents)} (${pct(retPct, 1)})`), m: rc.amt ? L(`${usd(rc.amt)} disputable in ${rc.n} cases → profit ${usd(a.profit + Math.min(rc.amt, a.returns + a.incidents))}`, `${usd(rc.amt)} khiếu nại được (${rc.n} case) → Profit ${usd(a.profit + Math.min(rc.amt, a.returns + a.incidents))}`) : L(`plan ${pct(planRet, 1)}`, `plan ${pct(planRet, 1)}`), go: 'quality' });
  for (const r of (byCls.get('drain') || []).filter(r => r.after < -25).slice(0, 2)) lo.push({ t: L(`${r.part} loses ${usd(-r.after)} after ads`, `${r.part} lỗ ${usd(-r.after)} sau ads`), m: `${n0(r.units)} units · TACoS ${pct(r.tacos, 0)} · 30d`, go: 'profit' });
  const keyLow = sm.rows.filter(r => ['hero', 'rising'].includes(r.cls) && r.cover != null && r.cover < 30);
  for (const r of keyLow) lo.push({ t: r.avail ? L(`${r.part} (${clsName(r.cls)}) low stock`, `${r.part} (${clsName(r.cls)}) sắp hết hàng`) : L(`${r.part} (${clsName(r.cls)}) sold out`, `${r.part} (${clsName(r.cls)}) đã bán hết`), m: stockLine(r.part) || L(`${n0(r.avail)} available ≈ ${n0(r.cover)} days of cover`, `còn ${n0(r.avail)} ≈ ${n0(r.cover)} ngày bán`), go: 'inventory' });
  // ---- events: last 30 days → next 60 days
  const cal = ((D.promos && D.promos.calendar) || []).filter(e => e.end >= addDays(M.today, -30) && e.start <= addDays(M.today, 62) && (S.platform === 'all' || e.ch === 'all' || e.ch === S.platform));
  const hist = (D.wf && D.wf.invHist) || {}, keyParts = sm.rows.filter(r => ['hero', 'rising'].includes(r.cls)).map(r => r.part);
  const promosOn = (e) => ((D.promos && D.promos.items) || []).filter(p => p.status !== 'Ended' && p.start <= e.end && p.end >= e.start && (e.ch === 'all' || p.ch === e.ch));
  const evRows = eventList().map(e => ({ e, ...eventReview(e, sm, both) })).sort((a, b) => { const o = { live: 0, next: 1, past: 2 }; return o[a.st] - o[b.st] || (a.st === 'next' ? a.e.start.localeCompare(b.e.start) : b.e.start.localeCompare(a.e.start)); });
  { let nn = 0, np = 0; for (const r of evRows) r.open = r.st === 'live' || (r.st === 'next' && nn++ < 2) || (r.st === 'past' && np++ < 2); }
  for (const r of evRows) { const o = r.st !== 'next' && r.bad.find(x => /out of stock|hết hàng/.test(x)); if (o) lo.push({ t: L(`${r.e.name}: key SKUs out of stock`, `${r.e.name}: SKU chủ lực hết hàng`), m: o.replace(/<[^>]+>/g, '').replace(/^[^:]*: /, ''), go: 'inventory' }); }
  // ---- issue radar (one tile per other tab)
  const st = D.incidentStats || {}, wfL = D.wfListing || {}, amzIss = ((D.amz && D.amz.listings && D.amz.listings.rows) || []).reduce((s, r) => s + (r.issues || []).length, 0);
  const fi = M.pos.map(po => [po, freeInfo(po)]).filter(([, x]) => x && x.left > 0).sort((x, y) => x[1].left - y[1].left)[0];
  const sleepers = byCls.get('sleeper') || [], stockVal = sum((D.wf.inv || []), r => (r[2] || 0) * lastCogsG(r[0]));
  const radar = [
    { k: '% Mkt Fee', v: pct(a.mktPct, 1), s: planMkt == null ? 'info' : a.mktPct > planMkt + 0.02 ? 'crit' : a.mktPct > planMkt ? 'warn' : 'good', n: L(`plan ${pct(planMkt, 1)} · promo ${pct(a.rev ? a.promo / a.rev : null, 1)}`, `plan ${pct(planMkt, 1)} · KM ${pct(a.rev ? a.promo / a.rev : null, 1)}`), go: 'promos' },
    { k: 'TACoS', v: pct(a.tacos, 1), s: pl('ads') && a.tacos > pl('ads') / pl('rev') * 1.1 ? 'warn' : 'good', n: L(`ads ${usd(a.ads)} · plan ${pct(pl('ads') && pl('ads') / pl('rev'), 1)}`, `ads ${usd(a.ads)} · plan ${pct(pl('ads') && pl('ads') / pl('rev'), 1)}`), go: 'ads' },
    { k: 'Incident Rate', v: pct(st.incidentRate, 1), s: st.incidentRate > 0.1 ? 'crit' : st.incidentRate > 0.05 ? 'warn' : 'good', n: L(`deducted ${usd(a.incidents + a.returns)} · disputable ${usd(rc.amt)}`, `bị trừ ${usd(a.incidents + a.returns)} · khiếu nại được ${usd(rc.amt)}`), go: 'quality' },
    { k: L('Stock', 'Tồn kho'), v: `${n0(sum(D.wf.inv || [], r => r[2] || 0))} units`, s: keyLow.length ? 'crit' : sleepers.length > 5 ? 'warn' : 'good', n: L(`${usdK(stockVal)} at cost · ${keyLow.length} key SKU low · ${sleepers.length} sleepers`, `${usdK(stockVal)} giá vốn · ${keyLow.length} SKU chủ lực sắp hết · ${sleepers.length} chậm bán`), go: 'inventory' },
    { k: L('Free storage', 'Miễn phí lưu kho'), v: fi ? L(`${fi[1].left} days`, `${fi[1].left} ngày`) : '—', s: !fi ? 'info' : fi[1].left <= 14 ? 'crit' : fi[1].left <= 45 ? 'warn' : 'good', n: fi ? L(`${fi[0].id}: ${n0(fi[1].remain)} units left, fees from ${dV(fi[1].end)}`, `${fi[0].id}: còn ${n0(fi[1].remain)} units, tính phí từ ${dV(fi[1].end)}`) : '', go: 'inventory' },
    { k: 'Listings', v: L(`${n0(((wfL.warnings || []).length) + amzIss)} issues`, `${n0(((wfL.warnings || []).length) + amzIss)} lỗi`), s: amzIss + (wfL.warnings || []).length > 10 ? 'warn' : 'good', n: L(`Amazon ${amzIss} · Wayfair ${(wfL.warnings || []).length}`, `Amazon ${amzIss} · Wayfair ${(wfL.warnings || []).length}`), go: 'listings' },
  ];
  // ---- next steps (prioritised)
  const steps = [];
  if (rc.amt > 0) steps.push(['P1', L(`File ${rc.n} dispute tickets (${usd(rc.amt)})`, `Gửi ${rc.n} ticket khiếu nại (${usd(rc.amt)})`), L('texts ready in Incidents', 'nội dung có sẵn ở tab Sự cố'), 'quality', L('Incidents tab → open each case → Copy ticket text → Partner Home › Support › New case (Deductions) → paste, attach the evidence listed → follow up after 5 business days.', 'Tab Sự cố → mở từng case → Copy nội dung ticket → Partner Home › Support › New case (Deductions) → dán, đính kèm bằng chứng đã liệt kê → theo dõi lại sau 5 ngày làm việc.')]);
  for (const r of keyLow) steps.push(['P1', L(`Replenish ${r.part}`, `Bổ sung hàng ${r.part}`), r.avail ? L(`${n0(r.cover)} days of cover left`, `chỉ còn ${n0(r.cover)} ngày bán`) : stockLine(r.part), 'inventory', L('Check the Reorder plan below for order-by date and quantity → confirm with the factory → book the shipment to CastleGate; meanwhile cap ads on this SKU so it does not go OOS before stock lands.', 'Xem Kế hoạch nhập hàng bên dưới để biết ngày đặt và số lượng → xác nhận với nhà máy → book lô hàng về CastleGate; trong lúc chờ, giảm ads SKU này để không OOS trước khi hàng về.')]);
  for (const r of evRows.filter(x => x.st === 'next' && x.e.joined !== true).slice(0, 2)) if (!promosOn(r.e).length) steps.push(['P2', L(`Apply promotion for ${r.e.name}`, `Đăng ký khuyến mãi cho ${r.e.name}`), L(`by ${dV(addDays(r.e.start, -14))} (event ${dV(r.e.start)})`, `trước ${dV(addDays(r.e.start, -14))} (event ${dV(r.e.start)})`), 'promos', L('Wayfair: Partner Home › Promotions › eligible events → submit SKUs at the safe discount (Promotions tab › Discount ladder). Amazon: Seller Central › Advertising › Coupons / Prime Exclusive Discounts. Check stock cover first.', 'Wayfair: Partner Home › Promotions › event đủ điều kiện → đăng ký SKU ở mức giảm an toàn (tab Khuyến mãi › Discount ladder). Amazon: Seller Central › Advertising › Coupons / Prime Exclusive Discounts. Kiểm tra tồn kho trước.')]);
  for (const r of (byCls.get('drain') || []).slice(0, 2)) steps.push(['P2', L(`Fix ${r.part} economics`, `Xử lý lãi lỗ ${r.part}`), L(`${usd(-r.after)} loss/30d — review price, discount, bids`, `lỗ ${usd(-r.after)}/30 ngày — xem lại giá, giảm giá, bid`), 'ads', L('1) Ads tab: pause keywords/targets with spend and no order, cap bids at the max profitable CPC. 2) Promotions tab › Discount ladder: keep discount above break-even. 3) Re-check in 14 days; if still negative, stop ads on this SKU.', '1) Tab Quảng cáo: dừng keyword/target có chi tiêu mà không ra đơn, hạ bid về max profitable CPC. 2) Tab Khuyến mãi › Discount ladder: giữ mức giảm trên break-even. 3) Kiểm tra lại sau 14 ngày; nếu vẫn âm thì dừng ads SKU này.')]);
  for (const r of (byCls.get('rising') || []).slice(0, 2)) steps.push(['P2', L(`Scale ${r.part}`, `Đẩy mạnh ${r.part}`), L('raise ads budget 20–30% and secure stock', 'tăng ngân sách ads 20–30% và đảm bảo tồn kho'), 'ads', L('Raise the daily budget of its converting campaigns by 20–30% (not bids), add its best search terms as Exact keywords, confirm days of cover > 45 in the Reorder plan, review after 7 days.', 'Tăng ngân sách ngày (không tăng bid) 20–30% cho campaign đang ra đơn, thêm search term tốt nhất làm keyword Exact, đảm bảo days of cover > 45 trong Kế hoạch nhập hàng, đánh giá lại sau 7 ngày.')]);
  if (fi && fi[1].left <= 45 && sleepers.length) steps.push(['P3', L(`Clear ${sleepers.length} sleepers before day 90`, `Xả ${sleepers.length} SKU chậm bán trước ngày 90`), L(`${sleepers.slice(0, 5).map(r => r.part).join(', ')}${sleepers.length > 5 ? '…' : ''}`, `${sleepers.slice(0, 5).map(r => r.part).join(', ')}${sleepers.length > 5 ? '…' : ''}`), 'promos', L('Check content first (images, price vs competitors, reviews) on Listings; then a short Wayfair event or clearance at the safe discount; no reorder for these SKUs. Use the FIFO free-storage card to see what is left on day 90.', 'Kiểm tra content trước (ảnh, giá so với đối thủ, review) ở tab Listing; sau đó đăng ký event ngắn trên Wayfair hoặc clearance ở mức giảm an toàn; không nhập thêm các SKU này. Xem thẻ Lưu kho miễn phí (FIFO) để biết còn bao nhiêu vào ngày 90.')]);
  // ---- cost structure
  const wSteps = [{ label: 'Revenue', v: a.rev, kind: 'total' }, { label: 'Promotion', v: a.promo }, { label: 'Platform fees', v: a.platform }, { label: 'COGS', v: a.cogs }, { label: 'Tried & True', v: a.ttCost }, { label: 'Returns & incidents', v: a.returns + a.incidents }, { label: 'Ad spend', v: a.ads }, { label: 'Profit', v: a.profit, kind: 'total' }].filter(s => s.kind || s.v).map(s => ({ ...s, share: a.rev ? s.v / a.rev : null }));
  const r_ = (k, l) => ({ l, v: a.rev ? (k === 'ret' ? a.returns + a.incidents : k === 'platform' ? a.platform : a[k]) / a.rev : null, p: pl(k) != null && pl('rev') ? (k === 'platform' ? (pl('platform') + pl('wh') + pl('dda')) : pl(k)) / pl('rev') : null });
  const bul = bullets([r_('promo', 'Promotion'), r_('ads', 'Ad spend'), r_('cogs', 'COGS'), r_('platform', 'Platform fees'), r_('ret', 'Returns & incidents')]);
  // ---- KPI parts
  const kp = km ? kpiParts(ym, CW('wide')) : null;
  const clsChips = Object.keys(SKU_CLS).map(k => { const xs = byCls.get(k) || []; return `<div class="cchip" data-tip="${esc(tipRows(clsName(k), [[L('Rule', 'Tiêu chí'), L(SKU_CLS[k][3], SKU_CLS[k][4])], [L('Action', 'Hành động'), L(SKU_CLS[k][5], SKU_CLS[k][6])], ['SKUs', xs.map(r => r.part).join(', ') || '—']]))}"><i style="background:${clsColor(k)}"></i><b data-notr>${esc(clsName(k))}</b><span>${xs.length} · ${usdK(sum(xs, r => r.net))}</span></div>`; }).join('');
  const skuTbl = table('brief-sku', [{ k: 'part', l: 'SKU', f: v => skuCell(v) }, { k: 'cls', l: 'Class', f: v => `<span class="cls-tag" data-notr style="--c:${clsColor(v)}">${esc(clsName(v))}</span>`, sv: r => Object.keys(SKU_CLS).indexOf(r.cls) }, { k: 'units', l: 'Units 30d', num: true }, { k: 'net', l: 'NMV', num: true, f: v => usd(v) }, { k: 'share', l: 'Share', num: true, f: v => pct(v, 1) }, { k: 'mA', l: 'Margin after ads', num: true, f: v => `<span class="${v < 0 ? 'neg' : ''}">${pct(v, 1)}</span>` }, { k: 'tacos', l: 'TACoS', num: true, f: v => pct(v, 1) }, { k: 'mom', l: 'Momentum', num: true, f: (v, r) => r.uP ? `${v >= 0 ? '+' : ''}${pct(v)}` : r.u14 ? 'new' : '—' }, { k: 'cover', l: 'Days of cover', num: true, f: v => v == null ? '—' : n0(v) }], sm.rows, { def: { k: 'net', d: 'desc' }, max: 12 });
  const modeBtns = `<div class="seg">${[['day', L('Daily', 'Ngày')], ['week', L('Weekly', 'Tuần')], ['month', L('Monthly', 'Tháng')], ['quarter', L('Quarterly', 'Quý')]].map(([k, l]) => `<button data-bp="${k}" aria-pressed="${(S.bp || 'month') === k}" data-notr>${l}</button>`).join('')}</div>`;
  const wkSel = R0.mode === 'week' ? (() => { const ws = weekOptions(), w1 = S.bwk || ws[1], w2 = S.bwk2 && S.bwk2 >= w1 ? S.bwk2 : w1; return `<select class="kpi-sel" data-bwk aria-label="From week">${ws.map(w => `<option value="${w}"${w === w1 ? ' selected' : ''}>${wkLabel(w)}${w === ws[0] ? L(' · this week', ' · tuần này') : ''}</option>`).join('')}</select><span class="sel-sep">→</span><select class="kpi-sel" data-bwk2 aria-label="To week">${ws.filter(w => w >= w1).map(w => `<option value="${w}"${w === w2 ? ' selected' : ''}>${wkLabel(w)}</option>`).join('')}</select>`; })() : '';
  const qSel = R0.mode === 'quarter' ? (() => { const qs = [], cur = M.today; for (let i = 0; i < 8; i++) { const d = new Date(Date.UTC(+cur.slice(0, 4), +cur.slice(5, 7) - 1 - 3 * i, 1)), q = `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`; qs.push(q); } const sel = R0.label.slice(1, 2), yr = R0.f.slice(0, 4), v = `${yr}-Q${sel}`; return `<select class="kpi-sel" data-bq aria-label="Quarter">${qs.map(q => `<option value="${q}"${q === v ? ' selected' : ''}>Q${q.slice(6)}/${q.slice(0, 4)}</option>`).join('')}</select>`; })() : '';
  const monSel = R0.mode === 'month' && K ? `<select class="kpi-sel" data-kpisel aria-label="Month">${K.months.filter(x => x <= M.today.slice(0, 7)).map(x => `<option value="${x}"${x === ym ? ' selected' : ''}>${mV(x)}</option>`).join('')}</select>` : '';
  const evHtml = evRows.length ? `<div class="evs">${evRows.map(r => `<details class="ev ${r.st}"${r.open ? ' open' : ''}><summary><div class="d"><b>${dV(r.e.start)}</b><span>${dV(r.e.end)}</span></div><div class="b"><div><span class="badge ${r.e.ch}">${r.e.ch === 'all' ? 'All' : chName(r.e.ch)}</span><b data-notr>${esc(r.e.name)}</b>${r.e.confirmed ? '' : `<span class="est">${L('estimate', 'dự kiến')}</span>`}<span class="stt">${r.st === 'past' ? L('done', 'đã qua') : r.st === 'live' ? L('live', 'đang chạy') : L('upcoming', 'sắp tới')}</span></div>${NT('p', r.res)}</div></summary>
    <div class="ev-body" data-notr><div class="ev-col good"><h5>${r.st === 'next' ? L('Ready', 'Đã sẵn sàng') : L('What went well', 'Điểm sáng')}</h5>${r.good.length ? `<ul>${r.good.map(x => `<li>${x}</li>`).join('')}</ul>` : `<p class="sub">—</p>`}</div><div class="ev-col bad"><h5>${r.st === 'next' ? L('Risks', 'Rủi ro') : L('What went wrong', 'Điểm tối')}</h5>${r.bad.length ? `<ul>${r.bad.map(x => `<li>${x}</li>`).join('')}</ul>` : `<p class="sub">—</p>`}</div>${r.acts.length ? `<div class="ev-col act"><h5>${r.st === 'next' ? L('To do', 'Việc cần làm') : L('Lessons / next time', 'Bài học / lần sau')}</h5><ul>${r.acts.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}</div></details>`).join('')}</div>` : `<div class="empty">${L('No platform events in this window', 'Không có event trong khoảng này')}</div>`;
  return `${pageHead(L('Executive Brief', 'Báo cáo điều hành'), `${R0.mode === 'day' ? dLong(f) : `${R0.label} · ${dLong(f)} – ${dLong(t)}`} · ${L('vs', 'so với')} ${R0.cmp} · ${L('US Pacific (LA) days', 'theo ngày giờ LA (PT)')}`)}
  <section class="card glass brief-top">
    <div class="bt-row">${modeBtns}${monSel}${wkSel}${qSel}<div class="sp"></div><select class="kpi-sel" data-bcmp aria-label="Compare"><option value="prev"${S.bcmp !== 'yoy' ? ' selected' : ''}>${L('vs previous period', 'so với kỳ trước')}</option><option value="yoy"${S.bcmp === 'yoy' ? ' selected' : ''}>${L('vs last year', 'so với năm trước')}</option></select><button class="view-toggle" data-act="pdf">PDF</button><button class="view-toggle" data-act="copyBrief">${L('Copy summary', 'Copy tóm tắt')}</button><button class="view-toggle" data-act="present" aria-pressed="${!!S.present}">${S.present ? L('Exit present', 'Thoát trình chiếu') : L('Present', 'Trình chiếu')}</button></div>
  ${R0.mode === 'month' ? snapLine(ym, a) : ''}</section>
  ${briefHero(a, b, R0, km, P, ser)}
  ${tiles}
  <div class="grid g-2 sigs">
    ${card(L('Highlights', 'Điểm sáng'), '', `<div class="siglist">${sigList(hi.slice(0, 4), 'good')}</div>`)}
    ${card(L('Watch-outs', 'Điểm cần xử lý'), '', `<div class="siglist">${sigList(lo.slice(0, 5), 'bad')}</div>`)}
  </div>
  ${mcfQueue() ? card(L('Amazon orders to ship via CastleGate Multichannel', 'Đơn Amazon cần tạo shipment CastleGate Multichannel'), L('Unshipped FBM orders, most urgent first · refreshed every sync', 'Đơn FBM chưa ship, gấp nhất xếp trước · cập nhật mỗi lần đồng bộ'), mcfQueue()) : ''}
  <div class="grid g-2">
    ${card(L('Anomaly watch', 'Cảnh báo bất thường'), L('Automatic checks on the last 14 days', 'Tự động kiểm tra 14 ngày gần nhất'), anomalies(sm))}
    ${card(L('Data confidence', 'Độ tin cậy dữ liệu'), L('What is exact, what is estimated, how fresh', 'Số nào chính xác, số nào ước tính, mới đến đâu'), dataTrust(f, t))}
  </div>
  ${kp ? `<div class="grid g-21">
    ${card(L('NMV plan vs actual · by month', 'NMV plan vs thực tế · theo tháng'), L('Light = plan · solid = actual · outline = month-end forecast · line = profit (right axis) · click a month', 'Nhạt = plan · đậm = thực tế · viền = dự phóng cuối tháng · đường = Profit (trục phải) · bấm vào tháng để xem'), kp.monthChart, { cls: 'big-chart', actions: `<button class="view-toggle" data-act="kpiAll" aria-pressed="${!!S.kpiAll}">${S.kpiAll ? L('To date', 'Đến nay') : L('Full plan', 'Cả kế hoạch')}</button>` })}
    ${card(L(`${mV(ym)} burn-up`, `Tiến độ ${mV(ym)}`), L('Cumulative NMV vs plan', 'NMV lũy kế so với plan'), burnUp(km, { w: CW('third') }))}
  </div>` : ''}
  <div class="grid g-2">
    ${card(L('Where the NMV comes from', 'NMV đến từ đâu'), L('Last 30 days · tile size = NMV · color = SKU class', '30 ngày gần nhất · diện tích = NMV · màu = nhóm SKU'), treemap(sm.rows.filter(r => r.net > 0).map(r => ({ label: r.part, v: r.net, color: clsColor(r.cls), tip: tipRows(r.part + ' · ' + clsName(r.cls), [['NMV (30d)', usd(r.net)], ['Units', n0(r.units)], ['Margin after ads', pct(r.mA, 1)], ['TACoS', pct(r.tacos, 1)]]) })), { w: CW('half'), h: 320 }))}
    ${card(L('Cost ratios vs plan', 'Tỷ lệ chi phí so với plan'), L(`% of revenue · tick = ${mV(ym)} plan`, `% Revenue · vạch = plan ${mV(ym)}`), bul)}
  </div>
  <div class="grid g-21">
    ${card(L('Why profit differs from plan', 'Vì sao Profit lệch plan'), L('Plan profit → actual: volume effect, then each cost line vs its plan ratio at actual revenue', 'Từ Profit plan đến thực tế: ảnh hưởng sản lượng, rồi từng dòng chi phí so với tỷ lệ plan trên Revenue thực tế'), profitBridge(a, P, { w: CW('wide') }), { cls: 'big-chart' })}
    ${km && km.state !== 'future' ? card(L(`${mV(ym)} day by day`, `${mV(ym)} theo từng ngày`), L('NMV heat calendar', 'Lịch nhiệt NMV'), heatCal(km)) : ''}
  </div>
  ${both ? platformContrib() : ''}
  ${card(L('What-if simulator', 'Mô phỏng “nếu… thì…”'), L('Move the levers to see Revenue, NMV and Profit change · assumptions under the sliders', 'Kéo các đòn bẩy để xem Revenue, NMV và Profit thay đổi · giả định ghi dưới thanh trượt'), simCard(a, km, R0))}
  ${card(L('SKU portfolio', 'Phân loại SKU'), L('Last 30 days · bubble = NMV · x = units · y = margin after ads · hover a class for its rule and action', '30 ngày gần nhất · bong bóng = NMV · trục x = units · trục y = margin sau ads · rê chuột vào nhóm để xem tiêu chí & hành động'), `<div class="cchips">${clsChips}</div>${skuBubble(sm)}${skuTbl}`)}
  ${card(L('SKU × channel P&L', 'Lãi lỗ SKU × kênh'), L(`${dLong(f)} – ${dLong(t)} · contribution after fees, COGS, returns and ads`, `${dLong(f)} – ${dLong(t)} · contribution sau phí, COGS, hoàn hàng và ads`), skuChannel(f, t))}
  ${card(L('Free storage clock (FIFO)', 'Thời gian lưu kho miễn phí (FIFO)'), L('90 free days per shipment · every SKU still in stock, its sales pace and days to clear', 'Mỗi lô miễn phí 90 ngày · từng SKU còn tồn, tốc độ bán và số ngày cần để bán hết'), fifoClock())}
  ${M.pos.some(p => !p.recv && (p.items || []).length) ? card(L('Shipment on the water', 'Lô hàng đang về'), L('Progress, ETA and what each SKU looks like when it lands', 'Tiến độ, ETA và tình trạng từng SKU khi hàng về'), inboundCard()) : ''}
  ${card(L('Reorder plan', 'Kế hoạch nhập hàng'), L('When to order and how much, per SKU', 'Khi nào đặt và đặt bao nhiêu cho từng SKU'), reorderPlan(sm))}
  <div class="grid g-2">
    ${card(L('Cash view', 'Dòng tiền'), L('Booked vs paid by the platforms', 'Ghi nhận so với tiền sàn đã trả'), cashView(f, t))}
    ${card(L('Meeting notes', 'Ghi chú cuộc họp'), L('BOD decisions for this period', 'Quyết định của BOD cho kỳ này'), notesCard(R0))}
  </div>
  <div class="grid g-2">
    ${card(L('Issue radar', 'Radar vấn đề'), L('One line per area · click to open the tab', 'Mỗi mảng một dòng · bấm để mở tab'), `<div class="radar">${radar.map(r => `<div class="rd ${r.s}" data-goto="${r.go}"><span class="k" data-notr>${esc(r.k)}</span><b data-notr>${r.v}</b>${NT('span', r.n, 'n')}</div>`).join('')}</div>`)}
    ${card(L('Next steps', 'Việc cần làm'), L('Prioritised from the data above', 'Ưu tiên theo dữ liệu bên trên'), steps.length ? `<ol class="steps">${steps.slice(0, 7).map(([p, x, d, go, how]) => `<li><span class="pri ${p}">${p}</span>${NT('div', `<b>${x}</b><span>${d}</span>${how ? `<details><summary>${L('How to do it', 'Cách triển khai')}</summary><p>${how}</p></details>` : ''}<a class="go" data-goto="${go}">${L('Open tab →', 'Mở tab →')}</a>`)}</li>`).join('')}</ol>` : '<div class="empty">—</div>')}
  </div>
  ${card(L('Platform calendar', 'Lịch sự kiện của sàn'), L('Last 30 days and next 60 days · result, stock readiness and what to do', '30 ngày qua và 60 ngày tới · kết quả, mức sẵn sàng tồn kho và việc cần làm'), evHtml)}
  ${kp ? `<details class="card glass fold"><summary><h3>${L(`${mV(ym)} · plan vs actual, every line`, `${mV(ym)} · plan vs thực tế từng dòng`)}</h3></summary>${kp.tbl}</details>` : ''}
  ${both ? `<details class="card glass fold"><summary><h3>Channel P&amp;L</h3></summary>${channelPnl(f, t).replace(/^<section[^>]*>/, '<div>').replace(/<\/section>$/, '</div>')}</details>` : ''}`;
}

// ===== Brief "wow" layer: hero, sparks, profit bridge, treemap, heat calendar, slide-mode presenting =====
// daily series for sparklines (at least 14 days, ending at t)
function briefSeries(f, t) {
  const f0 = diffDays(f, t) < 13 ? addDays(t, -13) : f, days = daysOf(f0, t);
  const per = days.map(d => period(d, d).a);
  return { days, rev: per.map(x => x.rev), net: per.map(x => x.net), units: per.map(x => x.units), profit: per.map(x => x.profit), margin: per.map(x => x.rev ? x.profit / x.rev : null), mkt: per.map(x => x.rev ? x.mkt / x.rev : null), ret: per.map(x => x.rev ? (x.returns + x.incidents) / x.rev : null) };
}
// plan profit → actual profit, explained (volume effect, then every cost line at actual revenue)
function profitBridge(a, P, { w = CW('wide'), h = 330 } = {}) {
  const pr = P('rev'); if (!pr) return '<div class="empty">No plan for this period</div>';
  const at = k => (P(k) || 0) / pr * a.rev, pm = (P('profit') || 0) / pr;
  const st = [{ l: L('Plan profit', 'Profit plan'), v: P('profit'), t: 1 }, { l: L('Volume', 'Sản lượng'), v: (a.rev - pr) * pm, why: L('Revenue vs plan × plan margin', 'Revenue chênh plan × margin plan') },
    { l: L('Promotion', 'Khuyến mãi'), v: -(a.promo - at('promo')) }, { l: 'COGS', v: -(a.cogs - at('cogs')) },
    { l: L('Fees & fulfillment', 'Phí sàn & fulfillment'), v: -(a.platform - (at('platform') + at('wh') + at('dda'))) },
    { l: L('Returns & incidents', 'Hoàn hàng & sự cố'), v: -((a.returns + a.incidents) - at('ret')) }, { l: 'Ads', v: -(a.ads - at('ads')) }];
  const other = a.profit - sum(st, s => s.v); if (Math.abs(other) >= 1) st.push({ l: L('T&T & other', 'T&T & khác'), v: other, why: L(`Tried & True cost ${usd(a.ttCost)} (not in plan) + plan items without an actual line`, `Chi phí Tried & True ${usd(a.ttCost)} (không có trong plan) + các dòng plan không có số thực tế tương ứng`) });
  st.push({ l: L('Actual profit', 'Profit thực tế'), v: a.profit, t: 1 });
  if (w < 600) { const mx = Math.max(...st.map(x => Math.abs(x.v)), 1);
    return `<div class="bridge-list">${st.map(x => `<div class="${x.t ? 'tot' : ''}" data-tip="${esc(tipRows(x.l, [['Impact', usd(x.v)], ...(x.why ? [['How', x.why]] : [])]))}"><span>${esc(x.l)}</span><b class="${x.v < 0 ? 'neg' : x.t ? '' : 'pos'}">${(x.v > 0 && !x.t ? '+' : '') + usd(x.v)}</b><i style="width:${Math.abs(x.v) / mx * 100}%;background:${x.t ? (x.v < 0 ? 'var(--crit)' : 'var(--s1)') : x.v >= 0 ? 'var(--good)' : 'var(--crit)'}"></i></div>`).join('')}</div>`; }
  let run = 0; const bars = st.map(s => { const b = s.t ? { ...s, y0: 0, y1: s.v } : { ...s, y0: run, y1: run + s.v }; run = s.t ? s.v : run + s.v; return b; });
  const Lm = 60, R = 10, T = 26, B = 46, n = bars.length, band = (w - Lm - R) / n, bw = Math.min(54, band * .62);
  const lo = Math.min(0, ...bars.flatMap(b => [b.y0, b.y1])), hi = Math.max(0, ...bars.flatMap(b => [b.y0, b.y1])), sc = nice(hi - lo), top = Math.ceil(hi / sc.step) * sc.step, bot = lo < 0 ? -Math.ceil(-lo / sc.step) * sc.step : 0;
  const Y = v => T + (top - v) / ((top - bot) || 1) * (h - T - B), C = SER();
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" class="anim-bars"><g class="grid">`;
  for (let v = bot; v <= top + 1e-9; v += sc.step) s += `<line x1="${Lm}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${Lm - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(usdK(v))}</text>`;
  s += `</g><line class="axis" x1="${Lm}" x2="${w - R}" y1="${Y(0)}" y2="${Y(0)}"/>`;
  bars.forEach((b, i) => { const x = Lm + band * i + (band - bw) / 2, y1 = Y(Math.max(b.y0, b.y1)), y2 = Y(Math.min(b.y0, b.y1)), col = b.t ? (b.v < 0 ? cssv('--crit') : C[0]) : b.v >= 0 ? cssv('--good') : cssv('--crit');
    s += `<g data-tip="${esc(tipRows(b.l, [[b.t ? 'Amount' : 'Impact', (b.v > 0 && !b.t ? '+' : '') + usd(b.v)], ...(b.why ? [['How', b.why]] : []), ...(a.rev && !b.t ? [['% of revenue', pct(b.v / a.rev, 1)]] : [])]))}"><rect class="hit" x="${Lm + band * i}" y="${T}" width="${band}" height="${h - T - B}"/><rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(2, y2 - y1)}" rx="4" fill="${col}"${b.t ? '' : ' fill-opacity=".85"'}/>
      <text class="val-lbl" x="${x + bw / 2}" y="${y1 - 7}" text-anchor="middle">${esc((b.v > 0 && !b.t ? '+' : '') + usdK(b.v))}</text></g>`;
    const wds = b.l.split(' '); s += `<text x="${x + bw / 2}" y="${h - 28}" text-anchor="middle">${esc(wds.slice(0, 2).join(' '))}</text>${wds.length > 2 ? `<text x="${x + bw / 2}" y="${h - 14}" text-anchor="middle">${esc(wds.slice(2).join(' '))}</text>` : ''}`;
    if (i < n - 1) s += `<line x1="${x + bw}" x2="${x + band}" y1="${Y(b.t ? b.v : b.y1)}" y2="${Y(b.t ? b.v : b.y1)}" stroke="var(--axis)" stroke-dasharray="3 3"/>`; });
  s += '</svg>';
  const worst = st.filter(x => !x.t).sort((x, y) => x.v - y.v)[0];
  return `<div class="chart">${s}</div>${NT('p', worst && worst.v < 0 ? L(`Biggest drag: <b>${worst.l}</b> ${usd(worst.v)} vs plan.`, `Kéo lùi lớn nhất: <b>${worst.l}</b> ${usd(worst.v)} so với plan.`) : '', 'sub bridge-note')}`;
}
// squarified treemap of NMV by SKU, colored by portfolio class
function treemap(items, { w = CW('half'), h = 300 } = {}) {
  items = items.filter(x => x.v > 0).sort((a, b) => b.v - a.v); const tot = sum(items, x => x.v); if (!tot) return '<div class="empty">No sales</div>';
  const out = [], worst = (row, side) => { const s = sum(row, r => r.a), mx = Math.max(...row.map(r => r.a)), mn = Math.min(...row.map(r => r.a)); return Math.max(side * side * mx / (s * s), s * s / (side * side * mn)); };
  let rect = { x: 0, y: 0, w, h }, rest = items.map(x => ({ ...x, a: x.v / tot * w * h }));
  while (rest.length) { const side = Math.min(rect.w, rect.h); let row = [rest[0]], i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    const s = sum(row, r => r.a), thick = s / side; let off = 0;
    for (const r of row) { const len = r.a / thick; out.push(rect.w >= rect.h ? { ...r, x: rect.x, y: rect.y + off, w: thick, h: len } : { ...r, x: rect.x + off, y: rect.y, w: len, h: thick }); off += len; }
    rect = rect.w >= rect.h ? { x: rect.x + thick, y: rect.y, w: rect.w - thick, h: rect.h } : { x: rect.x, y: rect.y + thick, w: rect.w, h: rect.h - thick }; rest = rest.slice(i); }
  return `<div class="tmap" style="height:${h}px">${out.map(r => `<div style="left:${r.x / w * 100}%;top:${r.y / h * 100}%;width:${r.w / w * 100}%;height:${r.h / h * 100}%;--c:${r.color}" data-tip="${esc(r.tip)}">${r.w > 54 && r.h > 34 ? `<b>${esc(r.label)}</b><span>${usdK(r.v)} · ${pct(r.v / tot)}</span>` : ''}</div>`).join('')}</div>`;
}
// month heat calendar of daily NMV
function heatCal(m) {
  const C = SER(), days = Array.from({ length: m.dIn }, (_, k) => m.ym + '-' + String(k + 1).padStart(2, '0')), mx = Math.max(1, ...days.map(d => m.daily.get(d) || 0)), plan = (m.plan('netRev') || 0) / m.dIn;
  const first = (new Date(m.first + 'T00:00:00Z').getUTCDay() + 6) % 7, hd = VI() ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] : DOW;
  const cell = (d, k) => { const fut = d > M.today, v = m.daily.get(d) || 0, a = v ? .15 + .85 * v / mx : 0;
    return `<div class="hc${fut ? ' fut' : ''}${v >= plan && v ? ' hit' : ''}" style="background:${v ? `color-mix(in srgb, ${C[0]} ${Math.round(a * 100)}%, transparent)` : ''};color:${a > .55 ? '#fff' : 'var(--ink)'}" data-tip="${esc(tipRows(dLong(d), [['NMV', usd(v)], ['Daily plan', usd(plan)], ['vs plan', plan ? pct(v / plan) : '—']]))}"><i>${k + 1}</i>${v ? `<b>${usdK(v)}</b>` : ''}</div>`; };
  return `<div class="hcal">${hd.map(x => `<span class="hh">${x}</span>`).join('')}${'<div class="hc nil"></div>'.repeat(first)}${days.map(cell).join('')}</div><div class="legend"><span><i style="background:${C[0]}"></i>${L('Darker = more NMV', 'Đậm hơn = NMV cao hơn')}</span><span><i class="ring-i"></i>${L('Beat the daily plan', 'Vượt plan ngày')} (${usdK(plan)})</span></div>`;
}
// big hero for the brief
function briefHero(a, b, R0, km, P, ser) {
  const live = km && km.state === 'live' && R0.mode === 'month', goal = R0.mode === 'month' && km ? km.plan('rev') : P('rev'), frac = goal ? a.rev / goal : 0, C = SER();
  const fc = live && km.rr ? km.rr.fRev : null, chg = b.rev ? a.rev / b.rev - 1 : null, pace = live ? km.dNow / km.dIn : 1;
  const ratio = goal ? (fc != null ? fc : a.rev) / (fc != null ? goal : goal) : null;
  const vs = ratio == null ? null : ratio >= 1 ? ['good', L('On track', 'Đúng tiến độ')] : ratio >= 0.9 ? ['warn', L('At risk', 'Có rủi ro')] : ['crit', L('Off track', 'Chậm tiến độ')];
  const inR = ser.days.map((d, k) => d >= R0.f && d <= R0.t ? k : -1).filter(k => k >= 0), bi = inR.reduce((m, k) => ser.rev[k] > ser.rev[m] ? k : m, inR[0] ?? 0);
  return `<section class="card glass bhero">
    <div class="bh-ring">${ring(frac, L('of plan', 'của plan'), frac >= pace ? cssv('--good') : C[0])}</div>
    <div class="bh-main">
      <div class="bh-k">Revenue · ${esc(R0.label)}</div>
      <div class="bh-v"><span data-count="${Math.round(a.rev)}">${usd(a.rev)}</span><small>/ ${usd(goal)}</small></div>
      ${NT('div', `${vs ? `<span class="pill ${vs[0]}">${vs[1]}</span>` : ''}${chg != null ? `<span class="chip ${chg >= 0 ? 'up' : 'down'}">${chg >= 0 ? '▲' : '▼'} ${pct(Math.abs(chg))} ${L('vs', 'so với')} ${R0.cmp}</span>` : ''}${fc != null ? `<span class="chip" title="${L('Low / high = slowest / fastest of the 7-, 14- and 28-day run-rates', 'Thấp / cao = chậm nhất / nhanh nhất trong run-rate 7, 14 và 28 ngày')}">${L('Forecast', 'Dự phóng')} <b>${usd(fc)}</b> · ${pct(fc / goal)}${km.rr.rem ? ` <small>(${usdK(km.rr.loRev)}–${usdK(km.rr.hiRev)})</small>` : ''}</span>` : ''}${live && km.rr && km.rr.rem ? `<span class="chip">${L('Need', 'Cần')} <b>${usd(Math.max(0, (goal - a.rev) / km.rr.rem))}</b>/${L('day', 'ngày')}</span>` : ''}`, 'bh-chips')}
      <div class="bh-stats">${[['Orders', n0(a.orders)], ['AOV', usd(a.aov)], [L('Revenue / day', 'Revenue / ngày'), usd(a.rev / Math.max(1, inR.length))], [L('Best day', 'Ngày cao nhất'), `${usdK(ser.rev[bi] || 0)} · ${dV(ser.days[bi])}`], ['Profit', usd(a.profit)]].map(([k, v]) => `<div><span data-notr>${k}</span><b class="${k === 'Profit' && a.profit < 0 ? 'neg' : ''}">${v}</b></div>`).join('')}</div>
    </div>
    <div class="bh-spark">${spark(ser.rev, C[0])}<span data-notr>${L('Revenue per day', 'Revenue theo ngày')} · ${dV(ser.days[0])} – ${dV(ser.days[ser.days.length - 1])}</span></div>
  </section>`;
}

// action lists everywhere: priority filter bar + click a row to expand
function enhancePlans() {
  $$('#view .plan').forEach(pl => { if (pl.dataset.enh) return; pl.dataset.enh = 1; const rows = [...pl.querySelectorAll(':scope > .plan-row')];
    rows.forEach(r => { const p = r.querySelector('.plan-body p'); if (p && (p.scrollHeight > p.clientHeight + 2 || r.querySelector('.plan-skus span:nth-child(9)'))) r.insertAdjacentHTML('beforeend', ''), p.insertAdjacentHTML('afterend', `<span class="plan-more" data-notr>${L('Show more ▾', 'Xem thêm ▾')}</span>`); });
    if (rows.length < 4) return; const grp = {}, pk = r => (/\bp(\d)\b/.exec(r.className) || [0, '3'])[1]; rows.forEach(r => { const t = r.querySelector('.plan-when .tag'), k = pk(r); (grp[k] = grp[k] || { n: 0, cls: t ? t.className : '', l: t ? t.textContent.trim() : '—' }).n++; });
    const col = c => /bad/.test(c) ? 'var(--crit)' : /warn/.test(c) ? 'var(--warn)' : 'var(--muted)';
    pl.insertAdjacentHTML('beforebegin', `<div class="plan-bar"><button aria-pressed="true" data-pf="">${L('All', 'Tất cả')}<i>${rows.length}</i></button>${Object.entries(grp).sort().map(([k, g]) => `<button aria-pressed="false" data-pf="${k}"><span class="dot" style="background:${col(g.cls)}"></span>${esc(g.l)}<i>${g.n}</i></button>`).join('')}</div>`);
    const bar = pl.previousElementSibling; bar.addEventListener('click', e => { const b = e.target.closest('[data-pf]'); if (!b) return; bar.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); rows.forEach(r => { r.style.display = !b.dataset.pf || pk(r) === b.dataset.pf ? '' : 'none'; }); });
  });
}
// slide-mode presenting: every top-level block of the page is one slide (← → space, Esc to exit)
function applySlides() {
  const kids = [...$('#view').children].filter(x => !x.classList.contains('page-head') && !x.classList.contains('brief-top'));
  document.body.classList.toggle('present', !!S.present);
  let nav = $('#slideNav');
  if (!S.present || S.tab !== 'overview') { kids.forEach(k => k.classList.remove('slide-cur')); if (nav) nav.remove(); animateIn(); return; }
  S.slide = Math.max(0, Math.min(kids.length - 1, S.slide || 0));
  kids.forEach((k, i) => k.classList.toggle('slide-cur', i === S.slide));
  if (!nav) { nav = document.createElement('div'); nav.id = 'slideNav'; document.body.appendChild(nav); }
  nav.innerHTML = `<button data-slide="-1" aria-label="Previous">‹</button><span>${S.slide + 1} / ${kids.length}</span><button data-slide="1" aria-label="Next">›</button><button data-slide="x" aria-label="Exit">✕</button>`;
  animateIn();
}
function animateIn() {
  $$('#view [data-count]').forEach(el => { if (el.dataset.done) return; el.dataset.done = 1; const to = +el.dataset.count, t0 = performance.now(), dur = 900;
    const step = now => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = usd(to * e); if (p < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); });
}


// ===== Brief v3: trust, cash, snapshots, what-if, FIFO free storage, reorder plan, SKU × channel, anomalies, notes, palette =====
const store2 = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
// 1 · data confidence: what is exact, what is estimated, how fresh each source is
function dataTrust(f, t) {
  const m = D.meta || {}, now = Date.now() / 1000, age = s => s ? (now - s < 3600 ? Math.round((now - s) / 60) + ' min' : Math.round((now - s) / 3600) + ' h') : '—';
  const lag = diffDays(t, M.today) < 14, est = sum(M.pieces.filter(x => x.ok && x.date >= f && x.date <= t && x.ch === 'amz' && !x.fin), x => x.qty);
  const sov = Object.keys((D.wf && D.wf.statusOv) || {}).length, cgEst = (D.cgFees && D.cgFees.est) ? 1 : 0;
  const rows = [
    ['ok', L('Orders & units', 'Đơn & units'), L(`Wayfair + Amazon APIs · ${age(m.wfAt)} / ${age(m.amzOrdersAt)} ago`, `API Wayfair + Amazon · cách đây ${age(m.wfAt)} / ${age(m.amzOrdersAt)}`)],
    ['ok', L('Amazon fees', 'Phí Amazon'), L(`exact from Finances (${age(m.amzFinAt)} ago)${est ? ` · ${est} unit(s) not posted yet → estimated` : ''}`, `số thật từ Finances (cách đây ${age(m.amzFinAt)})${est ? ` · ${est} unit chưa ghi nhận → tạm tính` : ''}`)],
    ['warn', L('Multichannel fulfillment', 'Phí Multichannel'), L(`estimate $${(D.assump && +D.assump.amzMcf) || 20.85}/unit until the CastleGate invoice`, `ước tính $${(D.assump && +D.assump.amzMcf) || 20.85}/unit đến khi có hóa đơn CastleGate`)],
    [lag ? 'warn' : 'ok', L('Ad attribution', 'Ghi nhận ads'), lag ? L('last 14 days still filling in (14-day attribution) — ROAS will rise', '14 ngày gần nhất vẫn đang ghi nhận thêm (attribution 14 ngày) — ROAS sẽ tăng') : L('closed period, final', 'kỳ đã đóng, số cuối')],
    ['warn', L('Wayfair order status', 'Trạng thái đơn Wayfair'), L(`rejected orders are not in any API · ${sov} manual override(s)`, `đơn bị từ chối không có trong API · ${sov} điều chỉnh tay`)],
    [cgEst ? 'warn' : 'ok', L('CastleGate fees', 'Phí CastleGate'), L('per-unit rates from invoice 1695394; new invoices added weekly', 'đơn giá theo hóa đơn 1695394; hóa đơn mới cập nhật hàng tuần')],
    ['info', L('Incidents, reviews, promotions', 'Sự cố, review, khuyến mãi'), L(`weekly from Partner Home (as of ${dV((D.incidents && D.incidents.asOf) || M.today)})`, `cập nhật hàng tuần từ Partner Home (đến ${dV((D.incidents && D.incidents.asOf) || M.today)})`)],
  ];
  return `<div class="trust">${rows.map(([s, k, n]) => `<div class="tr-${s}"><i></i><b>${k}</b>${NT('span', n)}</div>`).join('')}</div>`;
}
// 2 · cash view: what has been paid vs what the dashboard books
function cashView(f, t) {
  const fin = finDedup((D.amz && D.amz.fin) || []), inR = x => { const d = vnDay(x[1]); return d >= f && d <= t; };
  const amzBooked = chanPeriod('amz', f, t).a.net, posted = sum(fin.filter(x => inR(x) && x[2] === 'Shipment'), x => x[7]), rel = sum(fin.filter(x => inR(x) && x[3] === 'RELEASED' && x[2] === 'Shipment'), x => x[7]), def = sum(fin.filter(x => inR(x) && x[3] === 'DEFERRED'), x => x[7]);
  const W = chanPeriod('wf', f, t).a, wfDed = W.returns + W.incidents;
  const row = (k, v, n) => `<div><span>${k}</span><b class="${v < 0 ? 'neg' : ''}">${usd(v)}</b>${n ? NT('small', n) : ''}</div>`;
  return `<div class="cash"><h4>Amazon</h4>${row(L('NMV booked', 'NMV ghi nhận'), amzBooked)}${row(L('Net posted by Amazon', 'Amazon đã ghi nhận (sau phí)'), posted, L('after referral fee, before ads', 'sau phí giới thiệu, trước ads'))}${row(L('Released to bank', 'Đã giải ngân'), rel)}${row(L('On hold (deferred)', 'Đang tạm giữ'), def, L('~2 weeks after delivery', 'khoảng 2 tuần sau giao'))}
    <h4>Wayfair</h4>${row(L('Wholesale booked (NMV)', 'Wholesale ghi nhận (NMV)'), W.net)}${row(L('Deducted (returns + incidents)', 'Bị trừ (hoàn + sự cố)'), -wfDed)}${row(L('Expected remittance', 'Dự kiến Wayfair trả'), W.net - W.dda - wfDed, L('NMV − DDA 4% − deductions; remittance file not in API → check Partner Home › Finance', 'NMV − DDA 4% − khoản trừ; file remittance không có API → đối chiếu Partner Home › Finance'))}</div>`;
}
// 3 · closed-month snapshots (data/snap/YYYY-MM.enc.json is written by the first sync after a month ends)
const SNAP = {};
async function loadSnap(ym) {
  if (SNAP[ym] !== undefined || !LIVE || !LIVE.raw) return; SNAP[ym] = null;
  try { const r = await fetch(`data/snap/${ym}.enc.json`, { cache: 'force-cache' }); if (!r.ok) { if (S.tab === 'overview') rerender(); return; } const d2 = await openWith(await r.json(), LIVE.raw);
    const keepD = D, keepM = M, keepC = M_cash, f = ym + '-01', t = ym + '-' + String(daysIn(ym)).padStart(2, '0');
    try { D = d2; build(); const a = period(f, t).a; SNAP[ym] = { at: d2.meta && d2.meta.at, net: a.net, rev: a.rev, units: a.units, profit: a.profit }; } finally { D = keepD; M = keepM; M_cash = keepC; }
    if (S.tab === 'overview') rerender(); } catch (e) { SNAP[ym] = null; }
}
function snapLine(ym, a) {
  if (ym >= M.today.slice(0, 7)) return ''; if (SNAP[ym] === undefined) { loadSnap(ym); return ''; }
  const s = SNAP[ym]; if (!s) return NT('div', L(`No closing snapshot for ${mV(ym)} (snapshots start with the first month closed after 30/11/2026).`, `Chưa có ảnh chụp chốt sổ ${mV(ym)} (bắt đầu từ tháng đóng sau 30/11/2026).`), 'snapline');
  const dn = a.net - s.net, dp = a.profit - s.profit;
  return NT('div', L(`<b>As closed</b> (${dV(new Date(s.at * 1000).toISOString().slice(0, 10))}): NMV ${usd(s.net)} · Profit ${usd(s.profit)}. ${Math.abs(dn) + Math.abs(dp) < 1 ? 'No restatement since.' : `Restated since: NMV ${dn >= 0 ? '+' : ''}${usd(dn)}, Profit ${dp >= 0 ? '+' : ''}${usd(dp)} (late returns, fees, ad attribution).`}`, `<b>Số chốt sổ</b> (${dV(new Date(s.at * 1000).toISOString().slice(0, 10))}): NMV ${usd(s.net)} · Profit ${usd(s.profit)}. ${Math.abs(dn) + Math.abs(dp) < 1 ? 'Không thay đổi từ khi chốt.' : `Đã điều chỉnh: NMV ${dn >= 0 ? '+' : ''}${usd(dn)}, Profit ${dp >= 0 ? '+' : ''}${usd(dp)} (hoàn hàng muộn, phí, ads ghi nhận thêm).`}`), 'snapline');
}
// 4 · what-if simulator (base = month-end forecast for a live month, otherwise the period)
function simBase(a, km, R0) {
  const live = km && km.state === 'live' && R0.mode === 'month' && km.rr, k = live ? km.rr.fRev / Math.max(a.rev, 1) : 1;
  const ad = period(R0.f, R0.t).ad, conv = a.gmv ? a.rev / a.gmv : 1, roas = ad.spend ? ad.sales * conv / ad.spend : 0;
  return { rev: a.rev * k, net: a.net * k, promo: a.promo * k, ads: a.ads * k, profit: live ? km.rr.fProfit : a.profit, units: a.units * k, dep: a.rev ? a.promo / a.rev : 0, contribU: a.units ? (a.gp - a.returns) / a.units : 0, roas, rc: recoverable().amt, ret: (a.returns + a.incidents) * k, live: !!live };
}
function simCalc(b, x) {
  const adsNew = b.ads * (1 + x.ads / 100), dAds = adsNew - b.ads, dRevAds = dAds * b.roas * (dAds > 0 ? 0.6 : 1);
  const dDep = x.dep / 100, priceChg = -dDep / Math.max(0.05, 1 - b.dep), uDisc = -x.el * priceChg, uMult = (1 + uDisc) * (1 + x.vol / 100);
  const rev = b.rev * uMult + dRevAds, promo = rev * Math.max(0, b.dep + dDep), net = b.net / b.rev * rev - (promo - b.promo / b.rev * rev);
  const profit = b.profit + (b.contribU * b.units * (uMult - 1)) + (rev - b.rev * uMult) * (b.contribU * b.units / Math.max(b.rev, 1)) - b.rev * uMult * dDep - dAds + (x.rc ? b.rc : 0);
  return { rev, net, profit, ads: adsNew, margin: rev ? profit / rev : null };
}
function simCard(a, km, R0) {
  const b = simBase(a, km, R0), x = store2.get('lg-sim', { ads: 0, dep: 0, el: 1.5, vol: 0, rc: false });
  window.__simB = b; const r = simCalc(b, x), plan = km ? km.plan('profit') : target('profit', R0.f, R0.t);
  const sl = (k, l, min, max, step, unit) => `<label class="sim-in"><span>${l}</span><input type="range" data-sim="${k}" min="${min}" max="${max}" step="${step}" value="${x[k]}"><b data-simv="${k}">${x[k] > 0 && unit !== '×' ? '+' : ''}${x[k]}${unit}</b></label>`;
  const out = (k, l, v, base, fm) => `<div class="sim-out"><span>${l}</span><b data-simo="${k}">${fm(v)}</b><small data-simd="${k}">${v - base >= 0 ? '+' : ''}${fm(v - base)}</small></div>`;
  return `<div class="sim"><div class="sim-l">${sl('ads', L('Ad budget', 'Ngân sách ads'), -50, 100, 10, '%')}${sl('dep', L('Discount depth', 'Độ sâu giảm giá'), -10, 10, 1, ' pp')}${sl('vol', L('Other volume levers', 'Đòn bẩy sản lượng khác'), -30, 50, 5, '%')}${sl('el', L('Price elasticity', 'Độ co giãn theo giá'), 0.5, 3, 0.5, '×')}
    <label class="sim-chk"><input type="checkbox" data-sim="rc"${x.rc ? ' checked' : ''}> ${L(`Recover disputable incidents (${usd(b.rc)})`, `Đòi lại sự cố khiếu nại được (${usd(b.rc)})`)}</label>
    ${NT('p', L(`Base = ${b.live ? 'month-end forecast' : 'selected period'}. Extra ad spend earns 60% of today's ROAS (${b.roas.toFixed(1)}× on revenue); discount changes move units by elasticity × price change; each extra unit earns today's contribution per unit before ads (${usd(b.contribU)}).`, `Gốc = ${b.live ? 'dự phóng cuối tháng' : 'kỳ đang chọn'}. Ads tăng thêm chỉ đạt 60% ROAS hiện tại (${b.roas.toFixed(1)}× trên Revenue); thay đổi giảm giá làm units đổi theo độ co giãn × mức đổi giá; mỗi unit thêm mang lại contribution/unit trước ads như hiện tại (${usd(b.contribU)}).`), 'sub')}</div>
    <div class="sim-r">${out('rev', 'Revenue', r.rev, b.rev, usd)}${out('net', 'NMV', r.net, b.net, usd)}${out('profit', 'Profit', r.profit, b.profit, usd)}${out('margin', 'Profit Margin', r.margin, b.rev ? b.profit / b.rev : 0, v => pct(v, 1))}
      <div class="sim-plan" data-simp>${plan != null ? (r.profit >= plan ? L(`✓ Profit reaches plan (${usd(plan)})`, `✓ Profit đạt plan (${usd(plan)})`) : L(`Profit is ${usd(plan - r.profit)} short of plan`, `Profit còn thiếu ${usd(plan - r.profit)} so với plan`)) : ''}</div><button class="view-toggle" data-simreset>${L('Reset', 'Đặt lại')}</button></div></div>`;
}
function simUpdate() {
  const b = window.__simB; if (!b) return; const x = {}; $$('[data-sim]').forEach(i => { x[i.dataset.sim] = i.type === 'checkbox' ? i.checked : +i.value; }); store2.set('lg-sim', x);
  const r = simCalc(b, x), base = { rev: b.rev, net: b.net, profit: b.profit, margin: b.rev ? b.profit / b.rev : 0 }, fm = k => k === 'margin' ? v => pct(v, 1) : usd;
  for (const k of ['ads', 'dep', 'vol', 'el']) { const e = $(`[data-simv="${k}"]`); if (e) e.textContent = (x[k] > 0 && k !== 'el' ? '+' : '') + x[k] + (k === 'ads' || k === 'vol' ? '%' : k === 'dep' ? ' pp' : '×'); }
  for (const k of ['rev', 'net', 'profit', 'margin']) { const o = $(`[data-simo="${k}"]`), d = $(`[data-simd="${k}"]`); if (o) o.textContent = fm(k)(r[k]); if (d) { const dv = r[k] - base[k]; d.textContent = (dv >= 0 ? '+' : '') + fm(k)(dv); d.className = dv >= 0 ? 'up' : 'down'; } }
}
// FIFO free-storage clock: per shipment, units still in that layer, and what is left on day 90 at the current pace (oldest layer sells first)
function fifoClock() {
  const sold = (part, days) => sum(M.pieces.filter(x => x.ok && x.part === part && x.date > addDays(M.today, -days) && x.date <= M.today), x => x.qty);
  const pos = M.pos.filter(p => p.recv).sort((a, b) => a.recv.localeCompare(b.recv)); if (!pos.length) return `<div class="empty">${L('No received shipment yet', 'Chưa có lô hàng nhập kho')}</div>`;
  const R = (D.assump && D.assump.cgStorage) || {};
  return pos.map(po => { const fi = freeInfo(po); if (!fi) return ''; const age = Math.max(1, diffDays(po.recv, M.today) + 1), rows = [];
    for (const [part, Ls] of Object.entries(M.layers)) { const mine = Ls.filter(l => l.po === po.id), left = sum(mine, l => l.left); if (!left) continue;
      const older = sum(Ls.filter(l => l.po !== po.id && ((M.pos.find(p => p.id === l.po) || {}).recv || '') < po.recv), l => l.left);
      const s7 = sold(part, 7), s30 = sold(part, 30), since = sum(M.pieces.filter(x => x.ok && x.part === part && x.date >= po.recv && x.date <= M.today), x => x.qty), v7 = s7 / 7, v30 = s30 / 30;
      // sellable days = days since the shipment was received, minus days the SKU had nothing available to sell (inventory history)
      const oosD = Object.entries((D.wf && D.wf.invHist) || {}).filter(([d, rs]) => d >= po.recv && d <= M.today && ((rs.find(r => r[0] === part) || [])[2] || 0) === 0).length, sd = Math.max(1, age - oosD), vL = since / sd;
      const days = v => v > 0 ? Math.ceil((older + left) / v) : null, dL = days(vL), d7 = days(v7), d30 = days(v30), clr = dL != null ? addDays(M.today, dL) : null;
      const rest = Math.max(0, Math.round(left - Math.max(0, vL * Math.max(0, fi.left) - older))), cogs = mine[0].cogs;
      const st = dL == null ? 'none' : dL <= fi.left ? 'ok' : dL <= fi.left + 30 ? 'late' : 'stuck';
      const inQ = sum((po.items || []).filter(it => it[0] === part), it => +it[1] || 0) || left; rows.push({ part, inQ, out: Math.max(0, inQ - left), left, value: left * cogs, since, sd, s7, s30, vL, v7, v30, d7, d30, dL, clr, rest, st }); }
    const n = rows.length, atEnd = sum(rows, r => r.rest), valEnd = sum(rows, r => r.rest * (r.value / r.left)), value = sum(rows, r => r.value), pctUsed = Math.min(1, Math.max(0, fi.used / 90)), s = fi.left <= 14 ? 'crit' : fi.left <= 45 ? 'warn' : 'good';
    const dd = v => v == null ? '<span class="sub">—</span>' : v > 365 ? '>365' : n0(v);
    const ST = { ok: [L('On time', 'Kịp hạn'), 'good'], late: [L('Late <30d', 'Trễ <30 ngày'), 'warn'], stuck: [L('Stuck', 'Tồn lâu'), 'crit'], none: [L('Needs promo to clear', 'Cần KM xả tồn'), 'crit'] };
    const tbl = table('fifo-' + po.id, [
      { k: 'part', l: 'SKU', f: v => `<b title="${esc((M.P[v] || {}).name || '')}">${esc(v)}</b>` },
      { k: 'inQ', l: 'In', num: true }, { k: 'out', l: 'Out', num: true }, { k: 'left', l: 'Left', num: true }, { k: 'sd', l: 'Days sellable', num: true },
      { k: 'vL', l: '★ Avg/day', num: true, f: v => `<b>${v ? v.toFixed(v < 1 ? 2 : 1) : '—'}</b>` }, { k: 'v30', l: 'Avg/day 30d', num: true, f: v => v ? v.toFixed(v < 1 ? 2 : 1) : '—' }, { k: 'v7', l: 'Avg/day 7d', num: true, f: v => v ? v.toFixed(v < 1 ? 2 : 1) : '—' },
      { k: 'dL', l: '★ Days to clear', num: true, f: (v, r) => `<b class="${r.st === 'ok' ? '' : 'neg'}">${dd(v)}</b>`, sv: r => r.dL ?? 1e9 }, { k: 'd7', l: 'Days @7d', num: true, f: dd, sv: r => r.d7 ?? 1e9 },
      { k: 'clr', l: 'Clear by', f: v => v ? dV(v) : '—', sv: r => r.clr || '9' }, { k: 'rest', l: 'Left day 90', num: true, f: v => v ? `<b class="neg">${v}</b>` : '0' },
      { k: 'st', l: 'Status', f: v => `<span class="fst ${ST[v][1]}" data-notr>${ST[v][0]}</span>`, sv: r => ['stuck', 'none', 'late', 'ok'].indexOf(r.st) }], rows, { def: { k: 'st', d: 'asc' } });
    const worst = rows.filter(r => r.st !== 'ok').sort((a, b) => b.rest - a.rest).slice(0, 3).map(r => r.part);
    return `<div class="fifo ${s}"><div class="fh"><b>${esc(po.id)}</b>${NT('span', L(`received ${dV(po.recv)} · free until <b>${dV(fi.end)}</b> · day ${Math.min(90, fi.used)} of 90`, `nhập kho ${dV(po.recv)} · miễn phí đến <b>${dV(fi.end)}</b> · ngày ${Math.min(90, fi.used)}/90`))}<em>${fi.left > 0 ? L(`${fi.left} days left`, `còn ${fi.left} ngày`) : L('fees running', 'đang tính phí')}</em></div>
      <div class="fbar"><i style="width:${pctUsed * 100}%"></i></div>
      <div class="fkpi">${[[L('SKUs in stock', 'SKU còn tồn'), n0(n)], [L('Units left', 'Units còn lại'), `${n0(fi.remain)} / ${n0(fi.recvU)}`], [L('Value at landed cost', 'Giá trị (landed cost)'), usd(value)], [L('Left on day 90', 'Còn lại ngày 90'), `${n0(atEnd)} · ${usd(valEnd)}`], [L('Clear in time', 'Kịp trước hạn'), `${rows.filter(r => r.st === 'ok').length} / ${n}`]].map(([k, v]) => `<div><span data-notr>${k}</span><b>${v}</b></div>`).join('')}</div>
      ${tbl}
      ${NT('p', L(`★ Avg/day = units sold since the shipment was received ÷ days it was actually sellable (days with 0 available excluded) — the base for Days to clear, Clear by, Left on day 90 and Status. Days to clear = (units in older shipments + units left in this one) ÷ that pace (FIFO: older stock sells first). 30d and 7d paces are shown for momentum; Days @7d = at the latest week's pace. ${worst.length ? `Act first on <b>${worst.join(', ')}</b>: a short event or deeper discount before ${dV(fi.end)}.` : ''} After day 90 storage is $${R['91-120'] ?? 0.44}/ft³/month, $${R['121-180'] ?? 0.7} after day 120.`, `★ Avg/day = số units bán được từ khi lô nhập kho ÷ số ngày thực sự có hàng để bán (loại các ngày available = 0) — là cơ sở cho Days to clear, Clear by, Left day 90 và Trạng thái. Days to clear = (units ở lô nhập trước + units còn trong lô này) ÷ tốc độ đó (FIFO: hàng lô cũ bán trước). Tốc độ 30 ngày và 7 ngày để xem đà bán; Days @7d = nếu giữ tốc độ tuần gần nhất. ${worst.length ? `Ưu tiên xử lý <b>${worst.join(', ')}</b>: đăng ký event ngắn hoặc giảm sâu hơn trước ${dV(fi.end)}.` : ''} Sau ngày 90 phí lưu kho $${R['91-120'] ?? 0.44}/ft³/tháng, $${R['121-180'] ?? 0.7} sau ngày 120.`), 'sub fnote')}</div>`; }).join('');
}
// shipments on the water: per-SKU quantities and warehouse ETA
function incoming(part) { let q = 0, eta = null; for (const po of M.pos) if (!po.recv) for (const it of po.items || []) if (it[0] === part) { q += it[1]; const e = po.eta || ((po.inb || {}).eta || '').slice(0, 10) || null; if (e && (!eta || e < eta)) eta = e; } return { q, eta }; }
function inboundCard() {
  const pos = M.pos.filter(p => !p.recv && (p.items || []).length); if (!pos.length) return '';
  return pos.map(po => { const tr = po.track || [], done = tr.filter(x => x[1] <= M.today || x[2]).length, eta = po.eta, days = eta ? diffDays(M.today, eta) : null, inv = {}; for (const r of (D.wf && D.wf.inv) || []) inv[r[0]] = +r[3] || 0;
    const sold30 = p => sum(M.pieces.filter(x => x.ok && x.part === p && x.date > addDays(M.today, -30)), x => x.qty) / 30;
    const rows = po.items.map(([part, qty, fob, cogs]) => { const av = inv[part] || 0, v = sold30(part), out = v ? addDays(M.today, Math.floor(av / v)) : null, gap = out && eta && out < eta ? diffDays(out, eta) : 0, after = Math.max(0, av - (eta && v ? v * Math.max(0, days) : 0)) + qty;
      return { part, qty, fob, cogs, val: qty * cogs, av, v, out, gap, cover: v ? Math.max(0, after) / v : null }; });
    const tbl = table('inb-' + po.id, [{ k: 'part', l: 'SKU', f: v => `<b title="${esc((M.P[v] || {}).name || '')}">${esc(v)}</b>` }, { k: 'qty', l: 'Incoming', num: true }, { k: 'av', l: 'Available now', num: true }, { k: 'v', l: 'Avg/day 30d', num: true, f: v => v ? v.toFixed(v < 1 ? 2 : 1) : '—' }, { k: 'out', l: 'Stock-out', f: v => v ? dV(v) : '—' }, { k: 'gap', l: 'OOS days before arrival', num: true, f: v => v ? `<b class="neg">${v}</b>` : '0' }, { k: 'cover', l: 'Cover after arrival (d)', num: true, f: v => v == null ? '—' : v > 365 ? '>365' : n0(v) }, { k: 'cogs', l: 'COGS est.', num: true, f: v => usd(v, 2) }, { k: 'val', l: 'Value', num: true, f: v => usd(v) }], rows, { def: { k: 'gap', d: 'desc' } });
    const gaps = rows.filter(r => r.gap > 0);
    return `<div class="inb"><div class="fh"><b data-notr>${esc(po.id)}</b>${NT('span', `${esc(po.whs || '')} · ${L('container', 'container')} ${esc(po.container || '')} · ${po.cbm ? po.cbm + ' CBM · ' : ''}${n0(sum(po.items, i => i[1]))} units · ${usd(sum(rows, r => r.val))}${po.cogsEst ? L(' (COGS est.)', ' (COGS ước tính)') : ''}`)}<em>${eta ? (days > 0 ? L(`ETA ${dV(eta)} · ${days} days`, `ETA ${dV(eta)} · còn ${days} ngày`) : L('arriving', 'đang nhận hàng')) : ''}</em></div>
      <div class="trk">${tr.map((x, i) => `<div class="${i < done ? 'done' : ''}${i === done ? ' next' : ''}"><i></i><b data-notr>${esc(x[0])}</b><span>${dV(x[1])}${x[2] || x[1] <= M.today ? '' : L(' (est.)', ' (dự kiến)')}</span></div>`).join('')}</div>
      ${NT('p', gaps.length ? L(`<b>Gap risk:</b> ${gaps.map(r => `${r.part} runs out ${dV(r.out)} — ${r.gap} days without stock`).join('; ')}. Protect remaining units (lower ads, no deep discounts) until it lands.`, `<b>Rủi ro đứt hàng:</b> ${gaps.map(r => `${r.part} hết hàng ${dV(r.out)} — ${r.gap} ngày không có hàng`).join('; ')}. Giữ số còn lại (giảm ads, không giảm sâu) đến khi lô này về.`) : L('No SKU runs out before this shipment lands.', 'Không SKU nào hết hàng trước khi lô này về.'), 'sub')}
      ${tbl}${NT('p', L(`Progress from Partner Home as of ${dV(po.trackAt || M.today)}; quantities and COGS from the PO file (PnL 2nd Shipment). Counted as stock only once Wayfair receives it.`, `Tiến độ theo Partner Home ngày ${dV(po.trackAt || M.today)}; số lượng và COGS lấy từ file PO (PnL 2nd Shipment). Chỉ tính vào tồn kho khi Wayfair nhận hàng.`), 'sub fnote')}</div>`; }).join('');
}
// Amazon FBM orders waiting to be shipped through CastleGate Multichannel (no name / street / phone — open the order in Seller Central for those)
function mcfQueue() {
  const rows = ((D.amz && D.amz.orders) || []).filter(r => r[8] === 'mfn' && /^(Unshipped|PartiallyShipped)$/.test(r[2]) && r[5] > 0);
  if (!rows.length) return '';
  const now = new Date(), hrs = iso => iso ? (new Date(iso) - now) / 36e5 : null, fmtT = iso => iso ? new Intl.DateTimeFormat(VI() ? 'vi-VN' : 'en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) + ' PT' : '—';
  const items = rows.map(r => ({ id: r[0], date: r[1], part: r[3], qty: r[5], price: r[6], sb: r[16], db: r[17], svc: r[18], loc: [r[19], r[12], r[20]].filter(Boolean).join(', '), h: hrs(r[16]) })).sort((a, b) => (a.sb || '9').localeCompare(b.sb || '9'));
  return `<div class="mcfq">${items.map(x => { const urg = x.h != null && x.h < 24 ? 'crit' : x.h != null && x.h < 48 ? 'warn' : 'ok';
    return `<div class="mq ${urg}"><div class="mq-h"><b class="mono" data-notr>${esc(x.id)}</b><button class="view-toggle" data-copyid="${esc(x.id)}">${L('Copy ID', 'Copy ID')}</button><a class="view-toggle" href="https://sellercentral.amazon.com/orders-v3/order/${encodeURIComponent(x.id)}" target="_blank" rel="noopener">${L('Open in Seller Central ↗', 'Mở Seller Central ↗')}</a><em>${x.h == null ? '' : x.h < 0 ? L('LATE to ship', 'TRỄ hạn ship') : L(`ship within ${Math.floor(x.h)} h`, `còn ${Math.floor(x.h)} giờ để ship`)}</em></div>
      <div class="mq-g" data-notr>${[[L('SKU / qty', 'SKU / SL'), `<b>${esc(x.part)}</b> × ${x.qty}`], [L('Ship by', 'Ship trước'), fmtT(x.sb)], [L('Deliver by', 'Giao trước'), fmtT(x.db)], [L('Service', 'Dịch vụ'), esc(x.svc || '—')], [L('Ship to (city, state, ZIP)', 'Giao đến (TP, bang, ZIP)'), esc(x.loc || '—')], [L('Ordered', 'Ngày đặt'), dV(x.date)]].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div></div>`; }).join('')}
    ${NT('p', L('Steps: 1) Open the order in Seller Central and copy name, street and phone (Amazon only shares them with apps that hold its restricted PII role, so the dashboard does not store them). 2) Partner Home › CastleGate Multichannel › create the outbound order with the same SKU, qty and service. 3) Paste the tracking number back with Confirm shipment before the ship-by time.', 'Các bước: 1) Mở đơn trong Seller Central, copy tên, địa chỉ, SĐT (Amazon chỉ chia sẻ cho app có quyền PII đặc biệt, nên dashboard không lưu). 2) Partner Home › CastleGate Multichannel › tạo đơn xuất với cùng SKU, SL và dịch vụ. 3) Dán mã tracking vào Confirm shipment trước hạn ship.'), 'sub fnote')}</div>`;
}
// 6 · reorder planner
function reorderPlan(sm) {
  const lead = store2.get('lg-lead', 90), cover = store2.get('lg-cover', 60);
  const rows = sm.rows.filter(r => r.units > 0 && r.cls !== 'sleeper').map(r => { const v = r.units / 30, inc = incoming(r.part), out0 = v ? addDays(M.today, Math.floor(r.avail / v)) : null, out = v ? addDays(M.today, Math.floor((r.avail + (inc.eta && out0 && out0 < inc.eta ? 0 : inc.q)) / v) + (inc.eta && out0 && out0 < inc.eta ? 0 : 0)) : null, out2 = v && inc.q ? addDays(inc.eta && out0 < inc.eta ? inc.eta : M.today, Math.floor((inc.eta && out0 < inc.eta ? inc.q : r.avail + inc.q) / v)) : out, by = out2 ? addDays(out2, -lead) : null, qty = Math.max(0, Math.ceil(v * (lead + cover) - r.avail - inc.q));
    return { ...r, v, inc: inc.q, eta: inc.eta, out: out2, gap: inc.eta && out0 && out0 < inc.eta ? diffDays(out0, inc.eta) : 0, by, qty, late: by && by <= M.today }; }).sort((a, b) => (a.by || '9').localeCompare(b.by || '9'));
  const inp = (k, v, l) => `<label class="ro-in">${l}<input type="number" data-ro="${k}" value="${v}" min="7" max="240" step="5"> ${L('days', 'ngày')}</label>`;
  return `<div class="ro-head">${inp('lead', lead, L('Lead time (order → sellable)', 'Lead time (đặt hàng → bán được)'))}${inp('cover', cover, L('Cover after arrival', 'Đủ bán sau khi về'))}</div>
    ${table('brief-ro', [{ k: 'part', l: 'SKU', f: (v, r) => `<b>${esc(v)}</b> <i class="cdot" style="background:${clsColor(r.cls)}" title="${esc(clsName(r.cls))}"></i>` }, { k: 'v', l: 'Sold 30d', num: true, f: v => nf1.format(v * 30) }, { k: 'avail', l: 'Available', num: true }, { k: 'inc', l: 'Incoming', num: true, f: (v, r) => v ? `${v}<small class="sub"> ${dV(r.eta)}</small>` : '—' }, { k: 'gap', l: 'Gap days', num: true, f: v => v ? `<b class="neg">${v}</b>` : '0' }, { k: 'out', l: 'Stock-out', f: v => v ? dV(v) : '—' }, { k: 'by', l: 'Order by', f: (v, r) => v ? `<b class="${r.late ? 'neg' : ''}">${r.late ? L('NOW', 'NGAY') : dV(v)}</b>` : '—' }, { k: 'qty', l: 'Order qty', num: true }], rows, { def: { k: 'by', d: 'asc' } })}
    ${NT('p', L('Order-by = stock-out date − lead time. Suggested qty covers lead time + cover days at the 30-day pace, minus what is available and what is already on the water. Stock-out includes incoming shipments; Gap days = days with no stock before the next shipment lands.', 'Order-by = ngày hết hàng − lead time. Số lượng đề xuất đủ bán trong lead time + số ngày đủ bán theo tốc độ 30 ngày, trừ hàng đang có và hàng đang trên đường. Ngày hết hàng đã tính lô đang về; Gap days = số ngày không có hàng trước khi lô kế tiếp về.'), 'sub')}`;
}
// 8 · SKU × channel P&L
function skuChannel(f, t) {
  const rows = [];
  for (const ch of ['wf', 'amz']) { if (S.platform !== 'all' && S.platform !== ch) continue; const p = chanPeriod(ch, f, t);
    for (const [part, xs] of groupBy(p.ps, x => x.part)) { const g = agg(xs), ad = p.ad.byPart[part] || 0, ctr = g.gp; rows.push({ part, ch, units: g.units, net: g.net, contrib: ctr, ads: ad, profit: ctr - ad, m: g.rev ? (ctr - ad) / g.rev : null }); } }
  return table('brief-skuch', [{ k: 'part', l: 'SKU', f: v => `<b>${esc(v)}</b><small class="sub" data-notr> ${esc(((M.P[v] || {}).name || '').slice(0, 28))}</small>` }, { k: 'ch', l: 'Channel', f: v => chName(v) }, { k: 'units', l: 'Units', num: true }, { k: 'net', l: 'NMV', num: true, f: v => usd(v) }, { k: 'contrib', l: 'Contribution before ads', num: true, f: v => usd(v) }, { k: 'ads', l: 'Ad spend', num: true, f: v => usd(v) }, { k: 'profit', l: 'Contribution after ads', num: true, f: v => `<b class="${v < 0 ? 'neg' : ''}">${usd(v)}</b>` }, { k: 'm', l: 'Margin after ads', num: true, f: v => `<span class="${v < 0 ? 'neg' : ''}">${pct(v, 1)}</span>` }], rows, { def: { k: 'net', d: 'desc' }, max: 14 });
}
// 10 · anomaly watch
function anomalies(sm) {
  const out = [], y = addDays(M.today, -1);
  for (const ch of ['wf', 'amz']) { const ds = daysOf(addDays(y, -13), y), u = ds.map(d => sum(M.pieces.filter(x => x.ok && !x.tt && x.ch === ch && x.date === d), x => x.qty));
    let run = 0; for (let i = u.length - 1; i >= 0 && !u[i]; i--) run++; const avg = sum(u) / 14;
    if (run >= 3 && avg >= 0.3) out.push(['crit', L(`${chName(ch)}: no orders for ${run} days`, `${chName(ch)}: ${run} ngày không có đơn`), L(`normally ${nf1.format(avg * 7)} units/week — check listing status, price, Buy Box`, `bình thường ${nf1.format(avg * 7)} units/tuần — kiểm tra trạng thái listing, giá, Buy Box`), 'listings']); }
  const ad = ads(addDays(y, -14), y), days = [...ad.daily.entries()].sort(), last = (ad.daily.get(y) || {}).spend || 0, base = sum(days.filter(([d]) => d < y), ([, v]) => v.spend) / Math.max(1, days.length - 1);
  if (base > 5 && last > base * 2) out.push(['warn', L(`Ad spend spike yesterday: ${usd(last)}`, `Ad Spend tăng đột biến hôm qua: ${usd(last)}`), L(`2× the 14-day average (${usd(base)}/day)`, `gấp 2 lần trung bình 14 ngày (${usd(base)}/ngày)`), 'ads']);
  const a7 = ads(addDays(y, -6), y), b7 = ads(addDays(y, -13), addDays(y, -7)), ac = x => x.sales ? x.spend / x.sales : null;
  if (ac(a7) != null && ac(b7) != null && ac(a7) > ac(b7) * 1.5 && a7.spend > 30) out.push(['warn', L(`ACoS up: ${pct(ac(a7))} vs ${pct(ac(b7))}`, `ACoS tăng: ${pct(ac(a7))} so với ${pct(ac(b7))}`), L('last 7 days vs the 7 before (recent days may still fill in)', '7 ngày gần nhất so với 7 ngày trước (ngày gần có thể còn ghi nhận thêm)'), 'ads']);
  const lst = (D.amz && D.amz.listings && D.amz.listings.rows) || [], sold = new Set(M.pieces.filter(x => x.ch === 'amz').map(x => x.part));
  for (const r of lst) if (sold.has(r.sku) && !(r.status || []).includes('BUYABLE')) out.push(['crit', L(`${r.sku} is not buyable on Amazon`, `${r.sku} không mua được trên Amazon`), L('a selling ASIN lost its offer', 'ASIN đang bán bị mất offer'), 'listings']);
  const rk = (D.amz && D.amz.rank) || [], lr = rk[rk.length - 1] || [], sellers = lr[9];
  if (sellers > 1) out.push(['warn', L(`${sellers} sellers on our ASIN`, `${sellers} seller trên ASIN của mình`), L('someone else may be selling on the listing — check Buy Box', 'có thể có người khác bán trên listing — kiểm tra Buy Box'), 'listings']);
  for (const r of sm.rows.filter(r => r.cls === 'hero' && r.avail === 0)) out.push(['crit', L(`Hero ${r.part} is sold out`, `Hero ${r.part} đã bán hết hàng`), stockLine(r.part) || '', 'inventory']);
  return out.length ? `<div class="siglist">${out.map(([s, t, m, go]) => `<div class="sig ${s === 'crit' ? 'bad' : 'warn'}" data-notr data-goto="${go}"><i>${s === 'crit' ? '!' : '~'}</i><div><b>${t}</b><span>${m}</span></div></div>`).join('')}</div>` : `<div class="sig none">${L('No anomaly in the last 14 days', 'Không có bất thường trong 14 ngày qua')}</div>`;
}
// 13 · BOD notes (kept on this device, added to Copy summary and the PDF)
const noteKey = R0 => `lg-note-${R0.mode}-${R0.mode === 'month' ? R0.ym : R0.t}`;
function notesCard(R0) { return `<textarea class="bnote" data-note="${noteKey(R0)}" placeholder="${esc(L('Decisions and comments from the meeting… (saved on this device, included in Copy summary and PDF)', 'Quyết định và ý kiến trong buổi họp… (lưu trên máy này, có trong Copy tóm tắt và PDF)'))}">${esc(store2.get(noteKey(R0), ''))}</textarea>`; }
// 16 · command palette (Ctrl/⌘+K) and number keys for tabs
function palette() {
  let el = $('#palette'); if (el) { el.remove(); return; }
  el = document.createElement('div'); el.id = 'palette';
  const tabs = [...$$('#tabs button[data-tab]')].map(b => ({ k: 'tab', id: b.dataset.tab, l: b.textContent.trim() })), skus = Object.entries(M.P).map(([k, p]) => ({ k: 'sku', id: k, l: `${k} · ${p.name}` }));
  el.innerHTML = `<div class="pal"><input placeholder="${esc(L('Go to a tab or SKU…', 'Đi tới tab hoặc SKU…'))}" autofocus><div class="pl"></div></div>`; document.body.appendChild(el);
  const inp = el.querySelector('input'), list = el.querySelector('.pl'); let sel = 0, items = [];
  const draw = () => { const q = inp.value.toLowerCase(); items = [...tabs, ...skus].filter(x => x.l.toLowerCase().includes(q) || x.id.toLowerCase().includes(q)).slice(0, 9); sel = Math.min(sel, items.length - 1);
    list.innerHTML = items.map((x, i) => `<div class="${i === sel ? 'on' : ''}" data-i="${i}"><small>${x.k === 'tab' ? 'TAB' : 'SKU'}</small>${esc(x.l)}</div>`).join(''); };
  const go = x => { el.remove(); if (!x) return; if (x.k === 'tab') setTab(x.id); else { S.f.sku = new Set([x.id]); setTab('sales'); } };
  inp.addEventListener('input', () => { sel = 0; draw(); });
  inp.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); } else if (e.key === 'Enter') go(items[sel]); else if (e.key === 'Escape') el.remove(); });
  list.addEventListener('click', e => { const d = e.target.closest('[data-i]'); if (d) go(items[+d.dataset.i]); });
  el.addEventListener('click', e => { if (e.target === el) el.remove(); }); draw(); setTimeout(() => inp.focus(), 0);
}

// reserved stock: on hand − available = units already sold, waiting to ship
function reservedInfo(part) { const r = ((D.wf && D.wf.inv) || []).find(x => x[0] === part) || [], onHand = +r[2] || 0, avail = +r[3] || 0, res = Math.max(0, onHand - avail);
  const open = M.lines.filter(l => l.ch === 'wf' && l.part === part && /open/i.test(l.status) && l.date >= addDays(M.today, -10)).length;
  return { onHand, avail, res, open }; }
function stockLine(part) { const s = reservedInfo(part);
  if (s.avail > 0) return null;
  return s.res ? L(`sold out — the ${s.res} unit(s) still in the warehouse are reserved for ${s.open || s.res} order(s) awaiting shipment`, `đã bán hết — ${s.res} unit còn trong kho đã được giữ cho ${s.open || s.res} đơn đang chờ xuất kho`) : L('sold out — 0 units in the warehouse', 'đã bán hết — kho còn 0 unit'); }
// week helpers (Mon–Sun, LA days)
const weekStart = d => addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
const isoWeek = d => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 3 - (x.getUTCDay() + 6) % 7); const y1 = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return 1 + Math.round(((x - y1) / 864e5 - 3 + (y1.getUTCDay() + 6) % 7) / 7); };
const wkLabel = ws => `W${isoWeek(ws)} · ${dV(ws)}–${dV(addDays(ws, 6))}`;
function weekOptions() { const cur = weekStart(M.today), out = []; for (let i = 0; i < 52; i++) out.push(addDays(cur, -7 * i)); return out; }
// ---- platform events: what went well, what went wrong, why
function eventList() {
  const lo = addDays(M.today, -45), hi = addDays(M.today, 62), seen = new Set(), out = [];
  const push = e => { const k = e.name.toLowerCase().replace(/[^a-z0-9]/g, ''); if (seen.has(k)) return; seen.add(k); out.push(e); };
  for (const e of (D.promos && D.promos.calendar) || []) push(e);
  for (const p of (D.promos && D.promos.items) || []) if (p.ch === 'wf' && /event|holiday|clearance/i.test(p.type || '') && !/opt out/i.test(p.name) && diffDays(p.start, p.end) <= 40) push({ ch: 'wf', name: p.name, start: p.start, end: p.end, confirmed: true, joined: !/open for submission/i.test(p.status || ''), status: p.status });
  return out.filter(e => e.end >= lo && e.start <= hi && (S.platform === 'all' || e.ch === 'all' || e.ch === S.platform)).sort((a, b) => b.start.localeCompare(a.start));
}
function eventReview(e, sm, both) {
  const st = e.end < M.today ? 'past' : e.start <= M.today ? 'live' : 'next', to = st === 'past' ? e.end : M.today, chs = e.ch === 'all' ? null : e.ch;
  const PER = (x, y) => !chs || !both ? period(x, y) : chanPeriod(chs, x, y), hist = (D.wf && D.wf.invHist) || {}, good = [], bad = [], acts = [];
  const key = sm.rows.filter(r => ['hero', 'rising', 'profit'].includes(r.cls) && (!chs || r.chs[chs])).map(r => r.part);
  if (st === 'next') {
    const until = diffDays(M.today, e.start), dur = diffDays(e.start, e.end) + 1, short = sm.rows.filter(r => key.includes(r.part) && r.cover != null && r.cover < until + dur), slow = sm.rows.filter(r => ['sleeper', 'drain'].includes(r.cls) && r.avail > 0);
    const joined = e.joined != null ? e.joined : ((D.promos && D.promos.items) || []).some(p => p.status !== 'Ended' && p.start <= e.end && p.end >= e.start && (!chs || p.ch === chs));
    (joined ? good : bad).push(joined ? L('Promotion already submitted / running for this window', 'Đã đăng ký / đang chạy khuyến mãi cho khung này') : L(`Not joined yet — submit by ${dV(addDays(e.start, -14))}`, `Chưa tham gia — cần đăng ký trước ${dV(addDays(e.start, -14))}`));
    if (short.length) bad.push(L(`Key SKUs run out before it ends: <b>${short.map(r => r.avail ? `${r.part} (${n0(r.cover)} d cover)` : `${r.part} (sold out)`).join(', ')}</b>`, `SKU chủ lực hết hàng trước khi event kết thúc: <b>${short.map(r => r.avail ? `${r.part} (còn ${n0(r.cover)} ngày)` : `${r.part} (đã hết)`).join(', ')}</b>`));
    else if (key.length) good.push(L(`Key SKUs have stock through the event (${key.join(', ')})`, `SKU chủ lực đủ hàng suốt event (${key.join(', ')})`));
    if (slow.length) acts.push(L(`Use it to clear slow movers: ${slow.slice(0, 5).map(r => r.part).join(', ')}`, `Tận dụng để xả hàng chậm bán: ${slow.slice(0, 5).map(r => r.part).join(', ')}`));
    acts.push(L('Raise daily ad budgets for the window; keep discounts above break-even (Promotions › Discount ladder)', 'Tăng ngân sách ads theo ngày trong khung event; giữ mức giảm trên break-even (Khuyến mãi › Discount ladder)'));
    return { st, res: L(`starts in ${until} days · ${dur} days`, `còn ${until} ngày · kéo dài ${dur} ngày`), good, bad, acts };
  }
  const n = diffDays(e.start, to) + 1, b0 = addDays(e.start, -14), b1 = addDays(e.start, -1), E = PER(e.start, to), B = PER(b0, b1), ev = E.a, ba = B.a;
  const dN = ev.net / n, bN = ba.net / 14, upl = bN ? dN / bN - 1 : null, dep = ev.rev ? ev.promo / ev.rev : null, bdep = ba.rev ? ba.promo / ba.rev : null;
  const res = (chs && both ? chName(chs) + ': ' : '') + L(`${usd(ev.net)} NMV · ${n0(ev.units)} units in ${n} days (${usd(dN)}/day${upl != null ? `, ${upl >= 0 ? '+' : ''}${pct(upl)} vs the 14 days before` : ''}) · Profit ${usd(ev.profit)}`, `${usd(ev.net)} NMV · ${n0(ev.units)} units trong ${n} ngày (${usd(dN)}/ngày${upl != null ? `, ${upl >= 0 ? '+' : ''}${pct(upl)} so với 14 ngày trước event` : ''}) · Profit ${usd(ev.profit)}`);
  // SKU drivers: units in the event vs the pre-event daily pace
  const uE = {}, uB = {}; for (const x of E.ps) uE[x.part] = (uE[x.part] || 0) + x.qty; for (const x of B.ps) uB[x.part] = (uB[x.part] || 0) + x.qty;
  const drv = Object.keys({ ...uE, ...uB }).map(p => ({ p, d: (uE[p] || 0) - (uB[p] || 0) / 14 * n, u: uE[p] || 0 })).sort((a, b) => b.d - a.d);
  const up = drv.filter(x => x.d >= 1).slice(0, 3), down = drv.filter(x => x.d <= -1).slice(-2);
  if (upl != null && upl >= 0.15) good.push(L(`NMV/day <b>+${pct(upl)}</b>${up.length ? `, driven by ${up.map(x => `<b>${x.p}</b> (${x.u} units, +${n0(x.d)} vs normal)`).join(', ')}` : ''}`, `NMV/ngày <b>+${pct(upl)}</b>${up.length ? `, nhờ ${up.map(x => `<b>${x.p}</b> (${x.u} units, +${n0(x.d)} so với bình thường)`).join(', ')}` : ''}`));
  else if (upl != null) bad.push(L(`Weak uplift: NMV/day ${upl >= 0 ? '+' : ''}${pct(upl)} — the event did not add demand${dep != null && bdep != null && dep - bdep < 0.03 ? ' (discount barely deeper than normal days)' : ''}`, `Uplift yếu: NMV/ngày ${upl >= 0 ? '+' : ''}${pct(upl)} — event không tạo thêm nhu cầu${dep != null && bdep != null && dep - bdep < 0.03 ? ' (mức giảm gần như không sâu hơn ngày thường)' : ''}`));
  if (down.length) bad.push(L(`Sold less than normal: ${down.map(x => `<b>${x.p}</b> (${n0(x.d)} units)`).join(', ')}`, `Bán ít hơn bình thường: ${down.map(x => `<b>${x.p}</b> (${n0(x.d)} units)`).join(', ')}`));
  // discount & margin
  if (dep != null && bdep != null && Math.abs(dep - bdep) >= 0.02) { const em = ev.rev ? (ev.profit + ev.ads) / ev.rev : null, bm = ba.rev ? (ba.profit + ba.ads) / ba.rev : null;
    if (dep > bdep && em != null && bm != null && em < bm - 0.03) bad.push(L(`Deeper discount (${pct(dep, 1)} vs ${pct(bdep, 1)}) cut contribution margin to ${pct(em, 1)} from ${pct(bm, 1)}`, `Giảm sâu hơn (${pct(dep, 1)} so với ${pct(bdep, 1)}) làm contribution margin giảm còn ${pct(em, 1)} từ ${pct(bm, 1)}`));
    else if (dep > bdep) good.push(L(`Deeper discount (${pct(dep, 1)} vs ${pct(bdep, 1)}) paid for itself — contribution margin held at ${pct(em, 1)}`, `Giảm sâu hơn (${pct(dep, 1)} so với ${pct(bdep, 1)}) vẫn có hiệu quả — contribution margin giữ ở ${pct(em, 1)}`)); }
  // ads
  const ra = E.ad.spend ? E.ad.sales / E.ad.spend : null, rb = B.ad.spend ? B.ad.sales / B.ad.spend : null;
  if (ra != null && rb != null) { if (ra >= rb * 1.15) good.push(L(`Ads worked harder: ROAS ${ra.toFixed(1)}× vs ${rb.toFixed(1)}× before`, `Ads hiệu quả hơn: ROAS ${ra.toFixed(1)}× so với ${rb.toFixed(1)}× trước event`)); else if (ra <= rb * 0.8) bad.push(L(`Ads less efficient: ROAS ${ra.toFixed(1)}× vs ${rb.toFixed(1)}× — competitors bid up during the event`, `Ads kém hiệu quả hơn: ROAS ${ra.toFixed(1)}× so với ${rb.toFixed(1)}× — đối thủ đẩy giá thầu trong event`)); }
  // Amazon traffic & conversion
  if (chs === 'amz' || (!chs && S.platform !== 'wf')) { const T = ((D.amz && D.amz.traffic && D.amz.traffic.byDate) || []), te = T.filter(r => r[0] >= e.start && r[0] <= to), tb = T.filter(r => r[0] >= b0 && r[0] <= b1);
    const s = rs => sum(rs, r => r[1]), o = rs => sum(rs, r => r[5]);
    if (te.length && tb.length && s(tb)) { const sE = s(te) / te.length, sB = s(tb) / tb.length, cE = s(te) ? o(te) / s(te) : 0, cB = o(tb) / s(tb);
      if (sE > sB * 1.2 && cE >= cB * 0.9) good.push(L(`Amazon traffic ${pct(sE / sB - 1)} higher (${n0(sE)} sessions/day) and conversion held (${pct(cE, 1)})`, `Traffic Amazon tăng ${pct(sE / sB - 1)} (${n0(sE)} sessions/ngày) và conversion giữ được (${pct(cE, 1)})`));
      else if (sE > sB * 1.2) bad.push(L(`Amazon traffic up ${pct(sE / sB - 1)} but conversion fell to ${pct(cE, 1)} from ${pct(cB, 1)} — price, reviews or stock did not convince`, `Traffic Amazon tăng ${pct(sE / sB - 1)} nhưng conversion giảm còn ${pct(cE, 1)} từ ${pct(cB, 1)} — giá, review hoặc tồn kho chưa thuyết phục`)); } }
  // stock during the event
  const days = daysOf(e.start, to).filter(d => hist[d]), oos = [];
  for (const p of key) { const z = days.filter(d => ((hist[d].find(r => r[0] === p) || [])[2] || 0) === 0).length; if (z) { const v = (sm.rows.find(r => r.part === p) || {}).net / 30 || 0; oos.push({ p, z, lost: v * z }); } }
  if (oos.length) bad.push(L(`Key SKUs out of stock: ${oos.map(o => `<b>${o.p}</b> ${o.z}/${days.length} days (~${usd(o.lost)} NMV lost at its normal pace)`).join(', ')}`, `SKU chủ lực hết hàng: ${oos.map(o => `<b>${o.p}</b> ${o.z}/${days.length} ngày (mất ~${usd(o.lost)} NMV theo tốc độ bình thường)`).join(', ')}`));
  const d0 = days[0] && hist[days[0]]; if (d0) { const sell = d0.filter(r => r[2] > 0), cls = p => (sm.rows.find(r => r.part === p) || {}).cls, slowU = sum(sell.filter(r => ['sleeper', 'drain'].includes(cls(r[0])) || !cls(r[0])), r => r[2]), allU = sum(sell, r => r[2]);
    if (allU && slowU / allU >= 0.4 && oos.length) bad.push(L(`${pct(slowU / allU)} of sellable stock was slow movers — customers came, but the best sellers were gone`, `${pct(slowU / allU)} hàng còn bán được là hàng chậm bán — khách vào nhưng hàng bán chạy đã hết`)); }
  if (!bad.length && !oos.length) good.push(L('No stock-out on key SKUs during the event', 'Không SKU chủ lực nào hết hàng trong event'));
  if (oos.length) acts.push(L(`Next time: secure ${oos.map(o => o.p).join(', ')} stock 3 weeks before the event (Reorder plan)`, `Lần sau: đảm bảo tồn kho ${oos.map(o => o.p).join(', ')} trước event 3 tuần (Kế hoạch nhập hàng)`));
  if (upl != null && upl < 0.15) acts.push(L('Next time: feature fewer SKUs with a visibly deeper deal, and lift ad budgets on day 1', 'Lần sau: tập trung ít SKU hơn với deal sâu rõ rệt, tăng ngân sách ads ngay ngày đầu'));
  return { st, res, good, bad, acts };
}

// plain-text summary for Zalo / email
function briefText() {
  const R0 = briefRange(), a = period(R0.f, R0.t).a, b = period(R0.pf, R0.pt).a, km = D.kpi && D.kpi.months.includes(R0.ym) ? kpiMonth(R0.ym) : null, sm = skuModel(R0.t);
  const P = k => target(k, R0.f, R0.t), cls = k => sm.rows.filter(r => r.cls === k).map(r => r.part).join(', ') || '—';
  return [`${L('Lignarc · Executive Brief', 'Lignarc · Báo cáo điều hành')} · ${R0.label} (${R0.f}${R0.f !== R0.t ? ' → ' + R0.t : ''}, LA)`,
    `• NMV ${usd(a.net)} (${pct(P('netRev') ? a.net / P('netRev') : null)} plan, ${b.net ? (a.net >= b.net ? '+' : '') + pct(a.net / b.net - 1) : '—'} ${L('vs', 'so với')} ${R0.cmp})`,
    `• Units ${n0(a.units)} · Profit ${usd(a.profit)} · Margin ${pct(a.margin, 1)} · % Mkt fee ${pct(a.mktPct, 1)} · TACoS ${pct(a.tacos, 1)}`,
    km && km.rr ? `• ${L('Month-end forecast', 'Dự phóng cuối tháng')}: NMV ${usd(km.rr.fNmv)} (${pct(km.rr.fNmv / km.plan('netRev'))} plan) · Profit ${usd(km.rr.fProfit)}` : '',
    `• Hero: ${cls('hero')} · Rising: ${cls('rising')} · Margin Drain: ${cls('drain')}`,
    `• ${L('Returns & incidents', 'Hoàn hàng & sự cố')} ${usd(a.returns + a.incidents)}; ${L('disputable', 'khiếu nại được')} ${usd(recoverable().amt)}`, store2.get(noteKey(R0), '') ? `• ${L('Notes', 'Ghi chú')}: ${store2.get(noteKey(R0), '')}` : ''].filter(Boolean).join('\n');
}


// ================= FBA plan (Vestra 3-tier cart, 5C8N): every Amazon FBA cost, price ladder, break-even =================
// Rates: Amazon US 2026 FBA rate card (non-apparel, price ≥ $10, Jan 15 2026 → Jan 14 2027) + 3.5% fuel & logistics surcharge (Apr 17 2026).
const FBA_DEF = { sipp: 0, sku: '5C8N', route: 'direct', fob: 15.9, cont: 7295, cap: 483, usPort: 500, dray: 800, duty: 12.5, lab: 0.15, L: 0, W: 0, H: 0, wt: 0, list: 79.99, disc: 15, cogs: 0, inbound: 2.5, place: 'partial', months: 1.5, retRate: 5, unsell: 30, tacos: 12, coupon: 0, refPromo: 1, peak: 0 };
function fbaTier(L, W, H, wt) {
  const d = [L, W, H].map(Number).sort((a, b) => b - a), g = d[0] + 2 * (d[1] + d[2]), dimW = Math.max(d[0], 0) * Math.max(d[1], 2) * Math.max(d[2], 2) / 139;
  if (d[0] <= 18 && d[1] <= 14 && d[2] <= 8 && wt <= 20) { const sw = Math.ceil(Math.max(wt, d[0] * d[1] * d[2] / 139) * 4) / 4; return { tier: 'Large standard', sw, dimW, g, d }; }
  const sw = Math.ceil(Math.max(wt, dimW));
  if (d[0] <= 37 && d[1] <= 28 && d[2] <= 20 && g <= 130 && sw <= 50) return { tier: 'Small bulky', sw, dimW, g, d };
  if (d[0] <= 59 && d[1] <= 33 && d[2] <= 33 && g <= 130 && sw <= 50) return { tier: 'Large bulky', sw, dimW, g, d };
  return { tier: 'Extra-large', sw, dimW, g, d };
}
function fbaFeeOf(t, peak) {
  const w = t.sw; let f;
  if (t.tier === 'Large standard') f = 6.69 + 0.32 * Math.max(0, w - 3); // approx. ($50+ band)
  else if (t.tier === 'Small bulky') f = 7.55 + 0.38 * Math.max(0, w - 1);
  else if (t.tier === 'Large bulky') f = 9.35 + 0.38 * Math.max(0, w - 1);
  else if (w <= 50) f = 26.33 + 0.38 * Math.max(0, w - 1);
  else if (w <= 70) f = 37.32 + 0.75 * Math.max(0, w - 51);
  else if (w <= 150) f = 51.32 + 0.75 * Math.max(0, w - 71);
  else f = 194.95 + 0.19 * (w - 151);
  return f * (peak ? 1.1 : 1) * 1.035;
}
function placementOf(t, mode) {
  if (mode === 'optimized' || t.tier === 'Extra-large') return 0;
  const w = t.sw, lb = t.tier === 'Large bulky', band = w <= 5 ? 0 : w <= 12 ? 1 : w <= 28 ? 2 : w <= 42 ? 3 : 4;
  const minimal = lb ? [1.55, 2.5, 3.75, 5.15, 6.0] : [1.35, 2.08, 3.12, 4.45, 5.38], partial = lb ? [0.9, 1.23, 1.56, 2.0, 2.37] : [0.83, 1.2, 1.5, 1.94, 2.28];
  return (mode === 'minimal' ? minimal : partial)[band];
}
function fbaUnit(x, t, list, disc) {
  const net = list * (1 - disc / 100), cuft = t.d[0] * t.d[1] * t.d[2] / 1728, mon = +(M.today.slice(5, 7)), rate = mon >= 10 ? 1.40 : 0.56;
  const sippAdj = t.tier === 'Large standard' ? 0 : x.sipp == 1 ? -1.32 : x.sipp == 2 ? 2.07 : 0;
  const ref = net * 0.15 * 1.034 * (x.refPromo ? 1 / 3 : 1), fba = Math.max(0, fbaFeeOf(t, x.peak) + sippAdj), place = placementOf(t, x.place), store = cuft * rate * x.months;
  // returns: processing fee (only above the category threshold and only for products shipping ≥25 units/month), refund-admin fee = min($5, 20% of referral), unsellable share of COGS
  const w = t.sw, retFee = t.tier === 'Extra-large' ? (w <= 50 ? 26.33 + 0.38 * Math.max(0, w - 1) : w <= 70 ? 40.12 + 0.75 * Math.max(0, w - 51) : 52.45 + 0.75 * Math.max(0, w - 71)) : 6.74 + 0.32 * Math.max(0, w - 1);
  const rpf = x.rpf ? retFee : 0, admin = Math.min(5, ref * 0.2), ret = x.retRate / 100 * (rpf + x.unsell / 100 * x.cogs + admin), ads = x.tacos / 100 * net, coup = x.coupon ? 0.025 * net : 0;
  const PL = { optimized: L('Amazon-optimized split', 'chia kho do Amazon chọn'), partial: L('partial split, 2–3 FCs', 'chia 2–3 kho'), minimal: L('minimal split, 1 FC', 'gửi 1 kho') };
  const costs = [['Amazon referral fee', ref, x.refPromo ? L('15% + 3.4% tax, ⅔ refunded (current Amazon promo)', '15% + 3.4% thuế, Amazon đang hoàn ⅔ (ưu đãi hiện tại)') : L('15% + 3.4% tax', '15% + 3.4% thuế')], ['FBA fulfillment fee', fba, L(`${t.tier}, ${t.sw} lb billed${x.peak ? ', peak +10%' : ''}, +3.5% fuel surcharge${sippAdj ? `, SIPP ${sippAdj > 0 ? '+' : '−'}$${Math.abs(sippAdj).toFixed(2)}` : ''}`, `${t.tier}, tính phí ${t.sw} lb${x.peak ? ', cao điểm +10%' : ''}, +3.5% phụ phí nhiên liệu${sippAdj ? `, SIPP ${sippAdj > 0 ? '+' : '−'}$${Math.abs(sippAdj).toFixed(2)}` : ''}`)], ['Inbound to Amazon FC', x.inbound, L('freight CastleGate → Amazon FC', 'vận chuyển CastleGate → kho Amazon')], ['Inbound placement fee', place, t.tier === 'Extra-large' ? L('Extra-large: no placement fee', 'Extra-large: không thu phí này') : PL[x.place] || x.place], ['Monthly storage', store, L(`${nf1.format(cuft)} ft³ × $${rate}/ft³ × ${x.months} mo`, `${nf1.format(cuft)} ft³ × $${rate}/ft³ × ${x.months} tháng`)], ['Returns', ret, L(`${x.retRate}% returned × (${x.rpf ? `$${retFee.toFixed(2)} processing + ` : ''}$${admin.toFixed(2)} refund admin + ${x.unsell}% unsellable)${x.rpf ? '' : ' · processing fee waived under 25 units/month'}`, `${x.retRate}% đơn hoàn × (${x.rpf ? `$${retFee.toFixed(2)} phí xử lý + ` : ''}$${admin.toFixed(2)} phí hoàn tiền + ${x.unsell}% hàng hỏng)${x.rpf ? '' : ' · dưới 25 đơn vị/tháng nên chưa thu phí xử lý'}`)], ['Ads', ads, `TACoS ${x.tacos}%`], ['Coupon fee', coup, x.coupon ? L('2.5% of sales + $5 per coupon', '2.5% doanh số + $5 mỗi coupon') : L('straight price discount, no fee', 'giảm giá trực tiếp, không phí')], ['COGS (landed)', x.cogs, L('FOB + freight + port + duty', 'FOB + cước + cảng + thuế')]];
  const total = sum(costs, c => c[1]); return { net, costs, total, profit: net - total, margin: net ? (net - total) / net : null, fba, cuft };
}
// break-even net price: costs that scale with price (referral, ads, coupon, returns' referral part) vs fixed
function fbaBep(x, t, withCogs) {
  const a = fbaUnit({ ...x, cogs: withCogs ? x.cogs : 0, unsell: withCogs ? x.unsell : 0 }, t, 100, 0), b = fbaUnit({ ...x, cogs: withCogs ? x.cogs : 0, unsell: withCogs ? x.unsell : 0 }, t, 200, 0);
  const slope = (b.total - a.total) / 100, fixed = a.total - slope * 100; return slope < 1 ? fixed / (1 - slope) : null;
}
// Landed cost VN → US: FOB + full-container freight split per unit + US port/customs + drayage + duty (+ MPF 0.3464% & HMF 0.125%) + FNSKU labels
function fbaLanded(x) {
  const cap = Math.max(1, x.cap || 1), duty = x.fob * x.duty / 100, fees = x.fob * 0.004714;
  const rows = [['FOB', x.fob, 'factory price, loaded on board'], ['Ocean freight', x.cont / cap, `$${n0(x.cont)} per 40HC ÷ ${cap} units`], ['US port & customs', x.usPort / cap, `$${n0(x.usPort)} per container`], ['Drayage', x.dray / cap, `$${n0(x.dray)} per container`], ['Import duty', duty, `${x.duty}% of FOB value`], ['MPF + HMF', fees, '0.3464% + 0.125% of FOB value'], ['FNSKU labels', x.route === 'direct' ? x.lab : 0, x.route === 'direct' ? 'Amazon no longer preps/labels FBA units (from Jan 1, 2026)' : 'not needed for CastleGate']];
  return { rows, total: sum(rows, r => r[1]) };
}
function viewFba() {
  const saved = store2.get('lg-fba', {}), x = { ...FBA_DEF, ...saved }, sku = x.sku, lst = ((D.amz && D.amz.listings && D.amz.listings.rows) || []).find(r => r.sku === sku) || {};
  // package size: listing package dims → item dims + 1" → editable default
  const pd = lst.pkgDims, idm = lst.dims;
  { const dd = pd ? pd.slice(0, 3).map(v => Math.round(v * 10) / 10) : idm && idm[0] ? idm.map(v => Math.round((+v || 0) + 1)) : [33, 18, 13]; ['L', 'W', 'H'].forEach((k, i) => { if (!x[k]) x[k] = dd[i] || [33, 18, 13][i]; }); }
  if (!x.wt) x.wt = +lst.pkgWeight || (+lst.weight ? +lst.weight + 2 : 22);
  const LC = fbaLanded(x);
  if (x.route === 'direct') { x.cogs = Math.round(LC.total * 100) / 100; x.inbound = 0; } else if (!x.cogs) x.cogs = Math.round((lastCogsG(sku) || 40.01) * 100) / 100;
  { const mU = sum(M.pieces.filter(p => p.ok && p.part === sku && p.ch === 'amz' && p.date > addDays(M.today, -30)), p => p.qty); if (x.rpf == null) x.rpf = mU >= 25 ? 1 : 0; }
  const t = fbaTier(x.L, x.W, x.H, x.wt), u = fbaUnit(x, t, x.list, x.disc), mcf = (M.A && +M.A.amzMcf) || 20.85;
  const bepFull = fbaBep(x, t, true), bepCash = fbaBep(x, t, false), bepList = bepFull ? bepFull / (1 - x.disc / 100) : null;
  // MCF comparison at the same price: CastleGate Multichannel instead of FBA fee + inbound + placement + Amazon storage; returns not handled
  const mcfCost = u.total - (u.fba + x.inbound + placementOf(t, x.place) + u.costs[4][1]) + mcf * 1.035, mcfProfit = u.net - mcfCost;
  // sales pace and stock
  const pcs = M.pieces.filter(p => p.ok && p.part === sku && p.date > addDays(M.today, -30)), v30 = sum(pcs.filter(p => p.ch === 'amz'), p => p.qty) / 30, vAll = sum(pcs, p => p.qty) / 30;
  const inv = ((D.wf && D.wf.inv) || []).find(r => r[0] === sku) || [], avail = +inv[3] || 0, inc = incoming(sku);
  const inp = (k, l, step = 'any', suf = '', tip = '') => `<label class="fi"${tip ? ` data-tip="${esc(tip)}"` : ''}><span>${l}</span><div><input type="number" step="${step}" data-fba="${k}" value="${x[k]}">${suf ? `<em>${suf}</em>` : ''}</div></label>`;
  const sel = (k, l, opts) => `<label class="fi"><span>${l}</span><div><select data-fba="${k}">${opts.map(([v, n]) => `<option value="${v}"${String(x[k]) === String(v) ? ' selected' : ''}>${n}</option>`).join('')}</select></div></label>`;
  const inputs = `<div class="fba-in">
    <div class="fg"><h4>${L('Route & landed cost', 'Tuyến hàng & giá vốn')}</h4>${sel('route', L('Route', 'Tuyến hàng'), [['direct', L('VN → FBA', 'VN → FBA')], ['cg', L('CastleGate → FBA', 'CastleGate → FBA')]])}${x.route === 'direct' ? inp('fob', L('FOB price', 'Giá FOB'), '0.01', '$', L('Factory price, loaded on board in HCMC', 'Giá nhà máy, đã giao lên tàu tại cảng HCM')) + inp('cont', L('Ocean / 40HC', 'Cước biển / 40HC'), '1', '$', L('Ocean freight for one 40HC, HCMC → US port', 'Cước biển cho 1 container 40HC, HCM → cảng Mỹ')) + inp('cap', L('Units / 40HC', 'Số kệ / 40HC'), '1', L('pcs', 'kệ'), L('How many carts fit in one 40HC', 'Số kệ xếp được trong 1 container 40HC')) + inp('usPort', L('US port & customs', 'Phí cảng & hải quan Mỹ'), '1', '$', L('Terminal handling, customs broker, ISF, bond — per container', 'Phí làm hàng tại cảng, môi giới hải quan, khai ISF, bond — tính cho cả container')) + inp('dray', L('Drayage → FC', 'Kéo container → kho'), '1', '$', L('Truck from the port to the Amazon FC, per container', 'Xe kéo container từ cảng tới kho Amazon, tính cho cả container')) + inp('duty', L('Import duty', 'Thuế nhập khẩu'), '0.1', '%', L('% of FOB value; 12.5% for Vietnam furniture (Dec 2026), confirm with the broker', '% trên giá FOB; nội thất VN đang 12.5% (12/2026), cần broker xác nhận')) + inp('lab', L('Labels / unit', 'Tem / kệ'), '0.01', '$', L('FNSKU label applied at the factory', 'Tem FNSKU dán tại nhà máy')) : ''}</div>
    <div class="fg"><h4>${L('Carton (as shipped to Amazon)', 'Thùng hàng (khi gửi vào kho Amazon)')}</h4>${inp('L', L('Length', 'Dài'), '0.1', 'in', L('Longest side of the carton', 'Cạnh dài nhất của thùng'))}${inp('W', L('Width', 'Rộng'), '0.1', 'in')}${inp('H', L('Height', 'Cao'), '0.1', 'in')}${inp('wt', L('Weight', 'Cân nặng'), '0.1', 'lb', L('Actual weight of the boxed cart', 'Cân nặng thật của kệ đã đóng thùng'))}${sel('sipp', 'SIPP', [[0, L('Unknown', 'Chưa rõ')], [1, L('Certified −$1.32', 'Đạt −$1.32')], [2, L('Not certified +$2.07', 'Không đạt +$2.07')]])}</div>
    <div class="fg"><h4>${L('Price', 'Giá bán')}</h4>${inp('list', L('List price', 'Giá niêm yết'), '0.01', '$')}${inp('disc', L('Discount', 'Mức giảm giá'), '1', '%')}${sel('coupon', L('Discount type', 'Cách giảm giá'), [[0, L('Sale price', 'Giảm trực tiếp')], [1, L('Coupon (2.5% fee)', 'Coupon (phí 2.5%)')]])}${sel('refPromo', L('Referral ⅔ off', 'Giảm ⅔ phí giới thiệu'), [[1, L('Yes (current)', 'Có (hiện tại)')], [0, L('No', 'Không')]])}</div>
    <div class="fg"><h4>${L('Costs', 'Chi phí')}</h4>${x.route === 'direct' ? `<label class="fi"><span>${L('COGS landed', 'Giá vốn về kho')}</span><div><b>${usd(x.cogs, 2)}</b></div></label>` : inp('cogs', L('COGS landed', 'Giá vốn về kho'), '0.01', '$', L('FIFO landed cost of the current stock; 2nd Shipment DDP est. $40.01', 'Giá vốn FIFO của hàng đang có; ước tính 2nd Shipment $40.01')) + inp('inbound', L('Inbound / unit', 'Chuyển kho / kệ'), '0.01', '$', L('Freight from CastleGate NJ to the Amazon FC, per cart', 'Vận chuyển từ CastleGate NJ tới kho Amazon, mỗi kệ'))}${sel('place', L('Placement', 'Cách chia kho'), [['optimized', L('Amazon-optimized ($0, ≥5 cartons/FC)', 'Amazon chọn kho ($0, ≥5 thùng/kho)')], ['partial', L('Partial split (2–3 FCs)', 'Chia 2–3 kho')], ['minimal', L('Minimal split (1 FC)', 'Gửi 1 kho')]])}${inp('months', L('Months in FBA', 'Số tháng nằm kho'), '0.5', L('mo', 'tháng'), L('Average time a cart sits in the Amazon warehouse before it sells', 'Thời gian trung bình 1 kệ nằm kho Amazon trước khi bán'))}</div>
    <div class="fg"><h4>${L('Risk & marketing', 'Rủi ro & marketing')}</h4>${inp('tacos', 'TACoS', '1', '%', L('Ad spend ÷ total revenue', 'Chi quảng cáo ÷ tổng doanh thu'))}${inp('retRate', L('Return rate', 'Tỷ lệ hoàn'), '1', '%', L('% of orders returned', '% số đơn bị trả lại'))}${inp('unsell', L('Unsellable returns', 'Hàng hoàn bị hỏng'), '5', '%', L('% of returned carts that cannot be resold', '% kệ hoàn không bán lại được'))}${sel('peak', L('Season', 'Mùa'), [[0, L('Non-peak', 'Ngoài cao điểm')], [1, L('Peak (Oct 15–Jan 14) ≈ +10%', 'Cao điểm (15/10–14/1) ≈ +10%')]])}</div>
    <button class="view-toggle" data-fbareset>${L('Reset to defaults', 'Về mặc định')}</button></div>`;
  // fee names: Vietnamese first, the English term kept in brackets so the BOD can match Seller Central
  const FN = { 'Amazon referral fee': ['Referral fee', 'Phí giới thiệu (Referral fee)', 'Phí giới thiệu'], 'FBA fulfillment fee': ['FBA fee', 'Phí giao hàng FBA (Fulfillment fee)', 'Phí FBA'], 'Inbound to Amazon FC': ['Inbound', 'Chuyển hàng vào kho Amazon', 'Chuyển kho'], 'Inbound placement fee': ['Placement', 'Phí phân bổ kho (Placement fee)', 'Phân bổ kho'], 'Monthly storage': ['Storage', 'Phí lưu kho (Storage)', 'Lưu kho'], 'Returns': ['Returns', 'Chi phí hoàn hàng (Returns)', 'Hoàn hàng'], 'Ads': ['Ads', 'Quảng cáo (Ads)', 'Quảng cáo'], 'Coupon fee': ['Coupon', 'Phí coupon', 'Coupon'], 'COGS (landed)': ['COGS', 'Giá vốn về kho (COGS)', 'Giá vốn'], 'Professional plan': ['Plan', 'Gói bán hàng Professional', 'Gói bán'], 'FOB': ['FOB', 'Giá FOB', 'FOB'], 'Ocean freight': ['Ocean', 'Cước biển', 'Cước biển'], 'US port & customs': ['Port', 'Phí cảng & hải quan Mỹ', 'Cảng & HQ'], 'Drayage': ['Drayage', 'Kéo container vào kho', 'Kéo cont'], 'Import duty': ['Duty', 'Thuế nhập khẩu', 'Thuế'], 'MPF + HMF': ['MPF+HMF', 'Phí hải quan MPF + HMF', 'MPF+HMF'], 'FNSKU labels': ['Labels', 'Tem FNSKU', 'Tem'] };
  const fn = k => FN[k] ? L(k, FN[k][1]) : k, fnS = k => FN[k] ? L(FN[k][0], FN[k][2]) : k;
  const brk = `<div class="tbl-wrap"><table class="tbl fba-brk"><thead><tr><th>${L('Per cart', 'Mỗi kệ')}</th><th class="num">USD</th><th class="num">% net</th><th>${L('How', 'Cách tính')}</th></tr></thead><tbody><tr class="b"><td>${L('Net price', 'Giá thực nhận')}</td><td class="num">${usd(u.net, 2)}</td><td class="num">100%</td><td></td></tr>${u.costs.filter(([k, v]) => !(k === 'Inbound to Amazon FC' && x.route === 'direct')).map(([k, v, h]) => `<tr><td>${fn(k)}</td><td class="num">${v > 0.005 ? '−' + usd(v, 2) : '—'}</td><td class="num">${pct(u.net ? v / u.net : 0, 1)}</td><td class="sub">${esc(h)}</td></tr>`).join('')}<tr class="b"><td>${L('Profit', 'Lãi / lỗ')}</td><td class="num ${u.profit < 0 ? 'neg' : ''}">${usd(u.profit, 2)}</td><td class="num">${pct(u.margin, 1)}</td><td></td></tr></tbody></table></div>`;
  const LP = [59.99, 64.99, 69.99, 74.99, 79.99, 84.99, 89.99, 99.99], DS = [0, 10, 15, 20, 25, 30];
  const grid = `<div class="tbl-wrap"><table class="tbl fba-grid"><thead><tr><th>${L('List price ↓ / discount →', 'Giá niêm yết ↓ / giảm →')}</th>${DS.map(d => `<th class="num">${d}%</th>`).join('')}</tr></thead><tbody>${LP.map(lp => `<tr><td><b>${usd(lp, 2)}</b></td>${DS.map(d => { const r = fbaUnit(x, t, lp, d), c = r.profit >= 3 ? 'pos' : r.profit >= 0 ? 'even' : 'loss'; return `<td class="num ${c}${lp === x.list && d === x.disc ? ' cur' : ''}" data-tip="${esc(tipRows(`${usd(lp, 2)} − ${d}% = ${usd(r.net, 2)}`, [['Profit / unit', usd(r.profit, 2)], ['Margin', pct(r.margin, 1)], ['FBA fee', usd(r.fba, 2)]]))}">${usd(r.profit, 2)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div><div class="legend"><span><i style="background:var(--good)"></i>${L('≥ $3 profit', 'lãi ≥ $3')}</span><span><i style="background:var(--warn)"></i>${L('$0–3 (break-even zone)', '$0–3 (vùng hòa vốn)')}</span><span><i style="background:var(--crit)"></i>${L('loss', 'lỗ')}</span><span>${L('outlined = current inputs', 'ô viền = thông số đang chọn')}</span></div>`;
  // pushing the stock: clearance plan
  const stock = avail + inc.q, pace = Math.max(v30, 0.1), days = stock / pace;
  const best = (() => { let b = null; for (const lp of LP) for (const d of DS) { const r = fbaUnit(x, t, lp, d); if (r.profit >= 0 && (!b || r.net < b.net)) b = { lp, d, ...r }; } return b; })();
  const plan = [
    L(`<b>Size decides everything.</b> At ${t.d.map(v => nf1.format(v)).join(' × ')} in the cart bills as <b>${t.sw} lb</b> (${t.tier}) → FBA fee ${usd(u.fba, 2)}/unit. ${u.fba > mcf * 1.035 ? `That is <b>${usd(u.fba - mcf * 1.035, 2)} more than Multichannel</b> — FBA only pays off through Prime conversion, Buy Box and Amazon-handled returns.` : `That is ${usd(mcf * 1.035 - u.fba, 2)} cheaper than Multichannel per unit, plus Amazon handles returns.`} Measure the real carton: every inch off the longest side or 1 lb of dim weight moves the fee.`, `<b>Kích thước quyết định tất cả.</b> Với kiện ${t.d.map(v => nf1.format(v)).join(' × ')} in, kệ bị tính <b>${t.sw} lb</b> (${t.tier}) → phí FBA ${usd(u.fba, 2)}/unit. ${u.fba > mcf * 1.035 ? `Cao hơn Multichannel <b>${usd(u.fba - mcf * 1.035, 2)}</b> — FBA chỉ có lợi nhờ huy hiệu Prime (tăng chuyển đổi), Buy Box và Amazon tự xử lý hoàn hàng.` : `Rẻ hơn Multichannel ${usd(mcf * 1.035 - u.fba, 2)}/unit, lại được Amazon xử lý hoàn hàng.`} Cần đo đúng kích thước thùng: giảm 1 inch cạnh dài nhất hoặc 1 lb trọng lượng quy đổi đều làm phí thay đổi.`),
    bepFull ? L(`<b>Break-even:</b> net price ${usd(bepFull, 2)} (list ${usd(bepList, 2)} at ${x.disc}% off). Cash floor for clearance (COGS already paid): ${usd(bepCash, 2)} net — below that every sale loses cash.`, `<b>Hòa vốn:</b> giá thực nhận ${usd(bepFull, 2)} (niêm yết ${usd(bepList, 2)} khi giảm ${x.disc}%). Sàn giá xả hàng (COGS đã chi): ${usd(bepCash, 2)} — thấp hơn mức này mỗi đơn đều mất tiền mặt.`) : '',
    best ? L(`<b>Lowest price that still breaks even:</b> ${usd(best.lp, 2)} with ${best.d}% off (net ${usd(best.net, 2)}, ${usd(best.profit, 2)}/unit). Use this as the event / Lightning-deal price; keep the everyday price one step above it.`, `<b>Giá thấp nhất vẫn hòa vốn:</b> ${usd(best.lp, 2)} giảm ${best.d}% (thực nhận ${usd(best.net, 2)}, ${usd(best.profit, 2)}/unit). Dùng làm giá event / Lightning deal; giá hằng ngày đặt cao hơn một nấc.`) : L('<b>No price on the ladder breaks even</b> with these inputs — reduce the carton size, TACoS or inbound cost first.', '<b>Không mức giá nào trong bảng hòa vốn</b> với thông số này — cần giảm kích thước thùng, TACoS hoặc phí inbound trước.'),
    L(`<b>Stock to push:</b> ${n0(avail)} at CastleGate + ${n0(inc.q)} on the water (ETA ${inc.eta ? dV(inc.eta) : '—'}) = ${n0(stock)} units. At the current Amazon pace (${nf1.format(v30 * 30)}/month) that is ~${n0(days)} days of sales. Send the first FBA shipment as a test of ~${n0(Math.max(20, Math.round(pace * 30)))} units (one month), keep the rest at CastleGate for Wayfair, and switch the Amazon offer to FBA once it is received.`, `<b>Hàng cần đẩy:</b> ${n0(avail)} ở CastleGate + ${n0(inc.q)} đang về (ETA ${inc.eta ? dV(inc.eta) : '—'}) = ${n0(stock)} units. Với tốc độ Amazon hiện tại (${nf1.format(v30 * 30)}/tháng) cần khoảng ${n0(days)} ngày. Gửi lô FBA đầu tiên dạng thử ~${n0(Math.max(20, Math.round(pace * 30)))} units (đủ 1 tháng), phần còn lại giữ ở CastleGate cho Wayfair, chuyển offer Amazon sang FBA khi Amazon nhận hàng.`),
    L('<b>Steps:</b> 1) measure and weigh one boxed cart (update the inputs); 2) Seller Central › Revenue Calculator with the ASIN to confirm the fee; 3) convert the offer to FBA, create a Send-to-Amazon shipment (Amazon-optimized split if ≥5 cartons per FC, else partial); 4) book freight from CastleGate NJ or ship the next container straight to the FC; 5) set the event price from the ladder and a smaller everyday discount.', '<b>Các bước:</b> 1) đo và cân 1 thùng kệ thật (cập nhật thông số); 2) Seller Central › Revenue Calculator với ASIN để xác nhận phí; 3) chuyển offer sang FBA, tạo lô Send-to-Amazon (chọn Amazon-optimized nếu ≥5 thùng/kho, nếu không thì partial); 4) book vận chuyển từ CastleGate NJ hoặc cho container kế tiếp đi thẳng vào kho Amazon; 5) đặt giá event theo bảng giá, giá hằng ngày giảm ít hơn.'),
  ].filter(Boolean);
  // ---- charts & explainers
  const U2 = v => usd(v, 2), C = SER(), mcfFee = mcf * 1.035, verdict = u.profit >= 3 ? 'good' : u.profit >= 0 ? 'even' : 'loss';
  const wf = waterfall([{ label: L('Net price', 'Giá thực nhận'), v: u.net, kind: 'total' }, ...u.costs.filter(c => c[1] > 0.005).map(c => ({ label: fnS(c[0]), v: c[1], share: u.net ? c[1] / u.net : 0 })), { label: L('Profit', 'Lãi/lỗ'), v: u.profit, kind: 'total' }], { h: 300, w: CW('full'), fmt: U2 });
  const LCC = [C[0], C[1], C[2], C[3], C[4], cssv('--muted'), cssv('--muted')], lcDonut = x.route === 'direct' ? `<div class="lc-total"><b>${U2(LC.total)}</b><span>${L('per cart, landed at Amazon', 'mỗi kệ, về tới kho Amazon')}</span></div><div class="lc-bar">${LC.rows.map((r, i) => r[1] > 0 ? `<i style="width:${r[1] / LC.total * 100}%;background:${LCC[i]}" data-tip="${esc(tipRows(fn(r[0]), [['USD', U2(r[1])], [L('Share', 'Tỷ trọng'), pct(r[1] / LC.total, 1)]]))}">${r[1] / LC.total >= 0.1 ? esc(fnS(r[0])) : ''}</i>` : '').join('')}</div>` : `<div class="empty">${L(`Existing CastleGate stock: COGS ${U2(x.cogs)} + ${U2(x.inbound)} to move into FBA`, `Hàng đang ở CastleGate: giá vốn ${U2(x.cogs)} + ${U2(x.inbound)} chuyển vào FBA`)}</div>`;
  // fee cliff: FBA fee as the carton gets thicker (same length, width, weight)
  const HS = []; for (let h = 4; h <= 18; h++) HS.push(h);
  const cliff = lines(HS.map(h => h + ' in'), [{ name: L('FBA fee / unit', 'Phí FBA / kệ'), vals: HS.map(h => +fbaFeeOf(fbaTier(t.d[0], t.d[1], h, x.wt), x.peak).toFixed(2)), color: C[0] }, { name: L('Multichannel (CastleGate) / unit', 'Multichannel (CastleGate) / kệ'), vals: HS.map(() => +mcfFee.toFixed(2)), color: C[2], dash: true }], { fmt: U2, h: 260, w: CW('half'), area: false });
  // profit as price moves
  // price map: where the net price sits between the clearance floor and break-even
  const bepNoAds = fbaBep({ ...x, tacos: 0 }, t, true), pts = [bepCash, bepNoAds, bepFull, u.net].filter(v => v != null);
  const lo = Math.floor((Math.min(...pts) - 10) / 10) * 10, hi = Math.ceil((Math.max(...pts) + 10) / 10) * 10, P = v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100));
  const zone = (a, b, cls) => `<i class="pm-z ${cls}" style="left:${P(a)}%;width:${Math.max(0, P(b) - P(a))}%"></i>`;
  const mark = (v, lbl, cls, up) => `<div class="pm-m ${cls}${up ? ' up' : ''}" style="left:${P(v)}%"><b>${U2(v)}</b><span>${lbl}</span></div>`;
  const ticks = []; for (let v = lo; v <= hi; v += (hi - lo > 80 ? 20 : 10)) ticks.push(`<em style="left:${P(v)}%">$${v}</em>`);
  const curve = `<div class="pmap"><div class="pm-track">${zone(lo, bepCash, 'red')}${zone(bepCash, bepFull, 'amber')}${zone(bepFull, hi, 'green')}${mark(u.net, L('Today', 'Giá hiện tại'), 'now', true)}${mark(bepFull, L('Break-even', 'Hòa vốn'), 'bep')}${mark(bepCash, L('Cash floor', 'Sàn tiền mặt'), 'floor')}</div><div class="pm-ticks">${ticks.join('')}</div></div>
    <div class="pm-legend">
      <div><i class="red"></i><p><b>${L(`Below ${U2(bepCash)}`, `Dưới ${U2(bepCash)}`)}</b> — ${L('each sale does not even cover Amazon fees and ads: we pay money on top of losing the cart.', 'mỗi đơn bán ra không đủ trả phí Amazon và quảng cáo: mất kệ mà còn bù thêm tiền.')}</p></div>
      <div><i class="amber"></i><p><b>${U2(bepCash)} – ${U2(bepFull)}</b> — ${L('Amazon fees are covered and part of the purchase cost comes back, but each cart is still a loss. Only for clearing stock already bought.', 'đủ trả phí Amazon và thu về một phần tiền hàng, nhưng mỗi kệ vẫn lỗ. Chỉ dùng để xả hàng đã nhập.')}</p></div>
      <div><i class="green"></i><p><b>${L(`From ${U2(bepFull)}`, `Từ ${U2(bepFull)}`)}</b> — ${L('profit after every cost, including the purchase cost.', 'có lãi sau khi trừ mọi chi phí, kể cả tiền hàng.')}</p></div>
      <p class="sub">${L(`Prices are net (after discount). Pausing ads lowers break-even to ${U2(bepNoAds)}.`, `Giá ở đây là giá thực nhận (sau giảm giá). Tắt quảng cáo thì điểm hòa vốn giảm còn ${U2(bepNoAds)}.`)}</p>
    </div>`;
  // where the carton jumps to Extra-large
  const xlH = HS.find(h => fbaTier(t.d[0], t.d[1], h, x.wt).tier === 'Extra-large');
  // ---- Amazon Revenue Calculator check (Seller Central, 15/12/2026, ASIN B0HJQQ3MY4, carton 33.46 × 18.7 × 13.78 in, 22 lb, Extra-large)
  // FBA fee: $50.85 now (holiday peak until 14/1/2027) → $36.09 from 15/1/2027. Referral 15% with ⅔ refunded, tax on fees ≈ 10% of the net fee,
  // Buy X Get Y performance fee 2% of price (+10% tax), storage $2.79 (1 month, Jan–Sep). No ads, no returns — same as Amazon's calculator.
  const RC = { fbaNow: 50.85, fba27: 36.09, store: 2.79, promo: 0.02 };
  const rcRun = (fbaFee, P, withAds, mode) => { const stor = mode === 'mcf' ? (M.cgFee ? +M.cgFee(sku) || 0 : 0) : RC.store; const ref = P * 0.15, disc = x.refPromo ? ref * 2 / 3 : 0, tax = (ref - disc) * 0.1, promo = P * RC.promo * 1.1, ads = withAds ? P * x.tacos / 100 : 0;
    const parts = [['cogs', L('COGS', 'Giá vốn'), x.cogs], ['fba', mode === 'mcf' ? L('Multichannel fee', 'Phí Multichannel') : L('FBA fee', 'Phí FBA'), fbaFee], ['ref', L('Referral (net) + tax', 'Phí giới thiệu (sau hoàn) + thuế'), ref - disc + tax], ['store', mode === 'mcf' ? L('CastleGate storage', 'Lưu kho CastleGate') : L('Storage', 'Lưu kho'), stor], ['promo', L('Buy X Get Y fee', 'Phí Buy X Get Y'), promo]];
    if (withAds) parts.push(['ads', L(`Ads ${x.tacos}%`, `Quảng cáo ${x.tacos}%`), ads]);
    const cost = sum(parts, p => p[2]), slope = 1 - 0.15 + (x.refPromo ? 0.1 : 0) - (x.refPromo ? 0.005 : 0.015) - RC.promo * 1.1 - (withAds ? x.tacos / 100 : 0);
    return { parts, cost, profit: P - cost, bep: slope > 0 ? (x.cogs + fbaFee + stor) / slope : null }; };
  const rcScen = [[L('Multichannel from CastleGate (today)', 'Multichannel từ CastleGate (đang làm)'), mcfFee, 'mcf'], [L('FBA now (peak, until 14/1/2027)', 'FBA hiện tại (cao điểm, đến 14/1/2027)'), RC.fbaNow, 'fba'], [L('FBA from 15/1/2027', 'FBA từ 15/1/2027'), RC.fba27, 'fba']].map(([lbl, f, mode]) => ({ lbl, f, mode, a: rcRun(f, u.net, false, mode), b: rcRun(f, u.net, true, mode) }));
  const rcMax = Math.max(u.net, ...rcScen.map(s => s.b.cost)) * 1.04, RW = v => (v / rcMax * 100).toFixed(2) + '%';
  const RCOL = { cogs: C[0], fba: C[1], ref: C[2], store: C[3], promo: C[4], ads: cssv('--muted') };
  const rcBar = (r, P) => `<div class="rc-bar"><div class="rc-stack">${r.parts.map(([k, lbl, v]) => `<i class="${k}" style="width:${RW(v)};background:${RCOL[k]}" data-tip="${esc(tipRows(lbl, [['USD', usd(v, 2)], [L('% of price', '% giá bán'), pct(v / P, 1)]]))}">${v / rcMax >= 0.09 ? esc(lbl.split(' (')[0]) + ' ' + usd(v, 0) : ''}</i>`).join('')}</div><b class="rc-price" style="left:${RW(P)}"><span>${L('Price', 'Giá')} ${usd(P, 2)}</span></b>${r.cost > P ? `<em class="rc-loss" style="left:${RW(P)};width:${RW(r.cost - P)}"></em>` : ''}</div>`;
  const daysTo27 = Math.max(0, Math.round((new Date('2027-01-15T00:00:00') - new Date(M.today + 'T00:00:00')) / 864e5));
  const rcCard = `<div class="rc-grid">${rcScen.map((s, i) => `<div class="rc-col ${s.mode === 'mcf' ? 'mcf' : i === 2 ? 'later' : ''}"><div class="rc-head"><h4>${s.lbl}</h4><span class="pill ${s.a.profit >= 0 ? 'good' : 'crit'}"><i></i>${s.mode === 'mcf' ? L('Ship fee', 'Phí giao') : L('FBA fee', 'Phí FBA')} ${usd(s.f, 2)}</span></div>
      <div class="rc-row"><div class="rc-lbl"><span>${L('Without ads (as Amazon calculates)', 'Chưa tính quảng cáo (như Amazon tính)')}</span><b class="${s.a.profit < 0 ? 'neg' : 'pos'}">${usd(s.a.profit, 2)}</b></div>${rcBar(s.a, u.net)}</div>
      <div class="rc-row"><div class="rc-lbl"><span>${L(`With ads (TACoS ${x.tacos}%)`, `Có quảng cáo (TACoS ${x.tacos}%)`)}</span><b class="${s.b.profit < 0 ? 'neg' : 'pos'}">${usd(s.b.profit, 2)}</b></div>${rcBar(s.b, u.net)}</div>
      <div class="rc-bep"><div><span>${L('Break-even, no ads', 'Hòa vốn, chưa QC')}</span><b>${s.a.bep ? usd(s.a.bep, 2) : '—'}</b></div><div><span>${L('Break-even, with ads', 'Hòa vốn, có QC')}</span><b>${s.b.bep ? usd(s.b.bep, 2) : '—'}</b></div></div>${i ? `<p class="rc-diff ${s.a.profit >= rcScen[0].a.profit ? 'up' : 'down'}">${s.a.profit >= rcScen[0].a.profit ? L(`${usd(s.a.profit - rcScen[0].a.profit, 2)} per cart better than Multichannel`, `Lời hơn Multichannel ${usd(s.a.profit - rcScen[0].a.profit, 2)}/kệ`) : L(`${usd(rcScen[0].a.profit - s.a.profit, 2)} per cart worse than Multichannel`, `Lỗ hơn Multichannel ${usd(rcScen[0].a.profit - s.a.profit, 2)}/kệ`)}</p>` : ''}<ul class="rc-qual">${(s.mode === 'mcf' ? [['−', L('No Prime badge, 3–7 day delivery', 'Không có huy hiệu Prime, giao 3–7 ngày')], ['−', L('Returns not handled: customer returns come back to us', 'Không xử lý hoàn hàng: khách trả về phải tự lo')], ['+', L('No Amazon storage or placement fees; stock shared with Wayfair', 'Không mất phí lưu kho/phân bổ kho Amazon; dùng chung tồn với Wayfair')]] : [['+', L('Prime badge, 1–2 day delivery, better Buy Box chance', 'Có huy hiệu Prime, giao 1–2 ngày, dễ thắng Buy Box')], ['+', L('Amazon receives and handles returns', 'Amazon tự nhận và xử lý hàng hoàn')], ['−', L('Stock must be split from CastleGate; Amazon storage applies', 'Phải tách tồn khỏi CastleGate; chịu phí lưu kho Amazon')]]).map(([t2, d]) => `<li class="${t2 === '+' ? 'p' : 'm'}">${d}</li>`).join('')}</ul></div>`).join('')}</div>
    <div class="rc-legend">${Object.entries({ cogs: L('COGS', 'Giá vốn'), fba: L('FBA / Multichannel fee', 'Phí FBA / Multichannel'), ref: L('Referral (net) + tax', 'Phí giới thiệu + thuế'), store: L('Storage', 'Lưu kho'), promo: 'Buy X Get Y', ads: L('Ads', 'Quảng cáo') }).map(([k, l]) => `<span><i style="background:${RCOL[k]}"></i>${l}</span>`).join('')}<span><i class="rc-lossdot"></i>${L('Loss: costs beyond the price line', 'Lỗ: phần chi phí vượt vạch giá')}</span></div>
    <p class="rc-note">${L(`From Amazon’s Revenue Calculator (Seller Central, Dec 15, 2026) for ASIN B0HJQQ3MY4: carton 33.46 × 18.7 × 13.78 in, 22 lb, Extra-large. The FBA fee drops ${usd(RC.fbaNow - RC.fba27, 2)} per cart on Jan 15, 2027 (in ${daysTo27} days). At ${usd(u.net, 2)} Amazon showed −$26.80 now and −$12.04 from Jan 15; it breaks even around $96.99 now and $80.99 from Jan 15 (no ads). Matches Seller Central within ~$0.6. Multichannel fee ${usd(mcf, 2)} + 3.5% surcharge is the dashboard estimate (to be replaced by an actual CastleGate invoice); CastleGate storage from the dashboard’s CastleGate rate.`, `Lấy từ Revenue Calculator của Amazon (Seller Central, 15/12/2026) cho ASIN B0HJQQ3MY4: thùng 33.46 × 18.7 × 13.78 in, 22 lb, hạng Extra-large. Phí FBA giảm ${usd(RC.fbaNow - RC.fba27, 2)}/kệ từ 15/1/2027 (còn ${daysTo27} ngày). Ở giá $67.99 Amazon tính lỗ $26.80 (hiện tại) và lỗ $12.04 (từ 15/1); hòa vốn quanh $96.99 (hiện tại) và $80.99 (từ 15/1), chưa tính quảng cáo. Sai lệch so với Seller Central khoảng ±$0.6. Phí Multichannel ${usd(mcf, 2)} + 3.5% phụ phí là mức ước tính hiện dùng trên dashboard (sẽ thay khi có hóa đơn CastleGate thật); lưu kho CastleGate lấy theo biểu phí CastleGate trên dashboard.`)}</p>`;
  const pill = (k, v, s2, cls = '') => `<div class="fba-pill ${cls}"><span>${k}</span><b>${v}</b>${s2 ? `<small>${s2}</small>` : ''}</div>`;
  const hero = `<section class="card glass fba-hero v-${verdict}"><div class="fh-main"><span class="fh-lbl">${L('Profit per cart sold via FBA', 'Lãi mỗi kệ bán qua FBA')}</span><b class="fh-num">${U2(u.profit)}</b><span class="fh-sub">${L(`at ${U2(x.list)} − ${x.disc}% = ${U2(u.net)} net · margin ${pct(u.margin, 1)}`, `ở giá ${U2(x.list)} − ${x.disc}% = ${U2(u.net)} thực nhận · biên ${pct(u.margin, 1)}`)}</span>
    <p class="fh-verdict">${verdict === 'loss' ? L(`<b>Not break-even.</b> Needs ${U2(bepFull)} net (list ${U2(bepList)} at ${x.disc}% off). Below ${U2(bepCash)} net every sale also loses cash.`, `<b>Chưa hòa vốn.</b> Cần ${U2(bepFull)} thực nhận (niêm yết ${U2(bepList)} khi giảm ${x.disc}%). Dưới ${U2(bepCash)} thực nhận thì mỗi đơn còn mất tiền mặt.`) : L(`<b>Break-even or better.</b> Break-even net ${U2(bepFull)}; room of ${U2(u.net - bepFull)} per cart.`, `<b>Đã hòa vốn trở lên.</b> Giá hòa vốn ${U2(bepFull)}; còn dư ${U2(u.net - bepFull)} mỗi kệ.`)}</p></div>
    <div class="fh-pills">${pill(L('Break-even (net)', 'Hòa vốn (thực nhận)'), bepFull ? U2(bepFull) : '—', L(`list ${bepList ? U2(bepList) : '—'} at ${x.disc}% off`, `niêm yết ${bepList ? U2(bepList) : '—'} khi giảm ${x.disc}%`))}${pill(L('Clearance floor', 'Sàn giá xả hàng'), bepCash ? U2(bepCash) : '—', L('COGS already paid', 'khi giá vốn đã chi'))}${pill(L('Size tier', 'Hạng size'), esc(t.tier), `${t.d.map(v => nf1.format(v)).join('×')} in · ${t.sw} lb ${L('billed', 'tính phí')}`, t.tier === 'Extra-large' ? 'warn' : '')}${pill(L('FBA fee', 'Phí FBA'), U2(u.fba), L(`Multichannel ${U2(mcfFee)}`, `Multichannel ${U2(mcfFee)}`), u.fba > mcfFee ? 'warn' : 'ok')}${pill(L('COGS landed', 'Giá vốn về kho'), U2(x.cogs), x.route === 'direct' ? L('new container VN → FBA', 'container mới VN → FBA') : L('CastleGate stock', 'hàng CastleGate'))}${pill(L('Profit via Multichannel', 'Lãi qua Multichannel'), U2(mcfProfit), L('same price, no returns handling', 'cùng giá, không xử lý hoàn'))}</div></section>`;
  // explainer: every fee, what it is, how it hits this cart, source
  const src = (t2, url) => `<a href="${url}" target="_blank" rel="noopener">${t2}</a>`;
  const blk = (what, how, here, cut) => `<dl class="fx"><dt>${L('What it is', 'Là gì')}</dt><dd>${what}</dd><dt>${L('How it is charged', 'Tính thế nào')}</dt><dd>${how}</dd><dt>${L('For this cart', 'Áp vào kệ này')}</dt><dd>${here}</dd>${cut ? `<dt>${L('How to lower it', 'Cách giảm')}</dt><dd>${cut}</dd>` : ''}</dl>`;
  const refFull = u.net * 0.155, sippTxt = x.sipp == 1 ? L('certified', 'đã chứng nhận') : x.sipp == 2 ? L('not certified', 'chưa chứng nhận') : L('unknown — base rate used', 'chưa rõ — đang dùng biểu phí gốc');
  const FEES = [
    ['Amazon referral fee', u.costs[0][1], blk(
      L('Amazon’s sales commission for listing and selling on its marketplace.', 'Hoa hồng Amazon thu khi bán hàng trên sàn — giống phí sàn trên Shopee/Wayfair. Thu cho mọi đơn, dù bán FBA hay tự giao.'),
      L('Furniture: 15% of the sale price (item + shipping, excluding sales tax) up to $200, 10% above $200. Lignarc also pays ~3.4% tax on the fee. Amazon is currently refunding ⅔ of it (“Commission Promo” in Finances).', 'Ngành Furniture: 15% trên giá bán (giá hàng + phí ship, không gồm thuế bán hàng) cho phần đến $200, 10% cho phần trên $200. Tài khoản Lignarc chịu thêm ~3.4% thuế trên phí này. Hiện Amazon đang hoàn lại ⅔ phí (dòng “Commission Promo” trong Finances), nên thực trả chỉ ~5.2% giá bán.'),
      L(`${usd(u.costs[0][1], 2)} per cart at ${usd(u.net, 2)}. Without the ⅔ refund: ${usd(refFull, 2)} (+${usd(refFull - u.costs[0][1], 2)}).`, `${usd(u.costs[0][1], 2)}/kệ ở giá ${usd(u.net, 2)}. Nếu Amazon dừng hoàn ⅔: ${usd(refFull, 2)}/kệ (tăng ${usd(refFull - u.costs[0][1], 2)}). Đây là rủi ro lớn nhất về phí vì không biết khi nào ưu đãi kết thúc.`),
      L('Cannot be negotiated; it only falls when the price falls.', 'Không thương lượng được; chỉ giảm khi giá bán giảm.')), src('Amazon Seller Central', 'https://sellercentral.amazon.com/gp/help/external/200735910')],
    ['FBA fulfillment fee', u.fba, blk(
      L('What Amazon charges to pick, pack and deliver each unit from its warehouse, plus customer service. Buys the Prime badge and fast delivery.', 'Tiền Amazon thu để lấy hàng khỏi kệ kho, đóng gói, giao tới khách và chăm sóc khách hàng cho mỗi kệ bán ra. Đổi lại, sản phẩm có huy hiệu Prime, giao 1–2 ngày và tăng khả năng thắng Buy Box.'),
      L('Set by the size tier and the billed weight = the greater of actual weight and dimensional weight (L × W × H ÷ 139). Small bulky $7.55 + $0.38/lb above 1 lb; Large bulky $9.35 + $0.38/lb; Extra-large from $26.33 (≤50 lb) or $37.32 + $0.75/lb above 51 lb. +3.5% fuel & logistics surcharge since Apr 17, 2026. Peak season Oct 15–Jan 14 costs more (≈ +10% assumed). SIPP: certified −$1.32, not certified +$2.07 average packaging fee.', 'Phụ thuộc 2 yếu tố: (1) hạng size của thùng, (2) cân nặng tính phí = số lớn hơn giữa cân nặng thật và cân nặng quy đổi (Dài × Rộng × Cao ÷ 139). Biểu phí: Small bulky $7.55 + $0.38 cho mỗi lb trên 1 lb; Large bulky $9.35 + $0.38/lb; Extra-large từ $26.33 (≤ 50 lb) hoặc $37.32 + $0.75/lb trên 51 lb. Cộng 3.5% phụ phí nhiên liệu từ 17/4/2026. Mùa cao điểm 15/10–14/1 cao hơn (đang giả định +10%). Cộng/trừ theo SIPP: đã chứng nhận −$1.32, chưa chứng nhận +$2.07 phí đóng gói trung bình.'),
      L(`Carton ${t.d.map(v => nf1.format(v)).join(' × ')} in → dimensional weight ${n0(t.dimW)} lb, billed ${t.sw} lb, tier ${t.tier} → ${usd(u.fba, 2)} per cart (SIPP: ${sippTxt}). Multichannel from CastleGate: ${usd(mcfFee, 2)}.`, `Thùng ${t.d.map(v => nf1.format(v)).join(' × ')} in → cân nặng quy đổi ${n0(t.dimW)} lb, tính phí ${t.sw} lb, hạng ${t.tier} → ${usd(u.fba, 2)}/kệ (SIPP: ${sippTxt}). So sánh: giao Multichannel từ CastleGate ${usd(mcfFee, 2)}/kệ.`),
      L('Make the carton thinner so dimensional weight stays under 50 lb (Small bulky); get SIPP certified.', 'Đóng thùng mỏng hơn để cân nặng quy đổi dưới 50 lb (giữ hạng Small bulky) — đây là đòn bẩy lớn nhất; đăng ký chứng nhận SIPP để được giảm $1.32 và tránh phụ phí $2.07.')), src('AMZ Prep', 'https://amzprep.com/amazon-fba-fees/') + ' · ' + src('eFulfillment', 'https://www.efulfillmentservice.com/2026/04/amazon-2026-fba-fee-changes-what-sellers-need-to-know/') + ' · ' + src('SellerSprite (SIPP)', 'https://www.sellersprite.com/en/blog/amazon-sipp-programme-2026')],
    ['Inbound placement fee', placementOf(t, x.place), blk(
      L('A fee for sending all units to fewer warehouses than Amazon wants; Amazon then moves the stock around the US itself.', 'Phí Amazon thu khi mình gửi hàng vào ít kho hơn Amazon muốn. Amazon muốn hàng rải ở nhiều kho khắp nước Mỹ để giao nhanh; nếu mình chỉ gửi 1–3 kho, Amazon tự chuyển hàng đi và thu phí này.'),
      L('Chosen when creating the shipment. Amazon-optimized split: $0 but needs ≥5 identical cartons per warehouse. Partial split (2–3 warehouses, bulky only): ~$0.8–3.5 per unit. Minimal split (1 warehouse): up to $6.50. Extra-large: no fee.', 'Chọn khi tạo lô gửi hàng trong Seller Central. Amazon chọn kho: $0 nhưng mỗi kho phải nhận ≥ 5 thùng giống nhau. Chia 2–3 kho (chỉ cho hàng bulky): ~$0.8–3.5/kệ. Gửi 1 kho: tới $6.50/kệ. Hàng Extra-large không thu phí này.'),
      L(`${usd(placementOf(t, x.place), 2)} per cart with the current choice.`, `${usd(placementOf(t, x.place), 2)}/kệ với cách chia kho đang chọn.`),
      L('Send enough cartons to use the Amazon-optimized split.', 'Gửi đủ số thùng để chọn phương án Amazon chọn kho ($0).')), src('AMZ Prep', 'https://amzprep.com/amazon-fba-fees/')],
    ['Monthly storage', u.costs[4][1], blk(
      L('Rent for the space the cart takes in the Amazon warehouse.', 'Tiền thuê chỗ trong kho Amazon cho mỗi kệ, tính theo thể tích thùng và số tháng hàng nằm kho.'),
      L('Carton volume (ft³) × $0.56 per ft³ per month in Jan–Sep, $1.40 in Oct–Dec. Utilization surcharge until Jan 31, 2027; aged-inventory surcharge from day 181.', 'Thể tích thùng (ft³) × $0.56/ft³/tháng từ tháng 1–9, × $1.40/ft³/tháng từ tháng 10–12. Thêm phụ phí mức sử dụng kho (đến 31/1/2027) và phụ phí hàng tồn lâu từ ngày thứ 181.'),
      L(`${nf1.format(u.cuft)} ft³ × ${x.months} months → ${usd(u.costs[4][1], 2)} per cart.`, `Thùng ${nf1.format(u.cuft)} ft³ × ${x.months} tháng → ${usd(u.costs[4][1], 2)}/kệ.`),
      L('Send small waves (about one month of sales); avoid Oct–Dec stockpiles.', 'Gửi từng đợt nhỏ (khoảng 1 tháng hàng bán), tránh dồn hàng vào kho tháng 10–12.')), src('AMZ Prep', 'https://amzprep.com/amazon-fba-fees/')],
    ['Returns', u.costs[5][1], blk(
      L('What a returned order costs us. Amazon receives and inspects the return; Multichannel from CastleGate cannot.', 'Chi phí mất đi khi khách trả hàng. Với FBA, Amazon tự nhận hàng hoàn, kiểm tra và đưa lại vào kho nếu còn bán được — Multichannel qua CastleGate không làm được việc này.'),
      L('Refund-admin fee = the smaller of $5 or 20% of the referral fee; returns-processing fee ($6.74 + $0.32/lb for bulky) only when the return rate is above the category threshold and the product ships ≥25 units a month; plus carts that cannot be resold.', 'Gồm 3 phần: (1) phí quản lý hoàn tiền = số nhỏ hơn giữa $5 và 20% phí giới thiệu; (2) phí xử lý hoàn hàng ($6.74 + $0.32/lb cho hàng bulky) — chỉ thu khi tỷ lệ hoàn vượt ngưỡng của ngành VÀ sản phẩm bán từ 25 đơn vị/tháng; (3) giá vốn của kệ hoàn bị hỏng, không bán lại được.'),
      L(`${x.retRate}% returned, ${x.unsell}% of those unsellable → ${usd(u.costs[5][1], 2)} per cart${x.rpf ? '' : '; processing fee not charged (under 25 units/month)'}.`, `Giả định ${x.retRate}% đơn bị hoàn, ${x.unsell}% số đó hỏng → ${usd(u.costs[5][1], 2)}/kệ${x.rpf ? '' : '; chưa tính phí xử lý vì kệ bán dưới 25 đơn vị/tháng'}.`),
      L('Clear assembly guide and sturdy packing reduce damage returns.', 'Hướng dẫn lắp ráp rõ ràng và đóng gói chắc chắn để giảm hoàn vì hỏng/khó lắp.')), src('Amazon Seller Forums', 'https://sellercentral.amazon.com/seller-forums/discussions/t/4ba71c53-681d-49e8-ab4d-5a533b0072af') + ' · ' + src('sellerboard', 'https://blog.sellerboard.com/?p=3764')],
    ['Ads', u.costs[6][1], blk(
      L('Sponsored Products/Brands spend that brings traffic to the listing.', 'Tiền chạy quảng cáo Sponsored Products/Brands để đưa khách vào listing. Không phải phí bắt buộc nhưng gần như cần thiết để có đơn.'),
      L('Measured as TACoS = ad spend ÷ total revenue (organic + ads).', 'Đo bằng TACoS = chi quảng cáo ÷ tổng doanh thu (cả đơn tự nhiên lẫn đơn từ quảng cáo).'),
      L(`TACoS ${x.tacos}% → ${usd(u.costs[6][1], 2)} per cart.`, `TACoS ${x.tacos}% → ${usd(u.costs[6][1], 2)}/kệ.`),
      L('The biggest lever we control: pausing ads lowers break-even sharply.', 'Đòn bẩy lớn nhất mình tự kiểm soát được: tắt hoặc giảm quảng cáo làm giá hòa vốn giảm mạnh (xem Bản đồ giá).')), L('Lignarc Ads data', 'số liệu quảng cáo Lignarc')],
    ['Coupon fee', u.costs[7][1], blk(
      L('Amazon’s fee for running a clipped coupon.', 'Phí Amazon thu khi chạy coupon (khách bấm “clip coupon” để được giảm).'),
      L('$5 per coupon + 2.5% of the sales made with it. A straight sale price has no fee. Buy X Get Y is fee-free until Jan 14, 2027.', '$5 mỗi coupon + 2.5% doanh số bán qua coupon. Giảm giá trực tiếp (sale price) không mất phí. Ưu đãi Buy X Get Y đang miễn phí đến 14/1/2027.'),
      L(`${usd(u.costs[7][1], 2)} per cart with the current discount type.`, `${usd(u.costs[7][1], 2)}/kệ với cách giảm giá đang chọn.`),
      L('Prefer a sale price over a coupon when the goal is clearing stock.', 'Khi mục tiêu là xả hàng, ưu tiên giảm giá trực tiếp thay cho coupon.')), L('Seller Central, checked against Finances', 'Seller Central, đã đối chiếu Finances')],
    ['Professional plan', 0, blk(
      L('The monthly Amazon seller subscription.', 'Phí thuê bao tài khoản bán hàng Amazon hằng tháng.'),
      L('$39.99 + tax = $43.99 a month for the whole account.', '$39.99 + thuế = $43.99/tháng cho cả tài khoản.'),
      L('Shared by every product, so not charged to one cart.', 'Chia cho mọi sản phẩm trong tài khoản, nên không tính vào giá 1 kệ.'), ''), L('Lignarc invoices', 'hóa đơn Lignarc')],
  ];
  const explain = `<div class="fba-exp">${FEES.map(([k, v, d, sc]) => `<details><summary><span>${fn(k)}</span><b>${v ? usd(v, 2) : '—'}</b><small>${v && u.net ? pct(v / u.net, 1) : ''}</small></summary><div>${d}<p class="sub">${L('Source', 'Nguồn')}: ${sc}</p></div></details>`).join('')}</div>`;
  const cogsExp = x.route === 'direct' ? `<div class="fba-exp">${[
    ['FOB', blk(L('The factory price for a cart delivered on board the ship at HCMC port.', 'Giá mua kệ từ nhà máy, đã giao lên tàu tại cảng HCM (nhà máy lo đóng gói, kéo ra cảng, thủ tục xuất khẩu).'), L('Fixed in the PO.', 'Cố định theo PO.'), L(`${usd(x.fob, 2)} per cart. From the moment it is on board, cost and risk are ours.`, `${usd(x.fob, 2)}/kệ. Từ lúc hàng lên tàu, mọi chi phí và rủi ro thuộc về Lignarc.`), ''), L('Lignarc PO', 'PO Lignarc')],
    ['Ocean freight', blk(L('Shipping one 40HC container from HCMC to a US port.', 'Cước tàu biển cho 1 container 40HC từ HCM tới cảng Mỹ.'), L('Paid per container, then split by the carts inside.', 'Trả theo container, rồi chia đều cho số kệ trong container.'), L(`${usd(x.cont)} ÷ ${x.cap} carts = ${usd(x.cont / x.cap, 2)}. Every $1,000 per container = ${usd(1000 / x.cap, 2)} per cart. Dec 4, 2026 index: East Coast $7,295, West Coast $6,037.`, `${usd(x.cont)} ÷ ${x.cap} kệ = ${usd(x.cont / x.cap, 2)}/kệ. Mỗi $1,000/container chênh = ${usd(1000 / x.cap, 2)}/kệ. Chỉ số ngày 4/12/2026: Bờ Đông $7,295, Bờ Tây $6,037.`), L('West Coast ports; book early; pack more carts per container.', 'Đi cảng Bờ Tây; book sớm; đóng thùng gọn để xếp nhiều kệ hơn mỗi container.')), src('Phaata VCFI', 'https://phaata.com/en/freight-rates/ocean-freight-quotes-from-hcm-ho-chi-minh-to-los-angeles-phaata-logistics-marketplace-update-1374.html') + ' · ' + src('USI Ship', 'https://usiship.com/ocean-freight-rates-2026/')],
    ['US port & customs', blk(L('Charges to get the container off the ship and cleared by US customs.', 'Chi phí để dỡ container khỏi tàu và thông quan tại Mỹ: phí làm hàng tại cảng, khai ISF (khai báo an ninh bắt buộc trước khi tàu chạy), bond hải quan (bảo lãnh nộp thuế) và phí môi giới hải quan (customs broker).'), L('Per container.', 'Tính cho cả container.'), L(`~${usd(x.usPort)} ÷ ${x.cap} = ${usd(x.usPort / x.cap, 2)} per cart.`, `~${usd(x.usPort)} ÷ ${x.cap} = ${usd(x.usPort / x.cap, 2)}/kệ.`), ''), src('Warp', 'https://www.wearewarp.com/ocean/ho-chi-minh-city-to-los-angeles')],
    ['Drayage', blk(L('Trucking the container from the port to the Amazon warehouse.', 'Xe kéo container từ cảng về kho Amazon.'), L('Per container, by distance.', 'Tính cho cả container, theo quãng đường.'), L(`~${usd(x.dray)} ÷ ${x.cap} = ${usd(x.dray / x.cap, 2)} per cart. If the warehouse refuses floor-loaded containers, palletizing adds ~$1–2 per cart.`, `~${usd(x.dray)} ÷ ${x.cap} = ${usd(x.dray / x.cap, 2)}/kệ. Nếu kho Amazon không nhận container xếp rời (không pallet), phải qua kho trung chuyển đóng pallet, thêm ~$1–2/kệ.`), ''), L('assumption', 'giả định')],
    ['Import duty', blk(L('Tax the US charges on imported goods.', 'Thuế Mỹ thu khi hàng nhập khẩu vào Mỹ.'), L('% of declared value (FOB). Furniture HTS 9403: 0% base + 12.5% for Vietnam since Jul 24, 2026, after IEEPA tariffs were struck down (Feb 20, 2026) and the 10% Section 122 tariff ended.', '% trên trị giá khai báo (giá FOB). Nội thất mã HTS 9403: thuế cơ bản 0% + 12.5% áp cho hàng VN từ 24/7/2026 — sau khi Tòa Tối cao Mỹ hủy thuế IEEPA (20/2/2026) và mức 10% tạm thời (Section 122) hết hạn.'), L(`${x.duty}% × ${usd(x.fob, 2)} = ${usd(x.fob * x.duty / 100, 2)} per cart. The PnL sheet still uses 25%.`, `${x.duty}% × ${usd(x.fob, 2)} = ${usd(x.fob * x.duty / 100, 2)}/kệ. Sheet PnL đang dùng 25% (cao hơn ${usd(x.fob * (25 - x.duty) / 100, 2)}/kệ). Rủi ro: khung thép/nhôm có thể chịu thêm thuế Section 232 trên phần giá trị kim loại.`), L('Ask the customs broker to confirm the HTS code and rate.', 'Nhờ customs broker xác nhận mã HTS và thuế suất trước khi chốt.')), src('tariffstool', 'https://www.tariffstool.com/guides/furniture-tariffs')],
    ['MPF + HMF', blk(L('Standard US customs fees on every import.', 'Hai loại phí hải quan Mỹ áp cho mọi lô nhập khẩu: MPF (phí xử lý hàng hóa) và HMF (phí bảo trì cảng biển).'), L('MPF 0.3464% (with a per-entry minimum and maximum) + HMF 0.125% of declared value.', 'MPF 0.3464% (có mức tối thiểu/tối đa mỗi tờ khai) + HMF 0.125%, tính trên trị giá khai báo.'), L(`${usd(x.fob * 0.004714, 2)} per cart.`, `${usd(x.fob * 0.004714, 2)}/kệ.`), ''), 'CBP'],
    ['FNSKU labels', blk(L('Amazon’s barcode label that identifies our unit in its warehouse.', 'Tem mã vạch Amazon dùng để nhận diện hàng của Lignarc trong kho (mỗi kệ 1 tem).'), L('Amazon stopped prep and labeling in the US on Jan 1, 2026, so the factory must label every carton.', 'Từ 1/1/2026 Amazon ngừng dịch vụ dán tem và chuẩn bị hàng ở Mỹ, nên nhà máy phải dán tem lên từng thùng trước khi xuất. Hàng không có tem đúng sẽ không được bồi thường nếu mất/hỏng và có thể bị phạt lỗi nhập kho.'), L(`~${usd(x.lab, 2)} per cart.`, `~${usd(x.lab, 2)}/kệ.`), ''), src('Amazon SP-API', 'https://developer-docs.amazon.com/sp-api/changelog/us-fba-prep-and-labeling-services-to-end-january-1-2026')],
  ].map(([k, d, sc], i) => `<details><summary><span><i class="dot" style="background:${LCC[i]}"></i>${fn(k)}</span><b>${usd(LC.rows[i][1], 2)}</b><small>${pct(LC.rows[i][1] / LC.total, 1)}</small></summary><div>${d}<p class="sub">${L('Source', 'Nguồn')}: ${sc}</p></div></details>`).join('')}</div>` : '';
  // glossary: the terms the BOD asks about
  const GL = [
    ['SIPP (Ships in Product Packaging)', L('Amazon program that lets a product ship to the customer in its own box, without Amazon adding an outer box. The box must pass Amazon’s drop tests (ISTA-6 Amazon; self-test for non-fragile items under 50 lb, lab test for fragile ones) and be registered in Seller Central. Since Jan 15, 2026: certified bulky items get up to −$1.32 per unit; non-certified bulky items pay a packaging fee of $1.51–4.04 (≈ $2.07 average) because Amazon must add packaging. The discount only applies to units received after the certification date.', 'Chương trình của Amazon cho phép giao sản phẩm tới khách bằng chính thùng của nhà sản xuất, Amazon không phải bọc thêm thùng ngoài. Điều kiện: thùng phải qua bài thử rơi/va đập của Amazon (ISTA-6 Amazon — hàng không dễ vỡ dưới 50 lb được tự thử; hàng dễ vỡ phải thử ở phòng lab được Amazon công nhận) và đăng ký trong Seller Central. Từ 15/1/2026: hàng bulky đạt SIPP được giảm tới $1.32/kệ; hàng bulky KHÔNG đạt SIPP (“không đạt SIPP”) bị thu thêm phí đóng gói $1.51–4.04/kệ (trung bình ~$2.07) vì Amazon phải tự bọc lại. Chênh lệch giữa đạt và không đạt ~$3.4/kệ. Mức giảm chỉ áp cho hàng nhập kho sau ngày chứng nhận.'), src('SellerSprite', 'https://www.sellersprite.com/en/blog/amazon-sipp-programme-2026') + ' · ' + src('Threecolts', 'https://www.threecolts.com/blog/amazon-ships-in-product-packaging-sipp/') + ' · ' + src('Amazon', 'https://sell.amazon.com/programs/custom-packaging')],
    ['FBA (Fulfillment by Amazon)', L('We send stock to Amazon warehouses; Amazon stores, ships, handles returns and customer service.', 'Mình gửi hàng vào kho Amazon; Amazon lo lưu kho, giao hàng, xử lý hoàn hàng và chăm sóc khách. Sản phẩm được gắn huy hiệu Prime.'), ''],
    ['Multichannel (MCF) / CastleGate', L('Today’s setup: stock sits in Wayfair’s CastleGate warehouse and Amazon orders are shipped from there. No Prime badge, and returns are not handled.', 'Cách đang làm: hàng nằm ở kho CastleGate của Wayfair, đơn Amazon được giao từ đó. Không có huy hiệu Prime và không xử lý được hàng hoàn.'), ''],
    ['FC (Fulfillment Center)', L('An Amazon warehouse.', 'Kho hàng của Amazon.'), ''],
    [L('Size tier & dimensional weight', 'Hạng size & cân nặng quy đổi'), L('Amazon groups products by carton size and weight. Dimensional weight = L × W × H (in) ÷ 139; Amazon bills the greater of actual and dimensional weight. Small bulky ≤ 37 × 28 × 20 in, Large bulky ≤ 59 × 33 × 33 in, both ≤ 50 lb; anything bigger or heavier is Extra-large.', 'Amazon xếp hàng theo kích thước và cân nặng thùng. Cân nặng quy đổi = Dài × Rộng × Cao (inch) ÷ 139; Amazon tính phí theo số lớn hơn giữa cân thật và cân quy đổi. Small bulky ≤ 37 × 28 × 20 in, Large bulky ≤ 59 × 33 × 33 in, cả hai ≤ 50 lb; lớn hoặc nặng hơn là Extra-large (phí gần gấp đôi).'), src('Amazon Buy with Prime', 'https://buywithprime.amazon.com/knowledge-center/pricing')],
    ['FNSKU', L('Amazon’s own barcode for our unit; printed on a label on each carton.', 'Mã vạch riêng Amazon cấp cho sản phẩm của mình, in tem dán lên từng thùng.'), ''],
    ['TACoS', L('Total Advertising Cost of Sales = ad spend ÷ total revenue.', 'Tỷ lệ chi quảng cáo trên tổng doanh thu = chi quảng cáo ÷ tổng doanh thu.'), ''],
    ['ISF, bond, customs broker', L('ISF: security filing required before the ship leaves. Bond: guarantee that duties will be paid. Broker: the licensed agent who files the customs entry.', 'ISF: khai báo an ninh bắt buộc trước khi tàu rời cảng. Bond: bảo lãnh nộp thuế hải quan. Customs broker: đại lý được cấp phép làm tờ khai hải quan.'), ''],
    ['Drayage', L('Trucking a container between the port and a warehouse.', 'Vận chuyển container bằng xe kéo giữa cảng và kho.'), ''],
    [L('Net price / break-even / cash floor', 'Giá thực nhận / hòa vốn / sàn tiền mặt'), L('Net price = list price after discount. Break-even = net price where profit is $0 after every cost. Cash floor = net price that only covers Amazon fees and ads (for stock already paid for).', 'Giá thực nhận = giá niêm yết sau giảm giá. Hòa vốn = giá thực nhận để lãi bằng $0 sau mọi chi phí. Sàn tiền mặt = giá thực nhận chỉ vừa đủ trả phí Amazon và quảng cáo (áp cho hàng đã trả tiền nhập).'), ''],
  ];
  const gloss = `<div class="fba-exp">${GL.map(([k, d, sc], i) => `<details${i === 0 ? ' open' : ''}><summary><span>${k}</span></summary><div><p>${d}</p>${sc ? `<p class="sub">${L('Source', 'Nguồn')}: ${sc}</p>` : ''}</div></details>`).join('')}</div>`;
  const risks = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${L('Change / risk', 'Thay đổi / rủi ro')}</th><th>${L('When', 'Khi nào')}</th><th>${L('Effect on the cart', 'Ảnh hưởng tới kệ')}</th></tr></thead><tbody>${[
    [L('2027 FBA rate card', 'Biểu phí FBA 2027'), '15/1/2027', L('+$0.19/unit on average', 'tăng trung bình $0.19/đơn vị')],
    [L('Storage: utilization surcharge ends, one age-based rate', 'Lưu kho: bỏ phụ phí mức sử dụng, 1 mức theo tuổi hàng'), '1/2/2027', L('stock sold within 6 months pays the same or less', 'hàng bán trong 6 tháng trả bằng hoặc ít hơn')],
    [L('Referral ⅔ promo ends', 'Hết ưu đãi giảm ⅔ phí referral'), L('unknown', 'chưa biết'), `+${U2(u.net * 0.155 - u.costs[0][1])} ${L('per cart', 'mỗi kệ')}`],
    [L('Aged stock', 'Hàng tồn lâu'), L('from day 181', 'từ ngày 181'), v30 * 30 >= 1 ? L(`${n0(x.cap)} carts ≈ ${n0(x.cap / v30 / 30)} months of Amazon sales — send in waves`, `${n0(x.cap)} kệ ≈ ${n0(x.cap / v30 / 30)} tháng bán Amazon — gửi theo đợt`) : L('no Amazon sales in the last 30 days — send small waves only', 'chưa có đơn Amazon 30 ngày qua — chỉ gửi từng đợt nhỏ')],
    [L('Duty change', 'Thuế thay đổi'), L('any time', 'bất kỳ lúc nào'), L(`every 10 pts = ${U2(x.fob * 0.1)} per cart`, `mỗi 10 điểm % = ${U2(x.fob * 0.1)}/kệ`)],
    [L('Not SIPP-certified', 'Không đạt SIPP'), L('at inbound', 'khi nhập kho'), L('~+$1–1.5 FBA fee', '~+$1–1.5 phí FBA')],
  ].map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table></div>`;
  return `${pageHead(L('FBA plan · Vestra 3-tier cart', 'Kế hoạch FBA · Kệ 3 tầng Vestra'), L(`${sku} · ASIN B0HJQQ3MY4 · Amazon US 2026 FBA rate card + 3.5% fuel surcharge · inputs editable, saved on this device`, `${sku} · ASIN B0HJQQ3MY4 · biểu phí FBA Amazon US 2026 + phụ phí nhiên liệu 3.5% · thông số chỉnh được, lưu trên máy này`))}<div class="fba-wrap" data-notr>
  ${hero}
  ${card(L('Multichannel (CastleGate) vs FBA', 'So sánh Multichannel (CastleGate) và FBA'), L(`Profit per cart at today’s net price ${usd(u.net, 2)}, same COGS, ads and promo for all three — FBA numbers from Amazon’s Revenue Calculator`, `Lãi/lỗ mỗi kệ ở giá thực nhận ${usd(u.net, 2)}, cùng giá vốn, quảng cáo và khuyến mãi cho cả 3 cách — số FBA lấy từ Revenue Calculator của Amazon`), rcCard)}
  ${card(L('Assumptions', 'Thông số giả định'), pd ? L('Package size from the Amazon listing', 'Kích thước kiện lấy từ listing Amazon') : L('Package size is an estimate — replace it with the measured carton', 'Kích thước thùng đang là ước tính — thay bằng số đo thùng thật'), inputs, { cls: 'fba-inputs' })}
  ${card(L('Where each dollar of the sale goes', 'Mỗi đồng giá bán đi đâu'), L('Net price → every cost → profit, per cart', 'Giá thực nhận → từng khoản chi phí → lãi/lỗ, mỗi kệ'), wf)}
  <div class="grid g-2">
    ${card(L('The size cliff', 'Bậc thang kích thước'), L(`Carton ${nf1.format(t.d[0])} × ${nf1.format(t.d[1])} in, ${x.wt} lb: FBA fee by carton height.${xlH ? ` From ${xlH} in it becomes Extra-large.` : ''} Today ${nf1.format(t.d[2])} in → ${U2(u.fba)} vs Multichannel ${U2(mcfFee)}.`, `Thùng ${nf1.format(t.d[0])} × ${nf1.format(t.d[1])} in, ${x.wt} lb: phí FBA theo chiều cao thùng.${xlH ? ` Từ ${xlH} in trở lên bị tính Extra-large.` : ''} Hiện tại ${nf1.format(t.d[2])} in → ${U2(u.fba)}, so với Multichannel ${U2(mcfFee)}.`), cliff)}
    ${card(L('Price map', 'Bản đồ giá'), L(`Where today's net price ${U2(u.net)} sits`, `Giá thực nhận hiện tại ${U2(u.net)} đang nằm ở đâu`), curve)}
  </div>
  <div class="grid g-2">
    ${card(L('COGS landed at Amazon', 'Giá vốn về tới kho Amazon'), x.route === 'direct' ? L(`One full 40HC of ${x.cap} carts, straight to FBA · vs 2nd Shipment plan $40.01: ${U2(LC.total - 40.01)}`, `1 container 40HC đầy ${x.cap} kệ, đi thẳng FBA · so với kế hoạch 2nd Shipment $40.01: ${U2(LC.total - 40.01)}`) : '', lcDonut + cogsExp)}
    ${card(L('Amazon fees explained', 'Giải thích phí Amazon'), L('Tap a fee: what it is, how it is charged, what it costs this cart, how to lower it, source', 'Bấm vào từng phí: là gì, tính thế nào, áp vào kệ này ra sao, cách giảm, nguồn'), explain)}
  </div>
  ${card(L('Glossary', 'Thuật ngữ'), L('Terms the BOD often asks about', 'Các thuật ngữ BOD hay hỏi'), gloss)}
  <div class="grid g-2">
    ${card(L('Cost per unit (FBA)', 'Chi phí mỗi kệ (FBA)'), L('Every cost at the current inputs', 'Toàn bộ chi phí theo thông số hiện tại'), brk)}
    ${card(L('Plan to push the stock', 'Kế hoạch đẩy hàng'), L('Built from the inputs and live sales', 'Tính từ thông số và số bán thực tế'), NT('ol', plan.map(p => `<li>${p}</li>`).join(''), 'fba-plan'))}
  </div>
  ${card(L('Price ladder · profit per cart', 'Bảng giá · lãi mỗi kệ'), L('List price × discount, all costs included', 'Giá niêm yết × mức giảm, đã gồm mọi chi phí'), grid)}
  ${card(L('2027 changes & risks', 'Thay đổi 2027 & rủi ro'), '', risks)}
  ${NT('p', L('Rates: Amazon US 2026 FBA rate card (Jan 15, 2026 – Jan 14, 2027), peak surcharge estimated at +10%. Full write-up for the BOD: "Chi phí bán FBA – Kệ 3 tầng Vestra (5C8N)". Confirm fees with Seller Central › Revenue Calculator.', 'Biểu phí: FBA Amazon US 2026 (15/1/2026 – 14/1/2027), phụ phí mùa cao điểm ước tính +10%. Bản giải thích đầy đủ cho BOD: "Chi phí bán FBA – Kệ 3 tầng Vestra (5C8N)". Xác nhận lại bằng Seller Central › Revenue Calculator.'), 'sub fnote')}</div>`;

}

// ================= BOD Summary: one screen, the whole business at a glance =================
let SUMTXT = '';
function viewSummary() { const keep = S.platform; S.platform = 'all'; try { return viewSummary0(); } finally { S.platform = keep; } }
function smPeriod() {
  const cur = M.today.slice(0, 7), sm = S.sm = S.sm || { mode: 'month', v: cur }, mode = sm.mode;
  const last = ym => ym + '-' + String(daysIn(ym)).padStart(2, '0'), prevYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
  const first = (M.pieces.reduce((a, x) => x.date < a ? x.date : a, M.today)).slice(0, 7);
  let opts = [], f, t, pf, pt, lbl;
  if (mode === 'month') { for (let m = cur; m >= first && opts.length < 36; m = prevYm(m)) opts.push([m, VI() ? `T${+m.slice(5)}/${m.slice(0, 4)}` : `${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}`]);
    const v = opts.some(o => o[0] === sm.v) ? sm.v : cur; sm.v = v; f = v + '-01'; t = v === cur ? M.today : last(v);
    const p = prevYm(v), n = +t.slice(8, 10); pf = p + '-01'; pt = p + '-' + String(Math.min(n, daysIn(p))).padStart(2, '0'); lbl = opts.find(o => o[0] === v)[1]; }
  else if (mode === 'week') { const w0 = weekStart(M.today); for (let i = 0; i < 26; i++) { const w = addDays(w0, -7 * i), e = addDays(w, 6); opts.push([w, `W${isoWeek(w)} · ${dV(w)}–${dV(e)}`]); }
    const v = opts.some(o => o[0] === sm.v) ? sm.v : w0; sm.v = v; f = v; t = addDays(v, 6) > M.today ? M.today : addDays(v, 6); pf = addDays(f, -7); pt = addDays(t, -7); lbl = opts.find(o => o[0] === v)[1]; }
  else { for (let i = 0; i < 60; i++) { const d = addDays(M.today, -i); opts.push([d, (i === 0 ? L('Today · ', 'Hôm nay · ') : i === 1 ? L('Yesterday · ', 'Hôm qua · ') : '') + dV(d) + '/' + d.slice(0, 4)]); }
    const v = opts.some(o => o[0] === sm.v) ? sm.v : M.today; sm.v = v; f = t = v; pf = pt = addDays(v, -1); lbl = opts.find(o => o[0] === v)[1]; }
  return { mode, v: sm.v, opts, f, t, pf, pt, lbl };
}
function viewSummary0() {
  const C = SER(), R = smPeriod(), { mode, f, t, pf, pt } = R, cmpL = mode === 'month' ? L('same days last month', 'cùng kỳ tháng trước') : mode === 'week' ? L('previous week', 'tuần trước') : L('previous day', 'ngày trước');
  const P0 = period(f, t), a = P0.a, b = period(pf, pt).a, ym = f.slice(0, 7);
  const km = mode === 'month' && D.kpi && D.kpi.months.includes(ym) ? kpiMonth(ym) : null, rr = km && km.rr;
  const plan = k => km ? km.plan(k) : target(k, f, t);
  const fN = null, fP = null, ratio = plan('netRev') ? (fN != null ? fN : a.net) / plan('netRev') : null;
  const vs = ratio == null ? ['info', L('No plan for this period', 'Chưa có kế hoạch cho kỳ này')] : ratio >= 1 ? ['good', L('On track', 'Đúng tiến độ')] : ratio >= 0.9 ? ['warn', L('At risk', 'Có rủi ro')] : ['crit', L('Behind plan', 'Chậm kế hoạch')];
  const ring = (p, cls) => { const r = 30, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p || 0)); return `<svg class="ring ${cls}" viewBox="0 0 76 76"><circle cx="38" cy="38" r="${r}" class="bg"/><circle cx="38" cy="38" r="${r}" class="fg" stroke-dasharray="${(v * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 38 38)"/><text x="38" y="43" text-anchor="middle">${p == null ? '—' : pct(p)}</text></svg>`; };
  const tile = (lbl, val, fc, pl, cur, prev, { isPct, fmt = usd } = {}) => { const base = fc != null ? fc : cur, p = pl ? (isPct ? cur / pl : base / pl) : null, el = mode === 'month' && t === M.today ? +t.slice(8, 10) / daysIn(ym) : 1, q = p == null ? null : p / el, cls = q == null ? 'info' : q >= 1 ? 'good' : q >= 0.9 ? 'warn' : 'crit';
    return `<div class="sm-tile">${ring(p, cls)}<div><span class="lbl">${lbl}</span><b class="${cur < 0 ? 'neg' : ''}">${val}</b><small>${fc != null ? L(`month-end forecast ${fmt(fc)}`, `dự phóng cuối tháng ${fmt(fc)}`) : ''}${pl != null ? `${fc != null ? ' · ' : ''}${L('target', 'mục tiêu')} ${isPct ? pct(pl, 1) : fmt(pl)}${!isPct ? ` · ${L('to go', 'còn thiếu')} ${fmt(Math.max(0, pl - cur))}` : ''}` : L('no target for this period', 'chưa có mục tiêu cho kỳ này')}</small>${prev ? `<span class="sm-vs">${delta(cur, prev, { pp: !!isPct })} <em>${L('vs', 'so với')} ${cmpL}</em></span>` : ''}</div></div>`; };
  const tiles = `<div class="sm-tiles k3">${tile('NMV', usd(a.net), null, plan('netRev'), a.net, b.net)}${tile('Revenue', usd(a.rev), null, plan('rev'), a.rev, b.rev)}${tile(L('Quantity sold', 'Số lượng bán'), n0(a.units), null, plan('unit'), a.units, b.units, { fmt: n0 })}</div>`;
  const dowV = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], dowE = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], dow = d => (VI() ? dowV : dowE)[new Date(d + 'T00:00:00Z').getUTCDay()];
  // ---- combo by day: bars = units sold, solid line = NMV, dashed line = marketing fee (promotion + ads)
  const cDays = []; { const f2 = mode === 'day' ? addDays(f, -13) : f; for (let d = f2; d <= t; d = addDays(d, 1)) cDays.push(d); }
  const CD = cDays.map(d => { const x = period(d, d).a; return { d, u: x.units, n: x.net, m: x.mkt }; });
  const combo = (() => { const W = CW("half"), H = 258, Lp = 40, Rp = 52, T0 = 26, B0 = 30, cw = W - Lp - Rp, ch = H - T0 - B0, n = CD.length, band = cw / Math.max(1, n);
    const uMax = Math.max(1, ...CD.map(r => r.u)), uStep = Math.max(1, Math.ceil(uMax / 4)), su = { max: uStep * 4 }, sm2 = nice(Math.max(1, ...CD.map(r => r.n)), 4);
    const yU = v => T0 + ch - v / su.max * ch, yM = v => T0 + ch - Math.max(0, v) / sm2.max * ch, xC = i => Lp + band * i + band / 2;
    let g = `<svg viewBox="0 0 ${W} ${H}" role="img" class="combo"><g class="grid">`;
    for (let k = 0; k <= 4; k++) { const yy = T0 + ch - ch * k / 4; g += `<line x1="${Lp}" x2="${W - Rp}" y1="${yy}" y2="${yy}"/><text x="${Lp - 6}" y="${yy + 4}" text-anchor="end">${n0(su.max * k / 4)}</text><text x="${W - Rp + 6}" y="${yy + 4}" text-anchor="start">${usdK(sm2.max * k / 4)}</text>`; }
    g += `<text x="${Lp - 6}" y="${T0 - 12}" text-anchor="end" class="ax">${L('qty', 'SL')}</text><text x="${W - Rp + 6}" y="${T0 - 12}" class="ax">$</text></g>`;
    const bw = Math.max(3, Math.min(22, band * 0.62)), every = n > 20 ? 3 : n > 10 ? 2 : 1;
    CD.forEach((r, i) => { const x = xC(i); g += `<g data-tip="${esc(tipRows(`${dow(r.d)} ${dV(r.d)}`, [[L('Quantity sold', 'Số lượng bán'), n0(r.u), C[2]], ['NMV', usd(r.n), C[0]]]))}"><rect x="${Lp + band * i}" y="${T0}" width="${band}" height="${ch}" fill="transparent" style="cursor:crosshair"/>${r.u ? `<rect x="${(x - bw / 2).toFixed(1)}" y="${yU(r.u).toFixed(1)}" width="${bw.toFixed(1)}" height="${(T0 + ch - yU(r.u)).toFixed(1)}" rx="3" fill="${C[2]}" opacity=".55"/>` : ''}</g>`;
      if (i % every === 0 || i === n - 1) g += `<text x="${x}" y="${H - 10}" text-anchor="middle" class="xl">${+r.d.slice(8)}${+r.d.slice(8) === 1 || i === 0 ? '/' + +r.d.slice(5, 7) : ''}</text>`; });
    const path = (k, dash, col) => `<path d="${CD.map((r, i) => `${i ? 'L' : 'M'}${xC(i).toFixed(1)},${yM(r[k]).toFixed(1)}`).join('')}" fill="none" stroke="${col}" stroke-width="2.2"${dash ? ' stroke-dasharray="5 4"' : ''} stroke-linejoin="round" pointer-events="none"/>`;
    g += path('n', false, C[0]) + CD.map((r, i) => `<circle cx="${xC(i).toFixed(1)}" cy="${yM(r.n).toFixed(1)}" r="2.6" fill="${C[0]}" pointer-events="none"/>`).join('') + '</svg>';
    return `<div class="chart">${g}</div>` + `<div class="legend"><span><i style="background:${C[2]};opacity:.55"></i>${L('Units sold (left axis)', 'Số lượng bán (trục trái)')}</span><span><i class="ln" style="background:${C[0]}"></i>NMV</span><span class="sub">${L('$ on the right axis', '$ theo trục phải')}</span></div>`; })();
  // ---- channels
  const wf = chanPeriod('wf', f, t).a, az = chanPeriod('amz', f, t).a, totN = (wf.net + az.net) || 1;
  const chan = `<div class="sm-chan">${[['Wayfair', wf, C[0]], ['Amazon', az, C[1]]].map(([n, x, col]) => `<div class="sm-ch"><div class="sm-ch-h"><i style="background:${col}"></i><b>${n}</b><span>${pct(x.net / totN)} NMV</span></div><div class="sm-ch-bar"><i style="width:${(x.net / totN * 100).toFixed(1)}%;background:${col}"></i></div><div class="sm-ch-k"><div><span>NMV</span><b>${usd(x.net)}</b></div><div><span>${L('Profit', 'Lợi nhuận')}</span><b class="${x.profit < 0 ? 'neg' : 'pos'}">${usd(x.profit)}</b></div><div><span>${L('Margin', 'Biên')}</span><b>${pct(x.margin, 1)}</b></div><div><span>${L('Qty', 'SL')}</span><b>${n0(x.units)}</b></div></div></div>`).join('')}</div>`;
  // ---- SKUs in the period: profit after ads
  const skus = [...groupBy(P0.ps, x => x.part)].map(([part, xs]) => { const g = agg(xs), ad = (P0.ad.byPart || {})[part] || 0; return { part, units: g.units, net: g.net, after: g.gp - ad, mA: g.rev ? (g.gp - ad) / g.rev : null }; }).sort((x, y) => y.after - x.after);
  const tmOf = (key, lblF) => { const g = [...groupBy(P0.ps, key)].map(([k, xs]) => { const ag = agg(xs); return { k, v: ag.net, u: ag.units, rev: ag.rev }; }).filter(r => r.v > 0), mxv = Math.max(1, ...g.map(r => r.v)), tv = sum(g, r => r.v) || 1;
    return treemap(g.map(r => ({ label: lblF(r.k), v: r.v, color: `color-mix(in srgb, ${C[0]} ${Math.round(28 + 72 * r.v / mxv)}%, #d9cfc7)`, tip: tipRows(lblF(r.k), [['NMV', usd(r.v)], [L('Share', 'Tỷ trọng'), pct(r.v / tv, 1)], ['Revenue', usd(r.rev)], [L('Qty', 'SL'), n0(r.u)]]) })), { w: CW('half'), h: 300 }); };
  const tmSku = tmOf(x => x.part, k => k), tmCol = tmOf(x => x.col || 'Other', k => k === 'Other' ? L('No collection', 'Không thuộc collection') : k);
  const pick = [...skus.filter(r => r.after > 0).slice(0, 5), ...skus.filter(r => r.after < 0).slice(-3)], mx = Math.max(1, ...pick.map(r => Math.abs(r.after)));
  const skuBars = pick.length ? `<div class="sm-sku">${pick.map(r => `<div class="sm-sk"><span class="p" data-tip="${esc(tipRows(r.part, [[L('Qty', 'SL'), n0(r.units)], ['NMV', usd(r.net)], [L('Profit after ads', 'Lãi sau QC'), usd(r.after)], [L('Margin', 'Biên'), pct(r.mA, 1)]]))}">${esc(r.part)}</span><div class="sm-sk-t"><i class="${r.after < 0 ? 'neg' : 'pos'}" style="width:${(Math.abs(r.after) / mx * 100).toFixed(1)}%"></i></div><b class="${r.after < 0 ? 'neg' : ''}">${usd(r.after)}</b></div>`).join('')}</div>` : `<div class="empty">${L('No sales in this period', 'Không có đơn trong kỳ này')}</div>`;
  // ---- stock (always today)
  const sm = skuModel(M.today), inv = (D.wf && D.wf.inv) || [], avU = sum(inv, r => +r[3] || 0), avV = sum(inv, r => (+r[3] || 0) * (lastCogsG(r[0]) || 0));
  let inQ = 0, eta = null; for (const po of M.pos) if (!po.recv) { inQ += sum(po.items || [], it => +it[1] || 0); const e = po.eta || (po.inb || {}).eta; if (e && (!eta || e < eta)) eta = e; }
  const v30 = sum(sm.rows, r => r.units) / 30, cover = v30 ? avU / v30 : null, oos = sm.rows.filter(r => ['hero', 'rising', 'profit'].includes(r.cls) && r.avail <= 0).length;
  const stock = `<div class="sm-stock">${[[L('Sellable stock', 'Tồn bán được'), `${n0(avU)} ${L('units', 'sản phẩm')}`, usd(avV) + ' ' + L('at cost', 'theo giá vốn')], [L('Days of cover', 'Đủ bán'), cover == null ? '—' : `${n0(cover)} ${L('days', 'ngày')}`, L(`at ${nf1.format(v30)}/day (30d)`, `tốc độ ${nf1.format(v30)}/ngày (30 ngày)`)], [L('Inbound', 'Đang về'), `${n0(inQ)} ${L('units', 'sản phẩm')}`, eta ? L(`ETA ${dV(eta)}`, `dự kiến ${dV(eta)}`) : '—'], [L('Key SKUs out of stock', 'SKU chủ lực hết hàng'), n0(oos), oos ? L('lost sales until inbound arrives', 'mất doanh số đến khi hàng về') : L('none', 'không có')]].map(([k, v, s2], i) => `<div class="${i === 3 && oos ? 'bad' : ''}"><span>${k}</span><b>${v}</b><small>${s2}</small></div>`).join('')}</div>`;
  // ---- notes
  const notes = [];
  if (ratio != null && ratio < 0.9) notes.push(['crit', fN != null ? L(`NMV forecast ${usd(fN)} is ${pct(1 - ratio)} below the ${usd(plan('netRev'))} plan.`, `NMV dự phóng ${usd(fN)}, thấp hơn kế hoạch ${usd(plan('netRev'))} ${pct(1 - ratio)}.`) : L(`NMV ${usd(a.net)} is ${pct(1 - ratio)} below the period plan ${usd(plan('netRev'))}.`, `NMV ${usd(a.net)}, thấp hơn kế hoạch của kỳ ${usd(plan('netRev'))} ${pct(1 - ratio)}.`)]);
  if (az.units && az.profit < 0) notes.push(['crit', L(`Amazon loses ${usd(-az.profit)} in this period (ads ${usd(az.ads)}, TACoS ${pct(az.tacos, 0)}).`, `Amazon lỗ ${usd(-az.profit)} trong kỳ (quảng cáo ${usd(az.ads)}, TACoS ${pct(az.tacos, 0)}).`)]);
  if (oos) notes.push(['warn', L(`${oos} key SKU(s) sold out${eta ? `; next inbound ETA ${dV(eta)}` : ''}.`, `${oos} SKU chủ lực đã hết hàng${eta ? `; lô kế tiếp dự kiến về ${dV(eta)}` : ''}.`)]);
  const losers = skus.filter(r => r.after < -25).slice(-3);
  if (losers.length) notes.push(['warn', L(`${losers.map(r => r.part).join(', ')} lose money after ads in this period.`, `${losers.map(r => r.part).join(', ')} lỗ sau quảng cáo trong kỳ.`)]);
  if (wf.profit > 0) notes.push(['good', L(`Wayfair profitable: ${usd(wf.profit)} (${pct(wf.margin, 1)} margin).`, `Wayfair có lãi: ${usd(wf.profit)} (biên ${pct(wf.margin, 1)}).`)]);
  if (b.net && a.net / b.net - 1 >= 0.1) notes.push(['good', L(`NMV up ${pct(a.net / b.net - 1)} vs ${cmpL}.`, `NMV tăng ${pct(a.net / b.net - 1)} so với ${cmpL}.`)]);
  if (b.net && a.net / b.net - 1 <= -0.2) notes.push(['warn', L(`NMV down ${pct(1 - a.net / b.net)} vs ${cmpL}.`, `NMV giảm ${pct(1 - a.net / b.net)} so với ${cmpL}.`)]);
  const noteHtml = `<ul class="sm-notes">${notes.slice(0, 5).map(([s, tx]) => `<li class="${s}"><i></i>${tx}</li>`).join('') || `<li class="good"><i></i>${L('Nothing needs attention.', 'Không có vấn đề cần lưu ý.')}</li>`}</ul>`;
  const periodTxt = mode === 'month' && t === M.today ? L(`${R.lbl} · day ${+t.slice(8)} of ${daysIn(ym)}`, `${R.lbl} · ngày ${+t.slice(8)}/${daysIn(ym)}`) : f === t ? R.lbl : `${R.lbl}`;
  const hero = `<section class="card glass sm-hero v-${vs[0]}"><div><span class="sm-eyebrow">${periodTxt}</span><h2><span class="sm-badge ${vs[0]}">${vs[1]}</span></h2>
    <p>${fN != null ? L(`Month-end forecast: NMV <b>${usd(fN)}</b>${ratio != null ? ` (<b>${pct(ratio)}</b> of plan)` : ''}, profit <b>${usd(fP)}</b>${plan('profit') != null ? ` vs plan ${usd(plan('profit'))}` : ''}.`, `Dự phóng cuối tháng: NMV <b>${usd(fN)}</b>${ratio != null ? ` (<b>${pct(ratio)}</b> kế hoạch)` : ''}, lợi nhuận <b>${usd(fP)}</b>${plan('profit') != null ? ` so với kế hoạch ${usd(plan('profit'))}` : ''}.`) : L(`NMV <b>${usd(a.net)}</b>, profit <b>${usd(a.profit)}</b>, <b>${n0(a.units)}</b> units in <b>${n0(a.orders)}</b> orders.`, `NMV <b>${usd(a.net)}</b>, lợi nhuận <b>${usd(a.profit)}</b>, <b>${n0(a.units)}</b> sản phẩm trong <b>${n0(a.orders)}</b> đơn.`)}</p></div>${noteHtml}</section>`;
  // ---- daily units by channel (compact, top of the page)
  const DU = new Map(); for (const x of P0.ps) { const r = DU.get(x.date) || { wf: 0, amz: 0, net: 0 }; r[x.ch === 'amz' ? 'amz' : 'wf'] += x.qty; r.net += x.net; DU.set(x.date, r); }
  const days = []; for (let d = t; d >= f; d = addDays(d, -1)) days.push(d);
  const dmax = Math.max(1, ...days.map(d => { const r = DU.get(d); return r ? r.wf + r.amz : 0; }));
  const tw = sum(days, d => (DU.get(d) || {}).wf || 0), ta = sum(days, d => (DU.get(d) || {}).amz || 0);
  const dA = [...days].reverse(), cell = (v, k) => `<td class="num${v ? '' : ' z'}"${v && k ? ` style="background:color-mix(in srgb,${k} ${Math.round(12 + 50 * v / dmax)}%,transparent)"` : ''}>${v || '·'}</td>`;
  const rowD = (lbl, fnv, col, cls = '') => `<tr class="${cls}"><th>${col ? `<i class="dot" style="background:${col}"></i>` : ''}${lbl}</th>${dA.map(d => cell(fnv(DU.get(d) || { wf: 0, amz: 0, net: 0 }), col)).join('')}<td class="num tot"><b>${n0(sum(dA, d => fnv(DU.get(d) || { wf: 0, amz: 0, net: 0 })))}</b></td></tr>`;
  const dailyTbl = `<div class="tbl-wrap sm-daily"><table class="tbl"><thead><tr><th>${L('Day', 'Ngày')}</th>${dA.map(d => `<th class="num${d === M.today ? ' td' : ''}"><span>${dow(d)}</span>${+d.slice(8)}${+d.slice(8) === 1 || d === dA[0] ? `/${+d.slice(5, 7)}` : ''}</th>`).join('')}<th class="num tot">${L('Total', 'Tổng')}</th></tr></thead><tbody>${rowD('Wayfair', r => r.wf, C[0])}${rowD('Amazon', r => r.amz, C[1])}${rowD(L('Total', 'Tổng'), r => r.wf + r.amz, '', 'sum')}</tbody></table></div>`;
  // ---- sales lines: date × SKU × channel
  const rowsM = new Map(); for (const x of P0.ps) { const k = x.date + '|' + x.part + '|' + x.ch; const r = rowsM.get(k) || { date: x.date, part: x.part, ch: x.ch, name: x.name, size: x.size, color: x.color, col: x.col, qty: 0, rev: 0, net: 0 }; r.qty += x.qty; r.rev += x.rev; r.net += x.net; rowsM.set(k, r); }
  const rows = [...rowsM.values()].sort((x, y) => y.date.localeCompare(x.date) || y.rev - x.rev), CAP = 300;
  const salesTbl = rows.length ? `<div class="tbl-wrap sm-sales"><table class="tbl"><thead><tr><th>${L('Date', 'Ngày')}</th><th>SKU</th><th>${L('Product', 'Tên sản phẩm')}</th><th>Size</th><th>${L('Color', 'Màu')}</th><th>Collection</th><th>${L('Channel', 'Kênh')}</th><th class="num">${L('Qty', 'SL')}</th><th class="num">Revenue</th><th class="num">${L('NMV (net received)', 'NMV (thực nhận)')}</th></tr></thead><tbody>${rows.slice(0, CAP).map(r => `<tr><td>${dV(r.date)}</td><td><b>${esc(r.part)}</b></td><td class="nm">${esc(r.name || '')}</td><td>${esc(sizeLbl(r.size))}</td><td>${esc(r.color || '—')}</td><td>${esc(r.col || '—')}</td><td><span class="ch-tag ${r.ch}">${chName(r.ch)}</span></td><td class="num">${n0(r.qty)}</td><td class="num">${usd(r.rev, 2)}</td><td class="num">${usd(r.net, 2)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="7"><b>${L('Total', 'Tổng')}</b>${rows.length > CAP ? ` · ${L(`first ${CAP} of ${rows.length} rows shown`, `hiển thị ${CAP}/${rows.length} dòng`)}` : ''}</td><td class="num"><b>${n0(sum(rows, r => r.qty))}</b></td><td class="num"><b>${usd(sum(rows, r => r.rev), 2)}</b></td><td class="num"><b>${usd(sum(rows, r => r.net), 2)}</b></td></tr></tfoot></table></div>` : `<div class="empty">${L('No orders in this period', 'Không có đơn trong kỳ này')}</div>`;
  // ---- text for email / Zalo
  { const ln = [], dlt = (x, y) => y ? ` (${x >= y ? '+' : ''}${pct(x / y - 1)} ${L('vs', 'so với')} ${cmpL})` : '';
    ln.push(L(`LIGNARC — BOD summary · ${R.lbl}`, `LIGNARC — Tóm tắt cho BOD · ${R.lbl}`));
    ln.push(L(`Status: ${vs[1]}`, `Trạng thái: ${vs[1]}`) + (fN != null ? L(` — month-end forecast NMV ${usd(fN)}${ratio != null ? ` (${pct(ratio)} of plan)` : ''}, profit ${usd(fP)}`, ` — dự phóng cuối tháng NMV ${usd(fN)}${ratio != null ? ` (${pct(ratio)} kế hoạch)` : ''}, lợi nhuận ${usd(fP)}`) : ''));
    ln.push(''); ln.push(`- NMV: ${usd(a.net)}${dlt(a.net, b.net)}${plan('netRev') != null ? ` · ${L('plan', 'KH')} ${usd(plan('netRev'))}` : ''}`);
    ln.push(`- Revenue: ${usd(a.rev)} · ${L('orders', 'đơn')} ${n0(a.orders)} · ${L('qty', 'SL')} ${n0(a.units)}${dlt(a.units, b.units)}`);
    ln.push(`- ${L('Profit', 'Lợi nhuận')}: ${usd(a.profit)} · ${L('margin', 'biên')} ${pct(a.margin, 1)}`);
    ln.push(`- Wayfair: NMV ${usd(wf.net)}, ${L('profit', 'LN')} ${usd(wf.profit)} · Amazon: NMV ${usd(az.net)}, ${L('profit', 'LN')} ${usd(az.profit)}`);
    ln.push(`- ${L('Stock', 'Tồn kho')}: ${n0(avU)} ${L('units sellable', 'sản phẩm bán được')}${cover != null ? `, ${L('cover', 'đủ bán')} ${n0(cover)} ${L('days', 'ngày')}` : ''}${inQ ? `; ${L('inbound', 'đang về')} ${n0(inQ)}${eta ? ` (${dV(eta)})` : ''}` : ''}`);
    if (rows.length && rows.length <= 40) { ln.push(''); ln.push(L('Sales:', 'Chi tiết bán:')); for (const r of rows) ln.push(`- ${dV(r.date)} · ${r.part} ${r.name || ''} (${sizeLbl(r.size)}, ${r.color || '—'}, ${r.col || '—'}) · ${chName(r.ch)} · ${n0(r.qty)} · Rev ${usd(r.rev, 2)} · NMV ${usd(r.net, 2)}`); }
    if (notes.length) { ln.push(''); ln.push(L('Notes:', 'Cần lưu ý:')); for (const [, tx] of notes.slice(0, 5)) ln.push('- ' + tx.replace(/<[^>]+>/g, '')); }
    ln.push(''); ln.push('Dashboard: ' + location.origin + location.pathname + '#summary'); SUMTXT = ln.join('\n'); }
  const modeBtns = [['day', L('Day', 'Ngày')], ['week', L('Week', 'Tuần')], ['month', L('Month', 'Tháng')]].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-smmode="${k}">${l}</button>`).join('');
  const bar = `<div class="sm-export glass"><div class="sm-seg">${modeBtns}</div><select id="smVal" class="sm-sel">${R.opts.map(([v, l]) => `<option value="${v}"${v === R.v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select><span class="sm-sp"></span><button class="view-toggle" data-act="sumPng">${L('Image (PNG)', 'Tải ảnh (PNG)')}</button><button class="view-toggle" data-act="sumPdf">${L('PDF (as on screen)', 'Tải PDF (như trên dash)')}</button><button class="view-toggle" data-act="sumCopy">${L('Copy text for email / Zalo', 'Copy nội dung gửi email / Zalo')}</button></div>`;
  const salesCard = card(L(`Sales detail · ${R.lbl}`, `Chi tiết bán hàng · ${R.lbl}`), L('By day, SKU and channel · Revenue = list value, NMV = what the channel actually pays', 'Theo ngày, SKU và kênh · Revenue = doanh thu theo giá bán, NMV = tiền thực nhận từ kênh'), salesTbl);
  return `${pageHead(L('BOD Summary', 'Tóm tắt cho BOD'), L(`${R.lbl} vs ${cmpL} · all channels · US Pacific days`, `${R.lbl} so với ${cmpL} · tất cả kênh · theo ngày giờ Mỹ (LA)`))}
  ${bar}
  <div class="sm-wrap" id="smSnap" data-notr>
  <div class="sm-snap-head"><b>LIGNARC</b><span>${L(`BOD summary · ${R.lbl}`, `Tóm tắt cho BOD · ${R.lbl}`)}</span></div>
  ${tiles}
  ${days.length > 1 ? card(L('Units sold per day', 'Số lượng bán theo ngày'), L('Wayfair and Amazon · scroll down for the full detail by SKU', 'Wayfair và Amazon · kéo xuống dưới để xem chi tiết theo SKU'), dailyTbl, { cls: 'sm-dcard' }) : ''}
  <div class="grid g-2">
    ${card(L('Day by day', 'Diễn biến theo ngày'), mode === 'day' ? L('Last 14 days', '14 ngày gần nhất') : R.lbl, combo)}
    ${card(L('By channel', 'Theo kênh'), L('Share of NMV and profit in the period', 'Tỷ trọng NMV và lợi nhuận trong kỳ'), chan)}
  </div>
  <div class="grid g-2">
    ${card(L('Market share by SKU', 'Tỷ trọng theo SKU'), L('Box size = NMV in the period · darker = bigger', 'Ô càng lớn và càng đậm = NMV trong kỳ càng cao'), tmSku)}
    ${card(L('Market share by collection', 'Tỷ trọng theo collection'), L('Box size = NMV in the period · darker = bigger', 'Ô càng lớn và càng đậm = NMV trong kỳ càng cao'), tmCol)}
  </div>
  <div class="grid g-1">
    ${card(L('What sold: product type & size', 'Bán gì: loại sản phẩm & kích thước'), L('Share of units sold in the period', 'Tỷ trọng số lượng bán trong kỳ'), `<div class="sm-donuts"><div><h4>${L('Product type', 'Loại sản phẩm')}</h4>${donut([...groupBy(P0.ps, x => x.type || 'Other')].map(([k, xs]) => ({ label: k, v: sum(xs, x => x.qty) })), { center: n0(a.units), sub: L('units', 'sản phẩm'), max: 5 })}</div><div><h4>${L('Size', 'Kích thước')}</h4>${donut([...groupBy(P0.ps, x => sizeLbl(x.size))].map(([k, xs]) => ({ label: k, v: sum(xs, x => x.qty) })), { center: n0(a.units), sub: L('units', 'sản phẩm'), max: 5 })}</div></div>`)}
  </div>
  <div class="${mode === 'month' ? 'sm-long' : ''}">${salesCard}</div>
  </div>`;
}


// ---------------------------------------------------------------- Projection Plan · 2nd Shipment
// Costs (FOB, landed COGS, base cost, unload fees) come from the encrypted data (D.pos, D.products); history from D.wf / D.amz.
// Only non-confidential planning inputs live here: the monthly sales plan (sheet "2nd Shipment"), public rate-card fees and scenario drivers.
const P2 = {
  asOf: '2026-12-24',
  plan: { V96I: [0, 2, 1, 1], QKWX: [1, 2, 2, 1], WWPD: [1, 3, 2, 4], AT6P: [1, 3, 6, 5], D9YA: [0, 1, 1, 0], KFFX: [0, 1, 1, 0], CQ6J: [0, 1, 0, 1], MOJC: [0, 2, 0, 0], NRFR: [0, 1, 1, 0], '52N8': [0, 1, 2, 1], '5C8N': [5, 20, 25, 22] },
  planEta: '2027-01-19',
  track: [['Gated-in Ho Chi Minh City (Cai Mep)', '2026-11-12', 1], ['Departed Ho Chi Minh City', '2026-11-21', 1], ['Arrived Ningbo (trans-shipment)', '2026-11-27', 1], ['Departed Ningbo', '2026-12-08', 1], ['Cartagena (trans-shipment) ETA', '2027-01-09', 0], ['Departs Cartagena ETD', '2027-01-13', 0], ['Port of Jacksonville ETA', '2027-01-22', 0], ['CastleGate Jacksonville ETA', '2027-01-26', 0]],
  // CastleGate invoices (Nov 2026): fulfillment per Wayfair order, Multichannel pick & ship per Amazon order
  ful: sz => sz >= 48 ? 12.00 : sz >= 36 ? 8.08 : sz > 0 ? 3.88 : 3.15, mcf: 21.54,
  unloadDef: sz => sz >= 48 ? 4.96 : sz >= 36 ? 2.55 : sz > 0 ? 0.54 : 0.33,
  store: [[90, 0], [120, 0.44], [180, 0.70], [270, 1.05], [365, 1.40]],  // CastleGate rate card from 1 Jan 2027, $/ft³/month by age
  mpfHmf: 0.003464 + 0.00125, broker: 150,                              // customs MPF + HMF on entered value, broker/ISF per entry
  fixed: { wf: 99.98, amz: 43.99 },
  ga: [4824.47, 4824.47, 4824.47, 4824.47, 4824.47, 4824.47, 4824.47, 4824.47, 4824.47, 4824.47, 4824.47, 9648.94], gaMonth: 4824.47, setup: 4220, office: 200,   // from the planning sheet (Cashflow 26+27)                                      // Partner Home access fee (2 invoices/month) · Amazon Professional plan incl. tax
  end: '2027-10-31',
  s1Days: { worst: 150, base: 120, best: 90 },   // days to clear the shipment 1 units still in stock, from 1 Jan 2027
  eta: '2027-01-26', dutyRisk: 0.50,
  // Demand-driven model. Each SKU's sell-through rate comes from its actual Oct–Dec 2026 sales while in stock (Tried & True excluded).
  // The Black Friday / Cyber Monday peak is offset by the reviews and ratings the listings have now, so Base = 100% of that rate.
  // Promotion is the result: to sell out by the scenario deadline the discount moves by 1 point per 3% of extra demand (+5 points → +15% units).
  // Every scenario aims to sell out inside the 90 free storage days. Demand ahead of the plan → the discount drops by at most `cut`; behind → rises by at most `up`
  // (Worst can only add 10 points, so its slow SKUs run past day 90). A SKU with demand to spare simply sells out earlier.
  elast: 3, maxDisc: 0.60,
  // Selling pace follows the management plan in the sheet (2nd Shipment, months 1–4 = 12 days of Jan + Feb + Mar + 19 days of Apr = the 90 free days from ETA 19/1),
  // converted to units per day for each phase and laid over the 90 days from the actual receipt, so short months sell fewer units.
  // If a SKU's demand cannot keep that pace even with the extra discount allowed, the whole pace is scaled down and the SKU runs past day 90.
  phase: [12, 28, 31, 19],
  liq: { CQ6J: 0.50 },                                        // no sale in 78 days: cleared at ~50% off within the deadline
  proxy: { V96I: ['QKWX', 1], NRFR: ['AT6P', 0.5], '52N8': ['K1A1', 1] },   // SKUs without usable history borrow a sister SKU's rate
  sc: {
    worst: { recv: 5, dem: 0.75, days: 90, cut: 0, up: 0.10, adsV: 0.08, adsCartWf: 15, adsAmz: 14, refDisc: false, dmgV: 0.09, dmgC: 0.02, retV: 0.05, retC: 0.05, ttV: 0, ttC: 0, dutyV: 0.25, dutyC: 0.25 },
    base:  { recv: 5, dem: 1.00, days: 90, cut: 0.05, up: 0.20, adsV: null, adsCartWf: null, adsAmz: null, refDisc: true, dmgV: 0.09, dmgC: 0.02, retV: null, retC: null, ttV: 0, ttC: 0, dutyV: 0.25, dutyC: 0.25 },
    best:  { recv: 3, dem: 1.15, days: 90, cut: 0.10, up: 0.20, adsV: 0.045, adsCartWf: 6, adsAmz: 8, refDisc: true, dmgV: 0.04, dmgC: 0.01, retV: 0.02, retC: 0.015, ttV: 0, ttC: 0, dutyV: 0.25, dutyC: 0.25 },
  },
};
function p2Hist() {
  const PR = D.products || {}, isTT = r => r[14] === 'Review for Free Samples';
  const wf = {}, vanity = { q: 0, gross: 0, nmv: 0, ads: 0 }, cartWf = { q: 0, gross: 0, nmv: 0, ads: 0 };
  for (const r of (D.wf && D.wf.orders) || []) { if (!r[11] || isTT(r)) continue; const b = (PR[r[7]] || {}).base || r[12]; const o = wf[r[7]] = wf[r[7]] || { q: 0, nmv: 0, gross: 0 }; o.q += r[11]; o.nmv += r[11] * r[12]; o.gross += r[11] * b; const g = r[7] === '5C8N' ? cartWf : vanity; g.q += r[11]; g.gross += r[11] * b; g.nmv += r[11] * r[12]; }
  const ads = (D.wf && D.wf.ads) || {}, camp = Object.fromEntries((ads.camps || []).map(c => [c[0], c[1]]));
  for (const r of ads.daily || []) (/roll|cart/i.test(camp[r[0]] || '') ? cartWf : vanity).ads += +r[4] || 0;
  // Amazon 5C8N: list price, promo rebate share and referral fee from settlements
  const amzO = ((D.amz && D.amz.orders) || []).filter(r => r[2] === 'Shipped' && r[3] === '5C8N'), amz = { q: sum(amzO, r => r[5]), list: 0, first: null };
  amz.list = amz.q ? sum(amzO, r => r[5] * r[6]) / amz.q : 63; amz.first = amzO.map(r => r[1]).sort()[0] || null;
  let pr = 0, promo = 0, cb = 0, ct = 0, cp = 0, adsPay = 0, refunds = 0, coupon = 0;
  for (const t of (D.amz && D.amz.fin) || []) { if (t[2] === 'Shipment' && t[9] && typeof t[9] === 'object') { const f = t[9]; pr += f['ProductCharges/OurPricePrincipal'] || 0; promo += -(f['PromoRebates/OurPriceDiscount'] || 0); cb += -(f['AmazonFees/Commission/Base'] || 0); ct += -(f['AmazonFees/Commission/Tax'] || 0); cp += f['AmazonFees/Commission/Promo'] || 0; } if (t[2] === 'ProductAdsPayment') adsPay += -(+t[7] || 0); if (t[2] === 'Refund') refunds += -(+t[7] || 0); if (t[2] === 'ServiceFee' && /Coupon/.test(t[8])) coupon += -(+t[7] || 0); }
  amz.promoRate = pr ? promo / pr : 0.186; amz.refBase = (pr - promo) ? cb / (pr - promo) : 0.15; amz.refTax = cb ? ct / cb : 0.033; amz.refDiscShare = cb ? cp / cb : 2 / 3;
  amz.adsU = amz.q ? adsPay / amz.q : 10.63; amz.retRate = amz.q && amz.list ? refunds / (amz.q * amz.list * (1 - amz.promoRate)) : 0.026; amz.couponU = amz.q ? coupon / amz.q : 0.3;
  // channel split for the cart while both channels had stock: weeks from the first Amazon sale until the cart sold out
  const wk = d => addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)), weeks = {};
  for (const r of (D.wf && D.wf.orders) || []) if (r[7] === '5C8N' && r[11] && !isTT(r)) { const k = wk(r[2]); (weeks[k] = weeks[k] || { wf: 0, amz: 0 }).wf += r[11]; }
  for (const r of amzO) { const k = wk(r[1]); (weeks[k] = weeks[k] || { wf: 0, amz: 0 }).amz += r[5]; }
  const both = Object.entries(weeks).filter(([k]) => amz.first && k >= wk(amz.first)).sort();
  const wfU = sum(both, ([, v]) => v.wf), amzU = sum(both, ([, v]) => v.amz), split = wfU + amzU ? amzU / (wfU + amzU) : 0.7;
  const disc = s => { const o = wf[s], b = (PR[s] || {}).base; return o && b && o.gross ? 1 - o.nmv / o.gross : null; };
  // sell-through while in stock: units ÷ days from the first sale to the stock-out (or to today if still in stock), at least 14 days
  const today = (D.meta && D.meta.today) || new Date().toISOString().slice(0, 10), inv = Object.fromEntries(((D.wf && D.wf.inv) || []).map(r => [r[0], +r[3] || 0])), ds = {}, vel = {};
  for (const r of (D.wf && D.wf.orders) || []) if (r[11] && !isTT(r) && r[7] !== '5C8N') (ds[r[7]] = ds[r[7]] || []).push([r[2], r[11]]);
  for (const [sk, arr] of Object.entries(ds)) { arr.sort((a, b) => a[0] < b[0] ? -1 : 1); const u = sum(arr, a => a[1]), st = arr[0][0], en = inv[sk] > 0 ? today : arr[arr.length - 1][0], days = Math.max(14, diffDays(st, en) + 1); vel[sk] = { v: u / days, d0: disc(sk) ?? (vanity.gross ? 1 - vanity.nmv / vanity.gross : 0.32), n: u, days, src: 'own' }; }
  { const cd = [...((D.wf && D.wf.orders) || []).filter(r => r[7] === '5C8N' && r[11] && !isTT(r)).map(r => r[2]), ...amzO.map(r => r[1])].sort(), en = inv['5C8N'] > 0 ? today : cd[cd.length - 1], days = amz.first ? Math.max(14, diffDays(amz.first, en) + 1) : 30;
    vel['5C8N'] = { v: (wfU + amzU) / days, d0: disc('5C8N') ?? 0.44, n: wfU + amzU, days, src: 'own' }; }
  const velOf = sk => { const px = P2.proxy[sk]; if (px && vel[px[0]]) return { ...vel[px[0]], v: vel[px[0]].v * px[1], src: px[0] + (px[1] !== 1 ? ' ×' + px[1] : '') };
    if (vel[sk] && vel[sk].n >= 2) return vel[sk]; const col = (PR[sk] || {}).col, sib = Object.entries(vel).filter(([k, v]) => k !== '5C8N' && (PR[k] || {}).col === col && v.n >= 2);
    return sib.length ? { v: sum(sib, x => x[1].v) / sib.length, d0: sum(sib, x => x[1].d0) / sib.length, n: 0, days: 0, src: col + ' avg' } : { v: 2 / 30, d0: 0.32, n: 0, days: 0, src: 'default' }; };
  return { vel, velOf, wf, vanity, cartWf, amz, weeks: Object.entries(weeks).sort(), split, wfU, amzU, disc, vanDisc: vanity.gross ? 1 - vanity.nmv / vanity.gross : 0.32,
    brr: (D.incidentStats && D.incidentStats.brrRate) || 0.031, wmr: (D.assump && D.assump.wmr) || 0.75 };
}
function p2Run(key, H, o = {}) {
  const sc = P2.sc[key], PR = D.products || {}, po = (D.pos || []).find(p => /2nd/i.test(p.id)) || { items: [] }, po1 = (D.pos || [])[0] || {};
  const dd = o.dd ?? 0, adsK = o.adsK ?? 1, px = o.px ?? 0, dutyV = o.dutyV ?? sc.dutyV, W = sc.days;
  const cbm = +po.cbm || 0, logiTot = sum(po.items, i => i[1] * Math.max(0, i[3] - i[2] * 1.25)), qAll = sum(po.items, i => i[1]);
  const adsV = (sc.adsV ?? (H.vanity.gross ? H.vanity.ads / H.vanity.gross : 0.059)) * adsK, adsCartWf = (sc.adsCartWf ?? (H.cartWf.q ? H.cartWf.ads / H.cartWf.q : 11.7)) * adsK, adsAmz = (sc.adsAmz ?? H.amz.adsU) * adsK;
  const retV = sc.retV ?? H.brr, retC = sc.retC ?? H.amz.retRate;
  const start = addDays(P2.eta, sc.recv), end = P2.end, free = addDays(start, 89), nMax = diffDays(start, end) + 1;

  const months = []; for (let m = '2026-09'; m <= end.slice(0, 7); m = addDays(m + '-01', 32).slice(0, 7)) months.push(m);
  const cash = Object.fromEntries(months.map(m => [m, 0])), units = Object.fromEntries(months.map(m => [m, { wf: 0, amz: 0, v: 0 }]));
  const MK = ['u', 'uV', 'uC', 'rev', 'gmv', 'nmv', 'ngmv', 'promo', 'ads', 'cogs', 'fob', 'whs', 'mcf', 'plat', 'dda', 'ret', 'dmg', 'tt', 'cRev', 'cPromo', 'cDda', 'cRet', 'cPlat', 'cMcf', 'cWhs', 'cHold', 'cAds', 'cLog', 'cDuty', 'cFob', 'cDep', 'cBal', 'cFix', 'uBuyV', 'uBuyC'];
  const Mo = Object.fromEntries(months.map(m => [m, Object.fromEntries(MK.map(k => [k, 0]))])), acc = (d, k, v) => { const m = d.slice(0, 7); (Mo[m] || Mo[months[months.length - 1]])[k] += v; };
  // cc: record a cash movement in its template row (amounts positive; cRev is the inflow, every other key is an outflow)
  const CGPAY = d => addDays(d.slice(0, 7) + '-01', 68);   // CastleGate bills monthly in arrears, Net 30 → paid two months after the month of service
  const cc = (d, k, v) => { if (!v) return; let m = d.slice(0, 7); if (m > end.slice(0, 7)) m = months[months.length - 1]; if (cash[m] == null) return; cash[m] += k === 'cRev' ? v : -v; Mo[m][k] += v; };
  const T = { gross: 0, promo: 0, nmv: 0, dda: 0, ref: 0, coupon: 0, fob: 0, duty: 0, customs: 0, freight: 0, unload: 0, ful: 0, mcf: 0, ads: 0, dmg: 0, ret: 0, tt: 0, store: 0, fixed: 0, sold: 0, sold90: 0, left: 0, leftVal: 0, qty: 0, wfU: 0, amzU: 0, dmgU: 0, ttU: 0 };
  const rows = [], xrows = [], clamp = v => Math.min(0.85, Math.max(0, v));
  const trk = (rm, d, u, w, a, rev, nmv) => { const m = d.slice(0, 7), o = rm[m] = rm[m] || { u: 0, wf: 0, amz: 0, rev: 0, nmv: 0 }; o.u += u; o.wf += w; o.amz += a; o.rev += rev; o.nmv += nmv; };
  const ttList = ['V96I', 'CQ6J', '52N8', 'KFFX'];
  for (const [s, q, fob, cogs] of po.items) {
    const pr = PR[s] || {}, sz = +pr.size || (s === '5C8N' ? 0 : 36), cart = s === '5C8N', logi = Math.max(0, cogs - fob * 1.25);
    const duty = cart ? sc.dutyC : dutyV, landed = fob * (1 + duty + P2.mpfHmf) + logi + P2.broker / qAll, unload = (po1.unload && po1.unload[s]) ?? P2.unloadDef(sz), ful = P2.ful(sz);
    const ft3 = cbm && logiTot ? cbm * 35.315 * logi / logiTot : 0;
    const tt = Math.min(q, cart ? sc.ttC : (ttList.indexOf(s) > -1 && ttList.indexOf(s) < sc.ttV ? 1 : 0)), dmg = cart ? sc.dmgC : sc.dmgV, ret = cart ? retC : retV, retW = cart ? 0 : retV, share = cart ? H.split : 0;
    const N = q - tt;   // every unit is sold and invoiced; incidents are charged back as a cost line
    // demand → promotion: required rate to sell out by the deadline vs. the SKU's own rate (× scenario demand)
    const vh = H.velOf(s), d0 = vh.d0, req = N / W, liq = P2.liq[s];
    let dSku, vDay;
    if (liq != null) { dSku = liq; vDay = req; }
    else { const v0 = vh.v * sc.dem; dSku = Math.min(P2.maxDisc, d0 + sc.up, Math.max(Math.max(0, d0 - sc.cut), d0 + (req / v0 - 1) / P2.elast)); vDay = v0 * Math.max(0.1, 1 + P2.elast * (dSku - d0)); }
    const base = (pr.base || 0) * (1 + px), dk = clamp(dSku + dd), wfNmv = base * (1 - dk);
    const amzList = H.amz.list * (1 + px), amzDisc = clamp(H.amz.promoRate + (dSku - d0) + dd), amzNmv = amzList * (1 - amzDisc), refRate = H.amz.refBase * (1 + H.amz.refTax) * (sc.refDisc ? 1 - H.amz.refDiscShare : 1);
    // daily pace from the plan: units of each plan month ÷ days of that phase; after day 90 the average pace
    const plan = P2.plan[s], pSum = plan ? plan.reduce((a, b) => a + b, 0) : 0, PH = P2.phase, k = liq != null ? 1 : Math.min(1, vDay / req);
    const paceAt = i => { if (!pSum) return req; let c = 0; for (let p = 0; p < PH.length; p++) { c += PH[p]; if (i < c) return plan[p] / PH[p] * N / pSum; } return req; };
    let sellDays = N > 0 ? nMax : 0, cumR = 0; const cs = [];
    let stock = q - tt, sold = 0, sold90 = 0, storeC = 0, wfU = 0, amzU = 0, dmgU = 0, incC = 0, amzCum = 0; const rm = {};
    for (let i = 0; sold < N - 1e-9 && i < nMax; i++) {
      // units are whole: cumulative sales follow the daily rate rounded down, so each day sells 0, 1, 2… units
      cumR += paceAt(i) * k; const d = addDays(start, i), paid = Math.min(N, Math.floor(cumR + 1e-9)) - sold;
      stock -= paid; sold += paid; dmgU += paid * dmg; if (i < 90) sold90 += paid; if (sold >= N && sellDays === nMax) sellDays = i + 1; cs.push(sold);
      const aC = Math.round(share * (sold)), a = aC - amzCum, w = paid - a; amzCum = aC; wfU += w; amzU += a; const m = d.slice(0, 7); if (units[m]) { units[m].wf += w; units[m].amz += a; if (!cart) units[m].v += paid; }
      // cash timing: Wayfair pays 61 days after shipping, Amazon ~14 days; CastleGate bills the next month; ads same month
      const adsD = cart ? w * adsCartWf + a * adsAmz : w * base * adsV, incW = w * dmg * wfNmv, incA = a * dmg * amzNmv, dmgFul = w * dmg * ful + a * dmg * P2.mcf; incC += incW + incA + dmgFul;
      const wp = addDays(d, 61), ap = addDays(d, 14);   // Wayfair pays 61 days after shipping; Amazon settles ~14 days after the order
      cc(wp, 'cRev', w * base); cc(wp, 'cPromo', w * (base - wfNmv)); cc(wp, 'cDda', w * wfNmv * 0.04); cc(wp, 'cRet', w * wfNmv * retW * H.wmr);
      cc(ap, 'cRev', a * amzList); cc(ap, 'cPromo', a * (amzList - amzNmv)); cc(ap, 'cPlat', a * amzNmv * refRate + a * H.amz.couponU); cc(ap, 'cRet', a * amzNmv * ret);
      cc(wp, 'cInc', incW); cc(ap, 'cInc', incA); cc(CGPAY(d), 'cWhs', w * ful + w * dmg * ful); cc(CGPAY(d), 'cMcf', a * P2.mcf + a * dmg * P2.mcf);
      cc(d, 'cAds', adsD);
      // accrual (by sale month), as in the sheet's Summary PnL
      const rtl = (pr.retail || base) * (1 + px);
      trk(rm, d, paid, w, a, w * base + a * amzList, w * wfNmv + a * amzNmv); acc(d, 'u', paid); acc(d, cart ? 'uC' : 'uV', paid); acc(d, 'rev', w * base + a * amzList); acc(d, 'gmv', w * rtl + a * amzList); acc(d, 'nmv', w * wfNmv + a * amzNmv);
      acc(d, 'ngmv', w * rtl * (base ? wfNmv / base : 1) + a * amzNmv); acc(d, 'promo', w * (base - wfNmv) + a * (amzList - amzNmv)); acc(d, 'ads', adsD);
      acc(d, 'cogs', paid * (landed - P2.broker / qAll)); acc(d, 'fob', paid * fob); acc(d, 'whs', w * ful); acc(d, 'mcf', a * P2.mcf); acc(d, 'plat', a * amzNmv * refRate + a * H.amz.couponU);
      acc(d, 'dda', w * wfNmv * 0.04); acc(d, 'ret', w * wfNmv * retW * H.wmr + a * amzNmv * ret + (cart ? a * ret * landed : 0)); acc(d, 'dmg', incW + incA + dmgFul);
      if (i >= 90 && stock > 0.0001) { const r = (P2.store.find(([lim]) => i + 1 <= lim) || [0, 1.4])[1], c = stock * ft3 * r / 30.4; storeC += c; acc(d, 'whs', c); cc(CGPAY(d), 'cHold', c); }
    }
    stock = Math.max(0, stock);
    const gross = wfU * base + amzU * amzList, nmv = wfU * wfNmv + amzU * amzNmv;
    const r = { v0m: vh.v * 30.4, src: vh.src, d0, dSku, vDaym: vDay * 30.4, sellDays, cs, liq: liq != null, mo: rm, s, name: pr.name || s, size: sz, cart, q, tt, sold, sold90, left: stock, wfU, amzU, dmgU, base, wfNmv, amzList, amzNmv, dk, amzDisc, landed, fob, logi, duty, unload, ful, ft3,
      gross, promo: gross - nmv, nmv, dda: wfU * wfNmv * 0.04, ref: amzU * amzNmv * refRate, coupon: amzU * H.amz.couponU,
      cogsSold: sold * landed, fobSold: sold * fob, dutySold: sold * fob * (duty + P2.mpfHmf), freightSold: sold * logi, unloadAll: q * unload,
      fulC: wfU * ful, mcfC: amzU * P2.mcf, ads: cart ? wfU * adsCartWf + amzU * adsAmz : wfU * base * adsV,
      dmgC: incC, retC: wfU * wfNmv * retW * H.wmr + amzU * amzNmv * ret + amzU * ret * (cart ? landed : 0),
      ttC: tt * (landed + ful), store: storeC };
    r.profit = r.nmv - r.dda - r.ref - r.coupon - r.cogsSold - r.unloadAll - r.fulC - r.mcfC - r.ads - r.dmgC - r.retC - r.ttC - r.store;
    rows.push(r);
    T.gross += r.gross; T.nmv += r.nmv; T.dda += r.dda; T.ref += r.ref; T.coupon += r.coupon; T.fob += r.fobSold; T.duty += r.dutySold; T.freight += r.freightSold; T.unload += r.unloadAll; T.ful += r.fulC; T.mcf += r.mcfC; T.ads += r.ads; T.dmg += r.dmgC; T.ret += r.retC; T.tt += r.ttC; T.store += r.store;
    T.sold += sold; T.sold90 += sold90; T.qty += q; T.wfU += wfU; T.amzU += amzU; T.dmgU += dmgU; T.ttU += tt;
    // purchasing: 30% deposit / 70% balance as in the sheet's terms (deposit Sep 2026, balance Nov 2026 before the vessel left); freight invoice due 8 Jan; duty at entry
    cc('2026-09-15', 'cDep', q * fob * 0.3); cc('2026-11-15', 'cBal', q * fob * 0.7); acc('2026-11-15', cart ? 'uBuyC' : 'uBuyV', q);
    cc('2027-01-08', 'cLog', q * logi); cc(addDays(P2.eta, -4), 'cDuty', q * fob * (duty + P2.mpfHmf)); cc(CGPAY(start), 'cWhs', q * unload); acc(start, 'whs', q * unload);
  }
  cc(addDays(P2.eta, -4), 'cDuty', P2.broker); acc(start, 'cogs', P2.broker);
  // shipment 1 units still in CastleGate (past their 90 free days on 31 Dec): sold slowly from 1 Jan, paying storage until gone. FOB, freight and duty were paid in 2026.
  { const p1 = (D.pos || [])[0] || { items: [] }, r1 = p1.recv || '2026-10-02', inv = (D.wf && D.wf.inv) || [], W1 = P2.s1Days[key], s1start = '2027-01-01', ft3k = cbm && logiTot ? cbm * 35.315 / logiTot : 0;
    for (const [sku, , fob1, cogs1] of p1.items) { const iv = inv.find(x => x[0] === sku), q1 = iv ? +iv[3] || 0 : 0; if (!q1) continue;
      const pr = PR[sku] || {}, cart = sku === '5C8N', sz = +pr.size || (cart ? 0 : 36), ful = P2.ful(sz), base = (pr.base || 0) * (1 + px), dh = P2.liq[sku] ?? H.disc(sku) ?? (cart ? 0.44 : H.vanDisc), wfNmv = base * (1 - clamp(dh + dd));
      const amzList = H.amz.list * (1 + px), amzNmv = amzList * (1 - clamp(H.amz.promoRate + dd)), refRate = H.amz.refBase * (1 + H.amz.refTax) * (sc.refDisc ? 1 - H.amz.refDiscShare : 1);
      const share = cart ? H.split : 0, ret = cart ? retC : retV, retW = cart ? 0 : retV, ft3 = ft3k * Math.max(0, cogs1 - fob1 * 1.25), rtl = (pr.retail || base) * (1 + px);
      let stock = q1; const rm = {}; xrows.push({ s: sku, name: pr.name || sku, cart, q: q1, landed: cogs1, base, wfNmv, amzNmv, mo: rm, s1: true });
      let s1c = 0; for (let i = 0; i < W1; i++) { const cT = Math.min(q1, Math.floor(q1 / W1 * (i + 1) + 1e-9)), paid = cT - s1c; s1c = cT; const d = addDays(s1start, i), a = Math.round(share * cT) - Math.round(share * (cT - paid)), w = paid - a, adsD = cart ? w * adsCartWf + a * adsAmz : w * base * adsV;
        stock -= paid; const wp = addDays(d, 61), ap = addDays(d, 14);
        cc(wp, 'cRev', w * base); cc(wp, 'cPromo', w * (base - wfNmv)); cc(wp, 'cDda', w * wfNmv * 0.04); cc(wp, 'cRet', w * wfNmv * retW * H.wmr);
        cc(ap, 'cRev', a * amzList); cc(ap, 'cPromo', a * (amzList - amzNmv)); cc(ap, 'cPlat', a * amzNmv * refRate); cc(ap, 'cRet', a * amzNmv * ret);
        cc(CGPAY(d), 'cWhs', w * ful); cc(CGPAY(d), 'cMcf', a * P2.mcf); cc(d, 'cAds', adsD);
        const age = diffDays(r1, d) + 1, rate = (P2.store.find(([lim]) => age <= lim) || [0, 1.4])[1], stc = Math.max(0, stock) * ft3 * rate / 30.4; cc(CGPAY(d), 'cHold', stc); acc(d, 'whs', stc);
        trk(rm, d, paid, w, a, w * base + a * amzList, w * wfNmv + a * amzNmv); acc(d, 'u', paid); acc(d, cart ? 'uC' : 'uV', paid); acc(d, 'rev', w * base + a * amzList); acc(d, 'gmv', w * rtl + a * amzList); acc(d, 'nmv', w * wfNmv + a * amzNmv);
        acc(d, 'ngmv', w * rtl * (base ? wfNmv / base : 1) + a * amzNmv); acc(d, 'promo', w * (base - wfNmv) + a * (amzList - amzNmv)); acc(d, 'ads', adsD);
        acc(d, 'cogs', paid * cogs1); acc(d, 'fob', paid * fob1); acc(d, 'whs', w * ful); acc(d, 'mcf', a * P2.mcf); acc(d, 'plat', a * amzNmv * refRate); acc(d, 'dda', w * wfNmv * 0.04); acc(d, 'ret', w * wfNmv * retW * H.wmr + a * amzNmv * ret); } } }
  const Wx = Math.ceil(Math.max(1, ...rows.map(r => r.sellDays))), sellout = addDays(start, Wx - 1);   // shipment 2 is sold out when its slowest SKU is
  const selling = months.filter(m => m >= start.slice(0, 7) && m <= sellout.slice(0, 7));
  T.fixed = selling.length * (P2.fixed.wf + P2.fixed.amz); selling.forEach(m => { cc(m + '-15', 'cFix', P2.fixed.wf + P2.fixed.amz); Mo[m].plat += P2.fixed.wf + P2.fixed.amz; });
  T.promo = T.gross - T.nmv; T.customs = P2.broker; T.cogs = T.fob + T.duty + T.freight + T.customs;
  T.profit = T.nmv - T.dda - T.ref - T.coupon - T.cogs - T.unload - T.ful - T.mcf - T.ads - T.dmg - T.ret - T.tt - T.store - T.fixed;
  T.margin = T.nmv ? T.profit / T.nmv : 0; T.profitEx = T.profit + T.dmg; T.marginEx = T.nmv ? T.profitEx / T.nmv : 0;
  const vr = rows.filter(r => !r.cart), cr = rows.find(r => r.cart) || {};
  T.vanDisc = sum(vr, r => r.wfU * r.base) ? 1 - sum(vr, r => r.wfU * r.wfNmv) / sum(vr, r => r.wfU * r.base) : 0;
  let c = 0; const cum = months.map(m => (c += cash[m]));
  const pay = months.find((m, i) => i > 0 && cum[i] >= 0 && cum[i - 1] < 0) || null, trough = Math.min(...cum);
  return { key, sc, W: Wx, deadline: W, dd, start, free, sellout, T, rows, xrows, cart: cr, Mo, months, cash, cum, pay, trough, units, adsV, adsCartWf, adsAmz, retV, retC };
}
// bisection: find x in [lo, hi] where p2Run(...).T.profit crosses zero (profit falls as x rises when dir = -1)
function p2Solve(key, H, field, lo, hi, base = {}, metric = 'profit') {
  const f = x => p2Run(key, H, { ...base, [field]: x }).T[metric];
  let a = lo, b = hi, fa = f(a), fb = f(b);
  if (fa * fb > 0) return null;
  for (let k = 0; k < 40; k++) { const m = (a + b) / 2, fm = f(m); if (fa * fm <= 0) { b = m; fb = fm; } else { a = m; fa = fm; } }
  return (a + b) / 2;
}
// ---- BOD-friendly charts for the projection tab: every bar carries its value, no reading off axes
function p2DivBars(items, { h = 280, w = CW('half'), fmt = usd } = {}) {
  // items: [{label, v, color, note}] — vertical bars that can go below zero, value printed on each bar
  const L = 16, R = 16, T = 34, B = 56, cw = w - L - R, ch = h - T - B, n = items.length, band = cw / n, bw = Math.min(120, band * 0.56);
  const hi = Math.max(0, ...items.map(i => i.v)), lo = Math.min(0, ...items.map(i => i.v)), span = (hi - lo) || 1, y = v => T + (hi - v) / span * ch;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="bars"><line class="axis" x1="${L}" x2="${w - R}" y1="${y(0)}" y2="${y(0)}"/>`;
  items.forEach((it, i) => { const x = L + band * i + (band - bw) / 2, y0 = y(Math.max(0, it.v)), y1 = y(Math.min(0, it.v));
    s += `<g data-tip="${esc(tipRows(it.label, [['', fmt(it.v)], ...(it.note ? [['', it.note]] : [])]))}"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ch}"/><path class="bar" d="${rr(x, y0, bw, Math.max(2, y1 - y0), 6)}" fill="${it.color}"/>
      <text class="p2-big-lbl" x="${x + bw / 2}" y="${it.v >= 0 ? y0 - 10 : y1 - 12}" text-anchor="middle" style="fill:${it.v < 0 ? '#fff' : 'currentColor'}">${esc(fmt(it.v))}</text>
      <text x="${x + bw / 2}" y="${h - 30}" text-anchor="middle" class="p2-axis-lbl">${esc(it.label)}</text>${it.note ? `<text x="${x + bw / 2}" y="${h - 12}" text-anchor="middle" class="p2-axis-sub">${esc(it.note)}</text>` : ''}</g>`; });
  return `<div class="chart">${s}</svg></div>`;
}
function p2Gantt(rows, { from, to, w = CW('half'), marks = [] } = {}) {
  // rows: [{label, color, start, end, free, endLbl}] — one bar per scenario from receipt to sell-out, the 90-day free-storage line drawn on each row
  const L = 112, R = 70, T = 30, rowH = 46, h = T + rows.length * rowH + 14, span = diffDays(from, to) || 1, x = d => L + (w - L - R) * diffDays(from, d) / span;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="timeline">`;
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addDays(m + '-01', 32).slice(0, 7)) { const xx = x(m + '-01'); if (xx < L - 1) continue; s += `<line x1="${xx}" x2="${xx}" y1="${T - 6}" y2="${h - 10}" stroke="var(--grid)"/><text x="${xx + 4}" y="${T - 12}" class="p2-axis-sub">${esc(mLabel(m))}</text>`; }
  rows.forEach((r, i) => { const yy = T + i * rowH + 8, x0 = x(r.start), x1 = x(r.end), xf = x(r.free);
    s += `<text x="${L - 12}" y="${yy + 19}" text-anchor="end" class="p2-axis-lbl">${esc(r.label)}</text>
      <path d="${rr(x0, yy, Math.max(4, x1 - x0), 28, 8)}" fill="${r.color}" fill-opacity=".9"/>
      ${r.over ? `<path d="${rr(xf, yy, Math.max(0, x1 - xf), 28, 0)}" fill="url(#p2hatch)"/>` : ''}
      <line x1="${xf}" x2="${xf}" y1="${yy - 4}" y2="${yy + 32}" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/>
      <text x="${x1 + 8}" y="${yy + 19}" class="p2-axis-lbl">${esc(r.endLbl)}</text>`; });
  return `<div class="chart">${s}<defs><pattern id="p2hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="#0003"/></pattern></defs></svg></div>`;
}
function p2CashChart(labels, net, cum, { h = 300, w = CW('full'), fmt = usdK } = {}) {
  // monthly net cash as green/red bars + the running total as a line, with the lowest point and the end value called out
  const PL = 64, PR = 90, T = 28, B = 34, cw = w - PL - PR, ch = h - T - B, n = labels.length, band = cw / n, bw = Math.min(40, band * 0.5);
  const all = [...net, ...cum, 0], hi = Math.max(...all), lo = Math.min(...all), sc = nice(Math.max(hi, -lo)), step = sc.step;
  const top = Math.ceil(hi / step) * step, bot = Math.floor(lo / step) * step, y = v => T + (top - v) / ((top - bot) || 1) * ch, good = cssv('--good'), crit = cssv('--crit');
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="cash"><g class="grid">`;
  for (let v = bot; v <= top + 1e-9; v += step) s += `<line x1="${PL}" x2="${w - PR}" y1="${y(v)}" y2="${y(v)}"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end">${esc(fmt(v))}</text>`;
  s += `</g><line class="axis" x1="${PL}" x2="${w - PR}" y1="${y(0)}" y2="${y(0)}"/>`;
  const cx = i => PL + band * i + band / 2;
  net.forEach((v, i) => { const y0 = y(Math.max(0, v)), y1 = y(Math.min(0, v));
    s += `<g data-tip="${esc(tipRows(labels[i], [['Net cash', usd(v)], ['Cumulative', usd(cum[i])]]))}"><rect class="hit" x="${PL + band * i}" y="${T}" width="${band}" height="${ch}"/><path class="bar" d="${rr(cx(i) - bw / 2, y0, bw, Math.max(1, y1 - y0), 4)}" fill="${v >= 0 ? good : crit}" fill-opacity=".85"/>${Math.abs(v) >= 50 ? `<text x="${cx(i)}" y="${v >= 0 ? y0 - 6 : y1 + 14}" text-anchor="middle" class="p2-axis-sub" style="fill:${v >= 0 ? cssv('--good-ink') : cssv('--crit-ink')};font-weight:700">${esc((v >= 0 ? '+' : '−') + usdK(Math.abs(v)))}</text>` : ''}</g>
      <text x="${cx(i)}" y="${h - 12}" text-anchor="middle" class="p2-axis-sub">${esc(labels[i])}</text>`; });
  s += `<polyline fill="none" stroke="currentColor" stroke-width="2.5" points="${cum.map((v, i) => `${cx(i)},${y(v)}`).join(' ')}"/>`;
  cum.forEach((v, i) => { s += `<circle cx="${cx(i)}" cy="${y(v)}" r="3.5" fill="currentColor"/>`; });
  const iMin = cum.indexOf(Math.min(...cum)), iEnd = cum.length - 1;
  s += `<text x="${cx(iMin)}" y="${y(cum[iMin]) + 22}" text-anchor="middle" class="p2-big-lbl" fill="${crit}">${esc(usd(cum[iMin]))}</text><text x="${cx(iMin)}" y="${y(cum[iMin]) + 38}" text-anchor="middle" class="p2-axis-sub">${esc(L('lowest point', 'thấp nhất'))}</text>`;
  if (iEnd !== iMin) s += `<text x="${cx(iEnd) + 10}" y="${y(cum[iEnd]) + 5}" class="p2-big-lbl">${esc(usd(cum[iEnd]))}</text>`;
  return `<div class="chart">${s}</svg></div><div class="legend"><span><i style="background:${good}"></i>${L('Month cash in > out', 'Tháng thu > chi')}</span><span><i style="background:${crit}"></i>${L('Month cash out > in', 'Tháng chi > thu')}</span><span><i style="background:currentColor;height:3px"></i>${L('Running total since Jan 2026', 'Cộng dồn từ 1/2026')}</span></div>`;
}
function p2UnitsChart(months, act, fc, keys, cols, names, { h = 330, w = CW('full'), todayLbl = '' } = {}) {
  // months: ['2026-10',…]; act[m] = {wf, amz} for months already sold (actual); fc[k][m] = units for each scenario in projected months
  const PL = 44, PR = 12, T = 46, B = 34, cw = w - PL - PR, ch = h - T - B, band = cw / months.length, isA = m => !!act[m];
  const vals = months.flatMap(m => isA(m) ? [act[m].wf + act[m].amz] : keys.map(k => (fc[k][m] || 0))), sc = nice(Math.max(1, ...vals)), y = v => T + ch - v / sc.max * ch;
  const nA = months.filter(isA).length, xs = PL + band * nA, wfC = cssv('--s1'), amzC = '#d9a066';
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="units"><defs><pattern id="p2fc" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.5" height="6" fill="#fff" fill-opacity=".45"/></pattern></defs>`;
  if (nA < months.length) s += `<rect x="${xs}" y="${T - 34}" width="${w - PR - xs}" height="${ch + 34}" fill="currentColor" fill-opacity=".035" rx="10"/>`;
  s += `<g class="grid">`; for (let v = 0; v <= sc.max + 1e-9; v += sc.step) s += `<line x1="${PL}" x2="${w - PR}" y1="${y(v)}" y2="${y(v)}"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`; s += `</g>`;
  if (nA) s += `<text x="${PL + 6}" y="${T - 20}" class="p2-axis-lbl">${esc(L('ACTUAL', 'THỰC TẾ'))}</text>`;
  if (nA < months.length) s += `<text x="${xs + 10}" y="${T - 20}" class="p2-axis-lbl">${esc(L('PROJECTION', 'DỰ PHÓNG'))}</text>`;
  if (nA && nA < months.length) s += `<line x1="${xs}" x2="${xs}" y1="${T - 34}" y2="${h - B}" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${xs - 6}" y="${T - 20}" text-anchor="end" class="p2-axis-sub">${esc(todayLbl)}</text>`;
  months.forEach((m, i) => { const x0 = PL + band * i;
    if (isA(m)) { const a = act[m], bw = Math.min(54, band * 0.5), x = x0 + (band - bw) / 2, t = a.wf + a.amz;
      s += `<g data-tip="${esc(tipRows(mLabel(m) + ' · ' + L('actual', 'thực tế'), [['Wayfair', n0(a.wf), wfC], ['Amazon', n0(a.amz), amzC], [L('Total', 'Tổng'), n0(t)]]))}"><rect class="hit" x="${x0}" y="${T}" width="${band}" height="${ch}"/>
        <path class="bar" d="${rr(x, y(a.wf), bw, Math.max(0, y(0) - y(a.wf)), a.amz ? 0 : 5)}" fill="${wfC}"/>${a.amz ? `<path class="bar" d="${rr(x, y(t), bw, Math.max(0, y(a.wf) - y(t)), 5)}" fill="${amzC}"/>` : ''}
        <text class="p2-big-lbl" x="${x + bw / 2}" y="${y(t) - 8}" text-anchor="middle">${n0(t)}</text></g>`; }
    else { const G = keys.length, bw = Math.min(24, band * 0.24), gap = 4, gw = G * bw + (G - 1) * gap, xg = x0 + (band - gw) / 2;
      s += `<g data-tip="${esc(tipRows(mLabel(m) + ' · ' + L('projection', 'dự phóng'), keys.map(k => [names[k], n0(fc[k][m] || 0), cols[k]])))}"><rect class="hit" x="${x0}" y="${T}" width="${band}" height="${ch}"/>`;
      keys.forEach((k, j) => { const v = fc[k][m] || 0, x = xg + j * (bw + gap); if (v < 0.5) return;
        s += `<path d="${rr(x, y(v), bw, Math.max(0, y(0) - y(v)), 4)}" fill="${cols[k]}" fill-opacity=".8"/><path d="${rr(x, y(v), bw, Math.max(0, y(0) - y(v)), 4)}" fill="url(#p2fc)"/><text x="${x + bw / 2}" y="${y(v) - 6}" text-anchor="middle" class="p2-axis-sub" style="font-weight:700">${Math.round(v)}</text>`; });
      s += `</g>`; }
    s += `<text x="${x0 + band / 2}" y="${h - 12}" text-anchor="middle" class="p2-axis-sub">${esc(mLabel(m))}</text>`; });
  s += `<line class="axis" x1="${PL}" x2="${w - PR}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
  return `<div class="chart">${s}</div><div class="legend"><span><i style="background:${wfC}"></i>${L('Actual · Wayfair', 'Thực tế · Wayfair')}</span><span><i style="background:${amzC}"></i>${L('Actual · Amazon', 'Thực tế · Amazon')}</span>${keys.map(k => `<span><i style="background:${cols[k]};opacity:.8;background-image:repeating-linear-gradient(45deg,#fff7 0 2px,transparent 2px 5px)"></i>${L('Projection · ', 'Dự phóng · ')}${esc(names[k])}</span>`).join('')}</div>`;
}
function viewProj2() {
  const po = (D.pos || []).find(p => /2nd/i.test(p.id));
  if (!po) return pageHead(L('Projection Plan · 2nd Shipment', 'Projection Plan · Lô hàng 2'), '') + `<div class="empty">${L('No 2nd Shipment PO in the data yet', 'Chưa có PO lô 2 trong dữ liệu')}</div>`;
  const H = p2Hist(), KEYS = ['worst', 'base', 'best'];
  const R = { worst: p2Run('worst', H), base: p2Run('base', H), best: p2Run('best', H) }, ddB = p2Solve('base', H, 'dd', -0.4, 0.6) ?? 0;   // ddB: extra promotion Base could still absorb and break even
  // other ways for Base to break even at today's promotion depth
  const lvAds = p2Solve('base', H, 'adsK', 0, 3), lvPx = p2Solve('base', H, 'px', -0.3, 0.6), atHist = p2Run('base', H, { dd: 0 }).T.profit;
  const dutyHit = R.base.T.profit - p2Run('base', H, { dutyV: P2.dutyRisk }).T.profit;
  const C = SER(), COL = { worst: cssv('--crit'), base: C[2], best: cssv('--good') }, NM = { worst: 'Worst Case', base: 'Base Case', best: 'Best Case' };
  const U2 = v => usd(v, 2), B = R.base;
  // ---- hero: three scenario cards
  const hero = `<div class="grid g-3 p2-hero">${KEYS.map(k => { const r = R[k], t = r.T; return `<section class="card glass p2-sc" style="--scc:${COL[k]}"><div class="p2-tag">${NM[k]}</div>
    ${(() => { const z = v => Math.abs(v) < 0.5 ? 0 : v, big = t.profit; return `<div class="p2-big ${big < -0.5 ? 'neg' : ''}">${usd(z(big))}</div><div class="sub">${L('Profit after incidents', 'Lợi nhuận sau sự cố')} · ${pct(t.margin, 1)} ${L('of net revenue', 'trên doanh thu thực')}</div>
    <div class="p2-inc"><span>${L('Before incidents', 'Trước sự cố')}<b class="${z(t.profitEx) < 0 ? 'neg' : ''}">${usd(z(t.profitEx))}</b></span><span>${L('Incidents', 'Sự cố')}<b class="neg">−${usd(t.dmg)}</b></span><span>${L('After incidents', 'Sau sự cố')}<b class="${z(t.profit) < 0 ? 'neg' : ''}">${usd(z(t.profit))}</b></span></div>`; })()}
    <div class="p2-kv"><span>${L('Net revenue (after promotion)', 'Doanh thu thực (sau khuyến mãi)')}</span><b>${usd(t.nmv)}</b><span>${L('Rev at base cost', 'Rev theo base cost')}</span><b>${usd(t.gross)}</b><span>${L('Promotion + ads / Rev', 'Khuyến mãi + quảng cáo / Rev')}</span><b>${pct((t.promo + t.ads) / (t.gross || 1), 1)}</b><span>${L('Units sold', 'Số lượng bán')}</span><b>${n0(t.sold)} / ${n0(t.qty)}</b><span>${L('Sold out', 'Bán hết sau')}</span><b>${r.W} ${L('days', 'ngày')} · ${dV(r.sellout)}</b><span>${L('Sold in 90 free days', 'Bán trong 90 ngày miễn phí')}</span><b>${pct(t.sold90 / Math.max(t.sold, 1e-9))}</b><span>${L('Avg discount vanity / cart (WF)', 'Giảm giá TB vanity / kệ (WF)')}</span><b>${pct(t.vanDisc, 1)} / ${pct(r.cart.dk || 0, 1)}</b><span>${L('Cash payback', 'Hoàn vốn tiền mặt')}</span><b>${r.pay ? mLabel(r.pay) : L('after Aug ’27', 'sau 8/2027')}</b></div>
    <div class="sub">${L('Received by Wayfair', 'Wayfair nhập kho')} ${dV(r.start)} · ${L('free storage until', 'miễn phí lưu kho tới')} ${dV(r.free)}</div></section>`; }).join('')}</div>`;
  // ---- timeline
  const tl = `<div class="p2-tl">${P2.track.map(([l, d, done]) => `<div class="${done ? 'done' : ''}"><i></i><b>${dV(d)}</b><span>${esc(l)}</span></div>`).join('')}<div class="free"><i></i><b>${dV(B.free)}</b><span>${L('End of 90 free storage days (Base)', 'Hết 90 ngày miễn phí lưu kho (Base)')}</span></div></div>
    <p class="sub">${L(`Plan ETA in the sheet: ${dV(P2.planEta)}. Partner Home (as of ${dV(P2.asOf)}): warehouse ETA ${dV('2027-01-26')}, +7 days, because the container trans-ships in Ningbo and Cartagena. Destination is CastleGate <b>Jacksonville (FL)</b>, not Cranbury NJ. Container ${esc(po.container || '')} · B/L ${esc(po.bl || '')}.`, `ETA trong sheet: ${dV(P2.planEta)}. Partner Home (cập nhật ${dV(P2.asOf)}): ETA kho ${dV('2027-01-26')}, trễ 7 ngày do chuyển tải ở Ningbo và Cartagena. Kho nhận là CastleGate <b>Jacksonville (FL)</b>, không phải Cranbury NJ. Container ${esc(po.container || '')} · B/L ${esc(po.bl || '')}.`)}</p>`;
  // ---- drivers table
  const pc = v => pct(v, 1), drv = [
    [L('Received by Wayfair (day 1)', 'Wayfair báo nhập kho (ngày 1)'), k => dV(R[k].start), L('CastleGate Jacksonville ETA 26 Jan + receiving days', 'ETA CastleGate Jacksonville 26/1 + số ngày nhận hàng')],
    [L('Demand vs Oct–Dec actual', 'Sức bán so với thực tế 10–12'), k => pct(P2.sc[k].dem), L('Each SKU’s own rate while in stock in Oct–Dec (Tried & True excluded). The Black Friday / Cyber Monday peak is offset by the reviews and ratings the listings now have, so Base = 100%; Worst 75% (post-holiday slump), Best 115% (spring renovation season)', 'Tốc độ bán thực tế khi còn hàng của từng SKU tháng 10–12 (không tính Tried & True). Đỉnh Black Friday – Cyber Monday được bù bởi review / rating listing đã có, nên Base = 100%; Worst 75% (chững sau lễ), Best 115% (mùa sửa nhà mùa xuân)')],
    [L('Discount can move (vs Oct–Dec)', 'Biên độ chỉnh giảm giá (so với 10–12)'), k => `−${Math.round(P2.sc[k].cut * 100)} / +${Math.round(P2.sc[k].up * 100)} pt`, L('All scenarios aim to sell out within the 90 free days. Ahead of demand → discount drops by at most the first number; behind → rises by at most the second. Worst can only add 10 points, so slow SKUs run past day 90', 'Cả 3 kịch bản đều nhắm bán hết trong 90 ngày miễn phí. Dư sức bán → giảm giá hạ tối đa số đầu; thiếu sức bán → tăng tối đa số sau. Worst chỉ tăng được 10 điểm nên SKU chậm sẽ lố 90 ngày')],
    [L('Selling pace', 'Nhịp bán'), k => k === 'worst' ? L('plan × demand cap', 'plan × giới hạn sức bán') : L('= plan', '= plan'), L('Units per SKU follow the plan in the sheet (2nd Shipment), month by month, converted to units per day: phase 1 = 12 days, then 28, 31 and 19 days = the 90 free days. Short months sell fewer units. If demand cannot keep that pace even with the extra discount allowed (Worst), the pace is scaled down and the SKU runs past day 90', 'Số bán từng SKU theo đúng plan trong sheet 2nd Shipment, từng tháng, quy ra số bán mỗi ngày: giai đoạn 1 = 12 ngày, rồi 28, 31 và 19 ngày = 90 ngày miễn phí. Tháng ngắn bán ít hơn. Nếu sức bán không theo kịp plan dù đã tăng khuyến mãi tối đa (Worst), nhịp bán bị kéo chậm lại và SKU lố 90 ngày')],
    [L('Promotion response', 'Độ nhạy với khuyến mãi'), k => '+5 pt → +15%', L('Deeper discount to sell faster: every 5 points of extra discount adds 15% units (and 5 points less removes 15%). CQ6J (no sale in 78 days) is cleared at ~50% off', 'Muốn bán nhanh hơn phải giảm giá sâu hơn: mỗi 5 điểm giảm giá thêm tăng 15% số bán (bớt 5 điểm thì giảm 15%). CQ6J (78 ngày không bán được) xả ~50%')],
    [L('Avg discount vs Oct–Dec (vanity, Wayfair)', 'Giảm giá TB so với 10–12 (vanity, Wayfair)'), k => { const v = R[k].T.vanDisc - H.vanDisc; return `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)} pt`; }, L('Result of the demand model, weighted by units', 'Kết quả của mô hình sức bán, bình quân theo số bán')],
    [L('Wayfair discount (vanity, avg)', 'Mức giảm giá Wayfair (vanity, TB)'), k => pc(R[k].T.vanDisc), L(`Actual Oct–Dec: ${pc(H.vanDisc)} off base cost`, `Thực tế 10–12: giảm ${pc(H.vanDisc)} so với base cost`)],
    [L('Cart: Wayfair discount', 'Kệ: giảm giá Wayfair'), k => pc(R[k].cart.dk || 0), L(`Actual ${pc(H.disc('5C8N') ?? 0.44)} off base $62.50`, `Thực tế giảm ${pc(H.disc('5C8N') ?? 0.44)} so với base $62.50`)],
    [L('Cart: Amazon net price', 'Kệ: giá thực nhận Amazon'), k => U2(R[k].cart.amzNmv || 0), L(`List ${U2(H.amz.list)}; Oct–Dec promotions ${pc(H.amz.promoRate)} of list`, `Niêm yết ${U2(H.amz.list)}; khuyến mãi 10–12 bằng ${pc(H.amz.promoRate)} giá niêm yết`)],
    [L('Amazon referral fee', 'Phí giới thiệu Amazon'), k => P2.sc[k].refDisc ? L('⅔ off (current)', 'giảm ⅔ (hiện tại)') : L('full 15%', 'đủ 15%'), L(`Settlements: ${pc(H.amz.refBase)} of net, ${pc(H.amz.refDiscShare)} refunded by the new-seller incentive`, `Theo settlement: ${pc(H.amz.refBase)} trên giá thực nhận, được hoàn ${pc(H.amz.refDiscShare)} nhờ ưu đãi seller mới`)],
    [L('Ads — vanity (% of revenue)', 'Quảng cáo vanity (% doanh thu)'), k => pc(R[k].adsV), L(`Wayfair Sponsored Products Oct–Dec: ${usd(H.vanity.ads)} on ${usd(H.vanity.gross)} revenue`, `Wayfair SP 10–12: ${usd(H.vanity.ads)} trên ${usd(H.vanity.gross)} doanh thu`)],
    [L('Ads — cart per unit (WF / AMZ)', 'Quảng cáo kệ / unit (WF / AMZ)'), k => `${U2(R[k].adsCartWf)} / ${U2(R[k].adsAmz)}`, L(`Actual: Wayfair ${U2(H.cartWf.q ? H.cartWf.ads / H.cartWf.q : 0)}, Amazon ${U2(H.amz.adsU)} per unit`, `Thực tế: Wayfair ${U2(H.cartWf.q ? H.cartWf.ads / H.cartWf.q : 0)}, Amazon ${U2(H.amz.adsU)} mỗi unit`)],
    [L('Incidents / damage (vanity / cart)', 'Sự cố / hàng hư (vanity / kệ)'), k => `${pc(P2.sc[k].dmgV)} / ${pc(P2.sc[k].dmgC)}`, L('Share of orders with an incident: Wayfair charges the order back (full wholesale) and it is fulfilled again. Profit is shown before and after incidents in every scenario. Actual Oct–Nov: 5 vanity incidents', 'Tỷ lệ đơn bị sự cố: Wayfair trừ toàn bộ giá sỉ của đơn và phải fulfill lại. Mọi kịch bản đều hiện lợi nhuận trước và sau sự cố. Thực tế 10–11: 5 vụ vanity')],
    [L('Returns (vanity WF / cart WF / cart AMZ)', 'Hoàn hàng (vanity WF / kệ WF / kệ AMZ)'), k => `${pc(R[k].retV)} / 0% / ${pc(R[k].retC)}`, L(`Wayfair buyer remorse ${pc(H.brr)}, Wayfair-managed returns deduct ${pct(H.wmr)} of the wholesale; no cart returns on Wayfair so far; Amazon refunds ${pc(H.amz.retRate)}`, `Wayfair khách đổi ý ${pc(H.brr)}, Wayfair-Managed Returns trừ ${pct(H.wmr)} giá sỉ; kệ trên Wayfair chưa có vụ hoàn nào; Amazon hoàn tiền ${pc(H.amz.retRate)}`)],
    [L('Import duty (vanity / cart)', 'Thuế nhập khẩu (vanity / kệ)'), k => `${pct(P2.sc[k].dutyV)} / ${pct(P2.sc[k].dutyC)}`, L('Section 232 at 25%: the vessel left Vietnam in Nov 2026, before the 1 Jan 2027 step-up', 'Section 232 25%: tàu rời Việt Nam 11/2026, trước mốc tăng 1/1/2027')],
  ];
  const drvT = `<div class="tbl-wrap"><table class="tbl p2-drv"><thead><tr><th>${L('Driver', 'Yếu tố')}</th>${KEYS.map(k => `<th class="num"><i class="sw" style="background:${COL[k]}"></i>${NM[k].split(' ')[0]}</th>`).join('')}<th>${L('Basis', 'Căn cứ')}</th></tr></thead><tbody>${drv.map(([l, f, b]) => `<tr><td><b>${l}</b></td>${KEYS.map(k => `<td class="num">${f(k)}</td>`).join('')}<td class="sub">${b}</td></tr>`).join('')}</tbody></table></div>`;
  // ---- P&L comparison
  const pl = [
    ['Revenue', t => t.gross, 1], [L('Promotion (discount funding)', 'Khuyến mãi (promotion)'), t => -t.promo], ['NMV', t => t.nmv, 1],
    [L('Wayfair DDA 4%', 'Phí DDA Wayfair 4%'), t => -t.dda], [L('Amazon referral + coupon fees', 'Phí giới thiệu + coupon Amazon'), t => -(t.ref + t.coupon)],
    [L('FOB (units sold)', 'FOB (hàng đã bán)'), t => -t.fob], [L('Import duty + MPF/HMF', 'Thuế nhập khẩu + MPF/HMF'), t => -t.duty], [L('Ocean freight + drayage', 'Cước biển + kéo container'), t => -t.freight], [L('Customs broker / ISF', 'Môi giới hải quan / ISF'), t => -t.customs],
    [L('CastleGate unloading (induction)', 'Bốc dỡ nhập kho CastleGate'), t => -t.unload], [L('CastleGate fulfillment (Wayfair orders)', 'Phí fulfill CastleGate (đơn Wayfair)'), t => -t.ful], [L('Multichannel pick & ship (Amazon)', 'Multichannel pick & ship (Amazon)'), t => -t.mcf],
    [L('CastleGate storage after 90 days', 'Lưu kho CastleGate sau 90 ngày'), t => -t.store], ['Ads', t => -t.ads], [L('Returns', 'Hoàn hàng'), t => -t.ret],
    [L('Platform fixed fees (allocated)', 'Phí cố định nền tảng (phân bổ)'), t => -t.fixed], [L('Profit before incidents', 'Lợi nhuận trước sự cố'), t => t.profitEx, 1], [L('Incidents (chargeback + re-fulfilment)', 'Sự cố (Wayfair trừ tiền + fulfill lại)'), t => -t.dmg], [L('Profit after incidents', 'Lợi nhuận sau sự cố'), t => t.profit, 1], [L('Margin on NMV', 'Biên lợi nhuận / NMV'), t => t.margin, 1, 'pct']];
  const plT = `<div class="tbl-wrap"><table class="tbl p2-pl"><thead><tr><th>${L('Whole shipment', 'Cả lô hàng')}</th>${KEYS.map(k => `<th class="num"><i class="sw" style="background:${COL[k]}"></i>${NM[k]}</th>`).join('')}</tr></thead><tbody>${pl.map(([l, f, b, fm]) => `<tr class="${b ? 'b' : ''}"><td>${l}</td>${KEYS.map(k => { const v = f(R[k].T); return `<td class="num ${v < 0 && !fm ? 'neg' : ''}">${fm === 'pct' ? pct(v, 1) : usd(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  // ---- charts
  // units sold: actual months (Oct–Dec 2026, Tried & True excluded) as solid bars split by channel, projected months hatched per scenario
  const actU = {}; for (const x of M.pieces) { if (!x.ok || x.tt) continue; const m = x.date.slice(0, 7); const o = actU[m] = actU[m] || { wf: 0, amz: 0 }; o[x.ch === 'amz' ? 'amz' : 'wf'] += x.qty; }
  const fcU = Object.fromEntries(KEYS.map(k => [k, Object.fromEntries(Object.entries(R[k].Mo).filter(([m]) => m >= '2027-01').map(([m, o]) => [m, o.u]))]));
  const uMonths = []; for (let m = '2026-10'; m <= '2027-06'; m = addDays(m + '-01', 32).slice(0, 7)) if (actU[m] || KEYS.some(k => (fcU[k][m] || 0) >= 0.5)) uMonths.push(m);
  const actTot = sum(Object.values(actU), o => o.wf + o.amz);
  const unitsCh = p2UnitsChart(uMonths, Object.fromEntries(Object.entries(actU).filter(([m]) => m <= M.today.slice(0, 7))), fcU, KEYS, COL, NM, { h: 340, w: CW('full'), todayLbl: L('today', 'hôm nay') + ' ' + dV(M.today) });
  const cmpRows = [[L('Rule', 'Quy tắc'), k => ({ worst: L('Demand 75% of Oct–Dec · discount can only rise (max +10 pt)', 'Sức bán 75% so với 10–12 · giảm giá chỉ tăng (tối đa +10 điểm)'), base: L('Demand 100% of Oct–Dec · discount −5 / +20 pt', 'Sức bán 100% so với 10–12 · giảm giá −5 / +20 điểm'), best: L('Demand 115% of Oct–Dec · discount −10 / +20 pt', 'Sức bán 115% so với 10–12 · giảm giá −10 / +20 điểm') })[k]],
    [L('Sold out after', 'Bán hết sau'), k => `${R[k].W} ${L('days', 'ngày')} · ${dV(R[k].sellout)}`], [L('Sold in the 90 free days', 'Bán trong 90 ngày miễn phí'), k => pct(R[k].T.sold90 / Math.max(R[k].T.sold, 1e-9))],
    [L('Incidents / damage', 'Sự cố / hàng hư'), k => `${pc(P2.sc[k].dmgV)} / ${pc(P2.sc[k].dmgC)}`], [L('Avg discount — vanity (Wayfair)', 'Giảm giá TB — vanity (Wayfair)'), k => pct(R[k].T.vanDisc, 1)], [L('Discount — cart (Wayfair)', 'Giảm giá — kệ (Wayfair)'), k => pct(R[k].cart.dk || 0, 1)],
    [L('Cart net price — Amazon', 'Giá thực nhận kệ — Amazon'), k => U2(R[k].cart.amzNmv || 0)], ['Revenue', k => usd(R[k].T.gross)], ['Net Rev (NMV)', k => usd(R[k].T.nmv)], [L('Storage after 90 days', 'Lưu kho sau 90 ngày'), k => usd(R[k].T.store)],
    [L('Profit before incidents', 'Lợi nhuận trước sự cố'), k => { const v = Math.abs(R[k].T.profitEx) < 0.5 ? 0 : R[k].T.profitEx; return `<b class="${v < 0 ? 'neg' : ''}">${usd(v)}</b>`; }], [L('Incidents', 'Sự cố'), k => `<span class="neg">−${usd(R[k].T.dmg)}</span>`],
    [L('Profit after incidents', 'Lợi nhuận sau sự cố'), k => { const v = Math.abs(R[k].T.profit) < 0.5 ? 0 : R[k].T.profit; return `<b class="${v < 0 ? 'neg' : ''}">${usd(v)}</b>`; }]];
  const cmpT = `<div class="tbl-wrap p2-nos"><table class="tbl p2-cmp"><thead><tr><th></th>${KEYS.map(k => `<th class="num"><i class="sw" style="background:${COL[k]}"></i>${NM[k]}</th>`).join('')}</tr></thead><tbody>${cmpRows.map(([l, f]) => `<tr><td>${l}</td>${KEYS.map(k => `<td class="num">${f(k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const ganttCh = p2Gantt(KEYS.map(k => ({ label: NM[k], color: COL[k], start: R[k].start, end: R[k].sellout, free: R[k].free, over: R[k].W > 90, endLbl: dV(R[k].sellout) })), { from: '2027-01-15', to: '2027-06-15', w: CW('half') });
  // ---- cart channel split
  const cart = B.rows.find(r => r.cart) || {}, cartWfC = cart.wfNmv * 0.96 - P2.ful(0) - B.adsCartWf, cartAmzC = cart.amzNmv * (1 - H.amz.refBase * (1 + H.amz.refTax) * (1 - H.amz.refDiscShare)) - P2.mcf - B.adsAmz - H.amz.couponU;
  const splitT = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${L('Week', 'Tuần')}</th><th class="num">Wayfair</th><th class="num">Amazon</th><th class="num">Amazon %</th></tr></thead><tbody>${H.weeks.map(([k, v]) => `<tr${H.amz.first && k >= addDays(H.amz.first, -6) ? '' : ' class="sub"'}><td>${L('Wk of', 'Tuần')} ${dV(k)}</td><td class="num">${n0(v.wf)}</td><td class="num">${n0(v.amz)}</td><td class="num">${pct(v.wf + v.amz ? v.amz / (v.wf + v.amz) : 0)}</td></tr>`).join('')}<tr class="b"><td>${L('Both channels live', 'Khi cả 2 sàn cùng bán')}</td><td class="num">${n0(H.wfU)}</td><td class="num">${n0(H.amzU)}</td><td class="num">${pct(H.split, 1)}</td></tr></tbody></table></div>`;
  const splitCard = card(L('Cart 5C8N — channel split from history', 'Kệ 3 tầng 5C8N — tỷ lệ chia sàn theo lịch sử'), L(`Counted from the first Amazon sale (${H.amz.first ? dV(H.amz.first) : '—'}) until the cart sold out, Tried & True excluded`, `Tính từ đơn Amazon đầu tiên (${H.amz.first ? dV(H.amz.first) : '—'}) tới khi kệ hết hàng, không tính Tried & True`),
    `<div class="grid g-2">${donut([{ label: 'Amazon FBM (Multichannel)', v: H.amzU, color: C[2] }, { label: 'Wayfair', v: H.wfU, color: C[0] }], { center: pct(H.split), sub: 'Amazon' })}${splitT}</div>
    <div class="p2-unit"><div><b>Wayfair</b><span>${L('wholesale', 'giá sỉ')} ${U2(cart.wfNmv)} − DDA − fulfill ${U2(P2.ful(0))} − ads ${U2(B.adsCartWf)}</span><em class="${cartWfC < 0 ? 'neg' : ''}">${U2(cartWfC)} ${L('before COGS', 'trước giá vốn')}</em></div><div><b>Amazon</b><span>${L('net', 'thực nhận')} ${U2(cart.amzNmv)} − referral − MCF ${U2(P2.mcf)} − ads ${U2(B.adsAmz)}</span><em class="${cartAmzC < 0 ? 'neg' : ''}">${U2(cartAmzC)} ${L('before COGS', 'trước giá vốn')}</em></div><div><b>${L('Landed cost', 'Giá vốn về kho')}</b><span>${L('FOB + duty + freight (Base)', 'FOB + thuế + cước (Base)')}</span><em>${U2(cart.landed)}</em></div></div>`);
  // ---- SKU table (Base)
  const skuT = `<div class="tbl-wrap p2-nos"><table class="tbl p2-sku"><thead><tr><th rowspan="2">SKU</th><th class="num" rowspan="2">${L('Shipment 2', 'Lô 2')}</th><th class="num" rowspan="2">${L('Sold Oct–Dec', 'Đã bán 10–12')}</th><th class="num" rowspan="2">${L('Avg rate / month (source)', 'Tốc độ TB / tháng (nguồn)')}</th><th class="num" rowspan="2">${L('Discount Oct–Dec', 'Giảm giá 10–12')}</th>${KEYS.map(k => `<th class="num" colspan="2" style="border-bottom:3px solid ${COL[k]}">${NM[k]}</th>`).join('')}<th class="num" rowspan="2">${L('Profit / unit (Base)', 'Lãi / unit (Base)')}</th></tr>
    <tr>${KEYS.map(() => `<th class="num">${L('Discount', 'Giảm giá')}</th><th class="num">${L('Sold out (days)', 'Bán hết (ngày)')}</th>`).join('')}</tr></thead><tbody>${B.rows.map(r => { const v = H.vel[r.s];
      return `<tr><td><b>${esc(r.s)}</b><div class="sub">${esc(String(r.name).slice(0, 44))}</div></td><td class="num">${n0(r.q)}</td><td class="num">${v ? n0(v.n) : '0'}</td><td class="num">${r.liq ? L('clearance', 'xả hàng') : nf1.format(r.v0m)}<div class="sub">${r.liq ? L('no sale in 78 days', '78 ngày không bán') : r.src === 'own' ? L('own sales', 'số bán của mã') : L('from ', 'theo ') + esc(r.src)}</div></td><td class="num">${pct(r.d0, 1)}</td>
      ${KEYS.map(k => { const x = R[k].rows.find(y => y.s === r.s) || {}; return `<td class="num">${pct(x.dk || 0, 1)}${r.cart ? `<div class="sub">AMZ ${pct(x.amzDisc || 0, 1)}</div>` : ''}</td><td class="num ${x.sellDays > 90 ? 'neg' : ''}">${Math.ceil(x.sellDays || 0)}</td>`; }).join('')}
      <td class="num ${r.profit < 0 ? 'neg' : ''}">${r.sold ? U2(r.profit / r.sold) : '—'}</td></tr>`; }).join('')}</tbody></table></div>`;
  // ---- fee checklist
  const fee = (p, n, v, src) => `<tr><td><span class="p2-pf ${p}">${p === 'wf' ? 'Wayfair' : p === 'amz' ? 'Amazon' : L('Both', 'Cả 2')}</span></td><td><b>${n}</b></td><td class="num">${v}</td><td class="sub">${src}</td></tr>`;
  const fees = `<div class="tbl-wrap"><table class="tbl p2-fees"><thead><tr><th></th><th>${L('Cost', 'Chi phí')}</th><th class="num">${L('Rate used', 'Mức áp dụng')}</th><th>${L('Source', 'Nguồn')}</th></tr></thead><tbody>
    ${fee('all', L('FOB', 'Giá FOB'), usd(sum(po.items, i => i[1] * i[2])), L('PO 2nd Shipment (VHGI)', 'PO lô 2 (VHGI)'))}
    ${fee('all', L('Ocean + drayage', 'Cước biển + kéo container'), usd(sum(po.items, i => i[1] * Math.max(0, i[3] - i[2] * 1.25))), L('CastleGate Transportation invoice for this container (ocean, peak surcharge, bunker, dray)', 'Hóa đơn CastleGate Transportation của container này (cước, phụ phí mùa cao điểm, nhiên liệu, kéo cont)'))}
    ${fee('all', L('Import duty', 'Thuế nhập khẩu'), L('25% vanity and cart', '25% vanity và kệ'), L('Section 232 at the 2026 rate (shipped Nov 2026); customs MPF 0.3464% + HMF 0.125%; broker/ISF ~$150', 'Section 232 theo mức 2026 (tàu đi 11/2026); phí hải quan MPF 0.3464% + HMF 0.125%; broker/ISF ~$150'))}
    ${fee('wf', L('CastleGate unloading (induction)', 'Bốc dỡ nhập kho CastleGate'), L('$4.96 / $2.55 / $0.54 / cart $0.33', '$4.96 / $2.55 / $0.54 / kệ $0.33'), L('1st shipment unloading invoice, per unit by size', 'Hóa đơn bốc dỡ lô 1, theo kích thước'))}
    ${fee('wf', L('CastleGate fulfillment per order', 'Phí fulfill CastleGate mỗi đơn'), L('≥48" $12.00 · 36" $8.08 · ≤30" $3.88 · cart $3.15', '≥48" $12.00 · 36" $8.08 · ≤30" $3.88 · kệ $3.15'), L('CastleGate Fulfillment invoice Nov 2026', 'Hóa đơn CastleGate Fulfillment 11/2026'))}
    ${fee('amz', L('Multichannel pick & ship', 'Multichannel pick & ship'), U2(P2.mcf) + L(' / order', ' / đơn'), L('Same invoice — Amazon orders shipped by CastleGate', 'Cùng hóa đơn — đơn Amazon do CastleGate giao'))}
    ${fee('all', L('CastleGate storage', 'Lưu kho CastleGate'), L('free 90 days, then $0.44–1.40/ft³/month', 'miễn phí 90 ngày, sau đó $0.44–1.40/ft³/tháng'), L(`Rate card from 1 Jan 2027; volume from the PO (${nf1.format(+po.cbm || 0)} m³)`, `Biểu phí từ 1/1/2027; thể tích theo PO (${nf1.format(+po.cbm || 0)} m³)`))}
    ${fee('wf', 'DDA', '4%', L('Damage & Defect Allowance on every Wayfair invoice (remittances 15–16 Dec)', 'Trừ trên mọi hóa đơn Wayfair (remittance 15–16/12)'))}
    ${fee('wf', L('Promotion funding', 'Promotion (giảm giá)'), pct(H.vanDisc, 1) + L(' vanity · ', ' vanity · ') + pct(H.disc('5C8N') ?? 0.44, 0) + L(' cart', ' kệ'), L('Actual wholesale paid vs base cost, Oct–Dec', 'Giá sỉ thực nhận so với base cost, 10–12'))}
    ${fee('wf', L('Incident chargebacks', 'Trừ tiền sự cố'), L('≈ full wholesale per damaged unit', '≈ toàn bộ giá sỉ mỗi unit hư'), L('Partner Home › Incidents', 'Partner Home › Incidents'))}
    ${fee('wf', L('Wayfair-managed returns', 'Hoàn hàng do Wayfair xử lý'), pct(H.wmr) + L(' of wholesale', ' giá sỉ'), L('Returns programme credit deduction', 'Khoản trừ theo chương trình hoàn hàng'))}
    ${fee('amz', L('Referral fee', 'Phí giới thiệu'), pct(H.amz.refBase, 1) + ' − ⅔', L('Settlements: new-seller incentive refunds ⅔ of the fee; Worst assumes it ends', 'Settlement: ưu đãi seller mới hoàn ⅔ phí; Worst giả định hết ưu đãi'))}
    ${fee('amz', L('Promotions & coupons', 'Khuyến mãi & coupon'), pct(H.amz.promoRate, 1) + ' + ' + U2(H.amz.couponU) + '/unit', L('Promo rebates and coupon fees in settlements', 'Promo rebate và phí coupon trong settlement'))}
    ${fee('all', 'Ads', L(`vanity ${pct(B.adsV, 1)} · cart ${U2(B.adsCartWf)} WF / ${U2(B.adsAmz)} AMZ`, `vanity ${pct(B.adsV, 1)} · kệ ${U2(B.adsCartWf)} WF / ${U2(B.adsAmz)} AMZ`), L('Wayfair Sponsored Products report; Amazon ProductAdsPayment', 'Báo cáo Wayfair Sponsored Products; Amazon ProductAdsPayment'))}
    ${fee('all', L('Platform fixed fees', 'Phí cố định nền tảng'), `$${P2.fixed.wf}/${L('mo', 'th')} WF · $${P2.fixed.amz}/${L('mo', 'th')} AMZ`, L('Partner Home access fee (2 invoices/month); Amazon Professional plan', 'Phí truy cập Partner Home (2 hóa đơn/tháng); gói Amazon Professional'))}
  </tbody></table></div>`;
  const issues = [
    L('<b>D9YA</b>: the sheet uses base cost $786.88 and DDA $31.48 (copied from QKWX); the real base cost is $229.50 and the actual wholesale ~$168.', '<b>D9YA</b>: sheet đang dùng base cost $786.88 và DDA $31.48 (copy từ QKWX); base cost đúng là $229.50, giá sỉ thực tế ~$168.'),
    L(`<b>Duty</b>: the projection uses 25% because the vessel left in Nov 2026. If US Customs applies the 50% rate at entry (22 Jan 2027), Base drops by ${usd(dutyHit)} — confirm the rate with the customs broker before entry.`, `<b>Thuế</b>: projection tính 25% vì tàu rời cảng 11/2026. Nếu hải quan Mỹ áp 50% khi nhập khẩu (22/1/2027), Base giảm ${usd(dutyHit)} — cần broker xác nhận mức thuế trước ngày nhập.`),
    L('<b>ETA</b>: the plan assumed 19 Jan; Partner Home now shows 26 Jan at the warehouse (trans-shipment in Ningbo and Cartagena). The 90 free days end around ' + dV(B.free) + '.', '<b>ETA</b>: plan tính 19/1; Partner Home hiện ghi 26/1 tới kho (chuyển tải Ningbo và Cartagena). 90 ngày miễn phí kết thúc khoảng ' + dV(B.free) + '.'),
    L('<b>Not in the sheet</b>: CastleGate unloading, fulfillment per order, Multichannel $21.54/order for Amazon, incident chargebacks, Wayfair-managed returns and platform fixed fees.', '<b>Sheet chưa có</b>: phí bốc dỡ CastleGate, phí fulfill mỗi đơn, Multichannel $21.54/đơn Amazon, trừ tiền sự cố, hoàn hàng do Wayfair xử lý và phí cố định nền tảng.'),
  ];
  // ================= Project ledger (shipment 1 actuals + shipment 2 projection) in the company template =================
  // The Global project stops after shipment 2 sells out, so the tables run from the first sale to the month the last money lands.
  const mAdd = (m, n) => { let [y, mo] = m.split('-').map(Number); mo += n; y += Math.floor((mo - 1) / 12); mo = ((mo - 1) % 12 + 12) % 12 + 1; return `${y}-${String(mo).padStart(2, '0')}`; };
  const CGM = d => mAdd(d.slice(0, 7), 2), TODAY = M.today, TM = TODAY.slice(0, 7), PRE = 'pre', FIRST = '2026-10';
  const KEYS2 = ['u', 'uV', 'uC', 'rev', 'gmv', 'nmv', 'ngmv', 'promo', 'ads', 'cogs', 'fob', 'whs', 'mcf', 'plat', 'dda', 'ret', 'inc', 'dmg', 'tt', 'cRev', 'cPromo', 'cDda', 'cRet', 'cInc', 'cPlat', 'cMcf', 'cWhs', 'cHold', 'cAds', 'cLog', 'cDuty', 'cFob', 'cDep', 'cBal', 'cFix', 'cSetup', 'cGA', 'uBuyV', 'uBuyC', 'cont'];
  const blank = () => Object.fromEntries(KEYS2.map(k => [k, 0]));
  const A = {}, put = (m, k, v) => { if (!v) return; const key = m < FIRST ? PRE : m; (A[key] = A[key] || blank())[k] += v; };
  const po1 = (D.pos || [])[0] || { items: [] }, s1fob = sum(po1.items, i => i[1] * i[2]), s1Recv = po1.recv || '2026-10-02';
  // actual sales (accrual by order month) and their cash (Wayfair: 61 days after shipping)
  for (const x of M.pieces) { if (!x.ok) continue; const m = x.date.slice(0, 7), cart = x.part === '5C8N';
    if (x.tt) { put(m, 'tt', x.cogs + x.cg - x.net); put(CGM(x.date), 'cWhs', x.cg); continue; }
    const rtl = (M.P[x.part] || {}).retail;
    put(m, 'u', x.qty); put(m, cart ? 'uC' : 'uV', x.qty); put(m, 'rev', x.rev); put(m, 'gmv', x.ch === 'wf' && rtl ? rtl * x.qty : x.gmv || x.rev); put(m, 'nmv', x.net);
    put(m, 'ngmv', x.ch === 'wf' && rtl && x.rev ? rtl * x.qty * x.net / x.rev : x.net); put(m, 'promo', x.promo); put(m, 'cogs', x.cogs); put(m, 'fob', x.fob);
    put(m, 'whs', x.cg); put(m, 'mcf', x.mcf || 0); put(m, 'plat', x.amzFee || 0); put(m, 'dda', x.dda);
    if (x.ch === 'wf') { const pm = addDays(x.date, 61).slice(0, 7); put(pm, 'cRev', x.rev); put(pm, 'cPromo', x.promo); put(pm, 'cDda', x.dda); }
    put(CGM(x.date), 'cWhs', x.cg); put(CGM(x.date), 'cMcf', x.mcf || 0); }
  for (const d of M.deds) { const m = d.date.slice(0, 7), k = d.type === 'Return' ? 'ret' : 'inc'; put(m, k, d.amount); put(m, 'c' + k[0].toUpperCase() + k.slice(1), d.amount); }
  for (const r of ((D.wf && D.wf.ads) || {}).daily || []) { put(r[1].slice(0, 7), 'ads', r[4]); put(r[1].slice(0, 7), 'cAds', r[4]); }
  // Amazon: cash from the settlements — each event is paid out with the next bank transfer after it posts
  const FIN = (D.amz && D.amz.fin) || [], TR = FIN.filter(t => t[2] === 'Transfer').map(t => String(t[1]).slice(0, 10)).sort();
  const payOf = d => TR.find(t => t >= d) || addDays(d, 14);
  for (const t of FIN) { const d = String(t[1]).slice(0, 10), pm = payOf(d).slice(0, 7), amt = +t[7] || 0, m = d.slice(0, 7);
    if (t[2] === 'Shipment' && t[9] && typeof t[9] === 'object') { const pr = t[9]['ProductCharges/OurPricePrincipal'] || 0, pro = -(t[9]['PromoRebates/OurPriceDiscount'] || 0); put(pm, 'cRev', pr); put(pm, 'cPromo', pro); put(pm, 'cPlat', pr - pro - amt); }
    else if (t[2] === 'Refund') { put(pm, 'cRet', -amt); put(m, 'ret', -amt); }
    else if (t[2] === 'ProductAdsPayment') { put(pm, 'cAds', -amt); put(m, 'ads', -amt); }
    else if (t[2] === 'ServiceFee') { const sub = /subscription/i.test(t[8] || ''); put(pm, sub ? 'cFix' : /coupon|promotion|deal/i.test(t[8] || '') ? 'cPromo' : 'cPlat', -amt); put(m, sub ? 'plat' : 'promo', -amt); } }
  // shipment 1 purchasing (sheet months, actual amounts): FOB Aug 2026, freight Sep 2026 (CastleGate invoice), duty Oct 2026 at entry, unloading on the Oct invoice
  put('2026-08', 'cFob', s1fob); put('2026-08', 'cBal', s1fob); put('2026-08', 'cont', 1);
  for (const [sku, q] of po1.items) put('2026-08', sku === '5C8N' ? 'uBuyC' : 'uBuyV', q);
  put('2026-09', 'cLog', (po1.cgInvoices && po1.cgInvoices.transport && po1.cgInvoices.transport[1]) || 0);
  put('2026-10', 'cDuty', s1fob * (0.25 + P2.mpfHmf));
  put(CGM(s1Recv), 'cWhs', (po1.cgInvoices && po1.cgInvoices.unload && po1.cgInvoices.unload[1]) || 0); put(s1Recv.slice(0, 7), 'whs', (po1.cgInvoices && po1.cgInvoices.unload && po1.cgInvoices.unload[1]) || 0);
  // items kept from the planning sheet (not in the platform data): G&A, Amazon account setup
  for (let m = FIRST; m <= TM; m = mAdd(m, 1)) put(m, 'plat', P2.fixed.wf);   // Partner Home access fee, accrued monthly since the first sale
  P2.ga.forEach((v, i) => put(`2026-${String(i + 1).padStart(2, '0')}`, 'cGA', v)); put('2026-02', 'cSetup', P2.setup);
  const last = k => { let lm = FIRST; for (const [m, o] of Object.entries(R[k].Mo)) if (m >= FIRST && ['cRev', 'cWhs', 'cMcf', 'cHold', 'cRet', 'cLog', 'cDuty'].some(c => Math.abs(o[c]) > 0.5) && m > lm) lm = m;
    for (const [m, o] of Object.entries(A)) if (m !== PRE && ['cRev', 'cWhs', 'cMcf', 'cRet'].some(c => Math.abs(o[c]) > 0.5) && m > lm) lm = m; return lm; };
  const CLOSE = Object.fromEntries(KEYS.map(k => [k, last(k)])), MEND = KEYS.reduce((a, k) => CLOSE[k] > a ? CLOSE[k] : a, FIRST);
  const COLS = []; for (let m = FIRST; m <= MEND; m = mAdd(m, 1)) COLS.push(m);
  const LED = {};
  for (const k of KEYS) { const L2 = { [PRE]: { ...blank(), ...(A[PRE] || {}) } }, r = R[k];
    for (const m of COLS) { const o = { ...blank(), ...(A[m] || {}) }, p = m >= '2027-01' || m > TM ? r.Mo[m] : null;
      if (r.Mo[m]) { for (const c of ['cRev', 'cPromo', 'cDda', 'cRet', 'cPlat', 'cMcf', 'cWhs', 'cAds', 'cLog', 'cDuty', 'cDep', 'cBal']) o[c] += r.Mo[m][c] || 0; o.cWhs += r.Mo[m].cHold || 0; o.uBuyV += r.Mo[m].uBuyV || 0; o.uBuyC += r.Mo[m].uBuyC || 0; if (r.Mo[m].uBuyV) o.cont += 1; }
      if (p) for (const c of ['u', 'uV', 'uC', 'rev', 'gmv', 'nmv', 'ngmv', 'promo', 'ads', 'cogs', 'fob', 'whs', 'mcf', 'plat', 'dda', 'ret', 'dmg']) o[c] += p[c] || 0;
      o.cFob = o.cDep + o.cBal;
      // fixed platform fees until the accounts close: Partner Home access each month from the first sale; Amazon plan from today on (earlier months come from the settlements)
      if (m <= CLOSE[k]) { o.cFix += P2.fixed.wf + (m > TM ? P2.fixed.amz : 0); o.cGA += m >= '2027-01' ? P2.gaMonth : 0; o.cHold += P2.office; }
      L2[m] = o; }
    // shipment 2 deposit (Sep) sits before the first column
    L2[PRE].cDep += r.Mo['2026-09'] ? r.Mo['2026-09'].cDep : 0; L2[PRE].cFob = L2[PRE].cDep + L2[PRE].cBal; LED[k] = L2; }
  const outOf = o => o.cFob + o.cLog + o.cDuty + o.cPromo + o.cDda + o.cRet + o.cInc + o.cPlat + o.cMcf + o.cSetup + o.cWhs + o.cAds + o.cGA + o.cHold + o.cFix;
  const pnlGP = o => o.nmv - o.cogs - o.whs - o.mcf - o.plat - o.dda - o.ret - o.inc - o.dmg - o.tt, pnlP = o => pnlGP(o) - o.ads;
  const fmS = (v, f) => { if (v == null) return ''; if (Math.abs(v) < (f === 'p' ? 0.0005 : 0.5)) return f === 'p' ? '0.00%' : f === 'n' ? '0' : '$0'; return f === 'p' ? (v * 100).toFixed(2) + '%' : f === 'n' ? Math.round(v).toLocaleString('en-US') : (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'); };
  const mHead = m => m === PRE ? L('Before Oct', 'Trước 10') : String(+m.slice(5));
  // generic sheet renderer: rows = [label, fn(o), fmt, cls, note]; cls: 'sec' (orange section), 'sub' (light-orange group), 'lab' (yellow label), ''
  // sheet renderer: rows = [label, fn(o), fmt, cls, note, totalFn]; cls 'sec' (orange section), 'sub' (light-orange group), 'lab' (yellow label)
  // every money cell carries its amount and its share of the month's revenue base; the $ / % switch on the card shows one or the other
  const NOP = new Set(['Rev', 'Cash Inflow']);
  const sheet = (k, rows, cols, opt = {}) => { const L2 = LED[k], totOf = f => sum(cols, m => f(L2[m]) || 0), den = opt.den, totRev = totOf(o => o.rev);
    const yrs = []; cols.forEach(m => { const y = m === PRE ? '2026' : m.slice(0, 4); const g = yrs[yrs.length - 1]; if (g && g.y === y) g.n++; else yrs.push({ y, n: 1 }); });
    let h = `<table class="xs"><thead><tr><th class="c0"></th><th class="c1"></th><th class="bl"></th><th class="bl"></th>${yrs.map(g => `<th class="yr" colspan="${g.n}">${g.y}</th>`).join('')}<th class="nt"></th></tr>
      <tr><th class="c0"></th><th class="c1 or">Month</th><th class="bl">Ratio to Rev</th><th class="bl">Total</th>${cols.map(m => `<th class="or ${m <= TM || m === PRE ? 'act' : ''}">${mHead(m)}</th>`).join('')}<th class="nt">${L('Note', 'Ghi chú')}</th></tr></thead><tbody>`;
    for (const [lab, f, fm, cls, note, tf] of rows) {
      if (f == null) { h += `<tr class="gap"><td colspan="${cols.length + 5}"></td></tr>`; continue; }
      const tv = tf ? tf(cols.map(m => L2[m])) : fm === 'p' ? null : totOf(f), money = fm === 'u', ratio = money && totRev ? tv / totRev : null, pctOk = money && !NOP.has(lab);
      const left = cls === 'sec' || cls === 'sub' ? `<td class="c0 ${cls === 'sec' ? 'sec' : 'subh'}" colspan="2">${lab}</td>` : `<td class="c0"></td><td class="c1 lab">${lab}</td>`;
      const cell = m => { const o = L2[m], v = f(o), d = pctOk ? den(o) : 0, cl = `v ${cls === 'sec' ? 'secv' : cls === 'sub' ? 'subv' : ''} ${v < -0.5 && fm !== 'n' ? 'neg' : ''}`;
        return pctOk ? `<td class="${cl} dual"><span class="a">${fmS(v, fm)}</span><span class="r">${Math.abs(v) < 0.5 ? '–' : d > 0.5 ? fmS(v / d, 'p') : '—'}</span></td>` : `<td class="${cl}">${fmS(v, fm)}</td>`; };
      h += `<tr>${left}<td class="v lab rt">${ratio == null ? '' : fmS(ratio, 'p')}</td><td class="v lab b">${fmS(tv, fm)}</td>${cols.map(cell).join('')}<td class="nt">${note || ''}</td></tr>`; }
    return h + '</tbody></table>'; };
  const sp = (a, b) => b ? a / b : 0, sumO = (os, f) => sum(os, f);
  const pnlCols = COLS.filter(m => KEYS.some(k => { const o = LED[k][m]; return o && (o.u || o.rev || o.ads || o.ret || o.inc); }));
  const pnlRows = [
    ['Unit', o => o.u, 'n', 'lab'], ['Rev', o => o.rev, 'u', 'lab', L('Wayfair base cost × units + Amazon list price', 'Base cost Wayfair × SL + giá niêm yết Amazon')], ['GMV', o => o.gmv, 'u', 'lab', L('Consumer price on Wayfair', 'Giá bán lẻ trên Wayfair')], ['Net Rev', o => o.nmv, 'u', 'lab', L('After promotions (NMV)', 'Sau khuyến mãi (NMV)')], ['Net GMV', o => o.ngmv, 'u', 'lab'],
    ['MKT Spend', o => o.promo + o.ads, 'u', 'lab'], ['MKT/REV', o => sp(o.promo + o.ads, o.rev), 'p', 'lab', '', os => sp(sumO(os, o => o.promo + o.ads), sumO(os, o => o.rev))],
    ['Promo Spend', o => o.promo, 'u', 'lab'], ['Promo/REV', o => sp(o.promo, o.rev), 'p', 'lab', '', os => sp(sumO(os, o => o.promo), sumO(os, o => o.rev))],
    ['Ads Spend', o => o.ads, 'u', 'lab'], ['Ads/REV', o => sp(o.ads, o.rev), 'p', 'lab', '', os => sp(sumO(os, o => o.ads), sumO(os, o => o.rev))],
    ['COGS', o => o.cogs, 'u', 'lab', L('Landed: FOB + duty + freight', 'Giá vốn về kho: FOB + thuế + cước')],
    ['Warehousing Fee', o => o.whs, 'u', 'lab', L('Actual CastleGate fees (unloading, fulfillment, storage) in place of the sheet’s 1.5% buffer', 'Phí CastleGate thật (bốc dỡ, fulfill, lưu kho) thay cho dự phòng 1.5% trong sheet')],
    ['Platform Fee', o => o.plat, 'u', 'lab', L('Amazon referral + Amazon plan + Partner Home', 'Phí giới thiệu Amazon + gói Amazon + Partner Home')], ['DDA Fee', o => o.dda, 'u', 'lab', '4%'], ['Return', o => o.ret, 'u', 'lab'],
    ['Incident (hàng hư)', o => o.inc + o.dmg, 'u', 'lab', L('Added: Wayfair incident chargebacks / replacements', 'Thêm: Wayfair trừ tiền sự cố / gửi bù')],
    ['Shipping Fee (Fulfill Amz)', o => o.mcf, 'u', 'lab', L('Added: CastleGate Multichannel for Amazon orders', 'Thêm: CastleGate Multichannel cho đơn Amazon')],
    ['Tried & True', o => o.tt, 'u', 'lab', L('Added: free review units (shipment 1 only)', 'Thêm: hàng mẫu review (chỉ lô 1)')],
    ['Gross Profit', pnlGP, 'u', 'lab', L('Net Rev − COGS − fees, before ads', 'Net Rev − COGS − phí, trước quảng cáo')], ['GPM', o => sp(pnlGP(o), o.nmv), 'p', 'lab', L('on Net Rev', 'trên Net Rev'), os => sp(sumO(os, pnlGP), sumO(os, o => o.nmv))],
    ['Profit', pnlP, 'u', 'lab', L('After ads, before G&A', 'Sau quảng cáo, trước G&A')], ['PM', o => sp(pnlP(o), o.nmv), 'p', 'lab', L('on Net Rev', 'trên Net Rev'), os => sp(sumO(os, pnlP), sumO(os, o => o.nmv))],
    ['FOB', o => o.fob, 'u', 'lab', L('FOB of units sold', 'FOB của hàng đã bán')], ['Kệ 3 tầng Unit', o => o.uC, 'n', 'lab'], ['Unit Vanity', o => o.uV, 'n', 'lab'],
  ];
  const cfCols = [PRE, ...COLS];
  const cfRows = [
    ['Cash Inflow', o => o.cRev, 'u', 'sec', L('Rev in the month the platform pays: Wayfair 61 days after shipping, Amazon at the next payout', 'Rev theo tháng sàn trả tiền: Wayfair 61 ngày sau ngày giao, Amazon theo kỳ chuyển tiền kế tiếp')],
    ['Unit', o => o.u, 'n', 'lab', L('Sold in the month', 'Bán trong tháng')], ['Rev', o => o.rev, 'u', 'lab'], ['GMV', o => o.gmv, 'u', 'lab'], ['Net Rev', o => o.nmv, 'u', 'lab'], ['Net GMV', o => o.ngmv, 'u', 'lab'],
    ['Cash Outflow', outOf, 'u', 'sec'],
    ['Purchasing Plan', o => o.cFob + o.cLog + o.cDuty, 'u', 'sub'],
    ['Kệ 3 tầng Unit', o => o.uBuyC, 'n', 'lab', L('Units paid for', 'Số lượng đặt mua')], ['Unit Vanity', o => o.uBuyV, 'n', 'lab'], ['Cont Count', o => o.cont, 'n', 'lab', L('Shipment 1: Aug 2026 · Shipment 2: Nov 2026 (last)', 'Lô 1: 8/2026 · Lô 2: 11/2026 (lô cuối)')],
    ['FOB', o => o.cFob, 'u', 'lab'], ['30% Deposit', o => o.cDep, 'u', 'lab', L('Shipment 2 deposit, sheet terms', 'Cọc lô 2, theo điều khoản trong sheet')], ['70% Balance', o => o.cBal, 'u', 'lab', L('Shipment 1 paid in full Aug 2026', 'Lô 1 trả đủ 8/2026')],
    ['Logistic Cost', o => o.cLog, 'u', 'lab', L('CastleGate Transportation: shipment 1 Sep 2026, shipment 2 due 8 Jan 2027', 'CastleGate Transportation: lô 1 9/2026, lô 2 hạn 8/1/2027')],
    ['New Duty from Trump', o => o.cDuty, 'u', 'lab', L('Section 232 25% + MPF/HMF + broker, at entry', 'Section 232 25% + MPF/HMF + broker, khi nhập khẩu')],
    ['Selling Fee', o => o.cPlat + o.cFix + o.cDda + o.cRet + o.cInc + o.cMcf + o.cSetup + o.cWhs, 'u', 'sub'],
    ['Platform Fee', o => o.cPlat + o.cFix, 'u', 'lab', L('Amazon referral + Amazon plan + Partner Home, until the accounts close', 'Phí giới thiệu + gói Amazon + Partner Home, tới khi đóng tài khoản')], ['DDA Fee', o => o.cDda, 'u', 'lab'], ['Return Fee', o => o.cRet, 'u', 'lab'],
    ['Incident Fee', o => o.cInc, 'u', 'lab', L('Added: Wayfair incident chargebacks', 'Thêm: Wayfair trừ tiền sự cố')],
    ['Shipping Fee (Fulfill Amz)', o => o.cMcf, 'u', 'lab', L('CastleGate Multichannel, paid 2 months later', 'CastleGate Multichannel, trả sau 2 tháng')], ['Setup Account Fee', o => o.cSetup, 'u', 'lab', L('From the sheet', 'Theo sheet')],
    ['Warehousing Fee', o => o.cWhs, 'u', 'lab', L('Actual CastleGate fees (unloading, fulfillment, storage after 90 days) in place of the sheet’s 1.5% buffer; invoiced monthly, Net 30', 'Phí CastleGate thật (bốc dỡ, fulfill, lưu kho sau 90 ngày) thay cho dự phòng 1.5% trong sheet; hóa đơn tháng, Net 30')],
    ['Outsource Content Listing Fee', o => 0, 'u', 'sub', L('None after the project stops', 'Không phát sinh khi dừng project')],
    ['Marketing Fee', o => o.cPromo + o.cAds, 'u', 'sub'], ['MKT Spend', o => o.cPromo + o.cAds, 'u', 'lab'], ['Promo Spend', o => o.cPromo, 'u', 'lab', L('Deducted from the payout', 'Trừ vào tiền sàn trả')], ['Ads Spend', o => o.cAds, 'u', 'lab'],
    ['Review Program', o => 0, 'u', 'lab', L('Tried & True units: no cash, cost in Summary PnL', 'Tried & True: không chi tiền, chi phí ở Summary PnL')],
    ['G&A', o => o.cGA, 'u', 'sub', L('From the sheet, until the month the last money lands', 'Theo sheet, tới tháng nhận khoản tiền cuối')],
    ['Holding Fee', o => o.cHold, 'u', 'sub', L('Office cost $200/month from the first sale (Oct 2026) until the last receipt', 'Chi phí văn phòng $200/tháng từ lúc bắt đầu bán (10/2026) tới tháng nhận tiền cuối')],
    [null],
    ['Net Cash Flow', o => o.cRev - outOf(o), 'u', 'sec'],
  ];
  const cumTable = k => { const L2 = LED[k]; let run = 0, mx = 0, mxc = 0, pos = 0, pay = null, prev = -1; const cum = {};
    for (const m of cfCols) { const n = L2[m].cRev - outOf(L2[m]); run += n; cum[m] = run; if (n < mx) mx = n; if (run < mxc) mxc = run; if (n > 0) pos++; if (prev < 0 && run >= 0 && m !== PRE) pay = pay || m; prev = run; }
    const tIn = sum(cfCols, m => L2[m].cRev), tOut = sum(cfCols, m => outOf(L2[m])), np = tIn - tOut, invest = -mxc;
    const pOs = cfCols.map(m => L2[m]), gpAll = sum(pOs, pnlGP), nmvAll = sum(pOs, o => o.nmv);
    const row = (lab, vals, f, cls) => `<tr><td class="c0 ${cls || ''}" colspan="2">${lab}</td><td class="v lab"></td><td class="v lab b">${vals.t == null ? '' : fmS(vals.t, f)}</td>${cfCols.map(m => `<td class="v ${vals[m] < -0.5 ? 'neg' : ''}">${vals[m] == null ? '' : fmS(vals[m], f)}</td>`).join('')}<td class="nt">${vals.note || ''}</td></tr>`;
    return `<table class="xs xs-sum"><tbody>${row('Cummulative', { ...cum, t: run }, 'u', 'sec')}${row('In', { ...Object.fromEntries(cfCols.map(m => [m, L2[m].cRev])), t: tIn }, 'u')}${row('Out', { ...Object.fromEntries(cfCols.map(m => [m, outOf(L2[m])])), t: tOut }, 'u')}</tbody></table>
      <div class="xs-kpi">${[['Gross Profit', fmS(gpAll, 'u')], ['Gross Profit Margin', fmS(sp(gpAll, nmvAll), 'p')], ['Net Profit (cash)', fmS(np, 'u')], ['Net Profit Margin', fmS(sp(np, tIn), 'p')], ['ROI', fmS(sp(np, invest), 'p')], ['Maximum Negative CF', fmS(mx, 'u')], ['Maximum Negative Cumulative CF', fmS(mxc, 'u')], ['Number of Positive CF', String(pos)], [L('Cash payback', 'Hoàn vốn tiền mặt'), pay ? mLabel(pay) : L('not reached', 'chưa hoàn vốn')], [L('Last money in', 'Nhận tiền cuối'), mLabel(CLOSE[k])]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>`; };
  // ---- one combined card: big switch Cashflow / Summary PnL, then Worst / Base / Best, then $ / % of revenue
  const pnlTot = k => { const os = pnlCols.map(m => LED[k][m]); return { rev: sum(os, o => o.rev), nmv: sum(os, o => o.nmv), gp: sum(os, pnlGP), p: sum(os, pnlP), u: sum(os, o => o.u) }; };
  const cfTot = k => { const L2 = LED[k]; let run = 0, mxc = 0; for (const m of cfCols) { run += L2[m].cRev - outOf(L2[m]); if (run < mxc) mxc = run; }
    const tin = sum(cfCols, m => L2[m].cRev), tout = sum(cfCols, m => outOf(L2[m])), ga = sum(cfCols, m => L2[m].cGA + L2[m].cHold); return { tin, tout, net: tin - tout, mxc, ga, ex: tin - tout + ga + sum(cfCols, m => L2[m].cSetup) }; };
  const kpiStrip = (items) => `<div class="xs-hero">${items.map(([a, b, c, neg]) => `<div><span>${a}</span><b class="${neg ? 'neg' : ''}">${b}</b>${c ? `<em>${c}</em>` : ''}</div>`).join('')}</div>`;
  const C3 = SER(), cIn = cssv('--good'), cOut = cssv('--crit');
  const costMix = (k) => { const os = pnlCols.map(m => LED[k][m]), rv = sum(os, o => o.rev) || 1;
    return [['Promo Spend', o => o.promo], ['COGS', o => o.cogs], ['Ads Spend', o => o.ads], ['Incident (hàng hư)', o => o.inc + o.dmg], ['Tried & True', o => o.tt], ['Shipping Fee (Fulfill Amz)', o => o.mcf], ['DDA Fee', o => o.dda], ['Warehousing Fee', o => o.whs], ['Platform Fee', o => o.plat], ['Return', o => o.ret]]
      .map(([l, f]) => ({ label: l, v: sum(os, f) / rv })).filter(x => x.v > 0.0005).sort((a, b) => b.v - a.v); };
  const viewCf = k => { const L2 = LED[k], t = cfTot(k); let run = 0; const cum = COLS.map(m => (run += L2[m].cRev - outOf(L2[m])) + (L2[PRE].cRev - outOf(L2[PRE])));
    return `${kpiStrip([[L('Cash in', 'Tổng tiền vào'), fmS(t.tin, 'u')], [L('Cash out', 'Tổng tiền ra'), fmS(t.tout, 'u')], [L('Net cash', 'Dòng tiền ròng'), fmS(t.net, 'u'), L(`excl. G&A, office & setup: ${fmS(t.ex, 'u')}`, `không tính G&A, văn phòng, setup: ${fmS(t.ex, 'u')}`), t.net < 0], [L('Deepest cumulative', 'Âm sâu nhất (cộng dồn)'), fmS(t.mxc, 'u'), '', t.mxc < 0], [L('Last money in', 'Nhận tiền cuối'), mLabel(CLOSE[k]), L('project stops after this', 'dừng project sau tháng này')]])}
      <div class="xs-charts">${card(L('Cash month by month — and where the total stands', 'Tiền thu / chi từng tháng và số dư cộng dồn'), L('Bars: net cash of the month · line: running total of the whole project since Jan 2026', 'Cột: tiền ròng trong tháng · đường: tổng cộng dồn cả project từ 1/2026'), p2CashChart(COLS.map(mLabel), COLS.map(m => L2[m].cRev - outOf(L2[m])), cum, { h: 300, w: CW('full') }))}</div>
      <div class="xs-wrap">${sheet(k, cfRows, cfCols, { den: o => o.cRev })}${cumTable(k)}</div>`; };
  const viewPnl = k => { const L2 = LED[k], t = pnlTot(k), mix = costMix(k);
    return `${kpiStrip([['Rev', fmS(t.rev, 'u'), `${n0(t.u)} units`], ['Net Rev', fmS(t.nmv, 'u'), L(`${fmS(sp(t.nmv, t.rev), 'p')} of Rev`, `${fmS(sp(t.nmv, t.rev), 'p')} Rev`)], ['Gross Profit', fmS(t.gp, 'u'), `GPM ${fmS(sp(t.gp, t.nmv), 'p')}`, t.gp < 0], ['Profit', fmS(t.p, 'u'), `PM ${fmS(sp(t.p, t.nmv), 'p')} · ${L('before G&A', 'trước G&A')}`, t.p < 0], [L('Total cost / Rev', 'Tổng chi phí / Rev'), fmS(sum(mix, x => x.v), 'p'), L('promo + COGS + fees + ads', 'khuyến mãi + giá vốn + phí + quảng cáo')]])}
      <div class="grid g-2 xs-charts">${card(L('From Rev to Profit', 'Từ Rev tới Profit'), L('Every dollar of Rev, where it goes (all months together)', 'Mỗi đồng Rev đi đâu (cộng dồn các tháng)'), (() => { const os = pnlCols.map(m => L2[m]), sm = f => sum(os, f), rv = sm(o => o.rev) || 1;
        const st = [{ label: 'Rev', v: sm(o => o.rev), kind: 'total' }, { label: 'Promo', v: sm(o => o.promo) }, { label: 'COGS', v: sm(o => o.cogs) }, { label: L('Platform & fulfil fees', 'Phí sàn & fulfill'), v: sm(o => o.dda + o.plat + o.whs + o.mcf) }, { label: L('Returns & incidents', 'Hoàn hàng & hư'), v: sm(o => o.ret + o.inc + o.dmg + o.tt) }, { label: 'Ads', v: sm(o => o.ads) }, { label: 'Profit', v: sm(pnlP), kind: 'total' }];
        return waterfall(st.map(x => ({ ...x, share: x.kind ? undefined : x.v / rv })), { h: 300, w: CW('half'), fmt: usdK }); })())}
      ${card(L('Cost structure — % of Rev', 'Cơ cấu chi phí — % trên Rev'), L('All months together', 'Cộng dồn các tháng'), hbars(mix.map(x => ({ label: x.label, v: x.v })), { fmt: v => (v * 100).toFixed(1) + '%', color: COL[k] }))}</div>
      <div class="xs-wrap">${sheet(k, pnlRows, pnlCols, { den: o => o.rev })}</div>`; };
  const legend = `<div class="xs-leg"><span><i class="act"></i>${L('Actual months (to today)', 'Tháng thực tế (tới hôm nay)')}</span><span><i></i>${L('Projection', 'Dự phóng')}</span><span>${L('% view: Summary PnL costs ÷ the month’s Rev; Cashflow costs ÷ the month’s Cash Inflow. Ratio to Rev column = total ÷ total Rev.', 'Chế độ %: Summary PnL chia cho Rev của tháng; Cashflow chia cho Cash Inflow của tháng. Cột Ratio to Rev = tổng ÷ tổng Rev.')}</span><span>${L('Shipment 1 units still in stock sell from 1 Jan over 150 / 120 / 90 days (Worst / Base / Best).', 'Hàng lô 1 còn tồn bán từ 1/1 trong 150 / 120 / 90 ngày (Worst / Base / Best).')}</span></div>`;
  const setA = (attr, v) => `const b=this.closest('.xsb');b.dataset.${attr}='${v}'`;
  // ---- Forecast by SKU (actual Oct–Dec 2026 + projection), with collection / size / platform views
  const PRD = D.products || {}, skuCols = []; for (let m = FIRST; m <= MEND; m = mAdd(m, 1)) skuCols.push(m);
  const actS = {}; for (const x of M.pieces) { if (!x.ok || x.tt) continue; const o = actS[x.part] = actS[x.part] || { mo: {}, wf: 0, amz: 0, rev: 0, nmv: 0 }, m = x.date.slice(0, 7); o.mo[m] = (o.mo[m] || 0) + x.qty; o[x.ch === 'amz' ? 'amz' : 'wf'] += x.qty; o.rev += x.rev; o.nmv += x.net; }
  const sizeOf = s => { const p = PRD[s] || {}; return p.cat === 'Rolling Cart' || s === '5C8N' ? L('Cart', 'Kệ 3 tầng') : p.size ? p.size + '"' : '—'; }, colOf = s => (PRD[s] || {}).col || '—';
  const skuData = k => { const out = {}, add = (s, lot) => (out[s] = out[s] || { s, name: (PRD[s] || {}).name || s, col: colOf(s), size: sizeOf(s), lots: new Set(), a: {}, f: {}, aWf: 0, aAmz: 0, fWf: 0, fAmz: 0, aRev: 0, aNmv: 0, fRev: 0, fNmv: 0 }, out[s].lots.add(lot), out[s]);
    for (const [s, o] of Object.entries(actS)) { const r = add(s, '1'); Object.assign(r.a, o.mo); r.aWf = o.wf; r.aAmz = o.amz; r.aRev = o.rev; r.aNmv = o.nmv; }
    for (const x of [...R[k].rows.map(r => ({ ...r, lot: '2' })), ...R[k].xrows.map(r => ({ ...r, lot: '1' }))]) { const r = add(x.s, x.lot); for (const [m, o] of Object.entries(x.mo || {})) { r.f[m] = (r.f[m] || 0) + o.u; r.fWf += o.wf; r.fAmz += o.amz; r.fRev += o.rev; r.fNmv += o.nmv; } }
    return Object.values(out).map(r => ({ ...r, lot: [...r.lots].sort().join('+'), aU: sum(Object.values(r.a), v => v), fU: sum(Object.values(r.f), v => v) })).sort((a, b) => a.col.localeCompare(b.col) || (parseInt(a.size) || 999) - (parseInt(b.size) || 999)); };
  const splitBars = (items, fmt = n0) => { const mx = Math.max(1, ...items.map(i => i.a + i.f)); return `<div class="p2-split">${items.map(i => `<div class="r" data-tip="${esc(tipRows(i.label, [[L('Actual', 'Thực tế'), fmt(i.a)], [L('Projection', 'Dự phóng'), fmt(i.f)], [L('Total', 'Tổng'), fmt(i.a + i.f)]]))}"><span class="l">${esc(i.label)}</span><div class="t"><i class="a" style="width:${i.a / mx * 100}%"></i><i class="f" style="width:${i.f / mx * 100}%;background:${i.color}"></i></div><span class="v">${fmt(i.a + i.f)}</span></div>`).join('')}</div>`; };
  const splitLeg = c => `<div class="legend"><span><i style="background:${cssv('--s1')}"></i>${L('Actual Oct–Dec 2026', 'Thực tế 10–12/2026')}</span><span><i style="background:${c};background-image:repeating-linear-gradient(45deg,#fff7 0 2px,transparent 2px 5px)"></i>${L('Projection 2027', 'Dự phóng 2027')}</span></div>`;
  const grp = (rows, keyF) => { const g = {}; rows.forEach(r => { const kk = keyF(r), o = g[kk] = g[kk] || { label: kk, a: 0, f: 0, aR: 0, fR: 0 }; o.a += r.aU; o.f += r.fU; o.aR += r.aRev; o.fR += r.fRev; }); return Object.values(g); };
  const mixCharts = k => { const rows = skuData(k), c = COL[k], rv = (fmtF => i => fmtF(i))(null);
    const byCol = grp(rows, r => r.col).sort((a, b) => (b.aR + b.fR) - (a.aR + a.fR)), bySize = grp(rows, r => r.size).sort((a, b) => (parseInt(a.label) || 999) - (parseInt(b.label) || 999));
    const plat = [{ label: 'Wayfair', a: sum(rows, r => r.aWf), f: sum(rows, r => r.fWf) }, { label: 'Amazon', a: sum(rows, r => r.aAmz), f: sum(rows, r => r.fAmz) }];
    [...byCol, ...bySize, ...plat].forEach(x => x.color = c);
    const revB = grp(rows, r => r.col).sort((a, b) => (b.aR + b.fR) - (a.aR + a.fR)).map(x => ({ label: x.label, a: x.aR, f: x.fR, color: c }));
    return `<div class="grid g-3 xs-charts">${card(L('Collection — units', 'Collection — số bán'), L('Bar = units; revenue below', 'Thanh = số bán; doanh thu bên dưới'), splitBars(byCol) + `<div class="p2-mini">${revB.map(x => `<span>${esc(x.label)} <b>${usdK(x.a + x.f)}</b></span>`).join('')}</div>` + splitLeg(c))}${card(L('Size — units', 'Kích thước — số bán'), L('Vanity width; cart = Vestra', 'Chiều rộng vanity; kệ = Vestra'), splitBars(bySize) + splitLeg(c))}${card(L('Platform — units', 'Sàn — số bán'), L('Amazon = Vestra cart only', 'Amazon chỉ bán kệ Vestra'), splitBars(plat) + splitLeg(c))}</div>`; };
  const viewSku = k => { const rows = skuData(k), c = COL[k];
    const byCol = grp(rows, r => r.col).sort((a, b) => (b.aR + b.fR) - (a.aR + a.fR)), bySize = grp(rows, r => r.size).sort((a, b) => (parseInt(a.label) || 999) - (parseInt(b.label) || 999));
    byCol.forEach(x => x.color = c); bySize.forEach(x => x.color = c);
    const plat = [{ label: 'Wayfair', a: sum(rows, r => r.aWf), f: sum(rows, r => r.fWf) }, { label: 'Amazon', a: sum(rows, r => r.aAmz), f: sum(rows, r => r.fAmz) }];
    const months = skuCols.filter(m => rows.some(r => (r.a[m] || 0) + (r.f[m] || 0) >= 0.5)), cols = [...new Set(rows.map(r => r.col))], CC = SER();
    const monthly = vbars(months.map(m => ({ label: mLabel(m) + (m <= TM ? ' ✓' : ''), vs: cols.map(cl => Math.round(sum(rows.filter(r => r.col === cl), r => m <= TM ? (r.a[m] || 0) : (r.f[m] || 0)))) })), { series: cols.map((cl, i) => ({ name: cl, color: CC[i % CC.length] })), fmt: n0, h: 260, w: CW('full') });
    const tU = sum(rows, r => r.aU + r.fU);
    const kpis = kpiStrip([[L('Units — actual Oct–Dec', 'Số bán — thực tế 10–12'), n0(sum(rows, r => r.aU))], [L('Units — projection 2027', 'Số bán — dự phóng 2027'), n0(sum(rows, r => r.fU))], [L('Top collection (Rev)', 'Collection dẫn đầu (Rev)'), byCol[0] ? byCol[0].label : '—', byCol[0] ? usdK(byCol[0].aR + byCol[0].fR) : ''], ['Wayfair / Amazon', `${pct(sum(plat.slice(0, 1), p => p.a + p.f) / (tU || 1))} / ${pct(sum(plat.slice(1), p => p.a + p.f) / (tU || 1))}`, L('share of units', 'tỷ trọng số bán')], [L('SKUs', 'Số SKU'), n0(rows.length), L('incl. sold-out shipment 1 SKUs', 'gồm cả SKU lô 1 đã hết')]]);
    const charts = `${mixCharts(k)}
      <div class="xs-charts">${card(L('Units by month and collection', 'Số bán theo tháng và collection'), L('✓ = actual month; others = projection for this scenario', '✓ = tháng thực tế; còn lại = dự phóng theo kịch bản này'), monthly)}</div>`;
    let h = `<table class="xs xs-skut"><thead><tr><th class="c0"></th><th class="c1"></th><th class="bl"></th><th class="bl"></th><th class="bl"></th>${(() => { const g = []; months.forEach(m => { const y = m.slice(0, 4), last = g[g.length - 1]; if (last && last.y === y) last.n++; else g.push({ y, n: 1 }); }); return g.map(x => `<th class="yr" colspan="${x.n}">${x.y}</th>`).join(''); })()}<th class="bl" colspan="5">${L('Total', 'Tổng')}</th></tr>
      <tr><th class="c0"></th><th class="c1 or">SKU</th><th class="bl">Collection</th><th class="bl">Size</th><th class="bl">${L('Lot', 'Lô')}</th>${months.map(m => `<th class="or ${m <= TM ? 'act' : ''}">${+m.slice(5)}${m <= TM ? ' ✓' : ''}</th>`).join('')}<th class="bl">Units</th><th class="bl">Wayfair</th><th class="bl">Amazon</th><th class="bl">Rev</th><th class="bl">Net Rev</th></tr></thead><tbody>`;
    let lastCol = null;
    for (const r of rows) { if (r.col !== lastCol) { const cr = rows.filter(x => x.col === r.col); h += `<tr><td class="c0 sec" colspan="2">${esc(r.col)}</td><td class="secv"></td><td class="secv"></td><td class="secv"></td>${months.map(m => `<td class="v secv">${n0(sum(cr, x => m <= TM ? (x.a[m] || 0) : (x.f[m] || 0)))}</td>`).join('')}<td class="v secv">${n0(sum(cr, x => x.aU + x.fU))}</td><td class="v secv">${n0(sum(cr, x => x.aWf + x.fWf))}</td><td class="v secv">${n0(sum(cr, x => x.aAmz + x.fAmz))}</td><td class="v secv">${fmS(sum(cr, x => x.aRev + x.fRev), 'u')}</td><td class="v secv">${fmS(sum(cr, x => x.aNmv + x.fNmv), 'u')}</td></tr>`; lastCol = r.col; }
      h += `<tr><td class="c0"></td><td class="c1 lab" title="${esc(r.name)}">${esc(r.s)} <span class="xs-nm">${esc(String(r.name).slice(0, 34))}</span></td><td class="v lab" style="text-align:left">${esc(r.col)}</td><td class="v lab">${esc(r.size)}</td><td class="v lab">${r.lot}</td>${months.map(m => { const v = m <= TM ? (r.a[m] || 0) : (r.f[m] || 0); return `<td class="v ${m <= TM ? 'actc' : ''}">${v >= 0.5 ? n0(v) : '–'}</td>`; }).join('')}<td class="v lab b">${n0(r.aU + r.fU)}</td><td class="v">${n0(r.aWf + r.fWf)}</td><td class="v">${n0(r.aAmz + r.fAmz)}</td><td class="v">${fmS(r.aRev + r.fRev, 'u')}</td><td class="v">${fmS(r.aNmv + r.fNmv, 'u')}</td></tr>`; }
    h += `<tr><td class="c0 sec" colspan="2">${L('Total', 'Tổng')}</td><td class="secv"></td><td class="secv"></td><td class="secv"></td>${months.map(m => `<td class="v secv">${n0(sum(rows, x => m <= TM ? (x.a[m] || 0) : (x.f[m] || 0)))}</td>`).join('')}<td class="v secv">${n0(tU)}</td><td class="v secv">${n0(sum(rows, x => x.aWf + x.fWf))}</td><td class="v secv">${n0(sum(rows, x => x.aAmz + x.fAmz))}</td><td class="v secv">${fmS(sum(rows, x => x.aRev + x.fRev), 'u')}</td><td class="v secv">${fmS(sum(rows, x => x.aNmv + x.fNmv), 'u')}</td></tr></tbody></table>`;
    return `${kpis}${charts}<div class="xs-wrap">${h}</div><div class="xs-leg"><span>${L('✓ / shaded columns = actual sales (Tried & True excluded); other months = projection. Projected units are whole units: each day sells 0, 1, 2… units at the SKU’s rate. Lot 1 = shipment 1, lot 2 = shipment 2.', '✓ / cột tô nền = số bán thực tế (không tính Tried & True); các tháng khác = dự phóng. Số dự phóng là số nguyên: mỗi ngày bán 0, 1, 2… cái theo tốc độ của mã. Lô 1 = lô hàng 1, lô 2 = lô hàng 2.')}</span></div>`; };
  const xsBody = `<div class="xsb" data-t="cf" data-k="base" data-v="usd">
    <div class="xs-tabs">${[['cf', 'Cashflow 26+27', L('Cash by the month money moves', 'Tiền theo tháng thực thu / chi')], ['pnl', 'Summary PnL 26+27', L('Accrual by sale month', 'Ghi nhận theo tháng bán')], ['sku', 'Forecast SKU', L('Units by SKU, collection, size, platform', 'Số bán theo SKU, collection, size, sàn')]].map(([t, a, b]) => `<button type="button" data-t="${t}" onclick="${setA('t', t)}"><b>${a}</b><span>${b}</span></button>`).join('')}</div>
    <div class="xs-bar"><div class="xs-sc">${KEYS.map(k => `<button type="button" data-k="${k}" onclick="${setA('k', k)}" style="--scc:${COL[k]}"><i></i>${NM[k]}</button>`).join('')}</div>
      <div class="xs-vs">${[['usd', '$'], ['pct', '% Rev']].map(([v, l]) => `<button type="button" data-v="${v}" onclick="${setA('v', v)}">${l}</button>`).join('')}</div></div>
    ${KEYS.map(k => `<div class="xs-pane xs-cf xs-${k}">${viewCf(k)}</div><div class="xs-pane xs-pnl xs-${k}">${viewPnl(k)}</div><div class="xs-pane xs-sku xs-${k}">${viewSku(k)}</div>`).join('')}
    ${legend}</div>`;
  const expB = `<button type="button" class="p2-exp" onclick="const c=this.closest('.card'),f=c.classList.toggle('p2-full');document.body.classList.toggle('p2-lock',f);this.querySelector('span').textContent=f?this.dataset.c:this.dataset.o" data-o="${L('Open as sheet', 'Mở dạng trang tính')}" data-c="${L('Close', 'Đóng')}">⤢ <span>${L('Open as sheet', 'Mở dạng trang tính')}</span></button>`;
  const xlB = `<button type="button" class="p2-exp p2-xl" onclick="window.__p2export&&window.__p2export(this)">⬇ ${L('Export Excel', 'Xuất Excel')}</button>`;
  const xsCard = card(L('Financial plan — shipments 1 + 2', 'Kế hoạch tài chính — lô 1 + 2'), L(`Company template · actual from Oct 2026 + projection until the last receipt (Global project stops after shipment 2)`, `Theo template công ty · thực tế từ 10/2026 + dự phóng tới khoản tiền cuối (dừng project Global sau lô 2)`), xsBody, { actions: xlB + expB, cls: 'p2-sheetcard' });
  // ================= Minimum selling price per SKU (break-even after every per-unit cost, Base Case assumptions) =================
  // Wayfair: what we must receive per unit (wholesale after promotion) so that DDA 4%, returns, ads, landed cost, unloading, fulfillment and damage are covered.
  //   vanity ads scale with the base cost (ads % × base), cart ads are a cost per unit. Amazon (cart): net after promotion must cover referral, coupon, Multichannel, ads, returns, damage.
  const mpCalc = noAds => { const b = R.base, refOn = H.amz.refBase * (1 + H.amz.refTax) * (1 - H.amz.refDiscShare), refOff = H.amz.refBase * (1 + H.amz.refTax), dV9 = P2.sc.base.dmgV, dC = P2.sc.base.dmgC, aK = noAds ? 0 : 1;
    return b.rows.map(r => { const fixed = r.landed + r.unload + r.ful, out = { s: r.s, name: r.name, cart: r.cart, landed: r.landed, base: r.base, dk: r.dk, net: r.wfNmv };
      if (!r.cart) { const den = 1 - 0.04 - aK * b.adsV / (1 - r.dk); out.nMin = fixed / den; }   // BEP = landed cost + unloading + fulfillment + DDA 4% + ads (no incidents, no returns)
      else { const den = 1 - 0.04, cost = fixed + aK * b.adsCartWf; out.nMin = cost / den;   // no cart returns on Wayfair so far
        const ac = r.landed + r.unload + P2.mcf + aK * b.adsAmz + H.amz.couponU;
        out.amz = { list: r.amzList, net: r.amzNmv, disc: r.amzDisc, nMin: ac / (1 - refOn), nMinOff: ac / (1 - refOff) }; out.amz.listMin = out.amz.nMin / (1 - r.amzDisc); }
      out.bMin = out.nMin / (1 - r.dk); out.maxDisc = r.base ? 1 - out.nMin / r.base : 0; out.room = out.nMin ? r.wfNmv / out.nMin - 1 : 0; return out; }); };
  const okTag = v => `<span class="p2-ok ${v >= 0.05 ? 'g' : v >= 0 ? 'w' : 'b'}">${v >= 0.05 ? L('Safe', 'An toàn') : v >= 0 ? L('Thin', 'Sát hòa vốn') : L('Loss', 'Lỗ')}</span>`;
  const mpView = noAds => { const mp = mpCalc(noAds);
    const mpRows = mp.flatMap(r => { const main = `<tr><td><b>${esc(r.s)}</b> <span class="sub">Wayfair</span><div class="sub">${esc(String(r.name).slice(0, 40))}</div></td><td class="num">${U2(r.landed)}</td><td class="num">${U2(r.base)}</td><td class="num">${pct(r.dk, 1)}</td><td class="num">${U2(r.net)}</td><td class="num b">${U2(r.nMin)}</td><td class="num b">${U2(r.bMin)}</td><td class="num">${pct(Math.max(0, r.maxDisc), 1)}</td><td class="num ${r.room < 0 ? 'neg' : ''}">${r.room >= 0 ? '+' : ''}${pct(r.room, 1)}</td><td>${okTag(r.room)}</td></tr>`;
      if (!r.amz) return [main]; const a = r.amz, room = a.net / a.nMin - 1;
      return [main, `<tr><td><b>${esc(r.s)}</b> <span class="sub">Amazon</span><div class="sub">${L(`without the ⅔ referral discount: min net ${U2(a.nMinOff)}`, `nếu hết ưu đãi ⅔ phí giới thiệu: tối thiểu ${U2(a.nMinOff)}`)}</div></td><td class="num">${U2(r.landed)}</td><td class="num">${U2(a.list)}</td><td class="num">${pct(a.disc, 1)}</td><td class="num">${U2(a.net)}</td><td class="num b">${U2(a.nMin)}</td><td class="num b">${U2(a.listMin)}</td><td class="num">${pct(Math.max(0, 1 - a.nMin / a.list), 1)}</td><td class="num ${room < 0 ? 'neg' : ''}">${room >= 0 ? '+' : ''}${pct(room, 1)}</td><td>${okTag(room)}</td></tr>`]; });
    const mpT = `<div class="tbl-wrap"><table class="tbl p2-mp"><thead><tr><th>SKU</th><th class="num">${L('Landed cost', 'Giá vốn về kho')}</th><th class="num">${L('Base cost / list now', 'Base cost / giá niêm yết hiện tại')}</th><th class="num">${L('Promo now', 'Giảm giá hiện tại')}</th><th class="num">${L('Net price now', 'Giá thực nhận hiện tại')}</th><th class="num">${L('Min net price', 'Giá thực nhận tối thiểu')}</th><th class="num">${L('Min base cost / list (same promo)', 'Base cost / niêm yết tối thiểu (giữ mức giảm giá)')}</th><th class="num">${L('Max promo on today’s price', 'Giảm giá tối đa trên giá hiện tại')}</th><th class="num">${L('Safety margin', 'Biên an toàn')}</th><th></th></tr></thead><tbody>${mpRows.join('')}</tbody></table></div>`;
    const bul = mp.flatMap(r => [{ l: `${r.s} · Wayfair`, now: r.net, min: r.nMin }, ...(r.amz ? [{ l: `${r.s} · Amazon`, now: r.amz.net, min: r.amz.nMin }] : [])]).sort((a, b) => (a.now / a.min) - (b.now / b.min));
    const bulMax = Math.max(...bul.map(b => Math.max(b.now, b.min))) * 1.08;
    const bulCh = `<div class="p2-bul">${bul.map(b => { const ok = b.now >= b.min, gap = b.now - b.min; return `<div class="r" data-tip="${esc(tipRows(b.l, [[L('Net price now', 'Giá thực nhận hiện tại'), U2(b.now)], [L('Break-even', 'Hòa vốn'), U2(b.min)], [L('Gap', 'Chênh lệch'), (gap >= 0 ? '+' : '') + U2(gap)]]))}"><span class="l">${esc(b.l)}</span><div class="t"><i class="now ${ok ? 'g' : 'b'}" style="width:${b.now / bulMax * 100}%"></i><i class="min" style="left:${b.min / bulMax * 100}%"></i></div><span class="v ${ok ? '' : 'neg'}">${gap >= 0 ? '+' : '−'}${U2(Math.abs(gap))}</span></div>`; }).join('')}</div>
      <div class="legend"><span><i style="background:${cssv('--good')}"></i>${L('Net price today — above break-even', 'Giá thực nhận hiện tại — trên hòa vốn')}</span><span><i style="background:${cssv('--crit')}"></i>${L('below break-even', 'dưới hòa vốn')}</span><span><i style="background:currentColor;width:3px"></i>${L('Break-even price', 'Giá hòa vốn')}</span></div>`;
    const nLoss = bul.filter(b => b.now < b.min).length;
    return `<div class="grid g-21">${card(L('Price today vs break-even', 'Giá hiện tại so với hòa vốn'), L(`${nLoss} of ${bul.length} lines below break-even · number on the right = above (+) or below (−) break-even, per unit`, `${nLoss}/${bul.length} dòng dưới hòa vốn · số bên phải = cao hơn (+) hay thấp hơn (−) giá hòa vốn mỗi unit`), bulCh)}${card(L('How to read', 'Cách đọc'), '', `<ul class="p2-iss"><li>${L('<b>Min net price</b>: the least we can receive per unit after promotion without losing money.', '<b>Giá thực nhận tối thiểu</b>: số tiền thấp nhất được nhận mỗi unit sau khuyến mãi mà không lỗ.')}</li><li>${L('<b>Min base cost</b>: the base cost to set on Wayfair (list price on Amazon) if the promotion stays as it is.', '<b>Base cost tối thiểu</b>: base cost cần đặt trên Wayfair (giá niêm yết trên Amazon) nếu giữ nguyên mức giảm giá.')}</li><li>${L('<b>Max promo</b>: the deepest discount on today’s price before the unit starts losing money.', '<b>Giảm giá tối đa</b>: mức giảm sâu nhất trên giá hiện tại trước khi bắt đầu lỗ.')}</li><li>${noAds ? L('<b>Ads excluded</b>: the price that covers product and platform costs only — the floor if ads were switched off.', '<b>Không tính quảng cáo</b>: giá chỉ đủ bù giá vốn và phí sàn — mức sàn nếu tắt quảng cáo.') : L('Ads per unit: vanity ' + pct(R.base.adsV, 1) + ' of base cost; cart ' + U2(R.base.adsCartWf) + ' Wayfair / ' + U2(R.base.adsAmz) + ' Amazon.', 'Quảng cáo / unit: vanity ' + pct(R.base.adsV, 1) + ' base cost; kệ ' + U2(R.base.adsCartWf) + ' Wayfair / ' + U2(R.base.adsAmz) + ' Amazon.')}</li><li>${L('<b>BEP</b> adds up: landed cost (FOB + freight VN→US + duty) + fulfillment + platform fees + ads. Incidents and returns are not included.', '<b>BEP</b> cộng dồn: giá vốn (FOB + cước VN→US + thuế) + fulfillment + phí sàn + quảng cáo. Không tính sự cố và hoàn hàng.')}</li></ul>`)}</div>${mpT}`; };
  const mpBody = `<div class="mpb" data-a="on"><div class="xs-bar"><div class="xs-vs">${[['on', L('Include ads', 'Có tính quảng cáo')], ['off', L('Exclude ads', 'Không tính quảng cáo')]].map(([v, l]) => `<button type="button" data-a="${v}" onclick="this.closest('.mpb').dataset.a='${v}'">${l}</button>`).join('')}</div></div><div class="mp-on">${mpView(false)}</div><div class="mp-off">${mpView(true)}</div></div>`;
  const mpCard = card(L('Minimum selling price per SKU — no loss', 'Giá bán tối thiểu theo SKU — để không lỗ'), L('Break-even (BEP) = landed cost (FOB + freight VN→US + duty 25%) + fulfillment (unloading, CastleGate / Multichannel) + platform fees (Wayfair DDA 4%; Amazon referral + coupon) + ads · no incidents, no returns · before G&A', 'Hòa vốn (BEP) = giá vốn (FOB + cước VN→US + thuế 25%) + fulfillment (bốc dỡ, CastleGate / Multichannel) + phí sàn (Wayfair DDA 4%; Amazon phí giới thiệu + coupon) + quảng cáo · không tính sự cố, không tính hoàn hàng · trước G&A'), mpBody);
  const lv = [
    [L('Extra promotion Base can still absorb', 'Khuyến mãi thêm tối đa Base vẫn hòa vốn'), `${ddB >= 0 ? '+' : ''}${(ddB * 100).toFixed(1)} pt`, L(`Average Wayfair discount ${pct(R.base.T.vanDisc, 1)} on vanities and ${pct(R.base.cart.dk || 0, 1)} on the cart; Amazon net ${usd(R.base.cart.amzNmv || 0, 2)}`, `Giảm giá Wayfair TB ${pct(R.base.T.vanDisc, 1)} cho vanity và ${pct(R.base.cart.dk || 0, 1)} cho kệ; Amazon thực nhận ${usd(R.base.cart.amzNmv || 0, 2)}`)],
    [L('Keep the model’s promotions, change ads', 'Giữ khuyến mãi theo mô hình, chỉnh quảng cáo'), lvAds == null ? L('not enough', 'không đủ') : pct(lvAds, 0) + L(' of current', ' mức hiện tại'), lvAds == null ? L('Even with zero ads Base stays below break-even', 'Dù tắt hết quảng cáo Base vẫn chưa hòa vốn') : L('Ads budget at this share of the Oct–Dec rate', 'Ngân sách quảng cáo bằng tỷ lệ này so với 10–12')],
    [L('Keep the model’s promotions, change prices', 'Giữ khuyến mãi theo mô hình, chỉnh giá'), lvPx == null ? '—' : `+${(lvPx * 100).toFixed(1)}%`, L('Base cost on Wayfair and Amazon list price raised by this much', 'Tăng base cost Wayfair và giá niêm yết Amazon theo mức này')],
    [L('As modelled', 'Theo mô hình (không chỉnh thêm)'), usd(atHist), L('Base profit after incidents as projected', 'Lợi nhuận sau sự cố của Base theo dự phóng')],
  ];
  const lvT = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${L('Lever', 'Đòn bẩy')}</th><th class="num">${L('Needed', 'Mức cần')}</th><th>${L('Meaning', 'Ý nghĩa')}</th></tr></thead><tbody>${lv.map(([a, b, c]) => `<tr><td><b>${a}</b></td><td class="num">${b}</td><td class="sub">${c}</td></tr>`).join('')}</tbody></table></div>`;
  // ---- scenario comparison charts
  const sb = (title, f, fmt, note) => card(title, note || '', p2DivBars(KEYS.map(k => ({ label: NM[k], v: f(R[k]), color: COL[k] })), { h: 230, w: CW('half'), fmt }));
  const pctF = v => (v * 100).toFixed(1) + '%';
  const curveDays = []; for (let d = 0; d <= 150; d += 5) curveDays.push(d);
  const curve = lines(curveDays.map(d => d % 15 === 0 ? L('day ', 'ngày ') + d : ''), KEYS.map(k => ({ name: NM[k], color: COL[k], vals: curveDays.map(d => Math.round(sum(R[k].rows, r => d === 0 ? 0 : (r.cs[Math.min(d, r.cs.length) - 1] ?? r.sold)) / Math.max(1, R[k].T.sold) * 1000) / 10) })), { fmt: v => v + '%', h: 260, w: CW('half'), area: false });
  const scoreCh = `<div class="grid g-2">${sb(L('Units sold in the 90 free days', 'Số bán trong 90 ngày miễn phí'), r => Math.round(r.T.sold90), n0, L('of 121 units in shipment 2', 'trên 121 units lô 2'))}${card(L('Share of shipment 2 sold, by day', 'Tỷ lệ lô 2 đã bán theo ngày'), L('From Wayfair receipt · day 90 = end of free storage', 'Từ ngày Wayfair nhập kho · ngày 90 = hết miễn phí lưu kho'), curve)}</div>
    <div class="grid g-2">${sb(L('Net revenue (after promotion)', 'Doanh thu thực (sau khuyến mãi)'), r => Math.round(r.T.nmv), usd, L('Slower demand → deeper promotion → less revenue', 'Bán chậm → khuyến mãi sâu → doanh thu thấp hơn'))}${sb(L('Marketing cost — promotion + ads, % of Rev', 'Chi phí marketing — khuyến mãi + quảng cáo, % Rev'), r => (r.T.promo + r.T.ads) / (r.T.gross || 1), pctF)}</div>
    <div class="grid g-2">${sb(L('Profit before incidents', 'Lợi nhuận trước sự cố'), r => Math.round(r.T.profitEx), usd)}${sb(L('Profit after incidents', 'Lợi nhuận sau sự cố'), r => Math.round(r.T.profit), usd, L('Contribution, before G&A', 'Lợi nhuận đóng góp, trước G&A'))}</div>`;
  // ================= Excel export (company template) =================
  window.__p2export = async btn => {
    const old = btn && btn.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = L('Preparing…', 'Đang tạo file…'); }
    try {
      if (!window.ExcelJS) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'assets/exceljs.min.js?v=1'; sc.onload = res; sc.onerror = () => rej(new Error('ExcelJS')); document.head.appendChild(sc); });
      const wb = new ExcelJS.Workbook(); wb.creator = 'Lignarc Dashboard'; wb.created = new Date();
      const F = { or: 'FFFF9900', bl: 'FF0000FF', sub: 'FFFCE5CD', lab: 'FFFFF2CC', w: 'FFFFFFFF', act: 'FFB45F06' }, fill = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: c } });
      const font = (o = {}) => ({ name: 'Lexend', size: 10, ...o }), bd = { top: { style: 'thin', color: { argb: 'FFD9D9D9' } }, left: { style: 'thin', color: { argb: 'FFD9D9D9' } }, bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } }, right: { style: 'thin', color: { argb: 'FFD9D9D9' } } };
      const NF = { u: '$#,##0;[Red]-$#,##0;"$0"', p: '0.00%;[Red]-0.00%', n: '#,##0' }, strip = v => String(v == null ? '' : v).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      const colL = n => { let s = ''; n++; while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
      const ruleOf = k => ({ worst: L('Worst Case — demand 75% of Oct–Dec actual; discount can only rise, max +10 points; slow SKUs run past the 90 free days', 'Worst Case — sức bán 75% so với thực tế 10–12; giảm giá chỉ tăng, tối đa +10 điểm; SKU chậm lố 90 ngày miễn phí'), base: L('Base Case — demand 100% of Oct–Dec actual; discount −5 / +20 points to sell out within 90 days', 'Base Case — sức bán 100% so với thực tế 10–12; giảm giá −5 / +20 điểm để bán hết trong 90 ngày'), best: L('Best Case — demand 115% of Oct–Dec actual; discount −10 / +20 points to sell out within 90 days', 'Best Case — sức bán 115% so với thực tế 10–12; giảm giá −10 / +20 điểm để bán hết trong 90 ngày') })[k];
      // one template sheet: A narrow | B label | C Ratio to Rev | D Total | months… | Note
      const tplSheet = (name, k, rows, cols, title, extra) => {
        const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 4, ySplit: 4 }], properties: { defaultRowHeight: 16 } }), L2 = LED[k], c0 = 4, nc = c0 + cols.length;
        ws.columns = [{ width: 3 }, { width: 34 }, { width: 13 }, { width: 14 }, ...cols.map(() => ({ width: 11.5 })), { width: 70 }];
        ws.getCell('A1').value = title; ws.getCell('A1').font = font({ bold: true, size: 13 }); ws.getCell('A2').value = ruleOf(k) + ' · ' + L('exported', 'xuất ngày') + ' ' + dV(M.today); ws.getCell('A2').font = font({ italic: true, color: { argb: 'FF666666' } });
        const r1 = ws.getRow(3), r2 = ws.getRow(4); let ci = c0;
        cols.reduce((g, m) => { const y = m === PRE ? '2026' : m.slice(0, 4); const last = g[g.length - 1]; if (last && last.y === y) last.n++; else g.push({ y, n: 1 }); return g; }, []).forEach(g => { ws.mergeCells(3, ci + 1, 3, ci + g.n); ws.getCell(3, ci + 1).value = +g.y; ci += g.n; });
        r2.getCell(2).value = 'Month'; r2.getCell(3).value = 'Ratio to Rev'; r2.getCell(4).value = 'Total'; cols.forEach((m, i) => { r2.getCell(c0 + 1 + i).value = m === PRE ? L('Before Oct', 'Trước 10') : +m.slice(5); }); r2.getCell(nc + 1).value = L('Note', 'Ghi chú');
        for (const r of [r1, r2]) for (let c = 1; c <= nc + 1; c++) { const cell = r.getCell(c); cell.font = font({ bold: true, color: { argb: c === 3 || c === 4 ? F.w : 'FF1F1F1F' } }); cell.alignment = { horizontal: c === 2 ? 'left' : 'center' }; cell.border = bd;
          cell.fill = fill(c === 3 || c === 4 ? F.bl : c > c0 && c <= nc ? F.or : c === 2 && r === r2 ? F.or : F.w); }
        cols.forEach((m, i) => { if (m <= TM || m === PRE) r2.getCell(c0 + 1 + i).border = { ...bd, bottom: { style: 'medium', color: { argb: F.act } } }; });
        let rn = 5; const revRow = 5 + rows.findIndex(r => r[0] === 'Rev'), first = colL(c0), lastC = colL(nc - 1);
        for (const [lab, f, fm, cls, note, tf] of rows) {
          if (f == null) { rn++; continue; }
          const row = ws.getRow(rn), money = fm === 'u';
          row.getCell(cls === 'sec' || cls === 'sub' ? 1 : 2).value = strip(lab); if (cls === 'sec' || cls === 'sub') ws.mergeCells(rn, 1, rn, 2);
          cols.forEach((m, i) => { const v = f(L2[m]); row.getCell(c0 + 1 + i).value = Math.abs(v) < 1e-9 ? 0 : (fm === 'n' ? Math.round(v * 100) / 100 : v); row.getCell(c0 + 1 + i).numFmt = NF[fm]; });
          if (fm === 'p') { const tv = tf ? tf(cols.map(m => L2[m])) : null; row.getCell(4).value = tv == null ? null : tv; row.getCell(4).numFmt = NF.p; }
          else { row.getCell(4).value = { formula: `SUM(${first}${rn}:${lastC}${rn})`, result: sum(cols, m => f(L2[m]) || 0) }; row.getCell(4).numFmt = NF[fm]; }
          if (money) { row.getCell(3).value = { formula: `IFERROR(D${rn}/D$${revRow},0)` }; row.getCell(3).numFmt = NF.p; }
          row.getCell(nc + 1).value = strip(note || '');
          for (let c = 1; c <= nc + 1; c++) { const cell = row.getCell(c); cell.border = bd; cell.font = font({ bold: cls === 'sec' || cls === 'sub' || c <= 4, color: { argb: c === nc + 1 ? 'FF666666' : 'FF1F1F1F' }, size: c === nc + 1 ? 9 : 10 });
            cell.fill = fill(cls === 'sec' ? F.or : cls === 'sub' ? F.sub : (c >= 2 && c <= 4) ? F.lab : F.w); if (c === nc + 1) cell.alignment = { wrapText: false }; }
          rn++; }
        if (extra) extra(ws, rn + 1, c0, nc);
        return ws; };
      for (const k of KEYS) tplSheet(`Cashflow - ${NM[k].split(' ')[0]}`, k, cfRows, cfCols, 'Cashflow 26+27 — ' + NM[k], (ws, rn, c0, nc) => {
        const L2 = LED[k]; let run = 0; const cum = cfCols.map(m => (run += L2[m].cRev - outOf(L2[m])));
        [['Cummulative', cum], ['In', cfCols.map(m => L2[m].cRev)], ['Out', cfCols.map(m => outOf(L2[m]))]].forEach(([lab, vals], j) => { const row = ws.getRow(rn + j); row.getCell(1).value = lab; ws.mergeCells(rn + j, 1, rn + j, 2);
          vals.forEach((v, i) => { row.getCell(c0 + 1 + i).value = v; row.getCell(c0 + 1 + i).numFmt = NF.u; }); row.getCell(4).value = lab === 'Cummulative' ? cum[cum.length - 1] : sum(vals, v => v); row.getCell(4).numFmt = NF.u;
          for (let c = 1; c <= nc; c++) { const cell = row.getCell(c); cell.border = bd; cell.font = font({ bold: j === 0 || c <= 4 }); cell.fill = fill(j === 0 ? F.or : c <= 4 ? F.lab : F.w); } });
        const t = cfTot(k), os = cfCols.map(m => L2[m]), gp = sum(os, pnlGP), nmv = sum(os, o => o.nmv); let mx = 0, pos = 0; cfCols.forEach(m => { const n = L2[m].cRev - outOf(L2[m]); if (n < mx) mx = n; if (n > 0) pos++; });
        [['Gross Profit', gp, 'u'], ['Gross Profit Margin', nmv ? gp / nmv : 0, 'p'], ['Net Profit', t.net, 'u'], ['Net Profit Margin', t.tin ? t.net / t.tin : 0, 'p'], ['ROI', t.mxc ? t.net / -t.mxc : 0, 'p'], ['Maximum Negative CF', mx, 'u'], ['Maximum Negative Cumulative CF', t.mxc, 'u'], ['Number of Positive CF', pos, 'n'], [L('Last money in', 'Nhận tiền cuối'), mLabel(CLOSE[k]), 's']]
          .forEach(([lab, v, f], j) => { const row = ws.getRow(rn + 4 + j); row.getCell(2).value = lab; row.getCell(4).value = v; if (f !== 's') row.getCell(4).numFmt = NF[f]; row.getCell(2).font = font({ bold: true }); row.getCell(4).font = font({ bold: true }); row.getCell(2).fill = fill(F.lab); row.getCell(4).fill = fill(F.lab); row.getCell(2).border = bd; row.getCell(4).border = bd; }); });
      for (const k of KEYS) tplSheet(`Summary PnL - ${NM[k].split(' ')[0]}`, k, pnlRows, pnlCols, 'Summary PnL 26+27 — ' + NM[k]);
      // forecast per SKU and scenario
      { const ws = wb.addWorksheet('Forecast SKU', { views: [{ state: 'frozen', xSplit: 2, ySplit: 0 }] });
        const fm = []; for (let m = '2027-01'; m <= MEND; m = mAdd(m, 1)) fm.push(m);
        const head = ['SKU', L('Product', 'Sản phẩm'), L('Shipment', 'Lô'), L('Qty', 'SL'), L('Landed cost', 'Giá vốn về kho'), 'Base cost', L('Discount WF', 'Giảm giá WF'), L('Net price WF', 'Giá thực nhận WF'), L('Net price AMZ', 'Giá thực nhận AMZ'), ...fm.map(m => mLabel(m)), L('Units', 'Tổng SL'), 'Wayfair', 'Amazon', 'Rev', 'Net Rev', L('Profit (shipment 2)', 'Lợi nhuận (lô 2)'), L('Profit / unit', 'Lãi / unit')];
        ws.columns = head.map((h, i) => ({ width: i === 1 ? 40 : i === 0 ? 9 : 12 }));
        let rn = 1;
        for (const k of KEYS) { const r = R[k];
          const tr = ws.getRow(rn); tr.getCell(1).value = ruleOf(k); tr.getCell(1).font = font({ bold: true, size: 12 }); ws.mergeCells(rn, 1, rn, head.length); tr.getCell(1).fill = fill(F.or); rn++;
          const info = ws.getRow(rn); info.getCell(1).value = `${L('Received', 'Nhập kho')} ${dV(r.start)} · ${L('sold out', 'bán hết')} ${dV(r.sellout)} (${r.W} ${L('days', 'ngày')}) · ${L('promotion vs Oct–Dec', 'khuyến mãi so với 10–12')} ${(r.dd * 100).toFixed(1)} pt · ${L('incidents', 'sự cố')} ${pc(P2.sc[k].dmgV)} / ${pc(P2.sc[k].dmgC)}`; info.getCell(1).font = font({ italic: true }); ws.mergeCells(rn, 1, rn, head.length); rn++;
          const hr = ws.getRow(rn); head.forEach((h, i) => { const c = hr.getCell(i + 1); c.value = h; c.font = font({ bold: true, color: { argb: i >= 9 && i < 9 + fm.length ? 'FF1F1F1F' : 'FFFFFFFF' } }); c.fill = fill(i >= 9 && i < 9 + fm.length ? F.or : F.bl); c.border = bd; c.alignment = { horizontal: 'center', wrapText: true }; }); hr.height = 30; const h0 = rn; rn++;
          const all = [...r.rows.map(x => ({ ...x, lot: L('Shipment 2', 'Lô 2') })), ...r.xrows.map(x => ({ ...x, lot: L('Shipment 1 (in stock)', 'Lô 1 (còn tồn)'), dk: x.base ? 1 - x.wfNmv / x.base : 0 }))];
          for (const x of all) { const row = ws.getRow(rn), mo = x.mo || {}, tU = sum(fm, m => (mo[m] || {}).u || 0), tW = sum(fm, m => (mo[m] || {}).wf || 0), tA = sum(fm, m => (mo[m] || {}).amz || 0);
            const vals = [x.s, strip(x.name), x.lot, x.q, x.landed, x.base, x.dk, x.wfNmv, x.cart ? x.amzNmv : null, ...fm.map(m => Math.round(((mo[m] || {}).u || 0) * 10) / 10), tU, tW, tA, sum(fm, m => (mo[m] || {}).rev || 0), sum(fm, m => (mo[m] || {}).nmv || 0), x.s1 ? null : x.profit, x.s1 || !x.sold ? null : x.profit / x.sold];
            vals.forEach((v, i) => { const c = row.getCell(i + 1); c.value = v; c.border = bd; c.font = font(); c.numFmt = [4, 5, 7, 8].includes(i) || i >= 9 + fm.length + 3 ? NF.u : i === 6 ? '0.0%' : i >= 9 ? '#,##0.0' : '@'; if (i === 3) c.numFmt = '#,##0'; });
            row.getCell(9 + fm.length + 1).numFmt = '#,##0.0'; row.getCell(9 + fm.length + 2).numFmt = '#,##0.0'; row.getCell(9 + fm.length + 3).numFmt = '#,##0.0'; rn++; }
          const tot = ws.getRow(rn); tot.getCell(1).value = L('Total', 'Tổng'); ws.mergeCells(rn, 1, rn, 3);
          for (let i = 4; i <= head.length; i++) { if ([5, 6, 7, 8, 9, head.length].includes(i)) continue; const cl = colL(i - 1); tot.getCell(i).value = { formula: `SUM(${cl}${h0 + 1}:${cl}${rn - 1})` }; tot.getCell(i).numFmt = ws.getRow(rn - 1).getCell(i).numFmt; }
          for (let i = 1; i <= head.length; i++) { const c = tot.getCell(i); c.font = font({ bold: true }); c.fill = fill(F.lab); c.border = bd; }
          rn += 3; } }
      // minimum prices
      { const ws = wb.addWorksheet(L('Minimum price', 'Giá tối thiểu')); ws.columns = [{ width: 10 }, { width: 11 }, { width: 38 }, ...Array(8).fill({ width: 15 })];
        const head = ['SKU', L('Channel', 'Kênh'), L('Product', 'Sản phẩm'), L('Landed cost', 'Giá vốn về kho'), L('Base cost / list', 'Base cost / niêm yết'), L('Discount now', 'Giảm giá hiện tại'), L('Net price now', 'Giá thực nhận hiện tại'), L('Min net price (with ads)', 'Thực nhận tối thiểu (có ads)'), L('Min net price (no ads)', 'Thực nhận tối thiểu (không ads)'), L('Min base/list (with ads)', 'Base/niêm yết tối thiểu (có ads)'), L('Safety margin (with ads)', 'Biên an toàn (có ads)')];
        ws.getCell('A1').value = L('Minimum selling price per SKU — BEP = landed cost + fulfillment + platform fees + ads (no incidents, no returns), before G&A', 'Giá bán tối thiểu theo SKU — BEP = giá vốn + fulfillment + phí sàn + quảng cáo (không tính sự cố, hoàn hàng), trước G&A'); ws.getCell('A1').font = font({ bold: true, size: 12 });
        const hr = ws.getRow(3); head.forEach((h, i) => { const c = hr.getCell(i + 1); c.value = h; c.font = font({ bold: true, color: { argb: 'FFFFFFFF' } }); c.fill = fill(F.bl); c.border = bd; c.alignment = { wrapText: true, horizontal: 'center' }; }); hr.height = 32;
        const A1 = mpCalc(false), A0 = mpCalc(true); let rn = 4;
        A1.forEach((r, i) => { const z = A0[i]; const lines = [['Wayfair', r.landed, r.base, r.dk, r.net, r.nMin, z.nMin, r.bMin, r.room]]; if (r.amz) lines.push(['Amazon', r.landed, r.amz.list, r.amz.disc, r.amz.net, r.amz.nMin, z.amz.nMin, r.amz.listMin, r.amz.net / r.amz.nMin - 1]);
          lines.forEach(([ch, ...v]) => { const row = ws.getRow(rn); [r.s, ch, strip(r.name), ...v].forEach((x, j) => { const c = row.getCell(j + 1); c.value = x; c.border = bd; c.font = font({ bold: j === 7 }); c.numFmt = j === 5 || j === 10 ? '0.0%;[Red]-0.0%' : j >= 3 ? NF.u : '@'; }); rn++; }); }); }
      // assumptions
      { const ws = wb.addWorksheet(L('Assumptions', 'Giả định')); ws.columns = [{ width: 38 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 110 }];
        const hr = ws.getRow(1); [L('Driver', 'Yếu tố'), ...KEYS.map(k => NM[k]), L('Basis', 'Căn cứ')].forEach((h, i) => { const c = hr.getCell(i + 1); c.value = h; c.font = font({ bold: true, color: { argb: 'FFFFFFFF' } }); c.fill = fill(F.bl); c.border = bd; });
        drv.forEach(([l, f, b], i) => { const row = ws.getRow(i + 2); [strip(l), ...KEYS.map(k => strip(f(k))), strip(b)].forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; c.border = bd; c.font = font({ bold: j === 0 }); c.alignment = { wrapText: j === 4, vertical: 'top' }; }); }); }
      const buf = await wb.xlsx.writeBuffer(), url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a');
      a.href = url; a.download = `Lignarc_Financial_Plan_${M.today}.xlsx`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
    } catch (e) { console.error(e); if (btn) btn.innerHTML = L('Export failed', 'Xuất file lỗi'); setTimeout(() => { if (btn) { btn.innerHTML = old; btn.disabled = false; } }, 2500); return; }
    if (btn) { btn.innerHTML = old; btn.disabled = false; } };
  return `<div class="p2-wrap" data-notr>${pageHead(L('Projection Plan · 2nd Shipment', 'Projection Plan · Lô hàng 2'), L(`${n0(sum(po.items, i => i[1]))} units · container ${esc(po.container || '')} · scenarios by sell-out time from Wayfair receipt · costs from POs, CastleGate invoices and Oct–Dec actuals`, `${n0(sum(po.items, i => i[1]))} units · container ${esc(po.container || '')} · 3 kịch bản theo thời gian bán hết kể từ ngày Wayfair nhập kho · chi phí theo PO, hóa đơn CastleGate và số thực tế 10–12`))}
  ${hero}
  <div class="grid g-1">${card(L('Shipment schedule', 'Lịch tàu thực tế'), L('Partner Home › Inbound order WHS-467016-45830405', 'Partner Home › Inbound order WHS-467016-45830405'), tl)}</div>
  <div class="grid g-1">${card(L('Units sold by month — actual vs projection', 'Số bán theo tháng — thực tế và dự phóng'), L(`Oct–Dec 2026 are actual sales (${n0(actTot)} units, Tried & True excluded) · from Jan 2027 the projection for each scenario, shipment 2 + shipment 1 units still in stock`, `10–12/2026 là số bán thực tế (${n0(actTot)} units, không tính Tried & True) · từ 1/2027 là dự phóng từng kịch bản, gồm lô 2 + hàng lô 1 còn tồn`), unitsCh)}</div>
  <div class="grid g-1">${card(L('Units by collection, size and platform', 'Số bán theo collection, kích thước và sàn'), L('Solid = actual Oct–Dec 2026 · hatched = shipment 2 + shipment 1 stock to sell in 2027 · the same in every scenario because every scenario sells everything (only the timing and price differ)', 'Phần đặc = thực tế 10–12/2026 · gạch chéo = lô 2 + tồn lô 1 bán trong 2027 · giống nhau ở cả 3 kịch bản vì kịch bản nào cũng bán hết (chỉ khác thời gian và giá)'), mixCharts('base'))}</div>
  <div class="grid g-1">${card(L('The three scenarios side by side', 'So sánh 3 kịch bản'), L('Shipment 2 · every bar carries its value', 'Lô 2 · mỗi cột ghi sẵn số'), scoreCh)}</div>
  <div class="grid g-2">${card(L('The three scenarios — what each needs', '3 kịch bản — điều kiện của từng kịch bản'), L('Promotion and profit are results of each SKU’s demand', 'Khuyến mãi và lợi nhuận là kết quả từ sức bán của từng SKU'), cmpT)}${card(L('When shipment 2 sells out', 'Khi nào lô 2 bán hết'), L('Bar = selling window from Wayfair receipt · dashed line = end of 90 free storage days · hatched = paying storage', 'Thanh = thời gian bán từ ngày Wayfair nhập kho · vạch đứt = hết 90 ngày miễn phí lưu kho · phần gạch chéo = phải trả phí lưu kho'), ganttCh)}</div>
  <div class="grid g-1">${mpCard}</div>
  <div class="grid g-1">${xsCard}</div>
  <div class="grid g-1">${card(L('P&L by scenario', 'P&L theo kịch bản'), L('Whole shipment; profit before G&A', 'Cả lô hàng; lợi nhuận trước chi phí quản lý'), plT)}</div>
  <div class="grid g-1">${card(L('Room before Base breaks even', 'Khoảng an toàn trước khi Base về hòa vốn'), L('Each line alone takes Base to profit = 0 (negative = room to spend, positive = needed)', 'Mỗi dòng một cách riêng đưa Base về lợi nhuận = 0'), lvT)}</div>
  <div class="grid g-1">${card(L('Scenario drivers', 'Các yếu tố của từng kịch bản'), L('Base = Oct–Dec actuals, promotion solved for break-even', 'Base = số thực tế 10–12, khuyến mãi tính ngược để hòa vốn'), drvT)}</div>
  <div class="grid g-1">${splitCard}</div>
  <div class="grid g-1">${card(L('Demand by SKU — the basis of the projection', 'Sức bán theo SKU — căn cứ dự phóng'), L('Rate = units per month while in stock in Oct–Dec 2026 · discount and sell-out days are the model’s result for each scenario · red = past the 90 free days', 'Tốc độ = số bán mỗi tháng khi còn hàng, 10–12/2026 · giảm giá và số ngày bán hết là kết quả mô hình cho từng kịch bản · đỏ = lố 90 ngày miễn phí'), skuT)}</div>
  <div class="grid g-1">${card(L('Cost review — both platforms', 'Rà soát chi phí — cả 2 sàn'), L('Every cost line in the projection and where the number comes from', 'Từng khoản chi phí trong projection và nguồn số liệu'), fees)}</div>
  <div class="grid g-1">${card(L('Differences vs the planning sheet', 'Điểm khác so với sheet kế hoạch'), '', `<ul class="p2-iss">${issues.map(x => `<li>${x}</li>`).join('')}</ul>`)}</div>
  </div>`;
}

const VIEWS = { summary: viewSummary, fba: viewFba, proj2: viewProj2, overview: viewBrief, kpi: viewBrief, sales: viewSales, profit: viewProfit, customers: viewCustomers, promos: viewPromos, listings: viewListings, ads: viewAds, quality: viewQuality, inventory: viewInventory };
function render() {
  renderSidebar();
  const y = scrollY; $('#view').innerHTML = VIEWS[S.tab](); try { applySlides(); } catch (e) {} setTimeout(() => { try { enhancePlans(); } catch (e) {} }, 0); if (render.keep) scrollTo(0, y); render.keep = false; loadMedia();
}
// customer photos: data/media/<name>.enc.json, AES-GCM with the data key, decrypted in the browser only
const MEDIA = new Map();
async function mediaUrl(name) {
  if (MEDIA.has(name)) return MEDIA.get(name);
  const p = (async () => { const f = await (await fetch('data/media/' + name + '.enc.json', { cache: 'force-cache' })).json(); const k = await crypto.subtle.importKey('raw', LIVE.raw, 'AES-GCM', false, ['decrypt']);
    return URL.createObjectURL(new Blob([await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(f.iv) }, k, b64d(f.ct))], { type: 'image/jpeg' })); })();
  MEDIA.set(name, p); p.catch(() => MEDIA.delete(name)); return p;
}
function loadMedia() { if (!LIVE || !LIVE.raw) return; $$('#view img[data-media]').forEach(async im => { try { const u = await mediaUrl(im.dataset.media); im.src = u; const a = im.closest('a'); if (a) a.href = u; } catch (e) { im.classList.add('err'); } }); }
const rerender = () => { render.keep = true; render(); };
function setTab(t) { S.tab = t; $$('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t)); try { history.replaceState(null, '', '#' + t); } catch (e) {} render(); scrollTo({ top: 0, behavior: 'smooth' }); }
$$('#tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
const sb = $('#sidebar');
sb.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.preset) { S.preset = b.dataset.preset; rerender(); }
  else if (b.dataset.plat) { S.platform = b.dataset.plat; rerender(); }
  else if (b.dataset.clear) { S.f[b.dataset.clear].clear(); rerender(); }
  else if (b.dataset.act === 'reset') { FILTER_KEYS.forEach(([k]) => S.f[k].clear()); S.platform = 'all'; S.incTT = false; S.preset = '30d'; S.compare = true; rerender(); }
});
sb.addEventListener('input', e => { const q = e.target.closest('[data-msq]'); if (!q) return; const k = q.dataset.msq, v = q.value.toLowerCase().trim(); (S.msq = S.msq || {})[k] = q.value;
  q.parentElement.querySelectorAll('label[data-mst]').forEach(l => { l.hidden = !!v && !l.dataset.mst.includes(v); }); });
sb.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.f) { const s = S.f[el.dataset.f]; el.checked ? s.add(el.value) : s.delete(el.value); S.open[el.dataset.f] = true; rerender(); const qi = sb.querySelector(`[data-msq="${el.dataset.f}"]`); if (qi && qi.value) qi.focus(); }
  else if (el.id === 'dFrom' || el.id === 'dTo') { const f = $('#dFrom').value, t = $('#dTo').value; if (f && t) { S.preset = 'custom'; [S.from, S.to] = f <= t ? [f, t] : [t, f]; rerender(); } }
  else if (el.id === 'dMonth' && el.value) { const m = el.value, e2 = m + '-' + String(daysIn(m)).padStart(2, '0'); S.preset = 'custom'; S.from = m + '-01'; S.to = e2 > M.today ? M.today : e2; rerender(); }
  else if (el.id === 'dWeek' && el.value) { const w = el.value, e2 = addDays(w, 6); S.preset = 'custom'; S.from = w; S.to = e2 > M.today ? M.today : e2; rerender(); }
  else if (el.id === 'cmp') { S.compare = el.checked; rerender(); }
  else if (el.id === 'incTT') { S.incTT = el.checked; rerender(); }
});
sb.addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.ms) S.open[d.dataset.ms] = d.open; }, true);
$('#view').addEventListener('error', e => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.alt && i.src !== i.dataset.alt) { i.src = i.dataset.alt; i.dataset.alt = ''; } else if (i.tagName === 'IMG' && i.classList.contains('lthumb')) i.style.visibility = 'hidden'; }, true);
$('#view').addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.ld) S.open['ld' + d.dataset.ld] = d.open; }, true);
$('#view').addEventListener('input', e => { if (e.target.matches('[data-sim]')) simUpdate(); const n = e.target.closest('[data-note]'); if (n) store2.set(n.dataset.note, n.value); });
$('#view').addEventListener('change', e => { if (e.target.matches('[data-sim]')) { simUpdate(); return; } if (e.target.matches('[data-ro]')) { store2.set('lg-' + e.target.dataset.ro, Math.max(7, +e.target.value || 0)); rerender(); return; } if (e.target.matches('[data-bcmp]')) { S.bcmp = e.target.value; rerender(); return; } if (e.target.matches('[data-bq]')) { S.bq = e.target.value; rerender(); return; } if (e.target.matches('[data-bwk]')) { S.bwk = e.target.value; if (S.bwk2 && S.bwk2 < S.bwk) S.bwk2 = S.bwk; rerender(); return; } if (e.target.matches('[data-bwk2]')) { S.bwk2 = e.target.value; rerender(); return; } });
$('#view').addEventListener('change', e => { if (e.target.id === 'smVal') { S.sm = { ...(S.sm || {}), v: e.target.value }; rerender(); return; } const fi = e.target.closest('[data-fba]'); if (fi) { const x = store2.get('lg-fba', {}); x[fi.dataset.fba] = isNaN(+fi.value) ? fi.value : +fi.value; store2.set('lg-fba', x); rerender(); } });
$('#view').addEventListener('change', e => { const ks = e.target.closest('[data-kpisel]'); if (ks) { S.kpiM = ks.value; rerender(); } });
$('#view').addEventListener('click', e => {
  const cpi = e.target.closest('[data-copyid]'); if (cpi) { (navigator.clipboard ? navigator.clipboard.writeText(cpi.dataset.copyid) : Promise.reject()).then(() => { cpi.textContent = L('Copied ✓', 'Đã copy ✓'); }).catch(() => {}); return; }
  const pr = e.target.closest('.plan-row'); if (pr && !e.target.closest('a,button,[data-goto],input,select')) { pr.classList.toggle('open'); const m = pr.querySelector('.plan-more'); if (m) m.textContent = pr.classList.contains('open') ? L('Show less ▴', 'Thu gọn ▴') : L('Show more ▾', 'Xem thêm ▾'); return; }
  const li = e.target.closest('.insights li'); if (li && !e.target.closest('a,button,[data-goto]')) { li.classList.toggle('open'); return; }
  const th = e.target.closest('th[data-sort]');
  if (th) { const id = th.closest('table').dataset.table, k = th.dataset.sort, cur = S.sort[id] || {}; S.sort[id] = { k, d: cur.k === k && cur.d === 'desc' ? 'asc' : 'desc' }; rerender(); return; }
  const g = e.target.closest('[data-gran]'); if (g) { S.gran = g.dataset.gran; rerender(); return; }
  const am = e.target.closest('[data-adm]'); if (am) { S.adm = am.dataset.adm; rerender(); return; }
  const km = e.target.closest('[data-kpim]'); if (km) { if (km.dataset.kpim <= M.today.slice(0, 7)) { S.kpiM = km.dataset.kpim; S.bp = 'month'; } if (S.tab !== 'overview') setTab('overview'); else rerender(); return; }
  if (e.target.closest('[data-fbareset]')) { store2.set('lg-fba', {}); rerender(); return; }
  if (e.target.closest('[data-simreset]')) { store2.set('lg-sim', { ads: 0, dep: 0, el: 1.5, vol: 0, rc: false }); rerender(); return; }
  const bp = e.target.closest('[data-bp]'); if (bp) { S.bp = bp.dataset.bp; rerender(); return; }
  const pc = e.target.closest('[data-pcm]'); if (pc) { S.pcm = pc.dataset.pcm; rerender(); return; }
  const cp = e.target.closest('[data-copy]'); if (cp) { const t = cp.parentElement.querySelector('textarea'); try { navigator.clipboard.writeText(t.value); cp.textContent = 'Copied'; } catch (er) { t.select(); } return; }
  const go = e.target.closest('[data-goto]'); if (go) { setTab(go.dataset.goto); return; }
  const smm = e.target.closest('[data-smmode]'); if (smm) { S.sm = { mode: smm.dataset.smmode, v: null }; rerender(); return; }
  const b = e.target.closest('[data-act]'); if (b) { if (b.dataset.act === 'kpiAll') S.kpiAll = !S.kpiAll; if (b.dataset.act === 'present') { S.present = !S.present; S.slide = 0; if (S.present && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); else if (!S.present && document.fullscreenElement) document.exitFullscreen().catch(() => {}); } if (b.dataset.act === 'pdf') { document.body.classList.add('printing'); $$('#view details').forEach(d => d.open = true); setTimeout(() => { print(); document.body.classList.remove('printing'); }, 300); return; } if (b.dataset.act === 'sumCopy') { (navigator.clipboard ? navigator.clipboard.writeText(SUMTXT) : Promise.reject()).then(() => { b.textContent = L('Copied ✓', 'Đã copy ✓'); }).catch(() => prompt('Copy', SUMTXT)); return; }
    if (b.dataset.act === 'sumPng' || b.dataset.act === 'sumPdf') { const el = document.getElementById('smSnap'); if (!el) return; const lbl = b.textContent, isPdf = b.dataset.act === 'sumPdf'; b.textContent = L('Preparing…', 'Đang tạo…');
      const need = ['assets/html-to-image.js', ...(isPdf ? ['assets/jspdf.umd.min.js'] : [])].filter(u => !(u.includes('html-to') ? window.htmlToImage : window.jspdf));
      const load = u => new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = u; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
      Promise.all(need.map(load)).then(() => { document.body.classList.add('snap'); if (isPdf) document.body.classList.add('snap-pdf'); return new Promise(r => setTimeout(r, 80)); })
        .then(() => window.htmlToImage[isPdf ? 'toJpeg' : 'toPng'](el, { pixelRatio: 2, quality: 0.9, backgroundColor: getComputedStyle(document.body).backgroundColor || '#f4efe9', cacheBust: true }))
        .then(url => { const name = `Lignarc_BOD_${(S.sm && S.sm.v) || M.today}`;
          if (!isPdf) { const a = document.createElement('a'); a.download = name + '.png'; a.href = url; a.click(); return; }
          return new Promise(r => { const im = new Image(); im.onload = () => { const W = 794, H = Math.round(im.height * W / im.width), pdf = new window.jspdf.jsPDF({ orientation: 'p', unit: 'pt', format: [W, H] }); pdf.addImage(url, 'JPEG', 0, 0, W, H, undefined, 'FAST'); pdf.save(name + '.pdf'); r(); }; im.src = url; }); })
        .catch(er => console.error('[export]', er)).finally(() => { b.textContent = lbl; document.body.classList.remove('snap', 'snap-pdf'); }); return; }
    if (b.dataset.act === 'copyBrief') { const tx = briefText(); (navigator.clipboard ? navigator.clipboard.writeText(tx) : Promise.reject()).then(() => { b.textContent = L('Copied ✓', 'Đã copy ✓'); }).catch(() => prompt('Copy', tx)); return; } if (b.dataset.act === 'hideZero') S.hideZero = !S.hideZero; if (b.dataset.act === 'stAll') S.stAll = !S.stAll; rerender(); return; }
  const c = e.target.closest('[data-unchip]'); if (c) { const k = c.dataset.unchip; if (k === 'platform') S.platform = 'all'; else if (k === 'tt') S.incTT = false; else S.f[k].delete(c.dataset.v); rerender(); }
});
const openFilters = on => { document.body.classList.toggle('filters-open', on); $('#filterBtn').setAttribute('aria-expanded', on); };
$('#filterBtn').onclick = () => openFilters(!document.body.classList.contains('filters-open'));
$('#scrim').onclick = () => openFilters(false);
// tooltips
const tip = $('#tip');
function showTip(el, x, y) { tip.innerHTML = el.getAttribute('data-tip'); tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; let L = x + 14, T = y + 14; if (L + w > innerWidth - 8) L = x - w - 14; if (T + h > innerHeight - 8) T = y - h - 14; tip.style.left = Math.max(8, L) + 'px'; tip.style.top = Math.max(8, T) + 'px'; }
document.addEventListener('mousemove', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); else tip.hidden = true; });
document.addEventListener('touchstart', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) { const t0 = e.touches[0]; showTip(el, t0.clientX, t0.clientY); } else tip.hidden = true; }, { passive: true });
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
let rzT, lastW = innerWidth; addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { if (D && Math.abs(innerWidth - lastW) > 30) { lastW = innerWidth; rerender(); } }, 200); });
$('#themeBtn').onclick = () => { const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); const nx = cur === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = nx; store.set('lg-theme', nx, true); if (D) rerender(); };
document.addEventListener('click', e => { const b = e.target.closest('#slideNav [data-slide]'); if (!b) return; if (b.dataset.slide === 'x') { S.present = false; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); render(); } else { S.slide = (S.slide || 0) + +b.dataset.slide; applySlides(); scrollTo(0, 0); } });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && M) { e.preventDefault(); palette(); return; } if (S.present || !M || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || $('#palette')) return; const n = +e.key; if (n >= 1 && n <= 9) { const b = $$('#tabs button[data-tab]')[n - 1]; if (b) setTab(b.dataset.tab); } });
document.addEventListener('keydown', e => { if (!S.present || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); S.slide = (S.slide || 0) + 1; applySlides(); } else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); S.slide = (S.slide || 0) - 1; applySlides(); } else if (e.key === 'Escape') { S.present = false; render(); } });
$('#logoutBtn').onclick = () => { store.del('lg-dk'); location.hash = ''; location.reload(); };
const th0 = store.get('lg-theme'); if (th0) document.documentElement.dataset.theme = th0;

let LIVE = null;
const stamp = updated => { const u = new Date(updated || (D.meta.at * 1000) || Date.now()); $('#updated').textContent = 'Updated ' + u.toLocaleString('en-US', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short', timeZone: 'Asia/Ho_Chi_Minh' }) + ' GMT+7 · live'; };
function start(data, updated, raw) {
  D = data; D.wf = D.wf || {}; D.meta = D.meta || {}; build(); stamp(updated);
  $('#login').hidden = true; $('#app').hidden = false;
  LIVE = { raw, updated };
  const h = location.hash.slice(1); setTab(h === 'kpi' ? 'overview' : VIEWS[h] ? h : 'overview');
  { const lb = document.getElementById('langBtn'); if (lb) lb.addEventListener('click', () => setTimeout(rerender, 0)); }
}
// Live mode: the data file changes whenever the 15-minute API sync finds something new — poll it (no login, no cost) and redraw in place
async function livePoll() {
  if (!LIVE || !LIVE.raw || document.hidden) return;
  try {
    const f = await fetchFile(); if (!f.updated || f.updated === LIVE.updated) return;
    const data = await openWith(f, LIVE.raw), y = scrollY; D = data; D.wf = D.wf || {}; D.meta = D.meta || {}; build(); LIVE.updated = f.updated; stamp(f.updated); render(); scrollTo(0, y);
    const t = document.createElement('div'); t.className = 'live-toast'; t.textContent = 'New data loaded'; document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  } catch (e) {}
}
setInterval(livePoll, 120000); document.addEventListener('visibilitychange', () => { if (!document.hidden) livePoll(); });
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const btn = $('#loginBtn'); btn.disabled = true; btn.textContent = 'Decrypting…'; $('#loginErr').textContent = '';
  try { const { raw, data, updated } = await login($('#user').value, $('#pass').value); store.set('lg-dk', b64e(raw), $('#remember').checked); $('#pass').value = ''; start(data, updated, raw); }
  catch (x) { $('#loginErr').textContent = x.message === 'bad' ? 'Wrong username or password' : x.message; }
  btn.disabled = false; btn.textContent = 'Sign in';
});
(async () => {
  const k = store.get('lg-dk');
  if (k) { try { const f = await fetchFile(); start(await openWith(f, b64d(k)), f.updated, b64d(k)); return; } catch (e) { store.del('lg-dk'); } }
  $('#login').hidden = false; setTimeout(() => $('#user').focus(), 50);
})();
  // keep the tab bar inside the space between the logo and the right-hand buttons, whatever the zoom or language
  function fitTabs() { const nav = document.getElementById('tabs'), bar = document.querySelector('.topbar'), br0 = document.querySelector('.brand'), ac = document.querySelector('.top-actions'); if (!nav || !bar || !br0 || !ac) return;
    nav.classList.remove('compact', 'tight'); if (innerWidth <= 860) return;
    const r = bar.getBoundingClientRect(), side = Math.max(br0.getBoundingClientRect().right - r.left, r.right - ac.getBoundingClientRect().left) + 14, avail = r.width - 2 * side;
    if (nav.offsetWidth > avail) { nav.classList.add('compact'); if (nav.offsetWidth > avail) nav.classList.add('tight'); } }
  let fitRaf = 0; const fitSoon = () => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fitTabs); };
  addEventListener('resize', fitSoon); { const nav = document.getElementById('tabs'); if (nav) new MutationObserver(fitSoon).observe(nav, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] }); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSoon); fitSoon(); setTimeout(fitSoon, 600);
})();
