/* Saver — a simple, private budget and savings app.
   All data lives in this browser's localStorage. No accounts, no servers. */
(() => {
'use strict';

const DEFAULT_CATS = [['gas','Gas'],['groc','Groceries & snacks'],['eat','Eating out'],['coffee','Coffee & treats'],['shop','Shopping'],['fun','Fun & going out'],['care','Beauty & care'],['gift','Gifts'],['carcare','Car upkeep'],['other','Other']];
const WEIGHTS = {gas:15,groc:10,eat:18,coffee:5,shop:17,fun:11,care:8,gift:6,carcare:5,other:5};
const FREQ = {w:52/12, b:26/12, s:2, m:1};
const FREQ_NAME = {w:'every week', b:'every 2 weeks', s:'twice a month', m:'once a month'};
const KEY = 'saver-v1';

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dstr(new Date());
const curYM = () => today().slice(0, 7);
const pD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const shiftYM = (ym, k) => { const d = pD(ym + '-01'); d.setMonth(d.getMonth() + k); return dstr(d).slice(0, 7); };
const mName = (ym, short) => pD(ym + '-01').toLocaleDateString('en-CA', short ? {month:'short'} : {month:'long', year:'numeric'});
const daysIn = ym => { const d = pD(ym + '-01'); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
const f0 = new Intl.NumberFormat('en-CA', {style:'currency', currency:'CAD', currencyDisplay:'narrowSymbol', maximumFractionDigits:0});
const f2 = new Intl.NumberFormat('en-CA', {style:'currency', currency:'CAD', currencyDisplay:'narrowSymbol', minimumFractionDigits:2, maximumFractionDigits:2});
const $0 = n => f0.format(Math.round(n)), $2 = n => f2.format(n);
const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : 0; };
const uid = () => Math.random().toString(36).slice(2, 10);
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const round10 = n => Math.round(n / 10) * 10;

/* ---------- state ---------- */
let S = null;
try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && raw.settings) S = raw; } catch (e) {}
const cats = () => S.settings.cats;
const catName = id => (cats().find(c => c[0] === id) || DEFAULT_CATS.find(c => c[0] === id) || [0, 'Other'])[1];
const goal = id => S.settings.goals.find(g => g.id === id);
const monthlyPay = s => (s.pay.amt || 0) * (FREQ[s.pay.freq] || 1);

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Could not save on this phone. Is storage full?'); }
}

let view = 'today', hist = curYM();

/* ---------- maths ---------- */
function stats(ym) {
  const s = S.settings, tx = S.months[ym] || [];
  const exp = tx.filter(t => t.t === 'exp'), by = {};
  exp.forEach(t => by[t.cat] = (by[t.cat] || 0) + t.amt);
  const spent = sum(exp, t => t.amt);
  const extra = sum(tx.filter(t => t.t === 'inc'), t => t.amt);
  const saved = sum(tx.filter(t => t.t === 'save'), t => t.amt);
  const bills = sum(s.bills, b => b.amt);
  const income = monthlyPay(s) + extra;
  const flex = income - bills - s.saveTarget;
  return {tx, by, spent, extra, saved, bills, income, flex, left: flex - spent};
}
function noSpend(ym) {
  const days = new Set((S.months[ym] || []).filter(t => t.t === 'exp').map(t => t.date));
  const startDay = S.settings.created && S.settings.created.slice(0, 7) === ym ? +S.settings.created.slice(8) : 1;
  const last = ym === curYM() ? new Date().getDate() : daysIn(ym);
  let n = 0; for (let d = startDay; d <= last; d++) if (!days.has(ym + '-' + pad(d))) n++;
  return n;
}
function avgSaved() {
  const m = [1, 2, 3].map(k => stats(shiftYM(curYM(), -k)).saved).filter(x => x > 0);
  return m.length ? sum(m, x => x) / m.length : stats(curYM()).saved;
}
function streak() {
  const all = new Set(Object.values(S.months).flat().map(t => t.date));
  const d = new Date(); if (!all.has(dstr(d))) d.setDate(d.getDate() - 1);
  let n = 0; while (all.has(dstr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function favourites() {
  const since = dstr(new Date(Date.now() - 60 * 864e5)), m = {};
  Object.values(S.months).flat().filter(t => t.t === 'exp' && t.date >= since).forEach(t => {
    const k = t.cat + '|' + t.amt + '|' + (t.note || '');
    (m[k] = m[k] || {cat: t.cat, amt: t.amt, note: t.note || '', n: 0, last: ''}).n++;
    if (t.date > m[k].last) m[k].last = t.date;
  });
  return Object.values(m).filter(x => x.n >= 2).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)).slice(0, 4);
}

/* ---------- render ---------- */
function render() {
  if (!S) return;
  const s = S.settings;
  $('#hello').textContent = s.name ? 'Hi ' + s.name : 'Hi there';
  $('#sub').textContent = mName(curYM()) + ' · day ' + new Date().getDate() + ' of ' + daysIn(curYM());
  $$('section[id^=v-]').forEach(x => x.hidden = x.id !== 'v-' + view);
  $$('nav.tabs a').forEach(a => a.getAttribute('href') === '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const hasTx = Object.values(S.months).some(a => a.length);
  const bkOld = !s.lastBackup || Date.now() - s.lastBackup > 30 * 864e5;
  const oldEnough = Date.now() - new Date(s.created + 'T12:00').getTime() > 14 * 864e5;
  $('#bkBanner').hidden = !(hasTx && bkOld && oldEnough && !(s.bkSnooze > Date.now()));
  ({today: rToday, goals: rGoals, history: rHistory, plan: rPlan})[view]();
}

function rToday() {
  const s = S.settings, ym = curYM(), st = stats(ym), dl = daysIn(ym) - new Date().getDate() + 1;
  const el = $('#left'); el.textContent = $0(Math.abs(st.left)); el.classList.toggle('neg', st.left < 0);
  $('#leftLbl').textContent = st.left < 0 ? 'Over your spending plan by' : 'Left to spend this month';
  $('#perDay').innerHTML = st.left > 0
    ? `About <b>${esc($0(st.left / dl))} a day</b> for the next ${dl} day${dl > 1 ? 's' : ''}`
    : 'Try a few no-spend days to get back on track';
  const free = Math.max(st.left, 0), sp = Math.min(st.spent, Math.max(st.flex, 0)), over = Math.max(st.spent - Math.max(st.flex, 0), 0);
  const parts = [['Bills', st.bills, 'var(--mut)'], ['Savings', s.saveTarget, 'var(--good)'], ['Spent', sp, 'var(--ink)'], ['Over plan', over, 'var(--acc)'], ['Still free', free, 'var(--soft)']];
  const tot = Math.max(1, sum(parts, p => p[1]));
  $('#flow').innerHTML = parts.filter(p => p[1] > 0).map(p => `<i style="width:${p[1] / tot * 100}%;background:${p[2]}"></i>`).join('');
  $('#leg').innerHTML = parts.filter(p => p[0] !== 'Over plan' || p[1] > 0).map(p => `<span style="--c:${p[2]}">${esc(p[0])}<b class="num">${esc($0(p[1]))}</b></span>`).join('');
  const pct = s.saveTarget ? Math.min(Math.max(st.saved, 0) / s.saveTarget, 1) : 0;
  $('#savTxt').textContent = $0(st.saved) + ' of ' + $0(s.saveTarget);
  $('#savBar').style.width = pct * 100 + '%';
  $('#savNote').textContent = !s.saveTarget ? 'Set a monthly savings amount in Plan.'
    : st.saved >= s.saveTarget ? 'Monthly goal hit! Anything extra is a bonus.'
    : $0(s.saveTarget - st.saved) + ' to go. Tap “+ Saved” when you move money to savings.';
  const fav = favourites();
  $('#againWrap').hidden = !fav.length;
  $('#again').innerHTML = fav.map((f, i) => `<button data-again="${i}">${esc(f.note || catName(f.cat))} <b>${esc($2(f.amt))}</b></button>`).join('');
  const rows = cats().map(([id, n]) => ({id, n, sp: st.by[id] || 0, b: s.budgets[id] || 0}))
    .concat(Object.keys(st.by).filter(id => !cats().some(c => c[0] === id)).map(id => ({id, n: catName(id), sp: st.by[id], b: 0})))
    .filter(c => c.sp || c.b).sort((a, b) => b.sp - a.sp || b.b - a.b);
  const mx = Math.max(1, ...rows.map(c => c.sp));
  $('#cats').innerHTML = rows.map(c => `<div class="cat${c.b && c.sp > c.b ? ' over' : ''}"><span>${esc(c.n)}</span><div class="bar"><i style="width:${Math.min(c.sp / (c.b || mx), 1) * 100}%"></i></div><span class="amt num">${esc($0(c.sp))} / ${esc($0(c.b))}</span></div>`).join('')
    || '<p class="mut">Nothing yet. Tap the red + when you buy something.</p>';
  $('#ins').innerHTML = insights(st).map(t => `<li>${t}</li>`).join('');
  $('#badges').innerHTML = badges(st).map(([on, t]) => `<span class="badge${on ? ' on' : ''}">${on ? '✓ ' : ''}${esc(t)}</span>`).join('');
}

function insights(st) {
  const s = S.settings, out = [], ym = curYM(), dn = new Date().getDate();
  const top = Object.entries(st.by).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 20) out.push(`<b>${esc(catName(top[0]))}</b> is your biggest spend this month (${esc($0(top[1]))}). Spending a quarter less on it would add about <b>${esc($0(top[1] * .25 * 12))} a year</b> to your savings.`);
  const prev = S.months[shiftYM(ym, -1)];
  if (prev && prev.some(t => t.t === 'exp')) {
    const p = sum(prev.filter(t => t.t === 'exp' && +t.date.slice(8) <= dn), t => t.amt), d = st.spent - p;
    out.push(d <= 0 ? `You've spent <b>${esc($0(-d))} less</b> than at this point last month. Nice!` : `You've spent <b>${esc($0(d))} more</b> than at this point last month.`);
  }
  const over = cats().filter(([id]) => s.budgets[id] && (st.by[id] || 0) > s.budgets[id]);
  if (over.length) out.push('Over budget: ' + over.map(([id, n]) => `<b>${esc(n)}</b> by ${esc($0(st.by[id] - s.budgets[id]))}`).join(', ') + '.');
  { const ns = noSpend(ym); if (ns > 0) out.push(`<b>${ns} no-spend day${ns === 1 ? '' : 's'}</b> so far this month. Each one is money that stays yours.`); }
  const g = s.goals.find(g => g.saved < g.target), pace = avgSaved();
  if (g && pace > 0) { const m = Math.ceil((g.target - g.saved) / pace); out.push(`At your pace (${esc($0(pace))} a month), <b>${esc(g.name)}</b> will be done around <b>${esc(mName(shiftYM(ym, m)))}</b>.`); }
  const inc = monthlyPay(s);
  if (inc && s.saveTarget / inc < .25) out.push(`You're saving ${Math.round(s.saveTarget / inc * 100)}% of your pay. With no rent, you could try ${esc($0(round10(inc * .3)))} a month (30%) and see if you even notice.`);
  const yr = s.saveTarget * 12;
  if (yr > 0) out.push(`If you keep this up, that's <b>${esc($0(yr))} saved in a year</b> and ${esc($0(yr * 3))} in three.`);
  return out.length ? out : ['Log a few purchases and this fills up with tips about your own spending.'];
}

function badges(st) {
  const s = S.settings, tot = sum(s.goals, g => g.saved);
  const lmYM = shiftYM(curYM(), -1), lm = stats(lmYM), hadLm = (S.months[lmYM] || []).length > 0;
  return [[tot > 0, 'First save'], [tot >= 500, '$500 saved'], [tot >= 1000, '$1,000 saved'], [tot >= 2500, '$2,500 saved'], [tot >= 5000, '$5,000 saved'], [tot >= 10000, '$10,000 saved'],
    [s.saveTarget > 0 && st.saved >= s.saveTarget, 'Hit this month’s goal'], [hadLm && lm.left >= 0, 'On plan last month'],
    [noSpend(curYM()) >= 5, '5 no-spend days'], [streak() >= 7, '7-day streak'], [s.goals.some(g => g.saved >= g.target), 'Finished a goal']];
}

function rGoals() {
  const gs = S.settings.goals;
  $('#goals').innerHTML = gs.length ? gs.map(g => {
    const p = g.target ? Math.min(g.saved / g.target, 1) : 0; let per = '';
    if (g.date && g.saved < g.target) {
      const gd = pD(g.date + '-01'), now = new Date();
      const ms = Math.max(1, (gd.getFullYear() - now.getFullYear()) * 12 + gd.getMonth() - now.getMonth());
      per = `Save <b>${esc($0((g.target - g.saved) / ms))} a month</b> to get there by ${esc(mName(g.date))}.`;
    }
    return `<div class="goal"><div class="row"><h3 class="sp">${esc(g.name)}</h3><span class="mut small">${Math.round(p * 100)}%</span></div>
      <div class="gbar"><i style="width:${p * 100}%"></i></div>
      <div class="row"><span class="big2 num">${esc($0(g.saved))}</span><span class="mut">of ${esc($0(g.target))}</span></div>
      ${per ? `<p class="small" style="margin-top:6px">${per}</p>` : ''}
      ${g.saved >= g.target ? '<p class="small" style="margin-top:6px;color:var(--good)"><b>You did it! Time to pick the next one.</b></p>' : ''}
      <div class="row" style="margin-top:10px"><button class="btn good" data-gadd="${esc(g.id)}">+ Add money</button><button class="btn ghost" data-gtake="${esc(g.id)}">Take out</button><span class="sp"></span><button class="btn ghost" data-gedit="${esc(g.id)}">Edit</button></div></div>`;
  }).join('') : '<p class="mut">No goals yet. Add your first one below.</p>';
}

function rHistory() {
  const cur = curYM(), yms = [5, 4, 3, 2, 1, 0].map(k => shiftYM(cur, -k)), data = yms.map(stats);
  const mx = Math.max(1, ...data.map(d => Math.max(d.spent, d.saved)));
  $('#trend').innerHTML = yms.map((y, i) => `<button class="col${y === hist ? ' cur' : ''}" data-hist="${y}" style="padding:0;min-height:0;font-weight:inherit" aria-label="${esc(mName(y))}: saved ${esc($0(data[i].saved))}, spent ${esc($0(data[i].spent))}"><div class="bars"><i class="s" style="height:${Math.max(data[i].saved, 0) / mx * 100}%"></i><i style="height:${data[i].spent / mx * 100}%"></i></div><span>${esc(mName(y, 1))}</span></button>`).join('');
  $('#mName').textContent = mName(hist);
  $('#nextM').disabled = hist >= cur;
  const st = stats(hist), rate = st.income ? Math.round(st.saved / st.income * 100) : 0;
  $('#sum3').innerHTML = `<div>Spent<b class="num">${esc($0(st.spent))}</b></div><div>Saved<b class="num" style="color:var(--good)">${esc($0(st.saved))}</b></div><div>Saved of pay<b class="num">${rate}%</b></div>`;
  const days = {};
  [...st.tx].sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0)).forEach(t => (days[t.date] = days[t.date] || []).push(t));
  $('#txs').innerHTML = Object.entries(days).map(([d, ts]) => `<div class="day"><h3>${esc(pD(d).toLocaleDateString('en-CA', {weekday:'short', month:'short', day:'numeric'}))}</h3>${ts.map(t => {
    const g = t.goal && goal(t.goal);
    const lbl = t.t === 'exp' ? catName(t.cat) : t.t === 'save' ? (t.amt < 0 ? 'Took out of ' : 'Saved → ') + (g ? g.name : 'savings') : 'Extra money';
    const sign = t.t === 'exp' || t.amt < 0 ? '−' : '+';
    return `<button class="tx" data-edit="${esc(t.id)}" data-ym="${esc(hist)}"><div><div>${esc(lbl)}</div>${t.note ? `<div class="n">${esc(t.note)}</div>` : ''}</div><span class="a num${t.t !== 'exp' && t.amt > 0 ? ' s' : ''}">${sign}${esc($2(Math.abs(t.amt)))}</span></button>`;
  }).join('')}</div>`).join('') || '<p class="mut" style="margin-top:14px">Nothing logged this month.</p>';
}

function rPlan() {
  const s = S.settings, inPlan = el => el && el.closest && el.closest('#v-plan');
  const fa = document.activeElement;
  if (!inPlan(fa) || !fa.matches('#pName,#pPay,#pFreq,#pSave')) {
    $('#pName').value = s.name; $('#pPay').value = s.pay.amt || ''; $('#pFreq').value = s.pay.freq; $('#pSave').value = s.saveTarget || '';
  }
  const inc = monthlyPay(s);
  $('#pPct').innerHTML = inc ? `That's about <b>${esc($0(inc))} a month</b> of pay. Saving ${esc($0(s.saveTarget))} is <b>${Math.round(s.saveTarget / inc * 100)}%</b> of it, or <b>${esc($0(s.saveTarget * 12))} a year</b>.` : '';
  if (!$('#bills').contains(fa)) $('#bills').innerHTML = s.bills.map(b => `<div class="bill"><input data-bn="${esc(b.id)}" value="${esc(b.name)}" aria-label="Bill name" maxlength="40"><input data-ba="${esc(b.id)}" value="${b.amt || ''}" inputmode="decimal" aria-label="Amount per month" placeholder="$/mo"><button class="btn ghost del" data-bdel="${esc(b.id)}" aria-label="Remove ${esc(b.name)}">✕</button></div>`).join('') || '<p class="small mut" style="margin-top:8px">No bills yet.</p>';
  if (!$('#buds').contains(fa)) $('#buds').innerHTML = cats().map(([id, n]) => `<div class="catrow"><input data-cn="${esc(id)}" value="${esc(n)}" aria-label="Category name" maxlength="30"><input data-bud="${esc(id)}" value="${s.budgets[id] || ''}" inputmode="decimal" placeholder="$0" aria-label="Budget for ${esc(n)}"><button class="btn ghost del" data-cdel="${esc(id)}" aria-label="Remove ${esc(n)}">✕</button></div>`).join('');
  const st = stats(curYM()), al = sum(cats(), ([id]) => s.budgets[id] || 0), diff = st.flex - al, a = $('#alloc');
  a.classList.toggle('bad', diff < -1 || st.flex < 0);
  a.innerHTML = st.flex < 0 ? `Bills plus savings are ${esc($0(-st.flex))} more than your pay. Lower the savings amount or a bill.`
    : `After bills and savings you have <b>${esc($0(st.flex))}</b> a month to spend. ` + (Math.abs(diff) < 1 ? 'Every dollar has a job.' : diff > 0 ? `${esc($0(diff))} isn't in a category yet.` : `Your budgets add up to ${esc($0(-diff))} more than that.`);
  $('#bkWhen').textContent = s.lastBackup ? 'Last backup: ' + new Date(s.lastBackup).toLocaleDateString('en-CA', {month:'long', day:'numeric', year:'numeric'}) : 'No backup yet.';
}

/* ---------- add / edit sheet ---------- */
let mode = 'exp', pickCat = 'eat', pickGoal = '', editing = null;
function openSheet(m, opts = {}) {
  editing = opts.edit || null;
  mode = editing ? (editing.t.t === 'save' && editing.t.amt < 0 ? 'take' : editing.t.t) : m;
  if (editing) { pickCat = editing.t.cat || pickCat; pickGoal = editing.t.goal || pickGoal; }
  else if (opts.goal) pickGoal = opts.goal;
  if (!goal(pickGoal)) pickGoal = (S.settings.goals[0] || {}).id || '';
  if (!cats().some(c => c[0] === pickCat)) pickCat = (cats()[0] || ['other'])[0];
  drawSheet();
  if (editing) { $('#amt').value = Math.abs(editing.t.amt); $('#note').value = editing.t.note || ''; $('#dt').value = editing.t.date; }
  $('#ov').hidden = false;
  if (!editing) setTimeout(() => $('#amt').focus(), 60);
}
function drawSheet() {
  const gs = S.settings.goals, title = {exp:'I spent', save:'I saved', inc:'Extra money in', take:'Take money out'}[mode];
  const showSeg = !editing && mode !== 'take';
  $('#sheet').innerHTML = `<div class="row"><h2 id="shTitle" class="sp">${editing ? 'Change entry' : title}</h2><button class="btn ghost" data-act="close" aria-label="Close">✕</button></div>
  ${showSeg ? `<div class="seg" style="margin-top:12px">${[['exp','Spent'],['save','Saved'],['inc','Extra money']].map(([k, l]) => `<button type="button" data-mode="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>` : ''}
  <form id="addForm"><input id="amt" class="amtIn num" inputmode="decimal" placeholder="$0" aria-label="Amount" autocomplete="off">
  ${mode === 'exp' ? `<p class="small mut">On what?</p><div class="chips">${cats().map(([id, n]) => `<button type="button" data-cat="${esc(id)}" aria-pressed="${id === pickCat}">${esc(n)}</button>`).join('')}</div>` : ''}
  ${mode === 'save' || mode === 'take' ? (gs.length ? `<p class="small mut">${mode === 'take' ? 'From which goal?' : 'Towards which goal?'}</p><div class="chips">${gs.map(g => `<button type="button" data-goal="${esc(g.id)}" aria-pressed="${g.id === pickGoal}">${esc(g.name)}</button>`).join('')}</div>` : '<p class="small mut">Tip: add a goal in Goals to see it grow.</p>') : ''}
  ${mode === 'take' ? '<p class="small" style="margin-bottom:8px">No guilt. That\'s what savings are for. This lowers the goal and this month\'s saved total.</p>' : ''}
  <div class="form2" style="margin-top:4px"><label class="f">Note (optional)<input id="note" maxlength="80" placeholder="${mode === 'exp' ? 'Sushi with friends' : mode === 'inc' ? 'Birthday money' : ''}"></label><label class="f">Date<input id="dt" type="date" value="${today()}" max="${today()}"></label></div>
  <button class="btn ${mode === 'exp' || mode === 'take' ? 'acc' : 'good'} big" style="margin-top:16px">${editing ? 'Save changes' : 'Save'}</button>
  ${editing ? '<button type="button" class="btn ghost big" data-act="delTx" style="margin-top:10px;color:var(--acc)">Delete</button>' : ''}</form>`;
}
function closeSheet() { $('#ov').hidden = true; editing = null; }

function applyTx(t, ym, dir) {
  const a = (S.months[ym] = S.months[ym] || []);
  if (dir > 0) a.push(t); else { const i = a.findIndex(x => x.id === t.id); if (i >= 0) a.splice(i, 1); }
  if (t.t === 'save' && t.goal) { const g = goal(t.goal); if (g) g.saved = Math.round((g.saved + dir * t.amt) * 100) / 100; }
  if (dir < 0 && !a.length) delete S.months[ym];
}
function submitTx() {
  const amt = num($('#amt').value); if (!amt) { $('#amt').focus(); return; }
  const date = $('#dt').value || today();
  const t = {id: editing ? editing.t.id : uid(), t: mode === 'take' ? 'save' : mode, amt: mode === 'take' ? -amt : amt, note: $('#note').value.trim().slice(0, 80), date, at: editing ? editing.t.at : Date.now()};
  if (mode === 'exp') t.cat = pickCat;
  if ((mode === 'save' || mode === 'take') && pickGoal) t.goal = pickGoal;
  const before = stats(curYM()).saved, gBefore = t.goal && goal(t.goal) ? goal(t.goal).saved : 0;
  if (editing) applyTx(editing.t, editing.ym, -1);
  applyTx(t, date.slice(0, 7), 1);
  save(); closeSheet(); render();
  if (editing) { toast('Changed.'); return; }
  const g = t.goal && goal(t.goal), target = S.settings.saveTarget;
  if (mode === 'save' && g && gBefore < g.target && g.saved >= g.target) { celebrate(); toast(`${g.name} is done!`); return; }
  if (mode === 'save' && target && before < target && stats(curYM()).saved >= target) { celebrate(); toast('You hit this month’s savings goal!'); return; }
  toast(mode === 'exp' ? `${$2(amt)} on ${catName(t.cat)}` : mode === 'save' ? `${$2(amt)} saved. Nice!` : mode === 'take' ? `${$2(amt)} taken out` : `${$2(amt)} added`, () => { applyTx(t, date.slice(0, 7), -1); save(); render(); });
}
function quickAgain(f) {
  const t = {id: uid(), t: 'exp', amt: f.amt, cat: f.cat, note: f.note, date: today(), at: Date.now()};
  applyTx(t, curYM(), 1); save(); render();
  toast(`${$2(f.amt)} on ${f.note || catName(f.cat)}`, () => { applyTx(t, curYM(), -1); save(); render(); });
}

/* ---------- goal editor ---------- */
function editGoal(id) {
  const g = goal(id); if (!g) return;
  $('#sheet').innerHTML = `<div class="row"><h2 id="shTitle" class="sp">Edit goal</h2><button class="btn ghost" data-act="close" aria-label="Close">✕</button></div>
  <form id="goalEdit" class="form2" style="grid-template-columns:minmax(0,1fr)" data-id="${esc(g.id)}">
  <label class="f">Name<input id="geName" value="${esc(g.name)}" maxlength="40" required></label>
  <label class="f">Target<input id="geTarget" inputmode="decimal" value="${g.target}"></label>
  <label class="f">Saved so far<input id="geSaved" inputmode="decimal" value="${g.saved}"></label>
  <label class="f">By when? (optional)<input id="geDate" type="month" value="${esc(g.date || '')}"></label>
  <button class="btn big">Save</button><button type="button" class="btn ghost big" data-act="delGoal" style="color:var(--acc)">Delete goal</button></form>`;
  $('#ov').hidden = false;
}

/* ---------- toast & confetti ---------- */
let tTimer, undoFn;
function toast(msg, undo) {
  $('#toastTxt').textContent = msg; undoFn = undo; $('#undoBtn').hidden = !undo; $('#toast').hidden = false;
  clearTimeout(tTimer); tTimer = setTimeout(() => $('#toast').hidden = true, 5000);
}
function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#fx'), x = c.getContext('2d'), dpr = devicePixelRatio || 1;
  c.hidden = false; c.width = innerWidth * dpr; c.height = innerHeight * dpr; x.scale(dpr, dpr);
  const cols = ['#c8371e', '#1e6a3a', '#f2b632', '#2f6fd6', '#121110'];
  const ps = Array.from({length: 140}, () => ({x: innerWidth / 2, y: innerHeight * .45, vx: (Math.random() - .5) * 14, vy: -Math.random() * 14 - 4, r: Math.random() * 6 + 4, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6}));
  const t0 = performance.now();
  (function fr(t) {
    x.clearRect(0, 0, innerWidth, innerHeight);
    ps.forEach(p => { p.vy += .35; p.x += p.vx; p.y += p.vy; p.a += .2; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore(); });
    if (t - t0 < 2200) requestAnimationFrame(fr); else { c.hidden = true; }
  })(t0);
}

/* ---------- backup ---------- */
async function backup() {
  const json = JSON.stringify(S), name = 'saver-backup-' + today() + '.json';
  const file = new File([json], name, {type: 'application/json'});
  const done = () => { S.settings.lastBackup = Date.now(); save(); render(); toast('Backup saved.'); };
  try {
    if (navigator.canShare && navigator.canShare({files: [file]}) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      await navigator.share({files: [file], title: 'Saver backup'}); done(); return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); done();
}
function restoreFrom(text) {
  try {
    const r = JSON.parse(text);
    if (!r || !r.settings || !Array.isArray(r.settings.goals) || !r.settings.pay) throw 0;
    S = migrate(r); save(); render(); toast('Backup restored.');
  } catch (e) { toast('That file isn’t a Saver backup.'); }
}

/* ---------- setup wizard ---------- */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let W = null, step = 0;
const STEPS = ['hello', 'pay', 'car', 'bills', 'save', 'goal', 'done'];

function startSetup() {
  W = {name: '', payAmt: '', freq: 'b', ins: '', carPay: '', bills: [{name: 'Phone', amt: ''}, {name: 'Subscriptions (Netflix, Spotify…)', amt: ''}], save: '', savePct: 30, goalName: 'Emergency fund', goalAmt: ''};
  step = (isIOS && !standalone) ? -1 : 0;
  drawStep();
}
function wizPay() { return num(W.payAmt) * FREQ[W.freq]; }
function wizBills() { return num(W.ins) + num(W.carPay) + sum(W.bills, b => num(b.amt)); }
function drawStep() {
  const F = $('#full'); F.hidden = false; F.scrollTop = 0;
  const bar = step >= 0 ? `<div class="steps">${STEPS.map((_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>` : '';
  const back = step > 0 ? '<button type="button" class="btn ghost big" data-act="wback">Back</button>' : '';
  const shareIcon = '<svg class="shareic" width="20" height="22" viewBox="0 0 20 22" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 14V2M5 6l5-5 5 5M4 9H2v12h16V9h-2"/></svg>';
  let h = '';
  const k = step < 0 ? 'install' : STEPS[step];
  if (k === 'install') h = `<h1>First, put Saver on your home screen</h1><p class="lead">So it opens like a normal app and keeps your info safe.</p>
    <ol class="howto"><li>Tap the Share button ${shareIcon} at the bottom of Safari</li><li>Scroll down and tap <b>Add to Home Screen</b></li><li>Tap <b>Add</b>, then open <b>Saver</b> from your home screen</li></ol>
    <div class="foot"><p class="small mut">Set it up from the home screen icon, not here in Safari. iPhone keeps the two separate.</p><button class="btn ghost big" data-act="wnext">Skip, set up here anyway</button></div>`;
  else if (k === 'hello') h = `<h1>Let's set up your savings app</h1><p class="lead">A few quick questions, about 2 minutes. Rough numbers are totally fine and you can change anything later.</p>
    <label class="f">What's your first name?<input id="wName" value="${esc(W.name)}" maxlength="30" autocomplete="given-name" placeholder="Your name"></label>
    <div class="foot"><button class="btn acc big" data-act="wnext">Let's go</button><p class="small mut" style="text-align:center">Private: everything stays on this phone.</p></div>`;
  else if (k === 'pay') h = `<h1>How much do you get paid?</h1><p class="lead">What lands in your bank account each payday, after tax.</p>
    <label class="f">Each paycheque<input id="wPay" inputmode="decimal" value="${esc(W.payAmt)}" placeholder="$1,100" class="num" style="font-size:24px;font-weight:800"></label>
    <p class="small mut" style="margin-top:16px">I get paid…</p><div class="chips">${Object.entries(FREQ_NAME).map(([f, n]) => `<button type="button" data-wfreq="${f}" aria-pressed="${f === W.freq}">${n[0].toUpperCase() + n.slice(1)}</button>`).join('')}</div>
    <p id="wPayNote" class="small"></p>
    <div class="foot"><button class="btn acc big" data-act="wnext">Next</button>${back}</div>`;
  else if (k === 'car') h = `<h1>Your car</h1><p class="lead">Monthly amounts. Leave blank if you don't pay it.</p>
    <div class="form2" style="grid-template-columns:minmax(0,1fr)"><label class="f">Car insurance per month<input id="wIns" inputmode="decimal" value="${esc(W.ins)}" placeholder="$200"></label>
    <label class="f">Car payment or lease per month<input id="wCar" inputmode="decimal" value="${esc(W.carPay)}" placeholder="$0"></label></div>
    <p class="small mut" style="margin-top:14px">Gas and repairs come later as spending.</p>
    <div class="foot"><button class="btn acc big" data-act="wnext">Next</button>${back}</div>`;
  else if (k === 'bills') h = `<h1>Other monthly bills</h1><p class="lead">Anything that comes out every month. Change the names or add your own.</p>
    <div id="wBills">${W.bills.map((b, i) => `<div class="bill"><input data-wbn="${i}" value="${esc(b.name)}" aria-label="Bill name" maxlength="40"><input data-wba="${i}" inputmode="decimal" value="${esc(b.amt)}" placeholder="$/mo" aria-label="Amount"><button type="button" class="btn ghost del" data-wbdel="${i}" aria-label="Remove">✕</button></div>`).join('')}</div>
    <button type="button" class="btn ghost" data-act="wbadd" style="margin-top:10px">+ Add another</button>
    <div class="foot"><button class="btn acc big" data-act="wnext">Next</button>${back}</div>`;
  else if (k === 'save') {
    const pay = wizPay(), opts = [20, 30, 40, 50];
    if (!W.save) W.save = String(round10(pay * W.savePct / 100));
    h = `<h1>How much do you want to save each month?</h1><p class="lead">You make about <b>${esc($0(pay))}</b> a month and your bills are <b>${esc($0(wizBills()))}</b>. Living at home is a great time to save big.</p>
    <div class="chips">${opts.map(p => `<button type="button" data-wpct="${p}" aria-pressed="${p === W.savePct}">${p}% · ${esc($0(round10(pay * p / 100)))}</button>`).join('')}</div>
    <label class="f" style="margin-top:6px">Or type your own<input id="wSave" inputmode="decimal" value="${esc(W.save)}" class="num" style="font-size:24px;font-weight:800"></label>
    <p id="wSaveNote" class="small" style="margin-top:12px"></p>
    <div class="foot"><button class="btn acc big" data-act="wnext">Next</button>${back}</div>`;
  } else if (k === 'goal') h = `<h1>What are you saving for first?</h1><p class="lead">Pick one to start. You can add more later.</p>
    <div class="chips">${['Emergency fund', 'Trip', 'New car', 'Moving out', 'Something big'].map(n => `<button type="button" data-wgoal="${esc(n)}" aria-pressed="${n === W.goalName}">${esc(n)}</button>`).join('')}</div>
    <div class="form2" style="grid-template-columns:minmax(0,1fr)"><label class="f">Goal name<input id="wGoal" value="${esc(W.goalName)}" maxlength="40"></label>
    <label class="f">How much do you need?<input id="wGoalAmt" inputmode="decimal" value="${esc(W.goalAmt)}" placeholder="$3,000"></label></div>
    <p class="small mut" style="margin-top:12px">We'll also add a small Car fund for repairs, so they never catch you off guard.</p>
    <div class="foot"><button class="btn acc big" data-act="wnext">Next</button>${back}</div>`;
  else if (k === 'done') {
    const pay = wizPay(), sv = num(W.save), flex = pay - wizBills() - sv, dl = 30;
    h = `<h1>You're all set${W.name ? ', ' + esc(W.name) : ''}!</h1><p class="lead">Here's your plan:</p>
    <div class="bigsum"><div>You'll save<b style="color:var(--good)">${esc($0(sv))} a month</b>That's ${esc($0(sv * 12))} in a year.</div>
    <div>Spending money<b>${esc($0(Math.max(flex, 0)))} a month</b>About ${esc($0(Math.max(flex, 0) / dl))} a day for food, fun, gas and shopping.</div></div>
    ${flex < 0 ? '<p class="small" style="color:var(--acc);margin-top:12px">Your bills and savings add up to more than your pay. Go back and lower the savings amount a bit.</p>' : ''}
    <p style="margin-top:18px"><b>The only habit:</b> every time you pay for something, tap the red <b>+</b>. That's it.</p>
    <div class="foot"><button class="btn acc big" data-act="wfinish">Start saving</button>${back}</div>`;
  }
  F.innerHTML = `<div class="wrap">${bar}${h}</div>`;
  wizNotes();
  const first = F.querySelector('input'); if (first && step > 0) setTimeout(() => first.focus(), 80);
}
function wizRead() {
  const v = id => { const e = document.getElementById(id); return e ? e.value : null; };
  if (v('wName') !== null) W.name = v('wName').trim();
  if (v('wPay') !== null) W.payAmt = v('wPay');
  if (v('wIns') !== null) W.ins = v('wIns');
  if (v('wCar') !== null) W.carPay = v('wCar');
  if (v('wSave') !== null) W.save = v('wSave');
  if (v('wGoal') !== null) W.goalName = v('wGoal');
  if (v('wGoalAmt') !== null) W.goalAmt = v('wGoalAmt');
  $$('[data-wbn]').forEach(e => W.bills[+e.dataset.wbn].name = e.value);
  $$('[data-wba]').forEach(e => W.bills[+e.dataset.wba].amt = e.value);
}
function wizNotes() {
  const pn = $('#wPayNote'); if (pn) { const p = num($('#wPay').value) * FREQ[W.freq]; pn.innerHTML = p ? `That's about <b>${esc($0(p))} a month</b>.` : ''; }
  const sn = $('#wSaveNote'); if (sn) { const s = num($('#wSave').value); sn.innerHTML = s ? `<b>${esc($0(s * 12))}</b> saved in a year. <b>${esc($0(s * 36))}</b> in three.` : ''; }
}
function wizNext() {
  wizRead();
  if (STEPS[step] === 'pay' && !num(W.payAmt)) { $('#wPay').focus(); $('#wPayNote').innerHTML = '<span style="color:var(--acc)">Add your paycheque amount to continue.</span>'; return; }
  if (STEPS[step] === 'pay') W.save = '';
  step++; drawStep();
}
function wizFinish() {
  wizRead();
  const bills = [['Car insurance', W.ins], ['Car payment', W.carPay], ...W.bills.map(b => [b.name.replace(/\s*\(.*\)$/, '') || 'Bill', b.amt])]
    .filter(b => num(b[1])).map(([name, amt]) => ({id: uid(), name: name.slice(0, 40), amt: num(amt)}));
  const goals = [];
  if (W.goalName.trim()) goals.push({id: uid(), name: W.goalName.trim().slice(0, 40), target: num(W.goalAmt) || 3000, saved: 0, date: ''});
  goals.push({id: uid(), name: 'Car fund', target: 1000, saved: 0, date: ''});
  S = {v: 1, settings: {name: W.name.slice(0, 30), pay: {amt: num(W.payAmt), freq: W.freq}, saveTarget: num(W.save), bills, cats: DEFAULT_CATS.map(c => [...c]), budgets: {}, goals, created: today(), lastBackup: 0, seenRecap: curYM()}, months: {}};
  autoSplit(); save();
  $('#full').hidden = true; $('#full').innerHTML = ''; W = null;
  location.hash = '#today'; route(); celebrate();
  setTimeout(() => toast('Tap the red + whenever you buy something.'), 400);
}
function autoSplit() {
  const s = S.settings, f = Math.max(0, stats(curYM()).flex);
  const tw = sum(cats(), ([id]) => WEIGHTS[id] || 6);
  cats().forEach(([id]) => s.budgets[id] = Math.floor(f * (WEIGHTS[id] || 6) / tw / 5) * 5);
}

/* ---------- monthly recap ---------- */
function maybeRecap() {
  const s = S.settings, lm = shiftYM(curYM(), -1);
  if (s.seenRecap === curYM() || !(S.months[lm] || []).length) { if (s.seenRecap !== curYM()) { s.seenRecap = curYM(); save(); } return; }
  const st = stats(lm), top = Object.entries(st.by).sort((a, b) => b[1] - a[1])[0], rate = st.income ? Math.round(st.saved / st.income * 100) : 0;
  const good = st.saved >= s.saveTarget && s.saveTarget > 0;
  $('#sheet').innerHTML = `<h2 id="shTitle">Your ${esc(mName(lm, 1).replace('.', ''))} recap</h2>
  <div class="bigsum" style="margin-top:14px;background:var(--soft)">
  <div>You saved<b style="color:var(--good)">${esc($0(st.saved))}</b>${rate}% of what you earned${good ? ', and you hit your goal!' : '.'}</div>
  <div>You spent<b>${esc($0(st.spent))}</b>${st.left >= 0 ? `That's ${esc($0(st.left))} under your plan.` : `That's ${esc($0(-st.left))} over your plan.`}</div>
  ${top ? `<div>Biggest category<b>${esc(catName(top[0]))}</b>${esc($0(top[1]))}</div>` : ''}</div>
  <p style="margin-top:14px">${good ? 'Amazing month. Keep it rolling!' : 'New month, fresh start. You\'ve got this.'}</p>
  <button class="btn acc big" data-act="close" style="margin-top:16px">Start ${esc(mName(curYM(), 1).replace('.', ''))}</button>`;
  $('#ov').hidden = false; s.seenRecap = curYM(); save();
  if (good) setTimeout(celebrate, 300);
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button,[data-add]'); if (!b) return; const d = b.dataset, s = S && S.settings;
  if (d.add) return openSheet(d.add);
  if (d.mode) { const v = $('#amt').value, n = $('#note').value; mode = d.mode; drawSheet(); $('#amt').value = v; $('#note').value = n; return; }
  if (d.cat) { pickCat = d.cat; $$('[data-cat]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
  if (d.goal) { pickGoal = d.goal; $$('[data-goal]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
  if (d.again) return quickAgain(favourites()[+d.again]);
  if (d.edit) { const t = (S.months[d.ym] || []).find(x => x.id === d.edit); if (t) openSheet(t.t, {edit: {t, ym: d.ym}}); return; }
  if (d.hist) { hist = d.hist; render(); return; }
  if (d.gadd) return openSheet('save', {goal: d.gadd});
  if (d.gtake) { pickGoal = d.gtake; return openSheet('take', {goal: d.gtake}); }
  if (d.gedit) return editGoal(d.gedit);
  if (d.bdel) { const i = s.bills.findIndex(x => x.id === d.bdel), [r] = s.bills.splice(i, 1); save(); $('#bills').innerHTML = ''; render(); toast('Bill removed', () => { s.bills.splice(i, 0, r); save(); $('#bills').innerHTML = ''; render(); }); return; }
  if (d.cdel) { if (cats().length <= 1) return; const i = cats().findIndex(c => c[0] === d.cdel), [r] = cats().splice(i, 1); save(); $('#buds').innerHTML = ''; render(); toast(`“${r[1]}” removed`, () => { cats().splice(i, 0, r); save(); $('#buds').innerHTML = ''; render(); }); return; }
  if (d.wfreq) { W.freq = d.wfreq; $$('[data-wfreq]').forEach(x => x.setAttribute('aria-pressed', x === b)); wizNotes(); return; }
  if (d.wpct) { W.savePct = +d.wpct; $('#wSave').value = round10(wizPay() * W.savePct / 100); $$('[data-wpct]').forEach(x => x.setAttribute('aria-pressed', x === b)); wizNotes(); return; }
  if (d.wgoal) { $('#wGoal').value = d.wgoal; $$('[data-wgoal]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
  if (d.wbdel) { wizRead(); W.bills.splice(+d.wbdel, 1); drawStep(); return; }
  switch (d.act) {
    case 'close': return closeSheet();
    case 'undo': $('#toast').hidden = true; if (undoFn) undoFn(); return;
    case 'delTx': { const ed = editing; applyTx(ed.t, ed.ym, -1); save(); closeSheet(); render(); toast('Deleted', () => { applyTx(ed.t, ed.ym, 1); save(); render(); }); return; }
    case 'delGoal': { const id = $('#goalEdit').dataset.id, i = s.goals.findIndex(g => g.id === id), [r] = s.goals.splice(i, 1); save(); closeSheet(); render(); toast('Goal deleted', () => { s.goals.splice(i, 0, r); save(); render(); }); return; }
    case 'prevM': hist = shiftYM(hist, -1); return render();
    case 'nextM': hist = shiftYM(hist, 1); return render();
    case 'addBill': s.bills.push({id: uid(), name: 'New bill', amt: 0}); save(); $('#bills').innerHTML = ''; render(); { const ins = $$('[data-ba]'); ins[ins.length - 1]?.focus(); } return;
    case 'addCat': { const id = 'c' + uid(); cats().splice(Math.max(cats().length - 1, 0), 0, [id, 'New category']); save(); $('#buds').innerHTML = ''; render(); const el = document.querySelector(`[data-cn="${id}"]`); if (el) { el.focus(); el.select(); } return; }
    case 'autoSplit': autoSplit(); save(); $('#buds').innerHTML = ''; render(); toast('Budgets split from your spending money.'); return;
    case 'backup': return backup();
    case 'hideBk': s.bkSnooze = Date.now() + 7 * 864e5; save(); return render();
    case 'restore': return $('#restoreFile').click();
    case 'install': if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; $('#instBanner').hidden = true; } return;
    case 'wipe':
      if (b.dataset.sure) { try { localStorage.removeItem(KEY); } catch (x) {} S = null; location.hash = ''; startSetup(); return; }
      b.dataset.sure = 1; b.textContent = 'Tap again to erase everything'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Erase everything'; }, 4000); return;
    case 'wnext': return wizNext();
    case 'wback': wizRead(); step--; return drawStep();
    case 'wbadd': wizRead(); W.bills.push({name: '', amt: ''}); drawStep(); { const n = $$('[data-wbn]'); n[n.length - 1].focus(); } return;
    case 'wfinish': return wizFinish();
  }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const id = e.target.id, s = S.settings;
  if (id === 'addForm') submitTx();
  else if (id === 'goalForm') {
    const n = $('#gName').value.trim(), t = num($('#gTarget').value); if (!n || !t) return;
    s.goals.push({id: uid(), name: n.slice(0, 40), target: t, saved: num($('#gSaved').value), date: $('#gDate').value || ''});
    e.target.reset(); save(); render(); toast('Goal added.');
  } else if (id === 'goalEdit') {
    const g = goal(e.target.dataset.id); if (!g) return;
    g.name = $('#geName').value.trim().slice(0, 40) || g.name; g.target = num($('#geTarget').value) || g.target; g.saved = num($('#geSaved').value); g.date = $('#geDate').value || '';
    save(); closeSheet(); render();
  }
});
document.addEventListener('input', e => { if (W && e.target.matches('#wPay,#wSave')) wizNotes(); });
document.addEventListener('keydown', e => { if (W && e.key === 'Enter' && e.target.matches('#full input')) { e.preventDefault(); STEPS[step] === 'done' ? wizFinish() : wizNext(); } if (e.key === 'Escape' && !$('#ov').hidden) closeSheet(); });
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (t.id === 'restoreFile') { const f = t.files[0]; if (f) f.text().then(restoreFrom); t.value = ''; return; }
  if (!S || !t.closest('#v-plan')) return; const s = S.settings;
  if (t.id === 'pName') s.name = t.value.trim().slice(0, 30);
  else if (t.id === 'pPay') s.pay.amt = num(t.value);
  else if (t.id === 'pFreq') s.pay.freq = t.value;
  else if (t.id === 'pSave') s.saveTarget = num(t.value);
  else if (d.bn) { const b = s.bills.find(x => x.id === d.bn); if (b) b.name = t.value.trim().slice(0, 40) || 'Bill'; }
  else if (d.ba) { const b = s.bills.find(x => x.id === d.ba); if (b) b.amt = num(t.value); }
  else if (d.cn) { const c = cats().find(x => x[0] === d.cn); if (c) c[1] = t.value.trim().slice(0, 30) || c[1]; }
  else if (d.bud) s.budgets[d.bud] = num(t.value);
  else return;
  save(); render();
});
$('#ov').addEventListener('click', e => { if (e.target.id === 'ov') closeSheet(); });

function route() {
  const h = location.hash.slice(1);
  view = ['today', 'goals', 'history', 'plan'].includes(h) ? h : 'today';
  if (view === 'history') hist = curYM();
  render(); scrollTo(0, 0);
}
addEventListener('hashchange', () => { if (S) route(); });

/* ---------- install & offline ---------- */
let deferredInstall = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (S) $('#instBanner').hidden = false; });
addEventListener('appinstalled', () => { $('#instBanner').hidden = true; });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- start ---------- */
function migrate(x) {
  const s = x.settings;
  s.cats = s.cats && s.cats.length ? s.cats : DEFAULT_CATS.map(c => [...c]);
  s.budgets = s.budgets || {}; s.bills = s.bills || []; s.goals = s.goals || [];
  s.pay = s.pay || {amt: s.income || 0, freq: 'm'};
  s.created = s.created || today();
  return {v: 1, settings: s, months: x.months || {}};
}
// Rolls over to a new day while the app stays open
let lastDay = today();
setInterval(() => { if (S && today() !== lastDay) { lastDay = today(); maybeRecap(); render(); } }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S && today() !== lastDay) { lastDay = today(); maybeRecap(); render(); } });

if (S) { S = migrate(S); route(); maybeRecap(); }
else startSetup();
})();
