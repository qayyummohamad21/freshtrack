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
const plusTag = ''; // FreshTrack is free: no premium badges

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

// ---------------- router ----------------
const NAV = [
  { group: 'Kitchen' },
  { path: '/dashboard', label: 'Dashboard', ico: '🏠' },
  { path: '/scan', label: 'Scan QR', ico: '📷' },
  { path: '/inventory', label: 'Inventory', ico: '📦' },
  { path: '/alerts', label: 'Alerts', ico: '🔔', badge: true },
  { path: '/recipes', label: 'Recipes', ico: '🍳' },
  { path: '/shopping', label: 'Shopping list', ico: '🛒' },
  { group: 'Health' },
  { path: '/nutrition', label: 'Nutrition', ico: '🥗' },
  { path: '/mealprep', label: 'Meal prep', ico: '🍱' },
  { group: 'Insights' },
  { path: '/analytics', label: 'Waste analytics', ico: '📊' },
  { path: '/household', label: 'Household', ico: '👨‍👩‍👧' },
  { group: 'Account' },
  { path: '/shop', label: 'Shop containers', ico: '🛍️' },
  { path: '/settings', label: 'Settings', ico: '⚙️' },
];
const PAGES = {
  '/dashboard': ['Dashboard', pageDashboard], '/scan': ['Scan QR', pageScan],
  '/inventory': ['Inventory', pageInventory], '/alerts': ['Alerts', pageAlerts],
  '/recipes': ['Recipes', pageRecipes], '/shopping': ['Shopping list', pageShopping], '/nutrition': ['Nutrition', pageNutrition],
  '/mealprep': ['Meal prep planner', pageMealPrep], '/analytics': ['Food waste analytics', pageAnalytics], '/household': ['Household', pageHousehold],
  '/shop': ['Shop containers', pageShop], '/settings': ['Settings', pageSettings],
};
// Static pages + the container page (#/c/<code>), which a scanned QR opens
function resolvePage(path) {
  if (path.startsWith('/c/') && path.length > 3) { const code = decodeURIComponent(path.slice(3)); return ['Container', (el) => pageContainer(el, code)]; }
  if (path === '/inventory/other') return ['Not in a container', pageOtherFood];
  return PAGES[path];
}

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
  stopScan();
  if (path === '/login' || path === '/register') {
    if (S.me) return go('/dashboard');
    return renderAuth(path === '/register' ? 'register' : 'login', q);
  }
  if (!S.me) {
    try { S.me = (await api('GET', '/api/me')).user; } catch {
      if (path.startsWith('/c/')) sessionStorage.setItem('ft_after', path); // come back to the scanned container after login
      return go('/login');
    }
  }
  if (path === '/containers') return go('/inventory'); // old link: containers now live in Inventory
  const page = resolvePage(path);
  if (!page) return go('/dashboard');
  if (!$('#shell')) renderShell();
  updateShell(path);
  const [title, fn] = page;
  $('#pageTitle').textContent = title;
  document.title = `${title} · FreshTrack`;
  const view = $('#view');
  view.innerHTML = '<div class="empty">Loading…</div>';
  $('#shell').classList.remove('nav-open');
  window.scrollTo(0, 0);
  await run(() => fn(view, q));
}
const refresh = () => { const { path, q } = parseHash(); const p = resolvePage(path); if (p) run(() => p[1]($('#view'), q)); refreshUnread(); };
const afterLogin = () => { const next = sessionStorage.getItem('ft_after'); sessionStorage.removeItem('ft_after'); go(next || '/dashboard'); };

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
        <a class="btn btn-soft btn-sm add-btn" href="#/scan">📷 <span>Scan QR</span></a>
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
    `<a href="#${n.path}" class="${path === n.path || (n.path === '/inventory' && (path.startsWith('/c/') || path.startsWith('/inventory/'))) ? 'active' : ''}"><span class="ico">${n.ico}</span>${n.label}
      ${n.badge && S.unread ? `<span class="pill">${S.unread}</span>` : ''}</a>`).join('');
  $('#planCard').innerHTML = `<div class="plan-card"><span class="badge badge-free">📦 Smart containers</span><p>Every container has its own QR code. Scan it to see and track what's inside.</p><a class="btn btn-primary btn-sm btn-block" href="#/shop">Shop container sets</a></div>`;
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
      <div class="meta">${daysText(it.daysLeft)} · ${esc(+it.qty)} ${esc(it.unit)}${compact ? '' : ` · ${esc(it.storage)} · ${RM(it.price)}`}${it.container_name ? ` · <a class="ctag" href="#/c/${encodeURIComponent(it.container_code)}">📦 ${esc(it.container_name)}</a>` : ''}</div></div>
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
  const [d, box] = await Promise.all([api('GET', '/api/dashboard'), api('GET', '/api/containers')]);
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
      <div class="card stat"><span class="label">📦 Items tracked</span><span class="value">${d.stats.total}</span><span class="small muted">${box.stats.inUse} in QR containers</span></div>
      <div class="card stat orange"><span class="label">🔥 Use within 2 days</span><span class="value">${d.stats.useNow}</span><span class="small muted">${d.stats.soon} more expire this week</span></div>
      <div class="card stat red"><span class="label">⚠️ Expired</span><span class="value">${d.stats.expired}</span><span class="small muted">Check and update them</span></div>
      <div class="card stat"><span class="label">💸 Value at risk</span><span class="value">${RM(d.stats.valueAtRisk)}</span><span class="small muted">Food expiring soon</span></div>
    </div>
    <div class="card container-strip"><span class="strip-emoji">📦</span><div style="flex:1;min-width:200px"><b>Smart containers: ${box.stats.inUse} of ${box.stats.total} in use</b>
      <div class="small muted">${box.stats.total ? `${box.stats.empty} empty and ready to fill. Scan a container to add or check food.` : 'Scan the QR on a FreshTrack container to activate it.'}</div></div>
      <a class="btn btn-primary btn-sm" href="#/scan">📷 Scan QR</a><a class="btn btn-ghost btn-sm" href="#/inventory">Open inventory</a></div>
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

// ----- inventory: organised by QR container -----
// Every container is a card (most urgent food first). Click a card to see or add the food inside.
// Food that is not in a container lives in one extra card: "Not in a container".
async function pageInventory(el) {
  const [box, inv] = await Promise.all([api('GET', '/api/containers'), api('GET', '/api/items')]);
  S.items = inv.items;
  S.boxes = box.containers;
  const other = inv.items.filter((i) => !i.container_id); // already ranked by priority
  const attention = (st) => ['expired', 'today', 'urgent'].includes(st);
  el.innerHTML = `
    <div class="grid g-4" style="margin-bottom:1.1rem">
      <div class="card stat"><span class="label">📦 Containers</span><span class="value">${box.stats.total}</span><span class="small muted">${box.stats.inUse} in use · ${box.stats.empty} empty</span></div>
      <div class="card stat orange"><span class="label">🔥 Use within 2 days</span><span class="value">${inv.items.filter((i) => ['today', 'urgent'].includes(i.status)).length}</span><span class="small muted">in containers and outside</span></div>
      <div class="card stat red"><span class="label">⚠️ Expired</span><span class="value">${inv.items.filter((i) => i.status === 'expired').length}</span><span class="small muted">check and update them</span></div>
      <div class="card stat"><span class="label">🧺 Not in a container</span><span class="value">${other.length}</span><span class="small muted">eggs, rice, bottles…</span></div>
    </div>
    <div class="toolbar">
      <input class="input" placeholder="🔍 Search container or food…" data-inv="q" value="${esc(S.inv.q)}" style="flex:1;min-width:180px">
      <a class="btn btn-soft" href="#/scan">📷 Scan QR</a>
      <button class="btn btn-primary" data-act="add-item">＋ Add food</button>
    </div>
    <div class="chips" style="margin-bottom:.8rem" id="invChips"></div>
    <p class="small muted">Sorted by <b>priority</b>: the container with the food closest to expiring comes first. Tap a container to see what's inside or to add food.</p>
    <div class="boxes" id="invList"></div>
    <div class="toolbar" style="margin-top:1.2rem">
      <button class="btn btn-ghost btn-sm" data-act="print-labels" data-ids="all">🖨 Print all QR labels</button>
      <button class="btn btn-ghost btn-sm" data-act="add-stickers">＋ Add QR stickers</button>
      <a class="btn btn-ghost btn-sm" href="#/shop">🛒 Get more containers</a>
      <a class="btn btn-ghost btn-sm" href="/samples.html" target="_blank">Sample QR stickers for demos</a>
    </div>`;
  S.invOther = other;
  S.invAttention = attention;
  renderInvList();
}

function renderInvList() {
  const f = S.inv, q = f.q.toLowerCase().trim();
  const other = S.invOther || [];
  // build cards: one per container + the "not in a container" card
  const cards = S.boxes.map((c) => ({ kind: 'box', c, it: c.item, status: c.item ? c.item.status : 'empty', days: c.item ? c.item.daysLeft : Infinity, price: c.item ? c.item.price : 0,
    text: `${c.name} ${c.code} ${c.item ? c.item.name : ''}`.toLowerCase() }));
  const top = other[0];
  cards.push({ kind: 'other', items: other, status: top ? top.status : 'empty', days: top ? top.daysLeft : Infinity, price: top ? top.price : 0,
    text: `not in a container other ${other.map((i) => i.name).join(' ')}`.toLowerCase() });
  // priority: soonest expiry first, then more valuable; empty containers last
  cards.sort((a, b) => a.days - b.days || b.price - a.price || (a.kind === 'other') - (b.kind === 'other'));
  let rank = 0;
  cards.forEach((k) => { if (k.days !== Infinity) k.rank = ++rank; });

  const groups = { all: () => true, attention: (k) => ['expired', 'today', 'urgent'].includes(k.status), soon: (k) => k.status === 'soon', fresh: (k) => k.status === 'fresh', empty: (k) => k.kind === 'box' && !k.it };
  const labels = { all: 'All', attention: '🔥 Needs attention', soon: 'Use soon', fresh: 'Fresh', empty: 'Empty containers' };
  $('#invChips').innerHTML = Object.keys(groups).map((g) => `<button class="chip ${f.status === g ? 'active' : ''}" data-act="inv-status" data-s="${g}">${labels[g]} <span class="muted">${cards.filter(groups[g] || groups.all).length}</span></button>`).join('');
  const list = cards.filter((k) => (groups[f.status] || groups.all)(k) && (!q || k.text.includes(q)));

  $('#invList').innerHTML = list.length ? list.map((k) => {
    if (k.kind === 'other') {
      const items = k.items;
      return `<a class="box other st-${k.status}" href="#/inventory/other">
        <div class="box-top"><b>${k.rank ? `<span class="rank-chip">#${k.rank}</span> ` : ''}🧺 Not in a container</b></div>
        ${items.length ? `<div class="box-food"><span class="emo">${items[0].emoji}</span><div><div class="nm">${esc(items[0].name)}</div><div class="small muted">${daysText(items[0].daysLeft)}</div></div></div>${badge(items[0].status)}
          <div class="small muted">${items.slice(1, 4).map((i) => esc(i.name.split(' (')[0])).join(' · ')}${items.length > 4 ? ` · +${items.length - 4} more` : ''}</div>`
          : '<div class="box-food empty-box"><span class="emo">＋</span><div class="small muted">Eggs, rice, bottles and other food without a QR container</div></div>'}
        <div class="box-foot small muted">${items.length} item${items.length === 1 ? '' : 's'} · tap to see all and add food</div></a>`;
    }
    const c = k.c;
    return `<a class="box st-${k.status}" href="#/c/${encodeURIComponent(c.code)}">
      <div class="box-top"><b>${k.rank ? `<span class="rank-chip">#${k.rank}</span> ` : ''}${esc(c.name)}</b><span class="small muted">${esc(c.size)}</span></div>
      ${c.item ? `<div class="box-food"><span class="emo">${c.item.emoji}</span><div><div class="nm">${esc(c.item.name)}</div><div class="small muted">${daysText(c.item.daysLeft)} · ${esc(+c.item.qty)} ${esc(c.item.unit)}</div></div></div>${badge(c.item.status)}`
        : '<div class="box-food empty-box"><span class="emo">＋</span><div class="small muted">Empty — tap to add food</div></div>'}
      <div class="box-foot small muted">${LOC_ICON[c.location] || ''} ${esc(c.location)} · ${esc(c.code)}</div></a>`;
  }).join('') : `<div class="card empty" style="grid-column:1/-1"><div class="big">🔍</div><p>Nothing matches your search or filter.</p></div>`;
  if (!S.boxes.length) {
    $('#invList').insertAdjacentHTML('afterbegin', `<div class="card empty" style="grid-column:1/-1"><div class="big">📦</div><p>You have no QR containers yet. Scan the QR on a new FreshTrack container to activate it, or get a set from the shop.</p>
      <div style="display:flex;gap:.5rem;justify-content:center"><a class="btn btn-primary" href="#/scan">📷 Scan QR</a><a class="btn btn-soft" href="#/shop">🛒 Shop containers</a></div></div>`);
  }
}

// Food that is not inside a QR container
async function pageOtherFood(el) {
  const d = await api('GET', '/api/items');
  S.items = d.items;
  const other = d.items.filter((i) => !i.container_id);
  el.innerHTML = `
    <div class="toolbar"><a class="btn btn-ghost btn-sm" href="#/inventory">← Inventory</a><span style="flex:1"></span>
      <button class="btn btn-primary" data-act="add-other">＋ Add food (not in a container)</button></div>
    <p class="muted">Food you keep outside the QR containers, such as eggs in the tray, rice in its bag or milk in its bottle. It still gets reminders, recipe suggestions and waste tracking. To move something into a container, tap ✎ and choose a container.</p>
    <div class="items">${other.length ? other.map((i) => itemRow(i)).join('')
      : '<div class="card empty"><div class="big">🧺</div><p>Nothing here. Everything is in a container!</p></div>'}</div>`;
}

// "+ Add food": first choose where the food is going
async function addFoodPicker() {
  const { containers } = await api('GET', '/api/containers');
  const empty = containers.filter((c) => !c.item);
  const full = containers.filter((c) => c.item);
  openModal('Where is this food going?', `
    <p class="small muted">One food per container. Pick an empty container, or keep the food outside a container.</p>
    ${empty.length ? `<div class="pick-grid">${empty.map((c) => `<button class="pick" data-act="pick-box" data-code="${esc(c.code)}"><span class="pe">📦</span><b>${esc(c.name)}</b><span class="small muted">${esc(c.size)} · ${LOC_ICON[c.location] || ''} ${esc(c.location)}</span></button>`).join('')}</div>`
      : `<div class="banner">📦 <span>All your containers are full. Use or empty one first, add QR stickers, or keep this food outside a container.</span></div>`}
    <button class="pick wide" data-act="add-other"><span class="pe">🧺</span><div style="text-align:left"><b>Not in a container</b><div class="small muted">Eggs in the tray, rice in its bag, milk bottle…</div></div></button>
    ${full.length ? `<details style="margin-top:1rem;padding:.6rem .9rem"><summary class="small">Full containers (${full.length})</summary>
      ${full.map((c) => `<div class="log"><span>📦</span><span class="n">${esc(c.name)}</span><span class="k">holds ${esc(c.item.name)}</span></div>`).join('')}</details>` : ''}
    ${!containers.length ? '<p class="small muted" style="margin-top:1rem">No containers yet? <a href="#/scan">Scan a new container</a> or <a href="#/shop">get a set</a>.</p>' : ''}`);
}

document.addEventListener('input', (e) => {
  const k = e.target.dataset.inv;
  if (k) { S.inv[k] = e.target.value; renderInvList(); }
  const fk = e.target.form?.dataset.form;
  if (e.target.name === 'name' && (fk === 'item' || fk === 'container-item')) autofillItem(e.target.form);
  if (e.target.name === 'purchaseDate' && fk === 'item') autofillItem(e.target.form, true);
});

async function catalog() {
  if (!S.catalog) S.catalog = await api('GET', '/api/catalog');
  return S.catalog;
}

async function itemModal(item, opts = {}) {
  const c = await catalog();
  const boxes = (await api('GET', '/api/containers')).containers.filter((b) => !b.item || (item && b.id === item.container_id));
  const t = todayStr();
  const v = item || { name: '', qty: 1, unit: 'pcs', category: 'veg', storage: 'fridge', purchase_date: t, expiry_date: addDays(t, 7), price: '' };
  const quick = ['chicken', 'eggs', 'milk', 'spinach', 'tomato', 'banana', 'tofu', 'bread', 'fish', 'rice'];
  openModal(item ? 'Edit food item' : opts.noContainer ? 'Add food (not in a container)' : 'Add food item', `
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
        <div class="field" ${opts.noContainer ? 'hidden' : ''}><label>QR container</label><select class="input" name="containerId"><option value="">No container</option>${boxes.map((b) => `<option value="${b.id}" ${item && item.container_id === b.id ? 'selected' : ''}>📦 ${esc(b.name)} (${esc(b.size)})</option>`).join('')}</select></div>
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
  if (form.category) form.category.value = m.category;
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
  const isPlus = true;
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
  if (false) {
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
    <p class="small muted">Got an invite code from a family member? Join their household to share one inventory, shopping list and set of QR containers.</p>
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
      <p class="small muted">Share this code with family or housemates. They enter it on their Household page after signing up, then everyone can scan and fill the same containers.</p>
      <div style="display:flex;gap:.6rem;align-items:center;flex-wrap:wrap"><span class="code">${esc(d.household.inviteCode)}</span><button class="btn btn-soft btn-sm" data-act="copy-code" data-code="${esc(d.household.inviteCode)}">Copy</button></div></div>` : ''}
    ${members}</div><div class="stack">${join}</div></div>`;
}

// ----- smart QR containers -----
const LOCATIONS = ['fridge', 'freezer', 'pantry', 'counter'];
const LOC_ICON = { fridge: '🧊', freezer: '❄️', pantry: '🗄️', counter: '🍽️' };
const SIZES = ['500 ml', '750 ml', '1.0 L', '1.5 L', '2.0 L', 'Own container'];
const qrUrl = (code) => `${location.origin}/c/${code}`;
const qrSvg = (code, size = 120) => window.FreshQR ? FreshQR.svg(qrUrl(code), { size }) : '';
const codeFrom = (raw) => { const s = String(raw || '').trim(); const m = s.match(/\/c\/([A-Za-z0-9-]+)/); return (m ? m[1] : s).toUpperCase().replace(/\s+/g, ''); };
const locSelect = (name, value) => `<select class="input" name="${name}">${LOCATIONS.map((l) => `<option value="${l}" ${l === value ? 'selected' : ''}>${LOC_ICON[l]} ${l[0].toUpperCase() + l.slice(1)}</option>`).join('')}</select>`;
const sizeSelect = (value) => `<select class="input" name="size">${SIZES.map((s) => `<option ${s === value ? 'selected' : ''}>${s}</option>`).join('')}</select>`;

// Camera scanning (uses the browser's built-in BarcodeDetector where available)
const scanner = { stream: null, timer: null };
function stopScan() {
  clearInterval(scanner.timer); scanner.timer = null;
  if (scanner.stream) scanner.stream.getTracks().forEach((t) => t.stop());
  scanner.stream = null;
}
async function startScan() {
  const msg = $('#scanMsg');
  const fallback = 'This browser cannot scan inside the page. Open your phone\'s camera app and point it at the QR code (it opens FreshTrack directly), or type the code on the right.';
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) { msg.textContent = fallback; return; }
  try {
    const formats = await BarcodeDetector.getSupportedFormats();
    if (!formats.includes('qr_code')) { msg.textContent = fallback; return; }
    scanner.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch {
    msg.textContent = 'Camera permission was blocked. Allow camera access in your browser settings, or type the code instead.';
    return;
  }
  const video = $('#scanVideo');
  video.srcObject = scanner.stream;
  await video.play();
  $('#scanBox').classList.add('live');
  msg.textContent = 'Looking for a QR code…';
  const det = new BarcodeDetector({ formats: ['qr_code'] });
  scanner.timer = setInterval(async () => {
    try {
      const found = await det.detect(video);
      if (found.length) { stopScan(); if (navigator.vibrate) navigator.vibrate(80); go('/c/' + encodeURIComponent(codeFrom(found[0].rawValue))); }
    } catch {}
  }, 250);
}

async function pageScan(el) {
  el.innerHTML = `<div class="grid g-2">
    <div class="card"><div class="card-head"><h2>📷 Scan a container</h2></div>
      <p class="muted small">Point your camera at the QR code on a FreshTrack container. FreshTrack finds the container and shows what's inside.</p>
      <div class="scanner" id="scanBox"><video id="scanVideo" playsinline muted></video><div class="scan-frame"></div><div class="scan-idle">📦<span>Camera is off</span></div></div>
      <button class="btn btn-primary btn-block" data-act="scan-start" style="margin-top:1rem">Start camera</button>
      <p id="scanMsg" class="small muted" style="margin-top:.6rem"></p></div>
    <div class="stack">
      <form class="card" data-form="scan-code"><div class="card-head"><h2>⌨️ Or type the code</h2></div>
        <p class="small muted">The code is printed under every QR label, e.g. <b>FT-DEMOA</b>.</p>
        <div style="display:flex;gap:.5rem"><input class="input" name="code" required placeholder="FT-XXXXXX" maxlength="40" style="text-transform:uppercase"><button class="btn btn-primary">Open</button></div></form>
      <div class="card small"><b>💡 Tip:</b> you don't need to open the app first. Scanning a FreshTrack QR with your phone's normal camera app opens that container in FreshTrack straight away.</div>
      <a class="card mini-recipe" href="#/inventory" style="text-decoration:none"><span class="e">📦</span><div><b>Inventory</b><div class="small muted">See every container, what's inside, and print QR labels</div></div></a>
    </div></div>`;
}

async function pageContainer(el, code) {
  const d = await api('GET', '/api/containers/scan/' + encodeURIComponent(code));
  $('#pageTitle').textContent = d.container?.name || 'Container';
  const back = '<div class="toolbar"><a class="btn btn-ghost btn-sm" href="#/inventory">← Inventory</a><a class="btn btn-soft btn-sm" href="#/scan">📷 Scan another</a></div>';
  if (d.status === 'notfound') {
    el.innerHTML = `${back}<div class="card empty"><div class="big">❓</div><h2>Unknown QR code</h2><p>No FreshTrack container has the code <b>${esc(d.code)}</b>. Check the code and try again.</p></div>`;
    return;
  }
  if (d.status === 'other') {
    el.innerHTML = `${back}<div class="card empty"><div class="big">🔒</div><h2>This container belongs to another household</h2><p>Container <b>${esc(d.code)}</b> is registered to someone else. Ask them to invite you to their household to share it.</p></div>`;
    return;
  }
  if (d.status === 'unclaimed') {
    el.innerHTML = `${back}<div class="grid g-2"><div class="card"><div class="card-head"><h2>🎉 New container found</h2><span class="badge s-fresh">Not activated</span></div>
      <div style="display:flex;gap:1rem;align-items:center;margin-bottom:1rem"><div class="qr-box">${qrSvg(d.code, 96)}</div><div><b>${esc(d.code)}</b><div class="small muted">${esc(d.container.product || 'FreshTrack container')} · ${esc(d.container.size)}</div></div></div>
      <p class="small muted">Activate it to link it to your household. You only do this once.</p>
      <form data-form="claim" data-code="${esc(d.code)}">
        <div class="field"><label>Give it a name</label><input class="input" name="name" value="${esc(d.suggestedName)}" maxlength="30" required></div>
        <div class="row"><div class="field"><label>Size</label>${sizeSelect(d.container.size)}</div><div class="field"><label>Where will you keep it?</label>${locSelect('location', 'fridge')}</div></div>
        <button class="btn btn-primary btn-block">Activate container</button></form></div></div>`;
    return;
  }
  const c = d.container, it = c.item;
  const t = todayStr();
  const quick = ['chicken', 'fish', 'spinach', 'kangkung', 'tofu', 'minced_meat', 'prawns', 'yogurt'];
  const cat = await catalog();
  const history = d.history.length ? d.history.map((h) => `<div class="log"><span>${h.type === 'used' ? '✅' : '🗑'}</span><span class="n">${esc(h.name)}</span><span class="k">${h.type === 'used' ? 'used' : 'wasted'} · ${fmtDate(h.date)} · ${RM(h.value)}</span></div>`).join('') : '<p class="small muted">No history yet.</p>';
  el.innerHTML = `${back}<div class="grid g-main">
    <div class="stack">
      ${it ? `<div class="card container-hero st-${it.status}"><div class="card-head"><h2>Inside ${esc(c.name)}</h2>${badge(it.status)}</div>
          <div style="display:flex;gap:1rem;align-items:center"><span class="emo-xl">${it.emoji}</span><div>
            <div style="font-size:1.35rem;font-weight:800">${esc(it.name)}</div>
            <div class="muted">${esc(+it.qty)} ${esc(it.unit)} · ${LOC_ICON[it.storage] || ''} ${esc(it.storage)} · ${RM(it.price)}</div>
            <div style="margin-top:.3rem;font-weight:700;color:${['expired', 'today'].includes(it.status) ? 'var(--red-600)' : it.status === 'urgent' ? 'var(--orange-600)' : 'var(--green-700)'}">${daysText(it.daysLeft)} · expires ${fmtDate(it.expiry_date, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
            <div class="small muted">${esc(it.action)}</div></div></div>
          <div class="acts" style="display:flex;gap:.5rem;flex-wrap:wrap;margin-top:1.2rem">
            <button class="btn btn-primary" data-act="use" data-id="${it.id}">✓ Used it</button>
            <button class="btn btn-danger" data-act="waste" data-id="${it.id}">🗑 Wasted</button>
            <button class="btn btn-ghost" data-act="edit-item" data-id="${it.id}">✎ Edit</button>
            <a class="btn btn-ghost" href="#/recipes">🍳 Recipes</a>
            <button class="btn btn-ghost" data-act="container-empty" data-id="${c.id}">Take out of container</button></div>
          <p class="small muted" style="margin-top:1rem">One food per container. Use, waste or take this food out before adding something new.</p></div>`
      : `<div class="card"><div class="card-head"><h2>➕ Add food to ${esc(c.name)}</h2><span class="badge s-fresh">Empty</span></div>
          <div class="quick">${quick.map((k) => { const x = cat.items.find((i) => i.key === k); return `<button type="button" class="chip" data-act="quick-pick" data-k="${k}">${esc(x.name.split(' (')[0])}</button>`; }).join('')}</div>
          <form data-form="container-item" data-id="${c.id}">
            <div class="field"><label>Food name</label><input class="input" name="name" list="catList" required maxlength="60" placeholder="e.g. Chicken, Bayam, Leftover curry" autocomplete="off">
              <datalist id="catList">${cat.items.map((i) => `<option value="${esc(i.name)}">`).join('')}</datalist><span class="hint" id="autoHint"></span></div>
            <div class="row"><div class="field"><label>Quantity</label><input class="input" name="qty" type="number" min="0.01" step="any" value="1" required></div>
              <div class="field"><label>Unit</label><input class="input" name="unit" value="pack" maxlength="15"></div></div>
            <div class="row"><div class="field"><label>Expiry date</label><input class="input" type="date" name="expiryDate" value="${addDays(t, 3)}" min="${t}" required></div>
              <div class="field"><label>Storage location</label>${locSelect('storage', c.location)}</div></div>
            <input type="hidden" name="purchaseDate" value="${t}"><input type="hidden" name="category" value="other"><input type="hidden" name="price" value="">
            <button class="btn btn-primary btn-block btn-lg">Add to ${esc(c.name)}</button></form></div>`}
      <div class="card"><div class="card-head"><h2>🕑 History of this container</h2></div>${history}</div>
    </div>
    <div class="stack">
      <div class="card" style="text-align:center"><div class="qr-box" style="margin:0 auto .6rem">${qrSvg(c.code, 150)}</div>
        <div style="font-weight:800;font-size:1.2rem">${esc(c.name)}</div><div class="muted small">${esc(c.code)} · ${esc(c.size)} · ${LOC_ICON[c.location]} ${esc(c.location)}</div>
        <div style="display:flex;gap:.5rem;justify-content:center;margin-top:1rem;flex-wrap:wrap">
          <button class="btn btn-soft btn-sm" data-act="print-labels" data-ids="${c.id}">🖨 Print label</button>
          <button class="btn btn-ghost btn-sm" data-act="container-edit" data-id="${c.id}" data-name="${esc(c.name)}" data-size="${esc(c.size)}" data-loc="${c.location}">✎ Edit</button></div></div>
      <div class="card small muted">📦 ${esc(c.product || 'FreshTrack container')}${c.claimedAt ? ` · activated ${fmtDate(c.claimedAt.slice(0, 10))}` : ''}<br><button class="btn btn-ghost btn-sm" style="margin-top:.6rem" data-act="container-remove" data-id="${c.id}">Remove from my account</button></div>
    </div></div>`;
}

async function printLabels(ids) {
  const d = await api('GET', '/api/containers');
  const list = ids === 'all' ? d.containers : d.containers.filter((c) => String(c.id) === String(ids));
  if (!list.length) return toast('No containers to print');
  let area = $('#printArea');
  if (!area) { area = document.createElement('div'); area.id = 'printArea'; document.body.appendChild(area); }
  area.innerHTML = `<div class="labels">${list.map((c) => `<div class="label">${qrSvg(c.code, 150)}<b>${esc(c.name)}</b><span>${esc(c.code)} · ${esc(c.size)}</span><small>Scan with FreshTrack</small></div>`).join('')}</div>`;
  setTimeout(() => window.print(), 100);
}

// ----- shop: container sets -----
async function pageShop(el) {
  const d = await api('GET', '/api/shop');
  S.products = d.products;
  const pic = { starter: '🥡', family: '👨‍👩‍👧', mealprep: '🍱', single: '📦', stickers: '🏷️' };
  el.innerHTML = `
    <div class="card shop-hero"><div><h2>The FreshTrack app is free. Our smart QR containers make it effortless.</h2>
      <p class="muted" style="margin:0">Every container has its own QR code. Put food in, scan, and FreshTrack remembers what's inside and when to use it.</p></div><span class="shop-emoji">📦</span></div>
    <div class="products">${d.products.map((p) => `<div class="product ${p.id === 'family' ? 'featured' : ''}">
        ${p.tag ? `<span class="badge ${p.id === 'family' ? 'badge-plus' : 'badge-free'}">${esc(p.tag)}</span>` : ''}
        <div class="p-emoji">${pic[p.id] || '📦'}</div><h3>${esc(p.name)}</h3><p class="small muted">${esc(p.desc)}</p>
        <div class="p-price">RM${p.price.toFixed(2)}</div><div class="small muted">${p.containers} QR ${p.id === 'stickers' ? 'stickers' : `container${p.containers > 1 ? 's' : ''}`}</div>
        <button class="btn ${p.id === 'family' ? 'btn-primary' : 'btn-soft'} btn-block" data-act="order" data-id="${p.id}" style="margin-top:1rem">Order</button></div>`).join('')}</div>
    <div class="grid g-3" style="margin:1.2rem 0">
      <div class="card"><b>1. Order a set</b><p class="small muted" style="margin:.3rem 0 0">Containers arrive with a unique QR code on each lid.</p></div>
      <div class="card"><b>2. Scan to activate</b><p class="small muted" style="margin:.3rem 0 0">Scan each QR once to link it to your household.</p></div>
      <div class="card"><b>3. Fill, scan, track</b><p class="small muted" style="margin:.3rem 0 0">Add food when you fill a container. FreshTrack reminds you before it expires.</p></div>
    </div>
    <div class="card"><div class="card-head"><h2>🧾 Your orders</h2><span class="small muted">Demo orders — no real payment</span></div>
      ${d.orders.length ? `<table class="cmp"><tr><th>Date</th><th>Product</th><th>Containers</th><th>Total</th></tr>${d.orders.map((o) => `<tr><td>${esc(o.created_at.slice(0, 10))}</td><td>${esc(o.product_name)}${o.qty > 1 ? ` × ${o.qty}` : ''}</td><td>${o.containers}</td><td>RM${o.amount.toFixed(2)}</td></tr>`).join('')}</table>` : '<p class="muted">No orders yet.</p>'}</div>`;
}

function orderModal(id) {
  const p = S.products.find((x) => x.id === id);
  openModal(`🛒 Order ${esc(p.name)}`, `
    <div class="banner violet">🎓 <span><b>Demo checkout.</b> No real payment is made. Your containers are added to your account straight away so you can print their QR labels.</span></div>
    <form data-form="order" data-id="${p.id}">
      <div class="log" style="justify-content:space-between"><span class="n">${esc(p.name)} · ${esc(p.desc)}</span><b>RM${p.price.toFixed(2)}</b></div>
      <div class="row" style="margin-top:.8rem"><div class="field"><label>Quantity</label><select class="input" name="qty">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}">${n}</option>`).join('')}</select></div>
        <div class="field"><label>Payment method</label><select class="input" name="payment"><option value="fpx">FPX online banking</option><option value="ewallet">Touch 'n Go eWallet</option><option value="card">Credit / debit card</option></select></div></div>
      <div class="field"><label>Delivery address</label><textarea class="input" name="address" rows="2" required minlength="10" maxlength="200" placeholder="e.g. Kolej Seroja, UiTM Puncak Alam, 42300 Selangor"></textarea></div>
      <div class="log" style="justify-content:space-between"><span class="n">Delivery</span><b>Free</b></div>
      <button class="btn btn-primary btn-block btn-lg" style="margin-top:1rem">Place order</button>
    </form>`);
}

// ----- settings -----
async function pageSettings(el) {
  const u = S.me;
  const isPlus = true;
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
      </div>
      <a href="#/settings">⚙️ Settings</a><a href="#/inventory">📦 Inventory</a><a href="#/shop">🛍️ Shop containers</a><a href="/">🌐 FreshTrack website</a><button data-act="logout">↩ Log out</button></div>`;
  },
  demo: (ds, btn) => run(async () => {
    btn.disabled = true;
    S.me = (await api('POST', '/api/auth/demo')).user;
    toast('Welcome to the FreshTrack demo! 🥬', 'ok');
    afterLogin();
  }).finally(() => (btn.disabled = false)),
  logout: () => run(async () => { await api('POST', '/api/auth/logout'); S.me = null; S.catalog = null; location.href = '/'; }),
  checkout: () => go('/shop'),
  'scan-start': () => startScan(),
  order: (ds) => orderModal(ds.id),
  'print-labels': (ds) => run(() => printLabels(ds.ids)),
  'add-stickers': () => openModal('＋ Add QR stickers', `<p class="muted small">Creates new QR codes linked to your household. Print them and stick them on containers you already own.</p>
    <form data-form="stickers"><div class="row"><div class="field"><label>How many?</label><input class="input" type="number" name="count" min="1" max="20" value="4" required></div>
      <div class="field"><label>Container size</label>${sizeSelect('Own container')}</div><div class="field"><label>Location</label>${locSelect('location', 'fridge')}</div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary">Create QR codes</button></div></form>`),
  'container-empty': (ds) => { if (confirm('Take the food out of this container? It stays in your inventory.')) run(async () => { await api('POST', `/api/containers/${ds.id}/empty`, {}); toast('Container is now empty', 'ok'); refresh(); }); },
  'container-edit': (ds) => openModal('✎ Edit container', `<form data-form="container-edit" data-id="${ds.id}">
      <div class="field"><label>Name</label><input class="input" name="name" value="${esc(ds.name)}" maxlength="30" required></div>
      <div class="row"><div class="field"><label>Size</label>${sizeSelect(ds.size)}</div><div class="field"><label>Location</label>${locSelect('location', ds.loc)}</div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary">Save</button></div></form>`),
  'container-remove': (ds) => { if (confirm('Remove this container from your account? Any food inside stays in your inventory.')) run(async () => { await api('DELETE', '/api/containers/' + ds.id); toast('Container removed'); go('/inventory'); }); },
  'add-item': () => run(addFoodPicker),
  'pick-box': (ds) => { closeModal(); go('/c/' + encodeURIComponent(ds.code)); },
  'add-other': () => run(() => itemModal(null, { noContainer: true })),
  'quick-pick': (ds) => { const f = $('form[data-form="item"]') || $('form[data-form="container-item"]'); const m = S.catalog.items.find((i) => i.key === ds.k); f.name.value = m.name; f.qty.value = 1; autofillItem(f); f.qty.focus(); },
  'edit-item': (ds) => run(async () => itemModal(await findItem(ds.id))),
  'delete-item': (ds) => run(async () => { if (!confirm('Delete this item? (Use "Waste" instead if you threw it away.)')) return; await api('DELETE', '/api/items/' + ds.id); closeModal(); toast('Item deleted'); refresh(); }),
  use: (ds) => run(async () => { const it = await findItem(ds.id); if (it) useModal(it, 'use'); else toast('That item is no longer in your inventory'); }),
  waste: (ds) => run(async () => { const it = await findItem(ds.id); if (it) useModal(it, 'waste'); else toast('That item is no longer in your inventory'); }),
  'inv-status': (ds) => { S.inv.status = ds.s; renderInvList(); },
  'enable-notif': () => Notification.requestPermission().then((p) => { toast(p === 'granted' ? 'Browser notifications on 🔔' : 'Notifications were not allowed', p === 'granted' ? 'ok' : 'warn'); refresh(); }),
  'read-all': () => run(async () => { await api('POST', '/api/notifications/read', {}); refresh(); }),
  diet: (ds) => { S.recipeDiet = ds.k; refresh(); },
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
  login: async (v) => { S.me = (await api('POST', '/api/auth/login', v)).user; afterLogin(); },
  register: async (v) => {
    S.me = (await api('POST', '/api/auth/register', v)).user;
    toast('Account created — welcome to FreshTrack! 🥬', 'ok');
    afterLogin();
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
  'scan-code': async (v) => { go('/c/' + encodeURIComponent(codeFrom(v.code))); },
  claim: async (v, f) => { const r = await api('POST', `/api/containers/scan/${encodeURIComponent(f.dataset.code)}/claim`, v); toast(`${r.container.name} is activated 🎉`, 'ok'); refresh(); },
  'container-item': async (v, f) => {
    const body = { ...v }; if (body.price === '') delete body.price; if (body.category === 'other') delete body.category;
    const r = await api('POST', `/api/containers/${f.dataset.id}/item`, body);
    toast(`${r.item.name} added to ${r.item.container_name} · ${daysText(r.item.daysLeft).toLowerCase()}`, 'ok'); refresh();
  },
  'container-edit': async (v, f) => { await api('PUT', '/api/containers/' + f.dataset.id, v); closeModal(); toast('Container updated', 'ok'); refresh(); },
  stickers: async (v) => { const r = await api('POST', '/api/containers', v); closeModal(); toast(`${r.created} QR code(s) created — print their labels`, 'ok'); go('/inventory'); refresh(); },
  order: async (v, f) => {
    const r = await api('POST', '/api/shop/order', { ...v, productId: f.dataset.id });
    $('#modalRoot .modal-body').innerHTML = `<div class="success"><div class="big">📦</div><h2>Order placed!</h2>
      <p class="muted">${esc(r.product)}${r.qty > 1 ? ` × ${r.qty}` : ''} · RM${r.amount.toFixed(2)}. <b>${r.containers}</b> new QR container${r.containers > 1 ? 's were' : ' was'} added to your account.</p>
      <div style="display:flex;gap:.5rem;justify-content:center"><button class="btn btn-ghost" data-act="close-modal">Close</button><a class="btn btn-primary" href="#/inventory">See my containers</a></div></div>`;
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
  const start = parseHash().path;
  if (!S.me && !['/login', '/register'].includes(start)) {
    if (start.startsWith('/c/')) sessionStorage.setItem('ft_after', start); // scanned a QR while logged out
    location.hash = '/login'; return;
  }
  render();
})();
