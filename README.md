# ExpenseTracker

**Personal income & expense tracking that runs entirely in your browser.**

▶ **Live demo: https://azhruu.github.io/expense-tracker/** No account, no server, no tracking — your data lives in `localStorage` on your own device.

![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)
![Status](https://img.shields.io/badge/status-actively%20building-brightgreen?style=for-the-badge)

## Features

- ➕ Add income & expenses with category, date and amount — the form keeps your type, currency and category after each add, so a run of similar entries doesn't mean re-picking them every time
- ✏️ Edit any entry in place — click ✎, change it in the same form, save to update it (cancel leaves it untouched); deleting the entry you're editing exits edit mode instead of leaving the form stuck
- ⧉ Duplicate any entry — one click copies it with today's date, so weekly repeats (same groceries, same fare) don't need retyping
- 📊 Live balance, this-month income and this-month expenses cards — the income and expense cards each carry a month-over-month line (e.g. "▲ 12% vs Nov", green or red from that card's point of view), so creeping spending shows at a glance instead of needing a manual filter-and-compare, and the Balance card carries this month's savings rate ("saved 25% of this month's income", or how far over it went), while the Expenses card also shows the daily-spend pace ("≈ Rs 310/day so far · on pace for Rs 9,610"), so a total can be judged against how much of the month has actually elapsed, and names the month's top spending category with its share ("top category: Food · Rs 4,200 (42% of spending)")
- 🔎 Filter history by month and category, search entries by title or category (live, case-insensitive), and sort by newest/oldest or highest/lowest amount — ↺ Reset filters restores the defaults (empty search, current month, all categories, newest first) in one click; the summary line under the filters totals exactly the rows on screen (count, income, expenses, net); when the filters hide every entry, the empty history says so (and points at Reset) instead of claiming there are no entries yet
- ⌨️ Press / anywhere outside a text field to jump straight to the search box, so finding an entry doesn't need the mouse; Esc cancels an edit in progress (entry or recurring), like the Cancel button
- 💱 Multi-currency support (PKR / USD / EUR) — enter amounts in any of the three currencies, switch the display currency, and all totals, budgets and the chart convert at fixed reference rates; amounts keep up to two decimal places, so a small value never rounds away to nothing (Rs 100 shows as $ 0.36, not $ 0); CSV export/import carries the currency column; history and recurring rows still show the amount as entered (e.g. USD 10) next to the converted total when it differs from the display currency; a stored display currency the app doesn't ship (even a name like `toString` inherited from the object prototype) falls back to PKR instead of formatting every amount with an undefined symbol; each amount box is labelled with the currency picked beside it, so a USD entry never sits under an "Amount (Rs)" placeholder just because PKR is the display currency
- 📥 Export the filtered history to CSV and import entries back from a CSV file — re-importing the same file skips rows that are already there, so nothing gets doubled; rows with an impossible calendar date (e.g. 2026-02-30) are skipped as invalid, while dates written without leading zeros (2026-2-3) are accepted and normalised to 2026-02-03; a row naming a currency the app doesn't know is skipped too, instead of being silently imported as PKR; type, currency and known categories match in any case ("Expense" / "usd" / "food" import as expense / USD / Food); amounts parse strictly, so a thousands-separated "1,000" imports at full value instead of 1, and a row whose amount has trailing junk ("100abc") is skipped instead of importing as 100; a header row's columns are matched by name in any order, so a file exporting `date,title,amount,category,type` imports correctly instead of being skipped row by row; a quote in the middle of an unquoted title (5" nail) is kept as a plain character instead of swallowing the rest of the file; a category the app doesn't ship with (e.g. Pets) joins the form, filter and budget dropdowns, so imported rows can be filtered, budgeted and edited without losing their category; a category name containing HTML is shown as plain text in the history, never run as markup; a category named `__proto__` or `toString` behaves like any other — its budget saves, its chart bar and print-report row appear, instead of vanishing into the object prototype; a title or category starting with `=`, `+`, `-` or `@` is exported as text, not a spreadsheet formula, and re-importing the export restores it exactly
- 📈 Spending-by-category bar chart (canvas, zero libraries)
- 📅 Yearly summary view — pick a year, see yearly income/expense/net totals and a monthly income-vs-expenses trend line chart (canvas, zero libraries), with best and worst months called out
- 💰 Monthly budgets per category with progress bars (over-budget and near-limit warnings); adding an expense that takes a category to 80%+ of its budget warns under the form, with the new total
- 🔁 Recurring entries (salary, bills) auto-added once each month on a chosen day (this month's instance appears as soon as you add it, not only after a reload) — edit any recurring entry in place with ✎ (cancel leaves it untouched) — this month's already-added instance updates with the edit, so the totals never keep the old amount until next month, while earlier months stay as history; deleting the one being edited exits edit mode
- 📊 Try sample data — one click loads a realistic month of demo entries (salary, groceries, bills…) so first-time users can see the cards, charts and yearly view at work; “Remove sample data” asks first, then clears just those entries, never your own (and exits edit mode if you were editing a sample entry, so the form never stays stuck on “Save changes”)
- 🖨 Print-friendly monthly report — one click builds a clean printable summary of the selected month (totals, spending by category, budget status and the full entry list); the app itself stays hidden on paper
- 🛡️ Delete confirmation — deleting an entry, a recurring entry or a budget asks first, so a stray click can't wipe a row (or a limit)
- 🗑️ Clear all entries — one button wipes the whole tracker for a fresh start, after a confirmation dialog (sample data included); cancelling leaves everything untouched
- 💾 Automatic persistence in `localStorage` — refresh-proof; a stored row the app can't use (a null amount left by an old bug, an impossible date, an unknown currency) is dropped on load instead of turning every total NaN or breaking the page, while repairable rows (numeric-string amounts, unpadded dates, duplicate ids) are fixed up and saved back; the same clean-up covers budgets, recurring entries and their applied-months record, so a corrupted limit or recurring amount can't render as NaN, crash the page, or copy itself into a new entry every month; if the browser's storage is full or blocked, saving no longer crashes halfway — the change stays on screen with a warning that it may not survive a reload, instead of vanishing silently
- 🌑 Dark/light theme toggle — header button switches the whole UI (including chart colours), saved in `localStorage`, and follows your OS preference on first visit
- 🌑 Clean dark UI, mobile-friendly

## Run it

Open `index.html` in any browser, or serve the folder:

```bash
python3 -m http.server 8000   # http://localhost:8000
```

## Roadmap

CSV export/import → monthly budgets with progress bars → recurring entries → edit entries → multi-currency → yearly summary view → search entries → dark/light theme toggle → sample data → print-friendly monthly report → sort history entries. Full plan: [ROADMAP.md](ROADMAP.md).

## License

MIT — see [LICENSE](LICENSE).
