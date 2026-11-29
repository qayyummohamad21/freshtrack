'use strict';
/* FreshTrack single-page app — vanilla JS, talks to the JSON API in server.js */

// ---------------- utilities ----------------
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RM = (n) => 'RM' + Number(n || 0).toFixed(2);
const r0 = (n) => Math.round(Number(n) || 0);
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); const dt = new Date(y, m - 1, d + n); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`; };
const fmtDate = (s, opts = { day: 'numeric', month: 'short' }) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-MY', opts); };
const daysText = (d) => (d < 0 ? `Expired ${-d} day${d === -1 ? '' : 's'} ago` : d === 0 ? 'Expires today' : d === 1 ? 'Expires tomorrow' : `${d} days left`);
const STATUS_LABEL = { expired: 'Expired', today: 'Use today', urgent: 'Urgent', soon: 'Use soon', fresh: 'Fresh' };
const badge = (st) => `<span class="badge s-${st}">${STATUS_LABEL[st]}</span>`;
const plusTag = '<span class="badge badge-plus">Plus</span>';

const S = { me: null, catalog: null, unread: 0, items: [], inv: { q: '', status: 'all', cat: 'all' }, recipeDiet: 'any', nutDate: null, planStart: null };

class ApiError extends Error { constructor(msg, status, handled) { super(msg); this.status = status; this.handled = handled; } }

async function api(method, path, body) {
  const opt = { method, headers: {} };
  if (method !== 'GET') { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body || {}); }
  let r;
  try { r = await fetch(path, opt); } catch { throw new ApiError('Cannot reach the server. Is it running?', 0); }
  let data = {};
  try { data = await r.json(); } catch {}
  if (r.status === 401 && !path.startsWith('/api/auth')) {
    const wasIn = !!S.me;
    S.me = null;
    if (wasIn) { toast('Your session ended. Please log in again.'); go('/login'); }
    throw new ApiError('Please log in', 401, true);
  }
  if (r.status === 402 && data.upgrade) { upgradeModal(data.error); throw new ApiError(data.error, 402, true); }
  if (!r.ok) throw new ApiError(data.error || 'Request failed', r.status);
  return data;
}

// Run an action, surface errors as toasts
async function run(fn) {
  try { return await fn(); } catch (e) { if (!e.handled) toast(e.message || 'Something went wrong', 'err'); }
}

function toast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), type === 'warn' ? 6000 : 3500);
}

// ---------------- modal ----------------
function openModal(title, body, { wide = false } = {}) {
  $('#modalRoot').innerHTML = `<div class="overlay" data-overlay><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><h2>${title}</h2><button class="close" data-act="close-modal" aria-label="Close">✕</button></div>
    <div class="modal-body">${body}</div></div></div>`;
  const first = $('#modalRoot input, #modalRoot select, #modalRoot textarea');
  if (first) setTimeout(() => first.focus(), 30);
}
function closeModal() { $('#modalRoot').innerHTML = ''; }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
document.addEventListener('mousedown', (e) => { if (e.target.matches('[data-overlay]')) closeModal(); });

function upgradeModal(reason) {
  openModal('✨ Unlock FreshTrack Plus', `
    ${reason ? `<div class="banner violet">🔒 <span>${esc(reason)}</span></div>` : ''}
    <p>Get the full FreshTrack experience for <b>RM5.90/month</b>:</p>
    <ul class="steps">
      <li><b>Unlimited inventory</b> (Free holds up to 25 items)</li>
      <li><b>Advanced analytics</b>: weekly trends, categories and insights</li>
      <li><b>Personalised recipes</b>: full library and diet filters</li>
      <li><b>Full macro tracking and a weekly meal prep planner</b></li>
      <li><b>Household sharing</b> for the whole family</li>
      <li><b>Advanced shopping recommendations</b></li>
    </ul>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Maybe later</button><button class="btn btn-plus" data-act="checkout">Upgrade — RM5.90/mo</button></div>`);
}

// ---------------- router ----------------
const NAV = [
  { group: 'Kitchen' },
  { path: '/dashboard', label: 'Dashboard', ico: '🏠' },
  { path: '/inventory', label: 'Inventory', ico: '📦' },
  { path: '/alerts', label: 'Alerts', ico: '🔔', badge: true },
  { path: '/recipes', label: 'Recipes', ico: '🍳' },
  { path: '/shopping', label: 'Shopping list', ico: '🛒' },
  { group: 'Health' },
  { path: '/nutrition', label: 'Nutrition', ico: '🥗' },
  { path: '/mealprep', label: 'Meal prep', ico: '🍱', plus: true },
  { group: 'Insights' },
  { path: '/analytics', label: 'Waste analytics', ico: '📊' },
  { path: '/household', label: 'Household', ico: '👨‍👩‍👧', plus: true },
  { group: 'Account' },
  { path: '/plans', label: 'Plans & billing', ico: '⭐' },
  { path: '/settings', label: 'Settings', ico: '⚙️' },
];
const PAGES = {
  '/dashboard': ['Dashboard', pageDashboard], '/inventory': ['Inventory', pageInventory], '/alerts': ['Alerts', pageAlerts],
  '/recipes': ['Recipes', pageRecipes], '/shopping': ['Shopping list', pageShopping], '/nutrition': ['Nutrition', pageNutrition],
  '/mealprep': ['Meal prep planner', pageMealPrep], '/analytics': ['Food waste analytics', pageAnalytics], '/household': ['Household', pageHousehold],
  '/plans': ['Plans & billing', pagePlans], '/settings': ['Settings', pageSettings],
};

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/dashboard';
  const [path, qs] = raw.split('?');
  return { path, q: new URLSearchParams(qs || '') };
}
function go(path) { if (location.hash !== '#' + path) location.hash = path; else render(); }
window.addEventListener('hashchange', render);

async function render() {
  const { path, q } = parseHash();
  closeModal();
  if (path === '/login' || path === '/register') {
    if (S.me) return go('/dashboard');
    return renderAuth(path === '/register' ? 'register' : 'login', q);
  }
  if (!S.me) {
    try { S.me = (await api('GET', '/api/me')).user; } catch { return go('/login'); }
  }
  if (!PAGES[path]) return go('/dashboard');
  if (!$('#shell')) renderShell();
  updateShell(path);
  const [title, fn] = PAGES[path];
  $('#pageTitle').textContent = title;
  document.title = `${title} · FreshTrack`;
  const view = $('#view');
  view.innerHTML = '<div class="empty">Loading…</div>';
  $('#shell').classList.remove('nav-open');
  window.scrollTo(0, 0);
  await run(() => fn(view, q));
}
const refresh = () => { const { path, q } = parseHash(); const p = PAGES[path]; if (p) run(() => p[1]($('#view'), q)); refreshUnread(); };

// ---------------- auth ----------------
function renderAuth(mode, q) {
  const reg = mode === 'register';
  document.title = (reg ? 'Create account' : 'Log in') + ' · FreshTrack';
  $('#root').innerHTML = `<div class="auth">
    <aside class="auth-side">
      <a href="/" class="logo"><img src="/logo.svg" alt=""><span>Fresh<b>Track</b></span></a>
      <div><h2>Waste less. Eat better. Save money.</h2>
        <ul><li>Food ranked by expiry date</li><li>Recipes that use up expiring food first</li><li>Calorie, protein and sugar tracking</li><li>Food waste analytics</li></ul></div>
      <p class="small" style="color:#8fb39c">© 2026 FoodSync Technologies Sdn. Bhd.</p>
    </aside>
    <main class="auth-main"><div class="auth-card">
      <a href="/" class="small">← Back to website</a>
      <h1 style="margin-top:1rem">${reg ? 'Create your free account' : 'Welcome back 👋'}</h1>
      <p class="muted">${reg ? 'Start tracking your groceries in under a minute.' : 'Log in to see what to eat first today.'}</p>
      <div id="authErr"></div>
      <form data-form="${mode}" novalidate>
        ${reg ? '<div class="field"><label for="f-name">Full name</label><input class="input" id="f-name" name="name" required autocomplete="name" placeholder="e.g. Nur Aisyah"></div>' : ''}
        <div class="field"><label for="f-email">Email</label><input class="input" id="f-email" name="email" type="email" required autocomplete="email" placeholder="you@email.com"></div>
        <div class="field"><label for="f-pass">Password</label><input class="input" id="f-pass" name="password" type="password" required minlength="8" autocomplete="${reg ? 'new-password' : 'current-password'}" placeholder="${reg ? 'At least 8 characters' : ''}"></div>
        <input type="hidden" name="plan" value="${esc(q.get('plan') || '')}">
        <button class="btn btn-primary btn-block btn-lg" type="submit">${reg ? 'Create account' : 'Log in'}</button>
      </form>
      <div class="divider">or</div>
      <button class="btn btn-ghost btn-block" data-act="demo">▶ Explore with the demo account</button>
      <p class="small center muted" style="text-align:center;margin-top:1.2rem">${reg ? 'Already have an account? <a href="#/login">Log in</a>' : 'New to FreshTrack? <a href="#/register">Create a free account</a>'}</p>
    </div></main></div>`;
}

// ---------------- shell ----------------
function renderShell() {
  $('#root').innerHTML = `<div class="shell" id="shell">
    <aside class="sidebar">
      <a href="/" class="logo"><img src="/logo.svg" alt=""><span>Fresh<b>Track</b></span></a>
      <nav class="side-nav" id="sideNav"></nav>
      <div id="planCard"></div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" data-act="toggle-nav" aria-label="Menu">☰</button>
        <h1 id="pageTitle"></h1>
        <button class="btn btn-primary btn-sm add-btn" data-act="add-item">＋ <span>Add food</span></button>
        <a class="icon-btn bell" href="#/alerts" aria-label="Alerts">🔔<span class="dot" id="bellDot" hidden></span></a>
        <button class="avatar" id="avatar" data-act="toggle-menu" aria-label="Account menu"></button>
      </header>
      <div id="menuSlot"></div>
      <section class="view" id="view"></section>
    </div>
  </div>`;
  refreshUnread();
}

function updateShell(path) {
  const u = S.me;
  $('#sideNav').innerHTML = NAV.map((n) => n.group ? `<div class="side-label">${n.group}</div>` :
    `<a href="#${n.path}" class="${path === n.path ? 'active' : ''}"><span class="ico">${n.ico}</span>${n.label}
      ${n.badge && S.unread ? `<span class="pill">${S.unread}</span>` : ''}${n.plus && u.plan !== 'plus' ? '<span class="pp">PLUS</span>' : ''}</a>`).join('');
  $('#planCard').innerHTML = u.plan === 'plus'
    ? `<div class="plan-card is-plus"><span class="badge badge-plus">✨ Plus</span><p>${u.planSource === 'household' ? 'Included in your household plan.' : 'All premium features are unlocked.'}</p><a href="#/plans" class="small">Manage plan →</a></div>`
    : `<div class="plan-card"><span class="badge badge-free">Free plan</span><p>Unlock unlimited items, meal prep, analytics and household sharing.</p><button class="btn btn-plus btn-sm btn-block" data-act="checkout">Upgrade · RM5.90/mo</button></div>`;
  $('#avatar').textContent = u.name.trim()[0].toUpperCase();
  const dot = $('#bellDot');
  dot.hidden = !S.unread;
  dot.textContent = S.unread > 9 ? '9+' : S.unread;
}

async function refreshUnread() {
  try {
    const n = await api('GET', '/api/notifications');
    S.unread = n.unread;
    if (S.me && $('#shell')) updateShell(parseHash().path);
    pushBrowserNotifications(n.list);
  } catch {}
}

// Browser notifications (only after the user grants permission)
function pushBrowserNotifications(list) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem('ft_notified') || '[]'); } catch {}
  const fresh = list.filter((n) => !n.read && n.level !== 'info' && !seen.includes(n.key)).slice(0, 3);
  for (const n of fresh) {
    try { new Notification('FreshTrack: ' + n.title, { body: n.body, icon: '/logo.svg', tag: n.key }); } catch {}
    seen.push(n.key);
  }
  try { localStorage.setItem('ft_notified', JSON.stringify(seen.slice(-200))); } catch {}
}
setInterval(() => { if (S.me) refreshUnread(); }, 5 * 60 * 1000);

// ---------------- shared components ----------------
function itemRow(it, { compact = false } = {}) {
  return `<div class="item st-${it.status} ${compact ? 'compact' : ''}">
    <span class="rank" title="Priority #${it.rank}">${it.rank}</span>
    <span class="emo">${it.emoji}</span>
    <div style="min-width:0"><div class="nm">${esc(it.name)}</div>
      <div class="meta">${daysText(it.daysLeft)} · ${esc(+it.qty)} ${esc(it.unit)}${compact ? '' : ` · ${esc(it.storage)} · ${RM(it.price)}`}</div></div>
    ${compact ? `<div class="acts">${badge(it.status)}<button class="btn btn-soft btn-sm" data-act="use" data-id="${it.id}" title="Mark as used">✓ Use</button></div>`
      : `${badge(it.status)}<div class="acts">
        <button class="btn btn-soft btn-sm" data-act="use" data-id="${it.id}">✓ Use</button>
        <button class="btn btn-danger btn-sm" data-act="waste" data-id="${it.id}" title="Mark as wasted">🗑 Waste</button>
        <button class="btn btn-ghost btn-sm" data-act="edit-item" data-id="${it.id}" title="Edit">✎</button></div>`}
  </div>`;
}

function ring(value, goal, { size = 150, stroke = 14, color = 'var(--green-500)', label = 'kcal' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = goal ? Math.min(value / goal, 1) : 0;
  const over = value > goal;
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" role="img" aria-label="${r0(value)} of ${r0(goal)} ${label}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line-2)" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${over ? 'var(--orange-500)' : color}" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}" style="transition:stroke-dashoffset .6s"/>
    </svg>
    <div class="c"><b>${r0(value)}</b><small>of ${r0(goal)} ${label}</small><small style="color:${over ? 'var(--orange-600)' : 'var(--green-700)'};font-weight:700">${over ? r0(value - goal) + ' over' : r0(goal - value) + ' left'}</small></div>
  </div>`;
}

function macroBar(label, value, goal, unit = 'g', inverse = false) {
  const pct = goal ? Math.min((value / goal) * 100, 100) : 0;
  const cls = inverse ? (value > goal ? 'over' : value > goal * 0.8 ? 'warn' : '') : '';
  return `<div class="macro"><div class="top"><span>${label}</span><b>${r0(value)} / ${r0(goal)} ${unit}</b></div><div class="meter ${cls}"><i style="width:${pct}%"></i></div></div>`;
}

function recipeCard(r) {
  if (r.locked) {
    return `<div class="recipe locked"><div class="blur"><div class="top"><span class="e">${r.emoji}</span><div><h3>${esc(r.name)}</h3><div class="muted small">Personalised for you</div></div></div>
      <div class="body"><div class="ings"><span class="ing have">●●●●</span><span class="ing">●●●</span></div><div class="foot"><button class="btn btn-soft btn-sm">View</button></div></div></div>
      <div class="lockover"><span style="font-size:1.6rem">🔒</span><b>Plus recipe</b><button class="btn btn-plus btn-sm" data-act="checkout">Unlock</button></div></div>`;
  }
  const total = r.uses.length + r.missing.length;
  return `<div class="recipe">
    <div class="top"><span class="e">${r.emoji}</span><div><h3>${esc(r.name)}</h3><div class="facts"><span>⏱ <b>${r.time}</b> min</span><span>🔥 <b>${r.nutrition.calories}</b> kcal</span><span>💪 <b>${r.nutrition.protein}</b> g</span></div></div></div>
    <div class="body">
      ${r.rescues ? `<span class="rescue">♻ Uses ${r.rescues} item${r.rescues > 1 ? 's' : ''} expiring soon</span>` : ''}
      <div class="small muted">You have <b>${r.uses.length}/${total}</b> ingredients</div>
      <div class="meter"><i style="width:${(r.uses.length / total) * 100}%"></i></div>
      <div class="ings">${r.uses.map((u) => `<span class="ing ${u.daysLeft <= 3 ? 'hot' : 'have'}" title="${esc(daysText(u.daysLeft))}">${esc(u.name.split(' (')[0])}</span>`).join('')}
        ${r.missing.map((m) => `<span class="ing" title="Missing">+ ${esc(m.name.split(' (')[0])}</span>`).join('')}</div>
      <div class="foot"><button class="btn btn-ghost btn-sm" data-act="view-recipe" data-id="${r.id}">View recipe</button>
        <button class="btn btn-primary btn-sm" data-act="cook" data-id="${r.id}">🍳 Cook this</button></div>
    </div></div>`;
}

function lockedPanel(inner, title, text) {
  return `<div class="card locked-panel"><div class="blur">${inner}</div>
    <div class="over"><span class="lk">🔒</span><b>${title}</b><p class="small muted" style="max-width:320px;margin:0">${text}</p><button class="btn btn-plus btn-sm" data-act="checkout">Upgrade to Plus</button></div></div>`;
}

function plusHero(title, points) {
  return `<div class="card plus-hero"><div class="lk">🔒</div><h2>${title}</h2><p class="muted">This is a <b>FreshTrack Plus</b> feature.</p>
    <ul>${points.map((p) => `<li>${p}</li>`).join('')}</ul><div><button class="btn btn-plus btn-lg" data-act="checkout">Upgrade for RM5.90/month</button></div></div>`;
}

// Grouped bar chart (SVG) with hover tooltips via <title>
function barChart(data, series, { height = 220, goal = null } = {}) {
  const W = 640, H = height, pl = 36, pr = 10, pt = 14, pb = 28;
  const max = Math.max(1, goal || 0, ...data.flatMap((d) => series.map((s) => d[s.key]))) * 1.1;
  const gw = (W - pl - pr) / data.length;
  const bw = Math.min(22, (gw - 10) / series.length - 2);
  const y = (v) => pt + (H - pt - pb) * (1 - v / max);
  const ticks = 4;
  let out = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
  for (let i = 0; i <= ticks; i++) {
    const v = (max / ticks) * i;
    out += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line-2)"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${r0(v)}</text>`;
  }
  data.forEach((d, i) => {
    const gx = pl + gw * i + (gw - (bw + 2) * series.length) / 2;
    series.forEach((s, j) => {
      const v = d[s.key];
      const top = y(v);
      const h = Math.max(0, y(0) - top);
      const x = gx + j * (bw + 2);
      const rr = Math.min(4, h / 2, bw / 2);
      out += `<g><title>${esc(d.label)} · ${s.name}: ${s.fmt ? s.fmt(v) : v}</title><rect x="${x - 3}" y="${pt}" width="${bw + 6}" height="${H - pt - pb}" fill="transparent"/>
        <path d="M${x},${y(0)} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${y(0)} Z" fill="${s.color}"/></g>`;
    });
    out += `<text x="${pl + gw * i + gw / 2}" y="${H - 8}" text-anchor="middle">${esc(d.label)}</text>`;
  });
  if (goal) out += `<line x1="${pl}" x2="${W - pr}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--ink-2)" stroke-dasharray="5 4"/><text x="${W - pr}" y="${y(goal) - 5}" text-anchor="end" style="fill:var(--ink-2)">Goal ${r0(goal)}</text>`;
  out += `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/></svg>`;
  return out;
}

// ---------------- pages ----------------
async function pageDashboard(el) {
  const d = await api('GET', '/api/dashboard');
  const u = S.me;
  const hr = new Date().getHours();
  const hi = hr < 12 ? 'Selamat pagi' : hr < 19 ? 'Selamat petang' : 'Selamat malam';
  const n = d.nutrition;
  el.innerHTML = `
    ${u.isDemo ? '<div class="banner">🎓 <span>You are using the <b>demo account</b>. Explore freely. You can reset the demo data in Settings.</span></div>' : ''}
    <div class="greet"><div><p class="muted" style="margin:0">${new Date().toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h2>${hi}, ${esc(u.name.split(' ')[0])} 👋</h2></div>
      ${d.stats.useNow + d.stats.expired ? `<p class="muted" style="margin:0">You have <b style="color:var(--orange-600)">${d.stats.useNow + d.stats.expired} item(s)</b> that need attention today.</p>` : '<p class="muted" style="margin:0">Nothing urgent today. Nice work! 🌱</p>'}</div>
    <div class="grid g-4" style="margin-bottom:1.1rem">
      <div class="card stat"><span class="label">📦 Items tracked</span><span class="value">${d.stats.total}</span><span class="small muted">${u.limits.items ? `of ${u.limits.items} on the Free plan` : 'Unlimited with Plus'}</span></div>
      <div class="card stat orange"><span class="label">🔥 Use within 2 days</span><span class="value">${d.stats.useNow}</span><span class="small muted">${d.stats.soon} more expire this week</span></div>
      <div class="card stat red"><span class="label">⚠️ Expired</span><span class="value">${d.stats.expired}</span><span class="small muted">Check and update them</span></div>
      <div class="card stat"><span class="label">💸 Value at risk</span><span class="value">${RM(d.stats.valueAtRisk)}</span><span class="small muted">Food expiring soon</span></div>
    </div>
    <div class="grid g-main">
      <div class="stack">
        <div class="card"><div class="card-head"><h2>🔥 Use these first</h2><a href="#/inventory" class="small">Full inventory →</a></div>
          ${d.priority.length ? `<div class="items">${d.priority.map((i) => itemRow(i, { compact: true })).join('')}</div>`
            : `<div class="empty"><div class="big">🥳</div><p>No food is close to expiring.</p><button class="btn btn-primary btn-sm" data-act="add-item">＋ Add groceries</button></div>`}</div>
        <div class="card"><div class="card-head"><h2>🍳 Cook next — uses your expiring food</h2><a href="#/recipes" class="small">All recipes →</a></div>
          <div class="stack" style="gap:.5rem">${d.recipes.map((r) => `<div class="mini-recipe" data-act="view-recipe" data-id="${r.id}"><span class="e">${r.emoji}</span>
            <div style="flex:1"><b>${esc(r.name)}</b><div class="small muted">${r.uses.length}/${r.uses.length + r.missing.length} ingredients · ${r.nutrition.calories} kcal · ${r.nutrition.protein} g protein</div></div>
            ${r.rescues ? `<span class="rescue">♻ ${r.rescues} expiring</span>` : ''}</div>`).join('')}</div></div>
      </div>
      <div class="stack">
        <div class="card"><div class="card-head"><h2>🥗 Today's nutrition</h2><a href="#/nutrition" class="small">Log food →</a></div>
          <div class="ring-wrap">${ring(n.totals.calories, n.goals.calories, { size: 130, stroke: 12 })}
            <div class="macros">${macroBar('Protein', n.totals.protein, n.goals.protein)}${macroBar('Sugar', n.totals.sugar, n.goals.sugar, 'g', true)}</div></div></div>
        <div class="card"><div class="card-head"><h2>♻️ Last 30 days</h2><a href="#/analytics" class="small">Analytics →</a></div>
          <div class="grid g-2">
            <div class="stat green"><span class="label">Used in time</span><span class="value">${d.waste.usedCount}</span><span class="small muted">${RM(d.waste.usedValue)} of food</span></div>
            <div class="stat red"><span class="label">Wasted</span><span class="value">${d.waste.wastedCount}</span><span class="small muted">${RM(d.waste.wastedValue)} lost</span></div>
          </div>
          <div style="margin-top:1rem"><div class="top small" style="display:flex;justify-content:space-between"><span>Waste rate</span><b>${d.waste.wasteRate}%</b></div>
            <div class="meter ${d.waste.wasteRate > 20 ? 'over' : d.waste.wasteRate > 10 ? 'warn' : ''}"><i style="width:${Math.min(d.waste.wasteRate, 100)}%"></i></div></div></div>
      </div>
    </div>`;
  S.unread = d.unread;
  updateShell('/dashboard');
}

// ----- inventory -----
async function pageInventory(el) {
  const d = await api('GET', '/api/items');
  S.items = d.items;
  const cats = await catalog();
  el.innerHTML = `
    ${d.limit ? `<div class="card" style="margin-bottom:1rem;padding:1rem 1.2rem"><div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
      <div style="flex:1;min-width:200px"><div class="small" style="display:flex;justify-content:space-between"><span>Free plan storage</span><b>${d.items.length} / ${d.limit} items</b></div>
      <div class="meter ${d.items.length >= d.limit ? 'over' : d.items.length > d.limit * 0.8 ? 'warn' : ''}" style="margin-top:.35rem"><i style="width:${(d.items.length / d.limit) * 100}%"></i></div></div>
      <button class="btn btn-plus btn-sm" data-act="checkout">Go unlimited with Plus</button></div></div>` : ''}
    <div class="toolbar">
      <input class="input" placeholder="🔍 Search food…" data-inv="q" value="${esc(S.inv.q)}" style="flex:1;min-width:180px">
      <select class="input" data-inv="cat"><option value="all">All categories</option>${Object.entries(cats.categories).map(([k, c]) => `<option value="${k}" ${S.inv.cat === k ? 'selected' : ''}>${c.emoji} ${c.label}</option>`).join('')}</select>
      <button class="btn btn-primary" data-act="add-item">＋ Add food</button>
    </div>
    <div class="chips" style="margin-bottom:1rem" id="invChips"></div>
    <p class="small muted">Sorted by <b>priority</b>: soonest expiry first. When two items expire on the same day, the more valuable one comes first.</p>
    <div class="items" id="invList"></div>`;
  renderInvList();
}
function renderInvList() {
  const f = S.inv;
  const counts = { all: S.items.length };
  S.items.forEach((i) => (counts[i.status] = (counts[i.status] || 0) + 1));
  $('#invChips').innerHTML = ['all', 'expired', 'today', 'urgent', 'soon', 'fresh'].map((s) =>
    `<button class="chip ${f.status === s ? 'active' : ''}" data-act="inv-status" data-s="${s}">${s === 'all' ? 'All' : STATUS_LABEL[s]} <span class="muted">${counts[s] || 0}</span></button>`).join('');
  const q = f.q.toLowerCase();
  const list = S.items.filter((i) => (f.status === 'all' || i.status === f.status) && (f.cat === 'all' || i.category === f.cat) && (!q || i.name.toLowerCase().includes(q)));
  $('#invList').innerHTML = list.length ? list.map((i) => itemRow(i)).join('')
    : `<div class="card empty"><div class="big">🧺</div><p>${S.items.length ? 'No items match your filters.' : 'Your inventory is empty. Add your groceries to get started.'}</p>${S.items.length ? '' : '<button class="btn btn-primary" data-act="add-item">＋ Add your first item</button>'}</div>`;
}
document.addEventListener('input', (e) => {
  const k = e.target.dataset.inv;
  if (k) { S.inv[k] = e.target.value; renderInvList(); }
  if (e.target.name === 'name' && e.target.form?.dataset.form === 'item') autofillItem(e.target.form);
  if (e.target.name === 'purchaseDate' && e.target.form?.dataset.form === 'item') autofillItem(e.target.form, true);
});

async function catalog() {
  if (!S.catalog) S.catalog = await api('GET', '/api/catalog');
  return S.catalog;
}

async function itemModal(item) {
  const c = await catalog();
  const t = todayStr();
  const v = item || { name: '', qty: 1, unit: 'pcs', category: 'veg', storage: 'fridge', purchase_date: t, expiry_date: addDays(t, 7), price: '' };
  const quick = ['chicken', 'eggs', 'milk', 'spinach', 'tomato', 'banana', 'tofu', 'bread', 'fish', 'rice'];
  openModal(item ? 'Edit food item' : 'Add food item', `
    ${item ? '' : `<p class="small muted" style="margin-bottom:.5rem">Quick add — we fill in the expiry, unit and price for you:</p>
      <div class="quick">${quick.map((k) => { const x = c.items.find((i) => i.key === k); return `<button type="button" class="chip" data-act="quick-pick" data-k="${k}">${c.categories[x.category].emoji} ${esc(x.name.split(' (')[0])}</button>`; }).join('')}</div>`}
    <form data-form="item" data-id="${item ? item.id : ''}">
      <div class="field"><label>Food name</label><input class="input" name="name" list="catList" required maxlength="60" value="${esc(v.name)}" placeholder="Start typing, e.g. Chicken, Bayam, Milk…" autocomplete="off">
        <datalist id="catList">${c.items.map((i) => `<option value="${esc(i.name)}">`).join('')}</datalist><span class="hint" id="autoHint"></span></div>
      <div class="row">
        <div class="field"><label>Quantity</label><input class="input" name="qty" type="number" min="0.01" step="any" value="${esc(+v.qty)}" required></div>
        <div class="field"><label>Unit</label><input class="input" name="unit" value="${esc(v.unit)}" maxlength="15" list="unitList"><datalist id="unitList">${['pcs', 'pack', 'kg', 'g', 'bottle', 'bunch', 'block', 'can', 'cup', 'loaf', 'L'].map((u) => `<option value="${u}">`).join('')}</datalist></div>
        <div class="field"><label>Price (RM)</label><input class="input" name="price" type="number" min="0" step="0.01" value="${esc(v.price)}" placeholder="auto"></div>
      </div>
      <div class="row">
        <div class="field"><label>Category</label><select class="input" name="category">${Object.entries(c.categories).map(([k, x]) => `<option value="${k}" ${v.category === k ? 'selected' : ''}>${x.emoji} ${x.label}</option>`).join('')}</select></div>
        <div class="field"><label>Storage</label><select class="input" name="storage">${['fridge', 'freezer', 'pantry', 'counter'].map((s) => `<option ${v.storage === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      </div>
      <div class="row">
        <div class="field"><label>Purchase date</label><input class="input" type="date" name="purchaseDate" value="${v.purchase_date}" max="${t}"></div>
        <div class="field"><label>Expiry date</label><input class="input" type="date" name="expiryDate" value="${v.expiry_date}" required><span class="hint">Use the date printed on the package if there is one.</span></div>
      </div>
      <div class="modal-foot">${item ? `<button type="button" class="btn btn-danger" data-act="delete-item" data-id="${item.id}" style="margin-right:auto">Delete</button>` : ''}
        <button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary">${item ? 'Save changes' : 'Add to inventory'}</button></div>
    </form>`);
}

function autofillItem(form, dateOnly = false) {
  const name = form.name.value.trim().toLowerCase();
  const m = S.catalog.items.find((i) => i.name.toLowerCase() === name);
  if (!m) return;
  const base = form.purchaseDate.value || todayStr();
  form.expiryDate.value = addDays(base, m.shelfDays);
  if (dateOnly) return;
  form.unit.value = m.unit;
  form.category.value = m.category;
  form.price.value = (m.price * (Number(form.qty.value) || 1)).toFixed(2);
  if (m.unit === 'pcs' && Number(form.qty.value) === 1 && m.key === 'eggs') form.qty.value = 10;
  $('#autoHint').innerHTML = `✨ Auto-filled: usually keeps <b>${m.shelfDays} days</b>. About ${RM(m.price)} per ${esc(m.unit)}.`;
}

function useModal(it, mode) {
  const waste = mode === 'waste';
  openModal(waste ? `Throw away ${esc(it.name)}?` : `Use ${esc(it.name)}`, `
    <form data-form="${mode}" data-id="${it.id}">
      <p class="muted">${waste ? 'Logging waste helps FreshTrack learn your habits and suggest smarter shopping.' : 'Great! Using food before it expires saves money.'}</p>
      <div class="field"><label>How much? (you have ${+it.qty} ${esc(it.unit)})</label>
        <input class="input" type="number" name="qty" min="0.01" max="${it.qty}" step="any" value="${+it.qty}"></div>
      ${waste ? `<div class="field"><label>Why?</label><select class="input" name="reason">${['expired', 'spoiled', 'forgot', 'bought too much', 'other'].map((r) => `<option>${r}</option>`).join('')}</select></div>` : ''}
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button>
        <button class="btn ${waste ? 'btn-danger' : 'btn-primary'}">${waste ? '🗑 Log as wasted' : '✓ Mark as used'}</button></div>
    </form>`);
}

async function findItem(id) {
  let it = S.items.find((i) => i.id === Number(id));
  if (!it) { S.items = (await api('GET', '/api/items')).items; it = S.items.find((i) => i.id === Number(id)); }
  return it;
}

// ----- alerts -----
async function pageAlerts(el) {
  const d = await api('GET', '/api/notifications');
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  el.innerHTML = `
    <div class="toolbar">
      <p class="muted" style="margin:0;flex:1">You're reminded <b>${S.me.remindDays} day(s)</b> before food expires. <a href="#/settings">Change</a></p>
      ${perm === 'default' ? '<button class="btn btn-soft btn-sm" data-act="enable-notif">🔔 Turn on browser notifications</button>' : perm === 'granted' ? '<span class="badge s-fresh">Browser notifications on</span>' : ''}
      ${d.unread ? '<button class="btn btn-ghost btn-sm" data-act="read-all">Mark all as read</button>' : ''}
    </div>
    ${d.list.length ? d.list.map((n) => `<div class="notif ${n.level} ${n.read ? '' : 'unread'}"><span class="e">${n.emoji}</span><div style="flex:1">
      <div class="t">${esc(n.title)}</div><div class="b">${esc(n.body)}</div>
      <div class="acts"><button class="btn btn-soft btn-sm" data-act="use" data-id="${n.itemId}">✓ Used it</button>
        <button class="btn btn-danger btn-sm" data-act="waste" data-id="${n.itemId}">🗑 Wasted</button>
        <a class="btn btn-ghost btn-sm" href="#/recipes">🍳 Find recipes</a></div></div>
      <span class="small muted">${fmtDate(n.date)}</span></div>`).join('')
    : '<div class="card empty"><div class="big">🔕</div><p>All clear! Nothing is about to expire.</p></div>'}`;
  if (d.unread) { await api('POST', '/api/notifications/read', { keys: d.list.map((n) => n.key) }); S.unread = 0; updateShell('/alerts'); }
}

// ----- recipes -----
const DIETS = [['any', 'All'], ['vegetarian', '🥦 Vegetarian'], ['high_protein', '💪 High protein'], ['low_sugar', '🍬 Low sugar'], ['low_cal', '🔥 Low calorie'], ['quick', '⚡ Quick'], ['meal_prep', '🍱 Meal prep']];
async function pageRecipes(el) {
  const isPlus = S.me.plan === 'plus';
  if (!isPlus) S.recipeDiet = 'any';
  const d = await api('GET', '/api/recipes' + (S.recipeDiet !== 'any' ? `?diet=${S.recipeDiet}` : ''));
  el.innerHTML = `
    <p class="muted">Recipes are ranked by <b>how many of your expiring ingredients they use</b>. Orange tags = expiring soon. Cooking a recipe updates your inventory automatically.</p>
    <div class="chips" style="margin-bottom:1.2rem">${DIETS.map(([k, l]) => `<button class="chip ${S.recipeDiet === k ? 'active' : ''}" data-act="diet" data-k="${k}">${l}${k !== 'any' && !isPlus ? ' <span class="lock">🔒</span>' : ''}</button>`).join('')}</div>
    ${!isPlus && d.lockedCount ? `<div class="banner violet">🔒 <span style="flex:1">The Free plan shows your top 3 matches. <b>${d.lockedCount} more personalised recipes</b> are available with Plus.</span><button class="btn btn-plus btn-sm" data-act="checkout" style="margin-left:auto">Unlock all</button></div>` : ''}
    <div class="recipes">${d.recipes.filter((r) => !r.locked).concat(d.recipes.filter((r) => r.locked).slice(0, 3)).map(recipeCard).join('') || '<div class="empty">No recipes match this filter.</div>'}
      ${d.lockedCount > 3 ? `<div class="recipe" style="display:grid;place-content:center;text-align:center;gap:.6rem;padding:1.5rem;background:var(--violet-50);border-color:var(--violet-100)"><span style="font-size:2rem">📚</span><b>+${d.lockedCount - 3} more recipes</b><span class="small muted">Vegetarian, high-protein, low-sugar and meal prep options</span><button class="btn btn-plus btn-sm" data-act="checkout">Unlock the full library</button></div>` : ''}</div>`;
}

async function recipeModal(id) {
  const { recipe: r } = await api('GET', '/api/recipes/' + id);
  openModal(`${r.emoji} ${esc(r.name)}`, `
    <p class="muted">${esc(r.desc)}</p>
    <div class="grid g-4" style="gap:.5rem;margin-bottom:1rem">
      ${[['Calories', r.nutrition.calories, 'kcal'], ['Protein', r.nutrition.protein, 'g'], ['Carbs', r.nutrition.carbs, 'g'], ['Sugar', r.nutrition.sugar, 'g']].map(([l, v, u]) => `<div class="card stat" style="padding:.7rem"><span class="label">${l}</span><b>${v} ${u}</b></div>`).join('')}
    </div>
    <p class="small muted">Per serving · Serves ${r.servings} · ${r.time} min</p>
    <h3 style="font-size:1rem">Ingredients</h3>
    <div class="stack" style="gap:.35rem;margin-bottom:.5rem">
      ${r.uses.map((u) => `<div class="log"><span>✅</span><span class="n">${esc(u.name)} <span class="k">— ${esc(u.amount)}</span></span>${badge(u.status)}<span class="k">${daysText(u.daysLeft)}</span></div>`).join('')}
      ${r.missing.map((m) => `<div class="log"><span>➕</span><span class="n" style="color:var(--muted)">${esc(m.name)} <span class="k">— ${esc(m.amount)}</span></span><button class="btn btn-ghost btn-sm" data-act="shop-add" data-name="${esc(m.name)}" data-k="${m.key}">Add to list</button></div>`).join('')}
    </div>
    <p class="small muted">Pantry basics: ${esc(r.pantry)}</p>
    <h3 style="font-size:1rem">Steps</h3>
    <ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Close</button><button class="btn btn-primary" data-act="cook" data-id="${r.id}">🍳 I cooked this</button></div>`, { wide: true });
}

function cookModal(id, extra = {}) {
  const hr = new Date().getHours();
  const mt = hr < 11 ? 'breakfast' : hr < 16 ? 'lunch' : 'dinner';
  openModal('🍳 Nice! Let\'s update your kitchen', `
    <form data-form="cook" data-id="${id}" data-plan="${extra.planId || ''}">
      <label class="log" style="cursor:pointer"><input type="checkbox" name="deduct" checked> <span class="n">Remove the ingredients I used from my inventory</span></label>
      <div class="row" style="margin-top:.8rem">
        <div class="field"><label>Log as</label><select class="input" name="mealType">${['breakfast', 'lunch', 'dinner', 'snack'].map((m) => `<option ${m === mt ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        <div class="field"><label>Servings I ate</label><input class="input" type="number" name="servingsEaten" min="0" max="10" step="0.5" value="1"><span class="hint">Set to 0 to skip calorie logging</span></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary">Update inventory</button></div>
    </form>`);
}

// ----- shopping -----
async function pageShopping(el) {
  const [d, c] = await Promise.all([api('GET', '/api/shopping'), catalog()]);
  const open = d.list.filter((x) => !x.done);
  const done = d.list.filter((x) => x.done);
  const icon = { complete: '🍳', restock: '🔁', reduce: '📉' };
  const shopRow = (x) => `<div class="shop-row ${x.done ? 'done' : ''}"><input type="checkbox" ${x.done ? 'checked' : ''} data-act="shop-toggle" data-id="${x.id}" aria-label="Got it">
    <span class="n">${esc(x.name)} ${x.qty ? `<span class="small muted">· ${esc(x.qty)}</span>` : ''}</span>
    <button class="btn btn-soft btn-sm" data-act="shop-buy" data-id="${x.id}" title="Move to inventory">🧺 Bought</button>
    <button class="btn btn-ghost btn-sm" data-act="shop-del" data-id="${x.id}" aria-label="Remove">✕</button></div>`;
  el.innerHTML = `<div class="grid g-main">
    <div class="card"><div class="card-head"><h2>🛒 My list</h2>${done.length ? '<button class="btn btn-ghost btn-sm" data-act="shop-clear">Clear checked</button>' : ''}</div>
      <form data-form="shop" style="display:flex;gap:.5rem;margin-bottom:1rem;flex-wrap:wrap">
        <input class="input" name="name" list="shopCat" placeholder="Add an item…" required maxlength="60" style="flex:2;min-width:160px">
        <datalist id="shopCat">${c.items.map((i) => `<option value="${esc(i.name)}">`).join('')}</datalist>
        <input class="input" name="qty" placeholder="Qty (e.g. 2 pcs)" maxlength="30" style="flex:1;min-width:110px">
        <button class="btn btn-primary">Add</button></form>
      ${open.map(shopRow).join('') || '<div class="empty"><div class="big">📝</div><p>Your list is empty.</p></div>'}
      ${done.length ? `<p class="small muted" style="margin-top:1rem">Checked off</p>${done.map(shopRow).join('')}` : ''}
      <p class="small muted" style="margin-top:1rem">Tip: tap <b>🧺 Bought</b> to move an item straight into your inventory with its expiry date filled in.</p></div>
    <div>${d.locked ? lockedPanel(`<h3>Smart recommendations</h3>${['Add Mango to cook Tropical Yogurt Bowl', 'Buy less Spinach — wasted 3× this month', 'Restock Eggs — you use them weekly'].map((t) => `<div class="sugg complete"><span>🍳</span><p>${t}</p></div>`).join('')}`,
      'Advanced shopping recommendations', 'Plus learns from your habits: what to restock, what to buy less of, and what completes a recipe.')
      : `<div class="card"><div class="card-head"><h2>✨ Smart recommendations</h2>${plusTag}</div>
        ${d.suggestions.length ? d.suggestions.map((s) => `<div class="sugg ${s.type}"><span>${icon[s.type]}</span><p>${esc(s.text)}</p>${s.type !== 'reduce' ? `<button class="btn btn-soft btn-sm" data-act="shop-add" data-name="${esc(s.name)}" data-k="${s.key}">＋ Add</button>` : ''}</div>`).join('')
          : '<p class="muted">Keep using FreshTrack. Recommendations appear as it learns your habits.</p>'}</div>`}</div>
  </div>`;
}

// ----- nutrition -----
async function pageNutrition(el) {
  S.nutDate = S.nutDate || todayStr();
  const d = await api('GET', '/api/nutrition?date=' + S.nutDate);
  const isPlus = !d.locked;
  const g = d.goals, t = d.totals;
  const groups = ['breakfast', 'lunch', 'dinner', 'snack'];
  const macros = `${macroBar('Protein', t.protein, g.protein)}${macroBar('Carbs', t.carbs, g.carbs)}${macroBar('Fat', t.fat, g.fat)}${macroBar('Sugar', t.sugar, g.sugar, 'g', true)}`;
  const isToday = S.nutDate === todayStr();
  el.innerHTML = `
    <div class="toolbar"><div class="datebar"><button class="icon-btn" data-act="nut-day" data-n="-1" aria-label="Previous day">‹</button>
      <b>${isToday ? 'Today' : fmtDate(S.nutDate, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
      <button class="icon-btn" data-act="nut-day" data-n="1" ${isToday ? 'disabled' : ''} aria-label="Next day">›</button></div>
      <span style="flex:1"></span><button class="btn btn-primary" data-act="log-food">＋ Log food</button></div>
    <div class="grid g-main">
      <div class="stack">
        <div class="card"><div class="card-head"><h2>Daily targets</h2><a href="#/settings" class="small">Edit goals →</a></div>
          <div class="ring-wrap">${ring(t.calories, g.calories)}
            ${isPlus ? `<div class="macros">${macros}</div>` : `<div class="macros locked-panel" style="border-radius:12px"><div class="blur">${macros}</div>
              <div class="over" style="background:none"><b class="small">🔒 Protein, carbs, fat & sugar targets</b><button class="btn btn-plus btn-sm" data-act="checkout">Unlock with Plus</button></div></div>`}</div></div>
        <div class="card"><div class="card-head"><h2>🍽 Meals logged</h2><span class="small muted">${d.logs.length} entries</span></div>
          ${d.logs.length ? groups.filter((m) => d.logs.some((l) => l.meal_type === m)).map((m) => `<div class="meal-group"><h4>${m}</h4>
            ${d.logs.filter((l) => l.meal_type === m).map((l) => `<div class="log"><span class="n">${esc(l.name)}</span><span class="k">${r0(l.calories)} kcal · ${r0(l.protein)}g P · ${r0(l.sugar)}g sugar</span>
              <button class="btn btn-ghost btn-sm" data-act="del-log" data-id="${l.id}" aria-label="Delete">✕</button></div>`).join('')}</div>`).join('')
            : '<div class="empty"><div class="big">🥣</div><p>Nothing logged yet. Cook a recipe or log food manually.</p></div>'}</div>
        ${isPlus && d.week ? `<div class="card"><div class="card-head"><h2>📈 Last 7 days — calories</h2></div>
          ${barChart(d.week.map((w) => ({ label: fmtDate(w.date, { weekday: 'short' }), calories: w.calories })), [{ key: 'calories', name: 'Calories', color: '#22c55e', fmt: (v) => r0(v) + ' kcal' }], { goal: g.calories, height: 200 })}</div>` : ''}
      </div>
      <div class="stack">
        <div class="card"><div class="card-head"><h2>🎯 What should I eat next?</h2></div>
          <p class="small muted">Based on your remaining <b>${r0(Math.max(d.remaining.calories, 0))} kcal</b>${isPlus ? ` and <b>${r0(Math.max(d.remaining.protein, 0))} g protein</b>` : ''}, using food you already have.</p>
          <div class="stack" style="gap:.6rem">${d.suggestions.map((s) => `<div class="suggest"><span class="e">${s.emoji}</span><div style="flex:1"><b>${esc(s.name)}</b>
            <div class="small muted">${s.nutrition.calories} kcal · ${s.nutrition.protein} g protein · ${s.nutrition.sugar} g sugar</div>
            <ul>${s.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
            <div style="display:flex;gap:.4rem;margin-top:.5rem"><button class="btn btn-ghost btn-sm" data-act="view-recipe" data-id="${s.id}">View</button><button class="btn btn-primary btn-sm" data-act="cook" data-id="${s.id}">Cook & log</button></div></div></div>`).join('')}</div>
          ${!isPlus ? '<div class="banner violet" style="margin:1rem 0 0">🔒 <span style="flex:1">Plus gives you 4 personalised picks that fit your protein and sugar targets.</span><button class="btn btn-plus btn-sm" data-act="checkout">Upgrade</button></div>' : ''}</div>
        <div class="card small muted">ℹ️ Nutrition values are approximate averages for everyday tracking. They are not medical advice.</div>
      </div>
    </div>`;
}

async function logFoodModal() {
  const c = await catalog();
  const hr = new Date().getHours();
  const mt = hr < 11 ? 'breakfast' : hr < 16 ? 'lunch' : hr < 21 ? 'dinner' : 'snack';
  const mealSel = `<div class="field"><label>Meal</label><select class="input" name="mealType">${['breakfast', 'lunch', 'dinner', 'snack'].map((m) => `<option ${m === mt ? 'selected' : ''}>${m}</option>`).join('')}</select></div>`;
  openModal('Log food', `
    <div class="seg"><button class="active" data-act="log-tab" data-t="cat">From food list</button><button data-act="log-tab" data-t="man">Manual entry</button></div>
    <form data-form="log-cat" id="logCat">
      <div class="field"><label>Food</label><select class="input" name="catalogKey">${c.items.map((i) => `<option value="${i.key}">${c.categories[i.category].emoji} ${esc(i.name)}</option>`).join('')}</select></div>
      <div class="row"><div class="field"><label>Amount (grams)</label><input class="input" name="grams" type="number" min="1" max="5000" value="100" required></div>${mealSel}</div>
      <div class="modal-foot"><button class="btn btn-primary">Log food</button></div></form>
    <form data-form="log-man" id="logMan" hidden>
      <div class="field"><label>Food / meal name</label><input class="input" name="name" maxlength="80" required placeholder="e.g. Nasi lemak bungkus"></div>
      <div class="row"><div class="field"><label>Calories (kcal)</label><input class="input" name="calories" type="number" min="0" required></div>
        <div class="field"><label>Protein (g)</label><input class="input" name="protein" type="number" min="0" step="any"></div></div>
      <div class="row"><div class="field"><label>Carbs (g)</label><input class="input" name="carbs" type="number" min="0" step="any"></div>
        <div class="field"><label>Fat (g)</label><input class="input" name="fat" type="number" min="0" step="any"></div>
        <div class="field"><label>Sugar (g)</label><input class="input" name="sugar" type="number" min="0" step="any"></div></div>
      ${mealSel}
      <div class="modal-foot"><button class="btn btn-primary">Log food</button></div></form>`);
}

// ----- meal prep -----
async function pageMealPrep(el) {
  if (S.me.plan !== 'plus') {
    el.innerHTML = plusHero('🍱 Weekly meal prep planner', ['Plans 7 days of meals around your expiring food', 'Matches your calorie target and diet preference', 'Shows the ingredients you still need to buy', 'Cook straight from the plan and your inventory updates']);
    return;
  }
  S.planStart = S.planStart || todayStr();
  const d = await api('GET', '/api/mealplan?start=' + S.planStart);
  renderPlan(el, d);
}
function renderPlan(el, d) {
  const meals = ['breakfast', 'lunch', 'dinner'];
  const t = todayStr();
  const hasAny = d.days.some((x) => Object.keys(x.slots).length);
  el.innerHTML = `
    <div class="toolbar">
      <button class="icon-btn" data-act="plan-week" data-n="-7" aria-label="Previous week">‹</button>
      <b>${fmtDate(d.start)} – ${fmtDate(addDays(d.start, 6))}</b>
      <button class="icon-btn" data-act="plan-week" data-n="7" aria-label="Next week">›</button>
      <span style="flex:1"></span>
      <button class="btn btn-primary" data-act="plan-generate">✨ ${hasAny ? 'Regenerate' : 'Generate'} my week</button>
    </div>
    <p class="small muted">The planner uses your <b>most urgent ingredients first</b>, aims for about ${S.me.goals.calories} kcal a day and follows your diet preference (${esc(S.me.diet.replace('_', ' '))}). Click any slot to change it.</p>
    <div class="card" style="overflow-x:auto"><div class="week">
      <div></div>${d.days.map((x) => `<div class="hd ${x.date === t ? 'today' : ''}">${fmtDate(x.date, { weekday: 'short' })}<small>${fmtDate(x.date)}</small></div>`).join('')}
      ${meals.map((m) => `<div class="lbl">${m}</div>${d.days.map((x) => { const s = x.slots[m]; return s
        ? `<div class="slot filled ${s.done ? 'done' : ''}" data-act="slot" data-id="${s.id}" data-date="${x.date}" data-m="${m}" data-r="${s.recipe.id}"><span class="e">${s.recipe.emoji}</span><b>${esc(s.recipe.name)}</b><span class="muted">${s.recipe.nutrition.calories} kcal</span></div>`
        : `<div class="slot empty" data-act="slot" data-date="${x.date}" data-m="${m}">＋</div>`; }).join('')}`).join('')}
      <div class="lbl">Total</div>${d.days.map((x) => `<div class="tot"><b>${x.totals.calories}</b> kcal<br>${x.totals.protein} g protein</div>`).join('')}
    </div></div>
    ${d.missing.length ? `<div class="card" style="margin-top:1rem"><div class="card-head"><h2>🛒 You still need</h2><button class="btn btn-primary btn-sm" data-act="plan-shop">Add all to shopping list</button></div>
      <div class="chips">${d.missing.map((m) => `<span class="chip">${esc(m.name)} <span class="muted">× ${m.times} meal${m.times > 1 ? 's' : ''}</span></span>`).join('')}</div></div>` : ''}`;
}

async function slotModal(ds) {
  const all = (await api('GET', '/api/recipes')).recipes.filter((r) => !r.locked);
  const filled = !!ds.id;
  openModal(`${ds.m[0].toUpperCase() + ds.m.slice(1)} · ${fmtDate(ds.date, { weekday: 'long', day: 'numeric', month: 'short' })}`, `
    ${filled ? `<div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:1.2rem">
      <button class="btn btn-ghost btn-sm" data-act="view-recipe" data-id="${ds.r}">View recipe</button>
      <button class="btn btn-primary btn-sm" data-act="cook" data-id="${ds.r}" data-plan="${ds.id}">🍳 Cook & log</button>
      <button class="btn btn-soft btn-sm" data-act="slot-done" data-id="${ds.id}">✓ Toggle done</button>
      <button class="btn btn-danger btn-sm" data-act="slot-del" data-id="${ds.id}">Remove</button></div>` : ''}
    <form data-form="slot" data-date="${ds.date}" data-m="${ds.m}">
      <div class="field"><label>${filled ? 'Swap for another recipe' : 'Choose a recipe'}</label><select class="input" name="recipeId">
        ${all.map((r) => `<option value="${r.id}" ${r.id === ds.r ? 'selected' : ''}>${r.emoji} ${esc(r.name)} — ${r.nutrition.calories} kcal${r.rescues ? ` · uses ${r.rescues} expiring` : ''}</option>`).join('')}</select>
        <span class="hint">Sorted by best match with your inventory.</span></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary">Save</button></div></form>`);
}

// ----- analytics -----
async function pageAnalytics(el) {
  const d = await api('GET', '/api/analytics');
  const s = d.summary;
  const cards = `<div class="grid g-4" style="margin-bottom:1.1rem">
    <div class="card stat green"><span class="label">✅ Used before expiry</span><span class="value">${s.usedCount}</span><span class="small muted">${RM(s.usedValue)} worth of food</span></div>
    <div class="card stat red"><span class="label">🗑 Wasted</span><span class="value">${s.wastedCount}</span><span class="small muted">${RM(s.wastedValue)} thrown away</span></div>
    <div class="card stat ${s.wasteRate > 20 ? 'red' : s.wasteRate > 10 ? 'orange' : 'green'}"><span class="label">📉 Waste rate</span><span class="value">${s.wasteRate}%</span><span class="small muted">of items logged</span></div>
    <div class="card stat"><span class="label">🎯 Target</span><span class="value">&lt;10%</span><span class="small muted">${s.wasteRate <= 10 ? 'You are on target! 🎉' : `${(s.wasteRate - 10).toFixed(1)} points to go`}</span></div>
  </div>`;
  const colors = { used: '#22c55e', wasted: '#c2410c' };
  if (d.locked) {
    const fake = Array.from({ length: 8 }, (_, i) => ({ label: `W${i + 1}`, used: 8 + (i % 3) * 2, wasted: 6 - (i % 4) }));
    el.innerHTML = `<p class="muted">Your last 30 days (${fmtDate(d.period.from)} – ${fmtDate(d.period.to)})</p>${cards}
      ${lockedPanel(`<h3>Weekly trend</h3>${barChart(fake, [{ key: 'used', name: 'Used', color: colors.used }, { key: 'wasted', name: 'Wasted', color: colors.wasted }])}`,
        'Advanced analytics', 'See your 8-week trend, most-wasted foods and categories, waste reasons and personalised insights.')}`;
    return;
  }
  const maxCat = Math.max(1, ...d.categories.map((c) => c.value));
  const reasons = Object.entries(d.reasons).sort((a, b) => b[1] - a[1]);
  const totalR = reasons.reduce((a, [, n]) => a + n, 0) || 1;
  el.innerHTML = `<p class="muted">Your last 30 days (${fmtDate(d.period.from)} – ${fmtDate(d.period.to)})</p>${cards}
    <div class="grid g-main">
      <div class="stack">
        <div class="card"><div class="card-head"><h2>Items used vs wasted per week</h2>
          <div class="legend"><span><i style="background:${colors.used}"></i>Used</span><span><i style="background:${colors.wasted}"></i>Wasted</span></div></div>
          ${barChart(d.weeks, [{ key: 'usedCount', name: 'Used', color: colors.used }, { key: 'wastedCount', name: 'Wasted', color: colors.wasted }])}
          <details style="margin-top:.6rem;padding:.6rem .9rem"><summary class="small">Show as table</summary>
            <table class="cmp small"><tr><th>Week of</th><th>Used</th><th>Wasted</th><th>Waste rate</th><th>RM wasted</th></tr>
            ${d.weeks.map((w) => `<tr><td>${fmtDate(w.start)}</td><td>${w.usedCount}</td><td>${w.wastedCount}</td><td>${w.wasteRate}%</td><td>${RM(w.wastedValue)}</td></tr>`).join('')}</table></details></div>
        <div class="card"><div class="card-head"><h2>Waste rate trend</h2><span class="small muted">% of items thrown away, per week</span></div>
          ${barChart(d.weeks.map((w) => ({ label: w.label, rate: w.wasteRate })), [{ key: 'rate', name: 'Waste rate', color: colors.wasted, fmt: (v) => v + '%' }], { height: 180 })}</div>
      </div>
      <div class="stack">
        <div class="card"><div class="card-head"><h2>💡 Insights</h2>${plusTag}</div>
          ${d.insights.map((i) => `<div class="insight ${i.type}"><span>${{ good: '✅', warn: '⚠️', tip: '💡', info: 'ℹ️' }[i.type]}</span><span>${esc(i.text)}</span></div>`).join('') || '<p class="muted">Log more items to unlock insights.</p>'}</div>
        <div class="card"><div class="card-head"><h2>Most wasted categories</h2><span class="small muted">last 8 weeks</span></div>
          ${d.categories.map((c) => `<div class="hbar"><span>${c.emoji} ${esc(c.label)}</span><div class="meter"><i style="width:${(c.value / maxCat) * 100}%"></i></div><b class="small">${RM(c.value)}</b></div>`).join('') || '<p class="muted">No waste logged. Amazing!</p>'}</div>
        <div class="card"><div class="card-head"><h2>Top wasted foods</h2></div>
          ${d.topWasted.map((t, i) => `<div class="log"><b>${i + 1}</b><span class="n">${esc(t.name)}</span><span class="k">${t.count}× · ${RM(t.value)}</span></div>`).join('') || '<p class="muted">Nothing yet.</p>'}
          <h3 style="font-size:.9rem;margin-top:1rem">Why food was wasted</h3>
          ${reasons.map(([r, n]) => `<div class="hbar"><span>${esc(r)}</span><div class="meter"><i style="width:${(n / totalR) * 100}%"></i></div><b class="small">${Math.round((n / totalR) * 100)}%</b></div>`).join('')}</div>
      </div>
    </div>`;
}

// ----- household -----
async function pageHousehold(el) {
  const d = await api('GET', '/api/household');
  const join = `<div class="card"><div class="card-head"><h2>🔑 Join a household</h2></div>
    <p class="small muted">Got an invite code from a family member on Plus? Join their household to share one inventory and shopping list. You'll get Plus features too.</p>
    <form data-form="join" style="display:flex;gap:.5rem"><input class="input" name="code" placeholder="FT-XXXXXX" required maxlength="20" style="text-transform:uppercase"><button class="btn btn-primary">Join</button></form></div>`;
  const members = `<div class="card"><div class="card-head"><h2>👨‍👩‍👧 ${esc(d.household.name)}</h2>${d.isOwner ? '<button class="btn btn-ghost btn-sm" data-act="rename-house">Rename</button>' : ''}</div>
    ${d.members.map((m) => `<div class="member"><span class="avatar">${esc(m.name[0].toUpperCase())}</span><div class="n"><b>${esc(m.name)}</b>${m.isYou ? ' <span class="muted small">(you)</span>' : ''}<div class="small muted">${esc(m.email)}</div></div>
      ${m.isOwner ? '<span class="badge badge-free">Owner</span>' : d.isOwner ? `<button class="btn btn-danger btn-sm" data-act="remove-member" data-id="${m.id}">Remove</button>` : ''}</div>`).join('')}
    ${!d.isOwner ? '<button class="btn btn-ghost btn-sm" style="margin-top:1rem" data-act="leave-house">Leave household</button>' : ''}</div>`;
  if (!d.canShare) {
    el.innerHTML = `<div class="grid g-2">${plusHero('Share FreshTrack with your household', ['One shared inventory for the whole family', 'Everyone gets expiry alerts and recipe ideas', 'A shared shopping list, so nobody buys the same thing twice', 'One Plus subscription covers every member'])}<div class="stack">${members}${join}</div></div>`;
    return;
  }
  el.innerHTML = `<div class="grid g-2"><div class="stack">
    ${d.isOwner ? `<div class="card"><div class="card-head"><h2>📨 Invite members</h2>${plusTag}</div>
      <p class="small muted">Share this code with family or housemates. They enter it on their Household page after signing up (free accounts are fine).</p>
      <div style="display:flex;gap:.6rem;align-items:center;flex-wrap:wrap"><span class="code">${esc(d.household.inviteCode)}</span><button class="btn btn-soft btn-sm" data-act="copy-code" data-code="${esc(d.household.inviteCode)}">Copy</button></div></div>` : ''}
    ${members}</div><div class="stack">${join}</div></div>`;
}

// ----- plans -----
async function pagePlans(el, q) {
  const d = await api('GET', '/api/billing');
  const isPlus = d.plan === 'plus';
  const rows = [['Food inventory', 'Up to 25 items', 'Unlimited'], ['Priority ranking & expiry reminders', '✓', '✓'], ['Shopping list', 'Basic', 'Smart recommendations'],
    ['Recipe suggestions', 'Top 3', 'Full library + diet filters'], ['Nutrition tracking', 'Calories', 'Calories + full macros'], ['Meal prep planner', '—', '✓'],
    ['Food waste analytics', '30-day summary', 'Trends, categories, insights'], ['Household sharing', '—', '✓']];
  el.innerHTML = `
    <div class="plan-grid" style="margin-bottom:1.5rem">
      <div class="plan-box"><span class="badge badge-free">Free</span><h3 style="margin-top:.6rem">FreshTrack Basic</h3><div class="price">RM0<small>/forever</small></div>
        ${!isPlus ? '<button class="btn btn-ghost btn-block" disabled>Current plan</button>' : d.ownPlan === 'plus' ? '<button class="btn btn-ghost btn-block" data-act="cancel-plan">Downgrade to Free</button>' : ''}</div>
      <div class="plan-box plus"><span class="badge badge-plus">Premium</span><h3 style="margin-top:.6rem">FreshTrack Plus</h3><div class="price">RM${d.price.toFixed(2)}<small>/month</small></div>
        ${isPlus ? `<button class="btn btn-plus btn-block" disabled>✨ ${d.planSource === 'household' ? 'Included via your household' : 'Current plan'}</button>` : '<button class="btn btn-plus btn-block" data-act="checkout">Upgrade now</button>'}</div>
    </div>
    <div class="card" style="max-width:860px;margin-bottom:1.5rem"><table class="cmp"><tr><th>Feature</th><th>Free</th><th>Plus</th></tr>
      ${rows.map(([f, a, b]) => `<tr><td>${f}</td><td>${a}</td><td><b>${b}</b></td></tr>`).join('')}</table></div>
    <div class="card" style="max-width:860px"><div class="card-head"><h2>🧾 Billing history</h2><span class="small muted">Demo payments — no real charges</span></div>
      ${d.payments.length ? `<table class="cmp"><tr><th>Date</th><th>Amount</th><th>Card</th><th>Status</th></tr>${d.payments.map((p) => `<tr><td>${esc(p.created_at.slice(0, 10))}</td><td>RM${p.amount.toFixed(2)}</td><td>•••• ${esc(p.card_last4)}</td><td><span class="badge s-fresh">Paid (demo)</span></td></tr>`).join('')}</table>`
        : '<p class="muted">No payments yet.</p>'}</div>`;
  if (q.get('checkout') && !isPlus) checkoutModal();
}

function checkoutModal() {
  if (S.me.plan === 'plus') return toast('You already have Plus ✨', 'ok');
  openModal('✨ Upgrade to FreshTrack Plus', `
    <div class="banner violet">🎓 <span><b>Demo checkout.</b> No real payment is made. Use the test card <b>4242 4242 4242 4242</b>, any future expiry date and any CVC.</span></div>
    <div class="log" style="justify-content:space-between;margin-bottom:1rem"><span class="n">FreshTrack Plus · monthly</span><b>RM5.90</b></div>
    <form data-form="checkout" autocomplete="off">
      <div class="field"><label>Name on card</label><input class="input" name="cardName" required value="${esc(S.me.name)}"></div>
      <div class="field"><label>Card number</label><input class="input" name="cardNumber" inputmode="numeric" required placeholder="4242 4242 4242 4242" maxlength="23"></div>
      <div class="row"><div class="field"><label>Expiry (MM/YY)</label><input class="input" name="expiry" required placeholder="12/29" maxlength="5"></div>
        <div class="field"><label>CVC</label><input class="input" name="cvc" inputmode="numeric" required placeholder="123" maxlength="4"></div></div>
      <button class="btn btn-plus btn-block btn-lg">Pay RM5.90 &amp; upgrade</button>
      <p class="small muted" style="text-align:center;margin-top:.6rem">Cancel anytime from Plans & billing.</p>
    </form>`);
}

// ----- settings -----
async function pageSettings(el) {
  const u = S.me;
  const isPlus = u.plan === 'plus';
  el.innerHTML = `<div class="grid g-2">
    <div class="stack">
      <form class="card" data-form="profile"><div class="card-head"><h2>👤 Profile & reminders</h2></div>
        <div class="field"><label>Name</label><input class="input" name="name" value="${esc(u.name)}" required maxlength="60"></div>
        <div class="field"><label>Email</label><input class="input" value="${esc(u.email)}" disabled></div>
        <div class="field"><label>Remind me before food expires</label><select class="input" name="remindDays">${[1, 2, 3, 4, 5, 7].map((n) => `<option value="${n}" ${u.remindDays === n ? 'selected' : ''}>${n} day${n > 1 ? 's' : ''} before</option>`).join('')}</select></div>
        <div class="field"><label>Diet preference ${isPlus ? '' : plusTag}</label><select class="input" name="diet" ${isPlus ? '' : 'disabled'}>
          ${DIETS.map(([k, l]) => `<option value="${k}" ${u.diet === k ? 'selected' : ''}>${k === 'any' ? 'No preference' : l}</option>`).join('')}</select>
          <span class="hint">Used to personalise recipes, "what to eat" picks and meal prep plans.</span></div>
        <div class="modal-foot" style="justify-content:flex-start"><button class="btn btn-primary">Save</button></div></form>
      <form class="card" data-form="password"><div class="card-head"><h2>🔒 Change password</h2></div>
        <div class="field"><label>Current password</label><input class="input" type="password" name="current" required autocomplete="current-password"></div>
        <div class="field"><label>New password</label><input class="input" type="password" name="next" required minlength="8" autocomplete="new-password"></div>
        <button class="btn btn-ghost">Update password</button></form>
      ${u.isDemo ? '<div class="card"><div class="card-head"><h2>🎓 Demo account</h2></div><p class="small muted">Put back the sample inventory, 8 weeks of history and the Free plan. Handy before a presentation.</p><button class="btn btn-danger" data-act="reset-demo">Reset demo data</button></div>' : ''}
    </div>
    <div class="stack">
      <form class="card" data-form="goals"><div class="card-head"><h2>🎯 Daily nutrition targets</h2></div>
        <div class="row">
          <div class="field"><label>Calories (kcal)</label><input class="input" type="number" name="calories" min="800" max="6000" value="${u.goals.calories}"></div>
          <div class="field"><label>Protein (g)</label><input class="input" type="number" name="protein" min="10" max="400" value="${u.goals.protein}"></div></div>
        <div class="row">
          <div class="field"><label>Carbs (g)</label><input class="input" type="number" name="carbs" min="20" max="800" value="${u.goals.carbs}"></div>
          <div class="field"><label>Fat (g)</label><input class="input" type="number" name="fat" min="10" max="300" value="${u.goals.fat}"></div>
          <div class="field"><label>Sugar (g)</label><input class="input" type="number" name="sugar" min="0" max="300" value="${u.goals.sugar}"></div></div>
        <button class="btn btn-primary">Save targets</button></form>
      <form class="card" data-form="calc"><div class="card-head"><h2>🧮 Not sure? Calculate my targets</h2></div>
        <p class="small muted">Uses the Mifflin-St Jeor equation. This is a general estimate, not medical advice.</p>
        <div class="row">
          <div class="field"><label>Sex</label><select class="input" name="sex"><option value="f">Female</option><option value="m">Male</option></select></div>
          <div class="field"><label>Age</label><input class="input" type="number" name="age" min="13" max="100" value="21" required></div></div>
        <div class="row">
          <div class="field"><label>Weight (kg)</label><input class="input" type="number" name="weight" min="30" max="250" value="60" required></div>
          <div class="field"><label>Height (cm)</label><input class="input" type="number" name="height" min="120" max="230" value="165" required></div></div>
        <div class="row">
          <div class="field"><label>Activity</label><select class="input" name="act"><option value="1.2">Mostly sitting</option><option value="1.375" selected>Light (1–3×/week)</option><option value="1.55">Moderate (3–5×/week)</option><option value="1.725">Very active</option></select></div>
          <div class="field"><label>Goal</label><select class="input" name="goal"><option value="-400">Lose weight</option><option value="0" selected>Maintain</option><option value="300">Build muscle</option></select></div></div>
        <button class="btn btn-soft">Calculate & apply</button></form>
    </div></div>`;
}

// ---------------- click actions ----------------
const ACT = {
  'close-modal': closeModal,
  'toggle-nav': () => $('#shell').classList.toggle('nav-open'),
  'toggle-menu': () => {
    const slot = $('#menuSlot');
    if (slot.innerHTML) { slot.innerHTML = ''; return; }
    slot.innerHTML = `<div class="menu"><div class="who"><b>${esc(S.me.name)}</b><div class="muted">${esc(S.me.email)}</div>
      <span class="badge ${S.me.plan === 'plus' ? 'badge-plus' : 'badge-free'}" style="margin-top:.3rem">${S.me.plan === 'plus' ? '✨ Plus' : 'Free'}</span></div>
      <a href="#/settings">⚙️ Settings</a><a href="#/plans">⭐ Plans & billing</a><a href="/">🌐 FreshTrack website</a><button data-act="logout">↩ Log out</button></div>`;
  },
  demo: (ds, btn) => run(async () => {
    btn.disabled = true;
    S.me = (await api('POST', '/api/auth/demo')).user;
    toast('Welcome to the FreshTrack demo! 🥬', 'ok');
    go('/dashboard');
  }).finally(() => (btn.disabled = false)),
  logout: () => run(async () => { await api('POST', '/api/auth/logout'); S.me = null; S.catalog = null; location.href = '/'; }),
  checkout: () => checkoutModal(),
  'add-item': () => run(async () => {
    if (S.me.limits.items) {
      const { items } = await api('GET', '/api/items');
      if (items.length >= S.me.limits.items) return upgradeModal(`Free plan holds up to ${S.me.limits.items} items.`);
    }
    await itemModal();
  }),
  'quick-pick': (ds) => { const f = $('form[data-form="item"]'); const m = S.catalog.items.find((i) => i.key === ds.k); f.name.value = m.name; f.qty.value = 1; autofillItem(f); f.qty.focus(); },
  'edit-item': (ds) => run(async () => itemModal(await findItem(ds.id))),
  'delete-item': (ds) => run(async () => { if (!confirm('Delete this item? (Use "Waste" instead if you threw it away.)')) return; await api('DELETE', '/api/items/' + ds.id); closeModal(); toast('Item deleted'); refresh(); }),
  use: (ds) => run(async () => { const it = await findItem(ds.id); if (it) useModal(it, 'use'); else toast('That item is no longer in your inventory'); }),
  waste: (ds) => run(async () => { const it = await findItem(ds.id); if (it) useModal(it, 'waste'); else toast('That item is no longer in your inventory'); }),
  'inv-status': (ds) => { S.inv.status = ds.s; renderInvList(); },
  'enable-notif': () => Notification.requestPermission().then((p) => { toast(p === 'granted' ? 'Browser notifications on 🔔' : 'Notifications were not allowed', p === 'granted' ? 'ok' : 'warn'); refresh(); }),
  'read-all': () => run(async () => { await api('POST', '/api/notifications/read', {}); refresh(); }),
  diet: (ds) => { if (ds.k !== 'any' && S.me.plan !== 'plus') return upgradeModal('Personalised recipe filters are a Plus feature.'); S.recipeDiet = ds.k; refresh(); },
  'view-recipe': (ds) => run(() => recipeModal(ds.id)),
  cook: (ds) => cookModal(ds.id, { planId: ds.plan }),
  'shop-add': (ds) => run(async () => { const r = await api('POST', '/api/shopping', { name: ds.name, catalogKey: ds.k }); toast(`Added ${ds.name} to your shopping list`, 'ok'); if (r.warning) toast(r.warning, 'warn'); if (parseHash().path === '/shopping') refresh(); }),
  'shop-toggle': (ds) => run(async () => { await api('POST', `/api/shopping/${ds.id}/toggle`); refresh(); }),
  'shop-del': (ds) => run(async () => { await api('DELETE', '/api/shopping/' + ds.id); refresh(); }),
  'shop-clear': () => run(async () => { await api('POST', '/api/shopping/clear-done'); refresh(); }),
  'shop-buy': (ds) => run(async () => { const r = await api('POST', `/api/shopping/${ds.id}/purchase`); toast(`${r.item.name} added to inventory · expires ${fmtDate(r.item.expiry_date)}`, 'ok'); refresh(); }),
  'nut-day': (ds) => { S.nutDate = addDays(S.nutDate, Number(ds.n)); refresh(); },
  'log-food': () => run(logFoodModal),
  'log-tab': (ds, btn) => { btn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn)); $('#logCat').hidden = ds.t !== 'cat'; $('#logMan').hidden = ds.t !== 'man'; },
  'del-log': (ds) => run(async () => { await api('DELETE', '/api/nutrition/log/' + ds.id); refresh(); }),
  'plan-week': (ds) => { S.planStart = addDays(S.planStart, Number(ds.n)); refresh(); },
  'plan-generate': (ds, btn) => run(async () => { btn.disabled = true; btn.textContent = 'Planning…'; const d = await api('POST', '/api/mealplan/generate', { start: S.planStart }); renderPlan($('#view'), d); toast('Your week is planned around your expiring food 🍱', 'ok'); }),
  'plan-shop': () => run(async () => { const r = await api('POST', '/api/mealplan/to-shopping', { start: S.planStart }); toast(r.added ? `Added ${r.added} item(s) to your shopping list` : 'Everything is already on your list', 'ok'); }),
  slot: (ds) => run(() => slotModal(ds)),
  'slot-done': (ds) => run(async () => { await api('POST', `/api/mealplan/${ds.id}/done`); closeModal(); refresh(); }),
  'slot-del': (ds) => run(async () => { await api('DELETE', '/api/mealplan/' + ds.id); closeModal(); refresh(); }),
  'copy-code': (ds) => navigator.clipboard?.writeText(ds.code).then(() => toast('Invite code copied', 'ok'), () => toast(ds.code)),
  'rename-house': () => { const n = prompt('Household name'); if (n) run(async () => { await api('PUT', '/api/household', { name: n }); refresh(); }); },
  'remove-member': (ds) => { if (confirm('Remove this member from your household?')) run(async () => { await api('DELETE', '/api/household/members/' + ds.id); toast('Member removed'); refresh(); }); },
  'leave-house': () => { if (confirm('Leave this household? You will start a new, empty household.')) run(async () => { await api('POST', '/api/household/leave'); S.me = (await api('GET', '/api/me')).user; toast('You left the household'); refresh(); }); },
  'cancel-plan': () => { if (confirm('Downgrade to the Free plan? Your data is kept.')) run(async () => { S.me = (await api('POST', '/api/billing/cancel')).user; toast('You are now on the Free plan'); render(); }); },
  'reset-demo': () => { if (confirm('Reset all demo data?')) run(async () => { await api('POST', '/api/demo/reset'); S.me = (await api('GET', '/api/me')).user; S.recipeDiet = 'any'; toast('Demo data reset ✨', 'ok'); go('/dashboard'); }); },
};
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!e.target.closest('[data-act="toggle-menu"]') && !e.target.closest('.menu') && $('#menuSlot')) $('#menuSlot').innerHTML = '';
  if (!t || !ACT[t.dataset.act]) return;
  if (t.type === 'checkbox') { ACT[t.dataset.act](t.dataset, t, e); return; }
  e.preventDefault();
  ACT[t.dataset.act](t.dataset, t, e);
});

// ---------------- form submissions ----------------
const formData = (f) => Object.fromEntries(new FormData(f).entries());
const FORMS = {
  login: async (v) => { S.me = (await api('POST', '/api/auth/login', v)).user; go('/dashboard'); },
  register: async (v) => {
    S.me = (await api('POST', '/api/auth/register', v)).user;
    toast('Account created — welcome to FreshTrack! 🥬', 'ok');
    go(v.plan === 'plus' ? '/plans?checkout=1' : '/dashboard');
  },
  item: async (v, f) => {
    const body = { ...v };
    if (body.price === '') delete body.price;
    if (f.dataset.id) { await api('PUT', '/api/items/' + f.dataset.id, body); toast('Item updated', 'ok'); }
    else { const r = await api('POST', '/api/items', body); toast(`${r.item.name} added · ${daysText(r.item.daysLeft).toLowerCase()}`, 'ok'); }
    closeModal(); refresh();
  },
  use: async (v, f) => { const r = await api('POST', `/api/items/${f.dataset.id}/use`, v); closeModal(); toast(`Nice! ${RM(r.value)} of food used, not wasted ✅`, 'ok'); refresh(); },
  waste: async (v, f) => { await api('POST', `/api/items/${f.dataset.id}/waste`, v); closeModal(); toast('Logged. FreshTrack will use this to improve your shopping tips.'); refresh(); },
  cook: async (v, f) => {
    const r = await api('POST', `/api/recipes/${f.dataset.id}/cook`, { deduct: !!v.deduct, mealType: v.mealType, servingsEaten: Number(v.servingsEaten) });
    if (f.dataset.plan) await api('POST', `/api/mealplan/${f.dataset.plan}/done`).catch(() => {});
    $('#modalRoot .modal-body').innerHTML = `<div class="success"><div class="big">🎉</div><h2>Delicious!</h2>
      ${r.used.length ? `<p>You rescued <b>${RM(r.rescuedValue)}</b> of food from going to waste.</p><div class="stack" style="gap:.3rem;text-align:left">${r.used.map((u) => `<div class="log"><span class="n">${esc(u.name)}</span><span class="k">−${+u.qty} ${esc(u.unit)} · ${u.remaining ? `${+u.remaining} left` : 'finished'}</span></div>`).join('')}</div>` : '<p>No inventory changes.</p>'}
      ${r.logged ? '<p class="small muted" style="margin-top:1rem">Meal logged to your nutrition diary.</p>' : ''}
      <button class="btn btn-primary" data-act="close-modal" style="margin-top:1rem">Done</button></div>`;
    refresh();
  },
  shop: async (v, f) => { const r = await api('POST', '/api/shopping', v); f.reset(); if (r.warning) toast(r.warning, 'warn'); refresh(); },
  'log-cat': async (v) => { await api('POST', '/api/nutrition/log', { ...v, date: S.nutDate || todayStr() }); closeModal(); toast('Food logged', 'ok'); refresh(); },
  'log-man': async (v) => { await api('POST', '/api/nutrition/log', { ...v, date: S.nutDate || todayStr() }); closeModal(); toast('Food logged', 'ok'); refresh(); },
  slot: async (v, f) => { await api('PUT', '/api/mealplan', { date: f.dataset.date, mealType: f.dataset.m, recipeId: v.recipeId }); closeModal(); refresh(); },
  join: async (v) => { const r = await api('POST', '/api/household/join', v); S.me = (await api('GET', '/api/me')).user; toast(`You joined ${r.household} 🏠`, 'ok'); render(); },
  checkout: async (v) => {
    S.me = (await api('POST', '/api/billing/upgrade', v)).user;
    $('#modalRoot .modal-body').innerHTML = `<div class="success"><div class="big">✨</div><h2>Welcome to FreshTrack Plus!</h2>
      <p class="muted">Unlimited inventory, advanced analytics, personalised recipes, meal prep and household sharing are now unlocked.</p>
      <button class="btn btn-plus" data-act="close-modal">Start exploring</button></div>`;
    const { path } = parseHash();
    if ($('#shell')) { updateShell(path); refresh(); }
  },
  profile: async (v) => { S.me = (await api('PUT', '/api/me', { name: v.name, remindDays: Number(v.remindDays), diet: v.diet })).user; toast('Settings saved', 'ok'); updateShell('/settings'); refreshUnread(); },
  goals: async (v) => { S.me = (await api('PUT', '/api/me', { goals: v })).user; toast('Targets saved', 'ok'); },
  password: async (v, f) => { await api('PUT', '/api/me/password', v); f.reset(); toast('Password updated', 'ok'); },
  calc: async (v) => {
    const bmr = 10 * v.weight + 6.25 * v.height - 5 * v.age + (v.sex === 'm' ? 5 : -161);
    const cal = Math.round((bmr * Number(v.act) + Number(v.goal)) / 10) * 10;
    const protein = Math.round(v.weight * (Number(v.goal) > 0 ? 1.8 : 1.4));
    const fat = Math.round((cal * 0.28) / 9);
    const carbs = Math.max(20, Math.round((cal - protein * 4 - fat * 9) / 4));
    const sugar = Math.round((cal * 0.1) / 4);
    S.me = (await api('PUT', '/api/me', { goals: { calories: Math.max(1200, cal), protein, carbs, fat, sugar } })).user;
    toast(`Targets set: ${Math.max(1200, cal)} kcal, ${protein} g protein, max ${sugar} g sugar`, 'ok');
    refresh();
  },
};
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f || !FORMS[f.dataset.form]) return;
  e.preventDefault();
  const btn = f.querySelector('button:not([type=button])');
  if (btn) btn.disabled = true;
  try {
    await FORMS[f.dataset.form](formData(f), f);
  } catch (err) {
    if (!err.handled) {
      const box = $('#authErr');
      if (box && (f.dataset.form === 'login' || f.dataset.form === 'register')) box.innerHTML = `<div class="error-box">${esc(err.message)}</div>`;
      else toast(err.message, 'err');
    }
  } finally {
    if (btn && document.contains(btn)) btn.disabled = false;
  }
});

// ---------------- boot ----------------
(async () => {
  try { S.me = (await api('GET', '/api/me')).user; } catch {}
  if (!S.me && !['/login', '/register'].includes(parseHash().path)) { location.hash = '/login'; return; }
  render();
})();
