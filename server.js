// FreshTrack — FoodSync Technologies Sdn. Bhd.
// Zero-dependency Node.js server (Node 22.13+): built-in http + node:sqlite
process.env.TZ = process.env.TZ || 'Asia/Kuala_Lumpur';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { db, tx } = require('./src/db');
const { CATEGORIES, CATALOG, CATALOG_BY_KEY, RECIPES, detectCatalogKey } = require('./src/seed-data');
const L = require('./src/logic');
const { DEMO_EMAIL, DEMO_PASSWORD, seedDemoData } = require('./src/demo');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_DAYS = 30;
const SECURE_COOKIE = process.env.COOKIE_SECURE === '1';

// ---------------- helpers ----------------
class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
const bad = (msg, extra) => new HttpError(400, msg, extra);

function send(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 100_000) {
        reject(new HttpError(413, 'Request too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(bad('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const str = (v, { max = 100, min = 0, name = 'Field' } = {}) => {
  const s = String(v ?? '').trim();
  if (s.length < min) throw bad(`${name} is required`);
  if (s.length > max) throw bad(`${name} is too long`);
  return s;
};
const num = (v, { min = 0, max = 1e6, name = 'Value', def } = {}) => {
  if ((v === undefined || v === null || v === '') && def !== undefined) return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`${name} must be between ${min} and ${max}`);
  return n;
};
const date = (v, name = 'Date') => {
  if (!L.isDate(v)) throw bad(`${name} must be a valid date`);
  return v;
};
const requirePlus = (ctx, feature) => {
  if (!ctx.isPlus) throw new HttpError(402, `${feature} is a FreshTrack Plus feature`, { upgrade: true });
};

// ---------------- passwords & sessions ----------------
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}
function verifyPassword(password, user) {
  const { hash } = hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.pass_hash, 'hex'));
}
function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + SESSION_DAYS * 86400000;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  res.setHeader('Set-Cookie', `ft_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${SECURE_COOKIE ? '; Secure' : ''}`);
}
function clearSession(req, res) {
  const token = parseCookies(req).ft_session;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.setHeader('Set-Cookie', 'ft_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}
function sessionUser(req) {
  const token = parseCookies(req).ft_session;
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!s || s.expires_at < Date.now()) return null;
  return db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id) || null;
}

// Basic in-memory rate limit for login/register
const attempts = new Map();
function rateLimit(req, key, max = 10, windowMs = 15 * 60000) {
  const k = `${key}:${req.socket.remoteAddress}`;
  const now = Date.now();
  const list = (attempts.get(k) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new HttpError(429, 'Too many attempts. Please wait a few minutes.');
  list.push(now);
  attempts.set(k, list);
}

function inviteCode() {
  return 'FT-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

function createUser({ name, email, password, isDemo = 0 }) {
  return tx(() => {
    const { hash, salt } = hashPassword(password);
    const h = db.prepare('INSERT INTO households (name, invite_code) VALUES (?, ?)').run(`${name.split(' ')[0]}'s Home`, inviteCode());
    const hid = Number(h.lastInsertRowid);
    const u = db.prepare('INSERT INTO users (name, email, pass_hash, salt, household_id, is_demo) VALUES (?, ?, ?, ?, ?, ?)').run(name, email, hash, salt, hid, isDemo);
    const uid = Number(u.lastInsertRowid);
    db.prepare('UPDATE households SET owner_id = ? WHERE id = ?').run(uid, hid);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  });
}

function publicUser(ctx) {
  const u = ctx.user;
  return {
    id: u.id, name: u.name, email: u.email, plan: ctx.plan, ownPlan: u.plan, planSource: ctx.planSource, plusSince: u.plus_since,
    isDemo: !!u.is_demo,
    goals: { calories: u.cal_goal, protein: u.protein_goal, carbs: u.carbs_goal, fat: u.fat_goal, sugar: u.sugar_goal },
    diet: u.diet, remindDays: u.remind_days,
    household: ctx.household && { id: ctx.household.id, name: ctx.household.name, isOwner: ctx.household.owner_id === u.id },
    limits: { items: ctx.isPlus ? null : L.FREE_ITEM_LIMIT, recipes: ctx.isPlus ? null : L.FREE_RECIPE_LIMIT },
    price: L.PLUS_PRICE,
  };
}

function getItem(ctx, id) {
  const it = db.prepare('SELECT * FROM items WHERE id = ? AND household_id = ?').get(Number(id), ctx.household.id);
  if (!it) throw new HttpError(404, 'Item not found');
  return it;
}

function checkItemLimit(ctx, adding = 1) {
  if (ctx.isPlus) return;
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM items WHERE household_id = ?').get(ctx.household.id);
  if (n + adding > L.FREE_ITEM_LIMIT) {
    throw new HttpError(402, `Free plan holds up to ${L.FREE_ITEM_LIMIT} items. Upgrade to Plus for unlimited inventory.`, { upgrade: true });
  }
}

function insertItem(ctx, b) {
  const name = str(b.name, { min: 1, max: 60, name: 'Item name' });
  const catalogKey = b.catalogKey && CATALOG_BY_KEY[b.catalogKey] ? b.catalogKey : detectCatalogKey(name);
  const cat = catalogKey ? CATALOG_BY_KEY[catalogKey] : null;
  const category = CATEGORIES[b.category] ? b.category : cat ? cat.c : 'other';
  const qty = num(b.qty, { min: 0.01, max: 10000, name: 'Quantity', def: 1 });
  const unit = str(b.unit || (cat ? cat.u : 'pcs'), { min: 1, max: 15, name: 'Unit' });
  const purchase = b.purchaseDate ? date(b.purchaseDate, 'Purchase date') : L.today();
  const expiry = b.expiryDate ? date(b.expiryDate, 'Expiry date') : L.addDays(purchase, cat ? cat.d : 7);
  const price = num(b.price, { min: 0, max: 100000, name: 'Price', def: cat ? L.round(cat.p * qty) : 0 });
  const storage = ['fridge', 'freezer', 'pantry', 'counter'].includes(b.storage) ? b.storage : 'fridge';
  const r = db.prepare(`INSERT INTO items (household_id, added_by, name, catalog_key, category, qty, unit, price, storage, purchase_date, expiry_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(ctx.household.id, ctx.user.id, name, catalogKey, category, qty, unit, price, storage, purchase, expiry);
  return L.itemView(db.prepare('SELECT * FROM items WHERE id = ?').get(Number(r.lastInsertRowid)), ctx.user.remind_days);
}

function dayTotals(userId, d) {
  const t = db.prepare(`SELECT COALESCE(SUM(calories),0) calories, COALESCE(SUM(protein),0) protein, COALESCE(SUM(carbs),0) carbs,
    COALESCE(SUM(fat),0) fat, COALESCE(SUM(sugar),0) sugar FROM meal_logs WHERE user_id = ? AND date = ?`).get(userId, d);
  for (const k in t) t[k] = L.round(t[k], 1);
  return t;
}

// Recipes that fit what's left of today's targets, prioritising expiring stock
function nutritionSuggestions(ctx, totals, items) {
  const u = ctx.user;
  const remaining = {
    calories: u.cal_goal - totals.calories, protein: u.protein_goal - totals.protein, sugar: u.sugar_goal - totals.sugar,
  };
  const matched = L.matchRecipes(items, { diet: u.diet });
  const scored = matched.map((r) => {
    const n = r.nutrition;
    let fit = r.score;
    const reasons = [];
    if (remaining.calories > 0 && n.calories <= remaining.calories + 50) { fit += 4; reasons.push(`fits your remaining ${Math.round(remaining.calories)} kcal`); }
    else if (remaining.calories > 0) fit -= 6;
    if (remaining.protein > 15 && n.protein >= 20) { fit += 3; reasons.push(`+${n.protein} g protein toward your goal`); }
    if (n.sugar > Math.max(remaining.sugar, 0)) { fit -= 3; } else if (n.sugar <= 6) reasons.push('low sugar');
    if (r.rescues) reasons.push(`uses ${r.rescues} item(s) expiring soon`);
    return { ...r, fit: L.round(fit, 2), reasons };
  });
  scored.sort((a, b) => b.fit - a.fit);
  return { remaining, list: scored.slice(0, 4) };
}

// ---------------- routes ----------------
const routes = [];
const route = (method, pattern, handler, opts = { auth: true }) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, handler, auth: opts.auth });
};
const open = { auth: false };

// --- auth ---
route('POST', '/api/auth/register', async (req, res, { body }) => {
  rateLimit(req, 'register');
  const name = str(body.name, { min: 2, max: 60, name: 'Name' });
  const email = str(body.email, { min: 5, max: 120, name: 'Email' }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Please enter a valid email');
  const password = String(body.password || '');
  if (password.length < 8) throw bad('Password must be at least 8 characters');
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'An account with this email already exists');
  const user = createUser({ name, email, password });
  createSession(res, user.id);
  return { user: publicUser(L.getContext(user)) };
}, open);

route('POST', '/api/auth/login', async (req, res, { body }) => {
  rateLimit(req, 'login');
  const email = String(body.email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(String(body.password || ''), user)) throw new HttpError(401, 'Incorrect email or password');
  createSession(res, user.id);
  return { user: publicUser(L.getContext(user)) };
}, open);

route('POST', '/api/auth/demo', async (req, res) => {
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(DEMO_EMAIL);
  if (!user) {
    user = createUser({ name: 'Aisyah (Demo)', email: DEMO_EMAIL, password: DEMO_PASSWORD, isDemo: 1 });
    seedDemoData(user);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  }
  createSession(res, user.id);
  return { user: publicUser(L.getContext(user)) };
}, open);

route('POST', '/api/auth/logout', async (req, res) => {
  clearSession(req, res);
  return { ok: true };
}, open);

route('GET', '/api/me', async (req, res, { ctx }) => ({ user: publicUser(ctx) }));

route('PUT', '/api/me', async (req, res, { ctx, body }) => {
  const u = ctx.user;
  const diet = body.diet !== undefined ? (L.DIET_FILTERS[body.diet] ? body.diet : 'any') : u.diet;
  db.prepare(`UPDATE users SET name = ?, cal_goal = ?, protein_goal = ?, carbs_goal = ?, fat_goal = ?, sugar_goal = ?, diet = ?, remind_days = ? WHERE id = ?`).run(
    body.name !== undefined ? str(body.name, { min: 2, max: 60, name: 'Name' }) : u.name,
    num(body.goals?.calories, { min: 800, max: 6000, name: 'Calorie goal', def: u.cal_goal }),
    num(body.goals?.protein, { min: 10, max: 400, name: 'Protein goal', def: u.protein_goal }),
    num(body.goals?.carbs, { min: 20, max: 800, name: 'Carbs goal', def: u.carbs_goal }),
    num(body.goals?.fat, { min: 10, max: 300, name: 'Fat goal', def: u.fat_goal }),
    num(body.goals?.sugar, { min: 0, max: 300, name: 'Sugar goal', def: u.sugar_goal }),
    diet,
    num(body.remindDays, { min: 1, max: 14, name: 'Reminder days', def: u.remind_days }),
    u.id
  );
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
  return { user: publicUser(L.getContext(fresh)) };
});

route('PUT', '/api/me/password', async (req, res, { ctx, body }) => {
  if (ctx.user.is_demo) throw bad('The demo account password cannot be changed');
  if (!verifyPassword(String(body.current || ''), ctx.user)) throw bad('Current password is incorrect');
  const next = String(body.next || '');
  if (next.length < 8) throw bad('New password must be at least 8 characters');
  const { hash, salt } = hashPassword(next);
  db.prepare('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?').run(hash, salt, ctx.user.id);
  return { ok: true };
});

route('POST', '/api/demo/reset', async (req, res, { ctx }) => {
  if (!ctx.user.is_demo) throw new HttpError(403, 'Only the demo account can be reset');
  seedDemoData(ctx.user);
  return { ok: true };
});

// --- reference data ---
route('GET', '/api/catalog', async () => ({
  categories: CATEGORIES,
  items: CATALOG.map((c) => ({ key: c.k, name: c.n, category: c.c, unit: c.u, shelfDays: c.d, price: c.p, grams: c.g })),
}), open);

// --- dashboard ---
route('GET', '/api/dashboard', async (req, res, { ctx }) => {
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days);
  const count = (s) => items.filter((i) => s.includes(i.status)).length;
  const recipes = L.matchRecipes(items, { diet: ctx.user.diet }).slice(0, 3);
  const a = L.analytics({ ...ctx, isPlus: false });
  const totals = dayTotals(ctx.user.id, L.today());
  return {
    stats: {
      total: items.length, expired: count(['expired']), useNow: count(['today', 'urgent']), soon: count(['soon']),
      valueAtRisk: L.round(items.filter((i) => ['today', 'urgent', 'soon'].includes(i.status)).reduce((s, i) => s + i.price, 0)),
    },
    priority: items.filter((i) => i.status !== 'fresh').slice(0, 6),
    recipes,
    waste: a.summary,
    nutrition: { totals, goals: publicUser(ctx).goals },
    unread: L.notifications(ctx).unread,
  };
});

// --- inventory ---
route('GET', '/api/items', async (req, res, { ctx }) => {
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days);
  return { items, limit: ctx.isPlus ? null : L.FREE_ITEM_LIMIT };
});

route('POST', '/api/items', async (req, res, { ctx, body }) => {
  checkItemLimit(ctx);
  return { item: insertItem(ctx, body) };
});

route('PUT', '/api/items/:id', async (req, res, { ctx, body, params }) => {
  const it = getItem(ctx, params.id);
  const name = body.name !== undefined ? str(body.name, { min: 1, max: 60, name: 'Item name' }) : it.name;
  const catalogKey = body.name !== undefined && body.name !== it.name ? detectCatalogKey(name) : it.catalog_key;
  db.prepare('UPDATE items SET name = ?, catalog_key = ?, category = ?, qty = ?, unit = ?, price = ?, storage = ?, purchase_date = ?, expiry_date = ? WHERE id = ?').run(
    name, catalogKey,
    CATEGORIES[body.category] ? body.category : it.category,
    num(body.qty, { min: 0.01, max: 10000, name: 'Quantity', def: it.qty }),
    body.unit ? str(body.unit, { min: 1, max: 15, name: 'Unit' }) : it.unit,
    num(body.price, { min: 0, max: 100000, name: 'Price', def: it.price }),
    ['fridge', 'freezer', 'pantry', 'counter'].includes(body.storage) ? body.storage : it.storage,
    body.purchaseDate ? date(body.purchaseDate, 'Purchase date') : it.purchase_date,
    body.expiryDate ? date(body.expiryDate, 'Expiry date') : it.expiry_date,
    it.id
  );
  return { item: L.itemView(getItem(ctx, it.id), ctx.user.remind_days) };
});

route('DELETE', '/api/items/:id', async (req, res, { ctx, params }) => {
  const it = getItem(ctx, params.id);
  db.prepare('DELETE FROM items WHERE id = ?').run(it.id);
  return { ok: true };
});

route('POST', '/api/items/:id/use', async (req, res, { ctx, body, params }) => {
  const it = getItem(ctx, params.id);
  const qty = num(body.qty, { min: 0.01, max: 10000, name: 'Quantity', def: it.qty });
  return L.consumeItem({ ctx, item: it, qty, type: 'used' });
});

route('POST', '/api/items/:id/waste', async (req, res, { ctx, body, params }) => {
  const it = getItem(ctx, params.id);
  const qty = num(body.qty, { min: 0.01, max: 10000, name: 'Quantity', def: it.qty });
  const reason = ['expired', 'spoiled', 'forgot', 'bought too much', 'other'].includes(body.reason) ? body.reason : 'expired';
  return L.consumeItem({ ctx, item: it, qty, type: 'wasted', reason });
});

// --- notifications ---
route('GET', '/api/notifications', async (req, res, { ctx }) => L.notifications(ctx));
route('POST', '/api/notifications/read', async (req, res, { ctx, body }) => {
  const keys = Array.isArray(body.keys) ? body.keys.slice(0, 500) : L.notifications(ctx).list.map((n) => n.key);
  const ins = db.prepare('INSERT OR IGNORE INTO notif_reads (user_id, nkey) VALUES (?, ?)');
  tx(() => keys.forEach((k) => ins.run(ctx.user.id, String(k).slice(0, 60))));
  return { ok: true };
});

// --- recipes ---
route('GET', '/api/recipes', async (req, res, { ctx, query }) => {
  const diet = query.get('diet') || 'any';
  if (diet !== 'any') requirePlus(ctx, 'Personalised recipe filters');
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days);
  const all = L.matchRecipes(items, { diet });
  const list = all.map((r, i) => (ctx.isPlus || i < L.FREE_RECIPE_LIMIT ? r : { id: r.id, name: r.name, emoji: r.emoji, locked: true, coverage: r.coverage }));
  return { recipes: list, lockedCount: ctx.isPlus ? 0 : Math.max(0, all.length - L.FREE_RECIPE_LIMIT) };
});

route('GET', '/api/recipes/:id', async (req, res, { ctx, params }) => {
  const r = RECIPES.find((x) => x.id === params.id);
  if (!r) throw new HttpError(404, 'Recipe not found');
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days);
  if (!ctx.isPlus) {
    const top = L.matchRecipes(items).slice(0, L.FREE_RECIPE_LIMIT).map((x) => x.id);
    if (!top.includes(r.id)) requirePlus(ctx, 'Full recipe library');
  }
  return { recipe: { ...L.scoreRecipe(r, L.availableByKey(items)), pantry: r.pantry, steps: r.steps } };
});

route('POST', '/api/recipes/:id/cook', async (req, res, { ctx, body, params }) => {
  const r = RECIPES.find((x) => x.id === params.id);
  if (!r) throw new HttpError(404, 'Recipe not found');
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days);
  const avail = L.availableByKey(items);
  const servings = num(body.servingsEaten, { min: 0, max: 10, name: 'Servings', def: 1 });
  const mealType = ['breakfast', 'lunch', 'dinner', 'snack'].includes(body.mealType) ? body.mealType : 'lunch';
  const used = [];
  tx(() => {
    if (body.deduct !== false) {
      for (const [k, amt] of r.ing) {
        const it = avail[k];
        if (!it) continue;
        const raw = db.prepare('SELECT * FROM items WHERE id = ?').get(it.id);
        const q = Math.min(raw.qty, Math.max(0.05, L.round(L.deductQty(CATALOG_BY_KEY[k], amt), 2)));
        const out = L.consumeItem({ ctx, item: raw, qty: q, type: 'used' });
        used.push({ name: raw.name, qty: q, unit: raw.unit, remaining: out.remaining, value: out.value });
      }
    }
    if (servings > 0) {
      db.prepare('INSERT INTO meal_logs (user_id, date, meal_type, name, calories, protein, carbs, fat, sugar, recipe_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        ctx.user.id, L.today(), mealType, r.n, ...r.nu.map((v) => L.round(v * servings, 1)), r.id
      );
    }
  });
  return { used, rescuedValue: L.round(used.reduce((s, u) => s + u.value, 0)), logged: servings > 0 };
});

// --- nutrition ---
route('GET', '/api/nutrition', async (req, res, { ctx, query }) => {
  const d = query.get('date') && L.isDate(query.get('date')) ? query.get('date') : L.today();
  const logs = db.prepare('SELECT * FROM meal_logs WHERE user_id = ? AND date = ? ORDER BY id').all(ctx.user.id, d);
  const totals = dayTotals(ctx.user.id, d);
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days);
  const sug = nutritionSuggestions(ctx, totals, items);
  const out = { date: d, logs, totals, goals: publicUser(ctx).goals, remaining: sug.remaining, locked: !ctx.isPlus };
  out.suggestions = ctx.isPlus ? sug.list : sug.list.slice(0, 1);
  if (ctx.isPlus) {
    out.week = [];
    for (let i = 6; i >= 0; i--) {
      const day = L.addDays(d, -i);
      out.week.push({ date: day, ...dayTotals(ctx.user.id, day) });
    }
  }
  return out;
});

route('POST', '/api/nutrition/log', async (req, res, { ctx, body }) => {
  const d = body.date ? date(body.date) : L.today();
  const mealType = ['breakfast', 'lunch', 'dinner', 'snack'].includes(body.mealType) ? body.mealType : 'snack';
  let name, n;
  if (body.catalogKey && CATALOG_BY_KEY[body.catalogKey]) {
    const c = CATALOG_BY_KEY[body.catalogKey];
    const grams = num(body.grams, { min: 1, max: 5000, name: 'Grams' });
    const f = grams / 100;
    name = `${c.n} (${grams} g)`;
    n = c.nu.map((v) => L.round(v * f, 1));
  } else {
    name = str(body.name, { min: 1, max: 80, name: 'Food name' });
    n = [
      num(body.calories, { min: 0, max: 5000, name: 'Calories' }),
      num(body.protein, { min: 0, max: 500, name: 'Protein', def: 0 }),
      num(body.carbs, { min: 0, max: 1000, name: 'Carbs', def: 0 }),
      num(body.fat, { min: 0, max: 500, name: 'Fat', def: 0 }),
      num(body.sugar, { min: 0, max: 500, name: 'Sugar', def: 0 }),
    ];
  }
  db.prepare('INSERT INTO meal_logs (user_id, date, meal_type, name, calories, protein, carbs, fat, sugar) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(ctx.user.id, d, mealType, name, ...n);
  return { ok: true };
});

route('DELETE', '/api/nutrition/log/:id', async (req, res, { ctx, params }) => {
  db.prepare('DELETE FROM meal_logs WHERE id = ? AND user_id = ?').run(Number(params.id), ctx.user.id);
  return { ok: true };
});

// --- meal prep planner (Plus) ---
const SLOT_SHARE = { breakfast: 0.25, lunch: 0.35, dinner: 0.35 };
const BREAKFAST_IDS = ['r01', 'r13', 'r14', 'r15', 'r16', 'r23', 'r24'];

function planView(ctx, start) {
  const end = L.addDays(start, 6);
  const rows = db.prepare('SELECT * FROM meal_plans WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date').all(ctx.user.id, start, end);
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days);
  const avail = L.availableByKey(items);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = L.addDays(start, i);
    const slots = {};
    let cal = 0, protein = 0;
    for (const mt of Object.keys(SLOT_SHARE)) {
      const row = rows.find((r) => r.date === d && r.meal_type === mt);
      if (row) {
        const rec = RECIPES.find((r) => r.id === row.recipe_id);
        if (rec) {
          slots[mt] = { id: row.id, done: !!row.done, recipe: L.recipeSummary(rec) };
          cal += rec.nu[0]; protein += rec.nu[1];
        }
      }
    }
    days.push({ date: d, slots, totals: { calories: cal, protein } });
  }
  // ingredients the plan needs that aren't in the inventory
  const need = {};
  for (const r of rows) {
    const rec = RECIPES.find((x) => x.id === r.recipe_id);
    if (!rec || r.done) continue;
    for (const [k] of rec.ing) if (!avail[k]) need[k] = (need[k] || 0) + 1;
  }
  const missing = Object.entries(need).map(([k, times]) => ({ key: k, name: CATALOG_BY_KEY[k].n, times }));
  return { start, days, missing };
}

route('GET', '/api/mealplan', async (req, res, { ctx, query }) => {
  requirePlus(ctx, 'Meal prep planner');
  const start = L.isDate(query.get('start')) ? query.get('start') : L.today();
  return planView(ctx, start);
});

route('POST', '/api/mealplan/generate', async (req, res, { ctx, body }) => {
  requirePlus(ctx, 'Meal prep planner');
  const start = L.isDate(body.start) ? body.start : L.today();
  const meals = (Array.isArray(body.meals) ? body.meals : ['breakfast', 'lunch', 'dinner']).filter((m) => SLOT_SHARE[m]);
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days).map((i) => ({ ...i }));
  const dietFilter = L.DIET_FILTERS[ctx.user.diet] || L.DIET_FILTERS.any;
  const recent = [];
  tx(() => {
    db.prepare('DELETE FROM meal_plans WHERE user_id = ? AND date BETWEEN ? AND ? AND done = 0').run(ctx.user.id, start, L.addDays(start, 6));
    const ins = db.prepare('INSERT OR REPLACE INTO meal_plans (user_id, date, meal_type, recipe_id) VALUES (?, ?, ?, ?)');
    for (let day = 0; day < 7; day++) {
      const d = L.addDays(start, day);
      for (const mt of meals) {
        // simulate the passage of time: items expiring before this day can't be used
        const live = items.filter((i) => !i.consumed).map((i) => ({ ...i, daysLeft: i.daysLeft - day }));
        const avail = L.availableByKey(live);
        const target = ctx.user.cal_goal * SLOT_SHARE[mt];
        const pool = RECIPES.filter((r) => dietFilter(r) && (mt === 'breakfast' ? BREAKFAST_IDS.includes(r.id) : !['r16', 'r24', 'r15'].includes(r.id)));
        let best = null;
        for (const r of pool) {
          const s = L.scoreRecipe(r, avail);
          let score = s.score - Math.abs(r.nu[0] - target) / 80 - s.missing.length * 2;
          if (recent.includes(r.id)) score -= 20;
          if (!best || score > best.score) best = { r, score, s };
        }
        if (!best) continue;
        ins.run(ctx.user.id, d, mt, best.r.id);
        recent.push(best.r.id);
        if (recent.length > 9) recent.shift();
        for (const u of best.s.uses) {
          const it = items.find((i) => i.id === u.itemId);
          if (it && it.category !== 'grains' && !['garlic', 'onion', 'chili', 'eggs'].includes(it.catalog_key)) it.consumed = true;
        }
      }
    }
  });
  return planView(ctx, start);
});

route('PUT', '/api/mealplan', async (req, res, { ctx, body }) => {
  requirePlus(ctx, 'Meal prep planner');
  const d = date(body.date);
  if (!SLOT_SHARE[body.mealType]) throw bad('Invalid meal type');
  if (!RECIPES.find((r) => r.id === body.recipeId)) throw bad('Invalid recipe');
  db.prepare('INSERT OR REPLACE INTO meal_plans (user_id, date, meal_type, recipe_id) VALUES (?, ?, ?, ?)').run(ctx.user.id, d, body.mealType, body.recipeId);
  return { ok: true };
});

route('DELETE', '/api/mealplan/:id', async (req, res, { ctx, params }) => {
  db.prepare('DELETE FROM meal_plans WHERE id = ? AND user_id = ?').run(Number(params.id), ctx.user.id);
  return { ok: true };
});

route('POST', '/api/mealplan/:id/done', async (req, res, { ctx, params }) => {
  db.prepare('UPDATE meal_plans SET done = 1 - done WHERE id = ? AND user_id = ?').run(Number(params.id), ctx.user.id);
  return { ok: true };
});

route('POST', '/api/mealplan/to-shopping', async (req, res, { ctx, body }) => {
  requirePlus(ctx, 'Meal prep planner');
  const start = L.isDate(body.start) ? body.start : L.today();
  const { missing } = planView(ctx, start);
  const existing = new Set(db.prepare('SELECT catalog_key FROM shopping WHERE household_id = ? AND done = 0').all(ctx.household.id).map((r) => r.catalog_key));
  const ins = db.prepare('INSERT INTO shopping (household_id, name, qty, catalog_key) VALUES (?, ?, ?, ?)');
  let added = 0;
  tx(() => missing.forEach((m) => { if (!existing.has(m.key)) { ins.run(ctx.household.id, m.name, `for ${m.times} meal(s)`, m.key); added++; } }));
  return { added };
});

// --- shopping list ---
function smartSuggestions(ctx) {
  const t = L.today();
  const ev = db.prepare('SELECT * FROM item_events WHERE household_id = ? AND date >= ?').all(ctx.household.id, L.addDays(t, -60));
  const items = L.rankedItems(ctx.household.id, ctx.user.remind_days);
  const have = new Set(items.filter((i) => i.daysLeft >= 0).map((i) => i.catalog_key));
  const listed = new Set(db.prepare('SELECT catalog_key FROM shopping WHERE household_id = ? AND done = 0').all(ctx.household.id).map((r) => r.catalog_key));
  const stats = {};
  for (const e of ev) {
    if (!e.catalog_key) continue;
    stats[e.catalog_key] = stats[e.catalog_key] || { used: 0, wasted: 0, usedRecent: 0 };
    if (e.type === 'wasted') stats[e.catalog_key].wasted++;
    else { stats[e.catalog_key].used++; if (e.date >= L.addDays(t, -30)) stats[e.catalog_key].usedRecent++; }
  }
  const out = [];
  for (const [k, s] of Object.entries(stats)) {
    const name = CATALOG_BY_KEY[k].n;
    if (s.wasted >= 2 && s.wasted >= s.used * 0.5) out.push({ type: 'reduce', key: k, name, text: `Buy less ${name} — you threw it away ${s.wasted}× in 60 days.` });
    else if (s.usedRecent >= 2 && !have.has(k) && !listed.has(k)) out.push({ type: 'restock', key: k, name, text: `Restock ${name} — you used it ${s.usedRecent}× this month and have none left.` });
  }
  const recipes = L.matchRecipes(items, { diet: ctx.user.diet }).filter((r) => r.coverage >= 0.6 && r.missing.length === 1).slice(0, 3);
  for (const r of recipes) {
    const m = r.missing[0];
    if (!listed.has(m.key)) out.push({ type: 'complete', key: m.key, name: m.name, text: `Add ${m.name} to cook ${r.name} with food you already have.` });
  }
  const order = { complete: 0, reduce: 1, restock: 2 };
  const restocks = out.filter((o) => o.type === 'restock').slice(0, 3);
  return out.filter((o) => o.type !== 'restock').concat(restocks).sort((a, b) => order[a.type] - order[b.type]).slice(0, 8);
}

route('GET', '/api/shopping', async (req, res, { ctx }) => {
  const list = db.prepare('SELECT * FROM shopping WHERE household_id = ? ORDER BY done, id DESC').all(ctx.household.id);
  return { list, suggestions: ctx.isPlus ? smartSuggestions(ctx) : null, locked: !ctx.isPlus };
});

route('POST', '/api/shopping', async (req, res, { ctx, body }) => {
  const name = str(body.name, { min: 1, max: 60, name: 'Item name' });
  const key = body.catalogKey && CATALOG_BY_KEY[body.catalogKey] ? body.catalogKey : detectCatalogKey(name);
  const qty = str(body.qty || '', { max: 30, name: 'Quantity' });
  db.prepare('INSERT INTO shopping (household_id, name, qty, catalog_key) VALUES (?, ?, ?, ?)').run(ctx.household.id, name, qty, key);
  // warn if they already have a fresh one at home
  let warning = null;
  if (key) {
    const items = L.rankedItems(ctx.household.id, ctx.user.remind_days).filter((i) => i.catalog_key === key && i.daysLeft >= 0);
    if (items.length) warning = `You already have ${items[0].qty} ${items[0].unit} of ${items[0].name} at home (expires in ${items[0].daysLeft} day(s)).`;
  }
  return { ok: true, warning };
});

route('POST', '/api/shopping/:id/toggle', async (req, res, { ctx, params }) => {
  db.prepare('UPDATE shopping SET done = 1 - done WHERE id = ? AND household_id = ?').run(Number(params.id), ctx.household.id);
  return { ok: true };
});

route('POST', '/api/shopping/:id/purchase', async (req, res, { ctx, params }) => {
  const row = db.prepare('SELECT * FROM shopping WHERE id = ? AND household_id = ?').get(Number(params.id), ctx.household.id);
  if (!row) throw new HttpError(404, 'Not found');
  checkItemLimit(ctx);
  const m = String(row.qty || '').match(/^([\d.]+)/);
  const item = insertItem(ctx, { name: row.name, catalogKey: row.catalog_key, qty: m ? Number(m[1]) : 1 });
  db.prepare('DELETE FROM shopping WHERE id = ?').run(row.id);
  return { item };
});

route('DELETE', '/api/shopping/:id', async (req, res, { ctx, params }) => {
  db.prepare('DELETE FROM shopping WHERE id = ? AND household_id = ?').run(Number(params.id), ctx.household.id);
  return { ok: true };
});

route('POST', '/api/shopping/clear-done', async (req, res, { ctx }) => {
  db.prepare('DELETE FROM shopping WHERE household_id = ? AND done = 1').run(ctx.household.id);
  return { ok: true };
});

// --- analytics ---
route('GET', '/api/analytics', async (req, res, { ctx }) => L.analytics(ctx));

// --- household sharing (Plus) ---
route('GET', '/api/household', async (req, res, { ctx }) => {
  const h = ctx.household;
  const members = db.prepare('SELECT id, name, email, plan FROM users WHERE household_id = ? ORDER BY id').all(h.id);
  return {
    household: { id: h.id, name: h.name, inviteCode: ctx.isPlus && h.owner_id === ctx.user.id ? h.invite_code : null, ownerId: h.owner_id },
    members: members.map((m) => ({ ...m, isOwner: m.id === h.owner_id, isYou: m.id === ctx.user.id })),
    isOwner: h.owner_id === ctx.user.id,
    canShare: ctx.isPlus,
  };
});

route('PUT', '/api/household', async (req, res, { ctx, body }) => {
  if (ctx.household.owner_id !== ctx.user.id) throw new HttpError(403, 'Only the household owner can rename it');
  db.prepare('UPDATE households SET name = ? WHERE id = ?').run(str(body.name, { min: 2, max: 40, name: 'Household name' }), ctx.household.id);
  return { ok: true };
});

route('POST', '/api/household/join', async (req, res, { ctx, body }) => {
  if (ctx.user.is_demo) throw bad('The demo account cannot join other households');
  const code = str(body.code, { min: 4, max: 20, name: 'Invite code' }).toUpperCase();
  const target = db.prepare('SELECT * FROM households WHERE invite_code = ?').get(code);
  if (!target) throw new HttpError(404, 'Invite code not found');
  if (target.id === ctx.household.id) throw bad('You are already in this household');
  const owner = db.prepare('SELECT plan FROM users WHERE id = ?').get(target.owner_id);
  if (!owner || owner.plan !== 'plus') throw new HttpError(402, 'That household owner needs FreshTrack Plus to share');
  const others = db.prepare('SELECT COUNT(*) n FROM users WHERE household_id = ? AND id != ?').get(ctx.household.id, ctx.user.id).n;
  if (ctx.household.owner_id === ctx.user.id && others > 0) throw bad('Remove the other members from your household before joining another one');
  tx(() => {
    // bring your food with you
    for (const tbl of ['items', 'shopping', 'item_events']) db.prepare(`UPDATE ${tbl} SET household_id = ? WHERE household_id = ?`).run(target.id, ctx.household.id);
    db.prepare('UPDATE users SET household_id = ? WHERE id = ?').run(target.id, ctx.user.id);
  });
  return { ok: true, household: target.name };
});

route('POST', '/api/household/leave', async (req, res, { ctx }) => {
  if (ctx.household.owner_id === ctx.user.id) throw bad('You own this household. Remove members instead of leaving.');
  tx(() => {
    const h = db.prepare('INSERT INTO households (name, invite_code, owner_id) VALUES (?, ?, ?)').run(`${ctx.user.name.split(' ')[0]}'s Home`, inviteCode(), ctx.user.id);
    db.prepare('UPDATE users SET household_id = ? WHERE id = ?').run(Number(h.lastInsertRowid), ctx.user.id);
  });
  return { ok: true };
});

route('DELETE', '/api/household/members/:id', async (req, res, { ctx, params }) => {
  if (ctx.household.owner_id !== ctx.user.id) throw new HttpError(403, 'Only the owner can remove members');
  const m = db.prepare('SELECT * FROM users WHERE id = ? AND household_id = ?').get(Number(params.id), ctx.household.id);
  if (!m || m.id === ctx.user.id) throw new HttpError(404, 'Member not found');
  tx(() => {
    const h = db.prepare('INSERT INTO households (name, invite_code, owner_id) VALUES (?, ?, ?)').run(`${m.name.split(' ')[0]}'s Home`, inviteCode(), m.id);
    db.prepare('UPDATE users SET household_id = ? WHERE id = ?').run(Number(h.lastInsertRowid), m.id);
  });
  return { ok: true };
});

// --- billing (simulated checkout — no real payment is processed) ---
function luhn(numStr) {
  let sum = 0, alt = false;
  for (let i = numStr.length - 1; i >= 0; i--) {
    let n = Number(numStr[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n; alt = !alt;
  }
  return sum % 10 === 0;
}

route('GET', '/api/billing', async (req, res, { ctx }) => ({
  plan: ctx.plan, ownPlan: ctx.user.plan, planSource: ctx.planSource, price: L.PLUS_PRICE,
  payments: db.prepare('SELECT id, amount, card_last4, status, created_at FROM payments WHERE user_id = ? ORDER BY id DESC').all(ctx.user.id),
}));

route('POST', '/api/billing/upgrade', async (req, res, { ctx, body }) => {
  if (ctx.user.plan === 'plus') throw bad('You are already on FreshTrack Plus');
  str(body.cardName, { min: 2, max: 60, name: 'Name on card' });
  const number = String(body.cardNumber || '').replace(/\s+/g, '');
  if (!/^\d{13,19}$/.test(number) || !luhn(number)) throw bad('Card number is not valid (demo tip: use 4242 4242 4242 4242)');
  const m = String(body.expiry || '').match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) throw bad('Expiry must be MM/YY');
  const exp = new Date(2000 + Number(m[2]), Number(m[1]), 1);
  if (exp < new Date()) throw bad('Card has expired');
  if (!/^\d{3,4}$/.test(String(body.cvc || ''))) throw bad('CVC must be 3 or 4 digits');
  tx(() => {
    db.prepare("UPDATE users SET plan = 'plus', plus_since = datetime('now') WHERE id = ?").run(ctx.user.id);
    db.prepare("INSERT INTO payments (user_id, amount, card_last4, status) VALUES (?, ?, ?, 'demo')").run(ctx.user.id, L.PLUS_PRICE, number.slice(-4));
  });
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
  return { user: publicUser(L.getContext(fresh)) };
});

route('POST', '/api/billing/cancel', async (req, res, { ctx }) => {
  db.prepare("UPDATE users SET plan = 'free', plus_since = NULL WHERE id = ?").run(ctx.user.id);
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
  return { user: publicUser(L.getContext(fresh)) };
});

// ---------------- static files ----------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};
function serveStatic(req, res, pathname) {
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/app' || pathname === '/app/') pathname = '/app.html';
  const file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return notFound(res);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res);
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(file).pipe(res);
  });
}
function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<h1>404</h1><p>Page not found. <a href="/">Back to FreshTrack</a></p>');
}

// ---------------- server ----------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);
    return serveStatic(req, res, url.pathname);
  }
  try {
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) throw new HttpError(404, 'Not found');
    // CSRF protection: state-changing requests must be JSON (cannot be sent by a plain cross-site form)
    if (req.method !== 'GET' && !(req.headers['content-type'] || '').includes('application/json')) {
      throw new HttpError(415, 'Content-Type must be application/json');
    }
    const m = url.pathname.match(r.re);
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const body = req.method === 'GET' ? {} : await readBody(req);
    let ctx = null;
    const user = sessionUser(req);
    if (user) ctx = L.getContext(user);
    if (r.auth && !ctx) throw new HttpError(401, 'Please log in');
    const out = await r.handler(req, res, { body, params, query: url.searchParams, ctx });
    send(res, 200, out);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    send(res, status, { error: status === 500 ? 'Something went wrong' : e.message, ...(e.extra || {}) });
  }
});

// clean expired sessions hourly
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()), 3600000).unref();

server.listen(PORT, () => {
  console.log(`\n  🥬 FreshTrack is running at http://localhost:${PORT}`);
  console.log(`     Demo login: ${DEMO_EMAIL} / ${DEMO_PASSWORD} (or click "Try the demo")\n`);
});
