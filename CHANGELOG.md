# Changelog

All notable changes to MuttMetrics are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
starting at **0.6.0** for M6 (production-ready track).

Do **not** put client names, phone numbers, prices, or salon counts in this file.

## [Unreleased]

## [0.15.0] — 2026-12-24

A month in the calendar. No migration.

### Added

- **Week or month in the calendar**, with the same switch as Home and Money. It remembers the choice on each device
- **The month on a computer:** a rounded tile per day with its bookings as small blocks (when and who, in the colours of the week, with the note mark) and the hours booked. A tap on a block opens the booking, on an empty spot it books that day, and on the day's number it shows that week. A day with more than four says how many more
- **The month on a phone:** the days with a dot per booking, and the picked day's grooms under them. A swipe turns the month

### Changed

- On a phone, the calendar's title now stands over the switch, as on Home. Scrolling takes the title away and leaves the switch
- *Back to this week* no longer covers part of the days on a phone

## [0.14.0] — 2026-12-24

The calendar: the groomer's week, filled in by hand, with every booking one tap away from its visit. **One migration** (two new, empty tables; nothing existing changes).

### Added

- **Calendar**, a tab of its own ([#44](https://github.com/BOYSABIO/muttmetrics/issues/44), groomer-operated part; why it's built this way: [ADR-005](docs/architecture/adr/005-bookings.md)). On a computer the week is seven columns with the hours down the side, and a click in an empty spot books that time; on a phone the days sit in one line at the top, over a list that opens at today, and a swipe turns the week
- **Coming up on Home**, beside the numbers on a computer and under them on a phone: the next seven days in one line, and the picked day's grooms under it. A groom from the last days that was never logged gets a line at the bottom
- **Made to look like the rest of the app, not like an office calendar:** every day is a pale rounded lane, as in Home's *Day by day*, and every groom a soft rounded block in it, as tall as it takes: green at the salon, blue somewhere else, grey done, red not logged, a dashed outline when it's off. Two dogs in one booking are two blocks that belong together. A block lifts under the mouse and gives a little under a thumb
- **A booking** is one client at one exact time with one or more pets **back to back**: pick the client and all their pets are ticked, in an order you can swap. Service and minutes are filled in from the pet's own last grooms (else the breed, else the service), and it says when they'll be ready, what else is on that day, and when two bookings overlap
- **Where:** *At the salon* or *Somewhere else*, with a place if you like; places used before are one tap
- **New clients** can be added while booking, with all their pets (the same form as in New visit)
- **Tap a booking**, on Home or in the calendar, and it opens right there: the *For next time* note, breed, size, coat and handling, health and behaviour notes, the usual cut and the last groom, with a tab per pet. The pet's profile and the owner's page are one tap further, and *Back* returns to where you were. In the week a small mark says there's a note
- **Start visit** from the booking, with the service filled in. Saving the groom closes its booking, wherever the visit was started; a day that passed without one says *Not logged*, and *Log visit* uses the right date
- *Cancelled* and *Didn't show up* stay in the calendar, crossed out, and can be put back on. *Delete* is for a booking typed in by mistake
- **＋ New → Booking**

### Changed

- A visit that came from a booking keeps the service that was **booked**, next to what was done, and records whether the plan changed (`pivoted`, [#188](https://github.com/BOYSABIO/muttmetrics/issues/188)). Visits without a booking are as before
- The client export includes bookings. Erasing a client deletes the bookings that never became a groom and clears the places of the others

### Fixed

- **Clients and New visit listed at most 50 pets.** From the 51st on, the ones at the end of the alphabet were missing without a word, and searching for them said nobody had that name
- **"Saved" came a moment too early.** The app was told so just before the database had finished, so a list that reloaded right after could miss the new entry until the next look, and a save that failed at the very end would have been shown as saved. Now the database is done first. Needs FastAPI 0.121 or newer; the deploy installs it

## [0.13.0] — 2026-12-24

A note to yourself for a pet's next groom, and new clients with more than one pet in one go. **One migration** (a new empty column on the visit, no existing row changes).

### Added

- **For next time:** a box on the last step of New visit (and on Edit visit) for anything worth knowing at that pet's next groom. It shows at the top of the pet's page and on every step of its next visit, and the pet carries a small note mark in Clients and in New visit's list
- The note goes away by itself: once the next groom is saved, only a note written after *that* groom shows. *Keep it* carries the old one over with one tap. A cancelled visit or a no-show leaves it standing. Old notes stay with the groom they were written after, under *Recent visits*
- **New client: *+ Another pet*** adds as many pets as the owner brings, saved together. The visit starts with the first; the others are one tap away on the saved screen

### Changed

- The client export includes the note, and erasing a client clears it like the other free text

## [0.12.2] — 2026-12-22

A second look at every screen: the client pages and New visit now look like the rest, and half-typed changes can't get lost. Screens only: no migration, nothing to do on the box beyond the deploy.

### Changed

- **An empty week still says where things stand:** on a Monday before the first groom, Home shows *Cash box*, the month's rent and *Total hours* under *No grooms logged this week*. A week with only an expense in it shows its profit
- **Clients** has its title like every other page, and *missing basics* in the list's header is a button: it shows only the pets whose profile has a gap, *Show all* brings the rest back
- **New visit** picks from the same kind of list as Clients (two columns on a computer), with when each pet was last in. When nobody matches it offers *New client*, and on a computer the ＋ beside the search says so too
- **New client** is two short lists (the owner, the pet) with one line of help. That a phone number tells two people with the same name apart is said when it happens, not in the label
- **An owner's page** matches the pet's: contact and preferences as lists, their pets as rows. *Locale* is **Language**, picked from a list ([#248](https://github.com/BOYSABIO/muttmetrics/issues/248))
- **The Save bar appears when there's something to save** (pet, owner and visit pages). It used to cover the bottom of the page all the time
- Edit visit: the date is one line with *Change*, and *Coat & notes* takes the full width on a computer
- **Cash box** on Home says *by the books* (it's what the entries add up to, not a count). Below zero it says *count the cash*, on Money too
- **The tab you're on takes you back to its first screen:** *Clients* on a pet's page goes to the list
- Smaller things: one kind of minus sign, *Nobody called "…"* instead of *No matches*, long owner names end in *…*, the after photo's frame is as light as the lists around it, the search box's ✕ is in the app's colour

### Fixed

- **Half-typed changes could be lost without a question:** *Back* on an owner's page and on Edit visit, the tabs and *＋ New* from any of these pages, *Start visit* and the owner's name on a pet's page. They all ask first now, and so does closing the browser tab
- Changing a pet's photo, or saving one of its visits, threw away half-typed changes on the pet's page
- A money form opened from *＋ New* and cancelled opened again the next time you went to *Money*

## [0.12.1] — 2026-12-17

A calmer Home and Money, and dark mode put right. Screens only: no migration, nothing to do on the box beyond the deploy.

### Changed

- **Home, top to bottom:** the green card is profit and what made it, *Revenue* and *Expenses* as two figures (beside the number on a computer, under it on a phone). Under it two panels of three: *Grooms · Hours · €/hour* against the period before, and where things stand: *Cash box*, the month's rent and **Total hours** groomed since day one. Then the days beside **€ / hour by coat**, and *All time* and *Timing* as two quiet lines
- Every number shows once and has one name: *without VAT* is on the profit label, *In the business* is called **Cash box** like on Money, the 90-day average is the coat card's last line. A €/hour that needs more grooms shows *—* and *after 5 grooms* instead of *4/5*
- In the month view a week's bar is no longer red because of one long day; the corner still counts the days over the cap
- **One heading per screen:** the salon's name and *MuttMetrics* are a small label at the top (on a phone right over the page's title, with no line between), so *This week* or *Money* is the only heading
- **Forms are lists, not stacks of boxes** (New visit, Edit visit, Expense, Owner money, Count the cash): fields that belong together are one list, the name on the left and its value on the right, a hairline between rows. New visit's last step is three short lists (the groom, the money, the coat) and the photo; on a computer it fits one screen. Fields and chips have a soft edge instead of the ink outline, and a chip no longer has a second checkbox drawn inside it
- **Where to type is visible:** a typed value sits in a faint well on the right of its row (*0.00*, *optional*), which lights up while typing. On a computer New visit's last step is two columns that each stack on their own
- **Dropdowns** open as a panel in the app's own look on a computer (rounded, roomy rows, a tick on the chosen one); phones keep their own picker. Where the browser draws the list itself, it's readable in dark mode (it was cream on white)
- **The amount leads a money form:** big and centred on a line, the details as a list under it
- **Count the cash, set up once:** the first time asks one question first (*was there cash in the box when the books started?*, *It was empty* by default), then the count. After that it's only ever the count, and the form says when it was last done. Money's cash box shows *counted today / 3 days ago*, and *not counted for 9 days* in red once it's been over a week
- **New visit asks for less:** the date is one line (*Thu 17 Dec (today)*, with *Change*) instead of a box; *Paid with* is gone until the card reader is on (there was only *Cash* to pick); labels no longer say *(optional)*
- Edit visit says *Estimated 60–90 min when it was logged · 27 days since the visit before* instead of *P50 / P90*
- **Money:** *Revenue · Expenses · Profit* for the period, then *Cash box* (when it was last counted) and *VAT to pay* as their own pair. *Count* is no longer a link beside the cash box: counting is in **＋ New**
- **One filter row:** search, wide, with one *Show* list beside it (it now also holds *Receipt to follow*). Categories appear when it shows *Expenses*
- **The entries are one panel** on a phone too, like the client list, under a line per day (*Today*, *Wed 16 Dec*), so titles and amounts get the full width. A groom's second line only appears for a tip or a card payment; a self-made receipt is tagged just that, with the reason in its details
- *Attach receipt* is the green button only while a receipt is awaited
- **＋ New:** *New visit* first, then the three money entries as a group, each with its colour: green for a groom, red for an expense, blue for owner money, mustard for the count. Drawn icons here and in the bottom bar instead of text symbols

### Fixed

- **Christmas snow was brown in dark mode**, in the air, on the cards and in the confetti: it used the page's own paper colours. It's white in both now
- Dark mode: the chosen *Week / Month / All* was cream on yellow, and green amounts and links were too dark to read
- The shine that crosses the green card once stayed on it as a pale band
- Count the cash: the *What might explain it?* box was unstyled (grey-blue), and *Say what the difference was* stayed on screen after it was answered
- *Ok coats* is *OK coats*; the little arrow on dropdowns was drawn in two halves with a gap; cards on Home had their shadow cut off on the right; the line over the client list ran past the edge on a phone

## [0.12.0] — 2026-12-17

**Money**, the books ([#267](https://github.com/BOYSABIO/muttmetrics/issues/267), [#268](https://github.com/BOYSABIO/muttmetrics/issues/268), [#269](https://github.com/BOYSABIO/muttmetrics/issues/269)): every groom books its own income, expenses come with numbered receipts and VAT, owner money and the cash box are tracked, and corrections never rewrite anything. On a phone the main places and a **＋** move to a bottom bar. **One migration** (run by the deploy). **On the box, after deploying:** book the grooms already logged and check the start of the books with `ops/books.py` (below).

### Added

- **Income from grooms, automatically:** saving a completed visit books its price and tip as income (VAT inside, 19 % by default, changeable in *Money settings*). Editing, cancelling or deleting the visit reverses what was booked and books the new figures, with the reason. The groom's saved screen says what went into the books as revenue, and the VAT inside it
- **Paid with** on the visit form: *Cash* (everything for now) and *Card*, greyed out until the card reader is switched on
- **The cash box:** **Count the cash** on one screen: what's in the box, what the books expect beside it (*It matches*, or *€X less in the box*), and what the difference was (*I took money out* / *I put money in* / *Something else* with a note). The very first count also asks for the starting cash on the same screen (blank if the box was empty). The balance is on Money
- **Home is the numbers, Money is the records.** Home shows money **without VAT** (the VAT inside prices isn't the groomer's to spend). Read top to bottom in the order it matters:
  - **Profit first**, for a week and a month alike (*€X revenue − €Y expenses, without VAT*, against the same days last time), and beside it two equals: **In the business** (the cash box; the bank joins it once it's on) and **the rent** (*€1,418 to go*, its bar, *€582 of €2,000*). **All time**: profit since the books started, in the business, and the next groom milestone, with what's left after rent. Before the books start, revenue leads instead
  - then *Revenue · Grooms · Hours · €/hour* in a quiet row under the card, the days, and € / hour by coat
  - *Timing* (how long grooms took against the estimate) is folded away: one line, opened when wanted
  - the rent bar, € / hour by coat and the saved groom's *Revenue · this week* are without VAT too, so every amount on Home is the same kind
- **Money tab**, read top to bottom: **Week · Month · All**, the same picker as Home (Money opens on the month; *All* shows the newest entries and *Show older entries*); one line of four figures (*Revenue*, *Expenses*, *Profit*, *Cash box* with *Count*), totals without VAT, entries as paid, and the period's VAT to pay; *Show: Everything · Revenue · Expenses · Owner money · Cash box* as a filter next to search and categories; expenses waiting for a receipt tagged in the list; then the entries: cards on a phone, a table on a computer
  - forms and an entry's details open as a **dialog the size of its content** (on a phone, a sheet from the bottom), with Cancel / Save always at its foot. A tap outside doesn't close a form, so half-typed money stays
  - after saving, a **small card** says what was saved, the way a groom gets its saved screen: the stamp, the amount, who and what, and for an expense the number to write on the paper
  - **Add expense**, one screen with Save always in reach: *Add receipt* (photo, PDF or a supplier's e-invoice) or *No receipt?*; the total paid, big, with the VAT on one line underneath (*Change* for 7 % / none, VAT printed a few cents different, or a receipt with two rates); what it was for; category; shop or company (suggests ones used before; with a receipt the name doesn't need to be exact); paid with *Cash box* or *My own money*; the date (older dates fine)
  - the **number** to write on the paper (`B-<year>-0001`, counting per year with no gaps), on the saved card. Every expense gets one straight away, photo or not; a photo found later goes under the same number
  - an expense's sheet: net + VAT per rate, the receipt, **Correct** (cancel with a reason, then a filled-in copy that keeps the receipt and its number), **Cancel entry**, **Log again**, **Attach receipt**; a groom's sheet: price and tip with VAT, and **Open the visit**
  - **Owner money:** money put in or taken out, not income or cost: *Put money in | Took money out*, the amount, the date (today until changed), a note
- **Dark mode:** follows the phone's or computer's own light/dark setting; *Theme: auto / light / dark* in the footer pins it on this device. The same retro look on warm dark paper; set before the first paint, so it never flashes light
- **Navigation:** on a phone, a bottom bar *Home · Clients · ＋ New · Money* (＋ New is a tab like the others, nothing floats over the page); on a computer, *＋ New* in the header. Both open **New visit**, **Expense**, **Owner money**, **Count the cash**, so Money has no add buttons of its own
- **Paid with own money** saves the expense plus an owner contribution, so the cost counts and the cash box doesn't move. The list shows both halves (the expense, and under it *Owner contribution*)
- Every expense needs a receipt or a reason. *I'll add it later* keeps the VAT until the receipt is attached. *The shop gave none* or *Lost it* makes a **self-made receipt**: the full name and address of who was paid and what it was for are required, and it's saved without VAT
- **Documents** behind the entries, in both directions: received now (shop receipt, invoice, self-made receipt), issued later (receipt book, card or till receipts for grooms) without changing what's saved. The shop's own number can be kept and searched, and every entry has room for a bank reference to check against a bank import later
- Categories in English in the app, with German names kept for the accountant's export
- `GET /money/summary?start=&end=`: revenue, expenses, profit, VAT and the cash box for any range (Home uses it). `GET /money/entries` also takes `start`/`end` and a `limit` (groups, newest first, with `has_more`). `/metrics/period` also sends the VAT rate in prices, and the rent figures without VAT (`take_home_net`, `covered_on_net`, `after_rent_net`)
- `ops/books.py`: show or move the start of the books, switch the bank on later, set the VAT in prices, and **book the grooms already logged** (`--book-visits`). Dry run unless `--apply`
- Docs: [`money.md`](docs/runbooks/money.md) (the rules and why), `schema.md`, `privacy.md` (money records are business records, kept by tax rules), `backup.md`

### Fixed

- **The app didn't build on Windows** (since 0.10.0): `Festive.tsx` sat next to `festive.ts`, and Windows doesn't tell the two names apart, so `import './Festive'` found the wrong file. Renamed to `Snowfall.tsx`; a test now fails on any OS if two frontend files differ only in case
- `test_deploy.py`'s umask test skips on Windows, where `os.umask` exists but always reads back 0

### How it's kept honest

- `ledger_entry`, `document`, `document_file`, `entry_document` and `cash_count` are **append-only**: Postgres triggers refuse updates, deletes and truncates, so a mistake can only be fixed by a visible counter-entry with a reason
- Every row satisfies gross = net + VAT (a database check)
- A groom's income changes only through its visit: the old figures stay, reversed, with the reason; a deleted visit's income stays too
- Receipt photos are stored larger than capture photos so small print stays readable; PDFs and e-invoices are stored byte for byte; the file type is read from the file, not its name
- Receipts live under `PHOTO_ROOT/receipts/`, so the nightly copy includes them; `ops/photo_sweep.py` never touches them

### On the box (as `muttmetrics` in `/opt/muttmetrics`, after hours)

```bash
.venv/bin/python ops/deploy.py --to v0.12.0
.venv/bin/python ops/books.py                       # when the books start (the first logged visit)
.venv/bin/python ops/books.py --book-visits         # dry run: the grooms that will be booked
.venv/bin/python ops/books.py --book-visits --apply
```

Then, on the phone: **Count the cash** once. The grooms booked all count as cash, so most of the first difference is money that went home: *I took money out*.

To move the start: `.venv/bin/python ops/books.py --starts-on YYYY-MM-DD` (dry run), then add `--apply`.

## [0.11.0] — 2026-11-25

Bath and Trim as their own services, and "is the rent covered?" on the take-home card. **Two migrations** (run by the deploy). **On the box, after deploying:** set the rent once with `ops/rent.py` (below). No seed.

### Added

- **Bath** and **Trim** as services of their own, next to *Bath and trim*, for the days it's only one of them. About an hour each before size and coat (the groomer's estimate); the prediction scales it per dog. Added by a migration, so they appear on the box with the deploy; also in the seed for dev and CI
- **Rent on the take-home card** ([#229](https://github.com/BOYSABIO/muttmetrics/issues/229), step 1):
  - week and month views: a bar with the month's take-home against its rent, *November rent: €X of €Y · €Z to go*, then *covered on Nov 18 · €Z on top*. Also on an empty week's card, so it's there on a Monday before the first groom
  - All time: *Rent since March: €X · €Y left after rent* (or *still to cover*)
  - rent is due on the 1st, so a month counts in full from its first day; take-home includes tips
  - nothing shows until a rent is set
- `fixed_cost` table (one row per change, "from this month on") and the `metric_rent(p_start, p_end)` range function; `/metrics/period` returns `rent` and `all_time.rent_since` / `rent_paid` / `after_rent`
- `ops/rent.py`: show or set the rent on the box (dry run unless `--apply`). The amount lives in the box's database only, never in the repo
- Demo data has a made-up rent, so the bar shows in dev and in the e2e test

### On the box (as `muttmetrics` in `/opt/muttmetrics`, after hours)

```bash
.venv/bin/python ops/deploy.py --to v0.11.0
.venv/bin/python ops/rent.py --set <amount> --from <YYYY-MM>          # dry run
.venv/bin/python ops/rent.py --set <amount> --from <YYYY-MM> --apply
```

## [0.10.1] — 2026-11-23

The money boxes on a visit are now hard to mix up. Frontend only: no migration, nothing to do on the box beyond the deploy.

### Fixed

- **A tip could be counted twice.** The visit form's *Final price / Tip / Quoted price* boxes made it easy to type what the customer paid in total (price plus tip) as the final price, and take-home adds the tip on top. They are now:
  - **Price for the groom (€)**, *without the tip*, with the price list's minimum for the chosen service and add-ons as a hint when prices are set on the box
  - **Tip (€)**, *only the tip, empty if there wasn't one*
  - a check line under them: *Customer paid €X in total · €Y groom + €Z tip*
  - **The price changed from what I told them**: ticked, it asks *What you told them before (€)*; unticked, the quote is saved as the price
  - a gentle note when one box is exactly the other plus the tip
- The same boxes on *Edit visit*, which opens with the tick set when a visit's quote and price differ
- Prices accept a comma (`45,50`) on New visit too, and a tip that isn't a number is caught before saving
- Docs: [`schema.md`](docs/architecture/schema.md) says what each money column holds

## [0.10.0] — 2026-11-18

Christmas accents you can switch on and off. Frontend only: no migration, nothing to do on the box beyond the deploy.

### Added

- **A Christmas switch** next to *Sound* at the bottom of Home and Clients. Off by default, remembered on that device. On:
  - both dogs wear a Santa hat everywhere they appear (over the take-home card, on the Saved screen, while waiting, in the empty week and the delete box)
  - a string of lights hangs under the header, the bulbs taking turns to glow
  - snow lies along the top of the take-home cards, and a few square flakes drift over Home and Clients (never over New visit)
  - the Saved screen's confetti turns red, green, gold and white, and its sound becomes a three-note jingle
  - the dot after the name becomes a red bauble
- All of it hangs off one attribute (`html[data-festive='on']`, `festive.ts` / `festive.css`), so with the switch off none of it applies. The flakes and the glowing stop under reduced motion; the hats and the snow on the cards stay

## [0.9.0] — 2026-11-17

The client list shows each pet's photo and what's still missing on it, and "Doodle" joins the breed list. No migration. **On the box, after deploying:** `python -m muttmetrics.seed --breeds-only` (never the plain seed there).

### Added

- **Photos in the client list** and in New visit's pet list: the same photo as the pet's profile (its profile photo, else its latest before-photo), as a small copy so a list doesn't download every full photo. `GET /photos/{id}?size=thumb` makes that copy on request (192 px, never stored); `GET /pets` now returns `avatar_photo_id`. Changing the photo on a profile updates the list behind it
- **What's missing, at a glance:** after a pet's name in the client list, four small squares for the basics (breed, size, coat, handling), hollow for each one nobody has filled in; the header counts the pets still missing any. A pet with all four shows nothing. Hover or a screen reader gives the words ("Basics 2 of 4. Missing: size and coat"). `GET /pets` returns `basics_missing`; the rule is the profile's "n of 4" (`pet_vocab.BASICS`)
- **"Doodle" in the breed list**, for a poodle cross whose other half isn't known (or when the owner just says "a doodle"). Curly coat, high matting risk, a middle size as the starting guess (a weight on the dog still wins). It couldn't be added in the salon: typing "doodle" already matched Goldendoodle, Labradoodle and the others, and *Add a breed* only appears when nothing matches. The catalog is now 78 breeds (69 dog, 9 cat)

## [0.8.0] — 2026-11-17

The whole app, polished: it moves, it answers every tap, and saving a visit is worth looking at. Frontend only: **no migration, no API change, nothing to do on the box beyond the deploy.** The rules are in `docs/architecture/ui-conventions.md` ("Motion").

### Added

- **A "Saved" screen worth finishing a visit for.** After *Save visit*: a stamp with a check, a short burst of confetti, the visit read back like a receipt (service, minutes, price, tip), and the week's take-home counting up by what this groom earned, with the next groom-count milestone under it. *Done* is the main action; another pet from the same owner (or adding one) is one tap below it
- **The timer is a stopwatch face** (`TimerDial`): sixty ticks light up through each minute, a hand goes round once a minute, and the middle shows the time, when it was started, and the minutes once stopped. Readable from across the room; the phone gives a short buzz on start and stop where it can
- **Screens move the way you're going.** Opening a client or the next wizard step slides in from the right, back slides the other way, New visit rises from the bottom. The header, the step tracker and the bottom bar hold still while the content between them changes; the nav pill slides between *Home* and *Clients*; a pet's avatar travels from its row to its profile. Uses the browser's View Transitions, with a plain cut where they aren't available
- **Messages are toasts.** Status lines ("Saved", "Nothing changed", problems) float above the bottom bar instead of pushing the page down. Good news leaves by itself; a problem stays until the next action or its ✕. The toast moves up with the on-screen keyboard where the browser reports it
- **Loading shows the shape of what's coming** (dashboard cards, client rows, the pet list in New visit) instead of the word "Loading". **When a wait runs long** (about a second), the two dogs look over a line at you: the black-and-white one pants with his tongue hanging over it, the black one gives him a look now and then, and both tails wag. The same scene covers the whole screen when opening a profile or saving a visit takes its time
- **Two pixel-art dogs live in the app** (`PixelDogs.tsx`, drawings in `pixelSprites.ts`; made of squares in code, no image files). The black-and-white one, tongue always out, is the happy one: he waits in the corner of an empty week and sits on the milestone line of the Saved screen, where he hops when the money lands. The black one, with the same look whatever happens, guards things: he looks over the top of the take-home card (his tail wagging beside his head gives him away), sits next to his friend on the Saved screen, and sits in the *Delete this visit* box
- **Quiet sound effects** (`sound.ts`; made in the browser, no audio files): two notes up when the timer starts and the same two down when it stops, a soft stamp and three notes when a visit is saved, one note when something small goes through, one low note when something needs attention. **Sound on / off** is next to the version at the bottom of Home and Clients, and is remembered on that device. On an iPhone the silent switch mutes it too; on Android it follows the media volume
- **Home-screen app:** a web manifest and icons (`frontend/public/manifest.json`). A shortcut added to the phone's home screen from 0.8.0 on has the paw icon and opens full screen. Shortcuts made earlier keep working as before (`groomer-access.md` says how to switch)

### Changed

- **Dashboard:** the take-home, grooms and € / hour count to their value (from the previous value when you change week or month), the day bars, coat bars and milestone line draw themselves, and the take-home card gets the paw from the app icon
- **New visit on a phone is a labelled button** ("+ New visit") that shrinks to the round "+" once you scroll, so it stops covering what you're reading
- **Pets without a photo show their initial on one of six colours** (the same pet always gets the same one), in the client list, the pet list in New visit and on profiles, instead of the same stock icon on every row. Owners get the same avatar
- **The photo steps** show an empty frame you can tap to take the picture, and the photo arrives like a print
- **Buttons that are working show a spinner in place** instead of changing their label to "Saving…", so nothing jumps; chips pop when picked; the "Unsaved changes" note slides in next to *Save changes*
- After saving or deleting a visit from a pet's profile, the profile says so ("Saved the visit" / "Deleted the visit")

### Accessibility

- **Reduced motion is respected everywhere:** with the device setting on, screens cut instead of slide, numbers show their value at once, nothing loops and the phone doesn't buzz. The e2e smoke runs this way (`playwright.config.ts`), because it reads numbers the moment they appear
- Toasts are `role="status"` (problems `role="alert"`); skeletons carry a hidden "Loading…" label and `aria-busy`; working buttons set `aria-busy`
- The dogs are decoration (`aria-hidden`) and hold still under reduced motion. No sound is ever the only signal: each one comes with something on screen

## [0.7.1] — 2026-11-14

Deploy fix found while deploying 0.7.0. No migration, nothing to do on the box beyond the deploy.

### Fixed

- **A deploy from a shell with a strict umask served a 403 page while reporting "Deploy OK."** `ops/deploy.py` built the SPA with the shell's umask; after a `umask 077` (set earlier in the same session for a rehearsal), `frontend/dist` came out owner-only, so Caddy, which runs as its own user, couldn't read it. The API kept answering, and step 9 only checked the API, so the deploy passed. Step 7 now builds under umask 022 whatever the shell has, and step 9 also requires the page itself (`GET <app>/`) to return 200 before `/api/services`, naming the likely cause when it doesn't (`release.md`)

## [0.7.0] — 2026-11-14

First M6.5 release: capture and the pet profile cleaned up, so they're quicker to use and the data is clean enough to train a model on later. **Three migrations; `c9d0e1f2a3b4` rewrites existing pet rows** (coat, size, sex): run the read-only checks in the release notes first. **On the box, after deploying:** `python -m muttmetrics.seed --breeds-only` (never the plain seed there).

### Added

- **About 60 more breeds, and "Add a breed".** The catalog grows from 20 to 77: common salon breeds and the doodle crosses, each with starting-guess typical minutes, matting risk, coat and size for the estimate (`seed/data.py`; the groomer corrects them). Breeds show their English name; typing the German one still finds them, accents optional ("schafer" → German Shepherd). When nothing matches, the picker offers *Add "X" as a breed* (`POST /breeds`): it's marked as added in the salon, and a twin with other capitals or the German name gets the existing breed back instead. A breed added in the salon has no typical minutes, so its dogs get no estimate until someone sets them. `python -m muttmetrics.seed --breeds-only` updates just the breeds (the full seed also rewrites services and would blank prices without the private pricing file)
- **Time vs estimate tells you what it means.** The timing card now says whether estimates run short, are cautious or are about right (a worst case should be beaten about 1 in 10 times), and shows every groom with an estimate as one bar: within the typical time / longer but within the worst case / past it. New SQL function `metric_estimate_bands` (migration `b8c9d0e1f2a3`, `analytics.md` "Estimate bands")
- `python ops/demo_data.py --recent`: about 12 weeks of synthetic visits ending today (`ops/demo_recent.py`), so the dev dashboard and video footage show current weeks: repeat dogs with history and estimates, owners with two dogs groomed back to back, cats, add-ons, tips, bad coats undercharged, and dog profiles only partly filled. Invented names and prices, fixed random seed, still only into an empty database; CI's e2e data is unchanged

### Changed

- **The pet profile, redone.** The top says what matters at a glance: breed · size · coat · handling, visits and how long ago, and heads-up tags (*Muzzle*, *Two people*, *Senior*, *Health note*). Then **Basics**, the four facts the estimate leans on, as taps with a "3 of 4" count: breed, size (S/M/L/XL by eye, or from the weight), coat (with a one-line hint per type), handling (*Easy … Very difficult*). Then grooming notes (usual cut, thickness, temperament, health), recent visits, and a folded *More details* (name, species, crossed with, weight, sex, and Yes / No for muzzle, two people, senior, where neither means nobody checked). On a computer: facts left, visits and details right. The bar says *Unsaved changes*, and Back asks before throwing them away
- **Pet profile data cleaned up so it can feed a model later** (migration `c9d0e1f2a3b4`, new `docs/architecture/pet-data.md`, ADR-001 amended). Every field a model may use is now a fixed list the database enforces (`src/muttmetrics/pet_vocab.py`):
  - **Coat:** one coat type per species: dog *Smooth, Double, Curly, Wire, Long & silky, Combination*; cat *Short-haired, Long-haired*. "Single" became "Long & silky", and *Wire* is new. Plus *Thickness* (thin / normal / thick, from the old density). Hair/fur, undercoat and sheds followed from the type and left the profile (the columns stay until a later cleanup)
  - **Size can be picked by eye** when the dog wasn't weighed; a weight still wins. A new `size_source` says which (`weight` / `eye`). Breed hints use the same four sizes (no more "xs")
  - **Blank stays blank:** saving the profile only sends what changed. Before, any save wrote "no" into every unticked box (muzzle, two-person, senior…), so "nobody checked" and "no" looked the same. Sex is *Female / Male* or blank (no "unknown" value)
  - **New:** *Usual cut* (the cut the dog usually gets), and one *Health notes* box (mobility and vet notes merged into it). Handling shows words (*Easy … Very difficult*); the stored 1–5 is unchanged
  - **Change log:** each profile save that changes a structured fact (size, coat, handling, breed…) writes a `pet_change` row, so an analysis can use what was known on a visit's date. No names or notes in it. Client export includes it; erase also wipes the new notes
  - Breeds: English names are unique per species (any capitalisation), and a breed records whether it came with the app or was added in the salon. The seed matches breeds by species + name
- **Coat condition is a word, not a number.** Capture and visit edits ask it as six taps (*Matted, Rough, Tangled, OK, Good, Great* for 0–5; tap again to clear) instead of a 0–5 field, and the dashboard uses the same words. "Coat 1" was easy to mix up with the dog's coat *type*. The stored value is still 0–5; the words live in one place (`frontend/src/condition.ts`) so they can change after the groomer has tried them
- **New visit works on a computer.** It was a phone strip in the middle of the screen; now the pets to pick from fill the width (2–3 per row) and the visit form uses two fields per row, while forms stay a readable column. The phone layout is unchanged
- **Buttons are in the same place on every screen** (`docs/architecture/ui-conventions.md`), so a thumb that learned one screen can't hit Delete or Save on the next. Leaving is always top left (*← Back* on pages, *✕ Close* in New visit; the bottom *Cancel visit* is gone). The bottom bar always ends with the main action on the right (*Save changes*, *Continue*, *Save visit*) with *← Back* to its left. *Delete visit* moved out of the bar into its own box at the end of the visit page, on the left, away from Save. *Start visit* moved up next to the dog's name. The header has *Home* and *Clients* tabs (Home used to be only the logo). In the inline Add pet form, *Cancel* is now left of *Add pet*
- **New visit: the bottom buttons stay put, and the timer step was redesigned.** The three steps share one bar pinned to the bottom of the screen (on a computer, the bottom of the card, which now scrolls inside), so *Continue* is in the same spot on every step instead of following the content. A step tracker (*Photo · Time · Details*) replaces "Step 2 of 3". The timer step is one big clock with a single *Start timer* / *Stop timer* button and a small *Reset timer*; "Minutes groomed" fills in when you stop and can be typed instead. Step 3's fields on a phone got even spacing
- **€ / hour by coat: every shave-down is one row** (migration `a7b8c9d0e1f2`, `analytics.md` amended). It was condition × shaved, up to 12 rows; shave-downs happen almost only on bad coats, so most "· shaved" rows could never fill. Now 6 conditions + "Shave-down" = 7 rows, and the coat sentence reads "Good coats earn €X an hour more than shave-downs"

## [0.6.7] — 2026-11-11

Owner-only files everywhere, and an erase that reaches the photo backups. No migration. **On the box, once:** reinstall `muttmetrics-api.service` (it gains `UMask=0077`) — see the release notes.

### Security

- **Photos are owner-only (`600`), and so are their backup copies.** The API service had no `UMask`, so new photos were written `644`, and `ops/backup.py` copied that mode into the backups (`shutil.copy2` copies permission bits; the umask from 0.6.3 didn't apply). The folders were all `700`, so nothing was readable by another account; the files now match. `UMask=0077` in `ops/server/systemd/muttmetrics-api.service` (pinned by `test_server_files.py`), and `backup.py` sets `600` on every copy
- **Client exports are owner-only** (folder `700`, files `600`) instead of following the caller's umask

### Changed

- The dev PC no longer holds real client data ([#222](https://github.com/BOYSABIO/muttmetrics/issues/222)): its database was recreated from synthetic fixtures, and dev photos/backups go to the repo's gitignored `data/dev/`. `privacy.md`, CONTRIBUTING, `photos.md` and `db-peek.md` say so. The pre-move data folder stays frozen as the second copy until [#221](https://github.com/BOYSABIO/muttmetrics/issues/221)

### Fixed

- **Erasing a client now removes their photo backup copies too** (found in the export/erase dry run, #198). `client_erase.py --apply` and `photo_purge.py --apply` delete each photo's copy under `<BACKUP_ROOT>/photos/` with the live file, report how many, and print the keys, which are the only record left for cleaning another copy (#221). Before, the runbook said to remove them by hand, but `client_erase` never showed the keys, and after `--apply` they were gone
- `client-requests.md` describes a real request on the home server: where to run it, how the export reaches the client without staying on the dev PC, and what to log
- Lifetime numbers were shown twice: week and month still had the "Since day one" card next to the new **All** mode. That card is gone; week and month end with a one-line link instead (grooms so far, how many to the next milestone, and "All time →", with the milestone as a thin bar) that switches to All
- All mode's date capsule was cut off ("Sep 22 – Nov…") and kept the dividers of the missing arrows. It now reads "Since Sep 22" and has the same width as in week and month, so the control doesn't jump when switching
- The All time hero repeated "since …" under the total; it now shows the tips split like the other modes (the capsule says since when)
- On a wide screen, Last 90 days alone took half the row and left the other half empty; a card on its own now spans the row (its coat rows keep a readable width)

## [0.6.6] — 2026-11-10

This week screen polish and tooling bumps. No migration.

### Added

- **All time** on the period toggle (Week · Month · All): lifetime take-home, grooms, hours and € / hour in the hero, with the next groom milestone. The date capsule shows first groom → today; the separate "Since day one" card is folded into this mode so it isn't shown twice

### Changed

- Bottom cards on This week stretch to equal height and equal width so Last 90 days and Since day one line up
- Dev tooling: ruff 0.17.4 (pyproject + pre-commit lockstep), Playwright 1.65.0, Vite 8.3.6

## [0.6.5] — 2026-11-08

A new This week screen ([#228](https://github.com/BOYSABIO/muttmetrics/issues/228)). No migration: the API passes new date ranges to the same SQL functions.

### Added

- **This week, rebuilt around what the groomer checks:** take-home as the big number, with grooms, hours and € / hour under it, each with ↑ / ↓ against last week (or last month). While a period is still running it's compared with the same days of the previous one ("at this point"), so a Tuesday isn't measured against a whole week
- **Day by day:** Mon–Sun bars of actual hours against the day cap, today highlighted, days over the cap marked (week by week in month view)
- **Last 90 days:** € / hour by coat now uses the last 90 days, whatever week or month is selected: up to 12 coat rows can't fill inside one week. One sentence compares the coats; rows still under 5 grooms show as "filling up" chips with their count
- **Since day one:** all-time grooms, hours and take-home, with the next milestone (25 → 50 → 100 …)
- API `/metrics/period` returns `recent` (`RECENT_DAYS` = 90), `all_time` and `previous_is_partial`; the definitions are in `analytics.md`
- Monitoring for the home server ([#104](https://github.com/BOYSABIO/muttmetrics/issues/104)): a heartbeat every 5 minutes (through Caddy to a route that needs the database, so one ping proves the whole chain; `/fail` if it breaks) and a success/failure report after every nightly backup, both to Healthchecks.io. The box only makes outgoing requests and sends no client data. Reference units in `ops/server/systemd/`, the env template in `ops/server/monitoring/`, setup in `home-server.md` §A5b
- `ops/server/apt/20auto-upgrades` and `ops/server/tailscale/policy-snippet.hujson` (the tag, the groomer's 443 grant and its test, with a placeholder group), so the whole box can be rebuilt from `ops/server/`

### Changed

- The backup unit's Healthchecks report is optional (`EnvironmentFile=-…`; no URL = no report), so a rebuild works in any order and the backup never depends on monitoring
- The timing numbers ("ran long", "past worst case") appear only once visits carry a time estimate, and then over 90 days. None do yet: new clients created at capture have no breed, and the estimate comes from the breed ([#121](https://github.com/BOYSABIO/muttmetrics/issues/121))
- Docs: the second backup copy ([#221](https://github.com/BOYSABIO/muttmetrics/issues/221)) is no longer an M6 gate; until it exists, losing the box's disk is an accepted risk, written down in `privacy.md` and `backup.md`

### Removed

- The "Plan changes" row ([#188](https://github.com/BOYSABIO/muttmetrics/issues/188) was decided not planned, so it could only ever say "not captured"), and the Day load list with its planned bars (it judged a day on estimates that don't exist yet)

## [0.6.4] — 2026-11-08

One database migration (deploy backs up first). Nothing changes on the groomer's screen.

### Added

- `visit.created_at`: when a visit was saved, set by Postgres, so visits backfilled later (dated in the past) can be told apart from ones logged on the day. Existing visits stay `NULL` (unknown) on purpose: the migration adds the column first and only then the `DEFAULT now()`, so it can't stamp old rows with the migration time. Not used by the compliance SQL yet ([#224](https://github.com/BOYSABIO/muttmetrics/issues/224)); included in the GDPR export
- `ops/server/`: reference copies of the home server's config (systemd units, Caddyfile, nftables, SSH hardening, Docker `daemon.json`, sudoers, unattended-upgrades reboot), with placeholders instead of addresses and names. `tests/unit/test_server_files.py` keeps the folder free of private addresses, tailnet names and secrets, and pins the lines the security model relies on
- Runbooks: `home-server.md` (rebuild from scratch with a check per step, day-to-day jobs, troubleshooting) and `groomer-access.md` (the groomer's phone), replacing the desktop-era `groomer-trial.md`

### Changed

- `npm run preview` binds to `127.0.0.1`: it no longer serves the groomer, and the dev PC shouldn't listen on the network
- Docs describe the home server as the host: `release.md` (branch → phone flow, box deploy, the rollback drill done 2026-11-06, the "old deploy script runs once" caveat), `backup.md` (systemd timer, box paths, stdin restore), `privacy.md` (where the data lives), README status, CONTRIBUTING

## [0.6.3] — 2026-11-06

Found during the first deploy on the home server (#93). Nothing changes on the groomer's screen.

### Fixed

- `ops/deploy.py` checked `/health` the instant `systemctl restart` returned, before the API was listening, so a good deploy failed with "Connection refused". It now waits up to `--health-timeout` (30 s) for the new version to answer, and the proxy check waits the same way instead of crashing when nothing answers
- `ops/backup.py` wrote dumps and photo copies readable by other local users when run from a login shell; they're now owner-only (umask 077)

## [0.6.2] — 2026-11-05

Groundwork for the home server (#93). Nothing changes on the groomer's screen.

### Changed

- `ops/deploy.py --to vX.Y.Z` deploys (or rolls back to) a release tag: backup, then checkout, then read the version. It installs runtime dependencies only, and with `--app-url` it checks that the SPA server's `/api` proxy adds the key
- The Postgres password comes from `POSTGRES_PASSWORD` in `.env` instead of being written in `docker-compose.yml`
- The backup timer example runs as an unprivileged `muttmetrics` user

### Fixed

- Deploying from a tag failed at `git pull`, because a checked-out tag isn't on a branch. Deploying from `main` reported a false version mismatch when the pull bumped the version
- The restore-drill and db-peek count queries still used the `dog` table, which 0.6.0 renamed to `pet`

## [0.6.1] — 2026-11-03

### Changed

- Dev tooling: `actions/setup-python` v7, ruff 0.17.3 (pyproject + pre-commit lockstep), typescript-eslint 8.72.1 (TypeScript stays on ~6.0.2 for peer range)

## [0.6.0] — 2026-11-03

First numbered M6 release. Earlier work shipped without semver tags; this is the
baseline the groomer's screen and `/health` can name.

### Added

- Version shown in the app and on `GET /health` (and Alembic revision when the DB is up)
- Client data export and anonymising erase for GDPR requests
- API key stays on the Vite proxy — not in the browser bundle
- Cats as first-class clients (species on pets, breeds, size bands)
- Technique / add-on catalog on visits
- Release / deploy / rollback runbook and `ops/deploy.py`

### Changed

- Metrics period fields use neutral `start` / `end` names
- Dog table and `/dogs` API renamed to `pet` / `/pets`

### Fixed

- Insecure / short `API_KEY` values refused at API (and proxy) startup

[Unreleased]: https://github.com/BOYSABIO/muttmetrics/compare/v0.12.1...HEAD
[0.12.1]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.12.1
[0.12.0]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.12.0
[0.11.0]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.11.0
[0.10.1]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.10.1
[0.10.0]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.10.0
[0.9.0]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.9.0
[0.8.0]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.8.0
[0.7.1]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.7.1
[0.7.0]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.7.0
[0.6.7]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.6.7
[0.6.6]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.6.6
[0.6.5]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.6.5
[0.6.4]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.6.4
[0.6.3]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.6.3
[0.6.2]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.6.2
[0.6.1]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.6.1
[0.6.0]: https://github.com/BOYSABIO/muttmetrics/releases/tag/v0.6.0
