# 🥬 FreshTrack — Smart Food Inventory

**FoodSync Technologies Sdn. Bhd.** · ENT course project

FreshTrack helps households keep track of their groceries, watch expiry dates, get reminders, and make better use of their ingredients. It is also a healthy-eating app: it tracks calories, protein and sugar, plans meal prep, and suggests what to cook.

**What makes it special:** a *Priority-Based Food Management System*. FreshTrack ranks every item by expiry date, highlights what to use first, recommends recipes that use up the food closest to expiring, and tracks food waste so you can shop smarter.

---

## ▶ How to run it (2 minutes)

1. Install **Node.js 22.13 or newer** (the LTS version from https://nodejs.org is fine).
2. Unzip this folder, open a terminal inside it, and run:

   ```bash
   npm start
   ```

3. Open **http://localhost:3000** in your browser.

That's it. There are **no packages to install**. FreshTrack uses only Node's built-in web server and its built-in SQLite database, which is created automatically in `data/freshtrack.db`.

> On Windows you can also double-click a terminal in the folder and type `npm start`.
> To use another port: `PORT=8080 npm start` (Mac/Linux) or `set PORT=8080 && npm start` (Windows).

### Demo account (for presentations)
Click **"Try the live demo"** on the website, or log in with:

- Email: `demo@freshtrack.my`
- Password: `demo1234`

The demo account comes with 20 grocery items, 8 weeks of waste history and today's meals. It starts on the **Free** plan, so you can show the upgrade flow. Go to **Settings → Reset demo data** to restore it before presenting.

**Test card for the (simulated) Plus checkout:** `4242 4242 4242 4242`, any future expiry date (e.g. `12/29`), any CVC. No real payment is processed.

---

## 🧭 User flow (as planned)

| Step | Where in the app |
|---|---|
| 1. Register / Login | `/app#/register`, `/app#/login` (passwords hashed with scrypt, secure session cookies) |
| 2. Home Dashboard | Stats, "Use these first" priority list, today's nutrition, recipe picks, 30-day waste |
| 3. Add Food Items | "＋ Add food" → pick from 45 Malaysian groceries; the expiry date, unit and price fill in automatically |
| 4. Monitor Expiry Dates | Inventory ranked by priority: Expired → Use today → Urgent → Use soon → Fresh |
| 5. Receive Notifications | Alerts page + bell badge + optional browser notifications (reminder window set in Settings) |
| 6. Use Recipes / Update Inventory | 24 local and healthy recipes ranked by expiring ingredients. "Cook this" deducts the ingredients and logs calories |
| 7. View Food Waste Analytics | Waste rate, RM used vs wasted, weekly trend, top wasted foods, reasons, insights |

## 💎 Free vs Plus (enforced by the server)

| Feature | Free (RM0) | Plus (RM5.90/month) |
|---|---|---|
| Food inventory | Up to 25 items | Unlimited |
| Priority ranking & expiry reminders | ✓ | ✓ |
| Shopping list | Basic (+ "you already have this" warning) | + Smart recommendations (restock / buy less / complete a recipe) |
| Recipe suggestions | Top 3 matches | Full library + diet filters (vegetarian, high protein, low sugar, low calorie, quick, meal prep) |
| Nutrition | Calorie tracking + 1 "what to eat" pick | Full macros (protein, carbs, fat, sugar), 4 personalised picks, 7-day chart |
| Meal prep planner | — | Auto-plans 7 days around expiring food and calorie goal; sends missing items to the shopping list |
| Food waste analytics | 30-day summary | 8-week trends, categories, top wasted foods, reasons, insights |
| Household sharing | Can join a Plus household | Invite code; one plan covers all members |

## 🧠 How the priority system works

- **Ranking:** items are sorted by days until expiry. When two items expire on the same day, the one worth more RM ranks higher.
- **Status:** `expired` (< 0 days), `today` (0), `urgent` (1–2), `soon` (up to your reminder window), `fresh`.
- **Recipe score:** `coverage × 10 + Σ urgency × 1.5`. The urgency weight is 5 (today) → 4 (1 day) → 3 (2 days) → 2 (≤4) → 1 (≤7) → 0.3. So recipes that use up the most urgent food rise to the top.
- **Cooking:** deducts realistic amounts from inventory (e.g. "3 eggs" removes 3 eggs, "½ onion" removes 0.5) and records them as *used*, which counts as food rescued in the analytics.
- **Waste tracking:** every "Use" or "Waste" action becomes an event with its RM value. These events drive the analytics and the smart shopping tips.

## 📁 Project structure

```
freshtrack/
├── server.js            # HTTP server, auth, all API routes
├── src/
│   ├── db.js            # SQLite schema (node:sqlite)
│   ├── logic.js         # priority engine, recipe matching, analytics, notifications
│   ├── seed-data.js     # 45-item grocery catalogue + 24 recipes with nutrition
│   └── demo.js          # demo account seed data
├── public/
│   ├── index.html       # marketing landing page
│   ├── app.html         # the web app (single-page app)
│   ├── css/             # base.css, landing.css, app.css
│   ├── js/              # landing.js, app.js
│   └── logo.svg
└── data/                # database file (created on first run)
```

## 🌐 Putting it online (optional)

Any host that runs Node 22.13+ works. On **Render** or **Railway**:
- Build command: *(none)* · Start command: `npm start`
- Add a **persistent disk** and set `DB_PATH=/var/data/freshtrack.db` so accounts survive restarts.
- Set `COOKIE_SECURE=1` when the site is served over HTTPS.

## 🔒 Security notes
- Passwords are hashed with scrypt and a random salt per user. Sessions use random 256-bit tokens in HttpOnly, SameSite=Lax cookies.
- API writes must be JSON (blocks cross-site form attacks). Login and register are rate-limited.
- All data is scoped to the user's household. HTML output is escaped.
- The checkout is a **simulation** for the course: only the last 4 digits of the card are stored, and no real payment is processed.

## ⚠️ Disclaimers
Nutrition values are approximate averages for everyday tracking. They are not medical advice. The Malaysian food-waste figures on the landing page are SWCorp figures reported by The Star (2021) and the New Straits Times (June 2026).

© 2026 FoodSync Technologies Sdn. Bhd.
