# ExpenseTracker — Build Roadmap

Each item lands as one complete, tested change.

- [x] Core app: add/delete entries, localStorage persistence
- [x] Summary cards (balance, monthly income, monthly expenses)
- [x] Month + category filters
- [x] Spending-by-category bar chart
- [x] Export entries to CSV (and import back)
- [x] Monthly budgets per category with progress bars
- [x] Recurring entries (salary, bills) auto-added each month
- [x] Edit an existing entry
- [x] Multi-currency support (PKR / USD / EUR)
- [x] Yearly summary view with monthly trend line chart
- [x] Search entries by title
- [x] Dark/light theme toggle
- [x] Sample-data button for first-time users
- [x] Print-friendly monthly report

## Polish (after the roadmap above)

- [x] Delete confirmation — deleting an entry asks first, so a stray click can't wipe a row
- [x] Sort history entries — newest / oldest first, or highest / lowest amount (amounts compare in PKR, so currencies sort fairly)
- [x] Delete confirmation for recurring entries — deleting a recurring entry asks first, like deleting a history entry
- [x] Edit-mode safety — deleting the entry you're editing exits edit mode, so the form can't stay stuck on "Save changes" with nowhere to save to
- [x] CSV import skips duplicates — re-importing a file never adds an entry that's already there (same type, title, amount, currency, category and date)
- [x] Clear all entries — one button wipes the whole tracker for a fresh start, with a confirmation first so a stray click can't empty it (and it exits edit mode if the entry being edited is wiped)
- [x] Budget warning when adding an entry — an expense that takes its category to 80%+ of its monthly budget (or over it) warns under the form, with the new total, so the overspend is caught at the moment of adding
- [x] Edit a recurring entry — click ✎ on a recurring row to change its title, amount, currency, category or day in the same form (cancel leaves it untouched); deleting the recurring entry being edited exits edit mode, like deleting the entry being edited
- [x] Duplicate an entry — a ⧉ button on each history row copies it with a fresh id and today's date, so weekly repeats don't need retyping
- [x] Reset filters — a ↺ button clears search, month, category and sort back to the defaults (empty search, current month, all categories, newest first) in one click
- [x] Filtered-history summary — a line under the filters totals exactly the rows on screen (count, income, expenses and net), so a filtered month, category or search has its own totals instead of only the this-month cards
- [x] Amounts keep their decimals — a converted amount shows up to 2 decimal places, so Rs 100 no longer displays as "$ 0" in USD (whole amounts still show whole)
- [x] Dates use the local calendar, not UTC — the default date, month filter, duplicated-entry date, sample data and CSV filename no longer slip a day behind in PKT (after midnight the UTC date is still yesterday, so a sample entry dated the 1st used to land on the last day of the month before)
- [x] History & recurring rows show the amount as entered — a USD 10 entry still reads "(USD 10)" next to its converted total when the display currency is PKR, so a converted total never hides what was actually typed (entries entered in the display currency show nothing extra)
- [x] Keyboard shortcut — press / anywhere outside a text field to jump to the search box, so finding an entry doesn't need the mouse
- [x] Delete confirmation for removing a budget — the ✕ on a budget row asks first, like deleting an entry or a recurring entry, so a stray click can't wipe a limit
- [x] Esc cancels an edit — pressing Esc while editing an entry or a recurring entry bails out like the Cancel button (even mid-typing in a form field), leaving the original untouched; with nothing being edited it does nothing
- [x] Amounts under 1 can be entered — the entry, budget and recurring amount fields had `min="1"`, so the browser refused small amounts like $0.50 even though the app itself accepts any amount above 0; all three now allow from 0.01
- [x] CSV import rejects impossible calendar dates — "2026-02-30" or "2026-13-01" used to pass the shape check and land in a month no filter can reach, so the entry vanished from the history and yearly chart while still sitting in localStorage; bad-date rows are now counted as skipped
- [x] Search matches the category too — typing "food" finds every Food entry even when the title says nothing about food, so the search box works like the category filter without switching to it
- [x] Entry ids are always unique — a fast double-click on Duplicate (or a recurring batch / CSV import landing in the same millisecond) used to share a Date.now() id, so editing or deleting one entry could act on the wrong row; new ids now come from a strictly increasing nextId() that also stays above every id already stored
- [x] Duplicating a sample entry no longer copies its sample flag — the copy used to carry `sample: true`, so "Remove sample data" would delete a duplicate the user had made themselves; the copy is now the user's own entry
- [x] CSV import skips rows with an unknown currency — a 6-column row naming a currency the app doesn't know (GBP, say) used to be imported as PKR, silently misstating the amount; it is now counted as skipped, like an impossible calendar date (an empty currency cell still means PKR)
- [x] CSV import accepts dates without leading zeros — a row dated "2026-2-3" (as other tools often export it) used to be skipped as an invalid row even though it is a perfectly good date; it is now normalised to "2026-02-03" on import, in both the 6-column and the old 5-column format (impossible dates like 2026-02-30 are still skipped)
- [x] CSV import is case-insensitive — a row typed "Expense,groceries,100,usd,food,…" used to be skipped as invalid (or stored under a "food" category no filter or budget matches); type and currency now match in any case, and a known category is stored in its canonical spelling ("Food")
- [x] CSV import parses amounts strictly — a quoted thousands-separated amount ("1,000") used to import as 1, silently misstating the entry, and trailing junk ("100abc") imported as 100; proper thousands groups now parse at full value ("12,500.50" too) and anything that is not a plain number is counted as a skipped row
- [x] Empty history says why it's empty — when entries exist but the month/category/search filters hide them all, the history no longer claims "No entries yet" (which made last month's entries look deleted at month rollover); it points at the filters and Reset instead, and a search with no hits names the query and mentions category matching too
- [x] Remove sample data asks first — "Remove sample data" was the one destructive button with no confirmation, so a stray click wiped the demo rows; it now asks (naming how many sample entries go, and that your own entries stay), and cancelling leaves everything put
- [x] Entry form keeps its selections — adding an entry used to reset type, currency and category to expense/PKR/Food, so a run of similar rows (several USD transport fares) meant re-picking all three every time; they now stay put, title/amount clear, and focus returns to the title for the next entry
- [x] Yearly best/worst month ignores empty months — empty months net 0, so a year with only expenses called an untouched month its "best" (and a future month the "worst" of an income-only year); best and worst are now picked only from months that actually have entries
- [x] New recurring entry applies this month at once — adding a salary or bill mid-month used to leave it at "0 of 1 added for this month" with nothing in the history until the next reload, because recurring instances were only applied on page load; the new entry's instance for the current month now appears immediately (still exactly once, via the applied-months record)
- [x] Removing sample data exits a sample edit — "Remove sample data" while editing a sample entry used to leave the form stuck on "Save changes" with the entry gone, so saving silently updated nothing; it now exits edit mode like deleting the entry being edited or clearing everything (editing your own entry is untouched)
- [x] Editing a recurring entry updates this month's instance — changing the rent mid-month used to leave the row already added for this month at the old amount, so the cards, budgets and history disagreed with the recurring list until next month's instance landed; the current month's instance now follows the edit (type, title, amount, currency, category and clamped day), earlier months stay as history, a deleted instance is not resurrected, and duplicating a recurring instance drops its recurring link so the copy is a one-off the edit can't rewrite
- [x] CSV import honours the header column order — a file from another tool exporting `date,title,amount,category,type` used to have every row read positionally (the date taken for the type) and skipped as invalid; columns are now matched by header name in any order, unknown extra columns are ignored, and a header with no currency or category column imports as PKR / Other (headerless files keep their positional meaning)
- [x] CSV import keeps a mid-field quote as a character — a quote only opens a quoted field at the start of a field, so an unquoted title like 5" nail no longer flips the parser into quoted mode and swallows every comma and newline after it (the whole rest of the file used to land in one field and every following row was lost); properly quoted fields with doubled quotes still parse as before
- [x] Custom categories from a CSV import join the dropdowns — a category the app doesn't ship with ("Pets") used to be unfilterable and couldn't get a budget, and editing such an entry blanked its category because the form's select had no matching option; custom categories in use now appear in the entry/recurring forms, the history filter and the budget picker, so they behave like built-in ones
- [x] Infinite amounts are rejected — a CSV amount like "1e999" (or a 400-digit number) parses to Infinity, which passed the `amount > 0` check and then saved to localStorage as `null`, so the entry returned with no amount and every total turned NaN; entry, recurring, budget and CSV-import amounts now all require a finite number above 0, and a non-finite CSV row is counted as skipped
- [x] Corrupted stored entries no longer poison the tracker — rejecting infinite amounts stopped new corruption, but a row already saved with amount `null` (what JSON made of Infinity) stayed in localStorage forever, turning every total NaN on every load, and a row with no date crashed rendering outright; loading now drops unusable rows (unknown type, empty title, non-finite or non-positive amount, impossible date, unknown currency), repairs what it safely can (numeric-string amounts, unpadded dates, missing category/currency, missing or duplicate ids), and writes the cleaned list back so the corruption is gone for good
- [x] Corrupted stored budgets and recurring entries no longer poison the tracker — entries were sanitised on load but budgets, recurring entries and the applied-months record were loaded raw: a budget limit saved as `null` rendered as "Rs NaN" forever, a recurring row with a null amount copied itself into a fresh history entry every month, a non-array recurring list crashed rendering outright, and an applied record holding a string instead of a month list made `.includes()` match substrings (a month could look applied when it was not) while `.push()` on it crashed; loading now drops unusable budgets/rows/months, repairs what it safely can (numeric-string amounts and limits, missing category/currency, a day outside 1–31 clamped, missing or duplicate ids), and writes the cleaned values back
