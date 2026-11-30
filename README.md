# 🥬 FreshTrack — Smart QR Food Containers

**FoodSync Technologies Sdn. Bhd.** · ENT course project

FreshTrack sells **smart food containers**. Every container has its **own unique QR code** (Container A has one code, Container B has a different one). Users put food in a container, scan its QR code, and the **free FreshTrack app** remembers what's inside, ranks everything by expiry date, reminds them before it goes bad and suggests what to cook. It also tracks calories, protein and sugar, and plans meal prep.

**What makes it special:** a *Priority-Based Food Management System* that ranks food by expiry date, highlights what to use first, recommends recipes that use up the food closest to expiring, and tracks food waste so you can shop smarter.

---

## ▶ How to run it (2 minutes)

1. Install **Node.js 22.13 or newer** (the LTS version from https://nodejs.org).
2. Open a terminal inside this folder and run:

   ```bash
   npm start
   ```

3. Open **http://localhost:3000**.

There are **no packages to install**. FreshTrack only uses Node's built-in web server and built-in SQLite database (`data/freshtrack.db`, created automatically). The QR code generator is included in `public/js/qr.js`.

### Demo account (for presentations)
Click **"Try the live demo"** on the website, or log in with `demo@freshtrack.my` / `demo1234`.

The demo has 9 activated containers with fixed codes (plus other food that is not in a container):

| Container | Code | Holds |
|---|---|---|
| Container A | `FT-DEMOA` | Chicken (expires tomorrow) |
| Container B | `FT-DEMOB` | Bayam (expires today) |
| Container C | `FT-DEMOC` | Kangkung |
| Container D | `FT-DEMOD` | Tauhu |
| Container E | `FT-DEMOE` | Empty |
| Container F | `FT-DEMOF` | Empty (freezer) |
| Container G | `FT-DEMOG` | Taugeh (expired) |
| Container H | `FT-DEMOH` | Broccoli |
| Container I | `FT-DEMOI` | Timun |

**Printable stickers:** open **`/samples.html`** (also linked in the website footer) and print it. It has QR labels for the demo containers A to I plus 6 brand-new codes that you can activate live. Stick them on real containers and scan them during your presentation.

**Settings → Reset demo data** restores everything before you present.

---

## 📦 The container flow

| Step | What happens |
|---|---|
| 1. Each container has a QR code | Every container (and every QR sticker) has a unique code such as `FT-7K2M9Q`, printed under the QR |
| 2. User scans the QR | In the app, tap **📷 Scan QR**. Or point the phone's normal camera at the lid: the QR is a link (`/c/FT-7K2M9Q`) that opens FreshTrack on that container |
| 3. App identifies the container | FreshTrack looks the code up in the database: **your container** (shows what's inside), **new container** (activate it once), **someone else's** (blocked), or **unknown code** |
| 4. Add food into the container | Food name, quantity, expiry date and storage location. Expiry, unit and price auto-fill for 44 Malaysian groceries |

Rules:
- **One food per container.** To add new food, first mark the current food as used or wasted, or take it out of the container.
- When food is used up, the container automatically shows as **empty**, ready to refill.
- **＋ Add food** first asks where the food goes: an empty container, or **Not in a container** (eggs in the tray, rice in its bag).
- **Inventory** shows every container as a card (most urgent first) plus a **Not in a container** card. Tap a card to see or add food. It can also **print QR labels** (3 per row, about 4 cm each).
- **＋ Add QR stickers** creates new codes for containers you already own.

**Scanning in the browser:** the in-app camera scanner uses the browser's built-in QR reader (available in Chrome on Android). Where it isn't available (e.g. iPhone Safari), the phone's camera app works instead, or you can type the code. The camera needs HTTPS, which your Render link already has.

---

## 💰 Business model: sell containers, app is free

The FreshTrack app is **free with every feature unlocked**. Revenue comes from container sets (proposed prices):

| Product | Contents | Price |
|---|---|---|
| Starter Set | 2 × 500 ml, 2 × 1.0 L | RM49.00 |
| Family Set | 2 × 500 ml, 4 × 1.0 L, 2 × 1.5 L | RM89.00 |
| Meal Prep Set | 10 × 750 ml | RM99.00 |
| Single Container | 1 × 1.0 L | RM12.90 |
| QR Sticker Pack | 10 stickers for your own boxes | RM9.90 |

The **Shop containers** page has a **simulated checkout** (FPX, e-wallet or card, delivery address). No real payment is made: the ordered containers are added to the account straight away so their QR labels can be printed. Prices and products are in the `PRODUCTS` list in `server.js`.

---

## 🧭 Full user flow

1. Register / Login
2. Home dashboard (priority list, containers in use, nutrition, recipes)
3. Scan a container's QR code
4. App identifies the container
5. Add food into the container
6. Monitor expiry dates and receive notifications
7. Use recipes / update inventory (cooking empties the container automatically)
8. View food waste analytics

All other features stay: alerts and browser notifications, 24 local recipes ranked by expiring food, nutrition tracking with "what should I eat next?", weekly meal prep planner, smart shopping list, waste analytics and household sharing.

## 🧠 Priority system

- **Ranking:** soonest expiry first; ties go to the item worth more RM.
- **Status:** `expired` (< 0 days), `today` (0), `urgent` (1–2), `soon` (within the reminder window), `fresh`.
- **Recipe score:** `coverage × 10 + Σ urgency × 1.5`, so recipes that use up urgent food rise to the top.

## 📁 Project structure

```
freshtrack/
├── server.js            # HTTP server, auth, API routes (containers, QR scan, shop, ...)
├── src/
│   ├── db.js            # SQLite schema (+ automatic upgrade of older databases)
│   ├── logic.js         # priority engine, recipe matching, analytics, notifications
│   ├── seed-data.js     # 44-item grocery catalogue + 24 recipes with nutrition
│   └── demo.js          # demo account with containers A–F
├── public/
│   ├── index.html       # landing page
│   ├── app.html         # the web app
│   ├── samples.html     # printable sample QR stickers
│   ├── js/qr.js         # built-in QR code generator (no packages)
│   ├── js/app.js        # app screens
│   └── css/             # styles (including print layout for QR labels)
└── data/                # database (created on first run)
```

## 🌐 Updating the live website (Render)

1. Upload the changed files to your GitHub repository: **Add file → Upload files**, then drag in the contents of this folder, but **not** the `data` folder.
2. On Render: **Manual Deploy → Deploy latest commit** (or it updates automatically if GitHub is linked).

Existing databases are upgraded automatically. On the free Render plan the database resets when the server sleeps, so use the demo account and `/samples.html` stickers for presentations.

## 🔒 Security notes
- Passwords are hashed with scrypt. Sessions use random tokens in HttpOnly, SameSite cookies.
- Containers can only be viewed or changed by the household they belong to. Scanning someone else's container only says it belongs to another household.
- API writes must be JSON; login is rate-limited; all output is escaped.
- The shop checkout is a simulation: no card or bank details are collected.

© 2026 FoodSync Technologies Sdn. Bhd.
