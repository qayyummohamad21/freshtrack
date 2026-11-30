// Core FreshTrack business logic: dates, priority ranking, recipe matching, analytics
const { db } = require('./db');
const { CATEGORIES, CATALOG_BY_KEY, RECIPES, EMOJI } = require('./seed-data');

// FreshTrack is free: every feature is unlocked. Revenue comes from QR container sets.
const FREE_ITEM_LIMIT = null;
const FREE_RECIPE_LIMIT = null;
const PLUS_PRICE = 0;

// ---------- dates (local server time zone, default Asia/Kuala_Lumpur) ----------
function fmtDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function today() {
  return fmtDate(new Date());
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return fmtDate(dt);
}
function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const round = (n, p = 2) => Math.round(n * 10 ** p) / 10 ** p;

// ---------- plan / household context ----------
function getContext(user) {
  const household = db.prepare('SELECT * FROM households WHERE id = ?').get(user.household_id);
  // All features are free for everyone (isPlus kept so existing feature code stays unlocked)
  return { user, household, plan: 'free', isPlus: true, planSource: 'free' };
}

// ---------- priority engine ----------
function statusFor(daysLeft, remindDays) {
  if (daysLeft < 0) return 'expired';
  if (daysLeft === 0) return 'today';
  if (daysLeft <= 2) return 'urgent';
  if (daysLeft <= Math.max(remindDays, 3)) return 'soon';
  return 'fresh';
}
const STATUS_INFO = {
  expired: { label: 'Expired', action: 'Check it — discard or compost if spoiled' },
  today: { label: 'Use today', action: 'Cook this today' },
  urgent: { label: 'Use within 2 days', action: 'Plan it into your next meals' },
  soon: { label: 'Use soon', action: 'Use this week' },
  fresh: { label: 'Fresh', action: 'No rush' },
};

function itemView(it, remindDays, t = today()) {
  const daysLeft = daysBetween(t, it.expiry_date);
  const status = statusFor(daysLeft, remindDays);
  const cat = CATEGORIES[it.category] || CATEGORIES.other;
  return {
    ...it,
    qty: round(it.qty, 2),
    price: round(it.price, 2),
    daysLeft,
    status,
    statusLabel: STATUS_INFO[status].label,
    action: STATUS_INFO[status].action,
    emoji: EMOJI[it.catalog_key] || cat.emoji,
    categoryLabel: cat.label,
  };
}

// Rank: soonest expiry first; ties broken by higher value (more money at risk)
function rankedItems(householdId, remindDays) {
  const t = today();
  const rows = db.prepare(`SELECT i.*, c.name AS container_name, c.code AS container_code
    FROM items i LEFT JOIN containers c ON c.id = i.container_id WHERE i.household_id = ?`).all(householdId);
  const list = rows.map((r) => itemView(r, remindDays, t));
  list.sort((a, b) => a.daysLeft - b.daysLeft || b.price - a.price || a.name.localeCompare(b.name));
  list.forEach((it, i) => (it.rank = i + 1));
  return list;
}

// ---------- quantity used by a recipe ingredient ----------
const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
function deductQty(cat, amount) {
  const m = String(amount).match(/^([\d.]+|½|¼|¾)\s*([a-zA-Z]+)?/);
  if (!m) return 1;
  const num = FRACTIONS[m[1]] ?? parseFloat(m[1]);
  const word = (m[2] || '').toLowerCase();
  if (['g', 'gram', 'grams'].includes(word)) return num / cat.g;
  if (word.startsWith('cup')) return Math.min(1, (num * 200) / cat.g);
  if (word.startsWith('handful')) return 0.3 * num;
  if (word.startsWith('clove')) return 0.1 * num;
  if (word.startsWith('slice')) return (num * 30) / cat.g;
  return num;
}

// ---------- recipe matching ----------
function urgencyWeight(d) {
  if (d <= 0) return 5;
  if (d === 1) return 4;
  if (d === 2) return 3;
  if (d <= 4) return 2;
  if (d <= 7) return 1;
  return 0.3;
}

// Map catalog_key -> most urgent non-expired item
function availableByKey(items) {
  const map = {};
  for (const it of items) {
    if (!it.catalog_key || it.daysLeft < 0) continue;
    if (!map[it.catalog_key] || it.daysLeft < map[it.catalog_key].daysLeft) map[it.catalog_key] = it;
  }
  return map;
}

function recipeSummary(r) {
  return {
    id: r.id, name: r.n, emoji: r.e, desc: r.desc, time: r.t, servings: r.sv, tags: r.tags,
    nutrition: { calories: r.nu[0], protein: r.nu[1], carbs: r.nu[2], fat: r.nu[3], sugar: r.nu[4] },
  };
}

function scoreRecipe(r, avail) {
  const uses = [];
  const missing = [];
  let urgency = 0;
  for (const [k, amt] of r.ing) {
    const it = avail[k];
    const cat = CATALOG_BY_KEY[k];
    if (it) {
      uses.push({ key: k, name: cat.n, amount: amt, itemId: it.id, itemName: it.name, daysLeft: it.daysLeft, status: it.status });
      urgency += urgencyWeight(it.daysLeft);
    } else {
      missing.push({ key: k, name: cat.n, amount: amt });
    }
  }
  const coverage = uses.length / r.ing.length;
  const rescues = uses.filter((u) => u.daysLeft <= 3).length;
  return { ...recipeSummary(r), uses, missing, coverage: round(coverage, 2), rescues, score: round(coverage * 10 + urgency * 1.5, 2) };
}

const DIET_FILTERS = {
  any: () => true,
  vegetarian: (r) => r.tags.includes('vegetarian'),
  high_protein: (r) => r.tags.includes('high_protein'),
  low_sugar: (r) => r.nu[4] <= 6,
  low_cal: (r) => r.nu[0] <= 300,
  quick: (r) => r.tags.includes('quick'),
  meal_prep: (r) => r.tags.includes('meal_prep'),
};

function matchRecipes(items, { diet = 'any' } = {}) {
  const avail = availableByKey(items);
  const f = DIET_FILTERS[diet] || DIET_FILTERS.any;
  return RECIPES.filter(f)
    .map((r) => scoreRecipe(r, avail))
    .sort((a, b) => b.score - a.score || a.missing.length - b.missing.length);
}

// ---------- events / analytics ----------
function logEvent({ householdId, userId, item, type, qty, reason }) {
  const unitPrice = item.qty > 0 ? item.price / item.qty : 0;
  const value = round(unitPrice * qty);
  db.prepare(
    `INSERT INTO item_events (household_id, user_id, name, catalog_key, category, type, qty, unit, value, reason, date, container_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(householdId, userId, item.name, item.catalog_key, item.category, type, qty, item.unit, value, reason || null, today(), item.container_id ?? null);
  return value;
}

// Consume or waste part/all of an item; returns event value
function consumeItem({ ctx, item, qty, type, reason }) {
  const q = Math.min(Math.max(qty, 0.01), item.qty);
  const value = logEvent({ householdId: ctx.household.id, userId: ctx.user.id, item, type, qty: q, reason });
  const remaining = round(item.qty - q, 3);
  if (remaining < 0.05) {
    db.prepare('DELETE FROM items WHERE id = ?').run(item.id);
  } else {
    db.prepare('UPDATE items SET qty = ?, price = ? WHERE id = ?').run(remaining, round(Math.max(item.price - value, 0)), item.id);
  }
  return { value, remaining: remaining < 0.05 ? 0 : remaining };
}

function summarise(events) {
  const s = { usedCount: 0, wastedCount: 0, usedValue: 0, wastedValue: 0 };
  for (const e of events) {
    if (e.type === 'used') { s.usedCount++; s.usedValue += e.value; }
    else { s.wastedCount++; s.wastedValue += e.value; }
  }
  const total = s.usedCount + s.wastedCount;
  s.wasteRate = total ? round((s.wastedCount / total) * 100, 1) : 0;
  s.usedValue = round(s.usedValue);
  s.wastedValue = round(s.wastedValue);
  return s;
}

function analytics(ctx) {
  const t = today();
  const hid = ctx.household.id;
  const from30 = addDays(t, -29);
  const last30 = db.prepare('SELECT * FROM item_events WHERE household_id = ? AND date >= ?').all(hid, from30);
  const result = { period: { from: from30, to: t }, summary: summarise(last30), locked: !ctx.isPlus };
  if (!ctx.isPlus) return result;

  // 8 rolling weeks
  const from56 = addDays(t, -55);
  const ev = db.prepare('SELECT * FROM item_events WHERE household_id = ? AND date >= ? ORDER BY date').all(hid, from56);
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const start = addDays(t, -(w * 7 + 6));
    const end = addDays(t, -(w * 7));
    const s = summarise(ev.filter((e) => e.date >= start && e.date <= end));
    weeks.push({ start, end, label: start.slice(5).replace('-', '/'), ...s });
  }
  const byCat = {};
  const byItem = {};
  const reasons = {};
  for (const e of ev.filter((x) => x.type === 'wasted')) {
    const c = e.category || 'other';
    byCat[c] = byCat[c] || { category: c, label: (CATEGORIES[c] || CATEGORIES.other).label, emoji: (CATEGORIES[c] || CATEGORIES.other).emoji, count: 0, value: 0 };
    byCat[c].count++; byCat[c].value = round(byCat[c].value + e.value);
    const key = e.catalog_key || e.name.toLowerCase();
    byItem[key] = byItem[key] || { name: e.catalog_key ? CATALOG_BY_KEY[e.catalog_key].n : e.name, count: 0, value: 0 };
    byItem[key].count++; byItem[key].value = round(byItem[key].value + e.value);
    const r = e.reason || 'expired';
    reasons[r] = (reasons[r] || 0) + 1;
  }
  const categories = Object.values(byCat).sort((a, b) => b.value - a.value);
  const topWasted = Object.values(byItem).sort((a, b) => b.count - a.count || b.value - a.value).slice(0, 5);

  const insights = [];
  const first4 = summarise(ev.filter((e) => e.date < addDays(t, -27)));
  const last4 = summarise(ev.filter((e) => e.date >= addDays(t, -27)));
  if (first4.usedCount + first4.wastedCount > 0 && last4.usedCount + last4.wastedCount > 0) {
    const diff = round(first4.wasteRate - last4.wasteRate, 1);
    if (diff > 0) insights.push({ type: 'good', text: `Your waste rate dropped from ${first4.wasteRate}% to ${last4.wasteRate}% over the last 4 weeks. Keep it up!` });
    else if (diff < 0) insights.push({ type: 'warn', text: `Your waste rate rose from ${first4.wasteRate}% to ${last4.wasteRate}%. Check the priority list more often.` });
  }
  if (categories[0]) insights.push({ type: 'tip', text: `${categories[0].label} is your most wasted category (RM${categories[0].value.toFixed(2)}). Try buying smaller amounts more often.` });
  if (topWasted[0] && topWasted[0].count >= 2) insights.push({ type: 'tip', text: `You threw away ${topWasted[0].name} ${topWasted[0].count} times. FreshTrack will suggest buying less of it.` });
  const s = result.summary;
  if (s.usedValue > 0) insights.push({ type: 'good', text: `You used RM${s.usedValue.toFixed(2)} of food before it expired in the last 30 days.` });
  if (s.wastedValue > 0) insights.push({ type: 'info', text: `At this pace, food waste would cost about RM${round(s.wastedValue * 12.17, 0)} a year.` });

  return { ...result, weeks, categories, topWasted, reasons, insights };
}

// ---------- notifications ----------
function notifications(ctx) {
  const items = rankedItems(ctx.household.id, ctx.user.remind_days);
  const reads = new Set(db.prepare('SELECT nkey FROM notif_reads WHERE user_id = ?').all(ctx.user.id).map((r) => r.nkey));
  const list = [];
  for (const it of items) {
    if (it.status === 'fresh') continue;
    const key = `exp:${it.id}:${it.status}`;
    let title, body, level;
    if (it.status === 'expired') { title = `${it.name} has expired`; body = `Expired ${-it.daysLeft} day(s) ago. Check it, then mark it used or wasted.`; level = 'danger'; }
    else if (it.status === 'today') { title = `${it.name} expires today`; body = 'Cook it today — tap Recipes to see what you can make.'; level = 'danger'; }
    else if (it.status === 'urgent') { title = `${it.name} expires in ${it.daysLeft} day(s)`; body = 'Plan it into your next meals.'; level = 'warn'; }
    else { title = `${it.name} expires in ${it.daysLeft} days`; body = 'Use it this week.'; level = 'info'; }
    list.push({ key, title, body, level, itemId: it.id, emoji: it.emoji, date: it.expiry_date, read: reads.has(key) });
  }
  return { list, unread: list.filter((n) => !n.read).length };
}

module.exports = {
  FREE_ITEM_LIMIT, FREE_RECIPE_LIMIT, PLUS_PRICE, DIET_FILTERS,
  today, addDays, daysBetween, isDate, round,
  getContext, rankedItems, itemView, matchRecipes, scoreRecipe, availableByKey, recipeSummary,
  deductQty, consumeItem, analytics, notifications, summarise,
};
