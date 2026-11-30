// Creates / resets the demo account used for presentations
const { db, tx } = require('./db');
const { CATALOG_BY_KEY, RECIPES } = require('./seed-data');
const { today, addDays, round } = require('./logic');

const DEMO_EMAIL = 'demo@freshtrack.my';
const DEMO_PASSWORD = 'demo1234';

// Demo QR containers: fixed codes so printed demo stickers always work
const DEMO_CONTAINERS = [
  ['A', 'FT-DEMOA', '1.0 L', 'fridge'], ['B', 'FT-DEMOB', '1.5 L', 'fridge'], ['C', 'FT-DEMOC', '1.5 L', 'fridge'],
  ['D', 'FT-DEMOD', '500 ml', 'fridge'], ['E', 'FT-DEMOE', '1.0 L', 'fridge'], ['F', 'FT-DEMOF', '500 ml', 'freezer'],
  ['G', 'FT-DEMOG', '1.0 L', 'fridge'], ['H', 'FT-DEMOH', '1.5 L', 'fridge'], ['I', 'FT-DEMOI', '1.0 L', 'fridge'],
];

// [catalog key, qty, days until expiry, storage, container letter]
const DEMO_ITEMS = [
  ['bean_sprouts', 1, -1, 'fridge', 'G'],
  ['spinach', 1, 0, 'fridge', 'B'],
  ['chicken', 1, 1, 'fridge', 'A'],
  ['kangkung', 1, 1, 'fridge', 'C'],
  ['milk', 1, 2, 'fridge'],
  ['banana', 4, 2, 'counter'],
  ['tofu', 2, 3, 'fridge', 'D'],
  ['bread', 1, 3, 'counter'],
  ['papaya', 1, 4, 'counter'],
  ['broccoli', 1, 4, 'fridge', 'H'],
  ['tomato', 4, 5, 'fridge'],
  ['cucumber', 2, 5, 'fridge', 'I'],
  ['yogurt', 3, 6, 'fridge'],
  ['chili', 1, 8, 'fridge'],
  ['eggs', 10, 12, 'fridge'],
  ['carrot', 3, 18, 'fridge'],
  ['potato', 5, 20, 'pantry'],
  ['onion', 4, 25, 'pantry'],
  ['garlic', 2, 40, 'pantry'],
  ['rice', 2, 200, 'pantry'],
];

// Simple deterministic pseudo-random so the demo looks the same every reset
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

function seedDemoData(user) {
  const t = today();
  const hid = user.household_id;
  tx(() => {
    for (const tbl of ['items', 'item_events', 'shopping', 'orders']) db.prepare(`DELETE FROM ${tbl} WHERE household_id = ?`).run(hid);
    db.prepare("DELETE FROM containers WHERE household_id = ? OR code LIKE 'FT-DEMO%'").run(hid);
    const insC = db.prepare("INSERT INTO containers (code, household_id, name, size, location, product, claimed_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))");
    const cid = {};
    for (const [letter, code, size, loc] of DEMO_CONTAINERS) cid[letter] = Number(insC.run(code, hid, `Container ${letter}`, size, loc, 'ABCD'.includes(letter) ? 'Starter Set' : 'Single Container').lastInsertRowid);
    for (const tbl of ['meal_logs', 'meal_plans', 'notif_reads']) db.prepare(`DELETE FROM ${tbl} WHERE user_id = ?`).run(user.id);
    db.prepare("UPDATE users SET plan = 'free', plus_since = NULL, cal_goal = 1800, protein_goal = 90, carbs_goal = 220, fat_goal = 60, sugar_goal = 30, diet = 'any', remind_days = 3 WHERE id = ?").run(user.id);

    const insItem = db.prepare(`INSERT INTO items (household_id, added_by, name, catalog_key, category, qty, unit, price, storage, purchase_date, expiry_date, container_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const [k, qty, d, storage, box] of DEMO_ITEMS) {
      const c = CATALOG_BY_KEY[k];
      const purchased = addDays(t, Math.min(-1, d - c.d));
      insItem.run(hid, user.id, c.n, k, c.c, qty, c.u, round(c.p * qty), storage, purchased, addDays(t, d), box ? cid[box] : null);
    }
    db.prepare("INSERT INTO orders (user_id, household_id, product_id, product_name, qty, containers, amount, created_at) VALUES (?, ?, 'starter', 'Starter Set', 1, 4, 49, datetime('now', '-60 days'))").run(user.id, hid);
    db.prepare("INSERT INTO orders (user_id, household_id, product_id, product_name, qty, containers, amount, created_at) VALUES (?, ?, 'single', 'Single Container', 5, 5, 64.5, datetime('now', '-20 days'))").run(user.id, hid);

    // 8 weeks of history with an improving waste trend
    const insEv = db.prepare(`INSERT INTO item_events (household_id, user_id, name, catalog_key, category, type, qty, unit, value, reason, date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const rand = rng(42);
    const keys = Object.keys(CATALOG_BY_KEY);
    const wasteProne = ['spinach', 'kangkung', 'bean_sprouts', 'bread', 'milk', 'banana', 'lettuce', 'papaya', 'tofu'];
    const reasons = ['expired', 'expired', 'spoiled', 'forgot', 'bought too much'];
    for (let day = 55; day >= 1; day--) {
      const date = addDays(t, -day);
      const usedToday = 1 + Math.floor(rand() * 3);
      for (let i = 0; i < usedToday; i++) {
        const c = CATALOG_BY_KEY[keys[Math.floor(rand() * keys.length)]];
        insEv.run(hid, user.id, c.n, c.k, c.c, 'used', 1, c.u, c.p, null, date);
      }
      const wasteChance = 0.75 - (55 - day) * 0.011; // falls from ~75% to ~15%
      if (rand() < wasteChance) {
        const c = CATALOG_BY_KEY[wasteProne[Math.floor(rand() * wasteProne.length)]];
        insEv.run(hid, user.id, c.n, c.k, c.c, 'wasted', 1, c.u, c.p, reasons[Math.floor(rand() * reasons.length)], date);
      }
    }

    // Today's meals
    const insMeal = db.prepare(`INSERT INTO meal_logs (user_id, date, meal_type, name, calories, protein, carbs, fat, sugar, recipe_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const oats = RECIPES.find((r) => r.id === 'r15');
    insMeal.run(user.id, t, 'breakfast', oats.n, ...oats.nu, oats.id);
    const bowl = RECIPES.find((r) => r.id === 'r06');
    insMeal.run(user.id, t, 'lunch', bowl.n, ...bowl.nu, bowl.id);
    // Past 6 days of logs for weekly chart
    const rand2 = rng(7);
    for (let d = 1; d <= 6; d++) {
      const date = addDays(t, -d);
      for (const mt of ['breakfast', 'lunch', 'dinner']) {
        const r = RECIPES[Math.floor(rand2() * RECIPES.length)];
        insMeal.run(user.id, date, mt, r.n, ...r.nu, r.id);
      }
    }

    const insShop = db.prepare('INSERT INTO shopping (household_id, name, qty, catalog_key) VALUES (?, ?, ?, ?)');
    insShop.run(hid, 'Rolled oats', '1 pack', 'oats');
    insShop.run(hid, 'Sweet potato (Keledek)', '3 pcs', 'sweet_potato');
  });
}

module.exports = { DEMO_EMAIL, DEMO_PASSWORD, seedDemoData };
