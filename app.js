/* ExpenseTracker — vanilla JS + localStorage. No backend, no build step. */
"use strict";

const KEY = "expense-tracker-entries-v1";
const $ = (id) => document.getElementById(id);

/* Saving must never crash the app. localStorage.setItem throws when
   the storage is full or blocked (private mode, a browser policy),
   and every save used to call it bare: adding an entry then died
   halfway -- the entry was in memory but never rendered, and the
   next reload lost it with no explanation. Worse, the load-time
   write-back of cleaned data sat inside load()'s try, so a failed
   write-back was caught as if the stored data itself was unreadable
   and the whole list came back empty. So every write now goes
   through storeValue(): tryStore() is the pure, DOM-free core (true
   when the value landed), and a failure is remembered per key and
   shown in #storageWarn until a later save of that key succeeds --
   the change stays on screen, and the warning says plainly that it
   may not survive a reload. */
function tryStore(storage, key, value) {
  try { storage.setItem(key, value); return true; }
  catch { return false; }
}
const storageFailures = new Set();
function storeValue(key, value) {
  let ok = false;
  try { ok = tryStore(localStorage, key, value); } catch { ok = false; }
  if (ok) storageFailures.delete(key); else storageFailures.add(key);
  const el = typeof document !== "undefined" && document.getElementById("storageWarn");
  if (el) el.textContent = storageFailures.size
    ? "\u26a0\ufe0f Couldn't save to this browser's storage (it may be full or blocked) "
      + "\u2014 changes are kept on screen but may not survive a reload. "
      + "Export a CSV to keep a copy."
    : "";
  return ok;
}

let entries = load();

/* Entry ids must be unique: two entries created in the same millisecond
   (a fast double-click on Duplicate, a recurring batch, a CSV import)
   used to share a Date.now() id, so editing or deleting one could act
   on the wrong row. nextId() is strictly increasing — never below the
   last id handed out — and rememberIds() keeps it above every id
   already stored, so a new id can never collide with an old one. */
let lastId = 0;
function nextId() {
  lastId = Math.max(Date.now(), lastId + 1);
  return lastId;
}
function rememberIds(list) {
  for (const x of list) if (x.id > lastId) lastId = x.id;
}

/* Pure helper (DOM-free, unit-testable in node): the usable entries in
   a stored list. Rejecting bad amounts at entry time (isValidAmount)
   stops new corruption, but a row already saved with amount null --
   what JSON.stringify made of an Infinity amount before that check
   existed -- stayed in localStorage forever, turning every total NaN
   on every load; a row with no date crashed render() outright on
   x.date.startsWith. So loading now drops rows the app cannot use
   (not an object, unknown type, empty title, amount not a finite
   number above 0, impossible date, a currency the app doesn't know
   -- the same call CSV import makes, rather than misstating it as
   PKR) and repairs what it safely can: a numeric-string amount
   becomes a number, an unpadded date is normalised, a missing
   category becomes "Other", a missing currency means PKR (older
   entries), and a missing or duplicate id gets a fresh one above
   every id already present, so edit/delete can never hit two rows.
   Extra fields (sample, recurringId) are kept as they are. */
function sanitizeEntries(list) {
  if (!Array.isArray(list)) return [];
  const cleaned = [];
  for (const x of list) {
    if (!x || typeof x !== "object") continue;
    if (x.type !== "income" && x.type !== "expense") continue;
    const title = typeof x.title === "string" ? x.title.trim() : "";
    const amount = Number(x.amount);
    const date = normalizeDateStr(x.date);
    const currency = typeof x.currency === "string" && x.currency
      ? x.currency.toUpperCase() : "PKR";
    if (!title || !isValidAmount(amount) || !date) continue;
    if (currency !== "PKR" && currency !== "USD" && currency !== "EUR") continue;
    const category = typeof x.category === "string" && x.category.trim()
      ? x.category.trim() : "Other";
    cleaned.push({ ...x, type: x.type, title, amount, currency, category, date });
  }
  let maxId = 0;
  for (const x of cleaned)
    if (Number.isFinite(x.id) && x.id > maxId) maxId = x.id;
  const seen = new Set();
  for (const x of cleaned) {
    if (!Number.isFinite(x.id) || x.id <= 0 || seen.has(x.id)) x.id = ++maxId;
    seen.add(x.id);
  }
  return cleaned;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    const cleaned = sanitizeEntries(JSON.parse(raw));
    // Write the cleaned list back, so a corrupted row is gone for
    // good instead of being re-dropped (and re-counted) every load.
    if (raw !== null && JSON.stringify(cleaned) !== raw)
      storeValue(KEY, JSON.stringify(cleaned));
    return cleaned;
  } catch { return []; }
}
function save() { storeValue(KEY, JSON.stringify(entries)); }

/* Pure helper (DOM-free, unit-testable in node): an amount the app can
   actually store. `amount > 0` alone let Infinity through — a CSV row
   with amount "1e999" (or a 400-digit number) parses to Infinity,
   which JSON.stringify saves as null, so the entry came back from
   localStorage with amount null and every total turned NaN. */
function isValidAmount(n) {
  return Number.isFinite(n) && n > 0;
}

/* --- Monthly budgets per category --- */
const BUDGET_KEY = "expense-tracker-budgets-v1";
let budgets = loadBudgets();

/* Pure helper (DOM-free, unit-testable in node): the usable budgets in
   a stored map, category -> monthly limit in PKR. Entries are
   sanitised on load (sanitizeEntries) but budgets were not: a limit
   saved as null (what JSON made of an Infinity before isValidAmount)
   rendered as "Rs NaN" forever, and a stored value that was not a
   plain object at all (an array, a string) made every later
   budgets[category] write land somewhere renderBudgets never reads.
   So loading now drops limits that are not a finite number above 0
   and categories that are blank, repairs a numeric-string limit and
   a padded category name, and writes the cleaned map back. The map
   has no prototype: a custom category can be named anything a CSV
   import carries, and on a plain object budgets["__proto__"] = 5000
   is silently swallowed by the prototype setter (the budget never
   saves), while budgets["toString"] reads back as a function. */
function sanitizeBudgets(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return Object.create(null);
  const cleaned = Object.create(null);
  for (const [category, limit] of Object.entries(map)) {
    const name = category.trim();
    const value = Number(limit);
    if (!name || !isValidAmount(value)) continue;
    cleaned[name] = value;
  }
  return cleaned;
}

function loadBudgets() {
  try {
    const raw = localStorage.getItem(BUDGET_KEY);
    const cleaned = sanitizeBudgets(JSON.parse(raw));
    if (raw !== null && JSON.stringify(cleaned) !== raw)
      storeValue(BUDGET_KEY, JSON.stringify(cleaned));
    return cleaned;
  } catch { return Object.create(null); }
}
function saveBudgets() { storeValue(BUDGET_KEY, JSON.stringify(budgets)); }

/* Pure helper (kept DOM-free so it can be unit-tested in node). */
function budgetProgress(spent, limit) {
  if (!(limit > 0)) return { pct: 0, remaining: 0, over: 0, status: "none" };
  const pct = Math.round((spent / limit) * 100);
  if (spent > limit) return { pct, remaining: 0, over: spent - limit, status: "over" };
  if (pct >= 80) return { pct, remaining: limit - spent, over: 0, status: "warn" };
  return { pct, remaining: limit - spent, over: 0, status: "ok" };
}

function setBudget(e) {
  e.preventDefault();
  const category = $("budgetCategory").value;
  const limit = parseFloat($("budgetAmount").value);
  if (!category || !isValidAmount(limit)) return;
  budgets[category] = toPKR(limit, displayCurrency); // store in PKR
  saveBudgets();
  $("budgetForm").reset();
  render();
}

/* Pure helper (DOM-free, unit-testable in node): what happens to a
   category's budget if `entry` is added — null when the entry isn't an
   expense dated in `monthStr`, or the category has no budget. Otherwise
   the budget limit, spend before/after adding, and the status from
   budgetProgress ("ok" below 80%, "warn" at 80%+, "over" past the limit). */
function budgetCheckForEntry(budgetMap, monthEntries, entry, monthStr) {
  if (!entry || entry.type !== "expense") return null;
  if (!entry.date || !String(entry.date).startsWith(monthStr)) return null;
  // Own property only: on a plain map, a category named "toString"
  // would otherwise read back as the inherited function.
  const limit = budgetMap && Object.prototype.hasOwnProperty.call(budgetMap, entry.category)
    ? budgetMap[entry.category] : undefined;
  if (!(limit > 0)) return null;
  const spent = monthEntries
    .filter((x) => x.type === "expense" && x.category === entry.category
      && x.date && x.date.startsWith(monthStr))
    .reduce((s, x) => s + entryPKR(x), 0);
  const spentAfter = spent + entryPKR(entry);
  const p = budgetProgress(spentAfter, limit);
  return { category: entry.category, limit, spentBefore: spent,
           spentAfter, pct: p.pct, status: p.status };
}

/* Show (or clear) the budget warning under the entry form: adding an
   expense that takes its category to 80%+ of its monthly budget, or
   over it, says so right where the entry was just added. */
function showBudgetWarning(check) {
  const el = $("budgetWarn");
  if (!check || check.status === "ok") { el.textContent = ""; return; }
  el.textContent = check.status === "over"
    ? "⚠️ This pushes " + check.category + " over its " + fmt(check.limit)
      + " budget by " + fmt(check.spentAfter - check.limit) + "."
    : "⚠️ This takes " + check.category + " to " + check.pct + "% of its "
      + fmt(check.limit) + " budget.";
}

/* Removing a budget is destructive too, so it asks first — same
   confirmDelete helper as deleting an entry or a recurring entry.
   `ask` defaults to the browser confirm dialog; tests can pass a stub. */
function removeBudget(category, ask) {
  if (!confirmDelete(category + " budget", ask)) return; // user cancelled
  delete budgets[category];
  saveBudgets();
  render();
}

function renderBudgets(monthEntries) {
  const wrap = $("budgets");
  wrap.innerHTML = "";
  const names = Object.keys(budgets).sort();
  $("budgetsEmptyMsg").style.display = names.length ? "none" : "block";
  for (const cat of names) {
    const limit = budgets[cat];
    const spent = monthEntries.filter((x) => x.type === "expense" && x.category === cat)
      .reduce((s, x) => s + entryPKR(x), 0);
    const p = budgetProgress(spent, limit);
    const row = document.createElement("div");
    row.className = "budget-row";
    row.innerHTML =
      `<div class="budget-top"><strong></strong><small></small><button class="del" title="Remove budget">✕</button></div>` +
      `<div class="bar"><div class="bar-fill"></div></div>` +
      `<p class="budget-note"></p>`;
    row.querySelector("strong").textContent = cat;
    row.querySelector("small").textContent = fmt(spent) + " of " + fmt(limit) + " (" + p.pct + "%)";
    const fill = row.querySelector(".bar-fill");
    fill.style.width = Math.min(100, p.pct) + "%";
    if (p.status !== "ok") fill.classList.add(p.status);
    const note = row.querySelector(".budget-note");
    if (p.status === "over") { note.textContent = "Over budget by " + fmt(p.over); note.classList.add("over"); }
    else note.textContent = fmt(p.remaining) + " left this month";
    row.querySelector(".del").addEventListener("click", () => removeBudget(cat));
    wrap.appendChild(row);
  }
}
/* --- end budgets --- */

/* --- Multi-currency: amounts are stored in the currency they were entered
   in; every total converts through PKR (the base currency) at fixed
   reference rates. Older entries without a currency are treated as PKR. --- */
const CURRENCIES = {
  PKR: { symbol: "Rs", rate: 1 },
  USD: { symbol: "$", rate: 278 },
  EUR: { symbol: "€", rate: 300 },
};
const CURRENCY_KEY = "expense-tracker-currency-v1";
let displayCurrency = loadCurrency();

/* Pure helper (DOM-free, unit-testable in node): true only for a
   currency the app actually ships. A plain CURRENCIES[code] lookup
   also answers for names inherited from Object.prototype --
   "toString", "constructor", "hasOwnProperty" -- so a stored display
   currency of "toString" (corrupted storage, another tool sharing
   the key) passed the old check, and every amount then formatted
   with an undefined symbol ("undefined 1,000") while the currency
   select showed nothing selected. Own properties only, the same
   call budgetCheckForEntry makes for category names. */
function isKnownCurrency(code) {
  return Object.prototype.hasOwnProperty.call(CURRENCIES, code);
}

function loadCurrency() {
  try {
    const c = localStorage.getItem(CURRENCY_KEY);
    return isKnownCurrency(c) ? c : "PKR";
  } catch { return "PKR"; }
}
function saveCurrency() { storeValue(CURRENCY_KEY, displayCurrency); }

/* Pure helpers (DOM-free, unit-testable in node). */
function toPKR(amount, currency) {
  return amount * (isKnownCurrency(currency) ? CURRENCIES[currency] : CURRENCIES.PKR).rate;
}
function fromPKR(pkr, currency) {
  return pkr / (isKnownCurrency(currency) ? CURRENCIES[currency] : CURRENCIES.PKR).rate;
}
function entryPKR(x) { return toPKR(x.amount, x.currency || "PKR"); }

/* Pure helper (DOM-free, unit-testable in node): the amount as it was
   entered — "" when the entry's currency is the display currency,
   otherwise e.g. "USD 10", so a converted total never hides what was
   actually typed (Rs 2,780 could be USD 10 or EUR 9.27). */
function originalAmountNote(x) {
  const c = x.currency || "PKR";
  if (c === displayCurrency) return "";
  return c + " " + Number(x.amount)
    .toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/* Format a PKR amount in the selected display currency. Whole amounts
   stay whole; anything with pence/cents keeps up to two decimals, so a
   small amount never rounds away to nothing (Rs 100 used to show as
   "$ 0" in USD, and Rs 1000 as "$ 4" instead of "$ 3.6"). */
const fmt = (n) => {
  const c = isKnownCurrency(displayCurrency) ? CURRENCIES[displayCurrency] : CURRENCIES.PKR;
  return c.symbol + " " + fromPKR(n, displayCurrency)
    .toLocaleString("en-US", { maximumFractionDigits: 2 });
};

function setCurrency(code) {
  if (!isKnownCurrency(code)) return;
  displayCurrency = code;
  saveCurrency();
  $("currencySelect").value = code;
  updateCurrencyPlaceholders();
  render();
}

/* Pure helper (DOM-free, unit-testable in node): the placeholder for
   an amount field entered in `currency` -- its own symbol, with the
   same PKR fallback as everywhere else for a code the app doesn't
   ship. */
function amountPlaceholder(currency) {
  const c = isKnownCurrency(currency) ? CURRENCIES[currency] : CURRENCIES.PKR;
  return "Amount (" + c.symbol + ")";
}

/* Each amount field is labelled with the currency its amount is
   actually entered in. The entry and recurring amounts are typed in
   the currency picked beside them, but their placeholders used to
   follow the display currency: with PKR on display, picking USD for
   an entry still left "Amount (Rs)" in the box, inviting a dollar
   amount to be typed (and stored) as if it were rupees. Only the
   budget limit is entered in the display currency (setBudget
   converts it to PKR), so only its placeholder follows the display. */
function updateCurrencyPlaceholders() {
  $("amount").placeholder = amountPlaceholder($("currency").value);
  $("recAmount").placeholder = amountPlaceholder($("recCurrency").value);
  const sym = (isKnownCurrency(displayCurrency) ? CURRENCIES[displayCurrency] : CURRENCIES.PKR).symbol;
  $("budgetAmount").placeholder = "Monthly limit (" + sym + ")";
}
/* --- end multi-currency --- */

/* --- Dark/light theme toggle --- */
const THEME_KEY = "expense-tracker-theme-v1";

/* Stored choice wins; otherwise follow the OS preference; dark by default. */
function loadTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === "light" || t === "dark") return t;
  } catch { /* private mode etc. — fall through to the default */ }
  try {
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches)
      return "light";
  } catch { /* matchMedia unavailable — fall through */ }
  return "dark";
}
let theme = loadTheme();

/* Chart colours follow the theme so labels and gridlines stay readable. */
function chartColors() {
  return theme === "light"
    ? { grid: "#d0d7de", muted: "#57606a", text: "#1f2328" }
    : { grid: "#30363d", muted: "#8b949e", text: "#e6edf3" };
}

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  $("themeToggle").textContent = theme === "dark" ? "☀️ Light" : "🌙 Dark";
  $("themeToggle").title = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
}

function toggleTheme() {
  theme = theme === "dark" ? "light" : "dark";
  storeValue(THEME_KEY, theme);
  applyTheme();
  render(); // redraw the charts with the new theme colours
}
/* --- end theme toggle --- */

/* Local date (not UTC): toISOString() is UTC, so in PKT the default date
   and month could still be yesterday — at 00:30 on the 1st it would
   default to the previous month, and a sample entry dated the 1st
   would land on the last day of the month before. */
function localDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}
const todayStr = () => localDateStr(new Date());
const thisMonth = () => todayStr().slice(0, 7); // YYYY-MM

/* --- Recurring entries: auto-added once per month --- */
const RECURRING_KEY = "expense-tracker-recurring-v1";
const REC_APPLIED_KEY = "expense-tracker-recurring-applied-v1";
let recurring = loadRecurring();
let recurringApplied = loadRecurringApplied();
rememberIds(entries.concat(recurring));

/* Pure helpers (DOM-free, unit-testable in node): the usable recurring
   entries and applied-months record in what was stored. Like budgets,
   these were loaded raw while history entries were sanitised, and a
   corrupted recurring row is worse than a corrupted history row: a
   null amount was copied into a fresh history entry every month, a
   non-array list crashed dueRecurring/renderRecurring outright, and
   an applied record whose value was a string made .includes() match
   substrings (so a month could look applied when it was not) while
   .push() on it crashed applyRecurring. So loading now drops rows
   the app cannot use (not an object, unknown type, empty title,
   amount not a finite number above 0, unknown currency), repairs
   what it safely can (numeric-string amount, missing category or
   currency, a day outside 1-31 clamped the way
   recurringDateForMonth already clamps it, missing or duplicate ids
   given fresh ones), keeps only real YYYY-MM months in the applied
   record, de-duplicated, and writes the cleaned values back. */
function sanitizeRecurring(list) {
  if (!Array.isArray(list)) return [];
  const cleaned = [];
  for (const x of list) {
    if (!x || typeof x !== "object") continue;
    if (x.type !== "income" && x.type !== "expense") continue;
    const title = typeof x.title === "string" ? x.title.trim() : "";
    const amount = Number(x.amount);
    const currency = typeof x.currency === "string" && x.currency
      ? x.currency.toUpperCase() : "PKR";
    if (!title || !isValidAmount(amount)) continue;
    if (currency !== "PKR" && currency !== "USD" && currency !== "EUR") continue;
    const category = typeof x.category === "string" && x.category.trim()
      ? x.category.trim() : "Other";
    const rawDay = Math.trunc(Number(x.day));
    const day = Number.isFinite(rawDay)
      ? Math.min(31, Math.max(1, rawDay)) : 1;
    cleaned.push({ ...x, type: x.type, title, amount, currency, category, day });
  }
  let maxId = 0;
  for (const x of cleaned)
    if (Number.isFinite(x.id) && x.id > maxId) maxId = x.id;
  const seen = new Set();
  for (const x of cleaned) {
    if (!Number.isFinite(x.id) || x.id <= 0 || seen.has(x.id)) x.id = ++maxId;
    seen.add(x.id);
  }
  return cleaned;
}

function sanitizeRecurringApplied(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return {};
  const cleaned = {};
  for (const [id, months] of Object.entries(map)) {
    if (!Array.isArray(months)) continue;
    const kept = [...new Set(months.filter((m) =>
      typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)))];
    if (kept.length) cleaned[id] = kept;
  }
  return cleaned;
}

function loadRecurring() {
  try {
    const raw = localStorage.getItem(RECURRING_KEY);
    const cleaned = sanitizeRecurring(JSON.parse(raw));
    if (raw !== null && JSON.stringify(cleaned) !== raw)
      storeValue(RECURRING_KEY, JSON.stringify(cleaned));
    return cleaned;
  } catch { return []; }
}
function loadRecurringApplied() {
  try {
    const raw = localStorage.getItem(REC_APPLIED_KEY);
    const cleaned = sanitizeRecurringApplied(JSON.parse(raw));
    if (raw !== null && JSON.stringify(cleaned) !== raw)
      storeValue(REC_APPLIED_KEY, JSON.stringify(cleaned));
    return cleaned;
  } catch { return {}; }
}
function saveRecurring() { storeValue(RECURRING_KEY, JSON.stringify(recurring)); }
function saveRecurringApplied() { storeValue(REC_APPLIED_KEY, JSON.stringify(recurringApplied)); }

/* Pure helpers (DOM-free, unit-testable in node). */
function daysInMonth(monthStr) {
  const [y, m] = monthStr.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}
function recurringDateForMonth(rec, monthStr) {
  const day = Math.min(Math.max(1, rec.day || 1), daysInMonth(monthStr));
  return monthStr + "-" + String(day).padStart(2, "0");
}
function dueRecurring(list, applied, monthStr) {
  return list.filter((r) => !(applied[r.id] || []).includes(monthStr))
    .map((r) => ({ id: nextId(), recurringId: r.id, type: r.type,
      title: r.title, amount: r.amount, currency: r.currency || "PKR",
      category: r.category,
      date: recurringDateForMonth(r, monthStr) }));
}

/* Adds this month's recurring instances once; a deleted instance is not
   resurrected until next month, because the month stays marked applied. */
function applyRecurring() {
  const month = thisMonth();
  const due = dueRecurring(recurring, recurringApplied, month);
  if (!due.length) return 0;
  entries = due.concat(entries);
  for (const x of due) {
    (recurringApplied[x.recurringId] = recurringApplied[x.recurringId] || []).push(month);
  }
  save();
  saveRecurringApplied();
  return due.length;
}

function addRecurring(e) {
  e.preventDefault();
  const fields = {
    type: $("recType").value,
    title: $("recTitle").value.trim(),
    amount: parseFloat($("recAmount").value),
    currency: $("recCurrency").value,
    category: $("recCategory").value,
    day: parseInt($("recDay").value, 10),
  };
  if (!fields.title || !isValidAmount(fields.amount) || !(fields.day >= 1 && fields.day <= 31)) return;
  if (editingRecurringId !== null) {
    recurring = applyRecurringEdit(recurring, editingRecurringId, fields);
    saveRecurring();
    // This month's instance is already in the history: bring it in
    // line with the edit, or the totals keep the old amount until
    // next month's instance lands.
    const edited = recurring.find((x) => x.id === editingRecurringId);
    if (edited) {
      entries = syncRecurringInstance(entries, edited, thisMonth());
      save();
    }
    cancelRecurringEdit();
    render();
    return;
  }
  recurring.unshift({ id: nextId(), ...fields });
  saveRecurring();
  // Add this month's instance right away: applyRecurring() otherwise
  // only runs on page load, so a salary or bill added mid-month sat
  // at "0 of 1 added for this month" with nothing in the history
  // until the next reload. The applied-months record keeps it to
  // exactly one instance, same as on load.
  applyRecurring();
  $("recurringForm").reset();
  $("recDay").value = 1;
  render();
}

/* --- Edit a recurring entry ---
   Same pattern as editing a history entry: click ✎, change it in the
   same form, save to update it; cancel leaves it untouched. */

/* Pure helper (DOM-free, unit-testable in node): merge `fields` into the
   recurring entry with `id`, keeping its position; an unknown id leaves
   the list alone. */
function applyRecurringEdit(list, id, fields) {
  return list.map((x) => (x.id === id ? { ...x, ...fields } : x));
}

/* Pure helper (DOM-free, unit-testable in node): after a recurring
   entry is edited, update its instance for `monthStr` in the history
   to match — type, title, amount, currency, category and the (clamped)
   day — keeping the instance's own id. Instances from earlier months
   are history and stay as they were, and a deleted instance is not
   resurrected: only a row still carrying this recurringId in that
   month is touched. Editing the rent mid-month used to leave this
   month's row at the old amount, so the cards and budgets disagreed
   with the recurring list until next month. */
function syncRecurringInstance(list, rec, monthStr) {
  return list.map((x) => (x.recurringId === rec.id
      && x.date && x.date.startsWith(monthStr)
    ? { ...x, type: rec.type, title: rec.title, amount: rec.amount,
        currency: rec.currency || "PKR", category: rec.category,
        date: recurringDateForMonth(rec, monthStr) }
    : x));
}

let editingRecurringId = null;

function startRecurringEdit(id) {
  const r = recurring.find((x) => x.id === id);
  if (!r) return;
  editingRecurringId = id;
  $("recType").value = r.type;
  $("recTitle").value = r.title;
  $("recAmount").value = r.amount;
  $("recCurrency").value = r.currency || "PKR";
  $("recCategory").value = r.category;
  $("recDay").value = r.day;
  $("recSubmitBtn").textContent = "Save changes";
  $("cancelRecEditBtn").style.display = "";
  updateCurrencyPlaceholders(); // the currency select was set, not picked
  $("recTitle").focus();
}

function cancelRecurringEdit() {
  editingRecurringId = null;
  $("recurringForm").reset();
  $("recDay").value = 1;
  $("recSubmitBtn").textContent = "Add recurring";
  $("cancelRecEditBtn").style.display = "none";
  updateCurrencyPlaceholders(); // the form reset put the currency back to PKR
}

/* A recurring entry is worth as much as a history entry, so deleting one
   asks first too — same confirmDelete helper, same wording. `ask`
   defaults to the browser confirm dialog; tests can pass a stub. */
function removeRecurring(id, ask) {
  const r = recurring.find((x) => x.id === id);
  if (r && !confirmDelete(r.title, ask)) return; // user cancelled
  recurring = recurring.filter((x) => x.id !== id);
  // Deleting the recurring entry being edited must exit edit mode, or
  // the form stays stuck on "Save changes" with nowhere to save to.
  if (id === editingRecurringId) cancelRecurringEdit();
  saveRecurring();
  render();
}

function renderRecurring() {
  const list = $("recurringList");
  list.innerHTML = "";
  $("recurringEmptyMsg").style.display = recurring.length ? "none" : "block";
  const appliedThisMonth = recurring.filter((r) =>
    (recurringApplied[r.id] || []).includes(thisMonth())).length;
  $("recurringStatus").textContent = recurring.length
    ? appliedThisMonth + " of " + recurring.length + " recurring entries added for this month."
    : "";
  for (const r of recurring) {
    const li = document.createElement("li");
    const note = originalAmountNote(r);
    li.innerHTML =
      `<div class="entry-main"><span></span><small></small></div>` +
      `<div><span class="amt ${r.type === "income" ? "in" : "out"}">${r.type === "income" ? "+" : "−"} ${fmt(entryPKR(r))}${note ? " (" + note + ")" : ""}</span>` +
      `<button class="edit" title="Edit recurring entry">✎</button><button class="del" title="Delete recurring entry">✕</button></div>`;
    li.querySelector(".entry-main span").textContent = r.title;
    li.querySelector(".entry-main small").textContent =
      r.category + " · day " + r.day + " of each month";
    li.querySelector(".edit").addEventListener("click", () => startRecurringEdit(r.id));
    li.querySelector(".del").addEventListener("click", () => removeRecurring(r.id));
    list.appendChild(li);
  }
}
/* --- end recurring --- */

/* Pure helper (DOM-free, unit-testable in node): the form selections to
   keep after adding an entry. Entering a run of similar rows (several
   USD transport fares, say) used to reset type, currency and category
   to expense/PKR/Food after every add, so each row meant re-picking
   all three; title and amount still clear for the next entry. */
function keptSelections(fields) {
  return { type: fields.type, currency: fields.currency,
           category: fields.category };
}

function addEntry(e) {
  e.preventDefault();
  const fields = {
    type: $("type").value,
    title: $("title").value.trim(),
    amount: parseFloat($("amount").value),
    currency: $("currency").value,
    category: $("category").value,
    date: $("date").value,
  };
  if (!fields.title || !isValidAmount(fields.amount) || !fields.date) return;
  // Check the budget before adding: month entries excluding the one
  // being edited, so an edit doesn't count its old amount twice.
  const check = budgetCheckForEntry(budgets,
    entries.filter((x) => x.date.startsWith(thisMonth()) && x.id !== editingId),
    fields, thisMonth());
  if (editingId !== null) {
    entries = applyEdit(entries, editingId, fields);
    save();
    cancelEdit();
    render();
    showBudgetWarning(check);
    return;
  }
  entries.unshift({ id: nextId(), ...fields });
  save();
  $("entryForm").reset();
  const keep = keptSelections(fields);
  $("type").value = keep.type;
  $("currency").value = keep.currency;
  $("category").value = keep.category;
  $("date").value = todayStr();
  render();
  showBudgetWarning(check);
  $("title").focus(); // ready for the next entry in the run
}

/* Pure helper (DOM-free, unit-testable in node): ask before a
   destructive delete. `ask` defaults to the browser confirm dialog;
   tests can pass a stub. No dialog available means "go ahead". */
function confirmDelete(title, ask) {
  const askFn = ask || (typeof confirm === "function" ? confirm : null);
  if (!askFn) return true;
  return !!askFn("Delete \u201c" + title + "\u201d?");
}

function removeEntry(id, ask) {
  const x = entries.find((e) => e.id === id);
  if (x && !confirmDelete(x.title, ask)) return; // user cancelled
  entries = entries.filter((x) => x.id !== id);
  // Deleting the entry being edited must exit edit mode, or the form
  // stays stuck on "Save changes" with nowhere to save to.
  if (id === editingId) cancelEdit();
  save();
  render();
}

/* --- Clear all entries ---
   One button wipes the whole tracker (sample data included) — useful
   for a fresh start after a year of entries. It asks once first, so a
   stray click can't empty the tracker; a cancelled answer leaves
   everything untouched. */

/* Pure helper (DOM-free, unit-testable in node): confirm the wipe.
   `ask` defaults to the browser confirm dialog; tests can pass a stub.
   Nothing to delete means nothing to ask. */
function confirmClearAll(count, ask) {
  if (!(count > 0)) return false;
  const askFn = ask || (typeof confirm === "function" ? confirm : null);
  if (!askFn) return true;
  return !!askFn("Delete ALL " + count + " entries? This cannot be undone.");
}

function clearAllEntries(ask) {
  if (!confirmClearAll(entries.length, ask)) return;
  entries = [];
  // Wiping the entry being edited must exit edit mode, like deleting it.
  if (editingId !== null) cancelEdit();
  save();
  render();
}
/* --- end clear all --- */

/* --- Edit an existing entry --- */
let editingId = null;

/* Pure helper (DOM-free, unit-testable in node): merge `fields` into the
   entry with `id`, keeping its position; an unknown id leaves the list alone. */
function applyEdit(list, id, fields) {
  return list.map((x) => (x.id === id ? { ...x, ...fields } : x));
}

function startEdit(id) {
  const x = entries.find((e) => e.id === id);
  if (!x) return;
  editingId = id;
  $("budgetWarn").textContent = ""; // a warning about the last add is stale now
  $("type").value = x.type;
  $("title").value = x.title;
  $("amount").value = x.amount;
  $("currency").value = x.currency || "PKR";
  $("category").value = x.category;
  $("date").value = x.date;
  $("formTitle").textContent = "Edit entry";
  $("submitBtn").textContent = "Save changes";
  $("cancelEditBtn").style.display = "";
  updateCurrencyPlaceholders(); // the currency select was set, not picked
  $("title").focus();
}

function cancelEdit() {
  editingId = null;
  $("budgetWarn").textContent = "";
  $("entryForm").reset();
  $("date").value = todayStr();
  $("formTitle").textContent = "Add entry";
  $("submitBtn").textContent = "Add";
  $("cancelEditBtn").style.display = "none";
  updateCurrencyPlaceholders(); // the form reset put the currency back to PKR
}
/* --- end edit --- */

/* --- Duplicate an entry ---
   Weekly repeats (same groceries, same bus fare) shouldn't need
   retyping: one click copies the entry with a fresh id and today's
   date, so the copy lands in the current month. */

/* Pure helper (DOM-free, unit-testable in node): copy the entry with
   `id` — same fields, dated `today`, with the fresh id `newId` the
   caller got from nextId(); an unknown id leaves the list alone (a
   copy of it, so callers can always reassign). The copy drops the
   `sample` flag: it is the user's own entry now, so "Remove sample
   data" must not delete it along with the sample rows it came from.
   It drops `recurringId` for the same reason: a copy of a recurring
   instance is a one-off, so editing the recurring entry later must
   not rewrite the copy along with this month's real instance. */
function duplicateEntry(list, id, today, newId) {
  const x = list.find((e) => e.id === id);
  if (!x) return list.slice();
  const { sample, recurringId, ...rest } = x;
  return [{ ...rest, id: newId, date: today }, ...list];
}

function duplicateEntryById(id) {
  entries = duplicateEntry(entries, id, todayStr(), nextId());
  save();
  render();
}
/* --- end duplicate --- */

/* --- Search entries by title or category --- */

/* Pure helper (DOM-free, unit-testable in node): case-insensitive
   substring match on the entry title or category; a blank query
   matches everything. */
function searchMatches(title, category, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  return String(title || "").toLowerCase().includes(q)
    || String(category || "").toLowerCase().includes(q);
}

/* Pure helper (DOM-free, unit-testable in node): the message shown when
   no history rows are on screen. A truly empty tracker invites the
   first entry; a tracker with entries that the month/category/search
   filters hide must not claim there are none — it points at the
   filters (and the Reset button) instead, so last month's entries
   don't look deleted when the month rolls over. */
function emptyHistoryMessage(totalEntries, query) {
  const q = String(query || "").trim();
  if (q) return "No entries match \u201c" + q + "\u201d \u2014 try a different title or category.";
  if (!(totalEntries > 0)) return "No entries yet \u2014 add your first one above.";
  return "No entries match the current filters \u2014 try another month or category, or Reset filters.";
}

function filtered() {
  const m = $("monthFilter").value;
  const c = $("categoryFilter").value;
  const q = $("searchInput").value;
  const rows = entries.filter((x) =>
    (!m || x.date.startsWith(m)) && (!c || x.category === c)
    && searchMatches(x.title, x.category, q));
  return sortEntries(rows, $("sortSelect").value);
}

/* --- Keyboard shortcut: "/" focuses search ---
   Finding an entry shouldn't need the mouse: pressing "/" anywhere
   outside a text field jumps straight to the search box. */

/* Pure helper (DOM-free, unit-testable in node): true when a keydown
   should jump to the search box — the "/" key pressed outside any text
   field, so typing a slash into a title or the search box itself still
   works; a modifier key (Ctrl/Cmd/Alt) means a browser shortcut, not
   this one. */
function isSearchShortcut(e) {
  if (!e || e.key !== "/") return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const tag = String((e.target && e.target.tagName) || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return false;
  if (e.target && e.target.isContentEditable) return false;
  return true;
}

/* --- Keyboard shortcut: Esc cancels an edit ---
   Halfway through editing an entry (or a recurring entry), Esc bails
   out the same way the Cancel button does — the form resets and the
   original entry is left untouched. It works even while typing in a
   form field, since that is exactly when you want to abandon an edit;
   a modifier key means a browser shortcut, not this one. When nothing
   is being edited, Esc does nothing. */

/* Pure helper (DOM-free, unit-testable in node): true when a keydown
   should cancel the edit in progress. */
function isCancelEditShortcut(e) {
  if (!e || e.key !== "Escape") return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return true;
}

document.addEventListener("keydown", (e) => {
  if (isSearchShortcut(e)) { e.preventDefault(); $("searchInput").focus(); return; }
  if (isCancelEditShortcut(e)) {
    // An entry edit wins when both forms are mid-edit; otherwise the
    // recurring edit goes. Either way the original is left untouched.
    if (editingId !== null) { e.preventDefault(); cancelEdit(); }
    else if (editingRecurringId !== null) { e.preventDefault(); cancelRecurringEdit(); }
  }
});
/* --- end search --- */

/* --- Sort history entries --- */

/* Pure helper (DOM-free, unit-testable in node): return a NEW list sorted
   by `key` — "newest" (date desc), "oldest" (date asc), "highest" (amount
   in PKR desc) or "lowest" (amount in PKR asc). Amounts compare in PKR so
   a USD 10 entry sorts above a PKR 1000 one. Same-date / same-amount
   entries keep their original order (Array.sort is stable); an unknown
   key leaves the order alone. The input list is never mutated. */
function sortEntries(list, key) {
  const rows = list.slice();
  switch (key) {
    case "newest":
      rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      break;
    case "oldest":
      rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      break;
    case "highest":
      rows.sort((a, b) => entryPKR(b) - entryPKR(a));
      break;
    case "lowest":
      rows.sort((a, b) => entryPKR(a) - entryPKR(b));
      break;
  }
  return rows;
}
/* --- end sort --- */

/* --- Filtered-history summary ---
   The cards at the top always show this month's totals, so once the
   history is filtered (another month, one category, a search) the rows
   on screen no longer match them. A one-line summary under the filters
   shows what the visible rows add up to, in the display currency. */

/* Pure helper (DOM-free, unit-testable in node): count, income and
   expense totals (in PKR) for a list of entries. */
function historySummary(rows) {
  let income = 0, expenses = 0;
  for (const x of rows) {
    if (x.type === "income") income += entryPKR(x);
    else if (x.type === "expense") expenses += entryPKR(x);
  }
  return { count: rows.length, income, expenses, net: income - expenses };
}

function renderHistorySummary(rows) {
  const s = historySummary(rows);
  $("historySummary").textContent = s.count
    ? s.count + (s.count === 1 ? " entry" : " entries")
      + " · Income " + fmt(s.income)
      + " · Expenses " + fmt(s.expenses)
      + " · Net " + fmt(s.net)
    : "";
}
/* --- end filtered-history summary --- */

/* --- Month-over-month deltas on the summary cards ---
   The income/expense cards only ever showed this month's total, so
   whether spending was creeping up or coming down meant filtering to
   last month and doing the maths by hand. Each card now carries a
   small line comparing this month with the month before. */

/* Pure helpers (DOM-free, unit-testable in node): the YYYY-MM before
   a given month (January wraps to December of the year before), one
   month's income or expense total in PKR, and the comparison line
   for a card. A percentage needs a non-zero base, so a month with
   nothing before it says so instead of dividing by zero; a change
   under half a percent reads "about the same" rather than a rounded
   "▲ 0%". Tone is "good"/"bad" from the card's point of view —
   income up is good, expenses up is bad — and "" when there is
   nothing to judge. */
function previousMonthStr(monthStr) {
  let year = parseInt(monthStr.slice(0, 4), 10);
  let month = parseInt(monthStr.slice(5, 7), 10) - 1;
  if (month === 0) { month = 12; year--; }
  return year + "-" + String(month).padStart(2, "0");
}

function monthTypeTotal(list, monthStr, type) {
  let total = 0;
  for (const x of list)
    if (x.type === type && x.date.startsWith(monthStr)) total += entryPKR(x);
  return total;
}

function monthDelta(current, previous, prevLabel, upIsGood) {
  if (previous === 0)
    return current === 0
      ? { text: "", tone: "" }
      : { text: "new this month — nothing in " + prevLabel, tone: "" };
  if (current === previous)
    return { text: "same as " + prevLabel, tone: "" };
  const up = current > previous;
  const pct = Math.abs(current - previous) / previous * 100;
  const amount = pct < 0.5 ? "about the same as " + prevLabel
    : (up ? "▲ " : "▼ ") + Math.round(pct) + "% vs " + prevLabel;
  return { text: amount, tone: up === upIsGood ? "good" : "bad" };
}

function renderMonthDeltas(month, income, expenses) {
  const prev = previousMonthStr(month);
  const prevLabel = MONTHS[parseInt(prev.slice(5, 7), 10) - 1];
  const lines = [
    ["incomeDelta", monthDelta(income,
      monthTypeTotal(entries, prev, "income"), prevLabel, true)],
    ["expensesDelta", monthDelta(expenses,
      monthTypeTotal(entries, prev, "expense"), prevLabel, false)],
  ];
  for (const [id, delta] of lines) {
    const el = $(id);
    el.textContent = delta.text;
    el.className = "delta" + (delta.tone ? " " + delta.tone : "");
  }
}
/* --- end month-over-month deltas --- */

/* Pure helper (DOM-free, unit-testable in node): the savings-rate
   line for the Balance card -- what share of this month's income
   is still unspent. The balance itself is all-time, so without
   this the month's saving (or overspending) has to be worked out
   from the other two cards by hand. A percentage needs income to
   divide by, so a month with spending but no income says so
   instead of dividing by zero, and a rate under half a percent
   reads "under 1%" rather than a rounded "0%". */
function savingsRate(income, expenses) {
  if (income <= 0)
    return expenses > 0
      ? { text: "no income this month yet", tone: "" }
      : { text: "", tone: "" };
  const saved = income - expenses;
  if (saved === 0)
    return { text: "spent exactly this month's income", tone: "" };
  const pct = Math.abs(saved) / income * 100;
  const amount = pct < 0.5 ? "under 1%" : Math.round(pct) + "%";
  return saved > 0
    ? { text: "saved " + amount + " of this month's income", tone: "good" }
    : { text: "overspent by " + amount + " of this month's income", tone: "bad" };
}

function renderSavingsRate(income, expenses) {
  const rate = savingsRate(income, expenses);
  const el = $("savingsRate");
  el.textContent = rate.text;
  el.className = "delta" + (rate.tone ? " " + rate.tone : "");
}
/* --- end savings rate --- */

/* Pure helper (DOM-free, unit-testable in node): the daily-spend pace
   line for the Expenses card -- this month's spending averaged over
   the days elapsed so far, and where that pace lands by month end.
   The monthly total alone doesn't say whether it is a lot for the
   5th or a little for the 25th; the pace does. Amounts come back in
   PKR like every other total, formatted by the caller. No spending
   yet means no line, and on the last day the projection is just the
   total, so only the average is worth showing. */
function dailySpendPace(expenses, dayOfMonth, daysInThisMonth) {
  if (!(expenses > 0) || !(dayOfMonth >= 1) || !(daysInThisMonth >= dayOfMonth))
    return null;
  const perDay = expenses / dayOfMonth;
  return {
    perDay,
    projected: perDay * daysInThisMonth,
    isLastDay: dayOfMonth === daysInThisMonth,
  };
}

function renderDailySpendPace(month, expenses) {
  const pace = dailySpendPace(expenses, new Date().getDate(), daysInMonth(month));
  $("expensesPace").textContent = !pace ? ""
    : "≈ " + fmt(pace.perDay) + "/day so far"
      + (pace.isLastDay ? "" : " · on pace for " + fmt(pace.projected));
}
/* --- end daily-spend pace --- */

/* Pure helper (DOM-free, unit-testable in node): this month's biggest
   spending category and its share of the month's expenses, for a line
   on the Expenses card. The bar chart shows every category, but which
   one is eating the month -- and how much of it -- takes reading bar
   lengths and dividing by hand. Totals are in PKR (so a USD fare and a
   PKR grocery run compare fairly), income rows never count, and a tie
   goes to the alphabetically first category so the answer doesn't
   depend on entry order. A Map keeps categories named "__proto__" or
   "toString" working like any other. No expenses means no line. */
function topExpenseCategory(list) {
  const totals = new Map();
  let total = 0;
  for (const x of list) {
    if (x.type !== "expense") continue;
    const amount = entryPKR(x);
    totals.set(x.category, (totals.get(x.category) || 0) + amount);
    total += amount;
  }
  if (!(total > 0)) return null;
  let best = null;
  for (const [category, amount] of totals)
    if (!best || amount > best.amount
        || (amount === best.amount && category < best.category))
      best = { category, amount };
  return { category: best.category, amount: best.amount,
           share: best.amount / total * 100 };
}

function renderTopCategory(monthEntries) {
  const top = topExpenseCategory(monthEntries);
  const share = top && (top.share < 0.5 ? "under 1%" : Math.round(top.share) + "%");
  $("topCategory").textContent = !top ? ""
    : "top category: " + top.category + " · " + fmt(top.amount)
      + " (" + share + " of spending)";
}
/* --- end top category --- */

/* --- Reset filters ---
   One click restores the filter controls to their defaults — empty
   search, the current month, all categories, newest first — so getting
   back to the full history doesn't take four manual clears. */

/* Pure helper (DOM-free, unit-testable in node): the filter controls'
   defaults for a given current month. */
function filterDefaults(monthStr) {
  return { search: "", month: monthStr, category: "", sort: "newest" };
}

function resetFilters() {
  const d = filterDefaults(thisMonth());
  $("searchInput").value = d.search;
  $("monthFilter").value = d.month;
  $("categoryFilter").value = d.category;
  $("sortSelect").value = d.sort;
  render();
}
/* --- end reset filters --- */

/* --- Sample data for first-time users ---
   One click loads a realistic month of entries (salary, groceries, bills…)
   so the cards, charts and yearly view have something to show. Dates are
   built around `ref` so the demo always looks current: most entries fall
   in its month, a few in the month before so the yearly trend line has
   two points. Sample entries carry `sample: true` so they can be removed
   again without touching the user's own entries. */

/* Pure helper (DOM-free, unit-testable in node). */
function sampleEntries(ref) {
  const y = ref.getFullYear(), m = ref.getMonth();
  const d = (monthOffset, day) =>
    localDateStr(new Date(y, m + monthOffset, day));
  const base = Date.now();
  const rows = [
    // [monthOffset, day, type, title, amount, category]
    [0, 1, "income", "Salary", 250000, "Salary"],
    [0, 2, "expense", "Groceries — weekly shop", 18500, "Food"],
    [0, 3, "expense", "Petrol", 9000, "Transport"],
    [0, 5, "expense", "Electricity bill", 12400, "Bills"],
    [0, 7, "expense", "Dinner with friends", 3500, "Entertainment"],
    [0, 9, "expense", "Pharmacy", 2800, "Health"],
    [0, 12, "expense", "Groceries — weekly shop", 9200, "Food"],
    [0, 14, "expense", "Internet bill", 4500, "Bills"],
    [0, 18, "expense", "New shoes", 6800, "Shopping"],
    [0, 20, "expense", "Bus fare", 1500, "Transport"],
    [0, 22, "income", "Freelance project", 45000, "Other"],
    [0, 24, "expense", "Groceries — weekly shop", 11000, "Food"],
    [-1, 1, "income", "Salary", 250000, "Salary"],
    [-1, 3, "expense", "Groceries — weekly shop", 21000, "Food"],
    [-1, 6, "expense", "Electricity bill", 11800, "Bills"],
    [-1, 10, "expense", "Petrol", 8500, "Transport"],
  ];
  return rows.map(([off, day, type, title, amount, category], i) => ({
    id: base + i, type, title, amount, currency: "PKR", category,
    date: d(off, day), sample: true,
  }));
}

function loadSampleData() {
  if (entries.length) return; // only offered on an empty tracker
  entries = sampleEntries(new Date());
  rememberIds(entries); // sample ids are Date.now()-based, like the old ones
  save();
  render();
}

/* Pure helper (DOM-free, unit-testable in node): confirm removing the
   sample entries. `ask` defaults to the browser confirm dialog; tests
   can pass a stub. Nothing sample to remove means nothing to ask. */
function confirmClearSample(count, ask) {
  if (!(count > 0)) return false;
  const askFn = ask || (typeof confirm === "function" ? confirm : null);
  if (!askFn) return true;
  return !!askFn("Remove all " + count + " sample entries? Your own entries stay.");
}

/* Pure helper (DOM-free, unit-testable in node): true when the entry
   being edited is one of the sample entries about to be removed. */
function editingSampleEntry(list, id) {
  return id !== null && list.some((x) => x.id === id && x.sample);
}

/* Removing sample data is destructive too, so it asks first — like
   deleting an entry or clearing everything, a stray click next to the
   history shouldn't wipe the demo rows. Cancelling leaves them put,
   and the user's own entries are never touched either way. Removing
   the sample entry being edited exits edit mode, like deleting it or
   clearing everything — otherwise the form stays stuck on "Save
   changes" and saving silently updates nothing. */
function clearSampleData(ask) {
  const count = entries.filter((x) => x.sample).length;
  if (!confirmClearSample(count, ask)) return;
  const wasEditingSample = editingSampleEntry(entries, editingId);
  entries = entries.filter((x) => !x.sample);
  if (wasEditingSample) cancelEdit();
  save();
  render();
}
/* --- end sample data --- */

/* --- CSV export / import --- */

/* Pure helper (DOM-free, unit-testable in node): one CSV field, safe
   to open in a spreadsheet. Quoting handles commas, quotes and line
   breaks (a bare \r included: unquoted, it would split the row on
   re-import just like a \n). The leading apostrophe handles the
   other spreadsheet trap: a title or category starting with =, +,
   - or @ -- "=HYPERLINK(...)" from an imported file, say -- is read
   as a formula when the export is opened in Excel or Sheets, not
   as text. Prefixing ' forces text; parseEntriesCSV strips that
   one apostrophe back off, so our own export re-imports as the
   same entry (and dedupe still recognises it) instead of landing
   as a second row with a stray quote in its title. Amounts are
   always positive and dates start with a digit, so only titles and
   categories ever gain the prefix. */
function csvEscape(v) {
  let s = String(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/* Pure helper (DOM-free, unit-testable in node): undo csvEscape's
   formula guard -- drop a leading apostrophe only when what follows
   is a character a spreadsheet would read as a formula start, so a
   title that genuinely begins with an apostrophe ("'Twas the
   night") keeps it. */
function csvUnguard(s) {
  const t = String(s || "");
  return /^'[=+\-@]/.test(t) ? t.slice(1) : t;
}

function toCSV(rows) {
  const lines = [["type", "title", "amount", "currency", "category", "date"].join(",")];
  for (const x of rows)
    lines.push([x.type, x.title, x.amount, x.currency || "PKR", x.category, x.date].map(csvEscape).join(","));
  return lines.join("\n") + "\n";
}

/* Minimal RFC 4180-style parser: quoted fields, doubled quotes, CRLF.
   A quote only opens a quoted field at the very start of a field, as
   RFC 4180 has it. A quote in the middle of an unquoted field is just
   a character: a title like 5" nail from another tool used to flip
   the parser into quoted mode, swallowing every comma and newline
   after it -- the whole rest of the file landed in one field and
   every row after it was lost. */
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", quoted = false, atFieldStart = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += c;
    } else if (c === '"' && atFieldStart) { quoted = true; atFieldStart = false; }
    else if (c === ",") { row.push(field); field = ""; atFieldStart = true; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = ""; atFieldStart = true;
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else { field += c; atFieldStart = false; }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/* Pure helpers (DOM-free, unit-testable in node): `normalizeDateStr`
   turns a YYYY-M-D date into padded YYYY-MM-DD form — a CSV from
   another tool often writes "2026-2-3", which used to be skipped as an
   invalid row even though it is a perfectly good date — or null when
   the value isn't a real calendar date. `isValidDateStr` is the same
   check as a boolean. The round-trip through Date still rejects
   "2026-02-30" or "2026-13-01": a month-13 entry would never match any
   month filter, so it would vanish from the history and the yearly
   chart while still sitting in localStorage. */
function normalizeDateStr(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || ""));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return null;
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1
      || dt.getDate() !== d) return null;
  return y + "-" + String(mo).padStart(2, "0")
    + "-" + String(d).padStart(2, "0");
}
function isValidDateStr(s) {
  return normalizeDateStr(s) !== null;
}

/* Categories the app knows, in their canonical spelling. A CSV row
   naming one in any case ("food", "FOOD") is stored as "Food", so the
   category filter and budgets still match it; an unknown category is
   kept exactly as written. */
const CATEGORIES = ["Food", "Transport", "Bills", "Shopping", "Health",
                    "Entertainment", "Salary", "Other"];
function canonicalCategory(name) {
  const hit = CATEGORIES.find((c) => c.toLowerCase() === String(name || "").trim().toLowerCase());
  return hit || String(name || "").trim();
}

/* Pure helper (DOM-free, unit-testable in node): the categories used by
   `list` that aren't in `known`, sorted and de-duplicated. A CSV import
   can bring in a category the app doesn't ship with ("Pets", say);
   those rows used to be unfilterable, couldn't get a budget, and --
   worse -- editing one blanked its category, because the edit form's
   <select> had no matching <option> to set. */
function customCategories(list, known) {
  const seen = new Set();
  for (const x of list || []) {
    const c = String((x && x.category) || "").trim();
    if (c && !(known || []).includes(c)) seen.add(c);
  }
  return [...seen].sort();
}

/* Add any custom category in use to every category <select> (entry and
   recurring forms, history filter, budgets), so it can be picked,
   filtered and budgeted like a built-in one, and editing an entry
   that carries it keeps it. Options are only ever added during a
   session; a reload re-syncs from the stored entries. */
function syncCustomCategoryOptions() {
  const custom = customCategories(entries.concat(recurring), CATEGORIES);
  if (!custom.length) return;
  for (const id of ["category", "categoryFilter", "budgetCategory", "recCategory"]) {
    const select = $(id);
    for (const c of custom) {
      if (![...select.options].some((o) => o.value === c))
        select.appendChild(new Option(c, c));
    }
  }
}

/* Pure helper (DOM-free, unit-testable in node): parse a CSV amount
   strictly, or NaN when it isn't a plain number. parseFloat alone
   silently truncated a thousands-separated amount -- a quoted
   "1,000" imported as 1, misstating the entry by 999 -- and accepted
   trailing junk like "100abc" as 100. Thousands separators in proper
   groups ("1,000", "12,500.50") now parse at full value; anything
   else that isn't a plain number is NaN, so the row is counted as
   skipped instead of landing with a wrong amount. */
function parseAmount(s) {
  const t = String(s || "").trim();
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ""));
  if (/^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(t)) return Number(t);
  return NaN;
}

function parseEntriesCSV(text) {
  const rows = parseCSV(text.trim());
  if (!rows.length) return { imported: [], skipped: 0 };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const hasHeader = header.includes("title") && header.includes("amount");
  const data = hasHeader ? rows.slice(1) : rows;
  // A header row names its columns, so honour that order: another tool
  // exporting date,title,amount,category,type used to have every row
  // read positionally (the date taken for the type) and skipped as
  // invalid. Columns the header doesn't name (currency, category) are
  // simply absent; unknown extra columns are ignored. Without a
  // header, columns keep their positional meaning below.
  const col = {};
  if (hasHeader) header.forEach((h, i) => { if (!(h in col)) col[h] = i; });
  const imported = [];
  let skipped = 0;
  for (const r of data) {
    // New format: type,title,amount,currency,category,date.
    // Old 5-column files (no currency) still import as PKR.
    const cells = r.map((v) => (v || "").trim());
    const [rawType, rawTitle, amount, rawCurrency, maybeCategory, maybeDate] = hasHeader
      ? ["type", "title", "amount", "currency", "category", "date"]
          .map((name) => (name in col ? cells[col[name]] || "" : ""))
      : cells;
    // With a header, a missing currency column means PKR (like the old
    // 5-column files), not that the category cell is the currency.
    const hasCurrencyCol = hasHeader ? "currency" in col : r.length >= 6;
    // Other tools export "Expense" / "usd" as readily as "expense" /
    // "USD" — case alone shouldn't make a good row invalid.
    const type = (rawType || "").toLowerCase();
    const title = csvUnguard(rawTitle);
    const maybeCurrency = (rawCurrency || "").toUpperCase();
    const hasCurrency = hasCurrencyCol;
    // A 6-column row that names a currency the app doesn't know (GBP,
    // say) is skipped, not silently imported as PKR — storing "GBP 100"
    // as Rs 100 would misstate the amount with no trace of it. An empty
    // currency cell still means PKR, like the old 5-column files.
    if (hasCurrency && maybeCurrency && !isKnownCurrency(maybeCurrency)) { skipped++; continue; }
    const currency = hasCurrency && isKnownCurrency(maybeCurrency) ? maybeCurrency : "PKR";
    const category = canonicalCategory(csvUnguard(
      hasHeader || hasCurrency ? maybeCategory : rawCurrency));
    const date = normalizeDateStr(
      hasHeader || hasCurrency ? maybeDate : maybeCategory);
    const amt = parseAmount(amount);
    if ((type !== "income" && type !== "expense") || !title || !isValidAmount(amt)
        || !date) { skipped++; continue; }
    imported.push({ id: Date.now() + imported.length, type, title, amount: amt,
                    currency, category: category || "Other", date });
  }
  return { imported, skipped };
}

/* Pure helpers (DOM-free, unit-testable in node): true when `entry` matches
   an entry already in `list` on every field, so importing the same CSV
   twice never doubles the rows; `dedupeNewEntries` splits a batch of
   imported rows into fresh entries and duplicates. Rows that duplicate
   each other inside the same file count as duplicates too. */
function isDuplicateEntry(list, entry) {
  return list.some((x) =>
    x.type === entry.type && x.title === entry.title
    && x.amount === entry.amount && (x.currency || "PKR") === (entry.currency || "PKR")
    && x.category === entry.category && x.date === entry.date);
}

function dedupeNewEntries(existing, imported) {
  const fresh = [];
  let duplicates = 0;
  for (const x of imported) {
    if (isDuplicateEntry(existing.concat(fresh), x)) duplicates++;
    else fresh.push(x);
  }
  return { fresh, duplicates };
}

function exportCSV() {
  const rows = filtered();
  if (!rows.length) { $("csvStatus").textContent = "Nothing to export — no entries match the current filters."; return; }
  const blob = new Blob([toCSV(rows)], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "expense-tracker-" + todayStr() + ".csv";
  a.click();
  URL.revokeObjectURL(a.href);
  $("csvStatus").textContent = "Exported " + rows.length + " entries to CSV.";
}

function importCSVFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const { imported, skipped } = parseEntriesCSV(reader.result);
    const { fresh, duplicates } = dedupeNewEntries(entries, imported);
    // Ids from the parse are only unique inside the file, so hand out
    // fresh ones here — otherwise a row imported in the same
    // millisecond as a new entry could share its id.
    for (const x of fresh) x.id = nextId();
    if (fresh.length) { entries = fresh.concat(entries); save(); render(); }
    $("csvStatus").textContent = "Imported " + fresh.length + " entries"
      + (duplicates ? " (" + duplicates + " already there — skipped)" : "")
      + (skipped ? " (" + skipped + " invalid rows skipped)" : "") + ".";
  };
  reader.readAsText(file);
}
/* --- end CSV --- */

/* --- Yearly summary: monthly income/expense totals + trend line chart --- */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_FULL = ["January", "February", "March", "April", "May", "June",
                     "July", "August", "September", "October", "November", "December"];

/* Pure helper (DOM-free, unit-testable in node): per-month income and
   expense totals (in PKR) for one year; months with no entries stay 0. */
function monthlyTotals(list, year) {
  const months = MONTHS.map(() => ({ income: 0, expenses: 0 }));
  for (const x of list) {
    if (!x.date || !x.date.startsWith(String(year) + "-")) continue;
    const m = parseInt(x.date.slice(5, 7), 10) - 1;
    if (m < 0 || m > 11) continue;
    if (x.type === "income") months[m].income += entryPKR(x);
    else if (x.type === "expense") months[m].expenses += entryPKR(x);
  }
  return months;
}

/* Pure helper (DOM-free, unit-testable in node): indices of the best and
   worst months by net (income - expenses), considering only months that
   actually have entries. Empty months net 0, so counting them made an
   untouched month the "best" of a year with only expenses (and a future
   month the "worst" of a year with only income). Returns null when no
   month has any activity. */
function bestWorstMonths(months) {
  let best = -1, worst = -1;
  months.forEach((m, i) => {
    if (!m.income && !m.expenses) return; // no entries that month
    const net = m.income - m.expenses;
    if (best === -1 || net > months[best].income - months[best].expenses) best = i;
    if (worst === -1 || net < months[worst].income - months[worst].expenses) worst = i;
  });
  return best === -1 ? null : { best, worst };
}

function selectedYear() {
  const y = parseInt($("yearFilter").value, 10);
  return Number.isFinite(y) ? Math.min(2100, Math.max(2000, y)) : new Date().getFullYear();
}

function drawYearChart() {
  const year = selectedYear();
  $("yearFilter").value = year;
  const months = monthlyTotals(entries, year);
  const yearIncome = months.reduce((s, m) => s + m.income, 0);
  const yearExpenses = months.reduce((s, m) => s + m.expenses, 0);
  $("yearIncome").textContent = fmt(yearIncome);
  $("yearExpenses").textContent = fmt(yearExpenses);
  $("yearNet").textContent = fmt(yearIncome - yearExpenses);

  const nets = months.map((m) => m.income - m.expenses);
  const bw = bestWorstMonths(months);
  $("yearNote").textContent = bw
    ? "Best month: " + MONTHS[bw.best] + " (" + fmt(nets[bw.best]) + ") · " +
      "Worst month: " + MONTHS[bw.worst] + " (" + fmt(nets[bw.worst]) + ")."
    : "No entries in " + year + " yet.";

  const canvas = $("yearChart");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const maxVal = Math.max(1, ...months.flatMap((m) => [m.income, m.expenses]));
  const padL = 74, padR = 20, padT = 24, padB = 30;
  const plotW = canvas.width - padL - padR;
  const plotH = canvas.height - padT - padB;
  const xAt = (i) => padL + (plotW * i) / 11;
  const yAt = (v) => padT + plotH - (plotH * v) / maxVal;

  // Gridlines + y-axis labels (4 steps).
  const cc = chartColors();
  ctx.strokeStyle = cc.grid; ctx.fillStyle = cc.muted;
  ctx.font = "12px sans-serif"; ctx.textAlign = "right";
  for (let g = 0; g <= 4; g++) {
    const v = (maxVal * g) / 4;
    const y = yAt(v);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(canvas.width - padR, y); ctx.stroke();
    ctx.fillText(fmt(v), padL - 8, y + 4);
  }
  // X-axis month labels.
  ctx.textAlign = "center";
  months.forEach((_, i) => ctx.fillText(MONTHS[i], xAt(i), canvas.height - 10));
  // Legend.
  ctx.textAlign = "left";
  ctx.fillStyle = "#3fb950"; ctx.fillText("— Income", padL, 14);
  ctx.fillStyle = "#f85149"; ctx.fillText("— Expenses", padL + 90, 14);

  const drawLine = (color, pick) => {
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
    ctx.beginPath();
    months.forEach((m, i) => {
      const x = xAt(i), y = yAt(pick(m));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    months.forEach((m, i) => {
      ctx.beginPath(); ctx.arc(xAt(i), yAt(pick(m)), 3.5, 0, Math.PI * 2); ctx.fill();
    });
  };
  drawLine("#3fb950", (m) => m.income);
  drawLine("#f85149", (m) => m.expenses);
  ctx.lineWidth = 1;
}
/* --- end yearly summary --- */

/* --- Print-friendly monthly report ---
   A printable summary of the month picked in the month filter: totals,
   spending by category, budget status and the full entry list. The report
   is built into a hidden #printReport section that @media print reveals
   while hiding the app (see style.css), so the screen layout is untouched.
   Amounts use the selected display currency, like the rest of the app. */

/* Pure helper (DOM-free, unit-testable in node): "2026-11" -> "November 2026". */
function monthLabel(monthStr) {
  const [y, m] = String(monthStr || "").split("-").map(Number);
  if (!Number.isFinite(y) || m < 1 || m > 12) return monthStr;
  return MONTHS_FULL[m - 1] + " " + y;
}

/* Pure helper (DOM-free, unit-testable in node): everything the report
   needs for one month — totals in PKR, expense categories sorted by spend,
   entries sorted by date, and budget status per category. Entries from
   other months are ignored. */
function buildReport(list, budgetMap, monthStr) {
  const rows = list.filter((x) => x.date && x.date.startsWith(monthStr))
    .slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let income = 0, expenses = 0;
  // No prototype, so a category named "__proto__" or "toString" is a
  // normal key instead of vanishing or reading as an inherited value.
  const byCat = Object.create(null);
  for (const x of rows) {
    const v = entryPKR(x);
    if (x.type === "income") income += v;
    else if (x.type === "expense") {
      expenses += v;
      const c = byCat[x.category] || (byCat[x.category] = { category: x.category, amount: 0, count: 0 });
      c.amount += v; c.count += 1;
    }
  }
  const categories = Object.values(byCat).sort((a, b) => b.amount - a.amount);
  const budgetRows = Object.keys(budgetMap || {}).sort().map((cat) => {
    const limit = budgetMap[cat];
    const spent = (byCat[cat] || { amount: 0 }).amount;
    const p = budgetProgress(spent, limit);
    return { category: cat, spent, limit, pct: p.pct, status: p.status };
  });
  return { month: monthStr, income, expenses, balance: income - expenses,
           categories, rows, budgets: budgetRows };
}

/* Append one row of plain-text cells to a <tbody>; the amount column
   (numIdx) gets the .num class so print CSS can right-align it. */
function printRow(tbody, cells, numIdx) {
  const tr = document.createElement("tr");
  cells.forEach((text, i) => {
    const td = document.createElement("td");
    td.textContent = text;
    if (i === numIdx) td.className = "num";
    tr.appendChild(td);
  });
  tbody.appendChild(tr);
}

function fillPrintTable(tbody, rows, numIdx) {
  tbody.innerHTML = "";
  for (const cells of rows) printRow(tbody, cells, numIdx);
}

function togglePrintBlock(titleId, tableId, show) {
  $(titleId).style.display = show ? "" : "none";
  $(tableId).style.display = show ? "" : "none";
}

function renderReport() {
  const month = $("monthFilter").value || thisMonth();
  const report = buildReport(entries, budgets, month);
  $("printMonth").textContent = monthLabel(month) + " · " + report.rows.length + " entries";
  fillPrintTable($("printSummary"), [
    ["Income", fmt(report.income)],
    ["Expenses", fmt(report.expenses)],
    ["Balance", fmt(report.balance)],
  ], 1);
  togglePrintBlock("printCategoriesTitle", "printCategoriesTable", report.categories.length > 0);
  fillPrintTable($("printCategories"), report.categories.map((c) =>
    [c.category, String(c.count), fmt(c.amount)]), 2);
  togglePrintBlock("printEntriesTitle", "printEntriesTable", report.rows.length > 0);
  fillPrintTable($("printEntries"), report.rows.map((x) =>
    [x.date, x.title, x.category, (x.type === "income" ? "+" : "−") + " " + fmt(entryPKR(x))]), 3);
  togglePrintBlock("printBudgetsTitle", "printBudgetsTable", report.budgets.length > 0);
  fillPrintTable($("printBudgets"), report.budgets.map((b) =>
    [b.category, fmt(b.spent), fmt(b.limit),
     b.status === "over" ? "Over by " + fmt(b.spent - b.limit) : b.pct + "% used"]), 1);
  $("printFoot").textContent = "Printed " + new Date().toLocaleDateString("en-GB")
    + " · ExpenseTracker — amounts in " + displayCurrency + " · data stays in your browser";
}

function printReport() {
  renderReport();
  window.print();
}
/* --- end print-friendly monthly report --- */

/* Pure helper (DOM-free, unit-testable in node): text safe to put
   inside an innerHTML template. History rows build their markup as a
   string and set the title with textContent, but the category was
   interpolated raw -- and a category can come straight from a CSV
   import (kept exactly as written when it isn't a built-in one), so
   a category like <img src=x onerror=...> would run as markup in
   the page instead of showing as a name. Escape it (and the date,
   for the same reason) so both always render as plain text. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function render() {
  syncCustomCategoryOptions();
  updateCurrencyPlaceholders();
  const month = thisMonth();
  const monthEntries = entries.filter((x) => x.date.startsWith(month));
  const income = monthEntries.filter((x) => x.type === "income").reduce((s, x) => s + entryPKR(x), 0);
  const expenses = monthEntries.filter((x) => x.type === "expense").reduce((s, x) => s + entryPKR(x), 0);
  const allIncome = entries.filter((x) => x.type === "income").reduce((s, x) => s + entryPKR(x), 0);
  const allExpenses = entries.filter((x) => x.type === "expense").reduce((s, x) => s + entryPKR(x), 0);

  $("balance").textContent = fmt(allIncome - allExpenses);
  $("income").textContent = fmt(income);
  $("expenses").textContent = fmt(expenses);
  renderMonthDeltas(month, income, expenses);
  renderSavingsRate(income, expenses);
  renderDailySpendPace(month, expenses);
  renderTopCategory(monthEntries);

  const list = $("entries");
  list.innerHTML = "";
  const rows = filtered();
  renderHistorySummary(rows);
  $("emptyMsg").style.display = rows.length ? "none" : "block";
  $("sampleDataBtn").style.display = entries.length ? "none" : "";
  $("clearSampleBtn").style.display = entries.some((x) => x.sample) ? "" : "none";
  $("clearAllBtn").style.display = entries.length ? "" : "none";
  $("emptyMsg").textContent = emptyHistoryMessage(entries.length, $("searchInput").value);
  for (const x of rows) {
    const li = document.createElement("li");
    const note = originalAmountNote(x);
    li.innerHTML =
      `<div class="entry-main"><span></span><small>${escapeHtml(x.date)} · ${escapeHtml(x.category)}</small></div>` +
      `<div><span class="amt ${x.type === "income" ? "in" : "out"}">${x.type === "income" ? "+" : "−"} ${fmt(entryPKR(x))}${note ? " (" + note + ")" : ""}</span>` +
      `<button class="dup" title="Duplicate">⧉</button><button class="edit" title="Edit">✎</button><button class="del" title="Delete">✕</button></div>`;
    li.querySelector(".entry-main span").textContent = x.title;
    li.querySelector(".dup").addEventListener("click", () => duplicateEntryById(x.id));
    li.querySelector(".edit").addEventListener("click", () => startEdit(x.id));
    li.querySelector(".del").addEventListener("click", () => removeEntry(x.id));
    list.appendChild(li);
  }
  drawChart(monthEntries);
  drawYearChart();
  renderBudgets(monthEntries);
  renderRecurring();
}

function drawChart(monthEntries) {
  const canvas = $("chart");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const byCat = Object.create(null); // "__proto__"/"toString" categories stay normal keys
  for (const x of monthEntries)
    if (x.type === "expense") byCat[x.category] = (byCat[x.category] || 0) + entryPKR(x);
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  if (!cats.length) {
    ctx.fillStyle = chartColors().muted; ctx.font = "15px sans-serif";
    ctx.fillText("No expenses this month yet.", 12, 30);
    return;
  }
  const max = Math.max(...cats.map((c) => c[1]));
  const barW = Math.min(90, (canvas.width - 40) / cats.length - 24);
  cats.forEach(([cat, val], i) => {
    const h = (val / max) * 170;
    const x = 30 + i * (barW + 24);
    ctx.fillStyle = "#58a6ff";
    ctx.fillRect(x, 200 - h, barW, h);
    ctx.fillStyle = chartColors().text; ctx.font = "12px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(cat, x + barW / 2, 220);
    ctx.fillText(fmt(val), x + barW / 2, 200 - h - 8);
    ctx.textAlign = "left";
  });
}

$("entryForm").addEventListener("submit", addEntry);
$("cancelEditBtn").addEventListener("click", cancelEdit);
$("budgetForm").addEventListener("submit", setBudget);
$("recurringForm").addEventListener("submit", addRecurring);
$("cancelRecEditBtn").addEventListener("click", cancelRecurringEdit);
$("exportBtn").addEventListener("click", exportCSV);
$("printBtn").addEventListener("click", printReport);
$("sampleDataBtn").addEventListener("click", loadSampleData);
$("clearSampleBtn").addEventListener("click", () => clearSampleData());
$("clearAllBtn").addEventListener("click", () => clearAllEntries());
$("importFile").addEventListener("change", (e) => { importCSVFile(e.target.files[0]); e.target.value = ""; });
$("monthFilter").addEventListener("change", render);
$("categoryFilter").addEventListener("change", render);
$("sortSelect").addEventListener("change", render);
$("searchInput").addEventListener("input", render);
$("resetFiltersBtn").addEventListener("click", resetFilters);
$("yearFilter").addEventListener("change", render);
$("currencySelect").addEventListener("change", (e) => setCurrency(e.target.value));
$("currency").addEventListener("change", updateCurrencyPlaceholders);
$("recCurrency").addEventListener("change", updateCurrencyPlaceholders);
$("themeToggle").addEventListener("click", toggleTheme);
$("date").value = todayStr();
$("monthFilter").value = thisMonth();
$("yearFilter").value = new Date().getFullYear();
$("currencySelect").value = displayCurrency;
updateCurrencyPlaceholders();
applyTheme();
applyRecurring();
render();
