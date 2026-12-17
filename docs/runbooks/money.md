# Money: the books (#267)

How the **Money** tab records all the money in and out (income from grooms, expenses, owner money, the cash box), why nothing in it can be edited, and what to run on the box. 0.12.0 covers [#268](https://github.com/BOYSABIO/muttmetrics/issues/268) and [#269](https://github.com/BOYSABIO/muttmetrics/issues/269).

Not tax advice: the rules below are what the app does. What the accountant needs is collected in [#274](https://github.com/BOYSABIO/muttmetrics/issues/274).

## The rules

| Rule | Why |
|---|---|
| **No entry is ever changed or deleted.** A mistake gets a **counter-entry** (same amounts, opposite direction, same date) with a reason; then a fresh entry if needed. Postgres triggers refuse `UPDATE`, `DELETE` and `TRUNCATE` on `ledger_entry`, `document`, `document_file`, `entry_document` and `cash_count`. | German bookkeeping rules (GoBD): changes must stay visible and traceable. An editable list (like a spreadsheet) doesn't qualify. |
| **Gross = net + VAT on every row** (a CHECK). VAT is worked out from the total and the rate (19 / 7 / 0 %). A receipt that prints a few cents different is accepted within 0.10. A receipt with two rates is saved as one entry per rate, sharing the receipt. | VAT applies; the accountant needs net and VAT per rate. |
| **A groom's income books itself.** Saving a completed visit (no status counts as completed) writes its price and tip as income: two lines, *Grooming* and *Tips*, VAT inside at the rate in the settings (19 % by default; prices are what the customer pays). Editing the price, tip, date or payment, cancelling the visit or deleting it **reverses** what was booked (reason *Visit changed* / *Visit cancelled* / *Visit deleted*) and books the new figures. Other edits (minutes, notes) leave the books alone. Income can't be corrected by hand in Money. Grooms before the books start aren't booked. | One record of every sale (each groom with what was done and its price) without typing anything twice, and a history that can't silently change when an old visit is edited. A deleted visit's income stays, reversed, with a label that says so. |
| **Cash or card per groom.** Everything is cash for now; *Card* is on the visit form but greyed out until the bank (business account + card reader) is switched on. Card income goes to `bank`, so it never counts in the cash box. | No card reader yet; the switch keeps the choice ready without letting anyone pick it early. |
| **The cash box** is every cash entry up to a day (in minus out): starting cash, cash income, expenses paid from the box, owner money in or out, count differences. **Count the cash** compares what's in the box with that, on one screen (the very first count also asks for the starting cash there, blank if the box was empty). A difference must be explained: *I took money out* (owner draw), *I put money in* (owner contribution), or *Something else* (a cash difference, with a note). An expense not logged yet should be logged first, then counted again. Each count is kept (`cash_count`). | A counted box is how the tax rules expect a cash business to show its takings are complete. Money taken home is an owner draw, not a loss, so it gets its own explanation. |
| **The month:** *Revenue*, *Expenses* and *Profit* (= revenue − expenses), all **without** VAT (what the EÜR uses); *VAT to pay* = VAT on grooms − VAT on receipts (negative: VAT back); *Cash box* at the end of the month (or today). Entries in the list stay as paid (VAT inside). | The numbers the accountant works with, in the app's own words. VAT collected is the tax office's money, so it never counts as earned. |
| **Home = the numbers, Money = the records.** Home shows every amount without VAT (the rate is the one in *Money settings*): **profit first** (week and month: *revenue − expenses*; all time: since the books started), and beside it two equals: *In the business* (the cash box, plus the bank once it's on) and the rent (*to go*, or *Covered*); then revenue · grooms · hours · €/hour, the days and € / hour by coat. The rent bar, € / hour and the saved groom's week are without VAT too. Before the books start, revenue leads instead. Money shows the same period's figures, the VAT to pay and the entries. | One kind of amount everywhere on Home, so nothing has to be compared across "with" and "without" VAT. The old *Take-home* (prices as charged) looked like money to keep when part of it was VAT. |
| **Paid with own money** saves two entries in one group: the expense (out of the `owner` account) and an **owner contribution** for the same total (in). | Money from the owner's pocket isn't income; the cost still counts, and the cash box doesn't move. |
| **Every expense has a receipt or a reason.** *I'll add it later* keeps its VAT until the receipt is attached. *The shop gave none* and *Lost it* make a **self-made receipt** (Eigenbeleg): the full name and address of who was paid and what it was for are required, and it's saved **without VAT**. | Every entry needs a document behind it. A self-made receipt needs the payee, what was bought, the date and the amount, and VAT can only be reclaimed with a real receipt or invoice. |
| **Shop or company:** with a receipt, the name as printed is enough ("it doesn't need to be exact"); the receipt has the rest. | The receipt carries the seller's details; the name only has to find it again. |
| **Every expense gets a number** `B-<year>-<0001…>` the moment it's saved, photo or not, counting per year of the expense date without gaps (taken only inside the save that uses it). The groomer writes it on the paper and files the paper by number; a photo found later is added under the same number. The shop's own number can be kept too (`external_number`), and both are searchable. | The shop's number is the shop's: formats differ and some receipts have none. Ours gives one unbroken series, so a year's folder can be checked for completeness and every entry leads to its paper and back. |
| **Documents, both directions.** The paper behind an entry is a `document`: *received* (shop receipt, invoice, self-made receipt, contract, bank statement) with our number, or *issued* (later: a receipt-book copy, a card or till receipt for a groom) with only the issuer's number. Files (`document_file`) attach to it. Entries carry an optional `external_ref` (a bank transaction ID) for checking against a bank import later. | Switching from cash to card to a till later only adds new kinds; nothing already saved changes meaning. |
| **Two dates:** `happened_on` (the receipt's date) and `entered_at` (set by Postgres). Late entries are allowed and shown as "Entered N days later". | Filling in earlier months is expected; it stays visible. |
| **The books start** on `books_setting.starts_on`. No entry may be dated before it, or in the future. | The start of the books is still being decided; see below. |
| **The VAT rate in prices** is a setting (Money → *Money settings*, or `ops/books.py --income-vat`). A change applies to grooms booked from then on; income already in the books keeps its rate. | Whether and from when VAT applies is an accountant question (#274); the app follows the answer without rewriting the past. |

## In the app

**Adding things:** on a phone, the bottom bar has *Home · Clients · ＋ New · Money*; on a computer the header has *＋ New*. Both open the same four (Money has no add buttons of its own): **New visit**, **Expense**, **Owner money**, **Count the cash**. After a groom, the saved screen says what went into the books (*In the books: +€… revenue, incl. €… VAT · cash*).

**Money** tab, read top to bottom: **Week · Month · All** (the same picker as Home; Money opens on the month, *All* runs from the start of the books and loads older entries with *Show older entries*); one line of four figures for the period (*Revenue*, *Expenses*, *Profit*, *Cash box* with *Count*), totals without VAT and entries as paid, then the period's VAT to pay, the grooms and the last count; *Show* (Everything · Revenue · Expenses · Owner money · Cash box) next to search and categories; expenses still waiting for their receipt are tagged *Receipt to follow* in the list (filter: *Receipt to follow*); search and filters (always shown on a computer, behind *Search* on a phone); then the entries, newest first, as cards on a phone and a table on a computer (date, what, category, receipt, amount). A groom shows as *Pet · Service* with price + tip; an own-money payment shows both halves. Forms and an entry's details open as a dialog the size of their content (a sheet from the bottom on a phone); after a save, a small card says what was saved (and, for an expense, the number to write on the paper). *Money settings* (at the bottom) holds the VAT rate in prices.

- **A groom's entry:** price and tip with their VAT, cash or card, and *Open the visit* (edit it there; the books follow).

- **Add expense** (one screen, Save always in reach): *Add receipt* (photo, PDF or supplier e-invoice) or *No receipt?* with the reason; **Total paid**, with one line underneath showing the VAT (tap *Change* for another rate, a printed VAT a few cents off, or a receipt with two rates); *What was it for?*; category (sets the usual VAT); *Shop or company* (suggests ones used before); for a self-made receipt, *Their full name and address*; *Paid with* (*Cash box*, *My own money*, and *Bank* once switched on); the date (today unless changed). After saving: the receipt number, big.
- **Paid with own money** shows both halves in the list: the expense, and under it *↳ Owner contribution* with the amount put in. Its sheet explains the second half.
- **An entry:** details (net + VAT per rate), the receipt (photo, PDF opens; an e-invoice downloads), and:
  - **Correct** cancels it with a reason and opens a filled-in copy. The receipt stays with the copy, same number.
  - **Cancel entry** cancels it with a reason (e.g. entered twice).
  - **Log again** opens a copy dated today (monthly rent, the same order).
  - **Attach receipt**, for an expense saved as *I'll add it later*: the photo goes under the number it already has. Neither the entry nor the number changes.
- **Owner money:** money he puts in or takes out, not tied to an expense. Neither is income or a cost.
- **Count the cash:** the first time, the *starting cash* (what was in the box when the books start; *The box was empty* skips it). Then what's in the box now: the app shows what the books expect and asks about any difference.

## Files

Receipts live under `PHOTO_ROOT/receipts/<year>/` (same disk, permissions and nightly copy as the photos, [`backup.md`](./backup.md)).

- **Photos** are rotated and stripped of metadata like capture photos, but kept larger (2400 px) so small print stays readable. The paper original is filed.
- **PDFs and e-invoices** are kept **byte for byte**: for an electronic invoice the file is the original.
- The type is decided by the file's bytes, never its name.
- `ops/photo_sweep.py` **never** touches `receipts/`. An odd file there is for a person to look at.

## On the box

```bash
# as muttmetrics in /opt/muttmetrics
.venv/bin/python ops/books.py                               # what's set, how many entries
.venv/bin/python ops/books.py --starts-on 2026-09-01        # dry run
.venv/bin/python ops/books.py --starts-on 2026-09-01 --apply
.venv/bin/python ops/books.py --bank on --apply             # once the business account exists
.venv/bin/python ops/books.py --income-vat 19 --apply       # VAT inside groom prices
.venv/bin/python ops/books.py --book-visits                 # dry run: grooms not in the books yet
.venv/bin/python ops/books.py --book-visits --apply         # once, after deploying 0.12.0
```

- The migration sets the start to the **first logged visit**. It can move earlier at any time, but never past an existing entry.
- The bank can't be switched off once an entry uses it.
- **After deploying 0.12.0:** book the grooms already logged (`--book-visits`, dry run first). They all count as cash, so the cash box will show everything taken in since the books start. Do the **first count** soon after: most of the difference is money that went home, so pick *I took money out*.

## Not yet (later steps of #267)

Reading receipts automatically (#270), the money overview over months (#271), the accountant's export with locked periods (#272), and the business account: card switch, bank import and matching (#273).
